// ---------- 🌐 Website manager (⭐ Manager → Website manager) ----------
// The words on trattoria57.co.uk, changed here without code: a notice bar at the top (closures, events, news), the
// hero tagline and intro, the takeaway card's small print, notes on the menu, hours and booking form, and the About
// section. Kept in settings/web; the order service sends it to the website with the menu, so it shows the next time
// someone opens the page. Blank = the website's standard wording. Menu, prices, specials and Deals & offers stay in
// their own editors (they already reach the website), and the seasonal look is in the App manager.
const WEB_LINKS=[["","No link"],["book","Book a table"],["menu","The menu"],["find","Find us & hours"],["about","About us"],["tel","Call us"]];
const WEB_STD={tagline:"Authentic Italian Cuisine",intro:"An independent, family-run Italian restaurant in the heart of Barnoldswick, serving delicious pizzas, fresh pasta and traditional Italian favourites. Join us for dinner or book your table online.",
  offerLine:"every collection order",offerFine:"Excludes sides and sauces.",menuNote:"Gluten-free pizza bases are available. Prices include VAT.",
  aboutTitle:"Welcome to Trattoria 57",about:"Located in the heart of Barnoldswick, Trattoria 57 is a family-run Italian restaurant bringing together delicious food, warm hospitality and great company. (The full About us text from the website: type here only to replace all of it. Leave a blank line between paragraphs.)",
  tiles:[["Pizza","Twenty pizzas, from Margherita and Diavola to Calzone and Four Cheese, plus garlic pizzas. Gluten-free bases available."],["Pasta & risotto","Carbonara, Bolognese, seafood linguine, lasagne, tortellini and creamy risotto. Any pasta can be a smaller starter."],
    ["Beer, wine & bar","Peroni on draught, Birra Moretti, Italian wine by the glass or carafe, Prosecco, Aperol Spritz and gin."],["Takeaway","Pizza and pasta to collect, with money off every collection order. Call 01282 816554. Halal and gluten-free options available."]]};
let webDoc=null,webUnsub=null;
function cleanWeb(v){v=v&&typeof v==="object"?v:{};const n=v.notice||{},bd=x=>typeof x==="string"&&/^\d{4}-\d\d-\d\d$/.test(x)?x:"";
  return {notice:{on:!!n.on,text:str(n.text,160),from:bd(n.from),until:bd(n.until),link:WEB_LINKS.some(x=>x[0]===n.link)?n.link:""},
    tagline:str(v.tagline,40),intro:str(v.intro,300),offerLine:str(v.offerLine,60),offerFine:str(v.offerFine,100),menuNote:str(v.menuNote,200),
    hoursNote:str(v.hoursNote,200),bookNote:str(v.bookNote,200),aboutTitle:str(v.aboutTitle,80),about:str(v.about,2000),
    tiles:[0,1,2,3].map(i=>{const t=Array.isArray(v.tiles)&&v.tiles[i]||{};return {t:str(t.t,30),p:str(t.p,260)}}),
    pop:cleanPop(v.pop),links:cleanWebLinks(v.links),days:cleanSpDays(v.days),bk:cleanBkDays(v.bk),
    updatedAt:+v.updatedAt||0,by:str(v.by,40)}}
// 🎁 Pop-up offer: a box with a picture, title, description and price that shows when someone opens the website.
// The picture is kept on its own (settings/webpic) so the rest stays small; the website loads it by its version number.
const WEB_FN="https://uzrkewizkqdnqpovwune.supabase.co/functions/v1/t57-takeway";
const POP_FREQ=[["visit","Once per visit (until they close the browser)"],["day","Once a day"],["every","Every time the page opens"]];
function cleanPop(p){p=p&&typeof p==="object"?p:{};const bd=x=>typeof x==="string"&&/^\d{4}-\d\d-\d\d$/.test(x)?x:"";
  return {on:!!p.on,title:str(p.title,60),text:str(p.text,300),price:str(p.price,20),btn:str(p.btn,30),link:WEB_LINKS.some(x=>x[0]===p.link)?p.link:"",
    from:bd(p.from),until:bd(p.until),freq:POP_FREQ.some(x=>x[0]===p.freq)?p.freq:"visit",v:+p.v>0?+p.v:0}}
