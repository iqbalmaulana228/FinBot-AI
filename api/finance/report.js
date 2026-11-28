import { db } from "hatchable";

export const access = "user";
export const methods = ["GET"];

export default async function (req, res) {
  const uid=String(req.user.id);
  const months=Math.max(1,Math.min(24,Number(req.query.months||6)));
  const parts=new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Jakarta",year:"numeric",month:"2-digit"}).formatToParts(new Date());
  const year=Number(parts.find(part=>part.type==="year").value);
  const month=Number(parts.find(part=>part.type==="month").value);
  const startIso=new Date(Date.UTC(year,month-1-months,1)-7*60*60*1000).toISOString();
  const [monthly,categories,sources] = await Promise.all([
    db.query("SELECT date_trunc('month',occurred_at AT TIME ZONE 'Asia/Jakarta')::date AS month,COALESCE(SUM(amount) FILTER (WHERE transaction_type='income'),0) AS income,COALESCE(SUM(amount) FILTER (WHERE transaction_type='expense'),0) AS expense FROM transactions WHERE user_id=$1 AND status='posted' AND occurred_at >= $2 GROUP BY date_trunc('month',occurred_at AT TIME ZONE 'Asia/Jakarta') ORDER BY month",[uid,startIso]),
    db.query("SELECT c.name,c.icon,COALESCE(SUM(t.amount),0) AS total,COUNT(t.id) AS transaction_count FROM categories c JOIN transactions t ON t.category_id=c.id AND t.user_id=$1 AND t.status='posted' AND t.transaction_type='expense' WHERE c.user_id=$1 AND c.category_type='expense' AND t.occurred_at >= $2 GROUP BY c.id ORDER BY total DESC LIMIT 12",[uid,startIso]),
    db.query("SELECT source,COUNT(*) AS count,COALESCE(SUM(amount),0) AS total FROM transactions WHERE user_id=$1 AND status='posted' AND occurred_at >= $2 GROUP BY source",[uid,startIso])
  ]);
  res.setHeader("Cache-Control","no-store");
  res.json({
    monthly:monthly.rows.map(r=>({...r,income:Number(r.income),expense:Number(r.expense)})),
    categories:categories.rows.map(r=>({...r,total:Number(r.total),transaction_count:Number(r.transaction_count)})),
    sources:sources.rows.map(r=>({...r,count:Number(r.count),total:Number(r.total)}))
  });
}