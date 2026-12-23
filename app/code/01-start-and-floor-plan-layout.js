// ---------- constants ----------
const FW=2000, FH=1460, W=100, H=84;
// ---- Trattoria 57 floor plan (from the owner's sketch). x,y = top-left in floor units ----
// chairs: tb = top+bottom, lr = left+right, round = all round, sofa = bench seat (no chairs)
const PLAN=[
 // bar area — owner's sketch of 12 Nov 2026: 1,2,3 by the door; row 7,6,5 + long 4 along the partition; 8 and 9 at the back
 // 14 Dec 2026 (v120): every bar table joins and splits now, 3, 8 and 9 too (e.g. 8 + 9 seats 8), and they join restaurant tables too
 {name:"B1",zone:"bar",x:1740,y:466,w:105,h:90,seats:2,ch:"tb",join:1},
 {name:"B2",zone:"bar",x:1560,y:466,w:105,h:90,seats:2,ch:"tb",join:1},
 {name:"B3",zone:"bar",x:1330,y:376,w:100,h:190,seats:2,ch:"lr",join:1},
 {name:"B4",zone:"bar",x:640,y:460,w:220,h:100,seats:4,ch:"tb",join:1},
 {name:"B5",zone:"bar",x:480,y:466,w:105,h:90,seats:2,ch:"tb",join:1},
 {name:"B6",zone:"bar",x:340,y:466,w:105,h:90,seats:2,ch:"tb",join:1},
 {name:"B7",zone:"bar",x:200,y:466,w:105,h:90,seats:2,ch:"tb",join:1},
 {name:"B8",zone:"bar",x:300,y:70,w:135,h:240,seats:4,ch:"lr",join:1},
 {name:"B9",zone:"bar",x:650,y:70,w:135,h:240,seats:4,ch:"lr",join:1},
 // restaurant
 // 13 Dec 2026: the room was rearranged and renumbered so it still reads 1, 2, 3, 4 from the end by the partition:
 // the two round tables are now 1 and 2, the small square 2-seater is 3, and the old table 1 (two halves) is table 4 (4A + 4B).
 // The list order (and so each table's id, which bookings and orders are saved under) is unchanged: only the names moved.
 // table 4 is two 2-seaters (4A + 4B): joined as "Table 4" by default, can be split for two couples
 {name:"4A",zone:"din",x:1150,y:670,w:95,h:105,seats:2,ch:"tb",join:1},
 {name:"4B",zone:"din",x:1296,y:670,w:95,h:105,seats:2,ch:"tb",join:1},
 {name:"3",zone:"din",x:960,y:670,w:125,h:105,seats:2,ch:"tb",join:1},
 {name:"2",zone:"din",x:460,y:662,w:150,h:150,seats:4,ch:"round",join:1},
 {name:"1",zone:"din",x:240,y:662,w:150,h:150,seats:4,ch:"round",join:1},
 {name:"5",zone:"din",x:1520,y:662,w:150,h:150,seats:4,ch:"round",join:1},
 {name:"6",zone:"din",x:1740,y:662,w:150,h:150,seats:4,ch:"round",join:1},
 {name:"7",zone:"din",x:1770,y:1010,w:160,h:160,seats:4,ch:"round",join:1},
 {name:"8",zone:"din",x:1545,y:1010,w:160,h:160,seats:4,ch:"round",join:1},
 {name:"9",zone:"din",x:1235,y:1020,w:120,h:170,seats:4,ch:"lr",join:1},
 // 10 and 11 are each a 4-seater + a 2-seater: joined as one table of 6 by default, can be split
 {name:"10A",zone:"din",x:880,y:1080,w:115,h:110,seats:4,ch:"tb",join:1},
 {name:"10B",zone:"din",x:1035,y:1080,w:80,h:110,seats:2,ch:"tb",join:1},
 {name:"11A",zone:"din",x:590,y:1080,w:115,h:110,seats:4,ch:"tb",join:1},
 {name:"11B",zone:"din",x:745,y:1080,w:80,h:110,seats:2,ch:"tb",join:1},
 {name:"12",zone:"din",x:80,y:1276,w:120,h:100,seats:4,ch:"lr",join:1},
 {name:"13",zone:"din",x:80,y:1104,w:120,h:100,seats:4,ch:"lr",join:1},
 // extra tables kept in storage (Dec 2026): not on the floor until someone joins one onto a table for a big party.
 // They wait off the plan (x,y below 0) and go back into storage by themselves when the party leaves.
 {name:"Extra 1",zone:"din",x:-900,y:-900,w:115,h:110,seats:4,ch:"tb",join:1,spare:1},
 {name:"Extra 2",zone:"din",x:-900,y:-600,w:115,h:110,seats:4,ch:"tb",join:1,spare:1},
 {name:"Extra 3",zone:"din",x:-900,y:-300,w:115,h:110,seats:4,ch:"tb",join:1,spare:1},
 {name:"Extra 4",zone:"din",x:-600,y:-900,w:150,h:150,seats:4,ch:"round",join:1,spare:1},
 {name:"Extra 5",zone:"din",x:-600,y:-600,w:150,h:150,seats:4,ch:"round",join:1,spare:1},
];
const N=PLAN.length;
const T={};PLAN.forEach((p,i)=>T[i+1]=Object.assign({id:i+1},p));
const ZONES=[{x:160,y:18,w:1808,h:582},{x:160,y:600,w:1808,h:648},{x:16,y:1060,w:304,h:380}];
const WALLS=[[160,4,1822,14],[146,4,14,1056],[1968,4,14,380],[1968,560,14,702],[320,1248,1662,14],
  [2,1046,158,14],[2,1046,14,408],[2,1440,332,14],[320,1248,14,206],[224,600,800,16]];
