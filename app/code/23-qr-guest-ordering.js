// ---------- QR table ordering (guest page) ----------
// switched off (owner, 15 Nov): customers can't order from their phones; a scanned code just says to ask a waiter.
// The code is kept so it can be switched back on by setting this to true.
const QR_ORDERING=false;
let guestId=null;const gCart={};let gCat=null;
const CALL_WINDOW=12*3600e3;
const callStore=useColl("calls",()=>{syncCalls();if(view==="guest")renderGuest()},q=>q.where("at",">=",Date.now()-CALL_WINDOW));
function syncCalls(){
  const live=new Set();
  Object.entries(callStore.docs).forEach(([id,c])=>{if(!c||c.done||!(+c.at>Date.now()-CALL_WINDOW))return;
    const tid=+c.table||(c.tname?guestFromHash("#table-"+String(c.tname).toLowerCase().replace(/\s+/g,"")):0);if(!T[tid])return;const g=groupFor(tid);live.add("call-"+id);
    if(!flashes["call-"+id]){const what=c.what==="bill"?"bill":c.what==="ready"?"ready":"waiter";flashes["call-"+id]={kind:"call",until:0,tables:g,label:gname(g),what,cid:id};
      if(stInit&&view!=="kitchen"&&view!=="bar"&&view!=="guest"){chime("srv");if(what==="ready"){try{navigator.vibrate&&tapped()&&navigator.vibrate([200,100,200])}catch(_){}toast("🔔 "+gname(g)+" — food ready",6000)}}}});
  for(const id in flashes)if(id.startsWith("call-")&&!live.has(id))delete flashes[id];
  renderAlerts();if(!dragging&&view==="floor")render();
}
function doneCall(cid){const c=callStore.docs[cid];if(c)callStore.put(cid,Object.assign({},c,{done:true})).catch(()=>{})}
function guestFromHash(h){const m=/^#table-([a-z0-9]+)$/i.exec(h||"");if(!m)return null;const k=m[1].toLowerCase();
  for(let i=1;i<=N;i++)if(tname(i).toLowerCase()===k)return i;const p=PAIRS.find(p=>p.name.toLowerCase()===k);return p?p.ids[0]:null}
const tableHash=id=>"table-"+tname(id).toLowerCase();
function gCartList(){return gCart[guestId]||(gCart[guestId]=[])}
function renderGuest(){
  if(!guestId)return;
  if(!QR_ORDERING){$("gTab").textContent="";$("gBody").innerHTML=`<div class="gcard" style="text-align:center;padding:28px 18px"><h3>Benvenuti!</h3><p>Please order with a member of staff — they'll be with you shortly.</p><p>Grazie · Thank you</p></div>`;$("gBar").innerHTML="";return}const g=groupFor(guestId),L=leadOf(g),b=state.bookings[L];
  const open=!!(b||activeFor(g).length);
  $("gTab").textContent=gnameLong(g);
  const mine=activeFor(g).slice().sort((a,c)=>a.createdAt-c.createdAt);
  const stTxt=t=>t.hold?["hold","Waiting for staff"]:t.status==="served"?["served","Served"]:t.status==="preparing"?["preparing",stOf(t)==="bar"?"Being made":"Being cooked"]:["received","Sent"];
  let h="";
  if(!open){
    h=`<div class="gwrap"><div class="gcard"><h3>Benvenuti!</h3><p>Please let a member of our team seat you first — then you can order straight from your phone using this page.</p></div></div>`;
  }else{
    const c=gCartList();
    const gShow=k=>showCat(k)&&k!=="Deals"&&!isSetSec(k);if(!gCat||!gShow(gCat))gCat=CATS.find(gShow);
    h=`<div class="gcats">${CATS.filter(gShow).map(k=>`<button data-gc="${esc(k)}" class="${k===gCat?"on":""}">${BAR_CATS.has(k)?"🍷 ":k==="Specials"?"⭐ ":""}${esc(k)}</button>`).join("")}</div><div class="gwrap">`;
    if(mine.length)h+=`<div class="gcard"><h3>Your orders</h3>${mine.map(t=>{const [cl,tx]=stTxt(t);return `<div class="gord"><span>${t.items.map(x=>`${x.q}× ${esc(x.n)}`).join(", ")}</span><span class="gst ${cl}">${tx}</span></div>`}).join("")}</div>`;
    const list=secList(gCat).filter(([n])=>!WINE_ONLY(n)&&!isDeal(n));
    h+=`<div class="gsec"><h4>${esc(gCat.toUpperCase())}</h4>${list.map(([n,p,d])=>{const q=c.filter(x=>x.n===n).reduce((a,x)=>a+x.q,0);
      const out=outSet.has(n);
      return `<div class="gitem${out?" out":""}" data-n="${esc(n)}"><div class="nm"><b>${esc(n)}${enTag(n)}</b>${d?`<small>${esc(d)}</small>`:""}</div><div class="pr">${priceOf(n)<p?`<s>${money(p)}</s> <b class="hhp">${money(priceOf(n))}</b>`:money(p)}</div>
        <div class="step">${q?`<button data-a="dec">−</button><span>${q}</span>`:""}${out?`<span class="oos">Sold out</span>`:`<button class="add" data-a="inc">+</button>`}</div></div>`}).join("")}</div>`;
    if(BAR_CATS.has(gCat)&&["Beer & Cider","Wine","Prosecco & Spritz","Spirits","Gin","Shots"].includes(gCat))h+=`<p class="trial">We operate Challenge 25 — we may ask for ID when we bring alcoholic drinks.</p>`;
    h+=`<p class="trial">Allergies? Add a note before sending, or ask a member of staff. Halal &amp; gluten-free options available.</p></div>`;
  }
  $("gBody").innerHTML=h;
  const c=gCartList(),n=c.reduce((a,x)=>a+x.q,0),sum=c.reduce((a,x)=>a+x.q*priceOf(x.n),0);
  $("gBar").innerHTML=(open&&n?`<button class="btn pri cart" data-g="cart">View order · ${n} · ${money(sum)}</button>`:"")+
    `<button class="btn sec" data-g="waiter">🙋 Call waiter</button>`+(open&&!n?`<button class="btn sec" data-g="bill">💷 Bill</button>`:"");
}
$("gBody").addEventListener("click",e=>{
  const cb=e.target.closest("[data-gc]");if(cb){gCat=cb.dataset.gc;renderGuest();$("guest").scrollTop=0;return}
  const it=e.target.closest(".gitem");if(!it)return;const n=it.dataset.n,c=gCartList(),a=e.target.closest("[data-a]");
  if(a&&a.dataset.a==="dec"){const l=c.find(x=>x.n===n);if(l){l.q--;if(l.q<=0)c.splice(c.indexOf(l),1)}}
  else{if(outSet.has(n))return;const l=c.find(x=>x.n===n);if(l)l.q++;else c.push({n,q:1,note:""})}
  renderGuest();
});
let gNote="";
function openGuestCart(){
  const c=gCartList(),sum=c.reduce((a,x)=>a+x.q*priceOf(x.n),0);
  $("gCartSub").textContent=gnameLong(groupFor(guestId));
  $("gCartBody").innerHTML=c.length?c.map((x,i)=>`<div class="cl" data-i="${i}"><div class="r1"><b>${esc(x.n)}</b><span class="pr">${money(priceOf(x.n)*x.q)}</span>
    <div class="step"><button data-a="dec">−</button><span>${x.q}</span><button class="add" data-a="inc">+</button></div></div></div>`).join("")+
    `<div class="cl"><b style="font-size:13px">Allergies or requests</b><input id="gNote" maxlength="200" placeholder="e.g. nut allergy, no onions" value="${esc(gNote)}"></div>`+
    `<div class="bill" style="margin:6px 18px 0"><span>Total</span><span>${money(sum)}</span></div><p class="trial" style="padding:6px 18px 0">A member of staff will confirm your order. You pay at the end as usual.</p>`
    :`<div class="empty">Your order is empty.</div>`;
  $("gCartFoot").innerHTML=`<button class="btn sec" data-gf="more">+ Add more</button><button class="btn pri" data-gf="send"${c.length?"":" disabled"}>Send order</button>`;
  $("gCartOv").classList.add("show");
}
$("gCartClose").onclick=()=>$("gCartOv").classList.remove("show");
$("gCartBody").addEventListener("input",e=>{if(e.target.id==="gNote")gNote=e.target.value});
$("gCartBody").addEventListener("click",e=>{const row=e.target.closest(".cl[data-i]"),a=e.target.closest("[data-a]");if(!row||!a)return;
  const c=gCartList(),x=c[+row.dataset.i];if(a.dataset.a==="inc")x.q++;else{x.q--;if(x.q<=0)c.splice(+row.dataset.i,1)}openGuestCart();renderGuest()});
