import { db, scheduler, config } from "hatchable";
import { verifyWhatsAppSignature } from "lib/whatsapp";

export const access = "public";
export const methods = ["GET","POST"];

export default async function (req, res) {
  if(req.method==="GET"){
    const expected=await config.get("WHATSAPP_VERIFY_TOKEN").catch(()=> "");
    const mode=req.query["hub.mode"] || req.query["hub[mode]"];
    const token=req.query["hub.verify_token"] || req.query["hub[verify_token]"];
    const challenge=req.query["hub.challenge"] || req.query["hub[challenge]"];
    if(expected && mode==="subscribe" && token===expected) return res.status(200).send(String(challenge||""));
    return res.status(403).send("Webhook verification failed.");
  }

  const valid=await verifyWhatsAppSignature(req);
  if(!valid) return res.status(401).json({error:"Invalid webhook signature."});
  const body=req.body || {};
  const entries=Array.isArray(body.entry)?body.entry:[];
  let accepted=0;
  for(const entry of entries){
    for(const change of (entry.changes||[])){
      const value=change.value || {};
      const phoneId=String(value.metadata?.phone_number_id || "");
      for(const message of (value.messages||[])){
        const providerId=String(message.id || "");
        if(!providerId) continue;
        const inserted=await db.query(
          "INSERT INTO webhook_events (provider_message_id,payload) VALUES ($1,$2::jsonb) ON CONFLICT (provider_message_id) DO NOTHING RETURNING id",
          [providerId,JSON.stringify({phone_number_id:phoneId,message})]
        );
        const eventId=inserted.rows[0]?.id;
        if(!eventId) continue;
        accepted++;
        try{
          await scheduler.now("/api/jobs/process-whatsapp",{eventId});
        }catch(error){
          await db.query("UPDATE webhook_events SET status='failed',last_error='scheduler_unavailable' WHERE id=$1",[eventId]);
          console.error("WhatsApp job enqueue failed",{code:error.code||"unknown"});
        }
      }
    }
  }
  return res.status(200).json({received:true,accepted});
}