let waiter=null;try{const w=JSON.parse(localStorage.getItem("t57-waiter")||"null");if(w&&w.id)waiter={id:str(w.id,40),name:str(w.name,40)}}catch(e){}
let mgrUntil=0;const MGR_GRACE=5*60000;   // after the manager PIN, other manager actions skip the PIN for 5 minutes
const money=n=>"£"+n.toFixed(2);
function cleanTicket(id,d){
  if(!d||typeof d!=="object")return null;
  const items=Array.isArray(d.items)?d.items.slice(0,80).map(x=>{const n=str(x&&x.n,80);if(n&&!ITEMS[n])regCustom(n,+(x&&x.p)||0,d.station,"");return Object.assign({n,q:Math.max(1,Math.min(99,Math.floor(+(x&&x.q))||1)),p:Math.max(0,+(x&&x.p)||0),note:str(x&&x.note,120),v:!!(x&&x.v),vr:str(x&&x.vr,40),vb:str(x&&x.vb,40),g:str(x&&x.g,20),c:/^[smd]$/.test(x&&x.c)?x.c:""},x&&x.wm?{wm:true}:{},x&&x.ws?{ws:true}:{},x&&x.en?{en:str(x.en,80)}:{},x&&x.lid?{lid:str(x.lid,40)}:{},x&&x.of?{of:str(x.of,40)}:{},x&&Array.isArray(x.sh)&&x.sh.length?{sh:[...new Set(x.sh.slice(0,20).map(y=>str(y,20)).filter(Boolean))]}:{})}):[];
  const tables=Array.isArray(d.tables)?d.tables.map(Number).filter(i=>i>=1&&i<=N):[];
  return {id,date:str(d.date,10),tables,label:str(d.label,30),items,note:str(d.note,200),
    status:FLOW.includes(d.status)?d.status:"new",createdAt:+d.createdAt||0,updatedAt:+d.updatedAt||0,closed:!!d.closed,no:+d.no||0,station:d.station==="bar"?"bar":"kitchen",hold:!!d.hold,qr:!!d.qr,rejected:!!d.rejected,disc:cleanDisc(d.disc),discAmt:Math.max(0,+d.discAmt||0),wait:!!d.wait,printed:+d.printed||0,pickup:!!d.pickup,walk:!!d.walk,pno:Math.max(0,Math.floor(+d.pno)||0),pname:str(d.pname,40),pphone:str(d.pphone,30),pat:/^\d\d:\d\d$/.test(d.pat||"")?d.pat:"",fireAt:+d.fireAt||0,covers:Math.max(0,Math.min(99,Math.floor(+d.covers)||0)),paid:['card','cash','split'].includes(d.paid)?d.paid:'',by:str(d.by,40),byName:str(d.byName,40),pays:cleanPays(d.pays),tips:cleanTips(d.tips),idisc:cleanIdisc(d.idisc),tko:Math.max(0,Math.min(50,+d.tko||0)),discBy:cleanNumMap(d.discBy),paidAt:+d.paidAt||0,collected:!!d.collected,tRec:+d.tRec||0,tPrep:+d.tPrep||0,tSrv:+d.tSrv||0,web:!!d.web,dlv:str(d.dlv,160),dmi:Math.max(0,+d.dmi||0),dfee:Math.max(0,+d.dfee||0),placed:+d.placed||0};
}
function cleanTips(a){if(!Array.isArray(a))return [];return a.slice(0,40).filter(x=>x&&typeof x==="object"&&+x.a>0).map(x=>Object.assign({a:Math.min(999,Math.round(+x.a*100)/100),m:x.m==="cash"?"cash":"card",at:+x.at||0,who:str(x.who,40)},x.tab?{tab:str(x.tab,20)}:{}))}
function cleanPays(a){if(!Array.isArray(a))return [];return a.slice(0,40).filter(x=>x&&typeof x==="object").map(x=>{const it={};if(x.it&&typeof x.it==="object")Object.keys(x.it).slice(0,80).forEach(k=>{it[str(k,100)]=Math.max(0,Math.round(+x.it[k]*1000)/1000||0)});
  return {a:Math.max(0,Math.round((+x.a||0)*100)/100),m:x.m==="cash"?"cash":x.m==="deposit"?"deposit":"card",at:+x.at||0,it,who:str(x.who,40),tab:str(x.tab,20)}})}
