// ---- waiter login ----
function updWaiter(){const b=$("waiterBtn");if(b){b.textContent=waiter?"👤 "+waiter.name:"👤 Log in";b.classList.toggle("on",!!waiter)}const w=$("barWho");if(w){w.textContent=waiter?"👤 Bar: "+waiter.name:"👤 Who's on the bar?";w.classList.toggle("on",!!waiter)}}
function setWaiter(w){waiter=w;try{localStorage.setItem("t57-waiter",JSON.stringify(w))}catch(e){}updWaiter();if(ord&&$("ordOv").classList.contains("show"))renderOrder()}
function pickWaiter(then,title){
  const list=staffList();
  if(!list.length){toast("Add staff first: Staff → Manage staff");if(then)then();return}
  openX("waiter",title||(location.hash==="#bar"?"Who's on the bar?":"Who's serving?"),waiter?"Logged in: "+waiter.name:"Tap your name, then your PIN",e=>{
    const b=e.target.closest("[data-w]");
    if(b){const p=list.find(x=>x.id===b.dataset.w);if(!p)return;closeX();
      askPin(p.name,"Enter your PIN",async v=>{if(!await pinOk(v,p.id,p.pin))return false;closePad();setWaiter({id:p.id,name:p.name});toast("👤 "+p.name+(location.hash==="#bar"?" is on the bar":" is serving"));if(then)then();return true});return}
    if(e.target.closest("[data-wout]")){setWaiter(null);closeX();toast("Logged out")}});
  $("xBody").innerHTML=`<div class="wgrid">${list.map((p,i)=>`<button data-w="${p.id}" class="${waiter&&waiter.id===p.id?"on":""}"><span class="av" style="background:${COLORS[i%COLORS.length]}">${esc(p.name[0].toUpperCase())}</span><b>${esc(p.name)}</b><small>${esc(p.role||"Staff")}</small></button>`).join("")}</div>
    <p class="trial">Orders, voids and discounts are saved under your name and show on the day report. This device remembers you until someone else logs in.</p>`;
  $("xFoot").innerHTML=waiter?`<button class="btn dng" data-wout>Log out ${esc(waiter.name)}</button><button class="btn sec" data-xdone>Close</button>`:`<button class="btn sec" data-xdone>Close</button>`;
}
$("waiterBtn").onclick=()=>pickWaiter();$("barWho").onclick=()=>pickWaiter();
setTimeout(updWaiter,0);

// ---- out of stock (kitchen & bar) ----
var xStation="kitchen";
function openStock(st){
  xStation=st;
  openX("stock",st==="bar"?"Bar · out of stock":"Kitchen · out of stock","Tap to mark an item out — tap again when it's back",async e=>{
    if(e.target.closest("[data-oclear]")){const keep=[...outSet].filter(n=>ITEMS[n]&&ITEMS[n].station!==xStation);await saveStock(keep);toast("Everything back on");return}
    const b=e.target.closest("[data-oi]");if(!b)return;const n=b.dataset.oi;const s2=new Set(outSet);const was=s2.has(n);was?s2.delete(n):s2.add(n);
    await saveStock([...s2]);toast(was?`✓ ${n} — back on`:`⛔ ${n} — out`)});
  $("xBody").innerHTML=`<input id="stSearch" class="stsearch" placeholder="Search…" autocomplete="off"><div id="stList"></div>`;
  $("xFoot").innerHTML=`<button class="btn sec" data-oclear>All back in stock</button><button class="btn pri" data-xdone>Done</button>`;
  $("stSearch").oninput=renderStock;renderStock();
}
async function saveStock(list){if(readOnly){toast("View only");return}outSet=new Set(list);renderStock();renderKitchen();try{await stockStore.put("main",{out:list,at:Date.now()})}catch(_){}}
function renderStock(){
  const el=$("stList");if(!el||xKind!=="stock")return;const q=($("stSearch").value||"").trim().toLowerCase();
  const out=[...outSet].filter(n=>ITEMS[n]&&ITEMS[n].station===xStation);
  let h=out.length?`<div class="gl-title"><span>Out now</span><em>${out.length}</em></div><div class="stg">${out.map(n=>`<button data-oi="${esc(n)}" class="o">⛔ ${esc(n)}</button>`).join("")}</div>`:"";
  MENU.forEach(([cat,list])=>{if((xStation==="bar")!==BAR_CATS.has(cat))return;
    const items=list.filter(([n])=>!q||n.toLowerCase().includes(q));if(!items.length)return;
    h+=`<div class="gl-title"><span>${esc(cat)}</span></div><div class="stg">${items.map(([n])=>`<button data-oi="${esc(n)}" class="${outSet.has(n)?"o":""}">${outSet.has(n)?"⛔ ":""}${esc(n)}</button>`).join("")}</div>`});
  el.innerHTML=h||`<div class="empty">Nothing matches.</div>`;
}
document.addEventListener("click",e=>{const b=e.target.closest("[data-stock]");if(b)openStock(b.dataset.stock)});

