import { db } from "hatchable";
import { createTransaction } from "lib/finance";

export const access = "user";
export const methods = ["GET","POST"];

export default async function (req, res) {
  const uid = String(req.user.id);
  if (req.method === "POST") {
    try {
      const row = await createTransaction({
        userId:uid,
        input:req.body || {},
        source:"web",
        actorReference:req.user.email || null
      });
      return res.status(201).json({transaction:row});
    } catch (error) {
      return res.status(error.status || 500).json({error:error.status ? error.message : "Transaksi gagal disimpan."});
    }
  }

  const params = [uid];
  const where = ["t.user_id=$1"];
  const query = String(req.query.q || "").trim().slice(0,100);
  const type = String(req.query.type || "");
  const source = String(req.query.source || "");
  const from = String(req.query.from || "");
  const to = String(req.query.to || "");
  const includeDeleted = req.query.include_deleted === "true";
  where.push(includeDeleted ? "t.status IN ('posted','deleted')" : "t.status='posted'");
  if (query) { params.push("%"+query+"%"); where.push("(t.description ILIKE $"+params.length+" OR c.name ILIKE $"+params.length+")"); }
  if (["income","expense","transfer"].includes(type)) { params.push(type); where.push("t.transaction_type=$"+params.length); }
  if (["web","whatsapp"].includes(source)) { params.push(source); where.push("t.source=$"+params.length); }
  if (from && !Number.isNaN(Date.parse(from))) { params.push(from); where.push("t.occurred_at >= $"+params.length); }
  if (to && !Number.isNaN(Date.parse(to))) { params.push(to); where.push("t.occurred_at < ($"+params.length+"::date + interval '1 day')"); }
  const limitRaw = Number(req.query.limit || 100);
  const limit = Math.max(1,Math.min(200,Number.isFinite(limitRaw)?Math.floor(limitRaw):100));
  params.push(limit);
  const result = await db.query(
    "SELECT t.id,t.transaction_type,t.amount,t.currency,t.to_amount,t.to_currency,t.exchange_rate,t.description,t.category_id,t.wallet_id,t.from_wallet_id,t.to_wallet_id,t.occurred_at,t.source,t.status,t.version,t.deleted_at,c.name AS category_name,c.icon AS category_icon,w.name AS wallet_name,w.currency AS wallet_currency,fw.name AS from_wallet_name,fw.currency AS from_wallet_currency,tw.name AS to_wallet_name,tw.currency AS to_wallet_currency FROM transactions t LEFT JOIN categories c ON c.id=t.category_id LEFT JOIN wallets w ON w.id=t.wallet_id LEFT JOIN wallets fw ON fw.id=t.from_wallet_id LEFT JOIN wallets tw ON tw.id=t.to_wallet_id WHERE "+where.join(" AND ")+" ORDER BY t.occurred_at DESC LIMIT $"+params.length,
    params
  );
  res.setHeader("Cache-Control","no-store");
  return res.json({transactions:result.rows});
}