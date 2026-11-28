(() => {
"use strict";
const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));
const S = {
  page:"overview", user:{}, wallets:[], categories:[], overview:null,
  transactions:[], budgets:[], report:null, whatsapp:null, waStatus:null, fx:null,
  filters:{q:"",type:"",source:"",deleted:false},
  chat:[{role:"bot",text:"Halo. Kirim contoh seperti “makan siang 35rb tunai”, “gaji masuk 8 juta”, atau tanyakan “saldo saya”."}],
  lastParser:null
};
const titles = {
 overview:["YOUR MONEY, IN FOCUS","Overview"],
 transactions:["YOUR LEDGER","Transactions"],
 wallets:["ACCOUNTS & CASH","Wallets"],
 budgets:["PLAN YOUR SPENDING","Budgets"],
 reports:["FINANCIAL PICTURE","Reports"],
 assistant:["CONVERSATION AUTOMATION","WhatsApp & AI"],
 settings:["YOUR WORKSPACE","Settings"]
};
function esc(v){
 return String(v===null||v===undefined?"":v).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
}
function money(v,currency="IDR"){
 const code=String(currency||"IDR").toUpperCase();
 const digits=["IDR","JPY","KRW"].includes(code)?0:2;
 return new Intl.NumberFormat("id-ID",{style:"currency",currency:code,minimumFractionDigits:digits,maximumFractionDigits:digits}).format(Number(v||0));
}
function count(v){return new Intl.NumberFormat("id-ID").format(Number(v||0));}
function date(v,time){
 if(!v)return "—";
 return new Intl.DateTimeFormat("id-ID",time?{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",timeZone:"Asia/Jakarta"}:{day:"2-digit",month:"short",year:"numeric",timeZone:"Asia/Jakarta"}).format(new Date(v));
}
function dateInput(v){
 const d=v?new Date(v):new Date();
 return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
function notify(msg,error){
 const el=document.createElement("div");
 el.className="toast "+(error?"error":"success");
 el.textContent=msg;
 $("#toast-root").appendChild(el);
 window.setTimeout(()=>el.remove(),3200);
}
async function api(path,opts){
 opts=opts||{};
 const init={method:opts.method||"GET",credentials:"same-origin",headers:{"Content-Type":"application/json"}};
 if(opts.body!==undefined)init.body=JSON.stringify(opts.body);
 const response=await fetch(path,init);
 let data={};
 try{data=await response.json();}catch(_){}
 if(!response.ok){
  if(response.status===401){location.href="/login?next=%2F";throw new Error("Sesi berakhir. Silakan masuk kembali.");}
  throw new Error(data.error||"Permintaan gagal.");
 }
 return data;
}
function updateUser(){
 $("#profile-email").textContent=S.user.email||"Personal account";
 $("#avatar-initial").textContent=(S.user.email||"U").slice(0,1).toUpperCase();
 const linked=!!S.whatsapp;
 $("#wa-sidebar-state").textContent=linked?"Connected · "+S.whatsapp.phone_number:"Not connected";
 $(".live-dot").classList.toggle("connected",linked);
}
async function bootstrap(){
 const d=await api("/api/finance/bootstrap");
 S.user=d.user||{};
 S.wallets=d.wallets||[];
 S.categories=d.categories||[];
 S.whatsapp=d.whatsapp||null;
 try{S.fx=await api("/api/currencies/rates");}catch(_){S.fx={rates:{IDR:1},available:false,stale:true};}
 updateUser();
}
async function fetchOverview(){S.overview=await api("/api/finance/overview");}
async function fetchTransactions(){
 const p=new URLSearchParams();
 if(S.filters.q)p.set("q",S.filters.q);
 if(S.filters.type)p.set("type",S.filters.type);
 if(S.filters.source)p.set("source",S.filters.source);
 if(S.filters.deleted)p.set("include_deleted","true");
 p.set("limit","200");
 const d=await api("/api/transactions?"+p.toString());
 S.transactions=d.transactions||[];
}
async function fetchBudgets(){const d=await api("/api/budgets");S.budgets=d.budgets||[];}
async function fetchReport(){S.report=await api("/api/finance/report?months=8");}
async function fetchWhatsApp(){
 S.waStatus=await api("/api/whatsapp/status");
 S.whatsapp=S.waStatus.identity||null;
 updateUser();
}
function setTitle(){
 const t=titles[S.page]||titles.overview;
 $("#page-eyebrow").textContent=t[0];
 $("#page-title").textContent=t[1];
 $("#today-chip").textContent=new Intl.DateTimeFormat("id-ID",{weekday:"short",day:"2-digit",month:"short",year:"numeric",timeZone:"Asia/Jakarta"}).format(new Date());
 $$(".nav-link").forEach(b=>b.classList.toggle("active",b.dataset.page===S.page));
}
function intro(title,sub,action){
 return '<div class="page-intro"><div><h2>'+title+'</h2><p>'+sub+'</p></div>'+(action||"")+'</div>';
}
function kpi(label,value,meta,icon,tone){
 return '<article class="card kpi-card"><div class="kpi-top"><span class="kpi-label">'+label+'</span><span class="kpi-icon '+(tone||"")+'">'+icon+'</span></div><div><div class="kpi-value">'+value+'</div><div class="kpi-meta">'+meta+'</div></div></article>';
}
function icon(v){
 const s=String(v||"").toLowerCase();
 if(s.includes("food")||s.includes("makan")||s.includes("utensils"))return "♨";
 if(s.includes("transport")||s.includes("car"))return "⌁";
 if(s.includes("shop")||s.includes("belanja"))return "▧";
 if(s.includes("wallet")||s.includes("gaji"))return "▣";
 if(s.includes("bonus")||s.includes("spark"))return "✳";
 if(s.includes("health")||s.includes("heart"))return "＋";
 return "◌";
}
function empty(title,sub,button){
 return '<div class="empty-state"><div class="empty-icon">◌</div><h3>'+title+'</h3><p>'+sub+'</p>'+(button||"")+'</div>';
}
function renderChart(rows){
 if(!rows.length)return empty("Your cash flow will appear here","Record your first income or expense to build this chart.");
 const w=620,h=190,l=36,r=10,t=12,b=28;
 const max=Math.max(1,...rows.flatMap(x=>[Number(x.income),Number(x.expense)]))*1.12;
 const ph=h-t-b,pw=w-l-r,g=pw/rows.length,bw=Math.min(20,g*.24);
 let out="";
 for(let j=0;j<4;j++){
  const y=t+j*ph/3;
  out+='<line x1="'+l+'" y1="'+y+'" x2="'+(w-r)+'" y2="'+y+'" stroke="#edf0f5" stroke-dasharray="3 4"/>';
 }
 rows.forEach((x,i)=>{
  const cx=l+g*i+g/2,hi=Number(x.income)/max*ph,he=Number(x.expense)/max*ph;
  out+='<rect x="'+(cx-bw-2)+'" y="'+(t+ph-hi)+'" width="'+bw+'" height="'+Math.max(1,hi)+'" rx="3" fill="#006c49"/>';
  out+='<rect x="'+(cx+2)+'" y="'+(t+ph-he)+'" width="'+bw+'" height="'+Math.max(1,he)+'" rx="3" fill="#1c2541"/>';
  out+='<text x="'+cx+'" y="'+(h-6)+'" text-anchor="middle" fill="#929cad" font-size="9">'+esc(date(x.week_start))+'</text>';
 });
 return '<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="Weekly income and expense chart">'+out+'</svg>';
}
function table(rows,actions){
 if(!rows.length)return empty("No transactions yet","Your financial activity will appear here after your first entry.",'<button class="button button-primary button-small" id="empty-add">Add transaction</button>');
 let html='<div class="table-wrap"><table><thead><tr><th>Transaction</th><th>Source</th><th>Category / wallet</th><th class="text-right">Amount</th>';
 if(actions)html+='<th class="text-right">Actions</th>';
 html+='</tr></thead><tbody>';
 rows.forEach(x=>{
  const income=x.transaction_type==="income",transfer=x.transaction_type==="transfer";
  const prefix=income?"+":(transfer?"↔":"−");
  const tone=income?"positive":(transfer?"neutral":"negative");
  const source=x.source==="whatsapp"?'<span class="source-badge source-wa">● WhatsApp</span>':'<span class="source-badge source-web">Web entry</span>';
  const category=transfer?(x.from_wallet_name||"")+" → "+(x.to_wallet_name||""):(x.category_name||"Uncategorized")+" · "+(x.wallet_name||"");
  const amountText=transfer?money(x.amount,x.from_wallet_currency||x.currency||"IDR")+' → '+money(x.to_amount??x.amount,x.to_wallet_currency||x.to_currency||x.currency||"IDR"):money(x.amount,x.currency||x.wallet_currency||"IDR");
  html+='<tr><td><div class="table-main"><span class="table-symbol">'+icon(x.category_icon||x.transaction_type)+'</span><span><strong>'+esc(x.description)+'</strong><small>'+date(x.occurred_at,true)+'</small></span></div></td><td>'+source+'</td><td>'+esc(category)+'</td><td class="amount-cell '+tone+'">'+prefix+' '+amountText+'</td>';
  if(actions)html+='<td><div class="table-actions"><button class="mini-action" data-edit="'+esc(x.id)+'" aria-label="Edit transaction" title="Edit">✎</button><button class="mini-action delete" data-delete="'+esc(x.id)+'" aria-label="Delete transaction" title="Delete">×</button></div></td>';
  html+='</tr>';
 });
 html+='</tbody></table></div>';
 return html;
}
function bindRows(){
 $$("#page-content [data-edit]").forEach(b=>b.addEventListener("click",()=>openTxModal(S.transactions.find(x=>x.id===b.dataset.edit))));
 $$("#page-content [data-delete]").forEach(b=>b.addEventListener("click",()=>removeTx(b.dataset.delete)));
 $("#empty-add")?.addEventListener("click",()=>openTxModal());
 $$("#page-content [data-restore]").forEach(b=>b.addEventListener("click",()=>restoreTx(b.dataset.restore)));
}
async function renderOverview(){
 const d=S.overview||{},net=Number(d.net||0),categories=d.category_breakdown||[];
 const total=categories.reduce((s,x)=>s+Number(x.total||0),0)||1;
 const cats=categories.map(x=>{
  const pct=Math.min(100,Number(x.total||0)/total*100);
  return '<div class="category-row"><span class="category-icon">'+icon(x.icon||x.name)+'</span><div class="category-info"><strong>'+esc(x.name)+'</strong><div class="progress"><span style="width:'+pct+'%"></span></div></div><span class="category-amount">'+money(x.total)+'</span></div>';
 }).join("")||empty("No spending categories yet","Category breakdown appears after your first expense.");
 $("#page-content").innerHTML=
 intro("A clearer view of your money","Wallets keep their own currencies; summaries are converted to IDR using the latest reference rate.",'<button class="button button-secondary" id="export-csv">↓ Export CSV</button>')+
 '<div class="grid kpi-grid">'+
 kpi("TOTAL WALLET BALANCE",money(d.total_balance),(d.wallet_count||0)+" active wallets","▣")+
 kpi("INCOME THIS MONTH",money(d.month_income),"All recorded inflows","↙","green")+
 kpi("EXPENSE THIS MONTH",money(d.month_expense),"All recorded outflows","↗","red")+
 kpi("NET CASH FLOW",money(net),net>=0?"Positive cash flow":"Negative cash flow",net>=0?"＋":"−",net>=0?"green":"red")+
 '</div><div class="grid dashboard-grid">'+
 '<section class="card chart-card"><div class="card-head"><div><h3>Cash flow trend</h3><p>Income and expenses · recent 8 weeks</p></div><div class="chart-legend"><span><i class="legend-dot" style="background:#006c49"></i>Income</span><span><i class="legend-dot" style="background:#1c2541"></i>Expense</span></div></div><div class="chart-wrap">'+renderChart(d.weekly_trend||[])+'</div><div class="chart-foot"><span>'+count(d.transaction_count)+' transactions this month</span><strong>'+money(net)+' net</strong></div></section>'+
 '<section class="card"><div class="card-head"><div><h3>Where your money goes</h3><p>Expense categories this month</p></div><span class="section-label">TOP 6</span></div><div class="category-list">'+cats+'</div></section></div>'+
 '<section class="card activity-card"><div class="activity-head"><div><h3>Recent activity</h3><p>Latest entries from WhatsApp and web</p></div><button class="button button-secondary button-small" id="see-all">View all</button></div>'+table(d.recent_transactions||[],false)+'</section>';
 $("#export-csv").addEventListener("click",exportCsv);
 $("#see-all").addEventListener("click",()=>navigate("transactions"));
}
async function renderTransactions(){
 const live=S.transactions.filter(x=>x.status==="posted");
 const deleted=S.transactions.filter(x=>x.status==="deleted");
 const htmlDeleted=deleted.length?'<section class="card activity-card"><div class="activity-head"><div><h3>Recently deleted</h3><p>Restore soft-deleted entries.</p></div></div><div class="table-wrap"><table><thead><tr><th>Transaction</th><th>Amount</th><th>Date</th><th>Action</th></tr></thead><tbody>'+deleted.map(x=>'<tr><td>'+esc(x.description)+'</td><td class="amount-cell">'+money(x.amount,x.currency||"IDR")+'</td><td>'+date(x.occurred_at)+'</td><td><button class="button button-secondary button-small" data-restore="'+esc(x.id)+'">Restore</button></td></tr>').join("")+'</tbody></table></div></section>':'';
 $("#page-content").innerHTML=
 intro("Transaction ledger","Search, review, revise, and restore every financial record.",'<button class="button button-primary" id="add-tx">＋ Add transaction</button>')+
 '<div class="toolbar"><input class="field" id="tx-q" placeholder="Search description or category…" value="'+esc(S.filters.q)+'"><select class="select" id="tx-type"><option value="">All types</option><option value="income">Income</option><option value="expense">Expense</option><option value="transfer">Transfer</option></select><select class="select" id="tx-source"><option value="">All sources</option><option value="whatsapp">WhatsApp</option><option value="web">Web</option></select><label style="font-size:9px;color:#7d8798;display:flex;gap:5px;align-items:center"><input id="tx-deleted" type="checkbox" '+(S.filters.deleted?"checked":"")+'> Include deleted</label><button class="button button-secondary button-small" id="reset-filters">Reset</button></div>'+
 '<section class="card activity-card"><div class="activity-head"><div><h3>All transactions</h3><p>'+count(S.transactions.length)+' record(s) shown</p></div><span class="section-label">MULTI-CURRENCY · ASIA/JAKARTA</span></div>'+table(live,true)+'</section>'+htmlDeleted;
 $("#tx-type").value=S.filters.type;$("#tx-source").value=S.filters.source;
 $("#add-tx").addEventListener("click",()=>openTxModal());
 $("#tx-type").addEventListener("change",e=>{S.filters.type=e.target.value;refreshTransactions()});
 $("#tx-source").addEventListener("change",e=>{S.filters.source=e.target.value;refreshTransactions()});
 $("#tx-deleted").addEventListener("change",e=>{S.filters.deleted=e.target.checked;refreshTransactions()});
 $("#reset-filters").addEventListener("click",()=>{S.filters={q:"",type:"",source:"",deleted:false};refreshTransactions()});
 let timer;
 $("#tx-q").addEventListener("input",e=>{S.filters.q=e.target.value;clearTimeout(timer);timer=window.setTimeout(refreshTransactions,250)});
 bindRows();
}
async function refreshTransactions(){try{await fetchTransactions();await renderTransactions();}catch(e){notify(e.message,true);}}
async function removeTx(id){
 const tx=S.transactions.find(x=>x.id===id);
 if(!tx||!confirm('Move "'+tx.description+'" ('+money(tx.amount,tx.currency||"IDR")+') to Recently deleted?'))return;
 try{await api("/api/transactions/"+encodeURIComponent(id),{method:"DELETE"});notify("Transaction moved to Recently deleted.");await refreshPageData();}
 catch(e){notify(e.message,true);}
}
async function restoreTx(id){
 try{await api("/api/transactions/restore",{method:"POST",body:{transaction_id:id}});notify("Transaction restored.");await refreshPageData();}
 catch(e){notify(e.message,true);}
}
function options(items,selected,label){
 return '<option value="">Select '+label+'</option>'+items.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===selected?"selected":"")+'>'+esc(x.name)+'</option>').join("");
}
function modalClose(){ $("#modal-root").innerHTML=""; }
function openTxModal(existing){
 const tx=existing||null,type=tx?.transaction_type||"expense";
 $("#modal-root").innerHTML=
 '<div class="modal-backdrop" id="modal-backdrop"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header class="modal-head"><h3 id="modal-title">'+(tx?"Edit transaction":"Add transaction")+'</h3><button id="close-modal" aria-label="Close">×</button></header>'+
 '<form class="modal-body" id="tx-form"><div class="type-switch" id="type-switch"><button type="button" data-type="expense">Expense</button><button type="button" data-type="income">Income</button><button type="button" data-type="transfer">Transfer</button></div><input type="hidden" id="tx-kind" value="'+type+'"><div class="form-grid">'+
 '<div class="form-field full"><label id="tx-amount-label" for="tx-amount">Amount</label><input id="tx-amount" type="number" min="0.01" max="1000000000000" step="0.01" value="'+esc(tx?.amount||"")+'" required></div><div class="form-field full insight-banner" id="tx-fx-preview" hidden></div>'+
 '<div class="form-field full"><label for="tx-description">Description</label><input id="tx-description" maxlength="240" value="'+esc(tx?.description||"")+'" placeholder="Lunch, salary, electricity…" required></div>'+
 '<div class="form-field" id="cat-field"><label for="tx-category">Category</label><select id="tx-category"></select></div>'+
 '<div class="form-field" id="wallet-field"><label for="tx-wallet">Wallet</label><select id="tx-wallet">'+options(S.wallets,tx?.wallet_id,"wallet")+'</select></div>'+
 '<div class="form-field" id="from-field" hidden><label for="tx-from">From wallet</label><select id="tx-from">'+options(S.wallets,tx?.from_wallet_id,"wallet")+'</select></div>'+
 '<div class="form-field" id="to-field" hidden><label for="tx-to">To wallet</label><select id="tx-to">'+options(S.wallets,tx?.to_wallet_id,"wallet")+'</select></div>'+
 '<div class="form-field full"><label for="tx-date">Transaction date and time</label><input id="tx-date" type="datetime-local" value="'+dateInput(tx?.occurred_at)+'" required></div></div>'+
 '<div class="form-actions"><button type="button" class="button button-secondary" id="cancel-tx">Cancel</button><button type="submit" class="button button-primary" id="save-tx">Save transaction</button></div></form></section></div>';
 $("#close-modal").addEventListener("click",modalClose);$("#cancel-tx").addEventListener("click",modalClose);
 $("#modal-backdrop").addEventListener("click",e=>{if(e.target.id==="modal-backdrop")modalClose();});
 function setType(t){
  $("#tx-kind").value=t;
  $$("#type-switch button").forEach(b=>b.classList.toggle("active",b.dataset.type===t));
  const transfer=t==="transfer";
  $("#cat-field").hidden=transfer;$("#wallet-field").hidden=transfer;
  $("#from-field").hidden=!transfer;$("#to-field").hidden=!transfer;
  $("#tx-category").innerHTML=options(S.categories.filter(c=>c.category_type===t),tx?.category_id,"category");
  $("#tx-category").required=!transfer;$("#tx-wallet").required=!transfer;
  $("#tx-from").required=transfer;$("#tx-to").required=transfer;
  updateAmountCurrency();
 }
 function updateAmountCurrency(){
  const transfer=$("#tx-kind").value==="transfer";
  const sourceId=transfer?$("#tx-from").value:$("#tx-wallet").value;
  const targetId=$("#tx-to").value;
  const source=S.wallets.find(w=>w.id===sourceId);
  const target=S.wallets.find(w=>w.id===targetId);
  const currency=source?.currency||"IDR";
  const digits=["IDR","JPY","KRW"].includes(currency)?0:2;
  $("#tx-amount-label").textContent="Amount ("+currency+")";
  $("#tx-amount").step=digits===0?"1":"0.01";
  $("#tx-amount").min=digits===0?"1":"0.01";
  const preview=$("#tx-fx-preview");
  if(!transfer||!source||!target||source.currency===target.currency){
   preview.hidden=true;
   return;
  }
  const rates=S.fx?.rates||{};
  const factor=rates[source.currency]/rates[target.currency];
  const amount=Number($("#tx-amount").value||0);
  if(!(factor>0)){
   preview.hidden=false;
   preview.textContent="Kurs "+source.currency+" ke "+target.currency+" belum tersedia.";
   return;
  }
  const targetDigits=["IDR","JPY","KRW"].includes(target.currency)?0:2;
  const scale=10**targetDigits;
  const converted=Math.round((amount*factor+Number.EPSILON)*scale)/scale;
  preview.hidden=false;
  preview.textContent="Estimasi diterima: "+money(converted,target.currency)+" · 1 "+source.currency+" = "+factor.toLocaleString("id-ID",{maximumFractionDigits:6})+" "+target.currency;
 }
 $$("#type-switch button").forEach(b=>b.addEventListener("click",()=>setType(b.dataset.type)));
 $("#tx-wallet").addEventListener("change",updateAmountCurrency);
 $("#tx-from").addEventListener("change",updateAmountCurrency);
 $("#tx-to").addEventListener("change",updateAmountCurrency);
 $("#tx-amount").addEventListener("input",updateAmountCurrency);
 if(!tx){
  const defaultWallet=S.wallets.find(w=>w.is_default)||S.wallets[0];
  if(defaultWallet)$("#tx-wallet").value=defaultWallet.id;
  if(defaultWallet)$("#tx-from").value=defaultWallet.id;
  const otherWallet=S.wallets.find(w=>w.id!==defaultWallet?.id);
  if(otherWallet)$("#tx-to").value=otherWallet.id;
 }
 setType(type);
 $("#tx-form").addEventListener("submit",async e=>{
  e.preventDefault();
  const t=$("#tx-kind").value;
  const body={
   transaction_type:t,amount:Number($("#tx-amount").value),
   description:$("#tx-description").value.trim(),
   occurred_at:new Date($("#tx-date").value).toISOString(),
   category_id:t==="transfer"?null:$("#tx-category").value,
   wallet_id:t==="transfer"?null:$("#tx-wallet").value,
   from_wallet_id:t==="transfer"?$("#tx-from").value:null,
   to_wallet_id:t==="transfer"?$("#tx-to").value:null
  };
  const button=$("#save-tx");button.disabled=true;button.textContent="Saving…";
  try{
   if(tx)await api("/api/transactions/"+encodeURIComponent(tx.id),{method:"PUT",body});
   else await api("/api/transactions",{method:"POST",body});
   modalClose();notify(tx?"Transaction updated.":"Transaction saved.");await refreshPageData();
  }catch(err){notify(err.message,true);button.disabled=false;button.textContent="Save transaction";}
 });
 $("#tx-amount").focus();
}
async function renderWallets(){
 const cards=S.wallets.map(w=>{
  const currency=w.currency||"IDR";
  const converted=w.balance_idr!==null&&w.balance_idr!==undefined&&Number.isFinite(Number(w.balance_idr))?'<small>≈ '+money(w.balance_idr)+' IDR</small>':'';
  return '<article class="card wallet-card"><div class="wallet-card-top"><span class="wallet-mark">'+(w.wallet_type==="bank"?"▣":w.wallet_type==="ewallet"?"▤":"▱")+'</span>'+(w.is_default?'<span class="status-badge">DEFAULT</span>':'')+'</div><h3>'+esc(w.name)+'</h3><div class="wallet-balance">'+money(w.balance??w.opening_balance,currency)+'</div><div class="wallet-meta">'+esc(currency)+' · Opening '+money(w.opening_balance,currency)+' '+converted+'</div></article>';
 }).join("");
 $("#page-content").innerHTML=intro("Your accounts","Keep bank accounts, e-wallets, and cash in separate balances.",'<button class="button button-primary" id="add-wallet">＋ Add wallet</button>')+
 '<div class="grid wallet-grid">'+(cards||'<div class="card">'+empty("No wallets yet","Add a bank account, e-wallet, or cash wallet.")+'</div>')+'</div>'+
 '<div class="insight-banner" style="margin-top:16px"><span class="spark">✳</span><div><strong>One ledger, multiple wallets</strong><p>Transfers between your own wallets change balances but never count as new income or expenses.</p></div></div>';
 $("#add-wallet").addEventListener("click",openWalletModal);
}
function openWalletModal(){
 $("#modal-root").innerHTML='<div class="modal-backdrop" id="modal-backdrop"><section class="modal" role="dialog" aria-modal="true"><header class="modal-head"><h3>Add wallet</h3><button id="close-modal">×</button></header><form class="modal-body" id="wallet-form"><div class="form-grid"><div class="form-field full"><label>Wallet name</label><input id="wallet-name" maxlength="60" placeholder="BCA, Jago, Cash…" required></div><div class="form-field"><label>Wallet type</label><select id="wallet-type"><option value="bank">Bank</option><option value="ewallet">E-wallet</option><option value="cash">Cash</option><option value="other">Other</option></select></div><div class="form-field"><label>Currency</label><select id="wallet-currency"><option value="IDR">IDR · Rupiah</option><option value="USD">USD · US Dollar</option><option value="SGD">SGD · Singapore Dollar</option><option value="MYR">MYR · Malaysian Ringgit</option><option value="EUR">EUR · Euro</option><option value="GBP">GBP · British Pound</option><option value="JPY">JPY · Japanese Yen</option><option value="CNY">CNY · Chinese Yuan</option><option value="KRW">KRW · South Korean Won</option><option value="AUD">AUD · Australian Dollar</option><option value="CAD">CAD · Canadian Dollar</option><option value="CHF">CHF · Swiss Franc</option><option value="THB">THB · Thai Baht</option><option value="HKD">HKD · Hong Kong Dollar</option><option value="PHP">PHP · Philippine Peso</option><option value="INR">INR · Indian Rupee</option></select></div><div class="form-field full"><label id="wallet-opening-label">Opening balance (IDR)</label><input id="wallet-opening" type="number" min="0" step="1" value="0" required></div></div><div class="form-actions"><button type="button" class="button button-secondary" id="cancel-wallet">Cancel</button><button type="submit" class="button button-primary">Save wallet</button></div></form></section></div>';
 $("#close-modal").addEventListener("click",modalClose);$("#cancel-wallet").addEventListener("click",modalClose);
 $("#modal-backdrop").addEventListener("click",e=>{if(e.target.id==="modal-backdrop")modalClose();});
 $("#wallet-currency").addEventListener("change",()=>{
  const currency=$("#wallet-currency").value;
  const digits=["IDR","JPY","KRW"].includes(currency)?0:2;
  $("#wallet-opening-label").textContent="Opening balance ("+currency+")";
  $("#wallet-opening").step=digits===0?"1":"0.01";
 });
 $("#wallet-form").addEventListener("submit",async e=>{
  e.preventDefault();
  try{await api("/api/wallets",{method:"POST",body:{name:$("#wallet-name").value.trim(),wallet_type:$("#wallet-type").value,currency:$("#wallet-currency").value,opening_balance:Number($("#wallet-opening").value)}});modalClose();notify("Wallet created.");await refreshPageData();}
  catch(err){notify(err.message,true);}
 });
}
async function renderBudgets(){
 const parts=new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Jakarta",year:"numeric",month:"2-digit"}).formatToParts(new Date()); const month=parts.find(x=>x.type==="year").value+"-"+parts.find(x=>x.type==="month").value;
 const rows=S.budgets.filter(b=>String(b.period_start).slice(0,7)===month);
 const cards=rows.map(b=>{
  const spent=Number(b.spent||0),limit=Number(b.amount||0),pct=limit?spent/limit*100:0;
  const style=pct>=100?"background:#ba1a1a":pct>=80?"background:#b7791f":"";
  return '<article class="card budget-card"><div class="budget-row"><strong>'+esc(b.category_name)+'</strong><span class="budget-amount">'+money(spent)+' / '+money(limit)+'</span></div><div class="progress"><span style="width:'+Math.min(100,pct)+'%;'+style+'"></span></div><div class="budget-footer"><span>'+Math.round(pct)+'% used</span><span>'+money(Math.max(0,limit-spent))+' remaining</span></div></article>';
 }).join("");
 $("#page-content").innerHTML=intro("Budgets","Set monthly spending limits by category.",'<button class="button button-primary" id="add-budget">＋ Set budget</button>')+
 '<div class="insight-banner"><span class="spark">✳</span><div><strong>Budget guidance</strong><p>Progress is calculated from posted expenses. Deleted transactions are excluded.</p></div></div><div class="grid budget-grid">'+(cards||'<div class="card">'+empty("No budgets for this month","Set a spending limit by category.")+'</div>')+'</div>';
 $("#add-budget").addEventListener("click",openBudgetModal);
}
function openBudgetModal(){
 const cats=S.categories.filter(c=>c.category_type==="expense");
 const d=new Date(),start=new Date(d.getFullYear(),d.getMonth(),1),end=new Date(d.getFullYear(),d.getMonth()+1,0);
 const ds=x=>new Date(x.getTime()-x.getTimezoneOffset()*60000).toISOString().slice(0,10);
 $("#modal-root").innerHTML='<div class="modal-backdrop" id="modal-backdrop"><section class="modal" role="dialog" aria-modal="true"><header class="modal-head"><h3>Set spending budget</h3><button id="close-modal">×</button></header><form class="modal-body" id="budget-form"><div class="form-grid"><div class="form-field full"><label>Expense category</label><select id="budget-category">'+options(cats,"","category")+'</select></div><div class="form-field full"><label>Monthly limit (IDR)</label><input type="number" id="budget-amount" min="1" step="1" required></div><div class="form-field"><label>Period start</label><input type="date" id="budget-start" value="'+ds(start)+'" required></div><div class="form-field"><label>Period end</label><input type="date" id="budget-end" value="'+ds(end)+'" required></div></div><div class="form-actions"><button type="button" class="button button-secondary" id="cancel-budget">Cancel</button><button class="button button-primary" type="submit">Save budget</button></div></form></section></div>';
 $("#close-modal").addEventListener("click",modalClose);$("#cancel-budget").addEventListener("click",modalClose);
 $("#modal-backdrop").addEventListener("click",e=>{if(e.target.id==="modal-backdrop")modalClose();});
 $("#budget-form").addEventListener("submit",async e=>{
  e.preventDefault();
  try{await api("/api/budgets",{method:"POST",body:{category_id:$("#budget-category").value,amount:Number($("#budget-amount").value),period_start:$("#budget-start").value,period_end:$("#budget-end").value}});modalClose();notify("Budget saved.");await refreshPageData();}
  catch(err){notify(err.message,true);}
 });
}
async function renderReports(){
 const r=S.report||{},months=r.monthly||[],cats=r.categories||[],sources=r.sources||[];
 const income=months.reduce((s,x)=>s+Number(x.income||0),0),expense=months.reduce((s,x)=>s+Number(x.expense||0),0);
 const monthRows=months.map(x=>'<tr><td>'+date(x.month)+'</td><td class="amount-cell positive">'+money(x.income)+'</td><td class="amount-cell negative">'+money(x.expense)+'</td><td class="amount-cell">'+money(Number(x.income)-Number(x.expense))+'</td></tr>').join("");
 const catRows=cats.map(x=>'<div class="category-row"><span class="category-icon">'+icon(x.icon||x.name)+'</span><div class="category-info"><strong>'+esc(x.name)+'</strong><small>'+x.transaction_count+' transactions</small></div><span class="category-amount">'+money(x.total)+'</span></div>').join("");
 const sourceRows=sources.map(x=>'<tr><td>'+esc(x.source==="whatsapp"?"WhatsApp":"Web")+'</td><td>'+x.count+'</td><td class="amount-cell">'+money(x.total)+'</td></tr>').join("");
 $("#page-content").innerHTML=intro("Financial reports","Amounts are consolidated in IDR using the latest available reference rates.",'<button class="button button-secondary" id="report-export">↓ Export CSV</button>')+
 '<div class="grid kpi-grid">'+kpi("TOTAL INCOME",money(income),"Last 8 months","↙","green")+kpi("TOTAL EXPENSE",money(expense),"Last 8 months","↗","red")+kpi("NET MOVEMENT",money(income-expense),"Income less expenses","＋")+kpi("CATEGORIES TRACKED",String(cats.length),"With recorded expenses","◉")+'</div>'+
 '<div class="grid dashboard-grid"><section class="card"><div class="card-head"><div><h3>Monthly cash flow</h3><p>Actual recorded income and expenses</p></div></div><div class="table-wrap"><table><thead><tr><th>Month</th><th class="text-right">Income</th><th class="text-right">Expense</th><th class="text-right">Net</th></tr></thead><tbody>'+monthRows+'</tbody></table></div></section><section class="card"><div class="card-head"><div><h3>Expense categories</h3><p>Period-to-date distribution</p></div></div><div class="category-list">'+(catRows||empty("No category data","Category insights appear when you record expenses."))+'</div></section></div>'+
 '<section class="card activity-card"><div class="card-head"><div><h3>Capture sources</h3><p>Where your transactions are recorded</p></div></div><div class="table-wrap"><table><thead><tr><th>Source</th><th>Records</th><th class="text-right">Total amount</th></tr></thead><tbody>'+sourceRows+'</tbody></table></div></section>';
 $("#report-export").addEventListener("click",exportCsv);
}
function renderAssistant(){
 const chat=S.chat.map(x=>'<div class="chat-bubble '+(x.role==="user"?"user":"bot")+'">'+esc(x.text).split(String.fromCharCode(10)).join("<br>")+'<small>'+esc(x.time||new Intl.DateTimeFormat("id-ID",{hour:"2-digit",minute:"2-digit"}).format(new Date()))+'</small></div>').join("");
 let inspect=empty("Waiting for a message","Send a sample command to inspect the structured parser result.");
 if(S.lastParser){
  const parserLabel=S.lastParser.parser_mode==="gemini"?"Gemini AI":(S.lastParser.fallback_reason==="google_key_invalid"?"Demo parser · Gemini API key invalid":S.lastParser.fallback_reason==="google_key_missing"?"Demo parser · Gemini API key not configured":S.lastParser.fallback_reason==="google_response_invalid"?"Demo parser · AI response incomplete":"Demo parser · Gemini setup required");
  inspect='<div class="inspector-item"><span>Parser mode</span><strong>'+esc(parserLabel)+'</strong></div>'+
  '<div class="inspector-item"><span>Intent detected</span><strong>'+esc(S.lastParser.intent||"—")+'</strong></div>'+
  '<div class="inspector-item"><span>Structured output</span><div class="inspector-code">'+esc(JSON.stringify(S.lastParser,null,2))+'</div></div>';
 }
 $("#page-content").innerHTML=intro("WhatsApp & AI","Inspect the same command pipeline used by your WhatsApp integration.",'<button class="button button-secondary" id="go-settings">WhatsApp settings</button>')+
 '<div class="assistant-layout"><section class="card chat-card"><header class="chat-head"><div class="chat-person"><span class="chat-avatar">✳</span><div><strong>FinBot AI Assistant</strong><small>Web command simulator · WhatsApp-ready flow</small></div></div><span class="status-badge" style="background:rgba(255,255,255,.12);color:#dce6f7">● ONLINE</span></header><div class="chat-body" id="chat-body"><div class="chat-date">TODAY</div>'+chat+'</div><form class="chat-input-row" id="chat-form"><input id="chat-input" maxlength="2000" placeholder="Contoh: makan siang 35rb tunai…" autocomplete="off"><button class="chat-send" id="chat-send" type="submit" aria-label="Send message">➤</button></form></section><aside class="card inspector-card"><h3>Gemini parser inspector</h3><p>Parsed fields are suggestions. Backend validation and ownership checks remain authoritative.</p>'+inspect+'</aside></div>';
 $("#go-settings").addEventListener("click",()=>navigate("settings"));
 $("#chat-form").addEventListener("submit",sendChat);
 $("#chat-body").scrollTop=$("#chat-body").scrollHeight;
}
async function sendChat(e){
 e.preventDefault();
 const input=$("#chat-input"),message=input.value.trim();
 if(!message)return;
 S.chat.push({role:"user",text:message});
 S.chat.push({role:"bot",text:"Processing your command…"});
 renderAssistant();$("#chat-input").disabled=true;$("#chat-send").disabled=true;
 try{
  const r=await api("/api/ai/command",{method:"POST",body:{message}});
  S.chat.pop();S.chat.push({role:"bot",text:r.reply||"Command processed."});
  S.lastParser=r.parsed||null;
  if(r.status==="saved"||r.status==="completed"||r.status==="cancelled"){
   await Promise.all([fetchOverview(),fetchTransactions()]);
   notify("Command completed.");
  }
 }catch(err){S.chat.pop();S.chat.push({role:"bot",text:"Command failed: "+err.message});}
 renderAssistant();
}
async function renderSettings(){
 const connected=!!S.whatsapp,stats=S.waStatus?.messages||{};
 const url=location.origin+"/api/whatsapp/webhook";
 $("#page-content").innerHTML=intro("Workspace settings","Connect WhatsApp and configure AI without exposing credentials in the browser.")+
 '<div class="grid settings-grid"><section class="card settings-card"><div style="display:flex;justify-content:space-between;align-items:center;gap:12px"><h3>WhatsApp Cloud API</h3><span class="status-badge">'+(connected?'<span class="positive">● Connected</span>':'Not connected')+'</span></div><p>Link one WhatsApp number to this FinBot account using a one-time code.</p>'+
 '<div class="insight-banner"><span class="spark">◉</span><div><strong>'+(connected?esc(S.whatsapp.phone_number):"Number not linked")+'</strong><p>'+(connected?"Verified on "+date(S.whatsapp.verified_at):"Generate a link code, then send LINK followed by that code to your WhatsApp business number.")+'</p></div></div>'+
 '<div class="form-actions" style="justify-content:flex-start"><button class="button button-primary" id="generate-link">Generate link code</button>'+(connected?'<button class="button button-danger" id="disconnect">Disconnect</button>':'')+'</div><div id="link-code-area"></div>'+
 '<div class="divider"></div><h3>Webhook configuration</h3><p>Set this URL in Meta for Developers → WhatsApp → Configuration and subscribe to the messages field.</p><div class="form-field"><label>Callback URL</label><input id="webhook-url" readonly value="'+esc(url)+'"></div><div class="form-actions" style="justify-content:flex-start"><button class="button button-secondary button-small" id="copy-webhook">Copy callback URL</button></div>'+
 '<div class="insight-banner" style="margin-top:16px"><span class="spark">✓</span><div><strong>Verified webhook design</strong><p>GET verification token, POST X-Hub-Signature-256, unique message ID, and deferred processing.</p></div></div>'+
 '<div class="section-label">MESSAGE METRICS</div><div class="grid" style="grid-template-columns:repeat(3,1fr);margin-top:10px"><div><div class="kpi-value" style="font-size:19px">'+count(stats.total)+'</div><div class="kpi-meta">Received</div></div><div><div class="kpi-value positive" style="font-size:19px">'+count(stats.processed)+'</div><div class="kpi-meta">Processed</div></div><div><div class="kpi-value negative" style="font-size:19px">'+count(stats.failed)+'</div><div class="kpi-meta">Failed</div></div></div></section>'+
 '<section class="card settings-card"><h3>Currency rates</h3><p>Daily reference rates · cached for six hours.</p><div class="inspector-item"><span>Rate provider</span><strong>Frankfurter</strong></div><div class="inspector-item"><span>Rate date</span><strong>'+esc(S.fx?.as_of||"Not available")+(S.fx?.stale?" · cached":"")+'</strong></div><div class="form-actions" style="justify-content:flex-start"><button class="button button-secondary button-small" id="refresh-rates">Refresh exchange rates</button></div><div class="divider"></div><h3>AI provider</h3><p>Check the Gemini API key in the Hatchable project Setup page. If Google rejects it, FinBot automatically uses the local parser for basic commands. Provider keys stay server-side.</p><div class="insight-banner"><span class="spark">✳</span><div><strong>Gemini model family</strong><p>Uses the managed Gemini model alias. When the Gemini key is missing or invalid, the assistant automatically uses the local parser for basic commands.</p></div></div><div class="divider"></div><h3>Secret management</h3><p>Enter Meta credentials in the project Setup page. Never paste them into chat, HTML, or a Git repository.</p><div class="inspector-item"><span>Required Meta values</span><div class="inspector-code">META_APP_SECRET<br>WHATSAPP_VERIFY_TOKEN<br>WHATSAPP_ACCESS_TOKEN<br>WHATSAPP_PHONE_NUMBER_ID</div></div><div class="inspector-item"><span>Graph API version</span><strong>v27.0</strong></div><div class="inspector-item"><span>Authentication</span><strong>Passwordless email code · platform session</strong></div><div class="inspector-item"><span>Data access</span><strong>Per-user row policies · private finance records</strong></div><div class="inspector-item"><span>Timezone / currency</span><strong>Asia/Jakarta · IDR</strong></div></section></div>';
 $("#generate-link").addEventListener("click",async()=>{
  const b=$("#generate-link");b.disabled=true;b.textContent="Generating…";
  try{
   const d=await api("/api/whatsapp/link",{method:"POST",body:{}});
   $("#link-code-area").innerHTML='<div class="insight-banner" style="margin-top:14px"><span class="spark">⌁</span><div><strong>One-time link code</strong><div style="font-size:24px;letter-spacing:5px;font-weight:800;color:#06102b;margin:8px 0">'+esc(d.code)+'</div><p>Send <b>LINK '+esc(d.code)+'</b> to your FinBot business number. Expires in 10 minutes.</p><button class="button button-secondary button-small" id="copy-code">Copy instruction</button></div></div>';
   $("#copy-code").addEventListener("click",()=>navigator.clipboard?.writeText("LINK "+d.code).then(()=>notify("Instruction copied.")));
  }catch(err){notify(err.message,true);}
  b.disabled=false;b.textContent="Generate link code";
 });
 $("#disconnect")?.addEventListener("click",async()=>{
  if(!confirm("Disconnect this WhatsApp number from your FinBot account?"))return;
  try{await api("/api/whatsapp/link",{method:"DELETE",body:{}});S.whatsapp=null;notify("WhatsApp disconnected.");await renderPage();}
  catch(err){notify(err.message,true);}
 });
 $("#copy-webhook").addEventListener("click",()=>navigator.clipboard?.writeText(url).then(()=>notify("Webhook URL copied.")));
 $("#refresh-rates").addEventListener("click",async()=>{
  const button=$("#refresh-rates");button.disabled=true;button.textContent="Refreshing…";
  try{
   const updated=await api("/api/currencies/rates?refresh=true");
   S.fx=updated;
   if(!updated.available)throw new Error(updated.error||"Kurs belum tersedia.");
   notify("Exchange rates updated · "+(updated.as_of||"latest"));
   await refreshPageData();
  }catch(err){notify(err.message,true);}
  finally{button.disabled=false;button.textContent="Refresh exchange rates";}
 });
}
function exportCsv(){
 const rows=S.transactions.length?S.transactions:(S.overview?.recent_transactions||[]);
 const header=["id","type","description","amount","currency","to_amount","to_currency","exchange_rate","category","wallet","source","occurred_at","status"];
 const lines=[header.join(",")];
 rows.forEach(x=>{
  const fields=[x.id,x.transaction_type,x.description,x.amount,x.currency||"IDR",x.to_amount??"",x.to_currency||"",x.exchange_rate??"",x.category_name||"",x.wallet_name||x.from_wallet_name||"",x.source,x.occurred_at,x.status||"posted"];
  lines.push(fields.map(v=>'"'+String(v??"").replaceAll('"','""')+'"').join(","));
 });
 const blob=new Blob(["\uFEFF"+lines.join("\r\n")],{type:"text/csv;charset=utf-8"});
 const objectUrl=URL.createObjectURL(blob),a=document.createElement("a");
 a.href=objectUrl;a.download="finbot-transactions-"+new Date().toISOString().slice(0,10)+".csv";
 document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(objectUrl);
 notify("CSV export created.");
}
async function loadPage(){
 setTitle();
 $("#page-content").innerHTML='<div class="loading-state"><span class="spinner"></span>Loading your finance workspace…</div>';
 try{
  if(S.page==="overview"){await Promise.all([fetchOverview(),fetchTransactions()]);await renderOverview();}
  else if(S.page==="transactions"){await fetchTransactions();await renderTransactions();}
  else if(S.page==="wallets"){const d=await api("/api/wallets");S.wallets=d.wallets||[];await renderWallets();}
  else if(S.page==="budgets"){await Promise.all([fetchBudgets(),fetchOverview()]);await renderBudgets();}
  else if(S.page==="reports"){await fetchReport();await renderReports();}
  else if(S.page==="assistant"){await renderAssistant();}
  else if(S.page==="settings"){await fetchWhatsApp();await renderSettings();}
 }catch(err){
  $("#page-content").innerHTML='<div class="card empty-state"><div class="empty-icon">!</div><h3>Workspace could not load</h3><p>'+esc(err.message)+'</p><button class="button button-secondary" id="retry">Try again</button></div>';
  $("#retry")?.addEventListener("click",loadPage);
 }
}
async function refreshPageData(){
 if(S.page==="overview"){await Promise.all([fetchOverview(),fetchTransactions()]);}
 else if(S.page==="wallets"){const d=await api("/api/wallets");S.wallets=d.wallets||[];}
 else if(S.page==="budgets"){await Promise.all([fetchBudgets(),fetchOverview()]);}
 else{await fetchTransactions();}
 await loadPage();
}
function navigate(page){
 if(!titles[page])return;
 S.page=page;loadPage();$("#sidebar").classList.remove("open");
}
$$(".nav-link").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.page)));
$("#quick-add").addEventListener("click",()=>openTxModal());
$("#mobile-menu").addEventListener("click",()=>$("#sidebar").classList.toggle("open"));
$("#signout-btn").addEventListener("click",async()=>{
 try{await window.hatchable.auth.signOut();location.href="/login";}
 catch(_){notify("Could not sign out.",true);}
});
bootstrap().then(loadPage).catch(err=>{
 $("#page-content").innerHTML='<div class="card empty-state"><div class="empty-icon">!</div><h3>Could not initialize FinBot</h3><p>'+esc(err.message)+'</p><button class="button button-secondary" id="init-retry">Retry</button></div>';
 $("#init-retry")?.addEventListener("click",()=>location.reload());
});
})();