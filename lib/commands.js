import { db } from "hatchable";
import { getIdrRates, convertCurrency } from "lib/currency";
import { parseFinanceIntent } from "lib/ai";
import { ensureDefaults, createTransaction, updateTransaction, setTransactionDeleted, createPendingAction, hashText } from "lib/finance";

function formatAmount(amount,currency="IDR"){
  return new Intl.NumberFormat("id-ID",{style:"currency",currency,maximumFractionDigits:["IDR","JPY","KRW"].includes(currency)?0:2}).format(Number(amount||0));
}

async function findWallet(userId, name) {
  if (name) {
    const exact = await db.query("SELECT id,name,currency FROM wallets WHERE user_id=$1 AND lower(name)=lower($2) AND is_archived=false LIMIT 1",[userId,name]);
    if (exact.rows[0]) return exact.rows[0];
  }
  const fallback = await db.query("SELECT id,name,currency FROM wallets WHERE user_id=$1 AND is_default=true AND is_archived=false LIMIT 1",[userId]);
  return fallback.rows[0] || null;
}

async function findCategory(userId, name, type) {
  if (name) {
    const exact = await db.query("SELECT id,name FROM categories WHERE user_id=$1 AND category_type=$2 AND lower(name)=lower($3) LIMIT 1",[userId,type,name]);
    if (exact.rows[0]) return exact.rows[0];
  }
  const generic = await db.query("SELECT id,name FROM categories WHERE user_id=$1 AND category_type=$2 AND name='Lainnya' LIMIT 1",[userId,type]);
  return generic.rows[0] || null;
}

async function findMatches(userId, searchTerm) {
  const term = String(searchTerm || "").trim().slice(0,100);
  if (!term) return [];
  const words = term.split(/\s+/).filter(w=>w.length>2).slice(0,4);
  if (!words.length) return [];
  const clauses = words.map((_,i)=>"description ILIKE $"+(i+2)).join(" AND ");
  const params = [userId,...words.map(w=>"%"+w+"%")];
  const result = await db.query("SELECT id,description,amount,currency,transaction_type,occurred_at,version FROM transactions WHERE user_id=$1 AND status='posted' AND "+clauses+" ORDER BY occurred_at DESC LIMIT 5",params);
  return result.rows;
}

async function buildUpdatePayload(userId, parsed, existingType, existingCurrency="IDR") {
  const updates = parsed.updates || {};
  const payload = {};
  if (updates.amount_idr != null && existingCurrency !== "IDR") return {error:"Untuk mengubah nominal transaksi "+existingCurrency+", gunakan form web agar satuan mata uang tidak tertukar."};
  if (updates.amount_idr != null) payload.amount = Number(updates.amount_idr);
  if (updates.description) payload.description = String(updates.description).slice(0,240);
  if (updates.occurred_at) payload.occurred_at = updates.occurred_at;
  if (updates.category_name) {
    const type = parsed.transaction_type || existingType || "expense";
    const category = await findCategory(userId,updates.category_name,type);
    if (!category) return { error:"Kategori tujuan tidak ditemukan. Pilih kategori di website terlebih dahulu." };
    payload.category_id = category.id;
  }
  if (updates.wallet_name) {
    const wallet = await findWallet(userId,updates.wallet_name);
    if (!wallet) return { error:"Dompet tujuan tidak ditemukan. Pilih dompet di website terlebih dahulu." };
    if ((wallet.currency || "IDR") !== (existingCurrency || "IDR")) return {error:"Pindah dompet dengan mata uang berbeda perlu dibuat sebagai transaksi baru agar nilai tukarnya tercatat."};
    payload.wallet_id = wallet.id;
  }
  if (!Object.keys(payload).length) return { error:"Sebutkan bagian transaksi yang ingin diubah, misalnya nominal atau keterangan." };
  return { payload };
}

async function confirmAction(userId, code, source) {
  const codeHash = await hashText(code);
  const result = await db.query(
    "SELECT * FROM pending_actions WHERE user_id=$1 AND code_hash=$2 AND status='pending' AND expires_at>now() LIMIT 1",
    [userId,codeHash]
  );
  const pending = result.rows[0];
  if (!pending) {
    const attempt = await db.query("UPDATE pending_actions SET attempts=attempts+1,status=CASE WHEN attempts+1>=5 THEN 'expired' ELSE status END WHERE user_id=$1 AND status='pending' AND expires_at>now() RETURNING attempts", [userId]);
    const locked = attempt.rows.some(row => Number(row.attempts) >= 5);
    return { reply:locked ? "Batas percobaan tercapai. Buat permintaan perubahan baru." : "Kode tidak cocok atau kedaluwarsa. Periksa kode dan coba lagi.",status:"not_found" };
  }
  try {
    if (pending.action_type === "delete") {
      await setTransactionDeleted({userId,transactionId:pending.transaction_id,source,actorReference:"whatsapp-confirmation"});
    } else if (pending.action_type === "update") {
      await updateTransaction({userId,transactionId:pending.transaction_id,input:pending.action_payload,source,actorReference:"whatsapp-confirmation"});
    } else if (pending.action_type === "restore") {
      await setTransactionDeleted({userId,transactionId:pending.transaction_id,source,actorReference:"whatsapp-confirmation",restore:true});
    }
    await db.query("UPDATE pending_actions SET status='confirmed' WHERE id=$1 AND user_id=$2 AND status='pending'",[pending.id,userId]);
    return {reply:"Perubahan berhasil disimpan. Catatan keuangan Anda sudah diperbarui.",status:"completed"};
  } catch (error) {
    await db.query("UPDATE pending_actions SET status='cancelled' WHERE id=$1 AND user_id=$2 AND status='pending'",[pending.id,userId]);
    return {reply:error.status ? error.message : "Perubahan gagal diproses. Silakan coba kembali dari website.",status:"failed"};
  }
}

