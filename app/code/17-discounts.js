// ---- discounts ----
function openDisc(){
  const B=billOf(ordTickets());if(!B.anchor){toast("Send an order first");return}
  $("discSub").textContent=`Subtotal ${money(B.sub)}`;
  const quick=[["pct",10],["pct",15],["pct",20],["pct",25],["pct",50],["amt",5],["amt",10]];
  $("discQuick").innerHTML=quick.map(([t,v])=>`<button data-t="${t}" data-v="${v}">${t==="pct"?v+"%":"£"+v+" off"}</button>`).join("");
  $("dReason").innerHTML=DISC_REASONS.map(x=>`<option>${x}</option>`).join("");
  const d=B.disc;$("dType").value=d?d.type:"pct";$("dVal").value=d?d.value:"";$("dReason").value=d&&d.reason?d.reason:(ord.pickup&&!B.autoDisc?"Takeaway":"Friends & family");$("dNote").value=d&&d.note?d.note:"";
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

