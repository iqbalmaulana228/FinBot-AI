import { db } from "hatchable";

export const DEFAULT_WALLETS = [
  { name: "Tunai", wallet_type: "cash", opening_balance: 0, is_default: true },
  { name: "BCA", wallet_type: "bank", opening_balance: 0, is_default: false },
  { name: "GoPay", wallet_type: "ewallet", opening_balance: 0, is_default: false }
];

export const DEFAULT_CATEGORIES = [
  ["Makanan & Minuman","expense","utensils","#e9f4ed"],
  ["Transportasi","expense","car","#eaf0ff"],
  ["Belanja","expense","shopping-bag","#fff3e5"],
  ["Tagihan & Utilitas","expense","receipt","#f1edff"],
  ["Kesehatan","expense","heart-pulse","#ffeded"],
  ["Hiburan","expense","clapperboard","#fceeff"],
  ["Pendidikan","expense","book-open","#e8f5ff"],
  ["Rumah Tangga","expense","house","#f3f1ea"],
  ["Lainnya","expense","circle","#eef1f5"],
  ["Gaji","income","wallet","#e5f5ed"],
  ["Bonus","income","sparkles","#edf1ff"],
  ["Freelance","income","laptop","#e8f5ff"],
  ["Investasi","income","chart-line","#f1edff"],
  ["Lainnya","income","circle","#eef1f5"]
];

export function asId(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function validateTransaction(input) {
  const errors = [];
  const type = String(input?.transaction_type || "");
  const amount = Number(input?.amount);
  const description = String(input?.description || "").trim();
  if (!["income","expense","transfer"].includes(type)) errors.push("Jenis transaksi tidak valid.");
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 1000000000000) errors.push("Nominal harus berupa bilangan Rupiah positif.");
  if (!description || description.length > 240) errors.push("Keterangan wajib diisi (maksimal 240 karakter).");
  if (!input?.occurred_at || Number.isNaN(Date.parse(input.occurred_at))) errors.push("Tanggal transaksi tidak valid.");
  if (input?.occurred_at && Date.parse(input.occurred_at) > Date.now() + 86400000) errors.push("Tanggal transaksi tidak boleh lebih dari satu hari ke depan.");
  if (type === "transfer") {
    if (!asId(input.from_wallet_id) || !asId(input.to_wallet_id)) errors.push("Dompet asal dan tujuan wajib dipilih.");
    if (input.from_wallet_id === input.to_wallet_id) errors.push("Dompet asal dan tujuan harus berbeda.");
  } else if (!asId(input.wallet_id)) {
    errors.push("Dompet wajib dipilih.");
  } else if (!asId(input.category_id)) {
    errors.push("Kategori wajib dipilih.");
  }
  return errors;
}

export async function ensureDefaults(userId) {
  const uid = String(userId);
  for (const wallet of DEFAULT_WALLETS) {
    await db.query(
      "INSERT INTO wallets (user_id, name, wallet_type, opening_balance, is_default) SELECT $1, $2, $3, $4, $5 WHERE NOT EXISTS (SELECT 1 FROM wallets WHERE user_id = $1 AND name = $2)",
      [uid, wallet.name, wallet.wallet_type, wallet.opening_balance, wallet.is_default]
    );
  }
  for (const category of DEFAULT_CATEGORIES) {
    await db.query(
      "INSERT INTO categories (user_id, name, category_type, icon, color) SELECT $1, $2, $3, $4, $5 WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id = $1 AND name = $2 AND category_type = $3)",
      [uid, category[0], category[1], category[2], category[3]]
    );
  }
}

export async function getOwnedWallet(userId, walletId) {
  const result = await db.query(
    "SELECT id, name, wallet_type, opening_balance, is_default FROM wallets WHERE id = $1 AND user_id = $2 AND is_archived = false LIMIT 1",
    [walletId, String(userId)]
  );
  return result.rows[0] || null;
}

export async function getOwnedCategory(userId, categoryId, type) {
  const result = await db.query(
    "SELECT id, name, category_type FROM categories WHERE id = $1 AND user_id = $2 AND category_type = $3 LIMIT 1",
    [categoryId, String(userId), type]
  );
  return result.rows[0] || null;
}

