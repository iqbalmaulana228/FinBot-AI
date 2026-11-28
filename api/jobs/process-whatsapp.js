import { db } from "hatchable";
import { processFinanceCommand } from "lib/commands";
import { sendWhatsAppMessage, normalizePhone, readSecret } from "lib/whatsapp";
import { hashText } from "lib/finance";

export const access = "scheduler";
export const methods = ["POST"];

async function reply(to,text,userId=null){
  const result=await sendWhatsAppMessage(to,text);
  if(userId){
    await db.query(
      "INSERT INTO outbound_messages (user_id,phone_number,message_text,status,provider_message_id,error_code,sent_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [userId,normalizePhone(to),String(text).slice(0,3500),result.ok?"sent":"failed",result.providerMessageId||null,result.ok?null:result.error,result.ok?new Date().toISOString():null]
    );
  }
  return result;
}

export default async function (req, res) {
  const eventId=String(req.body?.eventId||"");
  if(!/^[0-9a-f-]{36}$/i.test(eventId)) return res.status(400).json({error:"Invalid event id."});
  const claimed=await db.query(
    "UPDATE webhook_events SET status='processing',attempts=attempts+1,last_error=NULL WHERE id=$1 AND status IN ('received','failed') RETURNING payload",
    [eventId]
  );
  if(!claimed.rows[0]) return res.json({ok:true,skipped:true});
  const payload=claimed.rows[0].payload || {};
  const message=payload.message || {};
  const sender=normalizePhone(message.from);
  const text=message.type==="text" ? String(message.text?.body||"").trim().slice(0,2000) : "";
  try{
    const configuredPhoneId=await readSecret("WHATSAPP_PHONE_NUMBER_ID");
    if(configuredPhoneId && String(payload.phone_number_id)!==String(configuredPhoneId)){
      await db.query("UPDATE webhook_events SET status='failed',last_error='phone_number_id_mismatch' WHERE id=$1",[eventId]);
      return res.status(403).json({error:"Phone number mismatch."});
    }
    if(!sender) throw new Error("invalid_sender");

    const linkMatch=text.match(/^link\s+(\d{8})$/i);
    if(linkMatch){
      const codeHash=await hashText(linkMatch[1]);
      const pending=await db.query("SELECT id,user_id FROM pending_whatsapp_links WHERE code_hash=$1 AND expires_at>now() LIMIT 1",[codeHash]);
      if(!pending.rows[0]){
        await reply(sender,"Kode pengaitan tidak ditemukan atau sudah kedaluwarsa. Buat kode baru dari Settings FinBot.",null);
      }else{
        const userId=String(pending.rows[0].user_id);
        try{
          await db.query(
            "INSERT INTO whatsapp_identities (user_id,phone_number) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET phone_number=EXCLUDED.phone_number,verified_at=now()",
            [userId,sender]
          );
          await db.query("DELETE FROM pending_whatsapp_links WHERE id=$1",[pending.rows[0].id]);
          await reply(sender,"WhatsApp berhasil dihubungkan ke akun FinBot Anda. Kirim transaksi seperti: makan siang 35rb tunai.",userId);
        }catch(_){
          await reply(sender,"Nomor WhatsApp ini sudah terhubung ke akun lain. Hubungi pemilik akun untuk pemeriksaan.",null);
        }
      }
      await db.query("UPDATE webhook_events SET status='completed',processed_at=now() WHERE id=$1",[eventId]);
      return res.json({ok:true,link_flow:true});
    }

    const identity=await db.query("SELECT user_id FROM whatsapp_identities WHERE phone_number=$1 LIMIT 1",[sender]);
    if(!identity.rows[0]){
      await reply(sender,"Nomor ini belum terhubung. Buka FinBot AI → Settings → WhatsApp, buat kode pengaitan, lalu kirim: LINK 12345678.",null);
      await db.query("UPDATE webhook_events SET status='completed',processed_at=now() WHERE id=$1",[eventId]);
      return res.json({ok:true,unlinked:true});
    }

    const userId=String(identity.rows[0].user_id);
    const providerMessageId=String(message.id||"");
    const stored=await db.query(
      "INSERT INTO inbound_messages (user_id,provider_message_id,phone_number,message_text,processing_status) VALUES ($1,$2,$3,$4,'processing') ON CONFLICT (provider_message_id) DO UPDATE SET processing_status='processing',updated_at=now() WHERE inbound_messages.processing_status='failed' RETURNING id",
      [userId,providerMessageId,sender,text || "[media message]"]
    );
    if(!stored.rows[0]){
      await db.query("UPDATE webhook_events SET status='completed',processed_at=now() WHERE id=$1",[eventId]);
      return res.json({ok:true,duplicate_message:true});
    }

    if(message.type!=="text"){
      const unsupported="Saat ini saya menerima pesan teks untuk pencatatan. Dukungan foto nota dan voice note akan diaktifkan pada tahap berikutnya.";
      await db.query("UPDATE inbound_messages SET processing_status='needs_clarification' WHERE id=$1",[stored.rows[0].id]);
      await reply(sender,unsupported,userId);
    }else{
      const result=await processFinanceCommand({userId,text,source:"whatsapp",sourceMessageId:providerMessageId});
      await db.query(
        "UPDATE inbound_messages SET processing_status=$1,ai_intent=$2,parser_payload=$3::jsonb,updated_at=now() WHERE id=$4",
        [result.status==="saved" || result.status==="answered" || result.status==="confirmation_required" || result.status==="cancelled" ? "completed" : (result.status==="needs_clarification" || result.status==="ambiguous" ? "needs_clarification" : "failed"),result.parsed?.intent||null,JSON.stringify(result.parsed||{}),stored.rows[0].id]
      );
      await reply(sender,result.reply,userId);
    }
    await db.query("UPDATE webhook_events SET status='completed',processed_at=now() WHERE id=$1",[eventId]);
    return res.json({ok:true});
  }catch(error){
    console.error("WhatsApp worker failed",{eventId,code:error.code||"processing_error"});
    await db.query("UPDATE inbound_messages SET processing_status='failed',error_code=$1,updated_at=now() WHERE provider_message_id=$2 AND processing_status='processing'",[String(error.code||"processing_error").slice(0,80),String(message.id||"")]);
    await db.query("UPDATE webhook_events SET status='failed',last_error=$1 WHERE id=$2",[String(error.code||"processing_error").slice(0,80),eventId]);
    return res.status(500).json({error:"Message processing failed."});
  }
}