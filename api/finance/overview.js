import { db } from "hatchable";
import { ensureDefaults } from "lib/finance";

export const access = "user";
export const methods = ["GET"];

export default async function (req, res) {
  const uid = String(req.user.id);
  await ensureDefaults(uid);
  const dateParts = new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Jakarta",year:"numeric",month:"2-digit"}).formatToParts(new Date());
  const year = Number(dateParts.find(part=>part.type==="year").value);
  const month = Number(dateParts.find(part=>part.type==="month").value);
  const startIso = new Date(Date.UTC(year,month-1,1)-7*60*60*1000).toISOString();
  const endIso = new Date(Date.UTC(year,month,1)-7*60*60*1000).toISOString();

  const [totals,wallets,categories,trends,recent] = await Promise.all([
    db.query("SELECT COALESCE(SUM(amount) FILTER (WHERE transaction_type='income'),0) AS income, COALESCE(SUM(amount) FILTER (WHERE transaction_type='expense'),0) AS expense, COUNT(*) AS count FROM transactions WHERE user_id=$1 AND status='posted' AND occurred_at >= $2 AND occurred_at < $3",[uid,startIso,endIso]),
    db.query("SELECT w.id,w.name,w.wallet_type,w.opening_balance,w.is_default, w.opening_balance + COALESCE(SUM(CASE WHEN t.transaction_type='income' THEN t.amount WHEN t.transaction_type='expense' THEN -t.amount ELSE 0 END),0) - COALESCE((SELECT SUM(x.amount) FROM transactions x WHERE x.user_id=$1 AND x.status='posted' AND x.transaction_type='transfer' AND x.from_wallet_id=w.id),0) + COALESCE((SELECT SUM(y.amount) FROM transactions y WHERE y.user_id=$1 AND y.status='posted' AND y.transaction_type='transfer' AND y.to_wallet_id=w.id),0) AS balance FROM wallets w LEFT JOIN transactions t ON t.wallet_id=w.id AND t.user_id=$1 AND t.status='posted' AND t.transaction_type IN ('income','expense') WHERE w.user_id=$1 AND w.is_archived=false GROUP BY w.id ORDER BY w.is_default DESC,w.name",[uid]),
    db.query("SELECT c.id,c.name,c.icon,c.color,COALESCE(SUM(t.amount),0) AS total FROM categories c LEFT JOIN transactions t ON t.category_id=c.id AND t.user_id=$1 AND t.status='posted' AND t.transaction_type='expense' AND t.occurred_at >= $2 AND t.occurred_at < $3 WHERE c.user_id=$1 AND c.category_type='expense' GROUP BY c.id ORDER BY total DESC LIMIT 6",[uid,startIso,endIso]),
    db.query("SELECT date_trunc('week',occurred_at AT TIME ZONE 'Asia/Jakarta')::date AS week_start, COALESCE(SUM(amount) FILTER (WHERE transaction_type='income'),0) AS income, COALESCE(SUM(amount) FILTER (WHERE transaction_type='expense'),0) AS expense FROM transactions WHERE user_id=$1 AND status='posted' AND occurred_at >= now() - interval '8 weeks' GROUP BY date_trunc('week',occurred_at AT TIME ZONE 'Asia/Jakarta') ORDER BY week_start",[uid]),
    db.query("SELECT t.id,t.transaction_type,t.amount,t.description,t.occurred_at,t.source,t.status,c.name AS category_name,c.icon AS category_icon,w.name AS wallet_name FROM transactions t LEFT JOIN categories c ON c.id=t.category_id LEFT JOIN wallets w ON w.id=t.wallet_id WHERE t.user_id=$1 AND t.status='posted' ORDER BY t.occurred_at DESC LIMIT 8",[uid])
  ]);
  const income = Number(totals.rows[0]?.income || 0);
  const expense = Number(totals.rows[0]?.expense || 0);
  const balance = wallets.rows.reduce((sum,w)=>sum+Number(w.balance||0),0);
  res.setHeader("Cache-Control","no-store");
  res.json({
    month_income:income,month_expense:expense,net:income-expense,total_balance:balance,
    transaction_count:Number(totals.rows[0]?.count||0),wallet_count:wallets.rows.length,
    wallets:wallets.rows.map(w=>({...w,balance:Number(w.balance||0)})),
    category_breakdown:categories.rows.map(c=>({...c,total:Number(c.total||0)})),
    weekly_trend:trends.rows.map(t=>({...t,income:Number(t.income||0),expense:Number(t.expense||0)})),
    recent_transactions:recent.rows
  });
}