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
// 📅 special open & closed days: see the Website manager below
const WEEK_HOURS=[["16:00","21:30"],["16:30","21:00"],null,null,["16:30","21:00"],["16:00","21:30"],["16:00","21:30"]];   // Sunday first, same as the website
const spHm=x=>typeof x==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x)?x:"";
function cleanSpDays(a){const seen=new Set(),out=[];(Array.isArray(a)?a:[]).forEach(x=>{if(!x||typeof x!=="object")return;
    const d=typeof x.d==="string"&&/^\d{4}-\d\d-\d\d$/.test(x.d)?x.d:"";if(!d||seen.has(d))return;seen.add(d);
    const open=!!x.open,norm=WEEK_HOURS[new Date(d+"T12:00:00").getDay()]||["16:30","21:00"];let f=spHm(x.from),t=spHm(x.to);if(!open)f=t="";else if(!f||!t||t<=f){f=norm[0];t=norm[1]}
    out.push({d,open,from:f,to:t,why:str(x.why,60).trim()})});
  return out.sort((a,b)=>a.d<b.d?-1:1).slice(-80)}
// the hours a day has: special day first, else the normal week. null = closed
let spDays=[];
function hoursOnDay(k){const x=spDays.find(y=>y.d===k);if(x)return x.open?[x.from,x.to]:null;return WEEK_HOURS[new Date(k+"T12:00:00").getDay()]}
const t12h=t=>{if(t==="12:00")return "12 noon";let[h,m]=t.split(":").map(Number);const ap=h>=12?"pm":"am";h=h%12||12;return h+(m?":"+String(m).padStart(2,"0"):"")+ap};
// the floor plan's date banner: "Special opening 12 noon to 8pm" / "Closed: Christmas Day" / "Normally closed"
function dayNote(k){const x=spDays.find(y=>y.d===k);
  if(x)return x.open?`🟢 Special opening ${t12h(x.from)} to ${t12h(x.to)}${x.why?" · "+x.why:""}`:`⛔ Closed${x.why?": "+x.why:" (special day)"}`;
  return WEEK_HOURS[new Date(k+"T12:00:00").getDay()]?"":"⛔ Normally closed"}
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
// Booking references (Dec 2026): every booking gets a short reference such as KX4P (no 0, O, 1, I or L, so it can be read out
// on the phone). The customer types it in the Trattoria 57 app to pre-order food; the pre-order lands on the booking ("pre")
// as if staff had taken it. Website and app bookings get theirs from the database; bookings taken here get one on Save.
// Each one is claimed once for good (coll "bkref"), so no two bookings share one.
const REF_ABC="ABCDEFGHJKMNPQRSTUVWXYZ23456789",okRef=r=>typeof r==="string"&&/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/.test(r);
async function newBkRef(day){for(let i=0;i<30;i++){const c=Array.from(crypto.getRandomValues(new Uint8Array(4)),x=>REF_ABC[x%REF_ABC.length]).join("");
    if(!db||!db.claim)return c;
    try{if(await Promise.race([db.claim("bkref",c,{date:day,at:Date.now(),by:waiter?waiter.name:"",...(TRAIN?{train:true}:{})}),new Promise((_,no)=>setTimeout(()=>no(new Error("timeout")),5000))]))return c}catch(e){return ""}}
  return ""}
// after Save: give the booking its reference (it's saved again with it a moment later)
async function giveRef(day,b){if(!b||okRef(b.ref)||b.walkin||readOnly)return;const c=await newBkRef(day);if(!c||dateKey!==day)return;
  const r=refOf(state,b),bb=r&&bkRef(state,r);if(!bb||okRef(bb.ref))return;bb.ref=c;save();
  if(sheetGroup&&$("sheetOv").classList.contains("show")&&sheetSlotRef()===r)showRef(bb)}