function cleanWebLinks(l){l=l&&typeof l==="object"?l:{};const u=x=>{x=str(x,300).trim();return /^https:\/\/[^\s"<>]+$/i.test(x)?x:""};return {ig:u(l.ig),fb:u(l.fb),ta:u(l.ta),maps:u(l.maps)}}
let webPicNew="",webPicDel=false;
// 📅 Special open & closed days (Dec 2026): a date the restaurant is open when it's normally closed (e.g. a Wednesday),
// or closed when it's normally open, with that day's hours. Kept in settings/web as days:[{d,open,from,to,why}]. The
// website (opening hours, "Open today", booking times), the app and the takeaway service all use them; the floor plan
// shows them on the date banner. Days in the past drop off by themselves when the list is next saved.
function spDaysHtml(w){const t=ukDay(),list=w.days.filter(x=>x.d>=t);
  const lbl=k=>new Date(k+"T12:00:00").toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short",year:k.slice(0,4)===t.slice(0,4)?undefined:"numeric"});
  const nrm=k=>{const h=WEEK_HOURS[new Date(k+"T12:00:00").getDay()];return h?"normally "+t12h(h[0])+" to "+t12h(h[1]):"normally closed"};
  return `<div class="gl-title"><span>📅 Special open & closed days</span><em>${list.length||"None"}</em></div>
   <p class="trial">Open on a day you're normally closed, or closed on a day you're normally open. The website's opening hours, "Open today", table booking times, the app and online takeaway orders all follow it. Normal week: Mon & Thu 4:30pm to 9pm, Fri to Sun 4pm to 9:30pm, Tue & Wed closed.</p>`+
   (list.length?list.map(x=>`<div class="gprow"><span><b>${esc(lbl(x.d))}: ${x.open?"Open "+t12h(x.from)+" to "+t12h(x.to):"Closed"}</b><small>${x.why?esc(x.why)+" · ":""}${nrm(x.d)}</small></span><button class="btn sec" data-wsdel="${x.d}" aria-label="Remove ${esc(lbl(x.d))}">Remove</button></div>`).join(""):`<p class="trial">No special days. Every day follows the normal week.</p>`)+
   `<div class="pqrow" style="gap:10px;flex-wrap:wrap;align-items:flex-end;margin:6px 0 12px">
     <div class="fld" style="margin:0;min-width:150px"><label for="wSdD">Date</label><input id="wSdD" type="date" min="${t}"></div>
     <div class="fld" style="margin:0"><label for="wSdO">That day we're</label><select id="wSdO"><option value="1">Open</option><option value="0">Closed</option></select></div>
     <div class="fld" style="margin:0;width:110px"><label for="wSdF">From</label><input id="wSdF" type="time" step="900"></div>
     <div class="fld" style="margin:0;width:110px"><label for="wSdT">Until</label><input id="wSdT" type="time" step="900"></div>
     <div class="fld" style="margin:0;flex:1;min-width:160px"><label for="wSdW">Reason (optional, shown on the website)</label><input id="wSdW" maxlength="60" placeholder="Christmas Eve"></div>
     <button class="btn pri" data-wsadd>+ Add day</button></div>
   <p class="trial" style="margin-top:-6px">Open with no times = that weekday's normal hours (4:30pm to 9pm on a normally closed day). Adding or removing a day saves straight away.</p>`}
// add / remove a special day: saves the whole form, as Save changes does
function spDayAdd(){const v=id=>(($(id)||{}).value||"").trim(),d=v("wSdD"),open=v("wSdO")==="1";let f=v("wSdF"),t=v("wSdT");
  if(!/^\d{4}-\d\d-\d\d$/.test(d)){toast("Pick the date first");return}
  if(d<ukDay()){toast("That date has passed");return}
  if(open&&(f||t)){if(!spHm(f)||!spHm(t)){toast("Give both times, or leave both empty for the normal hours");return}if(t<=f){toast("The Until time must be after the From time");return}}
  if(open&&!f){const h=WEEK_HOURS[new Date(d+"T12:00:00").getDay()]||["16:30","21:00"];f=h[0];t=h[1]}
  const F=siteForm();F.days=cleanSpDays([{d,open,from:f,to:t,why:v("wSdW")},...F.days.filter(x=>x.d!==d)]);saveSite(F)}
function spDayDel(d){const F=siteForm();F.days=F.days.filter(x=>x.d!==d);saveSite(F)}
// 🎟 Online bookings by date (v118): for a busy day (Christmas) the manager either switches online bookings off for that
// date, or says how many more 2-, 4- and 6-seaters to give online (v119; blank = no limit for that size). Kept in
// settings/web as bk:[{d,off,t2,t4,t6,at}]: each counts from the moment it was set (at), and every website or app booking
// for 1-2, 3-4 or 5-6 people placed after that uses one of its size up. (v118's single "left" still works.) The database
// checks it on every booking (supabase/web-bookings.sql, t57_bk_day), and the website shows the day as "full: please call".
// Phone bookings aren't limited by it: staff keep adding those on the floor plan as normal.
// v122: no:["19:00","19:30"] = booking times closed online that day (tapped on the till), whatever the party size.
function cleanBkDays(a){const seen=new Set(),out=[];
  (Array.isArray(a)?a:[]).forEach(x=>{if(!x||typeof x!=="object")return;const d=typeof x.d==="string"&&/^\d{4}-\d\d-\d\d$/.test(x.d)?x.d:"";
    if(!d||seen.has(d))return;seen.add(d);const num=v=>v===""||v==null||!isFinite(+v)?null:Math.max(0,Math.min(999,Math.floor(+v)));
    if(x.off){out.push({d,off:true,at:+x.at||0});return}
    const e={d,off:false,at:+x.at||0};["left","t2","t4","t6"].forEach(k=>{const v=num(x[k]);if(v!=null)e[k]=v});
    const no=[...new Set((Array.isArray(x.no)?x.no:[]).filter(t=>typeof t==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t)))].sort();if(no.length)e.no=no;
    out.push(e)});
  return out.sort((a,b)=>a.d<b.d?-1:1).slice(0,60)}
// how many online bookings have been taken since the limit was set, and how many bookings are on that day's floor plan
let bkDayInfo={};
async function loadBkDayInfo(list){if(!db)return;
  await Promise.all(list.map(async x=>{const k=x.d+":"+x.at;let used=null,plan=null,web=null;
    try{const sn=await db.collection("webbook").where("date","==",x.d).get();const L=sn.docs.map(r=>r.data()||{}).filter(b=>b.status==="placed"&&(+b.at||0)>=x.at);
      const z=a=>L.filter(b=>{const n=+b.size||0;return n>=a&&n<=a+1}).length;used={left:L.length,t2:z(1),t4:z(3),t6:z(5)}}catch(_){}
    try{const st=await loadDay(x.d);const L=[...Object.values(st.bookings||{}),...Object.values(st.later||{})].filter(b=>b&&typeof b==="object"&&!["cancelled","noshow"].includes(b.status));
      plan=L.length;web=L.filter(b=>b.web).length}catch(_){}
    bkDayInfo[k]={used,plan,web}}));
  list.forEach(x=>{const el=$("wBk-"+x.d);if(el)el.innerHTML=bkDayLine(x)})}
function bkDayLine(x){const i=bkDayInfo[x.d+":"+x.at]||{};
  const fp=i.plan==null?"":`On the floor plan: ${i.plan} booking${i.plan===1?"":"s"}${i.web?` (${i.web} online)`:""}`;
  if(x.off)return `Customers are asked to call. ${fp}`;
  const set=x.at?" since "+new Date(x.at).toLocaleString("en-GB",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}):"";
  const now=i.used==null?"":`${i.used.left} taken online${set}. `;
  return now+fp}
function bkDaysHtml(w){const t=ukDay(),list=w.bk.filter(x=>x.d>=t);
  const lbl=k=>new Date(k+"T12:00:00").toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short",year:k.slice(0,4)===t.slice(0,4)?undefined:"numeric"});
  const SZ=[["t2","2-seaters"],["t4","4-seaters"],["t6","6-seaters"],["left","Any size"]];
  const head=x=>{if(x.off)return "⛔ Online bookings OFF";const i=bkDayInfo[x.d+":"+x.at],u=i&&i.used;
    const parts=SZ.filter(([k])=>x[k]!=null).map(([k,l])=>{const n=u?Math.max(0,x[k]-u[k]):null;return n==null?`${l}: ${x[k]}`:n===0?`${l}: 🔴 none left`:`${l}: 🟢 ${n} of ${x[k]} left`});
    if(x.no&&x.no.length)parts.push("⏰ Closed online at "+x.no.map(t12h).join(", "));
    return parts.length?parts.join(" · "):"No limit set"};
  setTimeout(()=>{const di=$("wBkD");if(di)di.onchange=()=>bkTimesFill(w)},0);
  setTimeout(()=>loadBkDayInfo(list).then(()=>{if(xKind==="site"&&$("wBkList"))$("wBkList").innerHTML=bkRows()}),0);
  const bkRows=()=>list.map(x=>`<div class="gprow"><span><b>${esc(lbl(x.d))}: ${head(x)}</b><small id="wBk-${x.d}">${bkDayLine(x)}</small></span><button class="btn sec" data-wbkdel="${x.d}" aria-label="Remove ${esc(lbl(x.d))}">Remove</button></div>`).join("");
  return `<div class="gl-title"><span>🎟 Online bookings by date</span><em>${list.length||"None"}</em></div>
   <p class="trial">For a busy day like Christmas: pick the date, then either switch online bookings off for that day, or type how many 2-, 4- and 6-seater tables are left to give online (e.g. 0, 0 and 3 = only parties of 5 or 6, and only 3 of them). Leave a box empty for no limit on that size. When a size is used up (or it's off), the website and the app show it as full and ask customers to call. Phone bookings aren't affected. Online bookings already made stay as they are.</p>`+
   (list.length?`<div id="wBkList">${bkRows()}</div>`:`<p class="trial">No limits. Online bookings take any free table on the floor plan.</p>`)+
   `<div class="pqrow" style="gap:10px;flex-wrap:wrap;align-items:flex-end;margin:6px 0 12px">
     <div class="fld" style="margin:0;min-width:150px"><label for="wBkD">Date</label><input id="wBkD" type="date" min="${t}"></div>
     <div class="fld" style="margin:0;min-width:150px"><label for="wBkO">Online bookings that day</label><select id="wBkO" onchange="document.getElementById('wBkNw').style.display=this.value==='1'?'none':'flex';document.getElementById('wBkTw').style.display=this.value==='1'?'none':''"><option value="0">Limit by table size</option><option value="1">Switch off</option></select></div>
     <div id="wBkNw" style="display:flex;gap:10px;flex-wrap:wrap">${[["2","2-seaters left","1-2 ppl"],["4","4-seaters left","3-4 ppl"],["6","6-seaters left","5-6 ppl"]].map(([k,l,p])=>`<div class="fld" style="margin:0;width:120px"><label for="wBkN${k}">${l}</label><input id="wBkN${k}" type="number" min="0" max="999" inputmode="numeric" placeholder="${p}"></div>`).join("")}</div>
     <button class="btn pri" data-wbkadd>Save for that day</button></div>
   <div id="wBkTw" style="margin:-4px 0 10px"><small style="display:block;opacity:.8;margin-bottom:4px">⏰ Close times online (optional): pick the date, then tap each booking time to close. Closed times are red.</small><div id="wBkT" class="pqrow" style="gap:6px;flex-wrap:wrap"></div></div>
   <p class="trial" style="margin-top:-6px">Saving a date again starts a fresh count from now. 0 = none online. Leave the table boxes empty to only close times. Parties of 7 or more always come as an enquiry. Saves straight away.</p>`}
// ⏰ the booking times for the picked date (every 30 minutes, from opening until 1h30 before closing, as on the website),
// ticked when they're already closed for that date; the boxes show that date's saved limits so it can be changed
function bkTimesFill(w){const d=(($("wBkD")||{}).value||"").trim(),el=$("wBkT");if(!el)return;
  if(!/^\d{4}-\d\d-\d\d$/.test(d)){el.innerHTML="";return}
  const h=hoursOnDay(d),x=(w.bk||[]).find(y=>y.d===d)||{};
  if(x.d&&!x.off)["2","4","6"].forEach(k=>{const i=$("wBkN"+k);if(i)i.value=x["t"+k]!=null?x["t"+k]:""});
  if(!h){el.innerHTML=`<small style="opacity:.8">Closed that day (opening hours).</small>`;return}
  const mm=t=>+t.slice(0,2)*60+ +t.slice(3),hm=m=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
  const ts=[];for(let m=mm(h[0]);m<=Math.max(mm(h[0]),mm(h[1])-90);m+=30)ts.push(hm(m));
  const no=x.no||[];
  el.innerHTML=ts.map(t=>`<button type="button" class="btn ${no.includes(t)?"pri":"sec"}" data-wbkt="${t}" aria-pressed="${no.includes(t)}" style="min-width:76px${no.includes(t)?";background:#B0432B;border-color:#B0432B":""}">${no.includes(t)?"✕ ":""}${t12h(t)}</button>`).join("")}
function bkDayAdd(){const v=id=>(($(id)||{}).value||"").trim(),d=v("wBkD"),off=v("wBkO")==="1",n2=v("wBkN2"),n4=v("wBkN4"),n6=v("wBkN6");
  const no=[...document.querySelectorAll('#wBkT [data-wbkt][aria-pressed="true"]')].map(b=>b.dataset.wbkt);
  if(!/^\d{4}-\d\d-\d\d$/.test(d)){toast("Pick the date first");return}
  if(d<ukDay()){toast("That date has passed");return}
  const ok=x=>x===""||/^\d{1,3}$/.test(x);
  if(!off&&(!ok(n2)||!ok(n4)||!ok(n6))){toast("Use whole numbers for the tables left (0 = none online)");return}
  if(!off&&n2===""&&n4===""&&n6===""&&!no.length){toast("Type how many 2-, 4- or 6-seaters are left, tap the times to close, or choose Switch off");return}
  const F=siteForm();F.bk=cleanBkDays([off?{d,off,at:Date.now()}:{d,off,t2:n2,t4:n4,t6:n6,no,at:Date.now()},...F.bk.filter(x=>x.d!==d)]);saveSite(F)}
function bkDayDel(d){const F=siteForm();F.bk=F.bk.filter(x=>x.d!==d);saveSite(F)}
// 👥 Visitors: how many different people opened the website each day (not the owner's own devices). The order service
// counts them without cookies and keeps one number per day in webstats/days, plus totals per day (below) (see supabase/web-visits.sql).
let webStats={},webStatsUnsub=null;
const ukDay=()=>new Date().toLocaleDateString("en-CA",{timeZone:"Europe/London"});
// calendar days (midnight to midnight), not the till's business day that runs to 5am
const visitDay=k=>{const t=ukDay();return k===t?"Today":k===addDays(t,-1)?"Yesterday":new Date(k+"T12:00:00").toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short"})};
// More detail (v98): per day, webstats/x-YYYY-MM-DD holds counts of different visitors by rough town (c), how they found
// the website (s), phone or computer (v), and how many looked at each page (p). Read for the period picked here.
let webX={},webPer=7;
const paintVisits=()=>{const v=$("wVisits");if(v&&xKind==="site")v.innerHTML=visitorsHtml()};
async function loadWebX(fresh){if(!db)return;const t=ukDay(),ks=[...Array(webPer)].map((_,i)=>addDays(t,-i));
  await Promise.all(ks.filter(k=>!(k in webX)||(fresh&&k===t)).map(async k=>{try{const sn=await db.doc("webstats/x-"+k).get();webX[k]=sn.exists?sn.data()||{}:{}}catch(_){}}));paintVisits()}
function visitDetailHtml(){const t=ukDay(),ks=[...Array(webPer)].map((_,i)=>addDays(t,-i)),tot={c:{},s:{},v:{},p:{}};
  ks.forEach(k=>{const x=webX[k]||{};Object.keys(tot).forEach(kind=>{const m=x[kind]&&typeof x[kind]==="object"?x[kind]:{};Object.entries(m).forEach(([n,v])=>{v=Math.max(0,+v||0);if(v)tot[kind][n]=(tot[kind][n]||0)+v})})});
  const box=(title,kind,note,top)=>{let r=Object.entries(tot[kind]).sort((a,b)=>b[1]-a[1]);const all=r.reduce((a,x)=>a+x[1],0);
    if(r.length>top){const rest=r.slice(top-1).reduce((a,x)=>a+x[1],0);r=r.slice(0,top-1).concat([["Everywhere else",rest]])}
    const max=Math.max(1,...r.map(x=>x[1]));
    return `<div style="flex:1;min-width:260px;border:1px solid var(--parch2);border-radius:12px;padding:8px 12px"><b>${title}</b>`+
      (r.length?r.map(([n,v])=>`<div style="display:flex;align-items:center;gap:8px;margin:4px 0;font-size:14px"><span style="width:44%;flex:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(n)}</span><span style="flex:1;height:10px;background:var(--parch2);border-radius:5px;overflow:hidden"><i style="display:block;height:100%;width:${Math.round(v/max*100)}%;background:var(--wine,#B0432B)"></i></span><b style="width:64px;text-align:right;flex:none">${v} <small style="opacity:.6;font-weight:400">${Math.round(v/Math.max(1,all)*100)}%</small></b></div>`).join(""):`<p class="trial" style="margin:6px 0">Nothing yet for these days.</p>`)+
      (note?`<small style="display:block;opacity:.7;margin-top:4px">${note}</small>`:"")+`</div>`};
  return `<div class="pqrow" style="gap:8px;flex-wrap:wrap;align-items:center;margin:14px 0 8px"><b style="margin-right:4px">More detail:</b>`+
    [[1,"Today"],[7,"Last 7 days"],[30,"Last 30 days"]].map(([n,l])=>`<button class="btn ${webPer===n?"pri":"sec"}" data-wper="${n}">${l}</button>`).join("")+`</div>`+
    `<div class="pqrow" style="gap:10px;flex-wrap:wrap;align-items:stretch">`+
    box("📍 Where they are","c","Rough town from their internet connection. Phones on 4G/5G often show a bigger town nearby, such as Manchester or Leeds.",8)+
    box("🔎 How they found the website","s","Direct = typed the address, a bookmark, or an app that doesn't say. Add ?utm_source=instagram (or flyer, qr…) to links you share to see them here.",8)+
    box("📄 Pages they looked at","p","Each person counted once per page per day.",8)+
    box("📱 Phone or computer","v","",4)+`</div>`}
function visitorsHtml(){const d=webStats&&typeof webStats==="object"?webStats:{},t=ukDay(),n=k=>Math.max(0,+d[k]||0);
  const keys=Object.keys(d).filter(k=>/^\d{4}-\d\d-\d\d$/.test(k)).sort();
  const head=`<div class="gl-title"><span>👥 Visitors (different people each day)</span><em>Today: ${n(t)}</em></div>`;
  const tip=`<p class="trial">Your own visits: open <b>trattoria57.co.uk/?notme</b> once on each of your phones and computers (or tap the button below on this one) and they won't be counted. Each person is counted once a day, however many pages they open. No cookies, and nobody's details or internet addresses are kept: just totals.</p>`;
  if(!keys.length)return head+`<p class="trial">No visitors counted yet. Counting starts once it's switched on; numbers show here from then.</p>`+tip+`<button class="btn sec" data-wnotme style="margin:4px 0 12px">🙈 Don't count this device</button>`;
  const days=[...Array(14)].map((_,i)=>addDays(t,-i)),first=keys[0];
  const sum=m=>[...Array(m)].reduce((a,_,i)=>a+n(addDays(t,-i)),0),max=Math.max(1,...days.map(n));
  const wk=sum(7),wkDays=Math.min(7,[...Array(7)].filter((_,i)=>addDays(t,-i)>=first).length)||1;
  const bars=days.filter(k=>k>=first).map(k=>`<div style="display:flex;align-items:center;gap:10px;margin:3px 0"><span style="width:110px;flex:none;font-size:14px">${esc(visitDay(k))}</span><span style="flex:1;height:14px;background:var(--parch2);border-radius:7px;overflow:hidden"><i style="display:block;height:100%;width:${Math.round(n(k)/max*100)}%;background:var(--wine,#B0432B)"></i></span><b style="width:42px;text-align:right;flex:none">${n(k)}</b></div>`).join("");
  return head+`<div class="pqrow" style="gap:10px;flex-wrap:wrap;margin:6px 0 10px">`+
    [["Today",n(t)],["Yesterday",n(addDays(t,-1))],["Average a day (last 7 days)",Math.round(wk/wkDays)],["Last 30 days, added up",sum(30)]].map(([l,v])=>`<div style="flex:1;min-width:120px;border:1px solid var(--parch2);border-radius:12px;padding:8px 12px"><small style="display:block;opacity:.75">${l}</small><b style="font-size:24px">${v}</b></div>`).join("")+
    `</div>`+bars+visitDetailHtml()+tip+`<button class="btn sec" data-wnotme style="margin:4px 0 12px">🙈 Don't count this device</button>`}
function webPicPick(f){if(!f)return;const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{const k=Math.min(1,1200/Math.max(im.width,im.height)),c=document.createElement("canvas");
  c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);c.getContext("2d").drawImage(im,0,0,c.width,c.height);let q=.82,d=c.toDataURL("image/jpeg",q);
  while(d.length>600000&&q>.4){q-=.1;d=c.toDataURL("image/jpeg",q)}webPicNew=d;webPicDel=false;const f2=siteForm();webDoc=f2;renderSiteMgr();toast("Picture added: tap Save changes")};
  im.onerror=()=>toast("That file isn't a picture we can use");im.src=r.result};r.readAsDataURL(f)}
