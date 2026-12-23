// ---- discounts ----
function openDisc(){
  const B=billOf(ordTickets());if(!B.anchor){toast("Send an order first");return}
  $("discSub").textContent=`Subtotal ${money(B.sub)}`;
  const quick=[["pct",10],["pct",15],["pct",20],["pct",25],["pct",50],["amt",5],["amt",10]];
  $("discQuick").innerHTML=quick.map(([t,v])=>`<button data-t="${t}" data-v="${v}">${t==="pct"?v+"%":"£"+v+" off"}</button>`).join("");
  $("dReason").innerHTML=DISC_REASONS.map(x=>`<option>${x}</option>`).join("");
  const d=B.disc;$("dType").value=d?d.type:"pct";$("dVal").value=d?d.value:"";$("dReason").value=d&&d.reason?d.reason:(ord.pickup&&!B.autoDisc?"Takeaway":"Friends & family");$("dNote").value=d&&d.note?d.note:"";
  $("dLoy").value="";$("dLoyMsg").hidden=true;
  discPreview();$("discOv").classList.add("show");
}
function discPreview(){
  const B=billOf(ordTickets()),t=$("dType").value,v=Math.max(0,+$("dVal").value||0);
  const base=B.sub-B.itemDisc-B.autoDisc;let a=t==="pct"?Math.round(base*Math.min(v,100))/100:Math.min(base,v);
  $("discPrev").textContent=v?`Takes off ${money(a)} → total ${money(Math.max(0,base-a))}${B.autoDisc?` (${tkLabel(B)} already off)`:""}`:"Pick a quick option or type an amount.";
  document.querySelectorAll("#discQuick button").forEach(b=>b.classList.toggle("on",b.dataset.t===t&&+b.dataset.v===v));
}
$("discQuick").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;$("dType").value=b.dataset.t;$("dVal").value=b.dataset.v;discPreview()});
["dType","dVal"].forEach(id=>$(id).addEventListener("input",discPreview));
$("discClose").onclick=()=>$("discOv").classList.remove("show");
const bigDisc=d=>d&&d.type!=="none"&&d.reason!=="Takeaway"&&(d.type==="pct"?d.value>10:d.value>5);
async function setDisc(d,ok){
  if(readOnly){toast("View only");return}
  // a "Takeaway" discount on top of the automatic one is a second discount, so it needs a manager like any other big one
  if(!ok&&(bigDisc(d)||(d.type!=="none"&&d.reason==="Takeaway"&&billOf(ordTickets()).autoDisc>0))&&Date.now()>mgrUntil){$("discOv").classList.remove("show");managerGate(()=>{mgrUntil=Date.now()+MGR_GRACE;setDisc(d,true)},"Discounts over 10% or £5 need a manager");return}
  if(d.type!=="none")d.by=waiter?waiter.name:"";
  const B=billOf(ordTickets());if(!B.anchor)return;
  await patchTicket(B.anchor,{disc:d});$("discOv").classList.remove("show");
  toast(d.type==="none"?"Discount removed":"Discount applied: "+discLabel(d));ticketsChanged();
}
$("discApply").onclick=()=>{const v=+$("dVal").value||0;if(!v){toast("Enter an amount");return}
  const t=$("dType").value;if(t==="pct"&&v>100){toast("Max 100%");return}
  setDisc({type:t,value:v,reason:$("dReason").value,note:$("dNote").value.trim()})};