function cleanBooking(b){
  const guests=Array.isArray(b.guests)?b.guests.slice(0,60).map(g=>({name:str(g&&g.name,60),phone:str(g&&g.phone,30)})):[];
  return {time:str(b.time,5),notes:str(b.notes,200),guests,email:str(b.email,80),size:Math.max(0,Math.min(60,Math.floor(+b.size)||0)),walkin:!!b.walkin,
    xc:Math.max(0,Math.min(60,Math.floor(+b.xc)||0)),status:["confirmed","noshow","cancelled","walkout"].includes(b.status)?b.status:"pending",sentOwner:+b.sentOwner||0,sentCustomer:+b.sentCustomer||0,reminded:+b.reminded||0,...(b.web?{web:true}:{}),...(okRef(b.ref)?{ref:b.ref}:{}),...(b.app?{app:true}:{}),...(()=>{const p=cleanPre(b.pre);return p?{pre:p}:{}})(),...(()=>{const d=cleanDep(b.dep);return d?{dep:d}:{}})()};
}
// ---- deposits (Dec 2026): money a party paid before the night (card, cash or bank transfer), kept on the booking.
// On the night it goes on the bill as "Deposit paid" and only the rest is left to pay.
const DEP_M={card:"card",cash:"cash",bank:"bank transfer"};
function cleanDep(d){if(!d||typeof d!=="object")return null;const a=Math.round(Math.min(5000,Math.max(0,+d.a||0))*100)/100;if(!(a>0))return null;
  return {a,m:DEP_M[d.m]?d.m:"card",at:+d.at||0,who:str(d.who,40)}}
// ---- party pre-orders (Dec 2026): food ordered days ahead and saved on the booking. A big PRE-ORDER ticket prints in the
// kitchen at the set time (Settings, 15:00 unless changed) on the day, or the day before; when the party arrives the waiter sends it as a normal order.
function cleanPre(p){if(!p||typeof p!=="object"||!Array.isArray(p.items))return null;
  const items=p.items.filter(x=>x&&typeof x==="object"&&typeof x.n==="string"&&x.n).slice(0,300).map(x=>{const y={};
    for(const k in x){const v=x[k];if(typeof v==="string")y[k]=v.slice(0,200);else if(typeof v==="number"&&isFinite(v))y[k]=v;else if(typeof v==="boolean")y[k]=v;
      else if(Array.isArray(v)&&JSON.stringify(v).length<2000)y[k]=JSON.parse(JSON.stringify(v))
      // a dish's sauces / extras (ex) and a deal's picked dishes (dl, dx) are small objects: keep them, or the sauce line is dropped on reopen
      else if(v&&typeof v==="object"&&Object.values(v).every(w=>["string","number","boolean"].includes(typeof w))&&JSON.stringify(v).length<2000)y[k]=JSON.parse(JSON.stringify(v))}
    y.q=Math.max(1,Math.min(99,Math.floor(+y.q)||1));return y});
  // pre-orders saved before 11 Dec lost those objects: rebuild them from the sauce / extra / deal lines still saved under the dish
  items.forEach(x=>{const P=x.of&&items.find(y=>y.lid===x.of);if(!P||P===x)return;
    if(x.ds!=null){P.dl=P.dl&&typeof P.dl==="object"?P.dl:{};if(!(x.ds in P.dl))P.dl[x.ds]=x.n}
    else if(x.da){P.dx=P.dx&&typeof P.dx==="object"?P.dx:{};if(!P.dx[x.n])P.dx[x.n]=1}
    else if(P.mx!==x.n){P.ex=P.ex&&typeof P.ex==="object"?P.ex:{};if(!(x.n in P.ex)){const f="for "+P.n+": ",nt=String(x.note||"");P.ex[x.n]=nt.startsWith(f)?nt.slice(f.length,f.length+40):""}}});
  if(!items.length)return null;
  return {items,note:str(p.note,200),when:p.when==="before"?"before":"day",ver:+p.ver||0,pv:+p.pv||0,printedAt:+p.printedAt||0,sent:+p.sent||0,by:str(p.by,40)}}
