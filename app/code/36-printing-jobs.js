// ---------- thermal printing (website version): jobs picked up by the kitchen/bar printer tablets ----------
const canThermal=()=>!!(db&&db.supa);
function socialLinks(){const a=[];if(settings.ig){const h=(settings.ig.match(/instagram\.com\/([^/?#]+)/)||[])[1];a.push({n:"Instagram",h:h?"@"+h:"",u:settings.ig})}if(settings.fb)a.push({n:"Facebook",h:"Trattoria 57",u:settings.fb});return a}
// 2 QR codes per receipt: one review site + one social page, rotating so every receipt shows a different pair
// (Google+Instagram, TripAdvisor+Facebook, Google+Facebook, TripAdvisor+Instagram, …)
function qrPair(){
  const R=reviewLinks(),S=socialLinks();let k=0;
  try{k=+localStorage.getItem("t57-qrrot")||0;localStorage.setItem("t57-qrrot",String(k+1))}catch(e){k=Date.now()%4}
  const r=R.length?R[k%R.length]:null,soc=S.length?S[(k+Math.floor(k/2))%S.length]:null;
  return [soc?[soc]:[],r?r.u:""];
}
function reviewLinks(){const a=[];if(settings.review)a.push({n:"Google",u:settings.review});if(settings.ta)a.push({n:"TripAdvisor",u:settings.ta});return a}
async function printJob(to,kind,title,lines,logo,social,review,quiet){
  if(to==="kitchen"&&krOn())to=kRoute.to;   // kitchen printer off: its slips go where the manager switched them
  if(trainNoPrint()){if(!quiet)toast("🎓 Training: printing is off, nothing printed");return}
  if(!canThermal()){toast("Thermal printing works on the website version (GitHub link)");return}
  const id=uid(),target=TRAIN&&db.base?db.base:db;   // training still prints (unless switched off), clearly marked
  if(TRAIN){lines=[PL.t("** TRAINING - NOT REAL **","c",1),PL.rule()].concat(lines);title="TRAINING "+title}
  try{await target.collection("printjobs").doc(id).set({to,kind,title,lines,logo:logo||"full",social:social||[],review:review||"",reviews:review?reviewLinks().filter(x=>x.u===review):[],date:dateKey,createdAt:Date.now(),by:waiter?waiter.name:""});
    const bad=prnDown(to);if(!bad){if(!quiet)toast(`🧾 Sent to the ${prName(to)} printer`);return}
    const alt=["bar","kitchen","till"].find(k=>k!==to&&printers[k]&&!prnDown(k));
    if(alt)ask(`⚠ The ${prName(to)} printer isn't working`,`${bad}. Print “${title}” on the ${prName(alt)} printer instead? (Cancel = it waits and prints when the ${prName(to)} printer is back.)`,async()=>{
      try{await target.collection("printjobs").doc(id).update({to:alt});toast(`🧾 Sent to the ${prName(alt)} printer`)}catch(e){toast("Couldn't move it — try again")}});
    else toast(`⚠ The ${prName(to)} printer isn't working (${bad}) — this will print when it's back on`,6000)}catch(e){toast("Couldn't send to printer — try again")}
}
const PL={t:(t,a,b,s)=>({t:String(t),a:a||"l",b:b?1:0,s:s||1}),lr:(l,r,b,s)=>Object.assign({l:String(l),r:String(r),b:b?1:0},s>1?{s}:{}),rule:c=>({rule:c||"-"}),gap:()=>({t:""})};

