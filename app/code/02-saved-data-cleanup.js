// ---------- state ----------
let dateKey=todayKey();
let state=defaultState();
let view3d=true, zoom=1, panX=0, panY=0, kFit=1, rot=false;
let db=null, unsub=null, loadTimer=null, readOnly=false;
let dragging=null, sheetGroup=null;

// the restaurant's "day" runs until 5am, so a late night stays on that night's floor, bills and kitchen tickets
function todayKey(){const d=new Date(Date.now()-5*3600e3);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
function homePos(id){return {x:T[id].x,y:T[id].y}}
function defaultState(){const g=DEFAULT_GROUPS();return {groups:g,tables:layoutFrom(g).tables,bookings:{},later:{},done:[]}}
function clone(o){return JSON.parse(JSON.stringify(o))}
function str(v,max){return typeof v==="string"?v.slice(0,max):""}
function cleanGroups(gs){
  const seen=new Set(),out=[];
  (Array.isArray(gs)?gs:[]).forEach(g=>{if(!Array.isArray(g))return;
    const m=g.map(Number).filter(i=>i>=1&&i<=N&&!seen.has(i)&&T[i].join);m.forEach(i=>seen.add(i));if(m.length>=2)out.push(m)});
  return out;
}
// old saves stored free x/y positions: turn touching tables into groups
function groupsFromOldTables(t){
  const par={};for(let i=1;i<=N;i++)par[i]=i;const f=a=>par[a]===a?a:(par[a]=f(par[a]));
  for(let a=1;a<=N;a++)for(let b=a+1;b<=N;b++){const A=t[a],B=t[b];if(A&&B&&Math.abs(A.y-B.y)<1.5&&Math.abs(Math.abs(A.x-B.x)-W)<1.5)par[f(a)]=f(b)}
  const m={};for(let i=1;i<=N;i++){const r=f(i);(m[r]=m[r]||[]).push(i)}
  return Object.values(m).filter(g=>g.length>1).map(g=>g.sort((a,b)=>(t[a].x-t[b].x)));
}
function cleanBooking(b){
  const guests=Array.isArray(b.guests)?b.guests.slice(0,60).map(g=>({name:str(g&&g.name,60),phone:str(g&&g.phone,30)})):[];
  return {time:str(b.time,5),notes:str(b.notes,200),guests,email:str(b.email,80),size:Math.max(0,Math.min(60,Math.floor(+b.size)||0)),walkin:!!b.walkin,
    status:["confirmed","noshow","cancelled","walkout"].includes(b.status)?b.status:"pending",sentOwner:+b.sentOwner||0,sentCustomer:+b.sentCustomer||0,reminded:+b.reminded||0,...(()=>{const p=cleanPre(b.pre);return p?{pre:p}:{}})()};
}
// ---- party pre-orders (Dec 2026): food ordered days ahead and saved on the booking. A big PRE-ORDER ticket prints in the
// kitchen at the set time (Settings, 15:00 unless changed) on the day, or the day before; when the party arrives the waiter sends it as a normal order.
function cleanPre(p){if(!p||typeof p!=="object"||!Array.isArray(p.items))return null;
  const items=p.items.filter(x=>x&&typeof x==="object"&&typeof x.n==="string"&&x.n).slice(0,MAXLINES).map(x=>{const y={};
    for(const k in x){const v=x[k];if(typeof v==="string")y[k]=v.slice(0,200);else if(typeof v==="number"&&isFinite(v))y[k]=v;else if(typeof v==="boolean")y[k]=v;
      else if(Array.isArray(v)&&JSON.stringify(v).length<2000)y[k]=JSON.parse(JSON.stringify(v))}
    y.q=Math.max(1,Math.min(99,Math.floor(+y.q)||1));return y});
  if(!items.length)return null;
  return {items,note:str(p.note,200),when:p.when==="before"?"before":"day",ver:+p.ver||0,pv:+p.pv||0,printedAt:+p.printedAt||0,sent:+p.sent||0,by:str(p.by,40)}}
// later bookings on a table that already has one today (e.g. 17:00 seated, 19:00 next): kept under "q:<id>", each knows its table
function cleanLater(b,id){const t=Math.floor(+b.table);if(!(t>=1&&t<=N))return null;return Object.assign(cleanBooking(b),{table:t,id:str(id,24)})}
function sanitize(d){
  const s=defaultState();
  if(d&&typeof d==="object"){
    let gs=Array.isArray(d.groups)?cleanGroups(d.groups):null;
    if(!gs&&d.tables&&typeof d.tables==="object"){const ok=[...Array(N)].every((_,k)=>d.tables[k+1]&&isFinite(d.tables[k+1].x)&&isFinite(d.tables[k+1].y));gs=ok?groupsFromOldTables(d.tables):[]}
    gs=gs||DEFAULT_GROUPS();const L=layoutFrom(gs);if(!L.ok)gs=[];
    s.groups=gs;s.tables=layoutFrom(gs).tables;
    if(d.bookings&&typeof d.bookings==="object")for(const k in d.bookings){
      const id=+k;if(!(id>=1&&id<=N))continue;const b=d.bookings[k];if(!b||typeof b!=="object")continue;
      s.bookings[id]=cleanBooking(b);
    }
    for(const k in d)if(k.startsWith("b:")){const id=+k.slice(2);if(!(id>=1&&id<=N))continue;const b=d[k];
      if(b&&typeof b==="object")s.bookings[id]=cleanBooking(b);else delete s.bookings[id]}
    for(const k in d)if(k.startsWith("q:")){const id=k.slice(2),b=d[k];const c=b&&typeof b==="object"?cleanLater(b,id):null;if(c)s.later[id]=c;else delete s.later[id]}
    const dn=(Array.isArray(d.done)?d.done:[]).concat(Object.keys(d).filter(k=>k.startsWith("d:")).map(k=>d[k]));
    s.done=dn.filter(b=>b&&typeof b==="object").map(b=>Object.assign(cleanBooking(b),{label:str(b.label,40),paidAt:+b.paidAt||0}))
      .sort((a,b)=>a.paidAt-b.paidAt).filter((b,i,a)=>i===0||doneKey(b)!==doneKey(a[i-1])).slice(-300);
  }
  return s;
}
// ---- floor plan saves send only what changed and merge it into the cloud copy, so two tablets can't wipe each other's tables ----
function doneKey(d){return String(d.paidAt||0)+"_"+String(d.label||"").replace(/[^A-Za-z0-9+]/g,"")+"_"+String((d.guests&&d.guests[0]&&d.guests[0].name)||"").replace(/[^A-Za-z0-9]/g,"").slice(0,12)}
function planPatch(from,to){const p={},A=from.bookings||{},B=to.bookings||{};
  const norm=b=>b&&typeof b==="object"?JSON.stringify(cleanBooking(b)):"null";   // compare tidied copies, or a tablet re-saves forever
  new Set([...Object.keys(A),...Object.keys(B)]).forEach(id=>{if(norm(A[id])!==norm(B[id]))p["b:"+id]=B[id]?cleanBooking(B[id]):null});
  {const QA=from.later||{},QB=to.later||{},nq=(b,id)=>b&&typeof b==="object"?JSON.stringify(cleanLater(b,id)):"null";
   new Set([...Object.keys(QA),...Object.keys(QB)]).forEach(id=>{if(nq(QA[id],id)!==nq(QB[id],id))p["q:"+id]=QB[id]?cleanLater(QB[id],id):null})}
  if(JSON.stringify(cleanGroups(from.groups||[]))!==JSON.stringify(cleanGroups(to.groups||[])))p.groups=clone(to.groups);
  const seen=new Set((from.done||[]).map(doneKey));(to.done||[]).forEach(d=>{const k=doneKey(d);if(!seen.has(k))p["d:"+k]=clone(d)});
  return p}
function applyPlanPatch(st,p){const s=clone(st);
  s.later=s.later||{};
  for(const k in p){if(k.startsWith("b:")){const id=k.slice(2);if(p[k])s.bookings[id]=cleanBooking(p[k]);else delete s.bookings[id]}
    else if(k.startsWith("q:")){const id=k.slice(2);const c=p[k]?cleanLater(p[k],id):null;if(c)s.later[id]=c;else delete s.later[id]}
    else if(k==="groups"){const L=layoutFrom(p.groups);if(L.ok){s.groups=clone(p.groups);s.tables=L.tables}}
    else if(k.startsWith("d:"))s.done=(s.done||[]).concat([clone(p[k])]).slice(-300)}
  return s}
// Every table has a fixed home spot. A group sits at its first table's spot and grows to the right;
// the rest of that row slides along to make room, then everything clicks back when it splits.
function unitsOf(groups){
  const inG=new Set();groups.forEach(g=>g.forEach(i=>inG.add(i)));
  const units=groups.map(g=>g.slice());for(let i=1;i<=N;i++)if(!inG.has(i))units.push([i]);
  return units;
}
function layoutFrom(groups){
  const pos={};for(let id=1;id<=N;id++)pos[id]=homePos(id);
  let ok=true;
  for(const g of groups){
    const a=g[0],placed=[a];
    for(let k=1;k<g.length;k++){
      const m=g[k],t=T[m],at=T[a];
      const xs=placed.map(id=>pos[id].x),xe=placed.map(id=>pos[id].x+T[id].w);
      const cy=pos[a].y+at.h/2,y=Math.round(cy-t.h/2);
      // side by side first; if there's no room (e.g. 14 & 15 in the corner), stack above / below instead
      const ys=placed.map(id=>pos[id].y),ye=placed.map(id=>pos[id].y+T[id].h),cx=Math.round(pos[a].x+at.w/2-t.w/2);
      const cands=[{x:Math.max(...xe),y},{x:Math.min(...xs)-t.w,y},{x:cx,y:Math.max(...ye)},{x:cx,y:Math.min(...ys)-t.h}];
      let got=null;
      for(const c of cands){
        const box=fp(m,c.x,c.y),core={x:c.x,y:c.y,w:t.w,h:t.h};
        if(!ZONES.some(z=>inside(box,z)))continue;
        if(WALLS.some(w=>hit(box,{x:w[0],y:w[1],w:w[2],h:w[3]})))continue;
        let clash=false;
        for(let o=1;o<=N;o++){if(o===m||placed.includes(o))continue;
          if(g.includes(o)&&g.indexOf(o)>k)continue;
          if(hit(box,fp(o,pos[o].x,pos[o].y))||hit(core,fp(o,pos[o].x,pos[o].y))){clash=true;break}}
        if(!clash){got=c;break}
      }
      if(!got){ok=false;break}
      pos[m]=got;placed.push(m);
    }
    if(!ok)break;
  }
  return {tables:pos,ok};
}
