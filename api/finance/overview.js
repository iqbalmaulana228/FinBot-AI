import { db } from "hatchable";
import { ensureDefaults } from "lib/finance";
import { getIdrRates, convertCurrency } from "lib/currency";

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

  const [totals,wallets,categories,trends,recent,fx] = await Promise.all([
    db.query("SELECT transaction_type,currency,COALESCE(SUM(amount),0) AS total,COUNT(*) AS count FROM transactions WHERE user_id=$1 AND status='posted' AND occurred_at >= $2 AND occurred_at < $3 AND transaction_type IN ('income','expense') GROUP BY transaction_type,currency",[uid,startIso,endIso]),
    db.query("SELECT w.id,w.name,w.wallet_type,w.opening_balance,w.currency,w.is_default,w.opening_balance + COALESCE(SUM(CASE WHEN t.transaction_type='income' THEN t.amount WHEN t.transaction_type='expense' THEN -t.amount ELSE 0 END),0) - COALESCE((SELECT SUM(x.amount) FROM transactions x WHERE x.user_id=$1 AND x.status='posted' AND x.transaction_type='transfer' AND x.from_wallet_id=w.id),0) + COALESCE((SELECT SUM(COALESCE(y.to_amount,y.amount)) FROM transactions y WHERE y.user_id=$1 AND y.status='posted' AND y.transaction_type='transfer' AND y.to_wallet_id=w.id),0) AS balance FROM wallets w LEFT JOIN transactions t ON t.wallet_id=w.id AND t.user_id=$1 AND t.status='posted' AND t.transaction_type IN ('income','expense') WHERE w.user_id=$1 AND w.is_archived=false GROUP BY w.id ORDER BY w.is_default DESC,w.name",[uid]),
    db.query("SELECT c.id,c.name,c.icon,c.color,t.currency,COALESCE(SUM(t.amount),0) AS total FROM categories c JOIN transactions t ON t.category_id=c.id AND t.user_id=$1 AND t.status='posted' AND t.transaction_type='expense' AND t.occurred_at >= $2 AND t.occurred_at < $3 WHERE c.user_id=$1 AND c.category_type='expense' GROUP BY c.id,t.currency",[uid,startIso,endIso]),
    db.query("SELECT date_trunc('week',occurred_at AT TIME ZONE 'Asia/Jakarta')::date AS week_start,transaction_type,currency,COALESCE(SUM(amount),0) AS total FROM transactions WHERE user_id=$1 AND status='posted' AND occurred_at >= now() - interval '8 weeks' AND transaction_type IN ('income','expense') GROUP BY week_start,transaction_type,currency ORDER BY week_start",[uid]),
    db.query("SELECT t.id,t.transaction_type,t.amount,t.currency,t.to_amount,t.to_currency,t.exchange_rate,t.description,t.occurred_at,t.source,t.status,c.name AS category_name,c.icon AS category_icon,w.name AS wallet_name,w.currency AS wallet_currency,fw.name AS from_wallet_name,fw.currency AS from_wallet_currency,tw.name AS to_wallet_name,tw.currency AS to_wallet_currency FROM transactions t LEFT JOIN categories c ON c.id=t.category_id LEFT JOIN wallets w ON w.id=t.wallet_id LEFT JOIN wallets fw ON fw.id=t.from_wallet_id LEFT JOIN wallets tw ON tw.id=t.to_wallet_id WHERE t.user_id=$1 AND t.status='posted' ORDER BY t.occurred_at DESC LIMIT 8",[uid]),
    getIdrRates(uid)
  ]);

  const rateFor = currency => fx.rates[currency || "IDR"];
  const income = totals.rows.filter(row=>row.transaction_type==="income").reduce((sum,row)=>{
    const rate=rateFor(row.currency);
    return sum+(rate?Number(row.total)*rate:0);
  },0);
  const expense = totals.rows.filter(row=>row.transaction_type==="expense").reduce((sum,row)=>{
    const rate=rateFor(row.currency);
    return sum+(rate?Number(row.total)*rate:0);
  },0);
  const missingCurrencies = new Set();
  for (const row of totals.rows) if (!rateFor(row.currency)) missingCurrencies.add(row.currency);
  for (const wallet of wallets.rows) if (!rateFor(wallet.currency)) missingCurrencies.add(wallet.currency);
  for (const row of categories.rows) if (!rateFor(row.currency)) missingCurrencies.add(row.currency);
  for (const row of trends.rows) if (!rateFor(row.currency)) missingCurrencies.add(row.currency);
  if (missingCurrencies.size) {
    return res.status(503).json({error:"Kurs belum tersedia untuk: "+Array.from(missingCurrencies).join(", ")+". Perbarui kurs lalu coba lagi."});
  }

  const walletData = wallets.rows.map(wallet=>({
    ...wallet,
    opening_balance:Number(wallet.opening_balance || 0),
    balance:Number(wallet.balance || 0),
    balance_idr:convertCurrency(Number(wallet.balance || 0),wallet.currency || "IDR","IDR",fx.rates)
  }));
  const balance = walletData.reduce((sum,wallet)=>sum+wallet.balance_idr,0);
  const categoryMap = new Map();
  for (const row of categories.rows) {
    const current=categoryMap.get(row.id)||{id:row.id,name:row.name,icon:row.icon,color:row.color,total:0};
    current.total += convertCurrency(Number(row.total || 0),row.currency || "IDR","IDR",fx.rates);
    categoryMap.set(row.id,current);
  }
  const categoryBreakdown = Array.from(categoryMap.values()).sort((a,b)=>b.total-a.total).slice(0,6);
  const trendMap = new Map();
  for (const row of trends.rows) {
    const key=String(row.week_start).slice(0,10);
    const current=trendMap.get(key)||{week_start:key,income:0,expense:0};
    current[row.transaction_type] += convertCurrency(Number(row.total || 0),row.currency || "IDR","IDR",fx.rates);
    trendMap.set(key,current);
  }
  const transactionCount=totals.rows.reduce((sum,row)=>sum+Number(row.count || 0),0);
  res.setHeader("Cache-Control","no-store");
  return res.json({
    base_currency:"IDR",fx:{provider:fx.provider,as_of:fx.as_of,stale:fx.stale},
    month_income:income,month_expense:expense,net:income-expense,total_balance:balance,
    transaction_count:transactionCount,wallet_count:walletData.length,
    wallets:walletData,category_breakdown:categoryBreakdown,
    weekly_trend:Array.from(trendMap.values()).sort((a,b)=>a.week_start.localeCompare(b.week_start)),
    recent_transactions:recent.rows
  });
}