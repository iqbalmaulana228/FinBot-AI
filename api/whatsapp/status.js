import { db } from "hatchable";

export const access = "user";
export const methods = ["GET"];

export default async function (req, res) {
  const uid=String(req.user.id);
  const [identity,counts,latest]=await Promise.all([
    db.query("SELECT phone_number,verified_at FROM whatsapp_identities WHERE user_id=$1 LIMIT 1",[uid]),
    db.query("SELECT COUNT(*) FILTER (WHERE processing_status='completed') AS processed,COUNT(*) FILTER (WHERE processing_status='failed') AS failed,COUNT(*) AS total FROM inbound_messages WHERE user_id=$1",[uid]),
    db.query("SELECT created_at,processing_status,ai_intent FROM inbound_messages WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1",[uid])
  ]);
  res.json({
    connected:!!identity.rows[0],
    identity:identity.rows[0]||null,
    messages:{processed:Number(counts.rows[0]?.processed||0),failed:Number(counts.rows[0]?.failed||0),total:Number(counts.rows[0]?.total||0)},
    latest:latest.rows[0]||null,
    webhook_path:"/api/whatsapp/webhook",
    graph_api_version:"v27.0"
  });
}