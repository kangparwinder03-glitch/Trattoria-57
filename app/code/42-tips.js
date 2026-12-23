// ---- tips: every payment (whole bill, split, each person, part cash part card) asks "Tip?" before it's taken ----
// the tip is kept apart from the bill: it never changes what's owed, takings or discounts; it shows on the receipt and as its own line on the reports
let tipSel={k:"0",base:0,m:"card",notes:[]};
const tipAmt=()=>{const b=tipSel.base;if(tipSel.k==="o"){const f=$("tipOther"),v=Math.round(parseFloat(String(f&&f.value||"").replace(/[£,\s]/g,""))*100)/100;return v>0?Math.min(v,999):0}
  const pc=+tipSel.k;return pc>0?Math.round(b*pc+1e-6)/100:0};
function renderTip(){const b=tipSel.base,t=tipAmt(),card=tipSel.m==="card";
  $("confTip").querySelectorAll("[data-tipk]").forEach(x=>x.classList.toggle("on",x.dataset.tipk===tipSel.k));
  const o=$("tipOtherRow");if(o)o.style.display=tipSel.k==="o"?"":"none";
  $("tipSum").innerHTML=card?`Put through the card machine<b>${money(b+t)}</b>${t?`${money(b)} bill + ${money(t)} tip`:"No tip"}`:`Cash to take<b>${money(b+t)}</b>${t?`${money(b)} bill + ${money(t)} tip`:"No tip"}`;
  renderCash()}
// cash: tap the notes the customer hands over (£20 twice = £40) and it shows the change to give back
function renderCash(){const c=$("cashChg");if(!c)return;const due=Math.round((tipSel.base+tipAmt())*100)/100,notes=tipSel.notes||[],g=notes.reduce((a,x)=>a+x,0);
  if(!notes.length){c.className="cashchg";c.style.display="none";return}c.style.display="";
  const d=Math.round((g-due)*100)/100,list=notes.map(x=>"£"+x).join(" + ");
  c.className="cashchg"+(d<0?" short":"");
  c.innerHTML=d<0?`Still to pay<b>${money(-d)}</b><small>Given ${money(g)} (${list}) · needs ${money(due)}</small>`:`Change to give<b>${money(d)}</b><small>Given ${money(g)} (${list}) · ${money(due)} to take</small>`}
function askPay(title,text,base,m,cb){
  ask(title,text,()=>cb(tipAmt()));tipSel={k:"0",base,m,notes:[]};
  const pc=v=>money(Math.round(base*v+1e-6)/100);
  $("confTip").innerHTML=`<div class="gl-title"><span>Tip?</span></div><div class="tiprow"><button data-tipk="0">No tip</button><button data-tipk="10">10%<small>${pc(10)}</small></button><button data-tipk="12.5">12.5%<small>${pc(12.5)}</small></button><button data-tipk="o">Other<small>£</small></button></div>
    <div class="tipother" id="tipOtherRow" style="display:none"><b>£</b><input id="tipOther" type="text" inputmode="decimal" autocomplete="off" placeholder="Tip amount"></div><div class="tipsum" id="tipSum"></div>`+
    (m==="cash"?`<div class="gl-title" style="margin-top:12px"><span>Cash given? Tap each note</span></div><div class="cashrow"><button data-cnote="5">£5</button><button data-cnote="10">£10</button><button data-cnote="20">£20</button><button data-cnote="50">£50</button><button class="clr" data-cnote="0">Clear</button></div><div class="cashchg" id="cashChg" style="display:none"></div>`:"");
  renderTip()}
$("confTip").onclick=e=>{const n=e.target.closest("[data-cnote]");if(n){const v=+n.dataset.cnote;tipSel.notes=v?[...(tipSel.notes||[]),v]:[];renderCash();return}
  const b=e.target.closest("[data-tipk]");if(!b)return;tipSel.k=b.dataset.tipk;renderTip();if(tipSel.k==="o"){const f=$("tipOther");if(f)f.focus()}};
$("confTip").oninput=e=>{if(e.target.id==="tipOther")renderTip()};
const tipOf=(t,f)=>((t&&t.tips)||[]).filter(f||(()=>true)).reduce((a,x)=>a+x.a,0);
const tipRec=(a,m,tab,at)=>Object.assign({a:Math.round(a*100)/100,m,at:at||Date.now(),who:waiter?waiter.name:""},tab?{tab}:{});
const tipLines=(tip,paid)=>tip>0?[PL.lr("Tip",money(tip)),PL.lr("TOTAL PAID",money(paid+tip),1),PL.rule()]:[];
$("confYes").onclick=()=>{if(Date.now()-askAt<600)return;$("confOv").classList.remove("show");const c=confCb;confCb=null;c&&c()};

