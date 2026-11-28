import { db } from "hatchable";
import { ensureDefaults } from "lib/finance";

export const access = "user";
export const methods = ["GET"];

export default async function (req, res) {
  const userId = String(req.user.id);
  await ensureDefaults(userId);
  const [wallets,categories,identity] = await Promise.all([
    db.query("SELECT id,name,wallet_type,opening_balance,currency,is_default,is_archived FROM wallets WHERE user_id=$1 AND is_archived=false ORDER BY is_default DESC, name ASC",[userId]),
    db.query("SELECT id,name,category_type,icon,color FROM categories WHERE user_id=$1 ORDER BY category_type,name",[userId]),
    db.query("SELECT phone_number,verified_at FROM whatsapp_identities WHERE user_id=$1 LIMIT 1",[userId])
  ]);
  res.setHeader("Cache-Control","no-store");
  return res.json({
    user:{email:req.user.email || "",name:req.user.name || ""},
    wallets:wallets.rows,
    categories:categories.rows,
    whatsapp:identity.rows[0] || null,
    timezone:"Asia/Jakarta",
    currency:"IDR"
  });
}