// ---- voids (manager PIN + reason) ----
const VOID_REASONS=["Wrong item","Changed mind","Kitchen mistake","Complaint","Dropped / spilt","Too long","Other"];
function startVoid(tid,xi){
  if(readOnly){toast("View only");return}
  const t=tickets.find(x=>x.id===tid);if(!t||!t.items[xi]||t.items[xi].v)return;
  mgrCheck(()=>{const x=t.items[xi];
    openX("void","Void 1× "+x.n,`${t.label} · ${money(x.p)}`,async e=>{
      const b=e.target.closest("[data-vr]");if(!b)return;closeX();
      const it=t.items[xi];if(!it||it.v)return;const vr=b.dataset.vr,vb=waiter?waiter.name:"Manager";
      // worked out on the newest copy of the order, so a change made on another tablet in the same second isn't undone
      const vd=items=>items.filter(y=>y.v&&y.n===it.n&&y.p===it.p&&y.vr===vr).reduce((a,y)=>a+y.q,0),want=vd(t.items)+1;
      await itemsOp(t,items=>{const i=items.findIndex(y=>unitLike(y,it)&&ownKey(y)===ownKey(it)&&(y.lid||"")===(it.lid||""));if(i<0)return null;
        const vv={...items[i],q:1,v:true,vr,vb};if(items[i].q>1){items[i].q--;items.splice(i+1,0,vv)}else items[i]=vv;return items},items=>vd(items)>=want);
      toast(`Voided 1× ${it.n} · ${vr}`);ticketsChanged()});
    $("xBody").innerHTML=`<div class="gl-title"><span>Why?</span></div><div class="dchips">${VOID_REASONS.map(r=>`<button data-vr="${r}">${r}</button>`).join("")}</div>
      <p class="trial">It comes off the bill, the ${stOf(t)==="bar"?"bar":"kitchen"} sees it crossed out, and it's listed under Voids on the day report.</p>`;
    $("xFoot").innerHTML=`<button class="btn sec" data-xdone>Cancel</button>`},"Voids need a manager");
}

async function delCore(list,why,closeAll){const by=waiter?waiter.name:"Manager";
  for(const t of list){const wasLive=t.status!=="served"&&!t.closed;
    const items=t.items.map(x=>x.v?x:Object.assign({},x,{v:true,vr:"Deleted · "+why,vb:by}));
    await patchTicket(t,Object.assign({items,status:"served"},closeAll?{closed:true}:{}));
    if(wasLive&&canThermal())printJob(stOf(t),"cancel","CANCELLED "+t.label,[{t:"*** CANCELLED ***",a:"c",b:1,s:2},{t:t.label+" · order "+(t.no||""),a:"c"},{rule:"-"},
      ...(stOf(t)==="bar"?t.items:kitItems(t.items)).filter(x=>!x.v).map(x=>({t:x.q+" x "+(stOf(t)==="bar"?x.n:x.en||kitchenEn(x.n)),b:1})),{rule:"-"},{t:"Reason: "+why},{t:"By: "+by}],"small")}}
