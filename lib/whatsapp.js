import { config, webhooks } from "hatchable";

export async function readSecret(name) {
  try { return String(await config.get(name) || ""); } catch (_) { return ""; }
}

export async function verifyWhatsAppSignature(req) {
  const secret = await readSecret("META_APP_SECRET");
  const signature = req.headers["x-hub-signature-256"] || req.headers["X-Hub-Signature-256"] || "";
  if (!secret || !signature || !req.rawBody) return false;
  try {
    return await webhooks.verifyHmac({
      raw: req.rawBody,
      signature: String(signature).replace(/^sha256=/i,""),
      secret,
      algorithm: "sha256",
      encoding: "hex"
    });
  } catch (_) {
    return false;
  }
}

export function normalizePhone(value) {
  return String(value || "").replace(/[^0-9]/g,"").replace(/^0/,"62");
}

export async function sendWhatsAppMessage(to, message) {
  const token = await readSecret("WHATSAPP_ACCESS_TOKEN");
  const phoneId = await readSecret("WHATSAPP_PHONE_NUMBER_ID");
  if (!token || !phoneId) return { ok:false, error:"whatsapp_not_configured" };
  const response = await fetch("https://graph.facebook.com/v27.0/" + encodeURIComponent(phoneId) + "/messages", {
    method:"POST",
    headers:{ "Authorization":"Bearer " + token, "Content-Type":"application/json" },
    body:JSON.stringify({
      messaging_product:"whatsapp",
      recipient_type:"individual",
      to:normalizePhone(to),
      type:"text",
      text:{ preview_url:false, body:String(message).slice(0,3500) }
    }),
    signal:AbortSignal.timeout(12000)
  });
  if (!response.ok) {
    console.error("WhatsApp send failed",{status:response.status});
    return { ok:false, error:"whatsapp_upstream_error", status:response.status };
  }
  const result = await response.json();
  return { ok:true, providerMessageId:result.messages?.[0]?.id || null };
}