export async function processFinanceCommand({userId,text,source="web",sourceMessageId=null}) {
  const uid = String(userId);
  const raw = String(text || "").trim().slice(0,2000);
  await ensureDefaults(uid);
  const confirm = raw.match(/^(?:konfirmasi|confirm|ya)\s+(\d{8})$/i);
  const cancel = raw.match(/^(?:batal|cancel|tidak)\s+(\d{8})$/i);
  if (confirm) return confirmAction(uid,confirm[1],source);
  if (cancel) {
    const hash = await hashText(cancel[1]);
    const result = await db.query("UPDATE pending_actions SET status='cancelled' WHERE user_id=$1 AND code_hash=$2 AND status='pending' AND expires_at>now() RETURNING id",[uid,hash]);
    return {reply:result.rowCount ? "Permintaan perubahan dibatalkan. Tidak ada transaksi yang diubah." : "Kode pembatalan tidak ditemukan atau sudah kedaluwarsa.",status:result.rowCount ? "cancelled" : "not_found"};
  }

  const parsed = await parseFinanceIntent(raw,uid);
  if (parsed.intent === "CREATE_TRANSACTION") {
    if (!Number.isSafeInteger(Number(parsed.amount_idr)) || Number(parsed.amount_idr)<=0) {
      return {reply:"Saya belum menemukan nominal yang pasti. Contoh: makan siang 35rb tunai.",status:"needs_clarification",parsed};
    }
    if (parsed.transaction_type === "transfer") {
      return {reply:"Transfer perlu dompet asal dan tujuan. Catat melalui menu Transaksi agar kedua sisi saldo tervalidasi.",status:"needs_clarification",parsed};
    }
    const wallet = await findWallet(uid,parsed.wallet_name);
    if (!wallet) return {reply:"Dompet belum tersedia. Tambahkan dompet terlebih dahulu di menu Wallets.",status:"needs_clarification",parsed};
    if ((wallet.currency || "IDR") !== "IDR") {
      return {reply:"Dompet "+wallet.name+" menggunakan "+wallet.currency+". Catat transaksi mata uang asing melalui form web agar nominal dan kurs tersimpan akurat.",status:"needs_clarification",parsed};
    }
    const category = await findCategory(uid,parsed.category_name,parsed.transaction_type || "expense");
    if (!category) return {reply:"Kategori belum tersedia. Buat kategori terlebih dahulu di website.",status:"needs_clarification",parsed};
    const occurredAt = parsed.occurred_at && !Number.isNaN(Date.parse(parsed.occurred_at)) ? new Date(parsed.occurred_at).toISOString() : new Date().toISOString();
    try {
      const transaction = await createTransaction({
        userId:uid,source,sourceMessageId,
        input:{transaction_type:parsed.transaction_type || "expense",amount:Number(parsed.amount_idr),description:String(parsed.description || raw).slice(0,240),category_id:category.id,wallet_id:wallet.id,occurred_at:occurredAt}
      });
      const label = transaction.transaction_type === "income" ? "Pemasukan" : "Pengeluaran";
      return {reply:label+" tersimpan: "+transaction.description+" sebesar Rp"+Number(transaction.amount).toLocaleString("id-ID")+". Dompet: "+wallet.name+".",status:"saved",transaction,parsed};
    } catch (error) {
      return {reply:error.status ? error.message : "Transaksi belum tersimpan. Silakan coba lagi.",status:"failed",parsed};
    }
  }

  if (parsed.intent === "UPDATE_TRANSACTION" || parsed.intent === "DELETE_TRANSACTION") {
    const matches = await findMatches(uid,parsed.search_term || parsed.description);
    if (matches.length === 0) return {reply:"Saya belum menemukan transaksi yang cocok. Coba sertakan nama, tanggal, atau nominal yang lebih spesifik.",status:"not_found",parsed};
    if (matches.length > 1) {
      const list = matches.map((m,i)=>(i+1)+". "+m.description+" · "+formatAmount(m.amount,m.currency||"IDR")+" · "+new Date(m.occurred_at).toLocaleDateString("id-ID")).join("\n");
      return {reply:"Ada beberapa transaksi yang mirip. Perjelas tanggal atau nominalnya:\n"+list,status:"ambiguous",matches,parsed};
    }
    const match = matches[0];
    let actionType = "delete";
    let actionPayload = {};
    if (parsed.intent === "UPDATE_TRANSACTION") {
      const result = await buildUpdatePayload(uid,parsed,matches[0].transaction_type,matches[0].currency||"IDR");
      if (result.error) return {reply:result.error,status:"needs_clarification",parsed};
      actionType = "update";
      actionPayload = result.payload;
    }
    const code = await createPendingAction({userId:uid,transactionId:match.id,actionType,payload:actionPayload});
    return {
      reply:"Transaksi ditemukan: "+match.description+" · Rp"+Number(match.amount).toLocaleString("id-ID")+".\nUntuk "+(actionType==="delete"?"menghapus":"merevisi")+" transaksi ini, balas KONFIRMASI "+code+". Untuk membatalkan, balas BATAL "+code+". Kode berlaku 10 menit.",
      status:"confirmation_required",pending_code:code,matched_transaction:match,parsed
    };
  }

  if (parsed.intent === "GET_BALANCE") {
    const result = await db.query("SELECT w.name,w.currency,w.opening_balance + COALESCE(SUM(CASE WHEN t.transaction_type='income' THEN t.amount WHEN t.transaction_type='expense' THEN -t.amount ELSE 0 END),0) - COALESCE((SELECT SUM(x.amount) FROM transactions x WHERE x.user_id=$1 AND x.status='posted' AND x.from_wallet_id=w.id),0) + COALESCE((SELECT SUM(COALESCE(y.to_amount,y.amount)) FROM transactions y WHERE y.user_id=$1 AND y.status='posted' AND y.to_wallet_id=w.id),0) AS balance FROM wallets w LEFT JOIN transactions t ON t.wallet_id=w.id AND t.user_id=$1 AND t.status='posted' AND t.transaction_type IN ('income','expense') WHERE w.user_id=$1 AND w.is_archived=false GROUP BY w.id ORDER BY w.name",[uid]);
    const summary = result.rows.map(w=>{
      const currency=w.currency||"IDR";
      return w.name+": "+new Intl.NumberFormat("id-ID",{style:"currency",currency,maximumFractionDigits:["IDR","JPY","KRW"].includes(currency)?0:2}).format(Number(w.balance));
    }).join("\n");
    return {reply:"Saldo dompet Anda saat ini:\n"+(summary || "Belum ada dompet."),status:"answered",parsed};
  }

  if (parsed.intent === "GET_REPORT") {
    const [result,fx] = await Promise.all([
      db.query("SELECT transaction_type,currency,COALESCE(SUM(amount),0) AS total FROM transactions WHERE user_id=$1 AND status='posted' AND date_trunc('month',occurred_at AT TIME ZONE 'Asia/Jakarta')=date_trunc('month',now() AT TIME ZONE 'Asia/Jakarta') AND transaction_type IN ('income','expense') GROUP BY transaction_type,currency",[uid]),
      getIdrRates(uid)
    ]);
    let income=0,expense=0;
    for(const row of result.rows){
      if(!fx.rates[row.currency||"IDR"]) return {reply:"Kurs "+row.currency+" belum tersedia. Perbarui kurs melalui Settings terlebih dahulu.",status:"needs_clarification",parsed};
      const converted=convertCurrency(Number(row.total||0),row.currency||"IDR","IDR",fx.rates);
      if(row.transaction_type==="income") income+=converted; else expense+=converted;
    }
    return {reply:"Ringkasan bulan ini (ekuivalen IDR):\nPemasukan: "+formatAmount(income)+"\nPengeluaran: "+formatAmount(expense)+"\nSelisih: "+formatAmount(income-expense),status:"answered",parsed};
  }

  if (parsed.intent === "SEARCH_TRANSACTION") {
    const matches = await findMatches(uid,parsed.search_term || parsed.description);
    if (!matches.length) return {reply:"Tidak ada transaksi yang cocok dengan pencarian tersebut.",status:"not_found",parsed};
    const list = matches.map(m=>m.description+" · "+formatAmount(m.amount,m.currency||"IDR")+" · "+new Date(m.occurred_at).toLocaleDateString("id-ID")).join("\n");
    return {reply:"Transaksi yang ditemukan:\n"+list,status:"answered",matches,parsed};
  }

  return {reply:"Saya belum memahami perintahnya. Coba: makan siang 35rb tunai, gaji masuk 8 juta, saldo saya, atau revisi bensin tadi jadi 80rb.",status:"needs_clarification",parsed};
}