function openSiteMgr(){webPicNew="";webPicDel=false;if(webUnsub){try{webUnsub()}catch(_){}webUnsub=null}
  if(db)webUnsub=db.doc("settings/web").onSnapshot(sn=>{if(sn.metadata.hasPendingWrites)return;webDoc=cleanWeb(sn.exists?sn.data():{});renderSiteMgr()},()=>{});
  webDoc=webDoc||cleanWeb({});
  if(webStatsUnsub){try{webStatsUnsub()}catch(_){}webStatsUnsub=null}
  if(db)webStatsUnsub=db.doc("webstats/days").onSnapshot(sn=>{if(xKind!=="site"&&webStatsUnsub){try{webStatsUnsub()}catch(_){}webStatsUnsub=null;return}webStats=(sn.exists&&sn.data().d)||{};paintVisits();loadWebX(true)},()=>{});
  openX("site","🌐 Website manager","Everything on trattoria57.co.uk that changes day to day. Saved changes show the next time someone opens the website",e=>{
    const g=e.target.closest("[data-wgo]");if(g){const k=g.dataset.wgo;closeX();({menu:openMenuEd,deals:openDealsEd,app:openAppMgr,orders:openWebOrders,tk:()=>settingsAt("sTk")})[k]();return}
    if(e.target.closest("[data-wsave]")){saveSite(siteForm());return}
    if(e.target.closest("[data-wsadd]")){spDayAdd();return}
    const sd=e.target.closest("[data-wsdel]");if(sd){spDayDel(sd.dataset.wsdel);return}
    if(e.target.closest("[data-wbkadd]")){bkDayAdd();return}
    const bt=e.target.closest("[data-wbkt]");if(bt){const on=bt.getAttribute("aria-pressed")!=="true";bt.setAttribute("aria-pressed",on);bt.className="btn "+(on?"pri":"sec");
      bt.style.background=on?"#B0432B":"";bt.style.borderColor=on?"#B0432B":"";bt.textContent=(on?"✕ ":"")+t12h(bt.dataset.wbkt);return}
    const bd=e.target.closest("[data-wbkdel]");if(bd){bkDayDel(bd.dataset.wbkdel);return}
    if(e.target.closest("[data-wpush]")){sendSitePush();return}
    if(e.target.closest("[data-woff]")){const f=siteForm();f.notice.on=false;saveSite(f);return}
    if(e.target.closest("[data-wpic]")){$("wPicF").click();return}
    if(e.target.closest("[data-wpicdel]")){webPicNew="";webPicDel=true;const f=siteForm();webDoc=f;renderSiteMgr();return}
    if(e.target.closest("[data-wpopoff]")){const f=siteForm();f.pop.on=false;saveSite(f);return}
    const wp=e.target.closest("[data-wper]");if(wp){webPer=+wp.dataset.wper||7;paintVisits();loadWebX(false);return}
    if(e.target.closest("[data-wnotme]")){try{window.open("https://trattoria57.co.uk/?notme","_blank","noopener")}catch(_){}return}
    if(e.target.closest("[data-wview]")){try{window.open("https://trattoria57.co.uk/?v="+Date.now(),"_blank","noopener")}catch(_){}return}
  });renderSiteMgr()}
