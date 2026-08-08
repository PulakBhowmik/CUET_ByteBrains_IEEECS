require("dotenv").config();

const express = require("express");
const crypto = require("crypto");
const db = require("./db");

const app = express();

app.use(express.json());

const PORT =
    process.env.PORT || 3002;

app.get("/health", (req, res) => {

    res.status(200).json({
        service: "booking",
        status: "ok"
    });

});

app.get(
"/shows/:showId/seats",
async (req, res) => {

    const showId =
        req.params.showId;

    await db.query(`
        UPDATE booking.show_seats

        SET
            status = 'AVAILABLE',
            hold_token = NULL,
            hold_expires_at = NULL,
            booking_id = NULL

        WHERE show_id = $1

          AND status = 'HELD'

          AND hold_expires_at <= NOW()
    `, [showId]);

    const result =
        await db.query(`
            SELECT
                ss.id,
                ss.seat_id,
                s.seat_code,
                ss.price,
                ss.status,
                ss.hold_expires_at

            FROM booking.show_seats ss

            JOIN booking.seats s
              ON s.id = ss.seat_id

            WHERE ss.show_id = $1

            ORDER BY s.seat_code
        `, [showId]);

    res.json(result.rows);
});

app.post(
"/shows/:showId/seats/:seatId/hold",
async (req, res) => {

    const client =
        await db.connect();

    const bookingId =
        crypto.randomUUID();

    const bookingRef =
        `BK-${crypto.randomUUID()}`;

    const holdToken =
        crypto.randomUUID();

    const ttl =
        Number(
          process.env.HOLD_TTL_SECONDS
        );

    try {

        await client.query("BEGIN");

        const result =
            await client.query(`
                UPDATE booking.show_seats

                SET
                    status = 'HELD',

                    hold_token = $1,

                    hold_expires_at =
                      NOW()
                      + ($2 *
                         INTERVAL '1 second')

                WHERE
                    show_id = $3

                    AND seat_id = $4

                    AND (
                        status = 'AVAILABLE'

                        OR (
                            status = 'HELD'

                            AND
                            hold_expires_at <= NOW()
                        )
                    )

                RETURNING
                    id,
                    price,
                    hold_expires_at
            `, [
                holdToken,
                ttl,
                req.params.showId,
                req.params.seatId
            ]);

        if (
            result.rows.length === 0
        ) {

            await client.query(
              "ROLLBACK"
            );

            return res
                .status(409)
                .json({
                    error:
                    "Seat already taken"
                });
        }

        const seat =
            result.rows[0];

        await client.query(`
            INSERT INTO booking.bookings(
                id,
                booking_ref,
                show_seat_id,
                status,
                amount
            )

            VALUES(
                $1,
                $2,
                $3,
                'HELD',
                $4
            )
        `, [
            bookingId,
            bookingRef,
            seat.id,
            seat.price
        ]);

        await client.query(`
            UPDATE booking.show_seats

            SET booking_id = $1

            WHERE id = $2
        `, [
            bookingId,
            seat.id
        ]);

        await client.query("COMMIT");

        return res
            .status(201)
            .json({
                booking_ref:
                    bookingRef,

                hold_token:
                    holdToken,

                expires_at:
                    seat.hold_expires_at
            });

    } catch (error) {

        await client.query(
          "ROLLBACK"
        );

        console.error(error);

        return res
            .status(500)
            .json({
                error:
                  "Internal server error"
            });

    } finally {

        client.release();
    }
});

app.get(
"/bookings/:ref",
async (req, res) => {

    const result =
        await db.query(`
            SELECT
                booking_ref,
                status,
                amount,
                created_at,
                updated_at

            FROM booking.bookings

            WHERE booking_ref = $1
        `, [
            req.params.ref
        ]);

    if (!result.rows.length) {

        return res
          .status(404)
          .json({
            error:
              "Booking not found"
          });
    }

    res.json(result.rows[0]);
});