// later bookings on a table that already has one today (e.g. 17:00 seated, 19:00 next): kept under "q:<id>", each knows its table
function cleanLater(b,id){const t=Math.floor(+b.table);if(!(t>=1&&t<=N))return null;
  // tb = the tables this booking is for (22 Dec 2026): joined tables belong to one booking's time, not to the whole day
  const tb=[...new Set((Array.isArray(b.tb)?b.tb:[]).map(Number))].filter(i=>i>=1&&i<=N);
  return Object.assign(cleanBooking(b),{table:tb.length?Math.min(...tb):t,id:str(id,24)},tb.length?{tb}:{})}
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
    // this tablet's own saved copy keeps later bookings under "later": without this a restart with no internet hid them
    if(d.later&&typeof d.later==="object")for(const id in d.later){const b=d.later[id],c=b&&typeof b==="object"?cleanLater(b,id):null;if(c)s.later[id]=c}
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
  const units=groups.map(g=>g.slice());for(let i=1;i<=N;i++)if(!inG.has(i)&&!isSpare(i))units.push([i]);   // a spare table not joined on is in storage
  return units;
}
// the two rows a corner party follows, each listed from the wall end (6 and 7 meet at the corner)
const LROWS=[["6","5","4B","4A","3","2","1"],["7","8","9","10B","10A","11B","11A"]].map(r=>r.map(idOf).filter(Boolean));
// which tables may stand together (owner, 14 Dec 2026, v120): any table joins any table, bar and restaurant alike,
// except a round table never joins a square one. The one exception is the long party round the corner (6+7 with the
// tables along both rows), which already mixes them and was asked for for big parties.
const isRoundT=id=>T[id]&&T[id].ch==="round";
const lCorner=ids=>!!comboIn(ids)&&ids.every(i=>LROWS[0].includes(i)||LROWS[1].includes(i));
function mixOk(ids){const r=ids.filter(isRoundT).length;return r===0||r===ids.length||lCorner(ids)}
const canJoin=(g,o)=>g.concat(o).every(i=>T[i]&&T[i].join)&&mixOk(g.concat(o));
function lPath(g,pos){
  const [top,bot]=LROWS,t6=top[0],t7=bot[0];if(!g.includes(t6)||!g.includes(t7))return null;
  const np={},order=[];
  const row=(ids,x0,cy)=>{let x=x0;for(const id of ids.filter(i=>g.includes(i))){x-=T[id].w;np[id]={x:Math.round(x),y:Math.round(cy-T[id].h/2)};order.push(id)}};
  const h6=homePos(t6);np[t6]={x:h6.x,y:h6.y};order.push(t6);
  row(top.slice(1),h6.x,h6.y+T[t6].h/2);
  const x7=Math.round(h6.x+T[t6].w/2-T[t7].w/2),y7=h6.y+T[t6].h;np[t7]={x:x7,y:y7};order.push(t7);
  row(bot.slice(1),x7,y7+T[t7].h/2);
  // every table top has to be on the floor and clear of the walls and of the tables not in the party
  for(const id of order){const c={x:np[id].x,y:np[id].y,w:T[id].w,h:T[id].h};
    if(!ZONES.some(z=>inside(c,z))||WALLS.some(w=>hit(c,{x:w[0],y:w[1],w:w[2],h:w[3]})))return null;
    for(let o=1;o<=N;o++){if(g.includes(o)||(isSpare(o)&&pos[o].x<0))continue;if(hit(c,{x:pos[o].x,y:pos[o].y,w:T[o].w,h:T[o].h}))return null}}
  return {pos:np,order};
}
function layoutFrom(groups){
  const pos={};for(let id=1;id<=N;id++)pos[id]=homePos(id);
  let ok=true;
  for(const g0 of groups){
    // a combo (6+7) stands at its own spots; any other tables joined on go next to it as usual
    const cb=comboIn(g0);let g=cb?cb.ids.concat(g0.filter(i=>!cb.ids.includes(i))):g0;
    let a=g[0],placed=[a],k0=cb?cb.ids.length:1;
    // a big party round the corner (owner, Dec 2026): it follows the room — 3,4,5,6 along the top row pushed up to 6,
    // 7 tucked under 6 by the wall, then 8,9,10,11 along the bottom row pushed up to 7. One long L, no odd shapes.
    const Lp=cb&&g0.length>cb.ids.length?lPath(g0,pos):null;
    if(Lp){Object.assign(pos,Lp.pos);g=Lp.order.concat(g0.filter(i=>!Lp.order.includes(i)));a=Lp.order[0];placed=Lp.order.slice();k0=Lp.order.length}
    else if(cb){for(const id of cb.ids){const p=cb.at[id],box=fp(id,p.x,p.y),h=homePos(id),stays=h.x===p.x&&h.y===p.y;
        for(let o=1;o<=N&&!stays;o++){if(g.includes(o))continue;if(hit(box,fp(o,pos[o].x,pos[o].y))){ok=false;break}}
        pos[id]={x:p.x,y:p.y};if(!placed.includes(id))placed.push(id)}
      if(!ok)break}
    for(let k=k0;k<g.length;k++){
      const m=g[k],t=T[m],at=T[a];
      const xs=placed.map(id=>pos[id].x),xe=placed.map(id=>pos[id].x+T[id].w);
      const cy=pos[a].y+at.h/2,y=Math.round(cy-t.h/2);
      // side by side first; if there's no room (e.g. 14 & 15 in the corner), stack above / below instead
      const ys=placed.map(id=>pos[id].y),ye=placed.map(id=>pos[id].y+T[id].h),cx=Math.round(pos[a].x+at.w/2-t.w/2);
      const cands=[{x:Math.max(...xe),y},{x:Math.min(...xs)-t.w,y},{x:cx,y:Math.max(...ye)},{x:cx,y:Math.min(...ys)-t.h}];
      let got=null;
      for(const c of cands){
        // a spare table is squeezed in for one party: it only needs its own top clear of other tables (chairs can be shuffled)
        const sp=isSpare(m),core={x:c.x,y:c.y,w:t.w,h:t.h},box=sp?core:fp(m,c.x,c.y);
        if(!ZONES.some(z=>inside(box,z)))continue;
        if(WALLS.some(w=>hit(box,{x:w[0],y:w[1],w:w[2],h:w[3]})))continue;
        let clash=false;
        for(let o=1;o<=N;o++){if(o===m||placed.includes(o))continue;
          if(g.includes(o)&&g.indexOf(o)>k)continue;
          const oc={x:pos[o].x,y:pos[o].y,w:T[o].w,h:T[o].h};
          if(sp?hit(core,oc):hit(box,fp(o,pos[o].x,pos[o].y))||hit(core,fp(o,pos[o].x,pos[o].y))){clash=true;break}}
        if(!clash){got=c;break}
      }
      // Dec 2026: no tidy spot left — staff can still join any tables they choose (they move them by hand).
      // Next best: a spot where only the table tops must stay clear (chairs get shuffled round)…
      if(!got&&!isSpare(m))for(const c of cands){const core={x:c.x,y:c.y,w:t.w,h:t.h};
        if(!ZONES.some(z=>inside(core,z))||WALLS.some(w=>hit(core,{x:w[0],y:w[1],w:w[2],h:w[3]})))continue;
        let clash=false;for(let o=1;o<=N;o++){if(o===m||(g.includes(o)&&g.indexOf(o)>k))continue;
          if(hit(core,{x:pos[o].x,y:pos[o].y,w:T[o].w,h:T[o].h})){clash=true;break}}
        if(!clash){got=c;break}}
      // …otherwise it stays where it stands on the plan and is simply joined to the party
      if(!got&&!isSpare(m))got={x:pos[m].x,y:pos[m].y};
      if(!got){ok=false;break}
      pos[m]=got;placed.push(m);
    }
    if(!ok)break;
  }
  return {tables:pos,ok};
}