// the form as typed now (unsaved text included)
function siteForm(){const f=cleanWeb(webDoc),v=id=>(($(id)||{}).value||"").trim();if(!$("wNotOn"))return f;
  f.notice={on:$("wNotOn").checked,text:str(v("wNotX"),160),from:v("wNotF"),until:v("wNotU"),link:v("wNotL")};
  ["tagline","intro","offerLine","offerFine","menuNote","hoursNote","bookNote","aboutTitle","about"].forEach(k=>{f[k]=v("w_"+k)});
  f.tiles=[0,1,2,3].map(i=>({t:v("wTt"+i),p:v("wTp"+i)}));
  if($("wPopOn"))f.pop=cleanPop({on:$("wPopOn").checked,title:v("wPopT"),text:v("wPopX"),price:v("wPopP"),btn:v("wPopB"),link:v("wPopL"),from:v("wPopF"),until:v("wPopU"),freq:v("wPopQ"),v:f.pop.v});
  if($("wLkIg"))f.links=cleanWebLinks({ig:v("wLkIg"),fb:v("wLkFb"),ta:v("wLkTa"),maps:v("wLkMaps")});
  return cleanWeb(f)}
async function saveSite(d){if(readOnly){toast("View only");return}if(!db){toast("Not connected — try again");return}
  if(d.notice.on&&!d.notice.text){toast("Write the notice first, or untick it");return}
  if(d.notice.from&&d.notice.until&&d.notice.until<d.notice.from){toast("The notice's Until date is before its From date");return}
  if(d.pop.on&&!d.pop.title){toast("Give the pop-up offer a title, or untick it");return}
  if(d.pop.from&&d.pop.until&&d.pop.until<d.pop.from){toast("The pop-up's Until date is before its From date");return}
  const bad=Object.entries(d.links).find(([k,u])=>{const t=(($({ig:"wLkIg",fb:"wLkFb",ta:"wLkTa",maps:"wLkMaps"}[k])||{}).value||"").trim();return t&&!u});
  if(bad){toast("Links must be full web addresses starting https://");return}
  if(webPicNew){const pv=Date.now();try{await db.doc("settings/webpic").set({pic:webPicNew,v:pv})}catch(e){toast("Couldn't save the picture — try a smaller one");return}d.pop.v=pv;webPicNew=""}
  else if(webPicDel){d.pop.v=0;webPicDel=false}
  d=cleanWeb(d);d.days=d.days.filter(x=>x.d>=ukDay());d.bk=d.bk.filter(x=>x.d>=ukDay());d={...d,updatedAt:Date.now(),by:str((typeof myName==="function"?myName():"")||"Manager",40)};webDoc=d;
  try{await db.doc("settings/web").set(d);toast("Saved: on the website now")}catch(e){toast("Couldn't save — try again");return}renderSiteMgr()}
