$("oBody").addEventListener("click",e=>{if(ord&&ord.openedAt&&Date.now()-ord.openedAt<400){e.stopPropagation();return}
  if(e.target.closest('[data-f="disc"]')){openDisc();return}
  if(e.target.closest('[data-f="loy"]')){openLoy();return}
  const tc=e.target.closest("[data-tab]");if(tc&&ord){tabChip(tc.dataset.tab);return}
  const rt=e.target.closest("[data-retab]");if(rt&&ord){retab(rt.dataset.retab);return}
  const tp=e.target.closest("[data-tpay]");if(tp&&ord){payTab(tp.dataset.tname,tp.dataset.tpay);return}
  const tpr=e.target.closest("[data-tprint]");if(tpr&&ord){printTab(tpr.dataset.tprint);return}
  if(e.target.closest("[data-tprintall]")&&ord){printJob(rcpPrinter(),"bill","Bill "+gname(curGroup())+" · per guest",guestSplitLines(ordTickets()),"full",...qrPair());toast("Printing one receipt with each guest's total");return}
  const ldl=e.target.closest("[data-ld]");if(ldl){openItemDisc(ldl.dataset.ld);return}
  const vd=e.target.closest("[data-void]");if(vd){const [tid,xi]=vd.dataset.void.split("|");startVoid(tid,+xi);return}
  const fr=e.target.closest("[data-fire]");if(fr){fireMains(fr.dataset.fire==="all"?ordTickets().filter(t=>t.wait&&!t.closed).map(t=>t.id):[fr.dataset.fire]);return}
  const pc=e.target.closest('[data-f="pace"]');if(pc){ord.holdMains=pc.checked;return}
  const dl=e.target.closest('[data-f="delall"],[data-delt]');if(dl){deleteOrders(dl.dataset.delt?[dl.dataset.delt]:null);return}
  const tf=e.target.closest('[data-f="repeat"],[data-f="move"],[data-f="split"]');if(tf){({repeat:repeatDrinks,move:openMove,split:openSplit})[tf.dataset.f]();return}
  if(e.target.closest('[data-f="tprint"]')){const B=billOf(ordTickets());printJob(rcpPrinter(),"bill","Bill "+(ord.pickup?"Takeaway "+ord.pno:gname(curGroup())),billLines(B),"full",...qrPair());return}
  if(e.target.closest('[data-f="rpdf"]')){const B=billOf(ordTickets());offerPdf(receiptPdf(B),`Trattoria57_Receipt_${ord.pickup?"Takeaway"+ord.pno:gname(curGroup()).replace(/[^A-Za-z0-9+]/g,"")}_${dateKey}.pdf`);return}
  const qa=e.target.closest('[data-f="qrall"]');if(qa&&ord){if(readOnly){toast("View only");return}
    (async()=>{const list=ordTickets().filter(t=>t.hold);const d=await qrApprove(list);alexaSay(list.map(t=>Object.assign({},t,{hold:false})));if(!d)toast(`Approved ${list.length} → kitchen/bar`);ticketsChanged()})();return}
  const qb=e.target.closest('[data-f="qrok"],[data-f="qrno"]');if(qb){qrDecision(qb);return}
  if(!ord)return;const c=cart();
  const pm=e.target.closest("[data-pmx]");if(pm&&ord.pop){const L=popLine();if(!L)return;const m=pm.dataset.pmx,c=cart();
    L.lid=L.lid||("l"+Date.now().toString(36)+Math.random().toString(36).slice(2,6));
    const old=c.findIndex(x=>x.of===L.lid);if(old>=0)c.splice(old,1);
    const lab=(o=>o?o[0]:mixLabel(m))(WINE_ADD.find(x=>x[1]===m));
    L.pc=L.pc.filter(x=>!/^with /.test(x));
    if(L.mx===m)L.mx="";else{L.mx=m;L.pc.unshift("with "+lab);c.splice(c.indexOf(L)+1,0,Object.assign({n:m,q:L.q,note:"for "+L.n,of:L.lid},L.g?{g:L.g}:{}))}
    L.note=popNote(L);renderOrder();return}
  const pe=e.target.closest("[data-pex]");if(pe&&ord.pop){const L=popLine();if(!L)return;const k=pe.dataset.pex,c=cart();
    L.lid=L.lid||("l"+Date.now().toString(36)+Math.random().toString(36).slice(2,6));L.ex=L.ex||{};
    if(k in L.ex){delete L.ex[k];const i=c.findIndex(x=>x.of===L.lid&&x.n===k);if(i>=0)c.splice(i,1)}
    else{L.ex[k]="";let at=c.indexOf(L)+1;while(at<c.length&&c[at].of===L.lid)at++;c.splice(at,0,Object.assign({n:k,q:L.q,note:exLineNote(L,k),of:L.lid},L.g?{g:L.g}:{}))}
    if(!Object.keys(L.ex).length)delete L.ex;L.note=popNote(L);renderOrder();
    if(L.ex&&k in L.ex&&exAsk(k))requestAnimationFrame(()=>{const i=[...$("oBody").querySelectorAll("[data-pexn]")].find(x=>x.dataset.pexn===k);if(i)try{i.focus()}catch(e){}});return}
  const px=e.target.closest("[data-pxl]");if(px&&ord.pop){const L=popLine();if(!L)return;const b=ITEMS[L.n]&&ITEMS[L.n].xl||L.n;
    if(px.dataset.pxl==="1"&&XL_ON&&ITEMS[xlName(b)]){const xi=ITEMS[xlName(b)];L.n=xlName(b);L.xa=xi.xlr?Math.round((priceOf(L.n)-priceOf(b))*100)/100:xlHalf(b)}else{L.n=b;delete L.xa}
    renderOrder();requestAnimationFrame(()=>{const i=$("oBody").querySelector("[data-pxa]");if(i)try{i.focus();i.select()}catch(e){}});return}
  if(e.target.closest("[data-pxh]")&&ord.pop){const L=popLine();if(!L||!ITEMS[L.n]||!ITEMS[L.n].xl)return;L.xa=xlHalf(ITEMS[L.n].xl);renderOrder();return}
  const dk=e.target.closest("[data-dpk]");if(dk&&ord.pop){const L=popLine();if(!L)return;const D=ITEMS[L.n]&&ITEMS[L.n].deal;if(!D)return;const i=+dk.dataset.dpk,v=dk.dataset.v,c=cart();
    L.lid=L.lid||newLid();L.dl=L.dl||{};const old=c.findIndex(x=>x.of===L.lid&&x.ds===i);if(old>=0)c.splice(old,1);
    if(ord.pop.dcus===i)ord.pop.dcus=null;
    if(!v||L.dl[i]===v)delete L.dl[i];
    else{L.dl[i]=v;const kids=new Set(c.filter(x=>x.of===L.lid&&x.lid).map(x=>x.lid));let at=c.indexOf(L)+1;   // dishes in choice order, right under the deal (each with its own extras)
      while(at<c.length&&((c[at].of===L.lid&&c[at].ds!=null&&c[at].ds<i)||kids.has(c[at].of)))at++;
      c.splice(at,0,Object.assign({n:v,q:L.q,note:D.n,cp:0,of:L.lid,ds:i,dn:D.n,pc:[],px:""},L.g?{g:L.g}:{}))}
    L.pc=L.pc||[];L.px=L.px||"";L.note=popNote(L);renderOrder();return}
  const dsb=e.target.closest("[data-dsub]");if(dsb&&ord.pop){const L=popLine();if(!L)return;const i=+dsb.dataset.dsub,v=dsb.dataset.v,k=cart().find(x=>x.of===L.lid&&x.ds===i);if(!k)return;
    const had=(k.pc||[]).includes(v),chs=CHOICES[k.n]||[];k.pc=(k.pc||[]).filter(x=>!chs.includes(x));if(!had)k.pc.push(v);k.px=k.px||"";k.note=popNote(k);renderOrder();return}
  const dcu=e.target.closest("[data-dcus]");if(dcu&&ord.pop){const i=+dcu.dataset.dcus;ord.pop.dcus=ord.pop.dcus===i?null:i;renderOrder();return}
  const dkx=e.target.closest("[data-dkex]");if(dkx&&ord.pop){const L=popLine();if(!L)return;const i=+dkx.dataset.dkex,k=dkx.dataset.v,c=cart(),kid=c.find(x=>x.of===L.lid&&x.ds===i);if(!kid)return;
    kid.lid=kid.lid||newLid();kid.ex=kid.ex||{};kid.pc=kid.pc||[];kid.px=kid.px||"";
    if(k in kid.ex){delete kid.ex[k];const j=c.findIndex(x=>x.of===kid.lid&&x.n===k);if(j>=0)c.splice(j,1)}
    else{kid.ex[k]="";let at=c.indexOf(kid)+1;while(at<c.length&&c[at].of===kid.lid)at++;c.splice(at,0,Object.assign({n:k,q:kid.q,note:exLineNote(kid,k),of:kid.lid},kid.g?{g:kid.g}:{}))}
    if(!Object.keys(kid.ex).length)delete kid.ex;kid.note=popNote(kid);renderOrder();
    if(kid.ex&&k in kid.ex&&exAsk(k))requestAnimationFrame(()=>{const f=[...$("oBody").querySelectorAll("[data-dkexn]")].find(x=>x.dataset.v===k);if(f)try{f.focus()}catch(e){}});return}
  const dkq=e.target.closest("[data-dkq]");if(dkq&&ord.pop){const L=popLine();if(!L)return;const i=+dkq.dataset.dkq,t=dkq.dataset.v,kid=cart().find(x=>x.of===L.lid&&x.ds===i);if(!kid)return;
    kid.pc=kid.pc||[];kid.px=kid.px||"";const j=kid.pc.indexOf(t);if(j>=0)kid.pc.splice(j,1);else kid.pc.push(t);kid.note=popNote(kid);renderOrder();return}
  const dad=e.target.closest("[data-dad]");if(dad&&ord.pop){const L=popLine();if(!L||!isDeal(L.n))return;const an=dad.dataset.dad,c=cart();L.lid=L.lid||newLid();L.dx=L.dx||{};
    if(L.dx[an]){delete L.dx[an];const i=c.findIndex(x=>x.of===L.lid&&x.n===an);if(i>=0)c.splice(i,1)}
    else{L.dx[an]=1;let at=c.indexOf(L)+1;while(at<c.length&&c[at].of===L.lid)at++;c.splice(at,0,Object.assign({n:an,q:L.q,note:"",of:L.lid,da:1},L.g?{g:L.g}:{}))}
    L.pc=L.pc||[];L.px=L.px||"";L.note=popNote(L);renderOrder();return}
  const dlt=e.target.closest("[data-dlt]");if(dlt){const r=dealLaterRows()[+dlt.dataset.dlt];if(!r)return;ord.dlt=ord.dlt===+dlt.dataset.dlt?null:+dlt.dataset.dlt;ord.pop=null;renderOrder();return}
  const dlp=e.target.closest("[data-dlp]");if(dlp){const r=dealLaterRows()[ord.dlt];if(!r)return;const [D,s]=r,n=dlp.dataset.dlp;if(outSet.has(n)){toast(n+" is out of stock");return}
    const gg=ord.pickup?"":tabFor(n);c.push(Object.assign({n,q:1,note:D.n+" "+(s.l||"").toLowerCase(),cp:0,dn:D.n+" "+(s.l||"").toLowerCase(),pc:[],px:""},gg?{g:gg}:{}));
    ord.dlt=null;renderOrder();toast(`Added ${n} · ${D.n} · free`);return}
  const pq=e.target.closest("[data-pq]");if(pq&&ord.pop){const L=popLine();if(!L)return;const t=pq.dataset.pq,i=L.pc.indexOf(t);
    if(t==="Starter size"){const b=pastaStarterOf(L.n);if(b)L.n=b;else if(ITEMS[L.n+STARTER_SIZE])L.n=L.n+STARTER_SIZE;if(i>=0)L.pc.splice(i,1);L.note=popNote(L);renderOrder();return}   // charge the starter price, not just a note
    if(i>=0)L.pc.splice(i,1);else{const ex=[DONENESS,CHOICES[L.n]||[]].find(g=>g.includes(t));if(ex)L.pc=L.pc.filter(x=>!ex.includes(x));L.pc.push(t)}L.note=popNote(L);renderOrder();return}
  if(e.target.closest("[data-pdone]")){ord.pop=null;renderOrder();return}
  const wb=e.target.closest("[data-wm]");if(wb){const row=wb.closest(".cl[data-i]"),x=row&&c[+row.dataset.i];if(!x)return;if(x.wm)delete x.wm;else x.wm=true;renderOrder();return}
  const sb=e.target.closest("[data-ws]");if(sb){const row=sb.closest(".cl[data-i]"),x=row&&c[+row.dataset.i];if(!x)return;if(x.ws)delete x.ws;else x.ws=true;renderOrder();return}
  const gb=e.target.closest("[data-g]");if(gb){ord.covers=Math.max(1,Math.min(MAXPARTY,(ord.covers||2)+(+gb.dataset.g)));renderOrder();return}
  const q=e.target.closest("[data-q]");
  if(q){const row=q.closest(".cl"),inp=row.querySelector(".ln"),t=q.dataset.q;if((inp.value||"").includes(t))return;inp.value=(inp.value?inp.value+", "+t:t).slice(0,120);c[+row.dataset.i].note=inp.value;inp.classList.toggle("alg",isAlg(inp.value));return}
  if(e.target.closest("[data-qnote]")){const L=c[c.length-1],t=(ord.q||"").trim();if(!L||!t)return;L.pc=L.pc||[];if(!L.pc.length&&!L.px&&L.note)L.px=L.note;L.px=(L.px?L.px+", ":"")+t;L.note=popNote(L);learnNote(t);ord.q="";renderOrder();toast(`${L.n}: ${L.note}`);return}
  if(e.target.closest("[data-qcust]")){const t=(ord.q||"").trim();ord.q="";ord.cu={n:t};renderOrder();const i=$("cuN");if(i){i.scrollIntoView({block:"center"});try{i.focus({preventScroll:true})}catch(e){}}return}
  const cs=e.target.closest("[data-cus]");if(cs){const i=$("cuN"),v=cs.dataset.cus;i.value=v;ord.cu=Object.assign(ord.cu||{},{n:v});
    const it=ITEMS[v];if(it&&!it.hidden){$("cuP").value=priceOf(v).toFixed(2);ord.cu.p=$("cuP").value}else{const lg=custLog.find(x=>x.n===v);if(lg){$("cuP").value=(+lg.p).toFixed(2);ord.cu.p=$("cuP").value}}
    $("cuS").innerHTML=cuChips(v);try{i.focus();i.setSelectionRange(v.length,v.length)}catch(e){}return}
  if(e.target.closest("[data-cuadd]")){const n=($("cuN").value||"").trim().replace(/\s+/g," ").slice(0,60),p=Math.round((+$("cuP").value||0)*100)/100;
    if(!n){toast("Type what they want first");$("cuN").focus();return}if(!isFinite(p)||p<0||p>999){toast("Check the price");return}
    const drinks=BAR_CATS.has(ord.cat),real=ITEMS[n]&&!ITEMS[n].custom&&!ITEMS[n].hidden;
    if(!real){regCustom(n,p,drinks?"bar":"kitchen",ord.cat);logCustom(n,p,drinks?"bar":"kitchen",ord.cat)}
    const gg=ord.pickup?"":tabFor(n),line=Object.assign({n,q:1,note:""},real&&Math.abs(p-priceOf(n))<0.005?{}:{cp:p},gg?{g:gg}:{});c.push(line);
    ord.cu=null;renderOrder();toast(`Added ${n} · ${money(linePrice(line))}`);return}
  if(e.target.closest("[data-halfgo]")){ord.half={a:null};ord.pop=null;renderOrder();$("oBody").scrollTop=0;return}
  if(e.target.closest("[data-halfx]")){ord.half=null;renderOrder();return}
  const hp=e.target.closest("[data-half]");
  if(hp&&ord.half){const n=hp.dataset.half;if(outSet.has(n)){toast(halfShort(n)+" is out of stock");return}
    if(!ord.half.a){ord.half.a=n;renderOrder();$("oBody").scrollTop=0;return}
    const hn=halfName(ord.half.a,n),gg=ord.pickup?"":tabFor(hn);let line=c.find(x=>x.n===hn&&!x.note&&!x.wm&&!x.ws&&(x.g||"")===gg);
    if(line)line.q++;else c.push(Object.assign({n:hn,q:1,note:""},gg?{g:gg}:{}));
    ord.half=null;renderOrder();toast("Added "+hn+" · "+money(priceOf(hn)));return}
  const mi=e.target.closest(".mi[data-n]"),cl=e.target.closest(".cl[data-i]");const a=e.target.closest("[data-a]");
  if(mi){const n=mi.dataset.n,gg=ord.pickup?"":tabFor(n);let line=c.find(x=>x.n===n&&x.cp==null&&!x.note&&!x.wm&&!x.ws&&(x.g||"")===gg);
    if(a&&a.dataset.a==="dec"){const l=[...c].reverse().find(x=>!x.of&&(x.n===n||(ITEMS[x.n]&&ITEMS[x.n].xl===n)||pastaStarterOf(x.n)===n)&&(x.g||"")===gg);if(l){l.q--;if(l.q<=0)c.splice(c.indexOf(l),1)}}
    else{if(outSet.has(n)){toast(n+" is out of stock");return}if(line)line.q++;else{line=Object.assign({n,q:1,note:""},gg?{g:gg}:{});c.push(line)}
      ord.pop=isDeal(n)||optsFor(n).opts.length?{n,plain:line,cur:null}:null}
    if(a&&a.dataset.a==="dec")ord.pop=null;
    renderOrder();if(ord.pop)requestAnimationFrame(()=>{const m=$("oBody").querySelector(".mipop");if(m)try{m.scrollIntoView({block:"nearest"})}catch(e){}});return}
  if(cl&&a){const x=c[+cl.dataset.i];if(a.dataset.a==="inc")x.q++;else{x.q--;if(x.q<=0)c.splice(+cl.dataset.i,1)}renderOrder()}
});
$("oCats").addEventListener("click",e=>{if(!ord||!e.target.closest("[data-cujump]"))return;e.stopPropagation();ord.q="";ord.half=null;ord.pop=null;renderOrder();
  const i=$("cuN");if(i){i.scrollIntoView({block:"center"});try{i.focus({preventScroll:true})}catch(e){}}},true);
