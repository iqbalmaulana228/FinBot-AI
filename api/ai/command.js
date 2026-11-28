import { processFinanceCommand } from "lib/commands";

export const access = "user";
export const methods = ["POST"];

export default async function (req, res) {
  const message = String(req.body?.message || "").trim();
  if (!message || message.length > 2000) return res.status(400).json({error:"Pesan wajib diisi dan maksimal 2.000 karakter."});
  try {
    const result = await processFinanceCommand({userId:String(req.user.id),text:message,source:"web"});
    res.setHeader("Cache-Control","no-store");
    return res.json(result);
  } catch (error) {
    console.error("AI command failed",JSON.stringify({code:error.code||error.error_code||"",status:error.status||error.statusCode||0,hint:error.hint||"",message:error.message||String(error)}));
    return res.status(502).json({error:"Pemrosesan AI sedang terganggu. Pesan Anda belum mengubah data keuangan."});
  }
}