// the notice, sent to the customer app as well (same route as the App manager's "Send a notification")
function sendSitePush(){const b=str((($("wNotX")||{}).value||"").trim(),180);
  if(!b){toast("Write the notice first");return}if(TRAIN){toast("Training: nothing was sent");return}if(!db){toast("Not connected — try again");return}
  ask("Send this notice to everyone with the app?",b+"\n\nIt goes to every phone that allows notifications from Trattoria 57. This can't be undone.",async()=>{
    try{await (db.base||db).doc("pushout/"+uid()).set({title:"Trattoria 57",body:b,at:Date.now(),by:(typeof myName==="function"?myName():"")||"Manager"});toast("📣 Sent to app users")}catch(e){toast("Couldn't send — try again")}})}
function webNoticeState(n){if(!n.on)return "Off";const t=new Date().toLocaleDateString("en-CA",{timeZone:"Europe/London"});
  if(n.from&&n.from>t)return "Starts "+dayLabel(n.from);if(n.until&&n.until<t)return "Finished (its Until date has passed)";return "Showing now"+(n.until?" until "+dayLabel(n.until):"")}
function popState(p){if(!p.on)return "Off";const t=new Date().toLocaleDateString("en-CA",{timeZone:"Europe/London"});
  if(p.from&&p.from>t)return "Starts "+dayLabel(p.from);if(p.until&&p.until<t)return "Finished (its Until date has passed)";return "Showing now"+(p.until?" until "+dayLabel(p.until):"")}