$("oCats").addEventListener("click",e=>{const tc=e.target.closest("[data-tab]");if(tc&&ord){e.stopPropagation();tabChip(tc.dataset.tab)}},true);
$("oBody").addEventListener("input",e=>{if(!ord)return;
  if(e.target.id==="cuN"){ord.cu=Object.assign(ord.cu||{},{n:e.target.value});$("cuS").innerHTML=cuChips(e.target.value);return}
  if(e.target.id==="cuP"){ord.cu=Object.assign(ord.cu||{},{p:e.target.value});return}
  if(e.target.matches("[data-pxa]")&&ord.pop){const L=popLine();if(!L)return;const v=Math.round(+e.target.value*100)/100;if(e.target.value!==""&&isFinite(v)&&v>=0&&v<100)L.xa=v;{const h=e.target.closest(".pq")&&e.target.closest(".pq").querySelector("[data-pxh]");if(h&&ITEMS[L.n])h.classList.toggle("on",Math.abs((+L.xa||0)-xlHalf(ITEMS[L.n].xl))<0.005)}
    const f=$("oFoot").querySelector('[data-f="review"]'),c=cart();if(f)f.textContent=`Review order · ${c.reduce((a,x)=>a+x.q,0)} · ${money(c.reduce((a,x)=>a+x.q*linePrice(x),0))}`;return}
  if(e.target.matches("[data-dkexn],[data-dkn]")&&ord.pop){const L=popLine();if(!L)return;const t=e.target,i=+(t.dataset.dkexn!=null?t.dataset.dkexn:t.dataset.dkn),c=cart(),kid=c.find(x=>x.of===L.lid&&x.ds===i);if(!kid)return;
    kid.pc=kid.pc||[];kid.px=kid.px||"";
    if(t.dataset.dkn!=null)kid.px=t.value;else{const k=t.dataset.v;if(!kid.ex||!(k in kid.ex))return;kid.ex[k]=t.value.slice(0,40);const x=c.find(y=>y.of===kid.lid&&y.n===k);if(x)x.note=exLineNote(kid,k)}
    kid.note=popNote(kid);return}
  if(e.target.matches("[data-pexn]")&&ord.pop){const L=popLine();if(!L||!L.ex)return;const k=e.target.dataset.pexn;if(!(k in L.ex))return;
    L.ex[k]=e.target.value.slice(0,40);L.note=popNote(L);const x=cart().find(y=>y.of===L.lid&&y.n===k);if(x)x.note=exLineNote(L,k);
    const b=$("oBody").querySelector("[data-pdone]");if(b)b.textContent=L.note?"✓ Done":"No changes";return}
  if(e.target.matches("[data-pn]")&&ord.pop){const L=popLine();if(!L)return;L.px=e.target.value;L.note=popNote(L);const b=e.target.parentElement.querySelector("[data-pdone]");if(b)b.textContent=L.note?"✓ Done":"No changes";
    return}
  if(e.target.id==="oNote"){ord.note=e.target.value;return}
  if(e.target.id==="pName"){ord.pname=e.target.value;return}if(e.target.id==="pPhone"){ord.pphone=e.target.value;return}
  if(e.target.classList.contains("ln")){const row=e.target.closest(".cl");cart()[+row.dataset.i].note=e.target.value}});
