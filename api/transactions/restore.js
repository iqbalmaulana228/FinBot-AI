import { setTransactionDeleted } from "lib/finance";

export const access = "user";
export const methods = ["POST"];

export default async function (req, res) {
  const id=String(req.body?.transaction_id||"");
  if(!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({error:"ID transaksi tidak valid."});
  try {
    const result=await setTransactionDeleted({userId:String(req.user.id),transactionId:id,source:"web",actorReference:req.user.email||null,restore:true});
    return res.json({transaction:result});
  } catch(error) {
    return res.status(error.status||500).json({error:error.status?error.message:"Transaksi gagal dipulihkan."});
  }
}