const lv=x=>x.v?0:x.q*x.p;   // line value (voided lines are free)
const ALG=/allerg|gluten|coeliac|celiac|dairy|lactose|\bnuts?\b|peanut|shellfish|prawn|\begg|sesame|vegan|soya|\bfish\b|mustard|celery|anaphyl/i;
const isAlg=t=>!!t&&ALG.test(t);
const ALG_CHIPS=["Nut allergy","Gluten free","Dairy free","Shellfish allergy","Egg allergy","Vegan"];
const DRINK_CHIPS=["Ice","No ice","Lemon"];
function drinkChips(c,n){
  if(c==="Beer & Cider"&&/·\s*(Pint|Half)\s*$/.test(n||""))return ["Ice","Lemon"];   // draught always comes in a glass
  if(c==="Spirits"||c==="Gin")return ["Ice","No ice","Lemon","Slice of orange"];
  if(c==="Wine")return ["Ice","No ice","Extra glass"];
  if(c==="Prosecco & Spritz")return ["Ice","Extra glass"];
  if(c==="Beer & Cider")return ["Glass","No glass","Ice","Lemon"];
  if(c==="Shots")return ["Chilled","Ice"];
  if(c==="Soft Drinks")return ["Ice","No ice","Lemon","Straw","Large glass","Jug"];
  return DRINK_CHIPS}
// a mixer is its own priced line on the bill, joined to its drink ("with Tonic")
// every drink in the Mixers section (including any added later in Edit menu) is offered with spirits & gin
const mixLabel=m=>String(m).replace(/\s*\(mixer\)\s*$/i,"");
const MIXERS_NOW=()=>((MENU.find(c=>c[0]==="Mixers")||[0,[]])[1]).map(x=>[mixLabel(x[0]),x[0]]);
// a top-up picked on its drink: lemonade/soda on wine (spritzer), on beer & cider (shandy) and on a cordial
const ADD_WINE=[["Lemonade (spritzer)","Add lemonade to wine"],["Soda","Add soda to wine"]];
const ADD_BEER=[["Lemonade (shandy)","Lemonade top for beer"],["Soda","Soda top for beer"]];
const ADD_CORDIAL=[["Lemonade","Lemonade with cordial"],["Soda","Soda with cordial"]];
const WINE_ADD=ADD_WINE.concat(ADD_BEER,ADD_CORDIAL);
const WINE_ONLY=n=>WINE_ADD.some(x=>x[1]===n);   // only added by picking its drink, never on their own
function mixFor(n){const c=ITEMS[n]&&ITEMS[n].cat;const l=WINE_ONLY(n)?[]:c==="Spirits"||c==="Gin"?MIXERS_NOW():c==="Wine"&&!/^Add /.test(n)?ADD_WINE:c==="Beer & Cider"?ADD_BEER:c==="Soft Drinks"&&/cordial/i.test(n)?ADD_CORDIAL:[];return l.filter(([,m])=>ITEMS[m]&&!ITEMS[m].hidden&&!outSet.has(m))}
function syncMixers(c){for(let i=c.length-1;i>=0;i--){const x=c[i];if(!x.of)continue;const P=c.find(y=>y.lid===x.of);
    if(!P||(x.ds!=null?!(P.dl&&P.dl[x.ds]===x.n):x.da?!(P.dx&&P.dx[x.n]):(P.mx!==x.n&&!(P.ex&&x.n in P.ex))))c.splice(i,1);else{x.q=P.q;if(P.ex&&x.n in P.ex)x.note=exLineNote(P,x.n)}}
  // a deal dish or add-on deleted on its own: it is no longer picked on the deal
  c.forEach(P=>{if(P.dl)for(const k of Object.keys(P.dl))if(!c.some(x=>x.of===P.lid&&x.ds===+k))delete P.dl[k];if(P.dx)for(const k of Object.keys(P.dx))if(!c.some(x=>x.of===P.lid&&x.n===k))delete P.dx[k]});
  // an extra deleted on its own: take it off the pizza's note too
  c.forEach(P=>{if(!P.ex)return;let ch=false;for(const k of Object.keys(P.ex))if(!c.some(x=>x.of===P.lid&&x.n===k)){delete P.ex[k];ch=true}if(ch){P.pc=P.pc||[];P.px=P.px||"";P.note=popNote(P)}})}
