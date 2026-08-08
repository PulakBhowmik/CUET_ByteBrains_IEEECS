require("dotenv").config();

const express = require("express");
const axios = require("axios");
const db = require("./db");

const app = express();

// PART 65: forward X-Mock-Mode / X-Mock-Force from public requests
// to the gateway, so devs can drive gateway behaviour per call.
function forwardMockHeaders(req) {
    const out = {};
    const m = req.get("X-Mock-Mode");
    const f = req.get("X-Mock-Force");
    if (m) out["X-Mock-Mode"]  = m;
    if (f) out["X-Mock-Force"] = f;
    return out;
}

app.use(express.json());

const PORT =
    process.env.PORT || 3003;

app.get("/health", (req, res) => {

    res.status(200).json({
        service: "checkout",
        status: "ok"
    });
});

app.post(
"/bookings/:ref/otp/send",
async (req, res) => {

    try {

        const headers =
          forwardMockHeaders(
            req
          );

        const response =
            await axios.post(
              `${process.env.GATEWAY_URL}/otp/send`,
              {
                phone:
                  req.body.phone,

                ref:
                  req.params.ref,

                callback_url:
                  process.env.OTP_CALLBACK_URL
              },
              { headers }
            );

        return res
            .status(202)
            .json({
                message:
                  "OTP requested"
            });

    } catch (error) {

        console.error(
          error.message
        );

        return res
            .status(503)
            .json({
                error:
                  "OTP unavailable"
            });
    }
});

app.post(
"/webhooks/otp",
async (req, res) => {

    console.log(
      "OTP delivered:",
      req.body
    );

    return res.sendStatus(200);
});

app.post(
"/bookings/:ref/otp/verify",
async (req, res) => {

    try {

        const headers =
          forwardMockHeaders(
            req
          );

        const response =
            await axios.post(
              `${process.env.GATEWAY_URL}/otp/verify`,
              {
                ref:
                  req.params.ref,

                code:
                  req.body.code
              },
              { headers }
            );

        await axios.post(
          `${process.env.BOOKING_SERVICE_URL}/internal/bookings/${req.params.ref}/otp-verified`
        );

        return res.json(
            response.data
        );

    } catch (error) {

        const status =
          error.response?.status || 500;

        return res
            .status(status)
            .json({
                error:
                  "OTP verification failed"
            });
    }
});

app.post(
"/bookings/:ref/pay",
async (req, res) => {

    try {

        const bookingResponse =
            await axios.get(
              `${process.env.BOOKING_SERVICE_URL}/bookings/${req.params.ref}`
            );

        const booking =
            bookingResponse.data;

        if (
            booking.status
            !== "OTP_VERIFIED"
        ) {

            return res
                .status(409)
                .json({
                    error:
                      "OTP not verified"
                });
        }

        await db.query(`
            INSERT INTO checkout.payment_jobs(
                booking_ref,
                amount,
                status,
                mock_mode,
                mock_force
            )

            VALUES(
                $1,
                $2,
                'PENDING',
                $3,
                $4
            )

            ON CONFLICT(booking_ref)
            DO UPDATE SET
                mock_mode  = EXCLUDED.mock_mode,
                mock_force = EXCLUDED.mock_force
        `, [
            booking.booking_ref,
            booking.amount,
            req.get("X-Mock-Mode")  || null,
            req.get("X-Mock-Force") || null
        ]);

        return res
            .status(202)
            .json({
                message:
                  "Payment processing"
            });

    } catch (error) {

        console.error(error.message);

        return res
            .status(500)
            .json({
                error:
                  "Unable to start payment"
            });
    }
});

app.post(
"/webhooks/payment",
async (req, res) => {

    const event =
        req.body;

    try {

        const result =
            await db.query(`
                INSERT INTO
                checkout.webhook_events(
                    event_id
                )

                VALUES($1)

                ON CONFLICT
                DO NOTHING

                RETURNING event_id
            `, [
                event.event_id
            ]);

        if (!result.rows.length) {

            return res
                .status(200)
                .json({
                    duplicate: true
                });
        }

        await db.query(`
            INSERT INTO checkout.payments(
                booking_ref,
                gateway_payment_id,
                status
            )

            VALUES(
                $1,
                $2,
                $3
            )

            ON CONFLICT(booking_ref)

            DO UPDATE SET
                gateway_payment_id =
                  EXCLUDED.gateway_payment_id,

                status =
                  EXCLUDED.status,

                updated_at =
                  NOW()
        `, [
            event.booking_ref,
            event.payment_id,
            event.status
        ]);

        try {

            await axios.post(
              `${process.env.BOOKING_SERVICE_URL}/internal/payment-events`,
              {
                event_id:
                  event.event_id,

                booking_ref:
                  event.booking_ref,

                status:
                  event.status
              }
            );

        } catch (error) {

            if (
                error.response?.status === 409
                &&
                event.status === "SUCCEEDED"
            ) {

                await axios.post(
                  `${process.env.GATEWAY_URL}/refund`,
                  {
                    payment_id:
                      event.payment_id
                  }
                );
            }
        }

        return res.sendStatus(200);

    } catch (error) {

        console.error(error);

        return res.sendStatus(200);
    }
});

app.listen(PORT, () => {
    console.log(
      `Checkout Service running on ${PORT}`
    );
});