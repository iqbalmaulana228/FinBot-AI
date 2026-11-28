import { db } from "hatchable";

export const access = "user";
export const methods = ["GET","POST"];

export default async function (req, res) {
  const uid=String(req.user.id);
  if(req.method==="GET"){
    const result=await db.query("SELECT id,name,category_type,icon,color FROM categories WHERE user_id=$1 ORDER BY category_type,name",[uid]);
    return res.json({categories:result.rows});
  }
  const name=String(req.body?.name||"").trim().slice(0,60);
  const type=String(req.body?.category_type||"");
  if(!name || !["income","expense"].includes(type)) return res.status(400).json({error:"Nama dan jenis kategori wajib diisi."});
  try{
    const result=await db.query("INSERT INTO categories (user_id,name,category_type,icon,color) VALUES ($1,$2,$3,$4,$5) RETURNING id,name,category_type,icon,color",[uid,name,type,String(req.body?.icon||"circle").slice(0,30),String(req.body?.color||"#64748b").slice(0,20)]);
    return res.status(201).json({category:result.rows[0]});
  }catch(_){
    return res.status(409).json({error:"Kategori dengan nama tersebut sudah ada."});
  }
}