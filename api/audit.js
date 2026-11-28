import { db } from "hatchable";

export const access = "user";
export const methods = ["GET"];

export default async function (req, res) {
  const uid=String(req.user.id);
  const result=await db.query(
    "SELECT a.id,a.transaction_id,a.action,a.old_data,a.new_data,a.source,a.created_at,t.description FROM audit_logs a JOIN transactions t ON t.id=a.transaction_id WHERE a.user_id=$1 ORDER BY a.created_at DESC LIMIT 100",
    [uid]
  );
  res.setHeader("Cache-Control","no-store");
  res.json({audit_logs:result.rows});
}