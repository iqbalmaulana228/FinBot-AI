import { db, scheduler } from "hatchable";

export const access = "scheduler";
export const methods = ["POST"];
export const schedule = "0 * * * *";

export default async function (req, res) {
  await db.query(
    "UPDATE webhook_events SET status='failed',last_error='stale_processing' WHERE status='processing' AND received_at < now() - interval '10 minutes'"
  );
  const pending = await db.query(
    "SELECT id FROM webhook_events WHERE status IN ('received','failed') AND attempts < 5 ORDER BY received_at ASC LIMIT 2"
  );
  let queued = 0;
  for (const row of pending.rows) {
    try {
      await scheduler.now("/api/jobs/process-whatsapp",{eventId:row.id});
      queued++;
    } catch (error) {
      console.error("WhatsApp retry enqueue failed",{eventId:row.id,code:error.code||"enqueue_error"});
    }
  }
  return res.json({ok:true,queued});
}