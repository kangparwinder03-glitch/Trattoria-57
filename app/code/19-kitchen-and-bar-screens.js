// ---- kitchen board ----
const kFilter={kitchen:"todo",bar:"todo"};
const KSTEPS=[["new","Sent"],["received","Received"],["preparing","Preparing"],["served","Served"]];
// one-tap mode: the kitchen/bar taps a single "Ready" per order (per device, on by default)
const oneTap={};["kitchen","bar"].forEach(st=>{try{oneTap[st]=localStorage.getItem("t57-onetap-"+st)!=="0"}catch(e){oneTap[st]=true}});
const K_BTN={new:["Received","rcv"],received:["Start preparing","prp"],preparing:["Served","srv"]};
const B_BTN={new:["Received","rcv"],received:["Making","prp"],preparing:["Served","srv"]};
const stOf=t=>t.station==="bar"?"bar":"kitchen";
// orders swiped off the kitchen/bar screen: only hidden on this tablet, for today; nothing is deleted
const kDis=new Set();let kDisDay="";
function kDisLoad(){if(kDisDay===dateKey)return;kDisDay=dateKey;kDis.clear();try{(JSON.parse(localStorage.getItem("t57-kdis-"+dateKey)||"[]")||[]).forEach(id=>kDis.add(id))}catch(_){}}
function kDisSave(){try{localStorage.setItem("t57-kdis-"+dateKey,JSON.stringify([...kDis]))}catch(_){}}
// exactly what the "to do" list on a station shows (the tab badge uses this too, so they always agree)
function stationTodo(st){kDisLoad();const now=Date.now();
  return tickets.filter(t=>stOf(t)===st&&!t.hold&&!t.rejected&&!t.wait&&t.status!=="served"&&!kDis.has(t.id)&&!(HANDS_OFF[st]&&((t.closed&&!t.web)||now-t.createdAt>HANDS_OFF_MINS[st]*60000))).sort((a,b)=>a.createdAt-b.createdAt)}
