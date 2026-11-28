import { updateTransaction, setTransactionDeleted } from "lib/finance";

export const access = "user";
export const methods = ["PUT","DELETE"];

export default async function (req, res) {
  const uid = String(req.user.id);
  const id = String(req.params.id || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({error:"ID transaksi tidak valid."});
  try {
    if (req.method === "DELETE") {
      const result = await setTransactionDeleted({userId:uid,transactionId:id,source:"web",actorReference:req.user.email || null});
      return res.json({transaction:result});
    }
    const result = await updateTransaction({
      userId:uid,transactionId:id,input:req.body || {},source:"web",actorReference:req.user.email || null
    });
    return res.json({transaction:result});
  } catch (error) {
    return res.status(error.status || 500).json({error:error.status ? error.message : "Perubahan transaksi gagal."});
  }
}