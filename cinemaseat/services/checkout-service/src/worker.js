require("dotenv").config();

const axios = require("axios");
const db = require("./db");

async function processJob() {

    const client =
        await db.connect();

    try {

        await client.query("BEGIN");

        const result =
            await client.query(`
                SELECT *
                FROM checkout.payment_jobs

                WHERE status = 'PENDING'

                ORDER BY id

                FOR UPDATE
                SKIP LOCKED

                LIMIT 1
            `);

        if (!result.rows.length) {

            await client.query("COMMIT");

            return;
        }

        const job =
            result.rows[0];

        const headers = {
            "Idempotency-Key":
                job.booking_ref
        };

        if (job.mock_mode)
            headers["X-Mock-Mode"] =
                job.mock_mode;

        if (job.mock_force)
            headers["X-Mock-Force"] =
                job.mock_force;

        await client.query(`
            UPDATE checkout.payment_jobs

            SET
                status = 'PROCESSING',
                attempts = attempts + 1

            WHERE id = $1
        `, [
            job.id
        ]);

        await client.query("COMMIT");

        try {

            const response =
                await axios.post(
                  `${process.env.GATEWAY_URL}/charge`,
                  {
                    amount:
                      job.amount,

                    currency:
                      "BDT",

                    booking_ref:
                      job.booking_ref,

                    callback_url:
                      process.env.PAYMENT_CALLBACK_URL
                  },
                  {
                    headers,
                    timeout: 35000
                  }
                );

            await db.query(`
                INSERT INTO checkout.payments(
                    booking_ref,
                    gateway_payment_id,
                    status
                )

                VALUES(
                    $1,
                    $2,
                    'PENDING'
                )

                ON CONFLICT(booking_ref)

                DO UPDATE SET
                    gateway_payment_id =
                      EXCLUDED.gateway_payment_id
            `, [
                job.booking_ref,
                response.data.payment_id
            ]);

            await db.query(`
                UPDATE checkout.payment_jobs

                SET status = 'DONE'

                WHERE id = $1
            `, [
                job.id
            ]);

        } catch (error) {

            console.error(
              "Payment attempt:",
              error.message
            );

            await db.query(`
                UPDATE checkout.payment_jobs

                SET status = 'PENDING'

                WHERE id = $1
            `, [
                job.id
            ]);
        }

    } catch (error) {

        await client.query("ROLLBACK");

        console.error(error);

    } finally {

        client.release();
    }
}

setInterval(
    processJob,
    1500
);

console.log(
  "Checkout worker running"
);