function updStationBadges(){[["kBadge","kitchen"],["bBadge","bar"]].forEach(([id,st])=>{const b=$(id);if(!b)return;const n=stationTodo(st).filter(t=>HANDS_OFF[st]||t.status==="new").length;b.textContent=n;b.classList.toggle("show",n>0)})}
function renderStation(st){
  const root=$(st);if(!root)return;const q=c=>root.querySelector(c);root.classList.toggle("handsoff",!!HANDS_OFF[st]);if(HANDS_OFF[st])kFilter[st]="todo";
  const held=tickets.filter(t=>stOf(t)===st&&t.wait&&!t.closed&&!t.rejected&&t.items.some(x=>!x.v));
  const mine=tickets.filter(t=>stOf(t)===st&&!t.hold&&!t.rejected&&!t.wait);
  const todo=stationTodo(st);
  const served=mine.filter(t=>t.status==="served").sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,30);
  q(".n-todo").textContent=todo.length;q(".n-served").textContent=served.length;
  {const no=[...outSet].filter(n=>ITEMS[n]&&ITEMS[n].station===st).length;q(".n-out").textContent=no?" · "+no:""}
  root.querySelectorAll(".kseg button").forEach(b=>b.classList.toggle("on",b.dataset.kf===kFilter[st]));
  const cnt=x=>todo.filter(t=>t.status===x).length;
  {const lb=q("[data-loud]");if(lb){lb.textContent=loudOn[st]?"📢 Loud":"🔉 Quiet";lb.classList.toggle("on",loudOn[st])}}
  const ot=oneTap[st];{const b=q("[data-onetap]");if(b){b.textContent=ot?"⚡ One tap":"☰ 3 steps";b.classList.toggle("on",ot)}}
  q(".ksum").innerHTML=ot?(kFilter[st]==="todo"&&todo.length?`<span class="ks new">${todo.length} waiting</span>`:""):kFilter[st]==="todo"&&todo.length?`<span class="ks new">${cnt("new")} new</span><span class="ks received">${cnt("received")} received</span><span class="ks preparing">${cnt("preparing")} ${st==="bar"?"making":"preparing"}</span>`:"";
  const list=kFilter[st]==="todo"?todo:served,BTN=st==="bar"?B_BTN:K_BTN;
  q(".klist").innerHTML=(kFilter[st]==="todo"&&held.length?`<div class="heldbar">⏸ <b>On hold</b>${held.sort((a,b)=>(a.fireAt||a.createdAt)-(b.fireAt||b.createdAt)).map(t=>`<span class="heldt">${t.pat?`${t.dlv?"🛵":"🍕"} #${t.pno}${t.pname?" "+esc(t.pname):""} · <b>${t.dlv?"delivery ":""}for ${esc(t.pat)}</b> · ${t.items.filter(x=>!x.v).reduce((a,x)=>a+x.q,0)} items · comes in at ${timeOf(t.fireAt)}`:`${esc(t.label)} · ${t.items.filter(x=>!x.v).reduce((a,x)=>a+x.q,0)} dishes · ${Math.round((Date.now()-t.createdAt)/60000)}m`}<button data-fire="${t.id}">🔥 ${t.pat?"Start now":"Fire"}</button></span>`).join("")}</div>`:"")+(list.length?list.map(t=>{
    const si=FLOW.indexOf(t.status),mins=Math.round((Date.now()-t.createdAt)/60000);
    const lim=st==="bar"?[5,10]:[15,25];
    const late=t.status==="served"?"":mins>=lim[1]?" late":mins>=lim[0]?" slow":"";
    const nb=BTN[t.status];
    const alg=isAlg(t.note)||t.items.some(x=>!x.v&&isAlg(x.note));
    return `<article class="tk ${t.status}${late}${t.pickup?" pick":""}${alg?" alg":""}" data-id="${t.id}">${alg?`<div class="algb">⚠ ALLERGY — read the notes</div>`:""}
      <div class="th">${t.walk?`<span class="tt" style="color:var(--olive-dk)">🍸 #${t.pno}</span><span class="tag">WALK-UP${t.pname?" · "+esc(t.pname):""}</span>`:t.dlv?`<span class="tt" style="color:#8a3324">🛵 #${t.pno}</span><span class="tag">DELIVERY${t.pname?" · "+esc(t.pname):""}${t.pat?` · <b class="patb">AT DOOR ${esc(t.pat)}</b>`:""}</span>`:t.pickup?`<span class="tt" style="color:#3f5f86">🍕 #${t.pno}</span><span class="tag">TAKEAWAY${t.pname?" · "+esc(t.pname):""}${t.pat?` · <b class="patb">FOR ${esc(t.pat)}</b>`:""}</span>`:`<span class="tt">${esc(t.label)}</span><span class="tag">#${t.no||""}</span>`}
        <span class="tm">${t.status==="served"?"Served "+timeOf(t.updatedAt):`${timeOf(t.createdAt)} · <b>⏱ ${mins<1?"now":mins+" min"}</b>`}</span></div>
      ${ot?"":`<div class="prog">${KSTEPS.map(([k,l],i)=>`<div class="pg${i<=si?" done":""}${i===si?" cur":""}"><i></i><span>${st==="bar"&&k==="preparing"?"Making":l}</span></div>`).join("")}</div>`}
      <ul>${(st==="bar"?t.items:kitItems(t.items)).map(x=>x.v?`<li class="void"><b>${x.q}</b><span><s>${esc(x.n)}</s><i>VOID — don't make</i></span></li>`:`<li><b>${x.q}</b><span>${esc(x.n)}${x.wm?`<em class="wmtag">WITH MAINS</em>`:""}${x.ws?`<em class="wmtag">AS STARTER</em>`:""}${x.g?`<em class="kg">· ${esc(x.g)}</em>`:""}${x.note?`<i${isAlg(x.note)?' class="alg"':""}>${isAlg(x.note)?"⚠ ":""}${esc(x.note)}</i>`:""}</span></li>`).join("")}</ul>
      ${t.note?`<div class="tn${isAlg(t.note)?" alg":""}">⚠ ${esc(t.note)}</div>`:""}
      ${ot?`<div class="ta">${t.status==="served"?`<button class="bk" data-k="back">Undo</button>`:`<button class="go srv ready" data-k="ready">✓ ${st==="bar"?"Drinks ready":"Ready"}</button>`}</div>`
        :`<div class="ta">${si>0?`<button class="bk" data-k="back">Undo</button>`:""}${nb?`<button class="go ${nb[1]}" data-k="next">${nb[0]} →</button>`:""}</div>`}
    </article>`}).join("")
    :`<div class="kempty">${kFilter[st]==="todo"?(st==="bar"?"No drinks waiting.":"All caught up — no orders waiting."):"Nothing served yet today."}</div>`);
  updStationBadges();
}
function renderKitchen(){renderStation("kitchen");renderStation("bar")}
document.querySelectorAll(".station").forEach(root=>{
  const st=root.dataset.st;
  root.querySelector(".kseg").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;kFilter[st]=b.dataset.kf;renderStation(st);root.scrollTop=0});
  root.addEventListener("click",e=>{
    const ldb=e.target.closest("[data-loud]");
    if(ldb){loudOn[st]=!loudOn[st];try{localStorage.setItem("t57-loud-"+st,loudOn[st]?"1":"0")}catch(_){}renderStation(st);toast(loudOn[st]?"📢 Loud: alarm + screen flash for new orders":"🔉 Quiet: soft chime for new orders");if(loudOn[st])newOrderAlert(st);return}
    const otb=e.target.closest("[data-onetap]");
    if(otb){oneTap[st]=!oneTap[st];try{localStorage.setItem("t57-onetap-"+st,oneTap[st]?"1":"0")}catch(_){}renderStation(st);toast(oneTap[st]?"⚡ One tap: just press Ready when an order is done":"☰ 3 steps: Received → Preparing → Served");return}
    const bt=e.target.closest("button[data-k]");if(!bt)return;
    if(readOnly){toast("View only");return}
    const t=tickets.find(x=>x.id===bt.closest(".tk").dataset.id);if(!t)return;
    if(bt.dataset.k==="ready"){const now=Date.now();patchTicket(t,{status:"served",tRec:t.tRec||now,tPrep:t.tPrep||now,tSrv:now});return}
    const i=FLOW.indexOf(t.status),ni=bt.dataset.k==="next"?i+1:i-1;
    if(ni<0||ni>=FLOW.length)return;const tf={received:"tRec",preparing:"tPrep",served:"tSrv"}[FLOW[ni]];const upd={status:FLOW[ni]};if(tf&&bt.dataset.k==="next")upd[tf]=Date.now();patchTicket(t,upd);
  });
});
setInterval(()=>{if(view==="kitchen"||view==="bar")whenFree(renderKitchen);else updStationBadges()},30000);
// ---- swipe an order left or right to clear it off the kitchen/bar screen ----
const kSw={el:null,x:0,y:0,dx:0,on:false,id:0};
let kUndo=null;
function kClear(st,id){kDisLoad();kDis.add(id);kDisSave();renderStation(st);
  const root=$(st),b=root&&root.querySelector(".kundo");if(!b)return;b.dataset.id=id;b.classList.add("show");clearTimeout(kUndo);kUndo=setTimeout(()=>b.classList.remove("show"),8000)}
document.querySelectorAll(".station").forEach(root=>{
  const st=root.dataset.st,list=root.querySelector(".klist");
  list.addEventListener("pointerdown",e=>{const el=e.target.closest(".tk");if(!el||e.target.closest("button")||kFilter[st]!=="todo")return;
    Object.assign(kSw,{el,x:e.clientX,y:e.clientY,dx:0,on:false,id:e.pointerId})});
  list.addEventListener("pointermove",e=>{if(!kSw.el||e.pointerId!==kSw.id)return;const dx=e.clientX-kSw.x,dy=e.clientY-kSw.y;
    if(!kSw.on){if(Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx)){kSw.el=null;return}if(Math.abs(dx)<12)return;kSw.on=true;kSw.el.classList.add("swiping");try{kSw.el.setPointerCapture(e.pointerId)}catch(_){}}
    kSw.dx=dx;kSw.el.style.transform=`translateX(${dx}px)`;kSw.el.style.opacity=String(Math.max(.25,1-Math.abs(dx)/(kSw.el.offsetWidth||300)))});
  const end=e=>{if(!kSw.el||e.pointerId!==kSw.id)return;const el=kSw.el,dx=kSw.dx,was=kSw.on;kSw.el=null;if(!was)return;el.classList.remove("swiping");
    if(Math.abs(dx)>Math.min(140,(el.offsetWidth||300)*.35)&&e.type!=="pointercancel"){el.style.transform=`translateX(${dx>0?"":"-"}120%)`;el.style.opacity="0";const id=el.dataset.id;setTimeout(()=>kClear(st,id),180)}
    else{el.style.transform="";el.style.opacity=""}};
  list.addEventListener("pointerup",end);list.addEventListener("pointercancel",end);
  const head=root.querySelector(".khead");if(head&&!head.querySelector(".kundo")){const b=document.createElement("button");b.className="sndbtn kundo";b.textContent="↩ Bring back";head.appendChild(b);
    b.onclick=()=>{const id=b.dataset.id;if(id){kDis.delete(id);kDisSave()}b.classList.remove("show");clearTimeout(kUndo);renderStation(st)}}
});