function webPopHtml(P,fld){const pic=webPicNew||(!webPicDel&&P.v?WEB_FN+"?a=pic&v="+P.v:"");
  return `<div class="gl-title"><span>🎁 Pop-up offer (when someone opens the website)</span><em>${esc(popState(P))}</em></div>
   <p class="trial">A box over the page with a picture, title, description and price, e.g. a Christmas menu or a deal of the week. Customers close it with ✕.</p>
   <label class="gprow" style="justify-content:flex-start;gap:14px"><input type="checkbox" id="wPopOn" ${P.on?"checked":""} style="width:22px;height:22px;flex:none"> <span><b>Show the pop-up on the website</b><small>Untick and save to take it off</small></span></label>
   <div style="display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap;margin:8px 0">
     <div style="width:180px;flex:none">${pic?`<img src="${esc(pic)}" alt="Pop-up picture" style="width:180px;height:135px;object-fit:cover;border-radius:10px;display:block">`:`<div style="width:180px;height:135px;border-radius:10px;border:2px dashed var(--parch2);display:grid;place-items:center;text-align:center;font-size:13px;opacity:.7">No picture<br>(optional)</div>`}
       <input type="file" id="wPicF" accept="image/*" hidden><div class="pqrow" style="gap:6px;margin-top:6px"><button class="btn sec" data-wpic>📷 ${pic?"Change":"Add a picture"}</button>${pic?`<button class="btn sec" data-wpicdel aria-label="Remove the picture">Remove</button>`:""}</div></div>
     <div style="flex:1;min-width:220px">`+fld("wPopT","Title",P.title,60,false,"Christmas Menu")+fld("wPopP","Price (optional, as it should show)",P.price,20,false,"£29.95 per person")+`</div></div>`+
   fld("wPopX","Description",P.text,300,true,"Three courses with a glass of Prosecco, 1 to 24 December. Book now, tables are going fast.")+
   `<div class="pqrow" style="gap:10px;flex-wrap:wrap">`+fld("wPopB","Button text (optional)",P.btn,30,false,"Book a table")+
   `<div class="fld" style="flex:1;margin:8px 0"><label for="wPopL">Button goes to</label><select id="wPopL">${WEB_LINKS.map(([k,t])=>`<option value="${k}" ${P.link===k?"selected":""}>${t}</option>`).join("")}</select></div></div>`+
   `<div class="pqrow" style="gap:10px"><div class="fld" style="flex:1;margin:8px 0"><label for="wPopF">Show from (optional)</label><input id="wPopF" type="date" value="${esc(P.from)}"></div><div class="fld" style="flex:1;margin:8px 0"><label for="wPopU">Until (optional, comes off by itself after)</label><input id="wPopU" type="date" value="${esc(P.until)}"></div></div>`+
   `<div class="fld" style="margin:8px 0"><label for="wPopQ">How often each customer sees it</label><select id="wPopQ">${POP_FREQ.map(([k,t])=>`<option value="${k}" ${P.freq===k?"selected":""}>${t}</option>`).join("")}</select></div>`+
   (P.on?`<button class="btn sec" data-wpopoff style="margin:4px 0 12px">Take the pop-up off now</button>`:"")}
