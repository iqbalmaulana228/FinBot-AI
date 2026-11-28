import { db } from "hatchable";
import { hashText } from "lib/finance";

export const access = "user";
export const methods = ["POST","DELETE"];

export default async function (req, res) {
  const uid=String(req.user.id);
  if(req.method==="DELETE"){
    await db.query("DELETE FROM whatsapp_identities WHERE user_id=$1",[uid]);
    await db.query("DELETE FROM pending_whatsapp_links WHERE user_id=$1",[uid]);
    return res.json({ok:true});
  }
  const bytes=new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const number=((bytes[0]<<24)|(bytes[1]<<16)|(bytes[2]<<8)|bytes[3])>>>0;
  const code=String(number%100000000).padStart(8,"0");
  const codeHash=await hashText(code);
  await db.query(
    "INSERT INTO pending_whatsapp_links (user_id,code_hash,expires_at) VALUES ($1,$2,now()+interval '10 minutes') ON CONFLICT (user_id) DO UPDATE SET code_hash=EXCLUDED.code_hash,expires_at=EXCLUDED.expires_at,created_at=now()",
    [uid,codeHash]
  );
  res.setHeader("Cache-Control","no-store");
  return res.json({code,expires_in_seconds:600,instruction:"Simpan kode ini, lalu kirim LINK "+code+" ke nomor WhatsApp bisnis FinBot Anda."});
}