const tname=id=>T[id]?T[id].name:"?";
const idOf=n=>{for(const k in T)if(T[k].name===n)return +k;return 0};
// tables that are really one table made of two halves: joined every morning, and named as one when joined
const PAIRS=[{ids:[idOf("4A"),idOf("4B")],name:"4"},{ids:[idOf("10A"),idOf("10B")],name:"10"},{ids:[idOf("11A"),idOf("11B")],name:"11"}].filter(p=>p.ids.every(Boolean));
const pairName=g=>{if(g.length!==2)return "";const s=g.slice().sort((a,b)=>a-b);const p=PAIRS.find(p=>p.ids[0]===s[0]&&p.ids[1]===s[1]);return p?p.name:""};
const DEFAULT_GROUPS=()=>PAIRS.map(p=>p.ids.slice());
// round tables that push together into one bigger table (Dec 2026: 6 + 7 make a ten-seater, 5 chairs round each).
// at = where each table stands when they're joined: 6 slides down against 7, both by the wall.
const COMBOS=[{names:["6","7"],seats:10,at:{"6":{x:1778,y:860},"7":{x:1770,y:1010}}}]
  .map(c=>({ids:c.names.map(idOf),seats:c.seats,at:Object.fromEntries(c.names.map(n=>[idOf(n),c.at[n]]))})).filter(c=>c.ids.every(Boolean));
const comboIn=g=>COMBOS.find(c=>c.ids.every(i=>g.includes(i)));
// table names for a group, with a whole pair written as its own number (4A+4B+3 → 4+3)
function groupNames(g){const ids=g.slice().sort((a,b)=>a-b),used=new Set(),out=[];
  for(const id of ids){if(used.has(id))continue;const p=PAIRS.find(p=>p.ids.includes(id)&&p.ids.every(i=>ids.includes(i)));
    if(p){p.ids.forEach(i=>used.add(i));out.push(p.name)}else{used.add(id);out.push(tname(id))}}
  return out.sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))}   // 1+2, not 2+1 (since the Dec 2026 renumber ids no longer run in table order)
