import { db } from "hatchable";
import { CURRENCIES, getIdrRates, isSupportedCurrency } from "lib/currency";

export const access = "user";
export const methods = ["GET","POST"];

export default async function (req, res) {
  const uid = String(req.user.id);
  if (req.method === "GET") {
    const [result,fx] = await Promise.all([
      db.query(
        "SELECT w.id,w.name,w.wallet_type,w.opening_balance,w.currency,w.is_default,w.is_archived,w.opening_balance + COALESCE(SUM(CASE WHEN t.transaction_type='income' THEN t.amount WHEN t.transaction_type='expense' THEN -t.amount ELSE 0 END),0) - COALESCE((SELECT SUM(x.amount) FROM transactions x WHERE x.user_id=$1 AND x.status='posted' AND x.from_wallet_id=w.id),0) + COALESCE((SELECT SUM(COALESCE(y.to_amount,y.amount)) FROM transactions y WHERE y.user_id=$1 AND y.status='posted' AND y.to_wallet_id=w.id),0) AS balance FROM wallets w LEFT JOIN transactions t ON t.wallet_id=w.id AND t.user_id=$1 AND t.status='posted' AND t.transaction_type IN ('income','expense') WHERE w.user_id=$1 GROUP BY w.id ORDER BY w.is_default DESC,w.name",
        [uid]
      ),
      getIdrRates(uid)
    ]);
    return res.json({
      wallets:result.rows.map(wallet => ({
        ...wallet,
        opening_balance:Number(wallet.opening_balance || 0),
        balance:Number(wallet.balance || 0),
        balance_idr:fx.rates[wallet.currency] ? Number(wallet.balance || 0) * fx.rates[wallet.currency] : null
      })),
      fx:{as_of:fx.as_of,available:fx.available,stale:fx.stale}
    });
  }

  const name=String(req.body?.name||"").trim().slice(0,60);
  const walletType=String(req.body?.wallet_type||"other");
  const currency=String(req.body?.currency||"IDR").toUpperCase();
  const opening=Number(req.body?.opening_balance||0);
  const digits=CURRENCIES.find(item=>item.code===currency)?.digits ?? 2;
  const decimals=String(opening).split(".")[1]?.length || 0;
  if(!name || !["cash","bank","ewallet","other"].includes(walletType) || !isSupportedCurrency(currency) || !Number.isFinite(opening) || opening<0 || opening>1000000000000 || decimals>digits) {
    return res.status(400).json({error:"Data dompet atau mata uang tidak valid."});
  }
  try {
    if(currency!=="IDR") {
      const fx=await getIdrRates(uid);
      if(!fx.rates[currency]) return res.status(503).json({error:"Kurs " + currency + " belum tersedia. Coba lagi setelah kurs diperbarui."});
    }
    const id=crypto.randomUUID();
    await db.query(
      "INSERT INTO wallets (id,user_id,name,wallet_type,opening_balance,currency,is_default) VALUES ($1,$2,$3,$4,$5,$6,false)",
      [id,uid,name,walletType,opening,currency]
    );
    const result=await db.query("SELECT id,name,wallet_type,opening_balance,currency,is_default FROM wallets WHERE id=$1 AND user_id=$2",[id,uid]);
    return res.status(201).json({wallet:result.rows[0]});
  } catch (error) {
    if(error.status) return res.status(error.status).json({error:error.message});
    return res.status(409).json({error:"Nama dompet sudah digunakan atau tidak dapat disimpan."});
  }
}