app.post(
"/internal/bookings/:ref/otp-verified",
async (req, res) => {

    const result =
        await db.query(`
            UPDATE booking.bookings

            SET
                status = 'OTP_VERIFIED',
                updated_at = NOW()

            WHERE booking_ref = $1

              AND status = 'HELD'

            RETURNING *
        `, [
            req.params.ref
        ]);

    if (!result.rows.length) {

        return res
            .status(409)
            .json({
                error:
                  "Booking unavailable"
            });
    }

    res.json({
        updated: true
    });
});

app.post(
"/internal/payment-events",
async (req, res) => {

    const {
        event_id,
        booking_ref,
        status
    } = req.body;

    const client =
        await db.connect();

    try {

        await client.query("BEGIN");

        const inserted =
            await client.query(`
                INSERT INTO
                booking.processed_payment_events(
                    event_id
                )

                VALUES($1)

                ON CONFLICT
                DO NOTHING

                RETURNING event_id
            `, [event_id]);

        if (!inserted.rows.length) {

            await client.query("COMMIT");

            return res.status(200).json({
                duplicate: true
            });
        }

        if (status === "SUCCEEDED") {

            const bookingResult =
                await client.query(`
                    SELECT
                        b.id,
                        b.status,
                        ss.status
                          AS seat_status,
                        ss.hold_expires_at

                    FROM booking.bookings b

                    JOIN booking.show_seats ss
                      ON ss.booking_id = b.id

                    WHERE
                        b.booking_ref = $1

                    FOR UPDATE
                `, [
                    booking_ref
                ]);

            if (!bookingResult.rows.length) {

                await client.query("ROLLBACK");

                return res.status(404).json({
                    error:
                      "Booking not found"
                });
            }

            const booking =
                bookingResult.rows[0];

            const validHold =
                booking.seat_status === "HELD"
                &&
                new Date(
                  booking.hold_expires_at
                ) > new Date();

            if (!validHold) {

                await client.query("COMMIT");

                return res.status(409).json({
                    confirmed: false,
                    reason: "HOLD_EXPIRED"
                });
            }

            await client.query(`
                UPDATE booking.bookings

                SET
                    status = 'CONFIRMED',
                    updated_at = NOW()

                WHERE booking_ref = $1
            `, [
                booking_ref
            ]);

            await client.query(`
                UPDATE booking.show_seats

                SET
                    status = 'SOLD',
                    hold_expires_at = NULL

                WHERE booking_id = (
                    SELECT id
                    FROM booking.bookings
                    WHERE booking_ref = $1
                )
            `, [
                booking_ref
            ]);

        }

        if (status === "FAILED") {

            const bookingResult =
                await client.query(`
                    SELECT id
                    FROM booking.bookings
                    WHERE booking_ref = $1
                `, [
                    booking_ref
                ]);

            if (bookingResult.rows.length) {

                const bookingId =
                    bookingResult.rows[0].id;

                await client.query(`
                    UPDATE booking.bookings

                    SET
                        status =
                          'PAYMENT_FAILED',

                        updated_at =
                          NOW()

                    WHERE id = $1
                `, [
                    bookingId
                ]);

                await client.query(`
                    UPDATE booking.show_seats

                    SET
                        status =
                          'AVAILABLE',

                        hold_token = NULL,

                        hold_expires_at =
                          NULL,

                        booking_id =
                          NULL

                    WHERE booking_id = $1
                `, [
                    bookingId
                ]);
            }
        }

        await client.query("COMMIT");

        return res.status(200).json({
            processed: true
        });

    } catch (error) {

        await client.query("ROLLBACK");

        console.error(error);

        return res
            .status(500)
            .json({
                error:
                  "Internal error"
            });

    } finally {

        client.release();
    }
});

app.listen(PORT, () => {
    console.log(
      `Booking Service running on ${PORT}`
    );
});