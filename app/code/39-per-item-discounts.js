// ---- per-item discounts (tap an item on the bill) ----
const IDISC_REASONS=["Takeaway deal","Promo","Staff","Complaint","Friends & family"];
// make an item already on the bill extra large (waiter forgot at order time): one at a time, like a void
async function makeXL(k,extra){
  const B=billOf(ordTickets()),l=B.lines.find(x=>x.k===k);if(!l)return false;const xn=xlName(l.n);if(!ITEMS[xn])return false;
  if((B.itPaid[k]||0)>0){toast("Part of this is already paid — take the payment off first");return false}
  const t=[...B.live].reverse().find(t=>t.items.some(y=>!y.v&&y.n===l.n&&y.p===l.p));if(!t)return false;
  const items=t.items.map(y=>({...y})),i=items.findIndex(y=>!y.v&&y.n===l.n&&y.p===l.p),it=items[i];
  const nx={...it,q:1,n:xn,p:Math.round((it.p+extra)*100)/100,xb:waiter?waiter.name:""};
  if(it.q>1){it.q--;items.splice(i+1,0,nx)}else items[i]=nx;
  await patchTicket(t,{items});ticketsChanged();return true}
function openItemDisc(k){
  if(readOnly){toast("View only");return}
  const B=billOf(ordTickets()),l=B.lines.find(x=>x.k===k);if(!l||!B.anchor)return;
  const canXL=XL_ON&&!!ITEMS[xlName(l.n)],xr=(menuOv.xl||{})[l.n],xlDef=xr?xlAdd(l.p,xr):Math.round(l.p*50)/100;
  const cur=B.idisc[k];let sel={t:cur?cur.t:"pct",v:cur?cur.v:0,r:cur?cur.r:(ord.pickup?"Takeaway deal":"Promo")};
  const draw=()=>{const g=l.q*l.p,amt=sel.v?Math.round((sel.t==="pct"?g*sel.v/100:Math.min(g,sel.v))*100)/100:0;
    $("xBody").innerHTML=(canXL?`<div class="xlbox"><div class="gl-title"><span>⬆ Extra large</span></div><div class="xlmk"><button class="btn sec" data-xlhalf style="flex:0 0 auto">+50% · ${money(Math.round(l.p*50)/100)}</button><label class="xla">or +£<input id="xlVal" type="number" inputmode="decimal" min="0" max="99" step="0.10" value="${(Math.round(xlDef*100)/100).toFixed(2)}"></label><button class="btn pri" data-xlmake>Make ${l.q>1?"1 of "+l.q:"it"} extra large</button></div></div><div class="gl-title" style="margin-top:12px"><span>🏷 Or discount</span></div>`:"")+`<div class="spsum"><div><span>Item</span><b>${money(g)}</b></div><div><span>Discount</span><b>−${money(amt)}</b></div><div class="lft"><span>Now</span><b>${money(g-amt)}</b></div></div>
      <div class="gl-title"><span>Percent off</span></div><div class="dchips">${[10,15,20,25,30,50].map(v=>`<button data-ip="${v}" class="${sel.t==="pct"&&sel.v===v?"on":""}">${v}%</button>`).join("")}</div>
      <div class="gl-title"><span>Or pounds off</span></div><div class="dchips">${[1,2,3,5].map(v=>`<button data-ia="${v}" class="${sel.t==="amt"&&sel.v===v?"on":""}">£${v}</button>`).join("")}</div>
      <div class="row2" style="margin-top:6px"><div class="fld"><label for="idVal">Other amount</label><input id="idVal" type="number" inputmode="decimal" min="0" step="0.5" value="${sel.v||""}"></div>
      <div class="fld"><label for="idType">Type</label><select id="idType"><option value="pct"${sel.t==="pct"?" selected":""}>% off</option><option value="amt"${sel.t==="amt"?" selected":""}>£ off</option></select></div></div>
      <div class="gl-title"><span>Reason</span></div><div class="dchips">${IDISC_REASONS.map(r=>`<button data-ir="${r}" class="${sel.r===r?"on":""}">${r}</button>`).join("")}</div>`;
    $("xFoot").innerHTML=`${cur?`<button class="btn dng" data-irm>Remove</button>`:`<button class="btn sec" data-xdone>Cancel</button>`}<button class="btn pri" data-iok${sel.v?"":" disabled"}>Apply to ${l.q} × ${esc(l.n)}</button>`;
    const iv=$("idVal"),it=$("idType");iv.oninput=it.onchange=()=>{sel.v=Math.max(0,+iv.value||0);sel.t=it.value;
      const g=l.q*l.p,a=sel.v?Math.round((sel.t==="pct"?g*sel.v/100:Math.min(g,sel.v))*100)/100:0,bx=$("xBody").querySelectorAll(".spsum b");
      bx[1].textContent="−"+money(a);bx[2].textContent=money(g-a);$("xBody").querySelectorAll("[data-ip].on,[data-ia].on").forEach(c=>c.classList.remove("on"));
      const ok=$("xFoot").querySelector("[data-iok]");if(ok)ok.disabled=!sel.v};
  };
  openX("idisc",(canXL?"Extra large / discount: ":"Discount: ")+l.n,`${l.q} × ${money(l.p)}${cur?" · now "+idiscLabel(cur):""}`,async e=>{
    const b=e.target.closest("button");if(!b)return;
    if(b.hasAttribute("data-xlhalf")){$("xlVal").value=(Math.round(l.p*50)/100).toFixed(2);return}
    if(b.hasAttribute("data-xlmake")){const v=Math.round(+$("xlVal").value*100)/100;if(!isFinite(v)||v<=0||v>=100){toast("Type the extra amount, e.g. 2");return}
      b.disabled=true;if(await makeXL(k,v)){closeX();renderOrder();toast(`1 × ${l.n} → extra large +${money(v)}`)}else b.disabled=false;return}
    if(b.dataset.ip){sel.t="pct";sel.v=+b.dataset.ip;draw();return}
    if(b.dataset.ia){sel.t="amt";sel.v=+b.dataset.ia;draw();return}
    if(b.dataset.ir){sel.r=b.dataset.ir;draw();return}
    const save=async val=>{const m={...billOf(ordTickets()).idisc};if(val)m[k]=val;else delete m[k];await patchTicket(B.anchor,{idisc:m});closeX();ticketsChanged();renderOrder()};
    if(b.hasAttribute("data-irm")){await save(null);toast("Discount removed");return}
    if(b.hasAttribute("data-iok")&&sel.v){
      const val={t:sel.t,v:sel.v,r:sel.r,by:waiter?waiter.name:""};
      const big=sel.r!=="Takeaway deal"&&(sel.t==="pct"?sel.v>10:sel.v>5);
      if(big&&Date.now()>mgrUntil){closeX();managerGate(async()=>{mgrUntil=Date.now()+MGR_GRACE;const m={...billOf(ordTickets()).idisc,[k]:val};await patchTicket(B.anchor,{idisc:m});ticketsChanged();renderOrder();toast("Discount applied")},"Discounts over 10% or £5 need a manager");return}
      await save(val);toast(`${l.n}: ${idiscLabel(val)}`)}
  });
  draw();
}

