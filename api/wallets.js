import { db } from "hatchable";

export const access = "user";
export const methods = ["GET","POST"];

export default async function (req, res) {
  const uid = String(req.user.id);
  if (req.method === "GET") {
    const result = await db.query(
      "SELECT w.id,w.name,w.wallet_type,w.opening_balance,w.is_default,w.is_archived,w.opening_balance + COALESCE(SUM(CASE WHEN t.transaction_type='income' THEN t.amount WHEN t.transaction_type='expense' THEN -t.amount ELSE 0 END),0) - COALESCE((SELECT SUM(x.amount) FROM transactions x WHERE x.user_id=$1 AND x.status='posted' AND x.from_wallet_id=w.id),0) + COALESCE((SELECT SUM(y.amount) FROM transactions y WHERE y.user_id=$1 AND y.status='posted' AND y.to_wallet_id=w.id),0) AS balance FROM wallets w LEFT JOIN transactions t ON t.wallet_id=w.id AND t.user_id=$1 AND t.status='posted' AND t.transaction_type IN ('income','expense') WHERE w.user_id=$1 GROUP BY w.id ORDER BY w.is_default DESC,w.name",[uid]
    );
    return res.json({wallets:result.rows});
  }
  const name=String(req.body?.name||"").trim().slice(0,60);
  const walletType=String(req.body?.wallet_type||"other");
  const opening=Number(req.body?.opening_balance||0);
  if(!name || !["cash","bank","ewallet","other"].includes(walletType) || !Number.isSafeInteger(opening) || opening<0 || opening>1000000000000) return res.status(400).json({error:"Data dompet tidak valid."});
  try {
    const id=crypto.randomUUID();
    await db.query("INSERT INTO wallets (id,user_id,name,wallet_type,opening_balance,is_default) VALUES ($1,$2,$3,$4,$5,false)",[id,uid,name,walletType,opening]);
    const result=await db.query("SELECT id,name,wallet_type,opening_balance,is_default FROM wallets WHERE id=$1 AND user_id=$2",[id,uid]);
    return res.status(201).json({wallet:result.rows[0]});
  } catch (_) {
    return res.status(409).json({error:"Nama dompet sudah digunakan atau tidak dapat disimpan."});
  }
}