const isBar=id=>T[id]&&T[id].zone==="bar";
function tlabel(id){const n=tname(id);return T[id]&&T[id].spare?"Extra table "+n.slice(6):isBar(id)?"Bar "+n.slice(1):"Table "+n}
function gname(g){const ids=g.slice().sort((a,b)=>a-b),pn=pairName(ids);return pn?"Table "+pn:g.length>1?groupNames(ids).join("+"):tlabel(ids[0])}
function gnameLong(g){const ids=g.slice().sort((a,b)=>a-b),pn=pairName(ids);return pn?"Table "+pn:g.length>1?"Tables "+groupNames(ids).join(" + "):tlabel(ids[0])}
const MAXPARTY=60;   // biggest party the Guests boxes offer (bookings keep up to 60)
const sizeOpts=n=>Array.from({length:Math.max(MAXPARTY,n||0)},(_,i)=>`<option value="${i+1}">${i+1}</option>`).join("");
const seatsOf=g=>g.reduce((a,id)=>a+(T[id]?T[id].seats:0),0)+COMBOS.reduce((a,c)=>a+(c.ids.every(i=>g.includes(i))?c.seats-c.ids.reduce((x,i)=>x+T[i].seats,0):0),0);
// extra chairs pulled up for the party on a table (any number; they go when the party leaves)
const xcOf=g=>{const b=state&&state.bookings[leadOf(g)];return b&&b.xc||0};
const capOf=g=>seatsOf(g)+xcOf(g);
// chairs round one table: a combo table shares its seats out evenly between its tables
function seatsAt(id,g){const c=g&&comboIn(g);if(!c||!c.ids.includes(id))return T[id].seats;const k=c.ids.indexOf(id),n=c.ids.length;return Math.floor(c.seats/n)+(k<c.seats%n?1:0)}
const isSpare=id=>!!(T[id]&&T[id].spare);
const SPARES=PLAN.map((p,i)=>i+1).filter(isSpare);
// seats on the floor today: the normal tables, plus any spare tables brought out
const floorSeats=groups=>PLAN.reduce((a,p,i)=>a+(p.spare&&!groups.some(g=>g.includes(i+1))?0:p.seats),0);
// footprint of a table incl. chairs
function fp(id,x,y){const t=T[id],c=t.ch,pad=36;
  if(c==="tb")return {x,y:y-pad,w:t.w,h:t.h+2*pad};
  if(c==="lr")return {x:x-pad,y,w:t.w+2*pad,h:t.h};
  if(c==="round")return {x:x-pad,y:y-pad,w:t.w+2*pad,h:t.h+2*pad};
  return {x,y,w:t.w,h:t.h};}
const hit=(a,b)=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>0.5&&Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>0.5;
const inside=(a,z)=>a.x>=z.x-1&&a.y>=z.y-1&&a.x+a.w<=z.x+z.w+1&&a.y+a.h<=z.y+z.h+1;
const $=id=>document.getElementById(id);
// ---- keep the on-screen keyboard open while redrawing ----
// Redrawing a box with innerHTML throws away the text box someone is typing in, and the touch keyboard (Windows till,
// tablets) closes after every key. el.typingHTML=html redraws the same, but keeps that one text box where it is.
function typeKey(el){if(el.id)return "#"+CSS.escape(el.id);
  const at=[...el.attributes].filter(x=>x.name==="name"||x.name.startsWith("data-"));
  return at.length?el.tagName.toLowerCase()+at.map(x=>`[${x.name}="${CSS.escape(x.value)}"]`).join(""):""}
function keepTyping(box,html){
  const a=document.activeElement;
  const typing=a&&a!==box&&box.contains(a)&&(a.tagName==="TEXTAREA"||(a.tagName==="INPUT"&&!/^(button|submit|reset|checkbox|radio|range|color|file|image)$/i.test(a.type||"")));
  if(!typing){box.innerHTML=html;return}
  const sel=typeKey(a),t=document.createElement("template");t.innerHTML=html;
  let n=null;try{const m=sel?t.content.querySelectorAll(sel):[];if(m.length===1&&box.querySelectorAll(sel).length===1)n=m[0]}catch(_){}
  const live=[],fresh=[];
  if(n){for(let e=a;e&&e!==box;e=e.parentNode)live.unshift(e);for(let e=n;e&&e!==t.content;e=e.parentNode)fresh.unshift(e)}
  if(!n||live.length!==fresh.length||live.some((e,i)=>e.tagName!==fresh[i].tagName)){box.innerHTML=html;return}
  let lp=box,fp=t.content;
  live.forEach((le,i)=>{const fe=fresh[i];
    [...lp.childNodes].forEach(c=>{if(c!==le)c.remove()});
    let before=true;[...fp.childNodes].forEach(c=>{if(c===fe){before=false;return}if(before)lp.insertBefore(c,le);else lp.appendChild(c)});
    [...le.attributes].forEach(x=>{if(!fe.hasAttribute(x.name))le.removeAttribute(x.name)});
    [...fe.attributes].forEach(x=>{if(le===a&&x.name==="value")return;if(le.getAttribute(x.name)!==x.value)le.setAttribute(x.name,x.value)});
    lp=le;fp=fe})}
Object.defineProperty(Element.prototype,"typingHTML",{set(h){keepTyping(this,h)},configurable:true});
const stage=$("stage"), floor=$("floor"), tablesEl=$("tables"), labelsEl=$("labels"), ghost=$("ghost");