$("gCartFoot").addEventListener("click",async e=>{
  const b=e.target.closest("[data-gf]");if(!b)return;
  if(b.dataset.gf==="more"){$("gCartOv").classList.remove("show");return}
  const c=gCartList();if(!c.length)return;
  const g=groupFor(guestId);if(!(state.bookings[leadOf(g)]||activeFor(g).length)){toast("Please ask staff to seat you first");return}
  const ids=g.slice().sort((a,x)=>a-x),no=tickets.reduce((m,t)=>Math.max(m,t.no||0),0)+1;
  const parts=[["kitchen",c.filter(x=>ITEMS[x.n].station!=="bar")],["bar",c.filter(x=>ITEMS[x.n].station==="bar")]].filter(p=>p[1].length);
  b.disabled=true;
  try{for(const [st,list] of parts){const t={id:"q"+Date.now().toString(36)+Math.random().toString(36).slice(2,6)+st[0],date:dateKey,tables:ids,station:st,label:gname(g),
      items:list.map(x=>({n:x.n,q:x.q,p:priceOf(x.n),note:"",c:courseOf(x.n)})),note:gNote.trim(),status:"new",createdAt:Date.now(),updatedAt:Date.now(),closed:false,no,covers:0,hold:true,qr:true};
      await putTicket(t);if(!tickets.find(x=>x.id===t.id))tickets.push(t)}
    gCart[guestId]=[];gNote="";$("gCartOv").classList.remove("show");ticketsChanged();renderGuest();toast("Thank you! Your order has been sent — staff will confirm it shortly.");}
  catch(err){b.disabled=false;toast("Couldn't send — please ask a member of staff")}
});
$("gBar").addEventListener("click",async e=>{
  const b=e.target.closest("[data-g]");if(!b)return;const w=b.dataset.g;
  if(w==="cart"){openGuestCart();return}
  try{await callStore.put("c"+Date.now().toString(36)+Math.random().toString(36).slice(2,5),{table:guestId,what:w==="bill"?"bill":"waiter",at:Date.now(),done:false});
    toast(w==="bill"?"We'll bring your bill shortly 🙏":"A member of staff is on the way 🙏")}catch(_){toast("Please wave to a member of staff")}
});