export async function createTransaction({ userId, input, source = "web", sourceMessageId = null, actorReference = null }) {
  const uid = String(userId);
  if (sourceMessageId) {
    const existing = await db.query("SELECT * FROM transactions WHERE user_id=$1 AND source_message_id=$2 LIMIT 1", [uid, sourceMessageId]);
    if (existing.rows[0]) return existing.rows[0];
  }
  const errors = validateTransaction(input);
  if (errors.length) {
    const error = new Error(errors.join(" "));
    error.status = 400;
    throw error;
  }

  if (input.transaction_type === "transfer") {
    const from = await getOwnedWallet(uid, input.from_wallet_id);
    const to = await getOwnedWallet(uid, input.to_wallet_id);
    if (!from || !to) {
      const error = new Error("Dompet transfer tidak ditemukan.");
      error.status = 400;
      throw error;
    }
  } else {
    const wallet = await getOwnedWallet(uid, input.wallet_id);
    const category = await getOwnedCategory(uid, input.category_id, input.transaction_type);
    if (!wallet || !category) {
      const error = new Error("Dompet atau kategori tidak ditemukan.");
      error.status = 400;
      throw error;
    }
  }

  const id = crypto.randomUUID();
  const occurredAt = new Date(input.occurred_at).toISOString();
  const params = [
    id, uid, input.transaction_type, Number(input.amount), String(input.description).trim(),
    input.category_id || null, input.wallet_id || null, input.from_wallet_id || null,
    input.to_wallet_id || null, occurredAt, source, sourceMessageId
  ];
  await db.transaction([
    {
      sql: "INSERT INTO transactions (id, user_id, transaction_type, amount, description, category_id, wallet_id, from_wallet_id, to_wallet_id, occurred_at, source, source_message_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
      params
    },
    {
      sql: "INSERT INTO audit_logs (user_id, transaction_id, action, old_data, new_data, source, actor_reference) VALUES ($1,$2,'create',NULL,$3::jsonb,$4,$5)",
      params: [uid, id, JSON.stringify({
        transaction_type: input.transaction_type, amount: Number(input.amount),
        description: String(input.description).trim(), category_id: input.category_id || null,
        wallet_id: input.wallet_id || null, from_wallet_id: input.from_wallet_id || null,
        to_wallet_id: input.to_wallet_id || null, occurred_at: occurredAt
      }), source, actorReference]
    }
  ]);

  const created = await db.query("SELECT * FROM transactions WHERE id = $1 AND user_id = $2", [id, uid]);
  return created.rows[0];
}

export async function updateTransaction({ userId, transactionId, input, source = "web", actorReference = null }) {
  const uid = String(userId);
  const currentResult = await db.query(
    "SELECT * FROM transactions WHERE id = $1 AND user_id = $2 AND status = 'posted' LIMIT 1",
    [transactionId, uid]
  );
  const current = currentResult.rows[0];
  if (!current) {
    const error = new Error("Transaksi tidak ditemukan atau sudah dihapus.");
    error.status = 404;
    throw error;
  }

  const next = {
    transaction_type: input.transaction_type || current.transaction_type,
    amount: input.amount == null ? Number(current.amount) : Number(input.amount),
    description: input.description == null ? current.description : String(input.description).trim(),
    category_id: input.category_id === undefined ? current.category_id : input.category_id,
    wallet_id: input.wallet_id === undefined ? current.wallet_id : input.wallet_id,
    from_wallet_id: input.from_wallet_id === undefined ? current.from_wallet_id : input.from_wallet_id,
    to_wallet_id: input.to_wallet_id === undefined ? current.to_wallet_id : input.to_wallet_id,
    occurred_at: input.occurred_at || current.occurred_at
  };

  const errors = validateTransaction(next);
  if (errors.length) {
    const error = new Error(errors.join(" "));
    error.status = 400;
    throw error;
  }
  if (next.transaction_type === "transfer") {
    if (!(await getOwnedWallet(uid, next.from_wallet_id)) || !(await getOwnedWallet(uid, next.to_wallet_id))) {
      const error = new Error("Dompet transfer tidak ditemukan.");
      error.status = 400;
      throw error;
    }
    next.category_id = null;
    next.wallet_id = null;
  } else {
    if (!(await getOwnedWallet(uid, next.wallet_id)) || !(await getOwnedCategory(uid, next.category_id, next.transaction_type))) {
      const error = new Error("Dompet atau kategori tidak ditemukan.");
      error.status = 400;
      throw error;
    }
    next.from_wallet_id = null;
    next.to_wallet_id = null;
  }

  const oldData = JSON.stringify(current);
  const newData = JSON.stringify(next);
  const newVersion = Number(current.version) + 1;
  const result = await db.transaction([
    {
      sql: "UPDATE transactions SET transaction_type=$1, amount=$2, description=$3, category_id=$4, wallet_id=$5, from_wallet_id=$6, to_wallet_id=$7, occurred_at=$8, updated_at=now(), version=$9 WHERE id=$10 AND user_id=$11 AND status='posted' AND version=$12",
      params: [next.transaction_type,next.amount,next.description,next.category_id,next.wallet_id,next.from_wallet_id,next.to_wallet_id,new Date(next.occurred_at).toISOString(),newVersion,transactionId,uid,current.version]
    },
    {
      sql: "INSERT INTO audit_logs (user_id, transaction_id, action, old_data, new_data, source, actor_reference) SELECT $1,$2,'update',$3::jsonb,$4::jsonb,$5,$6 WHERE EXISTS (SELECT 1 FROM transactions WHERE id=$2 AND user_id=$1 AND version=$7)",
      params: [uid,transactionId,oldData,newData,source,actorReference,newVersion]
    }
  ]);
  if (result.results[0].rowCount === 0) {
    const error = new Error("Transaksi berubah di tempat lain. Muat ulang sebelum mencoba lagi.");
    error.status = 409;
    throw error;
  }
  const updated = await db.query("SELECT * FROM transactions WHERE id=$1 AND user_id=$2", [transactionId, uid]);
  return updated.rows[0];
}

