import { db } from "hatchable";

export const access = "user";
export const methods = ["GET","POST"];

export default async function (req, res) {
  const uid=String(req.user.id);
  if(req.method==="GET"){
    const result=await db.query(
      "SELECT b.id,b.category_id,b.period_start,b.period_end,b.amount,c.name AS category_name,c.icon,COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.user_id=$1 AND t.category_id=b.category_id AND t.status='posted' AND t.transaction_type='expense' AND t.occurred_at >= (b.period_start::timestamp AT TIME ZONE 'Asia/Jakarta') AND t.occurred_at < ((b.period_end + 1)::timestamp AT TIME ZONE 'Asia/Jakarta')),0) AS spent FROM budgets b JOIN categories c ON c.id=b.category_id WHERE b.user_id=$1 ORDER BY b.period_start DESC,c.name LIMIT 100",
      [uid]
    );
    return res.json({budgets:result.rows});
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