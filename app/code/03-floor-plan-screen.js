// ---------- geometry ----------
function groupsOf(){return unitsOf(state.groups)}
const leadOf=g=>Math.min.apply(null,g);
const farApart=(a,b)=>!!a&&!!b&&tMin(a.time)!=null&&tMin(b.time)!=null&&Math.abs(tMin(a.time)-tMin(b.time))>=turnMins();
// change groups and keep bookings on the right tables. movedSet = tables that left their group.
function commit(newGroups,movedSet,silent){
  const L=layoutFrom(newGroups);if(!L.ok){if(!silent)toast("No room in that row — split another table first");return false}
  const before=unitsOf(state.groups),after=unitsOf(newGroups);
  // 19 Dec 2026: joined tables stay joined until their bill is paid. Splitting 12+13 mid-meal left the party's orders on both
  // tables and a false "unpaid order" guest on 13. Adding more tables to a joined table is still fine; taking any away is not.
  const busy=before.find(g=>g.length>1&&activeFor(g).length&&!g.every(i=>(after.find(x=>x.includes(g[0]))||[]).includes(i)));
  if(busy){if(!silent)toast(`${gname(busy)} has an unpaid bill — take payment before splitting these tables`,5000);return false}
  const lead={};after.forEach(g=>{const l=leadOf(g);g.forEach(i=>lead[i]=l)});
  const nb={},from={},wait={};
  for(const g of before){const l=leadOf(g),b=state.bookings[l];if(!b)continue;
    const stay=g.filter(i=>!movedSet.has(i));const anchor=stay.length?Math.min.apply(null,stay):l;
    const NL=lead[anchor]||lead[l];   // only a spare table left: the booking stays with the table that moved
    if(nb[NL]){   // a sitting apart: the later booking keeps its own table and waits its turn
      const o=nb[NL],og=from[NL],mine=tMin(b.time)>tMin(o.time),x=mine?b:o,w=mine?g:og;
      if(!farApart(o,b)||seatedNow(state,w)){if(!silent)toast("Both tables have bookings close together — to make them one party, open a table and use 🔗 Join → Merge",5000);return false}
      const id=newLaterId();wait[id]=Object.assign({},x,{table:leadOf(w),tb:w.slice(),id});if(mine)continue}
    nb[NL]=b;from[NL]=g;
  }
  Object.assign(state.later=state.later||{},wait);
  state.groups=newGroups;state.tables=L.tables;state.bookings=nb;render();save();return true;
}
// keep as much of each group as still fits; anything that doesn't goes back to its own spot
function fitGroups(groups){
  const out=[];const dropped=[];
  for(const g of groups){let cur=[g[0]];
    for(let k=1;k<g.length;k++){const tryG=[...out,cur.concat(g[k])];if(layoutFrom(tryG).ok)cur.push(g[k]);else dropped.push(g[k])}
    if(cur.length>=2)out.push(cur);}
  return {groups:out,dropped};
}
function groupsWithout(id){return state.groups.map(g=>g.filter(i=>i!==id)).filter(g=>g.length>=2)}
function targetAt(fx,fy,exclude){
  let best=null,bd=1e9;
  for(let o=1;o<=N;o++){if(o===exclude)continue;const t=state.tables[o];
    const dx=Math.max(t.x-fx,0,fx-(t.x+T[o].w)),dy=Math.max(t.y-fy,0,fy-(t.y+T[o].h));const d=Math.hypot(dx,dy);
    if(d<40&&d<bd){bd=d;best=o}}
  return best;
}
function joinPlan(id,target){
  const ng=groupsWithout(id).map(g=>g.slice());
  let tg=ng.find(g=>g.includes(target));if(!tg){tg=[target];ng.push(tg)}
  tg.push(id);return ng;
}