export async function setTransactionDeleted({ userId, transactionId, source = "web", actorReference = null, restore = false }) {
  const uid = String(userId);
  const currentResult = await db.query(
    "SELECT * FROM transactions WHERE id=$1 AND user_id=$2 AND status=$3 LIMIT 1",
    [transactionId, uid, restore ? "deleted" : "posted"]
  );
  const current = currentResult.rows[0];
  if (!current) {
    const error = new Error("Transaksi tidak ditemukan atau statusnya sudah berubah.");
    error.status = 404;
    throw error;
  }

  const newStatus = restore ? "posted" : "deleted";
  const newVersion = Number(current.version) + 1;
  const oldData = JSON.stringify(current);
  const newData = JSON.stringify({ ...current, status: newStatus, deleted_at: restore ? null : new Date().toISOString(), version: newVersion });
  const result = await db.transaction([
    {
      sql: "UPDATE transactions SET status=$1, deleted_at=$2, updated_at=now(), version=$3 WHERE id=$4 AND user_id=$5 AND status=$6 AND version=$7",
      params: [newStatus,restore ? null : new Date().toISOString(),newVersion,transactionId,uid,restore ? "deleted" : "posted",current.version]
    },
    {
      sql: "INSERT INTO audit_logs (user_id, transaction_id, action, old_data, new_data, source, actor_reference) SELECT $1,$2,$3,$4::jsonb,$5::jsonb,$6,$7 WHERE EXISTS (SELECT 1 FROM transactions WHERE id=$2 AND user_id=$1 AND version=$8)",
      params: [uid,transactionId,restore ? "restore" : "delete",oldData,newData,source,actorReference,newVersion]
    }
  ]);
  if (result.results[0].rowCount === 0) {
    const error = new Error("Transaksi berubah di tempat lain. Muat ulang sebelum mencoba lagi.");
    error.status = 409;
    throw error;
  }
  return { id: transactionId, status: newStatus, version: newVersion };
}

export async function createPendingAction({ userId, transactionId, actionType, payload = {} }) {
  const uid = String(userId);
  await db.query("UPDATE pending_actions SET status='cancelled' WHERE user_id=$1 AND status='pending'", [uid]);
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const code = String((((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0) % 100000000).padStart(8, "0");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  const codeHash = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2,"0")).join("");
  await db.query(
    "INSERT INTO pending_actions (user_id, transaction_id, action_type, action_payload, code_hash, expires_at) VALUES ($1,$2,$3,$4::jsonb,$5,now() + interval '10 minutes')",
    [uid,transactionId,actionType,JSON.stringify(payload),codeHash]
  );
  return code;
}

export async function hashText(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(value)));
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2,"0")).join("");
}