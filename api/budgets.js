import { db } from "hatchable";
import { getIdrRates, convertCurrency } from "lib/currency";

export const access = "user";
export const methods = ["GET","POST"];

export default async function (req, res) {
  const uid=String(req.user.id);
  if(req.method==="GET"){
    const [budgets,spending,fx]=await Promise.all([
      db.query("SELECT b.id,b.category_id,b.period_start,b.period_end,b.amount,c.name AS category_name,c.icon FROM budgets b JOIN categories c ON c.id=b.category_id WHERE b.user_id=$1 ORDER BY b.period_start DESC,c.name LIMIT 100",[uid]),
      db.query("SELECT b.id AS budget_id,t.currency,COALESCE(SUM(t.amount),0) AS total FROM budgets b LEFT JOIN transactions t ON t.user_id=b.user_id AND t.category_id=b.category_id AND t.status='posted' AND t.transaction_type='expense' AND t.occurred_at >= (b.period_start::timestamp AT TIME ZONE 'Asia/Jakarta') AND t.occurred_at < ((b.period_end + 1)::timestamp AT TIME ZONE 'Asia/Jakarta') WHERE b.user_id=$1 GROUP BY b.id,t.currency",[uid]),
      getIdrRates(uid)
    ]);
    const byBudget=new Map();
    for(const row of spending.rows){
      if(!row.currency) continue;
      const rate=fx.rates[row.currency||"IDR"];
      if(!rate) return res.status(503).json({error:"Kurs belum tersedia untuk "+row.currency+". Perbarui kurs lalu coba lagi."});
      byBudget.set(row.budget_id,(byBudget.get(row.budget_id)||0)+convertCurrency(Number(row.total||0),row.currency||"IDR","IDR",fx.rates));
    }
    const rows=budgets.rows.map(budget=>{
      const spent=byBudget.get(budget.id)||0;
      return {...budget,spent};
    });
    return res.json({base_currency:"IDR",fx:{provider:fx.provider,as_of:fx.as_of,stale:fx.stale},budgets:rows});
  }
  const categoryId=String(req.body?.category_id||"");
  const amount=Number(req.body?.amount);
  const start=String(req.body?.period_start||"");
  const end=String(req.body?.period_end||"");
  if(!/^[0-9a-f-]{36}$/i.test(categoryId) || !Number.isSafeInteger(amount) || amount<=0 || amount>1000000000000 || !/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || end<start) return res.status(400).json({error:"Data anggaran tidak valid."});
  const category=await db.query("SELECT id FROM categories WHERE id=$1 AND user_id=$2 AND category_type='expense'",[categoryId,uid]);
  if(!category.rows[0]) return res.status(400).json({error:"Kategori pengeluaran tidak ditemukan."});
  const result=await db.query(
    "INSERT INTO budgets (user_id,category_id,period_start,period_end,amount) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (user_id,category_id,period_start) DO UPDATE SET period_end=EXCLUDED.period_end,amount=EXCLUDED.amount,updated_at=now() RETURNING id,category_id,period_start,period_end,amount",
    [uid,categoryId,start,end,amount]
  );
  return res.status(201).json({budget:result.rows[0]});
}