function renderSiteMgr(){if(xKind!=="site")return;const w=cleanWeb(webDoc),N=w.notice;
  const fld=(id,label,val,max,area,ph)=>`<div class="fld" style="margin:8px 0"><label for="${id}">${label}</label>${area?`<textarea id="${id}" maxlength="${max}" rows="3" placeholder="${esc(ph||"")}">${esc(val)}</textarea>`:`<input id="${id}" maxlength="${max}" value="${esc(val)}" placeholder="${esc(ph||"")}">`}</div>`;
  const row=(go,ic,t,sub)=>`<button class="gprow gbtn" data-wgo="${go}"><span><b>${ic} ${t}</b><small>${sub}</small></span><span class="chev">›</span></button>`;
  const std=k=>"Standard: "+WEB_STD[k];
  $("xBody").innerHTML=
    `<div id="wVisits">${visitorsHtml()}</div>`+
    bkDaysHtml(w)+
    spDaysHtml(w)+
    `<p class="trial">Change the words on the website here. Leave a box empty to keep the standard wording (shown in grey). Tap <b>Save changes</b> at the bottom: the website shows it the next time it's opened.</p>`+
    `<div class="gl-title"><span>📢 Notice bar (top of the website)</span><em>${esc(webNoticeState(N))}</em></div>
     <p class="trial">A coloured strip across the top of every visit. For closures, holiday hours, events or news.</p>
     <label class="gprow" style="justify-content:flex-start;gap:14px"><input type="checkbox" id="wNotOn" ${N.on?"checked":""} style="width:22px;height:22px;flex:none"> <span><b>Show the notice on the website</b><small>Untick and save to take it off</small></span></label>`+
    fld("wNotX","Notice",N.text,160,true,"Closed Christmas Day and Boxing Day. Open again Saturday 27th from 4pm.")+
    `<div class="pqrow" style="gap:10px"><div class="fld" style="flex:1;margin:8px 0"><label for="wNotF">Show from (optional)</label><input id="wNotF" type="date" value="${esc(N.from)}"></div><div class="fld" style="flex:1;margin:8px 0"><label for="wNotU">Until (optional, comes off by itself after)</label><input id="wNotU" type="date" value="${esc(N.until)}"></div></div>`+
    `<div class="fld" style="margin:8px 0"><label for="wNotL">Tapping the notice goes to</label><select id="wNotL">${WEB_LINKS.map(([k,t])=>`<option value="${k}" ${N.link===k?"selected":""}>${t}</option>`).join("")}</select></div>`+
    `<div class="pqrow" style="gap:8px;margin:4px 0 12px;flex-wrap:wrap"><button class="btn sec" data-wpush>📣 Also send it to app users</button>${N.on?`<button class="btn sec" data-woff>Take the notice off now</button>`:""}</div>`+
    webPopHtml(w.pop,fld)+
    `<div class="gl-title"><span>🏠 Home page: top</span></div>`+
    fld("w_tagline","Tagline under the logo (at Christmas and Valentine's the seasonal greeting shows instead)",w.tagline,40,false,WEB_STD.tagline)+
    fld("w_intro","Welcome text under the logo",w.intro,300,true,WEB_STD.intro)+
    `<div class="gl-title"><span>🍕 Home page: takeaway offer banner</span></div><p class="trial">The % comes from Settings (now ${settings.tkPct}% off).</p>`+
    fld("w_offerLine","Line under the %",w.offerLine,60,false,WEB_STD.offerLine)+fld("w_offerFine","Small print",w.offerFine,100,false,WEB_STD.offerFine)+
    `<div class="gl-title"><span>📝 Notes on the other pages</span></div>`+
    fld("w_menuNote","Menu page: note under the menu",w.menuNote,200,true,WEB_STD.menuNote)+
    fld("w_hoursNote","Book a table and Find us pages: note above the opening hours (blank = none)",w.hoursNote,200,true,"Christmas Eve: open 12 noon to 8pm.")+
    fld("w_bookNote","Book a table page: note above the booking form (blank = none)",w.bookNote,200,true,"Saturdays in December are nearly full: book early or call us.")+
    `<div class="gl-title"><span>📖 About us page</span></div>`+
    fld("w_aboutTitle","Heading",w.aboutTitle,80,false,WEB_STD.aboutTitle)+fld("w_about","Text (blank line between paragraphs)",w.about,2000,true,WEB_STD.about)+
    w.tiles.map((t,i)=>`<div style="border-top:1px dashed var(--parch2);padding-top:6px">`+fld("wTt"+i,"About us box "+(i+1)+" heading",t.t,30,false,WEB_STD.tiles[i][0])+fld("wTp"+i,"About us box "+(i+1)+" text",t.p,260,true,WEB_STD.tiles[i][1])+`</div>`).join("")+
    `<div class="gl-title"><span>🔗 Find us page and footer buttons</span></div><p class="trial">Full web addresses (https://…). Blank = the standard link; Facebook shows only when it has a link.</p>`+
    fld("wLkMaps","Google Maps",w.links.maps,300,false,"https://maps.app.goo.gl/sYsLiAabsE6TCct89")+fld("wLkIg","Instagram",w.links.ig,300,false,"https://www.instagram.com/trattoria_57/")+
    fld("wLkTa","Tripadvisor",w.links.ta,300,false,"https://www.tripadvisor.co.uk/Restaurant_Review-…")+fld("wLkFb","Facebook (blank = no Facebook button)",w.links.fb,300,false,"https://www.facebook.com/…")+
    `<div class="gl-title"><span>🔗 Already on the website by themselves</span></div>`+
    row("menu","✏️","Menu, prices & today's specials","Changes show on the website by themselves")+row("deals","🏷","Deals & offers","Shown on the website as \"in the restaurant\"")+`<p class="trial">📄 The download PDF menu on the Menu page updates itself from the till menu every hour.</p>`+
    row("orders","🛒","Website takeaway orders","Switch online orders on or off, and the collection times")+row("app","📱","App manager","Seasonal look (website too), app banner and app notifications")+
    `<p class="trial">The normal weekly opening hours, colours and new sections are bigger changes: use ✉️ Request a bigger change in the App manager.${w.updatedAt?" Last saved "+new Date(w.updatedAt).toLocaleString("en-GB",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})+(w.by?" by "+esc(w.by):"")+".":""}</p>`;
  $("xFoot").innerHTML=`<button class="btn sec" data-xdone>Close</button><button class="btn sec" data-wview>👀 Open the website</button><button class="btn pri" data-wsave>Save changes</button>`;
  const pf=$("wPicF");if(pf)pf.onchange=()=>{webPicPick(pf.files&&pf.files[0]);pf.value=""}}

