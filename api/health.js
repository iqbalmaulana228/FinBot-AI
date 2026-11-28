export const access = "public";
export const methods = ["GET"];

export default async function (req, res) {
  res.setHeader("Cache-Control","no-store");
  res.json({ok:true,service:"FinBot AI",status:"ready",version:"1.0.0"});
}