let footLockUntil=0;
$("oFoot").addEventListener("click",async e=>{if(Date.now()<footLockUntil){e.stopPropagation();return}
  const bt=e.target.closest("button");if(!bt||!ord)return;const f=bt.dataset.f;
  if(f==="review"){ord.pop=null;ord.review=true;renderOrder();$("oBody").scrollTop=0}
  else if(f==="back"){ord.review=false;renderOrder()}
  else if(f==="tomenu"){ord.tab="menu";ord.review=false;renderOrder()}
  else if(f==="clear"){if(ord.pre)ord.pre.cart.length=0;else carts[ord.lead]=[];renderOrder()}
  else if(f==="send"){
    if(readOnly){toast("View only — can't send orders");return}
    const c=cart();if(!c.length)return;
    const oos=c.find(x=>outSet.has(x.n));if(oos){toast(oos.n+" is out of stock — remove it");return}
    const nd=c.find(x=>dealMissing(x)>=0);if(nd){const s=ITEMS[nd.n].deal.slots[dealMissing(nd)];toast(`${nd.n}: pick the ${(s.l||"choice").toLowerCase()} — tap it to choose`);ord.review=false;ord.q="";ord.cat=ITEMS[nd.n].cat;
      ord.pop={n:nd.n,plain:nd,cur:nd.q===1?Object.assign(nd,{pc:nd.pc||[],px:nd.px||""}):null};renderOrder();return}
    const nc=c.find(needsChoice);if(nc){toast(`${nc.n}: ${CHOICES[nc.n].join(" or ")}? Tap it to choose`);ord.review=false;ord.pop=null;
      ord.cat=ITEMS[nc.n].cat;ord.pop={n:nc.n,plain:nc,cur:nc.q===1?Object.assign(nc,{pc:nc.pc||[],px:nc.px||""}):null};renderOrder();return}
    if(ord.pre){savePre();return}
    if(dateKey!==todayKey()){toast("You're looking at another day — tap “Back to today” to send orders",4000);return}
    if(ord.pickup&&!ord.walk&&!ord.patOk&&!ordTickets().length){toast("⏰ Tap “Now” (ASAP) or pick a collection time first",3500);const w=$("patW");if(w){w.classList.add("need");w.scrollIntoView({block:"center",behavior:"smooth"})}return}
    if(ord.pickup&&ord.pnoClaim){const o=ord;bt.disabled=true;try{await o.pnoClaim}finally{bt.disabled=false}if(ord!==o)return}
    // a brand-new takeaway never joins an order that's already using its number (e.g. both taken while the internet was down)
    if(ord.pickup&&ord.fresh&&tickets.some(t=>t.pickup&&t.pno===ord.pno)){const o=ord;bt.disabled=true;try{renumber(o,await claimNo("pno",pickupPool()))}finally{bt.disabled=false}if(ord!==o)return}
    if(!ord.pickup&&!state.bookings[leadOf(curGroup())]&&!ordTickets().length){toast("Nobody is seated at "+gname(curGroup())+" — it was cleared. Seat the party first.",4000);return}
    if(!waiter&&staffList().length){toast("Who's serving? Pick your name");pickWaiter(()=>{const b2=$("oFoot").querySelector('[data-f="send"]');if(b2)b2.click()});return}
    const g=curGroup(),ids=g.slice().sort((a,b)=>a-b);
    const bkN=!ord.pickup&&state.bookings[leadOf(g)];const bkAlg=[bkN&&isAlg(bkN.notes)&&!(ord.note||"").includes(bkN.notes)?"Booking: "+bkN.notes:"",(()=>{const P=bkN&&bkProf(bkN);return P&&P.allergy&&!(bkN.notes||"").includes(P.allergy)&&!(ord.note||"").includes(P.allergy)?"On file: "+P.allergy:""})()].filter(Boolean).join(" · ");
    const no0=tickets.reduce((m,t)=>Math.max(m,t.no||0),0)+1;bt.disabled=true;
    const lead0=ord.lead,no=await claimNo("no",Array.from({length:30},(_,i)=>no0+i)).finally(()=>{bt.disabled=false});if(!ord||ord.lead!==lead0)return;
    const first=!ordTickets().length&&!ord.pickup;let coversLeft=first?(ord.covers||0):0;
    const preDone=(()=>{const bb=!ord.pickup&&state.bookings[leadOf(curGroup())];return bb&&bb.pre&&bb.pre.pv&&bb.pre.pv===bb.pre.ver?bb.pre.ver:0})();   // the pre-order already printed in the kitchen
    const silentPre=x=>preDone&&x.fp===preDone;
    let parts=[["kitchen",c.filter(x=>ITEMS[x.n].station!=="bar"&&silentPre(x)),false,true],["kitchen",c.filter(x=>ITEMS[x.n].station!=="bar"&&!silentPre(x))],["bar",c.filter(x=>ITEMS[x.n].station==="bar")]].filter(p=>p[1].length);
    const pace=false;   // everything goes to the kitchen together (one ticket, grouped STARTERS / MAINS / DESSERTS)
    if(pace)parts=[["kitchen",pace.st],["kitchen",pace.mn,true]].concat(parts.filter(p=>p[0]==="bar"));
    ord.fresh=false;const made=parts.map(([st,list,hold,quiet])=>{const t={wait:!!hold,id:"t"+Date.now().toString(36)+Math.random().toString(36).slice(2,6)+st[0],date:dateKey,tables:ids,station:st,
      label:ord.pickup?(ord.walk?"Bar walk-up #":"Takeaway #")+ord.pno:gname(g),items:list.map(x=>(x.dn||isDeal(x.n)||x.da?0:learnNote(x.note),0)||Object.assign({n:x.n,q:x.q,p:linePrice(x),note:(x.note||"").trim(),c:ord.pickup?"":x.wm&&courseOf(x.n)==="s"?"m":x.ws&&courseOf(x.n)==="m"?"s":courseOf(x.n)},x.g?{g:x.g}:{},x.lid?{lid:x.lid}:{},x.of?{of:x.of}:{},!ord.pickup&&x.wm&&courseOf(x.n)==="s"?{wm:true}:{},!ord.pickup&&x.ws&&courseOf(x.n)==="m"?{ws:true}:{})),
      note:[st==="kitchen"?bkAlg:"",(ord.note||"").trim()].filter(Boolean).join(" · ").slice(0,200),status:"new",createdAt:Date.now(),updatedAt:Date.now(),closed:false,no,covers:coversLeft,by:waiter?waiter.id:"",byName:waiter?waiter.name:"",
      pickup:!!ord.pickup,walk:!!(ord.pickup&&ord.walk),pno:ord.pickup?ord.pno:0,pname:ord.pickup?(ord.pname||"").trim():"",pphone:ord.pickup?(ord.pphone||"").trim():""};coversLeft=0;
      if(quiet){t.printed=Date.now();t.printedBy="pre-order (printed earlier)"}   // the kitchen already has the printed pre-order: on the kitchen screen and the bill, no new ticket
      if(ord.pickup&&!ord.walk&&ord.pat)t.pat=ord.pat;   // pickups go to the kitchen straight away, collection time printed big on top
      if(ord.pickup&&!ord.walk&&tkPct()>0)t.tko=tkPct();   // automatic takeaway discount: the % is saved on the order, so changing the setting never changes old bills
      return t});
    bt.disabled=true;const unstick=setTimeout(()=>{if(bt.isConnected)bt.disabled=false},15000);
    const cartCopy=JSON.parse(JSON.stringify(c)),noteCopy=ord.note,leadNow=ord.lead,isTk=!!(ord.pickup&&!ord.walk),fromPre=ord.fromPre||(c.find(x=>x.fp)||{}).fp||0;   // the pre-order's lines carry its version, so it's marked sent even if the screen was closed in between
    try{for(const t of made){await putTicket(t);if(!tickets.find(x=>x.id===t.id))tickets.push(t)}
      showUndo(made.map(t=>t.id),cartCopy,noteCopy,leadNow);alexaSay(made);
      carts[leadNow]=[];keepCarts();footLockUntil=Date.now()+1200;
      if(fromPre){const bb=state.bookings[leadOf(g)];if(bb&&bb.pre&&bb.pre.ver===fromPre){bb.pre.sent=Date.now();save()}if(ord)ord.fromPre=0}if(ord&&ord.lead===leadNow){ord.note="";ord.review=false;ord.tab="sent"}
      const offline=made.some(t=>outbox.some(q=>q.id===t.id));
      if(isTk&&!offline)pickupReceipt();
      if(offline)toast("⚠ NO INTERNET — order saved on this tablet. The kitchen/bar will get it when the Wi-Fi is back. Tell the kitchen if it's urgent.",7000);
      else toast(pace?"Starters → kitchen · mains on hold — tap 🔥 Fire mains when ready":(ord&&ord.pickup?`Takeaway #${ord.pno}: `:"")+(parts.length>1?"food → kitchen · drinks → bar":parts[0][0]==="bar"?"sent to bar":"sent to kitchen"));ticketsChanged()}
    catch(err){bt.disabled=false;toast(err&&err.code==="invalid_argument"?"View only — can't send orders":"Couldn't send — try again")}
    finally{clearTimeout(unstick)}
  }
  else if(f==="close"){
    const pay=bt.dataset.pay||"card",B=billOf(ordTickets()),isP=ord.pickup,pno=ord.pno;
    const part=B.paidSoFar>0;
    askPay(`Paid ${money(part?B.left:B.total)} by ${pay}?`,(part?`Rest of the bill (${money(B.paidSoFar)} already paid). `:"")+(isP?`This closes takeaway #${pno}.`:"This closes the bill and clears the table on the floor."),part?B.left:B.total,pay,tip=>finishBill(pay,tip));
  }
});
$("shOrder").onclick=()=>{const L=leadOf(groupFor(sheetGroup[0])),slot=sheetSlot;closeSheet();openOrder(L,null,String(slot).startsWith("q:")?slot:null)};   // a later booking: pre-order its food