$("discNone").onclick=()=>setDisc({type:"none",value:0,reason:"",note:""});
// App loyalty card: the customer's app shows a barcode (T57 + 8 letters/digits). Staff press ⭐ Scan loyalty card on the bill
// (or use the box in Discount); a USB/Bluetooth scanner types the code and presses Enter, or staff type the code under it.
// The card is looked up in "loyalty" (made by the takeaway function when the customer asks for a card), its name is shown
// so staff can check it, and today's card % goes on the bill: the special event % while one is on, otherwise the normal %.
const loyCode=v=>{let c=String(v||"").toUpperCase().replace(/[^A-Z0-9]/g,"");if(c.startsWith("T57")&&c.length===11)c=c.slice(3);return c};
function loyNow(){const e=settings.loyEv;if(e&&e.pct&&e.to&&todayKey()<=e.to)return {pct:e.pct,ev:e};return {pct:settings.loyPct||0,ev:null}}
const loyEvLabel=e=>(e.name?e.name+" · ":"Special event · ")+"until "+new Date(e.to+"T12:00").toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short"});
function readLoyEv(){if(!$("lvOn").checked)return null;return cleanLoyEv({pct:$("lvPct").value,to:$("lvTo").value,name:$("lvName").value.trim()})}
function fillLoyEv(){const e=settings.loyEv,live=e&&todayKey()<=e.to;$("lvOn").checked=!!live;$("lvPct").value=live?e.pct:"";$("lvTo").value=live?e.to:"";$("lvName").value=live?e.name||"":""}
async function checkLoy(box,out,done){
  if(/^P57/i.test(promoCode($(box).value))){const v=$(box).value;$(box).value="";$("loyOv").classList.remove("show");$("discOv").classList.remove("show");redeemPromo(v);return}
  const code=loyCode($(box).value),msg=t=>{$(out).textContent=t;$(out).hidden=false};
  if(code.length!==8){msg("That doesn't look like a card code: 8 letters and numbers.");return}
  const L=loyNow();
  if(!L.pct&&!ptsCfg.on){msg("Loyalty cards are switched off (⭐ Manager → Settings).");return}
  if(!db){msg("Not connected. Try again in a moment.");return}
  msg("Checking…");
  let c=null;try{const sn=await (db.base||db).doc("loyalty/"+code).get();c=sn&&sn.exists?sn.data():null}catch(e){msg("Couldn't check the card. Try again.");return}
  if(!c||c.off){msg("Card not found. Check the code, or ask the customer to open their card in the app.");$(box).select();return}
  if(!TRAIN&&!readOnly){try{await (db.base||db).doc("loyalty/"+code).set({...c,uses:(+c.uses||0)+1,last:Date.now()})}catch(e){}}
  if(done)done();
  if(ptsCfg.on){await ptsScan(code,c);return}   // ⭐ Loyalty points: welcome offer once, then points
  // the % is set by a manager in Settings, so a card over 10% doesn't ask for a manager PIN again
  setDisc({type:"pct",value:L.pct,reason:"Loyalty card",note:(str(c.name,40)+" · "+code+(L.ev?" · "+(L.ev.name||"special event"):"")).slice(0,80)},true);
}
$("dLoyGo").onclick=()=>checkLoy("dLoy","dLoyMsg");
$("dLoy").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();checkLoy("dLoy","dLoyMsg")}});
function openLoy(){
  const B=billOf(ordTickets());if(!B.anchor){toast("Send an order first");return}
  const c=ptsCfg.on?loyBillOf(B):null;if(c){openPts(c.code,0);return}   // a card is already on this bill: its points and rewards
  openLoyScan()}
function openLoyScan(){
  const B=billOf(ordTickets());if(!B.anchor){toast("Send an order first");return}
  const L=loyNow();if(!L.pct&&!ptsCfg.on){toast("Loyalty cards are switched off (⭐ Manager → Settings)");return}
  if(ptsCfg.on){$("loyPctBig").textContent=L.pct?L.pct+"% off a first visit":"Loyalty points";$("loyEvLine").textContent=(L.pct?"then ":"")+ptsCfg.per+" points for every £1"+(L.ev?" · ⭐ "+loyEvLabel(L.ev):"")}
  else{$("loyPctBig").textContent=L.pct+"% off";$("loyEvLine").textContent=L.ev?"⭐ "+loyEvLabel(L.ev):"Normal loyalty discount"}
  $("loyWarn").hidden=!(B.disc&&B.disc.reason!=="Loyalty card");
  $("lScan").value="";$("lScanMsg").hidden=true;$("loyOv").classList.add("show");setTimeout(()=>{try{$("lScan").focus()}catch(_){}},60);
}
const loyClose=()=>$("loyOv").classList.remove("show");
$("loyClose").onclick=loyClose;$("loyCancel").onclick=loyClose;
$("lScanGo").onclick=()=>checkLoy("lScan","lScanMsg",loyClose);
$("lScan").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();checkLoy("lScan","lScanMsg",loyClose)}});
// A barcode scanner is a keyboard that types very fast and presses Enter. If a loyalty card is scanned while no box is
// ready for it (staff didn't press the button first), catch it anyway: on an open bill it goes straight on, elsewhere say what to do.
let scanBuf="",scanAt=0;
document.addEventListener("keydown",e=>{
  const t=e.target,typing=t&&t.matches&&t.matches("input,textarea,select,[contenteditable]");
  if(typing&&t.id!=="lScan"&&t.id!=="dLoy"&&t.value!==undefined&&!/^[TP]5?7?$/i.test(t.value))return;   // someone is typing in a box
  if(t&&(t.id==="lScan"||t.id==="dLoy"))return;   // those boxes handle it themselves
  const now=Date.now();if(now-scanAt>80)scanBuf="";scanAt=now;
  if(e.key==="Enter"){const c=scanBuf;scanBuf="";
    if(/^P57[A-Z0-9]{8}$/i.test(c)){e.preventDefault();e.stopPropagation();if(typing)t.value="";redeemPromo(c);return}   // 🎟 promo QR code
    if(/^T57[A-Z0-9]{8}$/i.test(c)){e.preventDefault();e.stopPropagation();if(typing)t.value="";
      if(!ord){toast("⭐ Loyalty card scanned: open the table's bill first, then scan it again",4500);return}
      if(!billOf(ordTickets()).anchor){toast("Send the order first, then scan the loyalty card",4500);return}
      openLoyScan();$("lScan").value=c;checkLoy("lScan","lScanMsg",loyClose)}
    return}
  if(e.key&&e.key.length===1)scanBuf=(scanBuf+e.key).slice(-20);
},true);