// ---------- camera ----------
function theta(){return view3d?46*Math.PI/180:0}
function kEff(){return kFit*zoom}
const AREAS={all:{x:0,y:0,w:2000,h:1460},bar:{x:140,y:0,w:1850,h:615},din:{x:0,y:585,w:2000,h:875}};
const TRAIN=(()=>{try{return localStorage.getItem("t57-train")==="1"&&!/^#table-/.test(location.hash)}catch(e){return false}})();
const LK=TRAIN?"t57-tr-":"t57-";
// training only: this device can switch printing off (no kitchen/bar tickets, bills, receipts or Alexa while practising)
let TRAIN_PRINT=(()=>{try{return localStorage.getItem("t57-train-noprint")!=="1"}catch(e){return true}})();
const trainNoPrint=()=>TRAIN&&!TRAIN_PRINT;
let area="auto";try{area=localStorage.getItem("t57-area")||"auto";if(area!=="auto"&&!AREAS[area])area="auto"}catch(e){}
// "Auto": show only the restaurant until someone is sat at (or ordering for) a bar table, then show everything
function barBusy(){try{return unitsOf(state.groups).some(g=>T[g[0]].zone==="bar"&&(state.bookings[leadOf(g)]||activeFor(g).length))}catch(e){return false}}
const effArea=()=>area!=="auto"?area:(barBusy()?"all":"din");let lastEa=null;
let autoRot=false;
function fit(){
  const r=stage.getBoundingClientRect();
  const wideShort=false;   // tablets are used upright only
  const sideL=wideShort?((document.querySelector(".stage-snd")||{}).offsetWidth||150)+24:8,sideR=66;   // keep clear of the zoom/3D buttons on the right
  const A=AREAS[lastEa=effArea()],top=(wideShort?44:58)+(document.body.classList.contains("haslayers")?($("dateBanner").classList.contains("show")?96:48):0),bot=wideShort?10:58,availW=Math.max(120,r.width-sideL-sideR),availH=Math.max(120,r.height-top-bot);
  const kOf=ro=>{const dw=ro?A.h:A.w,dh=ro?A.w:A.h;return view3d?Math.min(availW/(dw*1.12),availH/(dh*0.8)):Math.min(availW/dw,availH/dh)};
  // turn the plan sideways only when that makes it clearly bigger (upright tablets / phones)
  autoRot=!wideShort&&kOf(true)>kOf(false)*1.08;
  let rp="auto";try{rp=localStorage.getItem("t57-rot")||"auto"}catch(e){}
  const nr=rp==="1"?true:rp==="0"?false:autoRot;
  if(nr!==rot){rot=nr;floor.classList.toggle("rot",rot);if(typeof render==="function"&&state)try{render()}catch(e){}}
  kFit=kOf(rot);
  zoom=1;panX=FW/2-(A.x+A.w/2);panY=FH/2-(A.y+A.h/2);
  // centre the area in the space left between the top tabs / bottom buttons and the side buttons
  const vs=(top-bot)/2/kFit,hs=(sideL-sideR)/2/kFit;
  if(rot){panX+=vs;panY-=hs}else{panY+=vs;panX+=hs}
}
function applyCam(){
  const k=kEff();
  stage.style.perspective=(view3d?2400*k:100000)+"px";
  floor.classList.toggle("flat",!view3d);
  // small screens (8.7" Tab A11): table numbers and names grow so they stay readable when the whole plan is shown
  const lz=Math.round(Math.max(1,Math.min(1.7,.42/k))*10)/10;if(floor._lz!==lz){floor._lz=lz;floor.style.setProperty("--lz",lz);floor.style.setProperty("--lzn",Math.min(2.2,lz*1.3))}
  floor.style.transform=`rotateX(${theta()*180/Math.PI}deg) scale(${k}) rotateZ(${rot?90:0}deg) translate(${panX}px,${panY}px)`;
}
function unproject(cx,cy){
  const r=stage.getBoundingClientRect(),k=kEff(),th=theta(),s=Math.sin(th),c=Math.cos(th);
  const p=view3d?2400*k:100000;
  const sx=cx-(r.left+r.width/2),sy=cy-(r.top+r.height/2);
  const y=sy*p/(c*p+sy*s),x=sx*(p-y*s)/p;
  let vx=x/k,vy=y/k;if(rot){const t=vx;vx=vy;vy=-t}
  return {x:vx+FW/2-panX,y:vy+FH/2-panY};
}
// smooth camera: redraw at most once per screen frame, and mark the floor as moving while a gesture runs
let camRaf=0;function camSoon(){if(!camRaf)camRaf=requestAnimationFrame(()=>{camRaf=0;applyCam()})}
function gestureOn(){floor.classList.remove("anim");floor.classList.add("moving")}
function gestureOff(){clearTimeout(gestureOff.t);gestureOff.t=setTimeout(()=>floor.classList.remove("moving"),120)}
function animCam(){floor.classList.add("anim");applyCam();clearTimeout(animCam.t);animCam.t=setTimeout(()=>floor.classList.remove("anim"),600)}
function clampPan(){panX=Math.max(-FW/2,Math.min(FW/2,panX));panY=Math.max(-FH/2,Math.min(FH/2,panY))}

// ---------- render ----------
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function partyOf(b){return b?Math.max(b.size||0,b.guests.filter(g=>g.name.trim()).length):0}
function chairSpots(t,n,away){
  const out=[],off=20;n=n==null?t.seats:n;
  // a round table pushed against another: chairs go round the far side only (away = direction of the other table, degrees)
  if(t.ch==="round"&&away!=null){const rx=t.w/2+off,ry=t.h/2+off,gap=55;
    for(let i=0;i<n;i++){const d=away+gap+(360-2*gap)*(n>1?i/(n-1):.5),a=d*Math.PI/180;out.push([t.w/2+rx*Math.sin(a),t.h/2-ry*Math.cos(a),d%360])}
    return out}
  if(t.ch==="tb"){const top=Math.ceil(n/2),bot=n-top;
    for(let i=0;i<top;i++)out.push([t.w*(i+.5)/top,-off,0]);for(let i=0;i<bot;i++)out.push([t.w*(i+.5)/bot,t.h+off,180]);}
  else if(t.ch==="lr"){const l=Math.ceil(n/2),rr=n-l;
    for(let i=0;i<l;i++)out.push([-off,t.h*(i+.5)/l,-90]);for(let i=0;i<rr;i++)out.push([t.w+off,t.h*(i+.5)/rr,90]);}
  else if(t.ch==="round"){const rx=t.w/2+off,ry=t.h/2+off;
    for(let i=0;i<n;i++){const a=(360*i/n)*Math.PI/180;out.push([t.w/2+rx*Math.sin(a),t.h/2-ry*Math.cos(a),360*i/n])}}
  return out;
}
function tableHtml(id,p,cls,party,seatStart,g,nch){
  const t=T[id];let ch="";
  const cb=g&&comboIn(g),mate=cb&&cb.ids.includes(id)&&cb.ids.find(i=>i!==id),
    away=mate&&state.tables[mate]?(()=>{const q=state.tables[mate];return Math.atan2((q.x+T[mate].w/2)-(p.x+t.w/2),-((q.y+T[mate].h/2)-(p.y+t.h/2)))*180/Math.PI})():null;
  chairSpots(t,nch!=null?nch:seatsAt(id,g),away).forEach(([cx,cy,a],i)=>{const on=party>seatStart+i?" on":"";
    ch+=`<div class="chair${on}" style="left:${cx-17}px;top:${cy-13}px;transform:rotateZ(${a}deg)"><div class="seat"></div><div class="back"></div></div>`});
  let sofa="";
  if(t.ch==="sofa")sofa=`<div class="sofa" style="left:-82px;top:-38px;width:44px;height:${t.h+110}px"></div><div class="sofa" style="left:-82px;top:${t.h+28}px;width:${t.w+160}px;height:44px"></div>`;
  const round=t.ch==="round";
  return `<div class="${cls}${round?" round":""}" data-id="${id}" style="left:${p.x}px;top:${p.y}px;width:${t.w}px;height:${t.h}px"><div class="lifter">
    <div class="shadow"></div>${sofa}${ch}${round?`<div class="tfoot"></div><div class="tpost nr" style="left:${t.w/2-7}px;top:${t.h/2}px"></div><div class="tpost ro" style="left:${t.w/2}px;top:${t.h/2-7}px"></div>`:
      `<i class="tleg nr" style="left:6px;top:${t.h-8}px"></i><i class="tleg nr" style="left:${t.w-12}px;top:${t.h-8}px"></i>`+
      `<i class="tleg ro" style="left:${t.w-8}px;top:6px"></i><i class="tleg ro" style="left:${t.w-8}px;top:${t.h-12}px"></i>`+
      `<div class="tside ro" style="left:${t.w}px;height:${t.h}px"></div>`+
      `<div class="tfront nr" style="top:${t.h}px;width:${t.w}px"></div>`}<div class="tedge"></div><div class="ttop"></div></div></div>`;
}
let swallowUntil=0;function swallowClicks(ms){swallowUntil=Date.now()+ms}
document.addEventListener("click",e=>{if(Date.now()<swallowUntil){e.stopPropagation();e.preventDefault();swallowUntil=0}},true);
function tableTap(id){
  if(layerT){layerTap(id);return}
  const g=groupFor(id);const fk=flashFor(g);
  if(fk==="qr"){openOrder(id,"sent");return}
  if(fk){const lab=gname(g);ackGroup(g);render();toast(lab+" — seen ✓");return}
  if(state.bookings[leadOf(g)]||activeFor(g).length)openOrder(id);else openSheet(id);
}
let mode="map";try{mode=localStorage.getItem("t57-mode")==="tiles"?"tiles":"map"}catch(e){}
function renderTiles(){
  const el=$("tilesView");if(!el||mode!=="tiles")return;
  const sec={bar:[],din:[]};
  for(const g of groupsOf()){
    const z=T[g[0]].zone,ea=effArea();if(ea!=="all"&&ea!==z)continue;
    const L=leadOf(g),b=state.bookings[L],act=activeFor(g),os=orderStatus(g),fk=flashFor(g),cap=capOf(g);
    const lead=b&&b.guests[0]&&b.guests[0].name;
    let cls="free",tag="",who="Free",meta="Tap to book";
    if(b){cls=act.length?"seated":"booked";who=lead||"Booked";meta=`${b.time||""} · ${partyOf(b)}/${cap} guests`;tag=act.length?(os?ST_LABEL[os.st]:"Ordering"):(b.status==="confirmed"?"Booked ✓":"Booked")}
    else if(act.length){cls="seated";who="Seated";tag=os?ST_LABEL[os.st]:"Ordering"}
    if(fk==="srv"){cls="ready";tag="🔔 Ready"}
    if(fk==="qr"){cls="qr";tag="📱 QR order"}
    if(fk==="call"){cls="call";const f=Object.values(flashes).find(x=>x.kind==="call"&&x.tables.some(i=>g.includes(i)));tag=f&&f.what==="bill"?"💷 Bill":f&&f.what==="ready"?"🔔 Food ready":"🙋 Waiter"}
    const bill=act.length?money(billOf(act).total):"";
    const pre=b&&b.pre&&!b.pre.sent?`<div class="nxt pre">📋 Pre-order · ${preCount(b.pre)} dishes</div>`:"";
    const nq=laterFor(state,g),nxl=pre+(nq.length?`<div class="nxt">⏭${nq.some(x=>x.pre&&!x.pre.sent)?"📋":""} Next ${esc(nq[0].time||"later")} · ${esc((nq[0].guests[0]&&nq[0].guests[0].name)||"Guest")}${nq.length>1?" +"+(nq.length-1):""}</div>`:"");
    sec[z].push({id:g[0],min:Math.min(...g),html:`<button class="tile ${cls}${webBk(b)?" webta":""}" data-t="${g[0]}"><div class="tn${groupNames(g).join("+").length>5?" long":""}"><b>${esc(groupNames(g).join("+"))}</b>${webBkBadge(b," in")||`<span>${cap} seats</span>`}</div>
      <div class="who">${esc(who)}</div><div class="meta">${esc(meta)}</div>${nxl}${(()=>{const tm=tableTimer(act);return tm?`<div class="tmr${tm.late?" late":""}">${tm.txt}</div>`:""})()}${tag||bill?`<div class="tt2">${tag?`<i>${esc(tag)}</i>`:"<span></span>"}<em>${bill}</em></div>`:""}</button>`});
  }
  const picks=typeof pickupRows==="function"?pickupRows():[];
  const part=(title,list)=>list.length?`<div class="tsec"><h4>${title}</h4><div class="tgrid">${list.sort((a,c)=>a.min-c.min).map(x=>x.html).join("")}</div></div>`:"";
  el.innerHTML=(picks.length?`<div class="tsec"><h4>🍕 TAKEAWAYS</h4><div class="tgrid">${picks.map(p=>`<button class="tile pick${p.web?" webta":p.paid?" paidta":p.st==="served"?" ready":""}" data-p="${p.pno}"${p.paid?' data-paid="1"':""}${p.web?' data-web="1"':""}>${p.web?"":p.paid?`<span class="tpaid">PAID</span>`:""}<div class="tn"><b>#${p.pno}</b>${webBadge(p," in")||"<span>takeaway</span>"}</div><div class="who">${esc(p.name||"Takeaway")}</div><div class="meta">${p.pat?`⏰ <b>for ${esc(p.pat)}</b> · `:""}${p.items} items · ${ago(p.first)}</div><div class="tt2"><i>${p.paid?"Waiting for pickup":p.st==="served"?"🔔 Ready":p.sched?"⏰ Scheduled":p.st==="preparing"?"Cooking":"Sent"}</i><em>${money(p.total)}</em></div></button>`).join("")}</div></div>`:"")+
    (effArea()!=="din"?part("BAR",sec.bar):area==="auto"?`<button class="barfold" data-area="all">🍸 Bar tables — nobody there yet · tap to show</button>`:"")+(effArea()!=="bar"?part("RESTAURANT",sec.din):"");
}
function applyArea(){
  document.querySelectorAll("#areaBar [data-area]").forEach(b=>b.classList.toggle("on",b.dataset.area===area));
  $("modeBtn").textContent=mode==="tiles"?"🗺 Map":"▦ Tiles";$("modeBtn").classList.toggle("on",mode==="tiles");
  document.body.classList.toggle("tiles",mode==="tiles");
  fit();animCam();render();
}
function render(){
  try{renderLayers()}catch(e){}
  if(!layerT){renderFloor();if(typeof renderList==="function")try{renderList()}catch(e){}return}
  const st=state,tk=tickets;state=layerState(st,layerT);tickets=[];try{renderFloor()}finally{state=st;tickets=tk}
  if(typeof renderList==="function")try{renderList()}catch(e){}
}
function renderFloor(){
  if(lastEa!==null&&effArea()!==lastEa&&typeof dragging!=="undefined"&&!dragging&&!sheetGroup){lastEa=effArea();try{fit();applyCam()}catch(_){}}
  const groups=groupsOf();
  let tHtml="",lHtml="",nb=0,guests=0,usedSeats=0,freeTables=0,pend=0;
  for(const g of groups){
    const L=leadOf(g),b=state.bookings[L],cap=capOf(g),party=partyOf(b),xc=xcOf(g);
    const xs=g.slice().sort((a,c)=>a-c),xShare=id=>{const k=xs.indexOf(id),n=xs.length;return Math.floor(xc/n)+(k<xc%n?1:0)};
    const nxt=laterFor(state,g);const nx=nxt[0];
    if(b){nb++;guests+=party;usedSeats+=cap;if(b.status!=="confirmed")pend++}else freeTables+=g.length;
    let seat=0;const fl=flashFor(g),os=orderStatus(g);
    const ord=g.slice().sort((a,c)=>state.tables[a].x-state.tables[c].x);
    ord.forEach((id,ix)=>{
      const p=state.tables[id];
      // squared-off sides only where a joined table really touches it in the same row (a party can spread over rows)
      const sameRow=o=>Math.min(p.y+T[id].h,state.tables[o].y+T[o].h)-Math.max(p.y,state.tables[o].y)>T[id].h/3;
      const flushL=g.some(o=>o!==id&&sameRow(o)&&Math.abs(state.tables[o].x+T[o].w-p.x)<1);
      const flushR=g.some(o=>o!==id&&sameRow(o)&&Math.abs(p.x+T[id].w-state.tables[o].x)<1);
      const cls=["tbl",effArea()!=="all"&&T[id].zone!==effArea()?"dim":"",isBar(id)?"bart":"",fl?"fl-"+fl:"",b?"booked":"",!b&&os?"seated":"",b&&b.status!=="confirmed"?"pending":"",flushL?"jl":"",flushR?"jr":"",sheetGroup&&sheetGroup.includes(id)?"sel":""].join(" ");
      const nch=seatsAt(id,g)+xShare(id);tHtml+=tableHtml(id,p,cls,b?party:0,seat,g,nch);seat+=nch;
    });
    const x0=Math.min(...g.map(id=>state.tables[id].x)),x1=Math.max(...g.map(id=>state.tables[id].x+T[id].w));
    const a=T[g[0]],p0=state.tables[g[0]];
    const lead=b&&b.guests[0]&&b.guests[0].name.trim();
    const short=groupNames(g).join("+");
    const main=b?(lead||"Booked"):(os?"Seated":short);
    const sub=os&&!b?`£${os.total.toFixed(2)}`:b?`${esc(b.time||"—")} · <span class="${party>cap?"warn":""}">${party}/${cap}</span>${b.pre&&!b.pre.sent?" · 📋":""}`:cap+" seats";
    const top=b||os?short:"";
    let bw=x1-x0,bh=a.h,lx=x0,ly=p0.y;
    if(comboIn(g)&&g.length===2){ly=Math.min(...g.map(id=>state.tables[id].y));bh=Math.max(...g.map(id=>state.tables[id].y+T[id].h))-ly}   // 6+7 stand one above the other
    else if(g.length>2){   // a party over two rows (the L round the corner): the label sits on the row with most of its tables
      const cyOf=id=>state.tables[id].y+T[id].h/2,rows=[];
      g.forEach(id=>{const r=rows.find(r=>Math.abs(r.cy-cyOf(id))<40);if(r)r.ids.push(id);else rows.push({cy:cyOf(id),ids:[id]})});
      if(rows.length>1){const r=rows.sort((p,q)=>q.ids.length-p.ids.length)[0].ids;
        lx=Math.min(...r.map(id=>state.tables[id].x));bw=Math.max(...r.map(id=>state.tables[id].x+T[id].w))-lx;
        ly=Math.min(...r.map(id=>state.tables[id].y));bh=Math.max(...r.map(id=>state.tables[id].y+T[id].h))-ly}}
    if(rot){const cx=lx+bw/2,cy=ly+bh/2;lx=cx-bh/2;ly=cy-bw/2;[bw,bh]=[bh,bw]}   // turned plan: same centre, label turned
    lHtml+=`<div class="glabel${b?" booked":""}${!b&&os?" seated":""}${rot?" rot":""}${effArea()!=="all"&&a.zone!==effArea()?" dim":""}" data-g="${g.join(",")}" style="left:${lx}px;top:${ly}px;width:${bw}px;height:${bh}px">
      ${top?`<div class="n">${esc(top)}</div>`:""}<div class="m${b||os?"":" big"}">${esc(main)}</div>${sub?`<div class="s">${sub}</div>`:""}${nx?`<div class="nx">Next ${esc(nx.time||"later")}${nxt.length>1?" +"+(nxt.length-1):""}</div>`:""}${(()=>{const tm=os&&tableTimer(activeFor(g));return tm?`<div class="tmr${tm.late?" late":""}">${tm.txt}</div>`:""})()}${os?`<div class="ord ${os.st}${fl?" flash":""}">${fl==="srv"?"🔔 Ready":fl==="qr"?"📱 QR order":fl==="call"?"🙋 Waiter":ST_LABEL[os.st]}</div>`:b?`${webBk(b)?`<div class="wbk">ONLINE BOOKING</div>`:""}<div class="st${b.status==="confirmed"?" c":""}">${b.status==="confirmed"?"✓ Confirmed":"Pending"}</div>`:""}</div>`;
  }
  if(tablesEl._h!==tHtml){tablesEl.innerHTML=tHtml;tablesEl._h=tHtml}if(labelsEl._h!==lHtml){labelsEl.innerHTML=lHtml;labelsEl._h=lHtml}
  nb+=Object.keys(state.later||{}).length;$("sPending").textContent=pend;$("sBooked").textContent=nb;$("sGuests").textContent=guests;
  $("sFree").textContent=floorSeats(state.groups)-usedSeats;$("sTables").textContent=freeTables;
  if(mode==="tiles")try{renderTiles()}catch(e){}
}

// ---------- static decor ----------
(function(){
  // a solid block: one shaded face per edge (standing up from the floor) + the top face
  const mix=(c,f)=>"rgb("+c.map(v=>Math.round(Math.min(255,v*f))).join(",")+")";
  const prism=(pts,H,base,clip)=>{let h="";
    for(let i=0;i<pts.length;i++){const [x1,y1]=pts[i],[x2,y2]=pts[(i+1)%pts.length],dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy);if(len<1)continue;
      const a=Math.atan2(dy,dx),f=.70+.30*Math.abs(Math.cos(a));
      h+=`<i class="f" style="left:${x1}px;top:${y1}px;width:${(len+.6).toFixed(1)}px;height:${H}px;transform:rotateZ(${(a*180/Math.PI).toFixed(2)}deg) translateZ(${H}px) rotateX(-90deg);background:linear-gradient(180deg,${mix(base,f*1.08)},${mix(base,f*.78)})"></i>`}
    return h+`<i class="top" style="${clip?"clip-path:"+clip+";":""}transform:translateZ(${H}px)"></i>`};
  const pp=(poly,w,h)=>poly.replace(/polygon\(|\)/g,"").split(",").map(q=>{const [a,b]=q.trim().split(/\s+/);return [parseFloat(a)/(a.includes("%")?100:1)*(a.includes("%")?w:1),parseFloat(b)/(b.includes("%")?100:1)*(b.includes("%")?h:1)]});
  $("walls").innerHTML=WALLS.map(([x,y,w,h])=>`<div class="wl" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px">${prism([[0,0],[w,0],[w,h],[0,h]],48,[236,220,186])}</div>`).join("");
  const cnt=(id,poly)=>{const el=$(id),w=parseFloat(el.style.width),h=parseFloat(el.style.height);el.innerHTML=prism(pp(poly,w,h),48,[104,62,34],poly)};
  cnt("counter","polygon(0 0,13% 0,13% 40%,46% 76%,100% 80%,100% 100%,40% 97%,0 50%)");
  cnt("bar2","polygon(0 0,22% 0,22% 72%,100% 72%,100% 100%,0 100%)");
  cnt("till","polygon(0 0,16% 0,16% 70%,100% 70%,100% 100%,0 100%)");
})();

// ---------- interaction ----------
const pointers=new Map();let pan=null,pinch=null;
stage.addEventListener("pointerdown",e=>{
  if(e.target.closest(".ctrls,.hint,.stage-snd,.alertbar,.datebanner"))return;
  if(e.target.closest(".areabar,#tilesView"))return;
  const tEl=e.target.closest(".tbl");
  // a second finger while a table is only being touched (not yet dragged) = pinch-zoom, not a drag
  if(dragging&&!dragging.moved){const d=dragging;try{d.el.releasePointerCapture(d.pid)}catch(_){}pointers.set(d.pid,{x:d.sx,y:d.sy});dragging=null}
  else if(tEl&&!pinch&&pointers.size===0){startDrag(e,+tEl.dataset.id,tEl);return}
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  try{stage.setPointerCapture(e.pointerId)}catch(_){}
  gestureOn();
  if(pointers.size===1){const f=unproject(e.clientX,e.clientY);pan={fx:f.x,fy:f.y}}
  else if(pointers.size===2){const [a,b]=[...pointers.values()],mx=(a.x+b.x)/2,my=(a.y+b.y)/2;pinch={d:Math.hypot(a.x-b.x,a.y-b.y)||1,z:zoom,f:unproject(mx,my)};pan=null}
});
stage.addEventListener("pointermove",e=>{
  if(dragging&&e.pointerId===dragging.pid){moveDrag(e);return}
  if(!pointers.has(e.pointerId))return;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pinch&&pointers.size===2){const [a,b]=[...pointers.values()];
    // zoom around the point between the fingers, and let two fingers pan at the same time
    zoom=Math.max(.6,Math.min(3.2,pinch.z*Math.hypot(a.x-b.x,a.y-b.y)/pinch.d));
    const cur=unproject((a.x+b.x)/2,(a.y+b.y)/2);panX+=cur.x-pinch.f.x;panY+=cur.y-pinch.f.y;clampPan();camSoon()}
  else if(pan){
    // keep the grabbed floor point under the finger
    const cur=unproject(e.clientX,e.clientY);panX+=cur.x-pan.fx;panY+=cur.y-pan.fy;clampPan();camSoon()}
});
function endPointer(e){
  if(dragging&&e.pointerId===dragging.pid){endDrag(e);return}
  pointers.delete(e.pointerId);
  if(pointers.size<2)pinch=null;
  if(pointers.size===1){const [p]=[...pointers.values()];const f=unproject(p.x,p.y);pan={fx:f.x,fy:f.y}}
  if(pointers.size===0){pan=null;gestureOff()}
}
stage.addEventListener("pointerup",endPointer);
stage.addEventListener("pointercancel",endPointer);
stage.addEventListener("wheel",e=>{if(e.target.closest("#tilesView"))return;e.preventDefault();gestureOn();
  const f=unproject(e.clientX,e.clientY);zoom=Math.max(.6,Math.min(3.2,zoom*Math.exp(-e.deltaY*0.0015)));
  const cur=unproject(e.clientX,e.clientY);panX+=cur.x-f.x;panY+=cur.y-f.y;clampPan();camSoon();gestureOff()},{passive:false});

function startDrag(e,id,el){
  e.preventDefault();
  el.setPointerCapture(e.pointerId);
  const f=unproject(e.clientX,e.clientY),t=state.tables[id];
  dragging={pid:e.pointerId,id,el,ox:f.x-t.x,oy:f.y-t.y,sx:e.clientX,sy:e.clientY,moved:false,x:t.x,y:t.y,bx:t.x,by:t.y,target:null,label:null,tgtAt:0};
}
// dragging: the finger can fire several moves per screen frame — only do the work once per frame
let dragEv=null,dragRaf=0;
function moveDrag(e){
  const d=dragging;if(layerT)return;   // another time of day: tables are joined on the booking, not by dragging
  if(!d.moved&&Math.hypot(e.clientX-d.sx,e.clientY-d.sy)<7)return;
  dragEv={clientX:e.clientX,clientY:e.clientY};if(!dragRaf)dragRaf=requestAnimationFrame(()=>{dragRaf=0;if(dragging&&dragEv)dragFrame(dragEv)})}
function dragFrame(e){
  const d=dragging;
  if(!d.moved){d.moved=true;d.el.classList.add("lift");d.el.style.pointerEvents="none";
    labelsEl.querySelectorAll(".glabel").forEach(l=>{if(l.dataset.g.split(",").includes(String(d.id)))l.style.display="none"});
    groupFor(d.id).forEach(i=>{const el=tablesEl.querySelector(`.tbl[data-id="${i}"]`);el&&el.classList.remove("jl","jr")});
    const lab=document.createElement("div");lab.className="glabel lift"+(d.el.classList.contains("booked")?" booked":"")+(d.el.classList.contains("seated")?" seated":"");
    const tt=T[d.id];lab.style.width=(rot?tt.h:tt.w)+"px";lab.style.height=(rot?tt.w:tt.h)+"px";if(rot)lab.classList.add("rot");d.lw=tt.w;d.lh=tt.h;
    lab.innerHTML=`<div class="m big">${esc(tname(d.id))}</div><div class="s">${tt.seats} seats</div>`;
    d.lbx=rot?d.bx+d.lw/2-d.lh/2:d.bx;d.lby=rot?d.by+d.lh/2-d.lw/2:d.by;lab.style.left=d.lbx+"px";lab.style.top=d.lby+"px";
    labelsEl.appendChild(lab);d.label=lab;
  }
  const f=unproject(e.clientX,e.clientY);
  d.x=Math.max(0,Math.min(FW-T[d.id].w,f.x-d.ox));d.y=Math.max(0,Math.min(FH-T[d.id].h,f.y-d.oy));
  // glide on its own layer (no re-layout of the floor): move by translate, not left/top
  const tr=`${d.x-d.bx}px ${d.y-d.by}px`;d.el.style.translate=tr;d.label.style.translate=tr;
  // which table is under the finger + the joined layout: ~12× a second is plenty
  const now=performance.now();if(now-d.tgtAt<80&&!e.final)return;d.tgtAt=now;
  // pick the table the finger is visibly over (raised tops sit above their floor spot in 3D)
  let tgt=null;const under=document.elementFromPoint(e.clientX,e.clientY),te0=under&&under.closest(".tbl");
  if(te0&&+te0.dataset.id!==d.id)tgt=+te0.dataset.id;else tgt=targetAt(f.x,f.y,d.id);
  if(tgt!==d.lastTgt){tablesEl.querySelectorAll(".target").forEach(x=>x.classList.remove("target"));d.lastTgt=tgt}
  let dest;
  const jok=tgt&&canJoin(groupFor(tgt).filter(i=>i!==d.id),[d.id]);
  if(tgt&&!jok){d.target=null;d.nojoin=tgt}else d.nojoin=null;
  if(jok){d.target=tgt;groupFor(tgt).forEach(i=>{const te=tablesEl.querySelector(`.tbl[data-id="${i}"]`);te&&te.classList.add("target")});
    const L=layoutFrom(joinPlan(d.id,tgt));dest=L.ok?L.tables[d.id]:null}
  else{d.target=null;dest=layoutFrom(groupsWithout(d.id)).tables[d.id]}
  if(dest){ghost.style.display="block";ghost.style.left=dest.x+"px";ghost.style.top=dest.y+"px";ghost.style.width=T[d.id].w+"px";ghost.style.height=T[d.id].h+"px";ghost.style.borderRadius=T[d.id].ch==="round"?"50%":"10px"}else ghost.style.display="none";
}
function endDrag(e){
  if(dragRaf){cancelAnimationFrame(dragRaf);dragRaf=0}
  if(dragging&&dragging.moved&&dragEv){dragFrame(Object.assign({},dragEv,{clientX:e.clientX,clientY:e.clientY,final:true}))}dragEv=null;
  const d=dragging;dragging=null;ghost.style.display="none";tablesEl._h=labelsEl._h=null;   // a drag moves elements directly — always redraw after
  if(!d.moved){swallowClicks(450);tableTap(d.id);return}
  if(readOnly){render();toast("View only — you can't move tables");return}
  const wasGrouped=groupFor(d.id).length>1;
  if(d.nojoin&&!d.target)toast(T[d.id].join&&T[d.nojoin].join?"Round and square tables can't be joined":"That table can't be joined");
  if(d.target){
    if(groupFor(d.target).includes(d.id)){render();applySnapshotLater();return}
    if(commit(joinPlan(d.id,d.target),new Set([d.id]))){const g=groupFor(d.id);toast(`Joined · ${seatsOf(g)} seats`)}else render();
  }else if(wasGrouped){
    const F=fitGroups(groupsWithout(d.id));
    const away=i=>isSpare(i)?`${tlabel(i)} put away`:`${tname(i)} back in its place`;
    if(commit(F.groups,new Set([d.id,...F.dropped])))toast(F.dropped.length?[d.id,...F.dropped].map(away).join(" · "):isSpare(d.id)?`${tlabel(d.id)} put away`:`${tlabel(d.id)} back in its place`);else render();
  }else render();
  applySnapshotLater();
}