// Guests sheet (Staff → Guests): birthdays coming up, search, edit
let gq="",gEdit=null;
function openGuests(){gq="";gEdit=null;openX("guests","Guests","Profiles build up automatically from bookings, paid bills and website takeaways",e=>{
  const ed=e.target.closest("[data-gedit]");if(ed){gEdit=ed.dataset.gedit;renderGuests();return}
  if(e.target.closest("[data-gnew]")){gEdit="new";renderGuests();return}
  if(e.target.closest("[data-gback]")){gEdit=null;renderGuests();return}
  if(e.target.closest("[data-gsent]")){const k=e.target.closest("[data-gsent]").dataset.gsent;const P=guestStore.docs[k];if(P)upsertGuest(P.phone,{bdaySent:new Date().getFullYear()});return}
  if(e.target.closest("[data-gsave]")){saveGuestForm();return}
  if(e.target.closest("[data-gdel]")){const k=gEdit;ask("Delete this guest profile?","Their visit history on old bookings stays.",async()=>{await guestStore.del(k);gEdit=null;renderGuests()})}
});renderGuests()}
function bdayMsg(P){const first=(P.name||"").split(" ")[0]||"there";return `Happy birthday ${first}! 🎂 From all of us at Trattoria 57. Pop in this week and the dessert's on us. Book: 01282 816554`}
function renderGuests(){
  if(xKind!=="guests")return;const all=Object.entries(guestStore.docs);
  if(gEdit){const k=gEdit,P=k==="new"?{}:guestStore.docs[k]||{};
    $("xBody").typingHTML=`<div class="gform"><div class="fld"><label>Name</label><input id="gfName" maxlength="60" value="${esc(P.name||"")}"></div>
      <div class="fld"><label>Phone</label><input id="gfPhone" type="tel" maxlength="30" value="${esc(P.phone||"")}"${k==="new"?"":" readonly"}></div>
      <div class="fld"><label>Birthday (dd/mm)</label><input id="gfBday" maxlength="5" inputmode="numeric" value="${esc(bdayTxt(P.bday))}"></div>
      <div class="fld"><label>Allergies (warned every visit)</label><input id="gfAlg" maxlength="120" value="${esc(P.allergy||"")}" placeholder="e.g. Nut allergy"></div>
      <div class="fld"><label>Notes &amp; preferences</label><input id="gfNotes" maxlength="200" value="${esc(P.notes||"")}" placeholder="Likes window table, Peroni drinker…"></div>
      ${P.visits?`<p class="trial">${P.visits} visits · spent ${money(P.spend||0)} · average ${money((P.spend||0)/P.visits)}${P.lastTable?" · last at "+esc(P.lastTable):""}<br>Favourites: ${esc(favs(P,5).join(", ")||"—")}</p>`:""}${taHistory(P)}</div>`;
    $("xFoot").innerHTML=`<button class="btn sec" data-gback>‹ Back</button>${k==="new"?"":`<button class="btn dng" data-gdel>Delete</button>`}<button class="btn pri" data-gsave>Save</button>`;return}
  const yr=new Date().getFullYear();
  const bd=all.filter(([k,P])=>P.bday&&daysToBday(P.bday)<=14).sort((a,b)=>daysToBday(a[1].bday)-daysToBday(b[1].bday));
  const q=gq.toLowerCase().trim(),qd=q.replace(/\D/g,"");
  const list=all.filter(([k,P])=>!q||(P.name||"").toLowerCase().includes(q)||(qd.length>=3&&k.includes(qd))).sort((a,b)=>((b[1].visits||0)+(b[1].ta||0))-((a[1].visits||0)+(a[1].ta||0))||(a[1].name||"").localeCompare(b[1].name||"")).slice(0,80);
  $("xBody").typingHTML=`<div class="gl-title"><span>🎂 Birthdays · next 2 weeks</span><em>${bd.length}</em></div>
    ${bd.length?bd.map(([k,P])=>{const n=daysToBday(P.bday),sent=P.bdaySent===yr;
      return `<div class="gprow"><span><b>${esc(P.name||P.phone)}</b><small>${esc(bdayTxt(P.bday))} · ${bdayWhen(n)}${P.visits?" · "+P.visits+" visits":""}</small></span>${sent?`<em>Texted ✓</em>`:`<a class="btn sec smsb" data-gsent="${k}" href="sms:${encodeURIComponent(P.phone)}?body=${encodeURIComponent(bdayMsg(P))}">💬 Text</a>`}</div>`}).join(""):`<p class="trial">No birthdays in the next two weeks. Add them on bookings or here.</p>`}
    <div class="gl-title" style="margin-top:14px"><span>All guests</span><em>${all.length}</em></div>
    <input id="gSearch" placeholder="Search name or phone" value="${esc(gq)}" style="width:100%;margin-bottom:8px">
    ${list.map(([k,P])=>`<button class="gprow gbtn" data-gedit="${k}"><span><b>${esc(P.name||"(no name)")}${P.allergy?' <i class="alg">⚠</i>':""}${P.bday?" 🎂":""}</b><small>${esc(P.phone||"")}${P.visits?` · ${P.visits} visit${P.visits===1?"":"s"} · ${money(P.spend||0)}`:""}${P.ta?` · 🛍 ${P.ta} takeaway${P.ta===1?"":"s"} · ${money(P.taSpend||0)}`:""}${P.last?" · last "+esc(shortDate(P.last)):""}</small></span><span class="chev">›</span></button>`).join("")||`<p class="trial">No guests yet.</p>`}`;
  $("xFoot").innerHTML=`<button class="btn sec" data-gnew>+ Add guest</button><button class="btn pri" data-xdone>Done</button>`;
  const si=$("gSearch");if(si&&document.activeElement!==si&&gq){si.focus();si.setSelectionRange(gq.length,gq.length)}}
async function saveGuestForm(){
  const ph=$("gfPhone").value.trim();if(!normPh(ph)){toast("Add a phone number");return}
  const bdRaw=$("gfBday").value.trim(),bd=parseBday(bdRaw);if(bdRaw&&!bd){toast("Birthday as dd/mm, e.g. 14/03");return}
  await upsertGuest(ph,{name:$("gfName").value.trim(),bday:bd,allergy:$("gfAlg").value.trim(),notes:$("gfNotes").value.trim()});
  toast("Guest saved");gEdit=null;renderGuests()}
$("xBody").addEventListener("input",e=>{if(xKind==="guests"&&e.target.id==="gSearch"){gq=e.target.value;renderGuests();const si=$("gSearch");si.focus();si.setSelectionRange(gq.length,gq.length)}});
$("sGuestsBtn").onclick=()=>mgrCheck(openGuests,"The guest list (phone numbers) is for managers");$("sMenuBtn").onclick=()=>mgrCheck(openMenuEd,"Editing the menu needs a manager");

