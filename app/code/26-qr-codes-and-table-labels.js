// ---- QR code sheet ----
const APP_URL=window.claude?"https://claude.ai/artifact/Kjbyve3vN9Jpzz9vBMD3So":location.origin+location.pathname;
let qrLib=null;
function loadQr(){if(qrLib)return qrLib;qrLib=new Promise(res=>{const sc=document.createElement("script");sc.src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js";
  sc.onload=()=>res(!!window.QRCode);sc.onerror=()=>res(false);document.head.appendChild(sc);setTimeout(()=>res(!!window.QRCode),6000)});return qrLib}
$("setQr").onclick=async()=>{
  $("setOv").classList.remove("show");
  const grid=$("qrGrid");
  grid.innerHTML=Array.from({length:N},(_,k)=>k+1).filter(id=>!isSpare(id)).map(id=>`<div class="qrcard"><b>${esc(tlabel(id))}</b><div class="qrbox" id="qr-${id}">${esc(APP_URL+"#"+tableHash(id))}</div><a href="#${tableHash(id)}" target="_blank" rel="noopener">Preview customer page</a></div>`).join("");
  $("qrOv").classList.add("show");
  if(await loadQr())for(let id=1;id<=N;id++){const el=$("qr-"+id);if(!el)continue;el.textContent="";try{new window.QRCode(el,{text:APP_URL+"#"+tableHash(id),width:128,height:128,correctLevel:window.QRCode.CorrectLevel.M})}catch(_){el.textContent=APP_URL+"#"+tableHash(id)}}
};
$("qrClose").onclick=()=>$("qrOv").classList.remove("show");
// ---- table QR labels: send the QR grid + table name; the printer app draws each sticker to the exact label size ----
try{const v=JSON.parse(localStorage.getItem("t57-lbl")||"{}");if(v.size)$("lblSize").value=v.size;if(v.gap!=null)$("lblGap").value=v.gap}catch(e){}
async function printLabels(ids,to){
  if(!canThermal()){toast("Label printing works on the website version (GitHub link)");return}
  if(!(await loadQr())){toast("Couldn't load the QR maker — check the internet");return}
  const [w,h]=$("lblSize").value.split("x").map(Number),gap=+$("lblGap").value;
  try{localStorage.setItem("t57-lbl",JSON.stringify({size:$("lblSize").value,gap:$("lblGap").value}))}catch(e){}
  const tmp=document.createElement("div");tmp.style.display="none";document.body.appendChild(tmp);
  const labels=ids.map(id=>{tmp.innerHTML="";const q=new window.QRCode(tmp,{text:APP_URL+"#"+tableHash(id),width:64,height:64,correctLevel:window.QRCode.CorrectLevel.M})._oQRCode;
    const n=q.getModuleCount(),rows=[];for(let r=0;r<n;r++){let row="";for(let c=0;c<n;c++)row+=q.isDark(r,c)?"1":"0";rows.push(row)}
    return {brand:"TRATTORIA 57",name:tlabel(id),line3:"Scan to order",line4:"or call a waiter",qr:rows}});
  tmp.remove();
  if(trainNoPrint()){toast("🎓 Training: printing is off, nothing printed");return}
  const id=uid(),target=TRAIN&&db.base?db.base:db;
  try{await target.collection("printjobs").doc(id).set({to,kind:"labels",title:(ids.length===1?"Test label ":"Table labels ×"+ids.length),labels,w,h,gap,date:dateKey,createdAt:Date.now(),by:waiter?waiter.name:""});
    toast(`🏷 ${ids.length} label${ids.length===1?"":"s"} sent to the ${prName(to)} printer`)}catch(e){toast("Couldn't send to printer — try again")}}
$("lblTest").onclick=()=>pickPrinter(to=>printLabels([1],to),"The one with the label roll");
$("lblAll").onclick=()=>pickPrinter(to=>ask(`Print ${N} table labels?`,`One sticker per table on the ${prName(to)} printer. Print a test label first to check the size lines up.`,()=>printLabels(Array.from({length:N},(_,k)=>k+1),to)),"The one with the label roll");


// ================= service-flow extras =================
// generic sheet used by waiter login, out of stock, voids, move, split, reminders
var xKind=null,xClick=null;
function openX(kind,title,sub,onClick){hideUndo();xKind=kind;xClick=onClick;$("xTitle").textContent=title;$("xSub").textContent=sub||"";$("xBody").innerHTML="";$("xFoot").innerHTML="";$("xOv").classList.add("show");$("xBody").scrollTop=0}
function closeX(){$("xOv").classList.remove("show");xKind=null;xClick=null}
$("xClose").onclick=closeX;
$("xOv").addEventListener("pointerdown",e=>{if(e.target===$("xOv"))closeX()});
$("xOv").addEventListener("click",e=>{if(e.target.closest("[data-xdone]")){closeX();return}if(xClick)xClick(e)});
function copyText(txt,msg){(navigator.clipboard?navigator.clipboard.writeText(txt):Promise.reject()).then(()=>toast(msg||"Copied")).catch(()=>{
  const ta=document.createElement("textarea");ta.value=txt;document.body.appendChild(ta);ta.select();try{document.execCommand("copy");toast(msg||"Copied")}catch(_){toast("Couldn't copy")}ta.remove()})}
function mgrCheck(then,why){if(Date.now()<mgrUntil){then();return}managerGate(()=>{mgrUntil=Date.now()+MGR_GRACE;then()},why)}

