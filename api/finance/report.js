import { db } from "hatchable";
import { getIdrRates, convertCurrency } from "lib/currency";

export const access = "user";
export const methods = ["GET"];

export default async function (req, res) {
  const uid=String(req.user.id);
  const months=Math.max(1,Math.min(24,Number(req.query.months||6)));
  const parts=new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Jakarta",year:"numeric",month:"2-digit"}).formatToParts(new Date());
  const year=Number(parts.find(part=>part.type==="year").value);
  const month=Number(parts.find(part=>part.type==="month").value);
  const startIso=new Date(Date.UTC(year,month-1-months,1)-7*60*60*1000).toISOString();
  const [monthly,categories,sources,fx] = await Promise.all([
    db.query("SELECT date_trunc('month',occurred_at AT TIME ZONE 'Asia/Jakarta')::date AS month,transaction_type,currency,COALESCE(SUM(amount),0) AS total FROM transactions WHERE user_id=$1 AND status='posted' AND occurred_at >= $2 AND transaction_type IN ('income','expense') GROUP BY month,transaction_type,currency ORDER BY month",[uid,startIso]),
    db.query("SELECT c.id,c.name,c.icon,t.currency,COALESCE(SUM(t.amount),0) AS total,COUNT(t.id) AS transaction_count FROM categories c JOIN transactions t ON t.category_id=c.id AND t.user_id=$1 AND t.status='posted' AND t.transaction_type='expense' WHERE c.user_id=$1 AND c.category_type='expense' AND t.occurred_at >= $2 GROUP BY c.id,t.currency",[uid,startIso]),
    db.query("SELECT source,currency,COUNT(*) AS count,COALESCE(SUM(amount),0) AS total FROM transactions WHERE user_id=$1 AND status='posted' AND occurred_at >= $2 GROUP BY source,currency",[uid,startIso]),
    getIdrRates(uid)
  ]);
  const rateFor=currency=>fx.rates[currency||"IDR"];
  const missing=new Set();
  for(const row of monthly.rows) if(!rateFor(row.currency)) missing.add(row.currency);
  for(const row of categories.rows) if(!rateFor(row.currency)) missing.add(row.currency);
  for(const row of sources.rows) if(!rateFor(row.currency)) missing.add(row.currency);
  if(missing.size) return res.status(503).json({error:"Kurs belum tersedia untuk: "+Array.from(missing).join(", ")+". Perbarui kurs lalu coba lagi."});

  const monthMap=new Map();
  for(const row of monthly.rows) {
    const key=String(row.month).slice(0,10);
    const current=monthMap.get(key)||{month:key,income:0,expense:0};
    current[row.transaction_type]+=convertCurrency(Number(row.total||0),row.currency||"IDR","IDR",fx.rates);
    monthMap.set(key,current);
  }
  const categoryMap=new Map();
  for(const row of categories.rows) {
    const current=categoryMap.get(row.id)||{id:row.id,name:row.name,icon:row.icon,total:0,transaction_count:0};
    current.total+=convertCurrency(Number(row.total||0),row.currency||"IDR","IDR",fx.rates);
    current.transaction_count+=Number(row.transaction_count||0);
    categoryMap.set(row.id,current);
  }
  const sourceMap=new Map();
  for(const row of sources.rows) {
    const current=sourceMap.get(row.source)||{source:row.source,count:0,total:0};
    current.count+=Number(row.count||0);
    current.total+=convertCurrency(Number(row.total||0),row.currency||"IDR","IDR",fx.rates);
    sourceMap.set(row.source,current);
  }
  res.setHeader("Cache-Control","no-store");
  return res.json({
    base_currency:"IDR",fx:{provider:fx.provider,as_of:fx.as_of,stale:fx.stale},
    monthly:Array.from(monthMap.values()).sort((a,b)=>a.month.localeCompare(b.month)),
    categories:Array.from(categoryMap.values()).sort((a,b)=>b.total-a.total).slice(0,12),
    sources:Array.from(sourceMap.values())
  });
}