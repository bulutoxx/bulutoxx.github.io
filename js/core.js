/* id: ana */
"use strict";
// ---------- Yardımcılar ----------
const $ = id => document.getElementById(id);
const pct = (p, d=0) => (p*100).toFixed(d) + "%";
const clamp = (x,a,b) => Math.max(a, Math.min(b, x));
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const _slugC=new Map();   // v118: slug önbelleği (sıcak döngülerde her çağrıda yeniden hesaplanıyordu)
const slug = s => { let v=_slugC.get(s); if(v===undefined){ v=_slug0(s); if(_slugC.size>30000) _slugC.clear(); _slugC.set(s,v); } return v; };
const _slug0 = s => s.toLocaleLowerCase("tr").trim()
  .replace(/ç/g,"c").replace(/ğ/g,"g").replace(/ı/g,"i").replace(/ö/g,"o").replace(/ş/g,"s").replace(/ü/g,"u")
  .normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,80) || "takim";
function toast(msg){ const t=$("toast"); t.textContent=msg; t.hidden=false; clearTimeout(toast._t); toast._t=setTimeout(()=>t.hidden=true,Math.max(2600,String(msg).length*60)); }
function parseForm(str){ const out=[]; const re=/(\d+)\s*[-:–]\s*(\d+)/g; let m; while((m=re.exec(str||"")) && out.length<5) out.push([+m[1],+m[2]]); return out; }

// ---------- Hafıza (ortak db, yoksa bu cihaz) ----------
const DEFAULT_PARAMS = { homeAdv:1.25, h1:0.44, scale:1, rho:-0.06,
  stats:{ n:0, ft:0, ht:0, h2:0, r1x2:0, htft:0, ou25:0, btts:0, brier:0, g1:0, g:0 } };
const S = { mode:"local", db:null, params:structuredClone(DEFAULT_PARAMS), teams:{}, matches:{} };
const LKEY = "buluto-v1";
function loadLocal(){ try{ const d=JSON.parse(localStorage.getItem(LKEY)||"null"); if(d){ S.params=Object.assign(structuredClone(DEFAULT_PARAMS), d.params||{}); S.teams=d.teams||{}; S.matches=d.matches||{}; } }catch(e){} }
function saveLocal(){ try{ localStorage.setItem(LKEY, JSON.stringify({params:S.params, teams:S.teams, matches:S.matches})); }catch(e){} }
function setMode_unused(m){ S.mode=m; $("modeChip").classList.toggle("on", m==="shared"); $("modeText").textContent = m==="shared" ? "Ortak hafıza" : "Bu cihaz"; }

async function put(kind, id, obj){
  if(kind==="model") S.params=obj; else if(kind==="teams") S.teams[id]=obj; else S.matches[id]=obj;
  saveLocal();
}
async function del(id){ delete S.matches[id]; saveLocal(); }
async function initStore(){ loadLocal(); }

// ---------- Model ----------
function pois(k, l){ let p=Math.exp(-l); for(let i=1;i<=k;i++) p*=l/i; return p; }
function grid(l1, l2, rho, max){
  const g=[]; let s=0; const pa=[], pb=[]; // YH-59: Poisson olasılıkları satır / sütun başına bir kez (sonuç birebir aynı)
  for(let k=0;k<=max;k++){ pa[k]=pois(k,l1); pb[k]=pois(k,l2); }
  for(let i=0;i<=max;i++){ g[i]=[]; for(let j=0;j<=max;j++){
    let tau=1;
    if(i===0&&j===0) tau=1-l1*l2*rho; else if(i===0&&j===1) tau=1+l1*rho; else if(i===1&&j===0) tau=1+l2*rho; else if(i===1&&j===1) tau=1-rho;
    const v=Math.max(0,pa[i]*pb[j]*tau); g[i][j]=v; s+=v; } }
  for(const r of g) for(let j=0;j<r.length;j++) r[j]/=s;
  return g;
}
function formRatio(list, L, side){ // side 0 = attı, 1 = yedi
  if(!list.length) return {r:1, n:0};
  const w=[1,.85,.72,.61,.52]; let a=0, ws=0;
  list.forEach((x,i)=>{ a+=w[i]*x[side]; ws+=w[i]; });
  const k=2.2; // ortalamaya çekme (5 maç az veri)
  return { r: clamp(((a + k*L)/(ws + k))/L, 0.45, 2.2), n:list.length };
}
function teamRating(name){
  const t=S.teams[slug(name)]; if(!t) return {att:1, def:1, n:0};
  return { att:Math.exp(t.att||0), def:Math.exp(t.def||0), n:t.n||0 };
}
function implied(o){ // marj 'power' yöntemiyle ayrılır (motorla aynı; 2025-26'da oransal yöntemden iyi)
  const q=o.map(x=>1/x); let lo=1,hi=3,k=1; for(let i=0;i<40;i++){ k=(lo+hi)/2; if(q.reduce((a,b)=>a+Math.pow(b,k),0)>1) lo=k; else hi=k; }
  const p=q.map(x=>Math.pow(x,k)), s=p.reduce((a,b)=>a+b,0); return p.map(x=>x/s); }
function quickProbs(lh, la){
  const g=grid(lh, la, S.params.rho, 10); let h=0,d=0,a=0,o=0;
  for(let i=0;i<=10;i++) for(let j=0;j<=10;j++){ const v=g[i][j]; if(i>j) h+=v; else if(i===j) d+=v; else a+=v; if(i+j>2) o+=v; }
  return {h,d,a,o};
}
// Piyasa oranından gol beklentisi: olasılık tablosu bir kez kurulur, sonuçlar önbelleğe alınır (eskiden her maçta ~45 ms)
// YH-61: tablo Poisson satırları önhesaplanarak kurulur (quickProbs ile bit düzeyinde aynı aritmetik); arama ev olasılığına göre
// sıralı dizinde iki yöne budamalı yürür — en küçük hata, eşitlikte en küçük tablo sırası (eski doğrusal taramayla aynı sonuç)
const FM={tab:null, rho:null, memo:new Map(), ord:null, key:null};
function fmBuild(rho){
  const LH=[], LA=[]; for(let lh=0.25; lh<=3.8; lh+=0.05) LH.push(lh); for(let la=0.2; la<=3.4; la+=0.05) LA.push(la);
  const pr=l=>{ const a=new Float64Array(11); for(let k=0;k<=10;k++) a[k]=pois(k,l); return a; };
  const PB=LA.map(pr), g=new Float64Array(121), t=new Float64Array(LH.length*LA.length*6); let n=0;
  for(const lh of LH){ const pa=pr(lh); for(let q=0;q<LA.length;q++){ fmCell(pa, PB[q], lh, LA[q], rho, g, t, n); n+=6; } }
  const m=t.length/6, ord=new Int32Array(m), key=new Float64Array(m); for(let k=0;k<m;k++) ord[k]=k;
  ord.sort((x,y)=>t[x*6+2]-t[y*6+2]||x-y); for(let k=0;k<m;k++) key[k]=t[ord[k]*6+2];
  FM.tab=t; FM.ord=ord; FM.key=key;
}
function fmCell(pa, pb, lh, la, rho, g, t, n){ // quickProbs(lh, la) ile aynı işlem sırası (sık çağrılan küçük işlev: erken derlenir)
  let s=0;
  for(let i=0;i<=10;i++) for(let j=0;j<=10;j++){ let tau=1;
    if(i===0&&j===0) tau=1-lh*la*rho; else if(i===0&&j===1) tau=1+lh*rho; else if(i===1&&j===0) tau=1+la*rho; else if(i===1&&j===1) tau=1-rho;
    const v=Math.max(0,pa[i]*pb[j]*tau); g[i*11+j]=v; s+=v; }
  let h=0,d=0,a=0,o=0;
  for(let i=0;i<=10;i++) for(let j=0;j<=10;j++){ const v=g[i*11+j]/s; if(i>j) h+=v; else if(i===j) d+=v; else a+=v; if(i+j>2) o+=v; }
  t[n]=lh; t[n+1]=la; t[n+2]=h; t[n+3]=d; t[n+4]=a; t[n+5]=o;
}
function fitMarket(p1x2, pOver){
  const rho=S.params.rho;
  if(!FM.tab||FM.rho!==rho){ FM.rho=rho; FM.memo.clear(); fmBuild(rho); }
  const key=p1x2.map(x=>x.toFixed(4)).join(",")+"|"+(pOver==null?"-":pOver.toFixed(4));
  const c=FM.memo.get(key); if(c) return c;
  const T=FM.tab, p0=p1x2[0], p1=p1x2[1], p2=p1x2[2]; let best=null, bestE=1e9, bi=-1;
  const err=i=>{ let e=(T[i+2]-p0)**2+(T[i+3]-p1)**2+(T[i+4]-p2)**2; if(pOver!=null) e+=(T[i+5]-pOver)**2; return e; };
  if(!(isFinite(p0)&&isFinite(p1)&&isFinite(p2)&&(pOver==null||isFinite(pOver)))){
    for(let i=0;i<T.length;i+=6){ const e=err(i); if(e<bestE){ bestE=e; best=[T[i],T[i+1]]; } }
  } else {
    const O=FM.ord, K=FM.key, m=K.length; let lo=0, hi=m; while(lo<hi){ const md=(lo+hi)>>1; if(K[md]<p0) lo=md+1; else hi=md; }
    const see=k=>{ const r=O[k], e=err(r*6); if(e<bestE||(e===bestE&&r<bi)){ bestE=e; bi=r; } };
    let u=lo, d=lo-1, uo=true, dO=true;
    while(uo||dO){
      if(uo){ if(u<m&&(K[u]-p0)**2<=bestE){ see(u); u++; } else uo=false; }
      if(dO){ if(d>=0&&(K[d]-p0)**2<=bestE){ see(d); d--; } else dO=false; }
    }
    if(bi>=0) best=[T[bi*6],T[bi*6+1]];
  }
  if(FM.memo.size>5000) FM.memo.clear(); FM.memo.set(key,best); return best;
}

// Bir maçın tüm dağılımı: ilk yarı ve ikinci yarı ayrı Poisson (Dixon-Coles), maç sonu ikisinin birleşimi
function dist(lh, la, s, rho){
  const MX=7;
  // Öğrenilen kalibrasyon (motor her eğitimde seçer, son %30 maçta doğrular): gol ölçeği, keskinleştirme, beraberlik
  const CP=(typeof MODEL!=="undefined"&&MODEL&&MODEL.params)||{}; const GS=CP.gscale||1; lh*=GS; la*=GS;
  const g1=grid(lh*s, la*s, rho, MX), g2=grid(lh*(1-s), la*(1-s), rho*0.6, MX);
  const ft=Array.from({length:2*MX+1},()=>new Array(2*MX+1).fill(0));
  // YH-45: İY/MS anahtarı sayısal dizinle toplanır (eski: her hücrede metin birleştirme); toplama sırası ve anahtar sırası aynı → sonuç bit düzeyinde aynı
  const HT=new Float64Array(9), HTo=[]; const R=(h,a)=>h>a?0:h===a?1:2, RS=["1","X","2"];
  for(let a1=0;a1<=MX;a1++){ const ga=g1[a1]; for(let b1=0;b1<=MX;b1++){ const p1=ga[b1]; if(p1<1e-9) continue; const r1=R(a1,b1)*3;
    for(let a2=0;a2<=MX;a2++){ const gb=g2[a2], fr=ft[a1+a2]; for(let b2=0;b2<=MX;b2++){ const p=p1*gb[b2]; if(p<1e-11) continue;
      fr[b1+b2]+=p; const k=r1+R(a1+a2,b1+b2); if(HT[k]===0&&HTo.indexOf(k)<0) HTo.push(k); HT[k]+=p; } } } }
  const htft={}; for(const k of HTo) htft[RS[(k/3)|0]+"/"+RS[k%3]]=HT[k];
  // YH-47: en olası n skor kısmi seçimle (eski: tüm hücreler nesne + tam sıralama); kararlı sıralama ile aynı sıra (eşitlikte satır-sütun sırası)
  const top=(g,n)=>{ const P=[],I=[],J=[]; let bad=false;
    for(let i=0;i<g.length;i++){ const r=g[i]; for(let j=0;j<r.length;j++){ const v=r[j]; if(!(v>-Infinity&&v<Infinity)){bad=true;break;}
      let k=P.length; if(k===n&&!(v>P[n-1])) continue; while(k>0&&v>P[k-1]) k--; if(k>=n) continue;
      P.splice(k,0,v); I.splice(k,0,i); J.splice(k,0,j); if(P.length>n){P.pop();I.pop();J.pop();} } if(bad) break; }
    if(bad){ const a=[]; g.forEach((r,i)=>r.forEach((v,j)=>a.push({s:i+"-"+j,p:v}))); return a.sort((x,y)=>y.p-x.p).slice(0,n); }
    const o=[]; for(let k=0;k<P.length;k++) o.push({s:I[k]+"-"+J[k],p:P[k]}); return o; };
  let H=0,D=0,A=0,o15=0,o25=0,o35=0,btts=0,h1o05=0,h1o15=0,h1btts=0,more1=0,more2=0;
  ft.forEach((r,i)=>r.forEach((v,j)=>{ if(i>j)H+=v; else if(i===j)D+=v; else A+=v; const t=i+j; if(t>1)o15+=v; if(t>2)o25+=v; if(t>3)o35+=v; if(i&&j)btts+=v; }));
  const H0=H, D0=D, A0=A;
  { const T=CP.calT||1, dk=CP.dk||1; if(T!==1||dk!==1){ let h=Math.pow(H,T), d=Math.pow(D,T), a=Math.pow(A,T); let z=h+d+a; h/=z; d/=z; a/=z; d*=dk; z=h+d+a; H=h/z; D=d/z; A=a/z; } }
  g1.forEach((r,i)=>r.forEach((v,j)=>{ if(i+j>0)h1o05+=v; if(i+j>1)h1o15+=v; if(i&&j)h1btts+=v; }));
  const t1=[],t2=[]; for(let k=0;k<=2*MX;k++){t1[k]=0;t2[k]=0;}
  g1.forEach((r,i)=>r.forEach((v,j)=>t1[i+j]+=v)); g2.forEach((r,i)=>r.forEach((v,j)=>t2[i+j]+=v));
  let eq=0; for(let x=0;x<t1.length;x++) for(let y=0;y<t2.length;y++){ const p=t1[x]*t2[y]; if(x>y) more1+=p; else if(y>x) more2+=p; else eq+=p; }
  // Tutarlı skor seçimi (10.000+ geçmiş maç testinde seçildi): düz "en olası skor" hep 1-1 / 0-0 der.
  // Maç sonu: tahmin edilen sonuç (1/X/2) ve 2.5 alt/üst yönüyle uyumlu en olası skor.
  // İlk yarı: İY sonucuna koşullu; beraberlik zayıf öndeyse maç sonu favorisinin önde olduğu skor. 2Y = MS − İY.
  const mode=(typeof MODEL!=="undefined"&&MODEL&&MODEL.params&&MODEL.params.scoreMode)||"tutarli";
  let tF=top(ft,6), tH1=top(g1,4), tH2=top(g2,4);
  if(mode==="tutarli"){
    const o=H>=D&&H>=A?0:A>=D?2:1, ov=o25>=.5, ok=(i,j)=>(o===0?i>j:o===1?i===j:i<j);
    let bf=null; const gol=(typeof window==="undefined"||window.__BX_OU!==false)&&o35>=((typeof MODEL!=="undefined"&&MODEL&&MODEL.params&&MODEL.params.golluT)||0.5);   // gollü maç: 4+ gollü skor (geçmiş testte bu maçların %51'i 4+ gol)
    if(gol) ft.forEach((r,i)=>r.forEach((v,j)=>{ if(ok(i,j)&&i+j>3&&(!bf||v>bf.p)) bf={s:i+"-"+j,p:v,i,j}; }));
    if(!bf) ft.forEach((r,i)=>r.forEach((v,j)=>{ if(ok(i,j)&&((i+j>2)===ov)&&(!bf||v>bf.p)) bf={s:i+"-"+j,p:v,i,j}; }));
    if(!bf) ft.forEach((r,i)=>r.forEach((v,j)=>{ if(ok(i,j)&&(!bf||v>bf.p)) bf={s:i+"-"+j,p:v,i,j}; }));
    let h1H=0,h1D=0,h1A=0; g1.forEach((r,i)=>r.forEach((v,j)=>{ if(i>j)h1H+=v; else if(i===j)h1D+=v; else h1A+=v; }));
    let oh=h1H>=h1D&&h1H>=h1A?0:h1A>=h1D?2:1;
    if(oh===1&&o!==1){ const sd=o===0?h1H:h1A; if(h1D-sd<=.05) oh=o; }
    const okh=(i,j)=>(oh===0?i>j:oh===1?i===j:i<j);
    let bh=null; g1.forEach((r,i)=>r.forEach((v,j)=>{ if(i<=bf.i&&j<=bf.j&&okh(i,j)&&(!bh||v>bh.p)) bh={s:i+"-"+j,p:v,i,j}; }));
    if(!bh) g1.forEach((r,i)=>r.forEach((v,j)=>{ if(i<=bf.i&&j<=bf.j&&(!bh||v>bh.p)) bh={s:i+"-"+j,p:v,i,j}; }));
    const i2=bf.i-bh.i, j2=bf.j-bh.j, b2={s:i2+"-"+j2,p:(g2[i2]||[])[j2]||0};
    const lead=(b,L)=>[{s:b.s,p:b.p}].concat(L.filter(x=>x.s!==b.s)).slice(0,L.length);
    tF=lead(bf,tF); tH1=lead(bh,tH1); tH2=lead(b2,tH2);
  }
  return { lh, la, s, H, D, A, o15, o25, o35, btts, h1o05, h1o15, h1btts, more1, more2, eq,
    topFT:tF, topH1:tH1, topH2:tH2, htft:Object.entries(htft).map(([k,v])=>[k, v*(k.endsWith("/1")?H/(H0||1):k.endsWith("/X")?D/(D0||1):A/(A0||1))]).sort((a,b)=>b[1]-a[1]) };
}

const STRENGTH_PRIOR={en:0,es:-.05,it:-.08,de:-.1,fr:-.18,pt:-.25,nl:-.28,be:-.33,tr1:-.33,gr:-.38,at:-.4,ch:-.4,sc:-.42,dk:-.42,ru:-.4,no:-.45,se:-.5,pl:-.5,ro:-.55,en2:-.35,de2:-.45,it2:-.55,es2:-.5,fr2:-.6};
function absRating(t){
  if(!t) return null;
  const C=MODEL&&MODEL.cup;
  if(C&&C.teams&&C.teams[t.name]) return {att:C.teams[t.name][0], def:C.teams[t.name][1]};
  const k = C&&C.strength&&C.strength[t.lg]!=null ? C.strength[t.lg] : (STRENGTH_PRIOR[t.lg]!=null ? STRENGTH_PRIOR[t.lg] : -0.5);
  const f=FIT[t.lg]&&FIT[t.lg].t[t.name];
  if(f) return {att:f.att*Math.exp(k), def:f.def*Math.exp(-k)};
  return null;
}
function predict(inp){
  const P=S.params;
  const hT=findTeam(inp.home), aT=findTeam(inp.away);
  const hFit=hT&&FIT[hT.lg]&&FIT[hT.lg].t[hT.name], aFit=aT&&FIT[aT.lg]&&FIT[aT.lg].t[aT.name];
  const sameLeague = hFit && aFit && hT.lg===aT.lg;
  const F = sameLeague ? FIT[hT.lg] : null;
  let L = (F ? F.mu*Math.sqrt(F.gamma) : inp.leagueAvg/2) * P.scale; // takım başına ortalama gol
  let hAdv = F ? F.gamma : P.homeAdv;
  const hFa=formRatio(inp.hForm,L,0), hFd=formRatio(inp.hForm,L,1);
  const aFa=formRatio(inp.aForm,L,0), aFd=formRatio(inp.aForm,L,1);
  const mix=(fit, form, wForm)=>Math.exp((1-wForm)*Math.log(fit)+wForm*Math.log(form));
  let hAtt,hDef,aAtt,aDef, source;
  if(hFit && aFit){
    // Sezonun tüm maçlarından öğrenilen güç + son 5 maçın formu (%30)
    const fw=MP("formW",0.3); hAtt=mix(hFit.att,hFa.r,fw); hDef=mix(hFit.def,hFd.r,fw); aAtt=mix(aFit.att,aFa.r,fw); aDef=mix(aFit.def,aFd.r,fw);
    source = sameLeague ? "season" : "cross";
  } else {
    const hR=teamRating(inp.home), aR=teamRating(inp.away);
    const blend=(form, rating, n)=>{ const w=n/(n+4); return Math.exp((1-w)*Math.log(form) + w*Math.log(rating)); };
    hAtt=hFit?hFit.att:blend(hFa.r, hR.att, hR.n); hDef=hFit?hFit.def:blend(hFd.r, hR.def, hR.n);
    aAtt=aFit?aFit.att:blend(aFa.r, aR.att, aR.n); aDef=aFit?aFit.def:blend(aFd.r, aR.def, aR.n);
    source="form";
  }
  // Avrupa kupası / farklı liglerden takımlar: lig gücü katsayılarıyla ortak ölçeğe çevir
  const cross = isCup(inp.leagueKey) || (hT&&aT&&hT.lg!==aT.lg) || !!(hT&&hT.cupOnly) || !!(aT&&aT.cupOnly);
  if(cross){
    const H=absRating(hT), A=absRating(aT);
    if(H&&A){
      const C=MODEL&&MODEL.cup, mu=C?C.mu:1.3, g=C?C.gamma:1.2, fw=MP("formW",0.3)*0.5;
      L=mu*Math.sqrt(g)*P.scale; hAdv=g;
      hAtt=H.att*Math.pow(hFa.r,fw); hDef=H.def*Math.pow(hFd.r,fw); aAtt=A.att*Math.pow(aFa.r,fw); aDef=A.def*Math.pow(aFd.r,fw);
      source="cup";
    }
  }
  let lh=L*Math.sqrt(hAdv)*hAtt*aDef, la=L/Math.sqrt(hAdv)*aAtt*hDef;
  // Eksikler ve durum
  lh*=Math.pow(0.92, inp.h.ma); la*=Math.pow(0.92, inp.a.ma);
  la*=Math.pow(1.06, inp.h.md); lh*=Math.pow(1.06, inp.a.md);
  if(inp.h.gk) la*=1.10; if(inp.a.gk) lh*=1.10;
  lh*= inp.h.mo>0?1.05: inp.h.mo<0?0.93:1; la*= inp.a.mo>0?1.05: inp.a.mo<0?0.93:1;
  if(inp.h.fa){ lh*=0.96; la*=1.03; } if(inp.a.fa){ la*=0.96; lh*=1.03; }
  const model=[lh,la];
  let market=null;
  if(inp.odds.o1 && inp.odds.ox && inp.odds.o2){
    const p=implied([inp.odds.o1, inp.odds.ox, inp.odds.o2]);
    let po=null; if(inp.odds.oo && inp.odds.ou) po=implied([inp.odds.oo, inp.odds.ou])[0];
    market=fitMarket(p, po);
    const w=MP("marketW",0.6); lh=Math.exp((1-w)*Math.log(lh)+w*Math.log(market[0])); la=Math.exp((1-w)*Math.log(la)+w*Math.log(market[1]));
  }
  lh=clamp(lh,0.15,4.5); la=clamp(la,0.1,4);
  const s = F ? F.h1 : MP("h1", P.h1);
  const r = dist(lh, la, s, P.rho);
  const nSeason = (hFit?hFit.n:0)+(aFit?aFit.n:0);
  r.quality = Math.min(1, (inp.hForm.length+inp.aForm.length)/10)*0.25 + Math.min(0.45, nSeason/36*0.45) + (market?0.3:0);
  r.model=model; r.market=market; r.source=source;
  if(source==="cup") r.quality=Math.min(r.quality, 0.75);
  return r;
}

// ---------- Sezon motoru: tüm maçlardan kendini eğitir ----------
// Ağırlıklı Poisson (Maher) modeli: hücum, savunma, ev avantajı; yeni maçlar daha ağır
function fitLeague(ms, beforeDate){
  const use = beforeDate ? ms.filter(m=>m.d<beforeDate) : ms;
  if(use.length<12) return null;
  const lastD = use.reduce((a,m)=>m.d>a?m.d:a, "");
  const days = d => (Date.parse(lastD)-Date.parse(d))/864e5;
  const W = use.map(m=>Math.exp(-MP("decay",0.004)*days(m.d)));
  const names=[...new Set(use.flatMap(m=>[m.h,m.a]))];
  const att={}, def={}; names.forEach(n=>{att[n]=1;def[n]=1;});
  // Eğitim hedefi: gerçek gol + kapanış oranlarından çıkan piyasa beklentisi (oranı motor öğrenir)
  const MK=MP("mkt",0), T=use.map(m=>m.xg?[(1-MK)*m.ft[0]+MK*m.xg[0],(1-MK)*m.ft[1]+MK*m.xg[1]]:m.ft);
  let sw=0, sh=0, sa=0; use.forEach((m,i)=>{ sw+=W[i]; sh+=W[i]*T[i][0]; sa+=W[i]*T[i][1]; });
  let gamma=clamp(sh/Math.max(sa,0.1),1.0,1.6), mu=sa/sw;
  const K=MP("prior",2.5); // her takıma lig ortalamasında hayali maç (az veride aşırı tepkiyi önler)
  for(let it=0; it<40; it++){
    const gs={},es={},gc={},ec={};
    names.forEach(n=>{gs[n]=0;es[n]=0;gc[n]=0;ec[n]=0;});
    use.forEach((m,i)=>{ const w=W[i];
      const eh=mu*gamma*att[m.h]*def[m.a], ea=mu*att[m.a]*def[m.h];
      gs[m.h]+=w*T[i][0]; es[m.h]+=w*eh/att[m.h]; gc[m.a]+=w*T[i][0]; ec[m.a]+=w*eh/def[m.a];
      gs[m.a]+=w*T[i][1]; es[m.a]+=w*ea/att[m.a]; gc[m.h]+=w*T[i][1]; ec[m.h]+=w*ea/def[m.h]; });
    const base=mu*Math.sqrt(gamma);
    names.forEach(n=>{ att[n]=(gs[n]+K*base)/(es[n]+K*base/1); def[n]=(gc[n]+K*base)/(ec[n]+K*base/1); });
    const ga=Math.exp(names.reduce((s,n)=>s+Math.log(att[n]),0)/names.length), gd=Math.exp(names.reduce((s,n)=>s+Math.log(def[n]),0)/names.length);
    names.forEach(n=>{ att[n]/=ga; def[n]/=gd; });
    let nh=0,dh=0,na=0,da=0;
    use.forEach((m,i)=>{ const w=W[i]; nh+=w*T[i][0]; dh+=w*att[m.h]*def[m.a]; na+=w*T[i][1]; da+=w*att[m.a]*def[m.h]; });
    mu=na/da; gamma=clamp((nh/dh)/mu,1.0,1.6);
  }
  let g1=0,g=0; use.forEach(m=>{ if(m.ht){ g1+=m.ht[0]+m.ht[1]; g+=m.ft[0]+m.ft[1]; } });
  const h1=clamp((g1+MP("h1",0.44)*60)/(g+60),0.36,0.52);
  const cnt={}; use.forEach(m=>{cnt[m.h]=(cnt[m.h]||0)+1; cnt[m.a]=(cnt[m.a]||0)+1;});
  const t={}; names.forEach(n=>t[n]={att:att[n],def:def[n],n:cnt[n]});
  return { t, mu, gamma, h1, n:use.length, avg:use.reduce((s,m)=>s+m.ft[0]+m.ft[1],0)/use.length };
}

// ---------- Form oku ----------
function readInputs(){
  const num=id=>{ const v=parseFloat(String($(id).value).replace(",",".")); return v>1?v:null; };
  return {
    league:LEAGUES[$("lig").value].n, leagueKey:$("lig").value, leagueAvg:LEAGUES[$("lig").value].g, date:$("tarih").value,
    home:$("hn").value.trim(), away:$("an").value.trim(), hForm:parseForm($("hf").value), aForm:parseForm($("af").value),
    h:{ma:+$("hma").value, md:+$("hmd").value, gk:$("hgk").checked, mo:+$("hmo").value, fa:$("hfa").checked},
    a:{ma:+$("ama").value, md:+$("amd").value, gk:$("agk").checked, mo:+$("amo").value, fa:$("afa").checked},
    odds:{o1:num("o1"), ox:num("ox"), o2:num("o2"), oo:num("oo"), ou:num("ou")}
  };
}

let last=null;
function markets(r, odds){
  const m=[
    ["MS 1", r.H, odds.o1], ["MS X", r.D, odds.ox], ["MS 2", r.A, odds.o2],
    ["Çifte şans 1X", r.H+r.D], ["Çifte şans X2", r.A+r.D], ["Çifte şans 12", r.H+r.A],
    ["1.5 Üst", r.o15], ["1.5 Alt", 1-r.o15], ["2.5 Üst", r.o25, odds.oo], ["2.5 Alt", 1-r.o25, odds.ou],
    ["3.5 Alt", 1-r.o35], ["3.5 Üst", r.o35], ["KG Var", r.btts], ["KG Yok", 1-r.btts],
    ["İY 0.5 Üst", r.h1o05], ["İY 0.5 Alt", 1-r.h1o05], ["İY 1.5 Alt", 1-r.h1o15], ["İY 1.5 Üst", r.h1o15],
    ["2. yarı daha gollü", r.more2], ["1. yarı daha gollü", r.more1]
  ].map(([n,p,o])=>({n,p,o:o||null, edge:o? p*o-1 : null}));
  return m.sort((a,b)=>b.p-a.p);
}
function strength(p){ return p>=0.72?["Güçlü","g"]: p>=0.58?["Orta","m"]: null; }

// Maç senaryosu: İY/MS, ilk golü kim atar, ilk gol dakikası, gol aralığı, sürpriz skor
function scenario(inp, r){
  const R=s=>{ const [a,b]=s.split("-").map(Number); return a>b?"1":a===b?"X":"2"; };
  const fH=r.topH1[0], fF=r.topFT[0];
  const hf=R(fH.s)+"/"+R(fF.s), hfp=(r.htft.find(x=>x[0]===hf)||[0,0])[1];
  const lam=r.lh+r.la, z=r.topFT.find(x=>x.s==="0-0"), p00=z?z.p:Math.exp(-lam);
  const homeFirst=r.lh/lam*(1-p00), awayFirst=r.la/lam*(1-p00);
  const first=homeFirst>=awayFirst?inp.home:inp.away, firstP=Math.max(homeFirst,awayFirst);
  const min=Math.max(3,Math.min(90,Math.round(90*Math.LN2/lam)));
  const pois=k=>Math.exp(-lam)*Math.pow(lam,k)/[1,1,2,6,24,120][k];
  const b01=pois(0)+pois(1), b23=pois(2)+pois(3), b4=Math.max(0,1-b01-b23);
  const bands=[["0-1 gol",b01],["2-3 gol",b23],["4+ gol",b4]].sort((x,y)=>y[1]-x[1]);
  const sur=r.topFT.find(x=>R(x.s)!==R(fF.s) && x.s!==fF.s);
  return {hf, hfp, first, firstP, p00, min, band:bands[0][0], bandP:bands[0][1], sur, more1:r.more1, more2:r.more2, risk:riskPick(inp, r)};
}
// Yüksek oran kutusu: motorun geçmiş kapanış oranlarıyla test edip seçtiği kural (model.params.risk)
function riskPick(inp, r){
  const P=MODEL&&MODEL.params||{}, R=P.risk||{id:"beraberlik",ad:"Beraberlik avcısı",omin:2.8,omax:5,only:["X"],pick:"likely"};
  const st=(MODEL&&MODEL.backtest&&MODEL.backtest.risk&&MODEL.backtest.risk.kurallar||[]).find(x=>x.id===R.id);
  const o=inp.odds||{}; const has=o.o1&&o.ox&&o.o2;
  const NM={"1":"Ev sahibi kazanır (1)","X":"Beraberlik (X)","2":"Deplasman kazanır (2)","Ü2.5":"2.5 Üst","A2.5":"2.5 Alt"};
  let sel;
  if(has){ const inv=[1/o.o1,1/o.ox,1/o.o2], s=inv[0]+inv[1]+inv[2];
    sel=[["1",o.o1,inv[0]/s],["X",o.ox,inv[1]/s],["2",o.o2,inv[2]/s]];
    if(o.oo&&o.ou){ const a=1/o.oo,b=1/o.ou; sel.push(["Ü2.5",o.oo,a/(a+b)],["A2.5",o.ou,b/(a+b)]); } }
  else sel=[["1",1/r.H,r.H],["X",1/r.D,r.D],["2",1/r.A,r.A],["Ü2.5",1/r.o25,r.o25],["A2.5",1/(1-r.o25),1-r.o25]];
  const c=sel.filter(x=>R.only.includes(x[0])&&x[1]>=R.omin&&x[1]<=R.omax);
  if(!c.length) return null;
  const b=R.pick==="maxodds"?c.reduce((a,x)=>x[1]>a[1]?x:a):c.reduce((a,x)=>x[2]>a[2]?x:a);
  const pm=b[0]==="1"?r.H:b[0]==="X"?r.D:b[0]==="2"?r.A:b[0]==="Ü2.5"?r.o25:1-r.o25;
  return {k:b[0], o:b[1], p:pm, name:R.ad, label:NM[b[0]], fair:!has, st:st&&st.son30};
}
function renderPrediction(inp, r){
  const fH=r.topH1[0], f2=r.topH2[0], fF=r.topFT[0];
  const SC=scenario(inp, r);
  const ms=markets(r, inp.odds);
  const strong=ms.filter(x=>!/daha gollü/.test(x.n) || x.p>=0.6).slice(0,7);
  const values=ms.filter(x=>x.edge!=null && x.edge>0.03);
  const q=r.quality, qLbl= q>=0.75?"Yüksek": q>=0.5?"Orta":"Düşük";
  $("out").innerHTML = `
  <div class="board" aria-live="polite">
    <div class="teamsline"><span>${esc(inp.home)}</span><span>${esc(inp.away)}</span></div>
    <div class="scores">
      <div class="sc"><div class="lb">İlk yarı</div><div class="v">${fH.s}</div><div class="p">olasılık ${pct(fH.p)}</div></div>
      <div class="sc"><div class="lb">Maç sonu</div><div class="v">${fF.s}</div><div class="p">olasılık ${pct(fF.p)}</div></div>
      ${SC.risk?`<div class="sc sc-risk"><div class="lb">🔥 Yüksek oran</div><div class="v">${esc(SC.risk.k)}</div><div class="p">oran ${fO(SC.risk.o)} · %${Math.round(SC.risk.p*100)}</div></div>`
        :`<div class="sc sc-hf"><div class="lb">İY / MS</div><div class="v">${SC.hf}</div><div class="p">olasılık ${pct(SC.hfp)}</div></div>`}
    </div>
    ${SC.risk?`<div class="riskn">🔥 <b>${esc(SC.risk.name)}</b>: ${esc(SC.risk.label)}${SC.risk.fair?" (adil oran, piyasa oranı girilmedi)":""}.${SC.risk.st?` Geçmiş ${SC.risk.st.n.toLocaleString("tr-TR")} maçta %${Math.round(SC.risk.st.tutma*100)} tuttu, ort. oran ${SC.risk.st.ort_oran}; uzun vadede getiri %${Math.round(SC.risk.st.getiri*100)}.`:""} Yüksek risk, eğlence amaçlı.</div>`:""}
    <div class="scn">
      <div class="scn-i"><span class="scn-k">2. yarı</span><b>${f2.s}</b><small>${SC.more2>=SC.more1?`2Y daha gollü %${Math.round(SC.more2*100)}`:`İY daha gollü %${Math.round(SC.more1*100)}`}</small></div>
      <div class="scn-i"><span class="scn-k">İlk golü</span><b class="tm">${esc(SC.first)}</b><small>%${Math.round(SC.firstP*100)} · gol yok %${Math.round(SC.p00*100)}</small></div>
      <div class="scn-i"><span class="scn-k">İlk gol dk</span><b>~${SC.min}'</b><small>%50 bu dakikadan önce</small></div>
      <div class="scn-i"><span class="scn-k">Gol aralığı</span><b>${SC.band}</b><small>%${Math.round(SC.bandP*100)} · ort. ${(r.lh+r.la).toFixed(1)} gol</small></div>
      <div class="scn-i scn-s"><span class="scn-k">💎 Sürpriz</span><b>${SC.sur?SC.sur.s:"–"}</b><small>${SC.sur?`%${(SC.sur.p*100).toFixed(1)} · adil oran ${(1/SC.sur.p).toFixed(1)}`:""}</small></div>
      ${SC.risk?`<div class="scn-i"><span class="scn-k">İY / MS</span><b>${SC.hf}</b><small>olasılık %${Math.round(SC.hfp*100)}</small></div>`
        :`<div class="scn-i"><span class="scn-k">İY gol</span><b>${r.h1o05>=.5?"Var":"Yok"}</b><small>İY 0.5 Üst %${Math.round(r.h1o05*100)}</small></div>`}
    </div>
    <div class="xg">Beklenen gol ${fO(r.lh)} – ${fO(r.la)} · İY payı ${pct(r.s)}${r.market?" · oranlarla birleştirildi":""}<br>${({season:"Lig sezonu verisiyle eğitildi",cup:"Avrupa kupası: lig gücü katsayılarıyla",cross:"Farklı ligler: lig gücü katsayılarıyla",form:"Yalnızca son 5 maç formu"})[r.source]||""}</div>
  </div>
  <div class="panel">
    <h3>Maç sonucu</h3>
    <div class="bar3">
      <div class="b1" style="width:${r.H*100}%">1 · ${pct(r.H)}</div>
      <div class="bx" style="width:${r.D*100}%">X · ${pct(r.D)}</div>
      <div class="b2" style="width:${r.A*100}%">2 · ${pct(r.A)}</div>
    </div>
    <div class="mini">
      <div><h3>İlk yarı skoru</h3><div class="list">${r.topH1.map(x=>`<div><span>${x.s}</span><span>${pct(x.p,1)}</span></div>`).join("")}</div></div>
      <div><h3>2. yarı skoru</h3><div class="list">${r.topH2.map(x=>`<div><span>${x.s}</span><span>${pct(x.p,1)}</span></div>`).join("")}</div></div>
      <div><h3>Maç sonu skoru</h3><div class="list">${r.topFT.slice(0,4).map(x=>`<div><span>${x.s}</span><span>${pct(x.p,1)}</span></div>`).join("")}</div></div>
    </div>
    <p class="note">2. yarı skoru yalnızca ikinci yarıda atılan golleri gösterir. Maç sonu = ilk yarı + ikinci yarı.</p>
  </div>
  <div class="panel">
    <h3>İlk yarı / Maç sonu</h3>
    <div class="list">${r.htft.slice(0,5).map(([k,v])=>`<div><span>İY/MS ${k}</span><span>${pct(v,1)}</span></div>`).join("")}</div>
  </div>
  <div class="panel">
    <h3>Oynanabilecek tahminler</h3>
    <div class="tbl"><table><thead><tr><th>Pazar</th><th class="r">Olasılık</th><th class="r">Adil oran</th><th class="r">Durum</th></tr></thead><tbody>
    ${strong.map(x=>{ const st=strength(x.p); return `<tr><td>${x.n}</td><td class="r">${pct(x.p)}</td><td class="r">${fO(1/x.p)}</td><td class="r">${st?`<span class="pill ${st[1]}">${st[0]}</span>`:""}</td></tr>`; }).join("")}
    </tbody></table></div>
    ${values.length?`<h3>Değerli oranlar</h3><div class="list">${values.map(x=>`<div><span>${x.n} @ ${fO(x.o)}</span><span class="pill v">+${pct(x.edge,1)} avantaj</span></div>`).join("")}</div>`:
      (inp.odds.o1?`<p class="note">Girdiğin oranlarda modelin gördüğü belirgin bir değer yok.</p>`:`<p class="note">"Adil oran"dan yüksek bir oran bulursan o seçim matematiksel olarak değerlidir.</p>`)}
  </div>
  <div class="panel">
    <h3>Veri kalitesi: ${qLbl}</h3>
    <div class="meter"><i style="width:${Math.round(q*100)}%"></i></div>
    <p class="note">${!inp.hForm.length||!inp.aForm.length?"Son 5 maç skorlarını girersen tahmin keskinleşir. ":""}${!r.market?"Oran eklemek isabeti ciddi artırır. ":""}Kaydettiğin her maçın sonucunu girdikçe OXXai bu takımları daha iyi tanır.</p>
    <button class="btn" id="saveBtn" type="button">Tahmini kaydet, maç bitince sonucu gir</button>
  </div>`;
  $("saveBtn").onclick=saveMatch;
  $("out").scrollIntoView({behavior: matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth", block:"start"});
}

async function saveMatch(){
  if(!last) return;
  const {inp, r}=last;
  const id=(inp.date||new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Istanbul"}))+"_"+slug(inp.home).slice(0,30)+"_"+slug(inp.away).slice(0,30);
  const doc={ home:inp.home, away:inp.away, league:inp.league, date:inp.date||"", created:Date.now(),
    lh:r.lh, la:r.la, s:r.s,
    pred:{ ht:r.topH1[0].s, h2:r.topH2[0].s, ft:r.topFT[0].s, H:r.H, D:r.D, A:r.A, o25:r.o25, btts:r.btts, htft:r.htft[0][0] },
    result:null };
  $("saveBtn").disabled=true;
  await put("matches", id, doc);
  for(const nm of [inp.home, inp.away]){ const k=slug(nm); const known=findTeam(nm);
    if(!S.teams[k]) await put("teams", k, {name:known?known.name:nm, att:0, def:0, n:0, league:(known&&known.lg)||(!isCup(inp.leagueKey)?inp.leagueKey:null)}); }
  renderAll(); toast("Kaydedildi. Maçtan sonra Sonuçlar sekmesine gir.");
}

// ---------- Öğrenme ----------
async function learn(id, ht, ft, silent){
  const m=S.matches[id]; if(!m||m.result) return;
  const P=structuredClone(S.params); const st=P.stats;
  const [fh,fa]=ft, hasHt=Array.isArray(ht), [hh,ha]=hasHt?ht:[0,0];
  const eh=fh-m.lh, ea=fa-m.la, eta=0.10;
  const hk=slug(m.home), ak=slug(m.away);
  const ht_=Object.assign({name:m.home,att:0,def:0,n:0}, S.teams[hk]), at_=Object.assign({name:m.away,att:0,def:0,n:0}, S.teams[ak]);
  ht_.att=clamp(ht_.att+eta*eh/(m.lh+1),-1,1); at_.def=clamp(at_.def+eta*eh/(m.lh+1),-1,1);
  at_.att=clamp(at_.att+eta*ea/(m.la+1),-1,1); ht_.def=clamp(ht_.def+eta*ea/(m.la+1),-1,1);
  ht_.n++; at_.n++;
  P.homeAdv=clamp(P.homeAdv*Math.exp(0.02*(eh-ea)/(m.lh+m.la+1)),1.0,1.6);
  P.scale=clamp(P.scale*Math.exp(0.01*(eh+ea)/(m.lh+m.la+1)),0.8,1.25);
  if(hasHt){ st.g1+=hh+ha; st.g+=fh+fa; P.h1=clamp((st.g1+0.44*40)/(st.g+40),0.36,0.52); }
  // Karne
  const R=(a,b)=>a>b?"1":a===b?"X":"2", res=R(fh,fa), pr=m.pred;
  const hit={ ft:pr.ft===fh+"-"+fa, ht:hasHt?pr.ht===hh+"-"+ha:null, h2:hasHt?pr.h2===(fh-hh)+"-"+(fa-ha):null };
  const best=[["1",pr.H],["X",pr.D],["2",pr.A]].sort((a,b)=>b[1]-a[1])[0][0];
  hit.r=best===res; hit.htft=hasHt?pr.htft===R(hh,ha)+"/"+res:null;
  hit.ou=(pr.o25>=0.5)===(fh+fa>2); hit.btts=(pr.btts>=0.5)===(fh>0&&fa>0);
  const brier=(pr.H-(res==="1"))**2+(pr.D-(res==="X"))**2+(pr.A-(res==="2"))**2;
  if(st.nh==null) st.nh=st.n;
  st.n++; st.ft+=hit.ft; st.r1x2+=hit.r; st.ou25+=hit.ou; st.btts+=hit.btts; st.brier+=brier;
  if(hasHt){ st.nh++; st.ht+=hit.ht; st.h2+=hit.h2; st.htft+=hit.htft; }
  await put("matches", id, Object.assign({}, m, {result:{ht:hasHt?ht:null, ft, hit, auto:!!silent}}));
  await put("teams", hk, ht_); await put("teams", ak, at_);
  await put("model", "params", P);
  renderAll(); if(!silent) toast("Sonuç işlendi, model güncellendi");
}

// ---------- Ekranlar ----------
function renderAll(){ renderTeams(); renderResults(); renderKarne(); }
function renderTeams(){ /* öneriler canlı olarak S.teams + TEAMS'ten üretilir */ }

// ---------- Takım veritabanı ve otomatik lig ----------
const LEAGUES={ tr1:{n:"Süper Lig",g:2.70}, tr2:{n:"TFF 1. Lig",g:2.60}, en:{n:"Premier League",g:2.85}, es:{n:"La Liga",g:2.55},
  it:{n:"Serie A",g:2.65}, de:{n:"Bundesliga",g:3.15}, fr:{n:"Ligue 1",g:2.75}, nl:{n:"Eredivisie",g:3.10}, pt:{n:"Liga Portugal",g:2.55},
  eu:{n:"Avrupa kupası",g:2.95}, xx:{n:"Diğer",g:2.70} };
const RAW={
 tr1:"Galatasaray|gs,cimbom;Fenerbahçe|fb,fener;Beşiktaş|bjk,kartal;Trabzonspor|ts;Başakşehir|ibfk,istanbul basaksehir;Samsunspor;Göztepe;Eyüpspor;Kasımpaşa;Kayserispor;Konyaspor;Alanyaspor;Antalyaspor;Gaziantep FK|gaziantep;Kocaelispor;Gençlerbirliği;Çaykur Rizespor|rize,rizespor;Fatih Karagümrük|karagumruk",
 tr2:"Sivasspor;Bodrumspor;Hatayspor;Adana Demirspor|ads;Pendikspor;Sakaryaspor;Bandırmaspor;Erzurumspor;Amedspor;Iğdır FK;Ankaragücü|mke;Boluspor;Manisa FK;Esenler Erokspor;Keçiörengücü;Ümraniyespor;Çorum FK;Serikspor;Sarıyer;İstanbulspor;Vanspor",
 en:"Arsenal;Aston Villa;Bournemouth;Brentford;Brighton;Burnley;Chelsea;Crystal Palace;Everton;Fulham;Leeds United|leeds;Liverpool;Manchester City|man city,city;Manchester United|man utd,man united;Newcastle United|newcastle;Nottingham Forest|forest;Sunderland;Tottenham|spurs;West Ham;Wolverhampton|wolves;Leicester City;Southampton;Ipswich Town",
 es:"Real Madrid;Barcelona|barca,barça;Atlético Madrid|atletico;Athletic Bilbao|athletic club;Real Sociedad;Real Betis|betis;Sevilla;Villarreal;Valencia;Girona;Celta Vigo;Osasuna;Mallorca;Rayo Vallecano;Getafe;Alavés;Espanyol;Elche;Levante;Real Oviedo",
 it:"Inter|internazionale;Milan|ac milan;Juventus|juve;Napoli;Roma;Lazio;Atalanta;Fiorentina;Bologna;Torino;Genoa;Udinese;Lecce;Cagliari;Parma;Como;Verona|hellas verona;Sassuolo;Cremonese;Pisa",
 de:"Bayern München|bayern,munih;Borussia Dortmund|dortmund,bvb;Bayer Leverkusen|leverkusen;RB Leipzig|leipzig;Eintracht Frankfurt|frankfurt;VfB Stuttgart|stuttgart;SC Freiburg|freiburg;Wolfsburg;Borussia Mönchengladbach|gladbach;Werder Bremen|bremen;Hoffenheim;Mainz 05|mainz;Union Berlin;Augsburg;Heidenheim;St. Pauli;Hamburger SV|hamburg;1. FC Köln|koln,koeln",
 fr:"Paris Saint-Germain|psg;Marseille|om;Monaco;Lille;Lyon|ol;Nice;Lens;Rennes;Strasbourg;Nantes;Toulouse;Brest;Auxerre;Angers;Le Havre;Lorient;Paris FC;Metz",
 nl:"Ajax;PSV;Feyenoord;AZ Alkmaar|az;Twente;Utrecht",
 pt:"Benfica;Porto;Sporting CP|sporting lizbon,sporting;Braga;Vitória Guimarães|guimaraes",
 xx:"Celtic;Rangers;Club Brugge|brugge;Olympiacos;Panathinaikos;Dinamo Zagreb;Red Bull Salzburg|salzburg;Shakhtar Donetsk|shakhtar;Kızılyıldız|crvena zvezda,red star;Kopenhag|copenhagen"
};
const norm=s=>slug(s).replace(/-/g," ");
const TEAMS=[]; for(const [lg,str] of Object.entries(RAW)) for(const part of str.split(";")){ const [name,al]=part.split("|"); TEAMS.push({name, lg, keys:[norm(name), ...(al?al.split(",").map(norm):[])]}); }
// Sezon verisi data/season.json'dan, öğrenilmiş ayarlar data/model.json'dan yüklenir
let SEASON = {}, MODEL = null, HISTORY = [];
const FIT = {};
const FORM = new Map(); // slug -> {lg, list, asOf}
const curTeams = new Set();
function MP(k, d){ return MODEL && MODEL.params && MODEL.params[k]!=null ? MODEL.params[k] : d; }
function isCup(lg){ return !!(SEASON[lg] && SEASON[lg].cup) || lg==="eu"; }
function buildSeason(){
  const coreC=new Map(), core=s=>{ let v=coreC.get(s); if(v===undefined){ v=norm(s).split(" ").filter(w=>!["fc","sc","sv","ac","as","afc","cf","rc","ssc","1"].includes(w)).join(" "); coreC.set(s,v); } return v; };   // v118: önbellekli
  // YH-60: dizinli arama — TEAMS sırasında anahtarı / çekirdeği taşıyan İLK takım (eski TEAMS.find ile birebir)
  const TI=new Map(), KI=new Map(), CI=new Map();
  const ixKey=(t,k)=>{ const i=TI.get(t), a=KI.get(k), c=core(k), b=CI.get(c); if(a===undefined||i<a) KI.set(k,i); if(b===undefined||i<b) CI.set(c,i); };
  TEAMS.forEach((t,i)=>TI.set(t,i)); TEAMS.forEach(t=>t.keys.forEach(k=>ixKey(t,k)));
  const addKey=(t,k)=>{ t.keys.push(k); ixKey(t,k); };
  const findOrAdd=(name, lg)=>{ const nn=norm(name), cn=core(name);
    let i=KI.get(nn); if(i===undefined) i=CI.get(cn);
    let t=i===undefined ? undefined : TEAMS[i];
    if(!t){ t={name, lg, keys:[]}; TI.set(t,TEAMS.length); TEAMS.push(t); addKey(t,norm(name)); }
    return t;
  };
  const lastFive=(ms,name)=>ms.filter(m=>m.h===name||m.a===name).slice(-5).reverse()
    .map(m=>m.h===name ? {s:m.ft[0]+"-"+m.ft[1], ha:"H", opp:m.a, d:m.d} : {s:m.ft[1]+"-"+m.ft[0], ha:"A", opp:m.h, d:m.d});
  // 1) Lig adları ve maçlar
  for(const [lg, d] of Object.entries(SEASON)){
    if(!LEAGUES[lg]) LEAGUES[lg]={n:d.name||lg, g:2.7};
    else if(d.name) LEAGUES[lg].n=d.name;
    if(d.espn && typeof ESPN!=="undefined" && !ESPN[lg]) ESPN[lg]=d.espn;     // ESPN'den gelen ek ligler: canlı skor için
    d.matches=(d.matches||[]).filter(m=>m && m.ft && m.ft.length===2).sort((a,b)=>a.d<b.d?-1:1);
  }
  // 2) Yurt içi ligler: takımlar, form, model
  for(const [lg, d] of Object.entries(SEASON)){
    if(d.cup) continue;
    const ms=d.matches, lastSeason=ms.reduce((a,m)=>Math.max(a,m.season||0),0);
    const cur=ms.filter(m=>!m.season || m.season===lastSeason);
    for(const name of (d._o||new Set(cur.flatMap(m=>[m.h,m.a])))){
      curTeams.add(name);
      const t=findOrAdd(name, lg); t.lg=lg; t.name=name; t.cur=true; if(!t.keys.includes(norm(name))) addKey(t,norm(name));
      FORM.set(slug(name), {lg, list:lastFive(ms,name), asOf:d.asOf});
    }
    const fit=d._fit||fitLeague(ms);   // v118: d._fit = robotun data/ratings.json'a yazdığı aynı hesap
    if(fit){ if(!d._fit) fit.avg = cur.length ? cur.reduce((s,m)=>s+m.ft[0]+m.ft[1],0)/cur.length : fit.avg; FIT[lg]=fit; LEAGUES[lg].g=+fit.avg.toFixed(2); }
  }
  // 3) Avrupa kupaları: ligi olmayan takımları da tanı
  for(const [lg, d] of Object.entries(SEASON)){
    if(!d.cup) continue;
    for(const name of (d._o||new Set(d.matches.flatMap(m=>[m.h,m.a])))){
      const t=findOrAdd(name, null);
      if(!t.cur){ t.cupOnly=true; t.cur=true; if(!FORM.has(slug(t.name))) FORM.set(slug(t.name), {lg, list:lastFive(d.matches,name), asOf:d.asOf}); }
    }
  }
  for(const t of TEAMS){ if(SEASON[t.lg] && !t.cur) t.lg = t.lg==="tr1" ? "tr2" : null; }
  // 4) Lig seçim listesi: kupalar, büyük ligler, sonra diğerleri
  const sel=$("lig"), keep=sel.value;
  const cups=Object.keys(SEASON).filter(l=>SEASON[l].cup), doms=Object.keys(SEASON).filter(l=>!SEASON[l].cup);
  const top=["tr1","en","es","it","de","fr","nl","pt","be","gr","sc"].filter(l=>doms.includes(l));
  const rest=doms.filter(l=>!top.includes(l)).sort((a,b)=>LEAGUES[a].n.localeCompare(LEAGUES[b].n,"tr"));
  const opt=l=>`<option value="${l}">${esc(LEAGUES[l].n)}</option>`;
  if(doms.length){
    sel.innerHTML=`<optgroup label="Avrupa kupaları">${cups.map(opt).join("")}<option value="eu">Diğer Avrupa / karşılıklı lig maçı</option></optgroup>`
      +`<optgroup label="Büyük ligler">${top.map(opt).join("")}</optgroup>`
      +`<optgroup label="Diğer ligler">${rest.map(opt).join("")}<option value="tr2">TFF 1. Lig</option><option value="xx">Listede olmayan lig</option></optgroup>`;
    sel.value = [...sel.options].some(o=>o.value===keep) ? keep : (top[0]||"xx");
  }
}
let LOGOS={};
async function loadData(fresh){
  const q=fresh?("?t="+Date.now()):"";
  const get=async (u)=>{ try{ const r=await fetch(u+q,{cache:fresh?"no-store":"no-cache"}); return r.ok? await r.json() : null; }catch(e){ return null; } };
  const [rt,m,h,l]=await Promise.all([get("data/ratings.json"), get("data/model.json"), get("data/history.json"), get("data/logos.json")]);
  let s=(typeof oxxRatingsSeason==="function")?oxxRatingsSeason(rt,m):null;   // v118: season.json (3,8 MB) yalnız gerekince, arka planda
  if(!s) s=await get("data/season.json");
  if(fresh && !s) return false;
  SEASON=s||{}; MODEL=m; HISTORY=Array.isArray(h)?h:[]; LOGOS=l||LOGOS||{};
  if(MODEL && MODEL.params){ S.params.rho = MODEL.params.rho; }
  buildSeason();
  try{ if(typeof oxxSeason!=="undefined") oxxSeason.after(); }catch(e){}
  return true;
}
function formFor(name){ const t=findTeam(name); return t ? FORM.get(slug(t.name)) || null : null; }
function fillForm(side){
  const inp=$(side==="h"?"hn":"an"), box=$(side==="h"?"hf":"af"), info=$(side==="h"?"hfi":"afi");
  const f=formFor(inp.value);
  if(typeof updateCrest==="function") updateCrest(side);
  if(!f){ info.innerHTML=""; return; }
  box.value=f.list.map(m=>m.s).join(" ");
  info.innerHTML=f.list.map(m=>{ const [a,b]=m.s.split("-").map(Number); const r=a>b?"G":a===b?"B":"M";
    return `<span class="fm ${r}" title="${esc((m.ha==="H"?"İç saha: ":"Deplasman: ")+m.opp+" "+m.s+(m.d?" · "+m.d:""))}">${r}</span>`; }).join("")
    + `<span class="hint">${esc(f.asOf?fD(f.asOf):"")} itibarıyla</span>`;
}
function allTeams(){
  const map=new Map(TEAMS.map(t=>[slug(t.name),t]));
  for(const t of Object.values(S.teams)) if(t.name && !map.has(slug(t.name))) map.set(slug(t.name),{name:t.name, lg:t.league||null, keys:[norm(t.name)]});
  return [...map.values()];
}
function _ftTara(n, all){   // YH-49: özgün doğrusal tarama (yedek yol ve eşitlik sınaması için)
  return all.find(t=>t.keys.includes(n)) || all.find(t=>t.cur && t.keys.some(k=>k.startsWith(n+" "))) || null; }
// YH-49: dizin — tam anahtar → ilk takım; güncel takımlarda her boşluktan önceki önek → ilk takım (k.startsWith(n+" ") ile aynı).
// buildSeason sırasında (takım anahtarları / cur değişirken) dizin kullanılmaz; bittiğinde kuşak artar ve dizin yeniden kurulur.
var _ftGen=0, _ftInB=0, _ftDz=null;
function _ftDizin(all){
  if(_ftDz && _ftDz.all===all && _ftDz.gen===_ftGen && _ftDz.n===all.length) return _ftDz;
  const tam=new Map(), on=new Map(); let ok=true;
  for(const t of all){ const ks=t && t.keys; if(!Array.isArray(ks)){ ok=false; break; }
    for(const k of ks){ if(typeof k!=="string"){ ok=false; break; } if(!tam.has(k)) tam.set(k,t);
      if(t.cur) for(let i=k.indexOf(" "); i>=0; i=k.indexOf(" ",i+1)){ const p=k.slice(0,i); if(!on.has(p)) on.set(p,t); } }
    if(!ok) break; }
  _ftDz={all, gen:_ftGen, n:all.length, tam, on, ok}; return _ftDz;
}
buildSeason=(function(_o){ return function(){ _ftInB++; try{ return _o.apply(this,arguments); } finally{ _ftInB--; _ftGen++; } }; })(buildSeason);
function findTeam(name){ const n=norm(name); if(!n) return null; const all=allTeams();
  if(!_ftInB){ const D=_ftDizin(all); if(D.ok) return D.tam.get(n) || D.on.get(n) || null; }
  return _ftTara(n, all); }
function searchTeams(q){
  const n=norm(q); const list=allTeams(); if(!n) return list.filter(t=>S.teams[slug(t.name)]).slice(0,8);
  const scored=[]; for(const t of list){ let s=0;
    for(const k of t.keys){ if(k===n) s=Math.max(s,4); else if(k.startsWith(n)) s=Math.max(s,3); else if(k.split(" ").some(w=>w.startsWith(n))) s=Math.max(s,2); else if(k.includes(n)) s=Math.max(s,1); }
    if(s) scored.push([s + (S.teams[slug(t.name)]?0.5:0), t]); }
  return scored.sort((a,b)=>b[0]-a[0]||a[1].name.localeCompare(b[1].name,"tr")).slice(0,8).map(x=>x[1]);
}
let ligManual=false;
function autoLeague(){
  if(ligManual) return;
  const h=findTeam($("hn").value), a=findTeam($("an").value);
  const lh=h&&h.lg, la=a&&a.lg; let lg=null;
  // İki takım bu sezon aynı Avrupa kupasında oynadıysa o kupa seçilir
  const inCup=Object.keys(SEASON).find(l=>SEASON[l].cup && h && a && SEASON[l].matches.some(m=>m.h===h.name||m.a===h.name) && SEASON[l].matches.some(m=>m.h===a.name||m.a===a.name));
  if(h&&a&&(h.cupOnly||a.cupOnly||(lh&&la&&lh!==la))) lg = inCup || (lh&&la&&lh.startsWith("tr")&&la.startsWith("tr") ? "tr1" : "eu");
  else if(lh&&la) lg = lh;
  else lg = lh||la||inCup||null;
  if(lg){ $("lig").value=lg; $("ligHint").textContent="Otomatik seçildi: "+(LEAGUES[lg]?LEAGUES[lg].n:"Avrupa kupası"); }
  else $("ligHint").textContent="Takım listede yok, ligi kendin seç";
}
$("lig").addEventListener("change",()=>{ ligManual=true; $("ligHint").textContent="Elle seçildi"; });
function setupAC(id){
  const inp=$(id), ul=$(id+"-l"); let items=[], idx=-1;
  const close=()=>{ ul.hidden=true; inp.setAttribute("aria-expanded","false"); idx=-1; };
  const pick=t=>{ inp.value=t.name; close(); ligManual=false; autoLeague(); fillForm(id[0]); };
  inp.addEventListener("change",()=>{ if(findTeam(inp.value)) fillForm(id[0]); });
  const draw=()=>{ items=searchTeams(inp.value);
    if(!items.length){ close(); return; }
    ul.innerHTML=items.map((t,i)=>`<li role="option" id="${id}-o${i}" aria-selected="${i===idx}"><span class="nm">${typeof logoFor==="function"&&logoFor(t.name)?`<img src="${esc(logoFor(t.name))}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`:""}<b>${esc(t.name)}</b></span><span>${t.lg?esc(LEAGUES[t.lg].n):"Diğer lig"}</span></li>`).join("");
    ul.hidden=false; inp.setAttribute("aria-expanded","true"); };
  inp.addEventListener("input",()=>{ idx=-1; draw(); ligManual=false; autoLeague(); });
  inp.addEventListener("focus",draw);
  inp.addEventListener("blur",()=>setTimeout(close,150));
  inp.addEventListener("keydown",e=>{
    if(ul.hidden) return;
    if(e.key==="ArrowDown"){ idx=Math.min(items.length-1,idx+1); draw(); e.preventDefault(); }
    else if(e.key==="ArrowUp"){ idx=Math.max(0,idx-1); draw(); e.preventDefault(); }
    else if(e.key==="Enter" && idx>=0){ pick(items[idx]); e.preventDefault(); }
    else if(e.key==="Escape") close();
  });
  ul.addEventListener("pointerdown",e=>{ const li=e.target.closest("li"); if(!li) return; e.preventDefault(); pick(items[[...ul.children].indexOf(li)]); });
}
setupAC("hn"); setupAC("an");
function renderResults(){
  const all=Object.entries(S.matches).sort((a,b)=>(b[1].created||0)-(a[1].created||0));
  const pend=all.filter(([,m])=>!m.result), done=all.filter(([,m])=>m.result);
  $("pending").innerHTML = pend.length ? pend.map(([id,m])=>`
    <div class="panel match" data-id="${esc(id)}">
      <div class="t">${esc(m.home)} – ${esc(m.away)}</div>
      <div class="note">${esc(m.league||"")} ${esc(m.date||"")} · Tahmin İY ${m.pred.ht} · 2Y ${m.pred.h2} · MS ${m.pred.ft}</div>
      <div class="row">
        <label>İlk yarı skoru <input id="ht_${esc(id)}" placeholder="1-0" inputmode="text"></label>
        <label>Maç sonu skoru <input id="ft_${esc(id)}" placeholder="2-1" inputmode="text"></label>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn sm" data-act="learn">Kaydet ve öğren</button>
        <button class="btn sm ghost" data-act="del">Sil</button>
      </div>
    </div>`).join("") : `<div class="panel"><p class="note">Bekleyen maç yok. Tahmin sekmesinde bir tahmin yapıp "Tahmini kaydet"e bas.</p></div>`;
  $("done").innerHTML = done.length ? done.slice(0,40).map(([,m])=>{ const h=m.result.hit||{}; const p=(ok,t)=>ok==null?"":`<span class="pill ${ok?"g":"x"}">${t}</span>`;
    return `<div class="match"><div class="t">${esc(m.home)} ${m.result.ft[0]}-${m.result.ft[1]} ${esc(m.away)} ${m.result.ht?`<span class="note">(İY ${m.result.ht[0]}-${m.result.ht[1]})</span>`:""}${m.result.auto?` <span class="pill m">Otomatik</span>`:""}</div>
    <div style="display:flex;gap:6px;flex-wrap:wrap">${p(h.ht,"İY skor")}${p(h.h2,"2Y skor")}${p(h.ft,"MS skor")}${p(h.r,"1X2")}${p(h.htft,"İY/MS")}${p(h.ou,"2.5")}${p(h.btts,"KG")}</div></div>`; }).join("")
    : `<p class="note">Henüz sonuçlanan maç yok.</p>`;
}
// ---------- Motor: veri, otonom öğrenme, kendi kendini test ----------
let btLg="tr1";
function lsGet(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } }
function lsSet(k,v){ try{ localStorage.setItem(k,v); }catch(e){} }
function runBacktest(){}

let grading=false;
async function autoGrade(){
  if(grading) return; grading=true;
  try{
    for(const [id,m] of Object.entries(S.matches)){
      if(m.result) continue;
      const h=findTeam(m.home), a=findTeam(m.away); if(!h||!a||!SEASON[h.lg]) continue;
      const from=m.date || new Date(m.created||0).toISOString().slice(0,10);
      const minD=new Date(Date.parse(from)-864e5).toISOString().slice(0,10);
      const hit=SEASON[h.lg].matches.find(x=>x.h===h.name && x.a===a.name && x.d>=minD);
      if(hit) await learn(id, hit.ht||null, hit.ft, true);
    }
  } finally { grading=false; }
}

function spark(vals, fmt){
  if(vals.length<2) return `<p class="note">Öğrenme eğrisi birkaç güncellemeden sonra burada çizilir.</p>`;
  const W=300,H=70,p=6, mn=Math.min(...vals), mx=Math.max(...vals), rg=(mx-mn)||1;
  const pts=vals.map((v,i)=>[p+i*(W-2*p)/(vals.length-1), H-p-(v-mn)/rg*(H-2*p)]);
  const d=pts.map((q,i)=>(i?"L":"M")+q[0].toFixed(1)+" "+q[1].toFixed(1)).join(" ");
  const L=pts[pts.length-1];
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="70" role="img" aria-label="Öğrenme eğrisi">
    <path d="${d}" fill="none" stroke="var(--pitch)" stroke-width="2"/>
    <circle cx="${L[0]}" cy="${L[1]}" r="3.5" fill="var(--lime)"/></svg>
    <div class="list"><div><span>İlk ölçüm</span><span>${fmt(vals[0])}</span></div><div><span>Son ölçüm</span><span>${fmt(vals[vals.length-1])}</span></div></div>`;
}

function renderKarne(){
  const P=S.params, st=P.stats, n=st.n||0, nh=st.nh==null?n:st.nh;
  const r=(k,den)=>den?pct(st[k]/den):"–";
  const lgs=Object.keys(SEASON);
  const curM=MODEL&&MODEL.leagues?Object.values(MODEL.leagues).reduce((s,l)=>s+(l.n||0),0):0;
  const allM=lgs.reduce((s,l)=>s+SEASON[l].matches.length,0);
  const fit=FIT[btLg];
  const rows=fit?Object.entries(fit.t).filter(([name])=>FORM.has(slug(name))&&curTeams.has(name)).map(([name,t])=>({name,att:t.att,def:t.def,n:t.n,pw:t.att/t.def})).sort((a,b)=>b.pw-a.pw):[];
  const bt=MODEL&&MODEL.backtest||null, b=k=>bt&&bt[k]!=null?pct(bt[k]):"–";
  const mp=MODEL&&MODEL.params||{};
  $("karne").innerHTML=`
  <div class="panel">
    <h2>Veri motoru</h2>
    <div class="list">
      <div><span>Son otomatik güncelleme</span><span>${esc(MODEL?MODEL.updated:"–")}</span></div>
      <div><span>Bu sezon eğitimdeki maç</span><span>${curM||"–"}</span></div>
      <div><span>Toplam eğitim maçı (2 sezon)</span><span>${allM}</span></div>
      <div><span>Güncelleme sıklığı</span><span>Günde 3 kez</span></div>
    </div>
    <div class="tbl"><table><thead><tr><th>Lig</th><th class="r">Bu sezon</th><th class="r">Son maç</th></tr></thead><tbody>
      ${lgs.map(l=>{ const L=MODEL&&MODEL.leagues&&MODEL.leagues[l]; return `<tr><td>${esc(LEAGUES[l].n)}</td><td class="r">${L?L.n:"–"}</td><td class="r">${esc(SEASON[l].asOf?fD(SEASON[l].asOf):"")}</td></tr>`; }).join("")}
    </tbody></table></div>
    <p class="note">Sonuçlar ve oranlar her sabah football-data.co.uk'tan otomatik indirilir, model yeniden eğitilir ve sayfa güncellenir. Claude'a veya başka bir servise bağlı değildir.</p>
  </div>
  <div class="panel">
    <h2>Kendi kendini test</h2>
    <p class="note">Her güncellemede OXXai, iki sezonun her maçını yalnızca o haftadan önceki sonuçlarla eğitilmiş haliyle tahmin eder ve gerçekle karşılaştırır. Ayarlarını bu testte en az hata verecek şekilde kendisi seçer.</p>
    ${bt?`<div class="stats">
      <div class="stat"><div class="k">1X2 doğru · ${bt.n} maç</div><div class="n">${b("r1x2")}</div></div>
      <div class="stat"><div class="k">Brier (düşük iyi)</div><div class="n">${bt.brier.toFixed(3)}</div></div>
      <div class="stat"><div class="k">2.5 Alt/Üst doğru</div><div class="n">${b("ou25")}</div></div>
      <div class="stat"><div class="k">KG Var/Yok doğru</div><div class="n">${b("btts")}</div></div>
      <div class="stat"><div class="k">İlk yarı net skor</div><div class="n">${b("ht_exact")}</div></div>
      <div class="stat"><div class="k">2. yarı net skor</div><div class="n">${b("h2_exact")}</div></div>
      <div class="stat"><div class="k">Maç sonu net skor</div><div class="n">${b("ft_exact")}</div></div>
      <div class="stat"><div class="k">Log-loss (düşük iyi)</div><div class="n">${bt.logloss.toFixed(3)}</div></div>
    </div>
    ${bt.score_test?(()=>{ const T=bt.score_test, A=T.mod, C=T.tutarli, row=(n,x)=>`<tr><td>${n}</td><td class="r">${pct(x.exact,1)}</td><td class="r">${pct(x.res,1)}</td><td class="r">${pct(x.ou,1)}</td><td>${x.top.slice(0,4).map(t=>esc(t[0])).join(", ")}</td></tr>`;
      return `<h3 style="margin-top:14px">Skor sağlık testi · ${bt.n} geçmiş maç</h3>
      <p class="note">Her maç hiç oynanmamış gibi tahmin edildi ve gerçek skorla eşleştirildi. Düz "en olası skor" neredeyse her maça 1-1 diyordu; OXXai artık sonuç ve alt/üst tahminiyle uyumlu skoru kullanıyor. Seçilen: <b>${T.secilen==="tutarli"?"Tutarlı skor":"En olası skor"}</b>.</p>
      <div class="tbl"><table><thead><tr><th>Yöntem</th><th class="r">Net skor</th><th class="r">Skor→1X2</th><th class="r">Skor→2.5</th><th>En sık</th></tr></thead><tbody>${row("En olası skor (eski)",A)}${row("Tutarlı skor (yeni)",C)}</tbody></table></div>`; })():""}
    ${MODEL.market?`<p class="note">Oran girildiğinde: geçmiş ${MODEL.market.n} maçta model+piyasa karışımı log-loss ${MODEL.market.model_market_logloss}, yalnız piyasa ${MODEL.market.market_logloss}. Öğrenilen piyasa ağırlığı %${Math.round((mp.marketW||0)*100)}.</p>`:""}
    <p class="note">Kıyas: rastgele 1X2 %33 tutar, Brier 0.667 verir. İyi modeller 1X2'de %48–55, Brier'de 0.58–0.60 civarındadır.</p>`
    :`<p class="note">İlk otomatik güncellemeden sonra test sonuçları burada görünür.</p>`}
  </div>
  <div class="panel">
    <h2>Öğrenme eğrisi</h2>
    <p class="note">Her güncellemedeki 1X2 isabeti. Veri biriktikçe ve ayarlar iyileştikçe yükselmesi beklenir.</p>
    ${spark(HISTORY.map(h=>h.r1x2), v=>pct(v,1))}
    <div class="list">
      <div><span>Zaman ağırlığı (yarı ömür)</span><span>${mp.decay?Math.round(Math.log(2)/mp.decay)+" gün":"–"}</span></div>
      <div><span>Form (son 5 maç) ağırlığı</span><span>${mp.formW!=null?"%"+Math.round(mp.formW*100):"–"}</span></div>
      <div><span>Gollerin ilk yarı payı</span><span>${mp.h1?pct(mp.h1,1):"–"}</span></div>
      <div><span>Düşük skor düzeltmesi (rho)</span><span>${mp.rho!=null?mp.rho:"–"}</span></div>
    </div>
  </div>
  <div class="panel">
    <h2>Kaydettiğin tahminler</h2>
    <p class="note">${n} maç değerlendirildi. 6 ligdeki maçların sonucu otomatik işlenir.</p>
    ${n?`<div class="stats">
      <div class="stat"><div class="k">1X2 doğru</div><div class="n">${r("r1x2",n)}</div></div>
      <div class="stat"><div class="k">Maç sonu net skor</div><div class="n">${r("ft",n)}</div></div>
      <div class="stat"><div class="k">İlk yarı net skor</div><div class="n">${r("ht",nh)}</div></div>
      <div class="stat"><div class="k">2.5 Alt/Üst doğru</div><div class="n">${r("ou25",n)}</div></div>
    </div>`:""}
  </div>
  <div class="panel">
    <h2>Takım güçleri</h2>
    <label>Lig <select id="btLg">${lgs.map(l=>`<option value="${l}" ${l===btLg?"selected":""}>${esc(LEAGUES[l].n)}</option>`).join("")}</select></label>
    ${fit?`<div class="list">
      <div><span>Ev sahibi gol avantajı</span><span>×${fO(fit.gamma)}</span></div>
      <div><span>Gollerin ilk yarıdaki payı</span><span>${pct(fit.h1,1)}</span></div>
      <div><span>Maç başı gol (bu sezon)</span><span>${fO(fit.avg)}</span></div>
    </div>
    <div class="tbl"><table><thead><tr><th>Takım</th><th class="r">Hücum</th><th class="r">Savunma</th></tr></thead><tbody>
    ${rows.map(t=>`<tr><td>${esc(t.name)}</td><td class="r">${(t.att*100).toFixed(0)}</td><td class="r">${(100/t.def).toFixed(0)}</td></tr>`).join("")}
    </tbody></table></div>
    <p class="note">100 = lig ortalaması. Hücumu yüksek takım çok gol atar, savunması yüksek takım az gol yer.</p>`
    :`<p class="note">Bu lig için yeterli maç yok.</p>`}
  </div>`;
  const sel=$("btLg"); if(sel) sel.onchange=()=>{ btLg=sel.value; renderKarne(); };
}

// ---------- Olaylar ----------
$("f").addEventListener("submit", e=>{
  e.preventDefault();
  const inp=readInputs();
  if(!inp.home||!inp.away){ toast("İki takımın adını da yaz"); return; }
  const r=predict(inp); last={inp,r}; $("sampleNote").hidden=true;
  const steps=["Son 5 maç form verisi işleniyor","Eksik oyuncu ve kaleci etkisi hesaplanıyor","Ev avantajı ve lig gol ortalaması uygulanıyor",
    inp.odds.o1?"Piyasa oranları modele katılıyor":"Öğrenilen takım güçleri yükleniyor","İlk yarı ve ikinci yarı Poisson matrisleri kuruluyor","Olasılıklar birleştiriliyor"];
  if(matchMedia("(prefers-reduced-motion: reduce)").matches){ renderPrediction(inp, r); return; }
  const btn=e.submitter||$("f").querySelector("button[type=submit]"); btn.disabled=true;
  $("out").innerHTML=`<div class="scan" id="scan"></div>`; $("out").scrollIntoView({behavior:"smooth",block:"start"});
  let i=0; const tick=()=>{ if(!$("scan")){ btn.disabled=false; return; } $("scan").innerHTML=steps.map((t,k)=>`<div class="${k<i?"ok":k===i?"run":""}">${t}</div>`).join("");
    if(i++<steps.length) setTimeout(tick,140); else { btn.disabled=false; renderPrediction(inp, r); } };
  tick();
});
$("pending").addEventListener("click", e=>{
  const b=e.target.closest("button[data-act]"); if(!b) return;
  const card=b.closest("[data-id]"), id=card.dataset.id;
  if(b.dataset.act==="del"){
    if(b.dataset.sure){ del(id).then(renderAll); } else { b.dataset.sure="1"; b.textContent="Silmek için tekrar bas"; }
    return;
  }
  const ht=parseForm(card.querySelector(`[id="ht_${CSS.escape(id)}"]`).value)[0], ft=parseForm(card.querySelector(`[id="ft_${CSS.escape(id)}"]`).value)[0];
  if(!ht||!ft){ toast("Skorları 1-0 biçiminde yaz"); return; }
  if(ht[0]>ft[0]||ht[1]>ft[1]){ toast("İlk yarı skoru maç sonundan büyük olamaz"); return; }
  b.disabled=true; learn(id, ht, ft);
});
document.querySelectorAll("nav button").forEach(b=>b.addEventListener("click",()=>{
  document.querySelectorAll("nav button").forEach(x=>x.removeAttribute("aria-current"));
  b.setAttribute("aria-current","page");
  document.querySelectorAll("section.view").forEach(s=>s.hidden = s.id!=="v-"+b.dataset.v);
  window.scrollTo(0,0);
}));

// Örnek doldurma
$("tarih").value=new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Istanbul"});
$("hn").value="Galatasaray"; $("hf").value="3-1 2-0 1-1 2-1 0-1";
$("an").value="Fenerbahçe"; $("af").value="2-1 1-1 3-0 0-2 2-2";
(async()=>{ await initStore(); renderAll(); await loadData(); autoLeague(); fillForm("h"); fillForm("a");
if(FORM.size) $("sampleNote").textContent="Son 5 maç skorları takımı seçince otomatik dolar. Eksik ve cezalı oyuncuları kendin işaretle.";
renderAll(); autoGrade(); if(typeof paintAge==="function"){ paintAge(); updateCrest("h"); updateCrest("a"); } })();
if("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(()=>{});

// =====================================================================
// OXXai v2: ayarlar, ses, sesli anlatım, canlı skor, gol uyarısı, paylaşım
// =====================================================================
const PREF_KEY="bulutoxx-prefs";
const PREFS=Object.assign({sound:true, voice:false, voiceMenu:false, goals:true, vibrate:true, allLive:false, awake:true,
  leagues:["tr1","en","es","it","de","fr","ucl","uel","uecl","nl","pt"]}, (()=>{ try{ return JSON.parse(localStorage.getItem(PREF_KEY)||"{}"); }catch(e){ return {}; } })());
function savePrefs(){ try{ localStorage.setItem(PREF_KEY, JSON.stringify(PREFS)); }catch(e){} }
const BK_NAMES={nba:"NBA",el:"EuroLeague",ec:"EuroCup",wnba:"WNBA",gl:"NBA G League",nbl:"NBL Avustralya",ncaa:"NCAA (Üniversite)",ncaaw:"NCAA Kadınlar"};
if(!Array.isArray(PREFS.bkLeagues)){ PREFS.bkLeagues=Object.keys(BK_NAMES); savePrefs(); }

// ---------- Ses (Web Audio ile sentezlenir, dosya gerekmez) ----------
const Sound=(()=>{
  let ctx=null;
  const ac=()=>{ if(!ctx){ if(!userAct()) return null; try{ ctx=new (window.AudioContext||window.webkitAudioContext)(); }catch(e){ return null; } } if(ctx.state==="suspended") ctx.resume(); return ctx; };
  const tone=(f,t0,d,type="sine",g=.08,f2)=>{ const c=ac(); if(!c) return; const o=c.createOscillator(), v=c.createGain(); o.type=type;
    o.frequency.setValueAtTime(f,c.currentTime+t0); if(f2) o.frequency.exponentialRampToValueAtTime(f2,c.currentTime+t0+d);
    v.gain.setValueAtTime(0,c.currentTime+t0); v.gain.linearRampToValueAtTime(g,c.currentTime+t0+.01); v.gain.exponentialRampToValueAtTime(.0001,c.currentTime+t0+d);
    o.connect(v).connect(c.destination); o.start(c.currentTime+t0); o.stop(c.currentTime+t0+d+.05); };
  const noise=(t0,d,g=.25)=>{ const c=ac(); if(!c) return; const n=c.sampleRate*d, b=c.createBuffer(1,n,c.sampleRate), x=b.getChannelData(0);
    for(let i=0;i<n;i++) x[i]=(Math.random()*2-1);
    const s=c.createBufferSource(); s.buffer=b; const bp=c.createBiquadFilter(); bp.type="bandpass"; bp.frequency.value=900; bp.Q.value=.6;
    const v=c.createGain(); v.gain.setValueAtTime(0,c.currentTime+t0); v.gain.linearRampToValueAtTime(g,c.currentTime+t0+d*.35); v.gain.exponentialRampToValueAtTime(.0001,c.currentTime+t0+d);
    s.connect(bp).connect(v).connect(c.destination); s.start(c.currentTime+t0); };
  const on=()=>PREFS.sound;
  return {
    unlock(){ ac(); },
    tap(){ if(on()) tone(1650,0,.035,"sine",.035); },
    tab(){ if(on()){ tone(880,0,.06,"sine",.04); tone(1320,.045,.08,"sine",.03); } },
    toggle(v){ if(on()) tone(v?1180:780,0,.07,"triangle",.05); },
    star(){ if(on()){ tone(1046,0,.08,"sine",.05); tone(1568,.06,.12,"sine",.04); } },
    ready(){ if(on()){ [523,659,784,1046].forEach((f,i)=>tone(f,i*.07,.22,"sine",.05)); } },
    goal(){ if(!on()) return; noise(0,1.8,.22); [392,494,587].forEach(f=>tone(f,.05,1.1,"sawtooth",.035)); [784,988,1175].forEach((f,i)=>tone(f,.35+i*.09,.5,"triangle",.05)); tone(220,0,.9,"square",.02,330); }
  };
})();
document.addEventListener("pointerdown",()=>Sound.unlock(),{once:true});
// YH-75: kullanıcı sayfaya hiç dokunmadan (açılıştaki programlı tık) titreşim istenmez — tarayıcı zaten engelliyor ve konsola hata yazıyordu.
const userAct=()=>{ try{ const u=navigator.userActivation; return !u || u.hasBeenActive; }catch(e){ return true; } };
function buzz(p){ if(PREFS.vibrate && navigator.vibrate && userAct()){ try{ navigator.vibrate(p); }catch(e){} } }

// ---------- Sesli anlatım (Türkçe) ----------
const Voice={
  voice:null,
  pick(){ try{ const vs=speechSynthesis.getVoices(); this.voice=vs.find(v=>/^tr/i.test(v.lang)&&/Yelda|Enhanced|Premium|Google/i.test(v.name))||vs.find(v=>/^tr/i.test(v.lang))||null; }catch(e){} },
  say(text, force){ if(!("speechSynthesis" in window)) return false; if(!force && (!PREFS.voice || (!PREFS.sound && !PREFS.vibrate))) return false;
    try{ speechSynthesis.cancel(); const u=new SpeechSynthesisUtterance(text); u.lang="tr-TR"; if(!this.voice) this.pick(); if(this.voice) u.voice=this.voice; u.rate=1.02; u.pitch=1; speechSynthesis.speak(u); return true; }catch(e){ return false; } }
};
if("speechSynthesis" in window){ try{ speechSynthesis.onvoiceschanged=()=>Voice.pick(); Voice.pick(); }catch(e){} }
const scoreWords=s=>{ const [a,b]=s.split("-"); return a+" "+b; };
function predictionSpeech(inp,r){
  const res = r.H>r.A&&r.H>r.D ? inp.home+" kazanır" : r.A>r.H&&r.A>r.D ? inp.away+" kazanır" : "beraberlik";
  const best=markets(r, inp.odds).filter(x=>!/daha gollü/.test(x.n))[0];
  return `${inp.home}, ${inp.away} maçı. İlk yarı ${scoreWords(r.topH1[0].s)}, ikinci yarı ${scoreWords(r.topH2[0].s)}, maç sonu ${scoreWords(r.topFT[0].s)} tahmin ediliyor. `+
    `En olası sonuç: ${res}, yüzde ${Math.round(Math.max(r.H,r.D,r.A)*100)}. En güçlü tahmin: ${best.n}, yüzde ${Math.round(best.p*100)}.`;
}

// ---------- Menü sesleri ve sesli menü ----------
const TAB_NAMES={tahmin:"Tahmin",canli:"Canlı maçlar",sonuc:"Sonuçlar",karne:"Motor",rehber:"Rehber"};
document.querySelectorAll("nav.tabs button").forEach(b=>b.addEventListener("click",()=>{
  Sound.tab(); buzz(8);
  if(PREFS.voiceMenu) Voice.say(TAB_NAMES[b.dataset.v]||"", true);
  if(b.dataset.v==="canli") Live.show(); else Live.hide();
  try{ history.replaceState(null,"","#"+b.dataset.v); }catch(e){}
}));
document.addEventListener("click",e=>{ if(e.target.closest("button:not(nav.tabs button), summary, .sug li")) Sound.tap(); });

// ---------- Ayarlar ----------
const IC={ sound:'<path d="M11 5 6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>', voice:'<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5"/>',
  menu:'<path d="M3 6h18M3 12h18M3 18h12"/>', goal:'<circle cx="12" cy="12" r="9"/><path d="M12 7l4 3-1.5 4.5h-5L8 10z"/>', vib:'<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M3 8v8M21 8v8"/>',
  all:'<path d="M2 12h4l3-8 4 16 3-8h6"/>', bell:'<path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>' };
const cell=(id,ic,color,title,sub)=>`<div class="cell"><span class="ic" style="background:${color}"><svg viewBox="0 0 24 24">${IC[ic]}</svg></span><span class="tx"><b>${title}</b><small>${sub}</small></span>
  <label class="sw"><input type="checkbox" id="p-${id}" ${PREFS[id]?"checked":""} aria-label="${title}"><i></i></label></div>`;
function openSettings(){
  const sh=$("sheet");
  const LV=Object.keys(ESPN).filter(l=>LEAGUES[l]);
  sh.innerHTML=`<div class="box" role="dialog" aria-modal="true" aria-label="Ayarlar"><div class="grab"></div><h2>Ayarlar</h2>
    <div class="group">
      ${cell("sound","sound","#FF9F0A","Ses efektleri","Menü, tahmin ve gol sesleri")}
      ${cell("voice","voice","#BF5AF2","Sesli anlatım","Tahminleri ve golleri Türkçe okur")}
      ${cell("voiceMenu","menu","#5E5CE6","Sesli menü","Sekmeleri değiştirirken adını söyler")}
    </div>
    <div class="group">
      ${cell("goals","goal","#34C759","Gol uyarısı","Takip ettiğin maçlarda tam ekran uyarı")}
      ${cell("allLive","all","#FF453A","Tüm canlı maçlar","Takip etmesen de seçili liglerdeki her gol")}
      ${cell("vibrate","vib","#0A84FF","Titreşim","Destekleyen telefonlarda")}
      ${cell("awake","vib","#30B0C7","Ekran açık kalsın","OXXai açıkken telefon ekranı kararmaz")}
      <div class="cell"><span class="ic" style="background:#FF375F"><svg viewBox="0 0 24 24">${IC.bell}</svg></span><span class="tx"><b>Bildirim izni</b><small id="notifState">${notifText()}</small></span><button class="btn sm ghost" id="notifBtn">İzin ver</button></div>
    </div>
    <div class="lg-h"><h3>⚽ Takip edilen futbol ligleri</h3><button type="button" class="lg-all" data-k="leagues">${PREFS.leagues.length>=LV.length?"Tümünü kaldır":"Tümünü seç"}</button></div>
    <div class="group"><div class="lgchips" data-k="leagues">${LV.map(l=>`<button data-l="${l}" aria-pressed="${PREFS.leagues.includes(l)}">${FLAG[l]||""} ${esc(LEAGUES[l].n)}</button>`).join("")}</div></div>
    <div class="lg-h"><h3>🏀 Takip edilen basketbol ligleri</h3><button type="button" class="lg-all" data-k="bkLeagues">${PREFS.bkLeagues.length>=Object.keys(BK_NAMES).length?"Tümünü kaldır":"Tümünü seç"}</button></div>
    <div class="group"><div class="lgchips" data-k="bkLeagues">${Object.entries(BK_NAMES).map(([l,n])=>`<button data-l="${l}" aria-pressed="${PREFS.bkLeagues.includes(l)}">${(typeof BK_FLAG!=="undefined"&&BK_FLAG[l])||"🏀"} ${esc(n)}</button>`).join("")}</div></div>
    <p class="note" style="margin:-4px 6px 12px">Seçili ligler bültende, canlı skorlarda ve gol uyarılarında gösterilir. İstediğin ligi dokunarak kaldırabilir, tekrar ekleyebilirsin.</p>
    <button class="btn" id="setDone">Tamam</button></div>`;
  sh.hidden=false; buzz(10);
  sh.querySelectorAll(".sw input").forEach(inp=>inp.addEventListener("change",()=>{ const k=inp.id.slice(2); PREFS[k]=inp.checked; savePrefs(); Sound.toggle(inp.checked); buzz(6);
    if(k==="voice"&&inp.checked) Voice.say("Sesli anlatım açık", true); }));
  const lgAfter=k=>{ savePrefs(); if(k==="leagues"){ Live.refresh(true); if(typeof BT!=="undefined"){ BT.cache.clear(); } }
    const allN=k==="leagues"?LV.length:Object.keys(BK_NAMES).length, bt=sh.querySelector(`.lg-all[data-k="${k}"]`); if(bt) bt.textContent=PREFS[k].length>=allN?"Tümünü kaldır":"Tümünü seç";
    try{ if(!$("v-bulten").hidden) renderBulten(); if(!$("v-basket").hidden) renderBasket(); }catch(e){} };
  sh.querySelectorAll(".lgchips button").forEach(b=>b.addEventListener("click",()=>{ const k=b.parentElement.dataset.k||"leagues", l=b.dataset.l, on=b.getAttribute("aria-pressed")!=="true";
    b.setAttribute("aria-pressed",on); PREFS[k]=on?[...new Set([...PREFS[k],l])]:PREFS[k].filter(x=>x!==l); buzz(6); lgAfter(k); }));
  sh.querySelectorAll(".lg-all").forEach(b=>b.addEventListener("click",()=>{ const k=b.dataset.k, all=k==="leagues"?LV:Object.keys(BK_NAMES), on=PREFS[k].length<all.length;
    PREFS[k]=on?[...all]:[]; sh.querySelectorAll(`.lgchips[data-k="${k}"] button`).forEach(x=>x.setAttribute("aria-pressed",on)); Sound.tap(); lgAfter(k); }));
  $("notifBtn").onclick=async()=>{ if(!("Notification" in window)){ toast("Bu tarayıcı bildirim desteklemiyor"); return; }
    try{ await Notification.requestPermission(); }catch(e){} $("notifState").textContent=notifText(); };
  const close=()=>{ sh.hidden=true; sh.innerHTML=""; paintMode(); };
  $("setDone").onclick=close; sh.onclick=e=>{ if(e.target===sh) close(); };
}
function notifText(){ if(!("Notification" in window)) return "Bu cihazda desteklenmiyor (iPhone'da ana ekrana ekleyince açılır)";
  return Notification.permission==="granted"?"Açık · uygulama arka plandayken de bildirir":Notification.permission==="denied"?"Kapalı · telefon ayarlarından açılabilir":"Gol olduğunda bildirim gönderilsin mi?"; }
$("setBtn").addEventListener("click",openSettings);

// ---------- Ses modu: ses + titreşim → sadece titreşim → sessiz ----------
const MODES={
  full:{n:"Ses ve titreşim açık", ic:'<path d="M11 5 6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>'},
  vib:{n:"Sadece titreşim", ic:'<rect x="8" y="3" width="8" height="18" rx="2"/><path d="M4 8v8M20 8v8"/>'},
  mute:{n:"Sessiz mod", ic:'<path d="M11 5 6 9H2v6h4l5 4V5zM22 9l-6 6M16 9l6 6"/>'}
};
function curMode(){ return PREFS.sound ? "full" : PREFS.vibrate ? "vib" : "mute"; }
function paintMode(){ const m=curMode(); $("modeIc").innerHTML=MODES[m].ic; $("modeBtn").dataset.m=m; $("modeBtn").setAttribute("aria-label","Ses modu: "+MODES[m].n); }
$("modeBtn").addEventListener("click",()=>{
  const next={full:"vib",vib:"mute",mute:"full"}[curMode()];
  PREFS.sound = next==="full"; PREFS.vibrate = next!=="mute";
  if(next==="mute" && "speechSynthesis" in window){ try{ speechSynthesis.cancel(); }catch(e){} }
  savePrefs(); paintMode(); toast(MODES[next].n);
  if(next==="full") Sound.toggle(true); if(next!=="mute") buzz(next==="vib"?[30,40,30]:15);
});
paintMode();

// ---------- Canlı skor (ESPN herkese açık skor servisi) ----------
const ESPN={tr1:"tur.1",en:"eng.1",es:"esp.1",it:"ita.1",de:"ger.1",fr:"fra.1",ucl:"uefa.champions",uel:"uefa.europa",uecl:"uefa.europa.conf",
  nl:"ned.1",pt:"por.1",be:"bel.1",sc:"sco.1",gr:"gre.1",en2:"eng.2",de2:"ger.2",it2:"ita.2",es2:"esp.2",fr2:"fra.2",
  br:"bra.1",ar:"arg.1",us:"usa.1",mx:"mex.1",jp:"jpn.1",at:"aut.1",ch:"sui.1",dk:"den.1",no:"nor.1",se:"swe.1"};
if(PREFS.lgv!==2){ PREFS.lgv=2; PREFS.leagues=Object.keys(ESPN); PREFS.bkLeagues=Object.keys(BK_NAMES); savePrefs(); }

const CUP_NAMES={ucl:"Şampiyonlar Ligi",uel:"Avrupa Ligi",uecl:"Konferans Ligi"};
for(const [k,n] of Object.entries(CUP_NAMES)) if(!LEAGUES[k]) LEAGUES[k]={n, g:2.95};
const Live=(()=>{
  const FAV_KEY="bulutoxx-fav";
  let fav=new Set((()=>{ try{ return JSON.parse(localStorage.getItem(FAV_KEY)||"[]"); }catch(e){ return []; } })());
  let events={}, last={}, filter="all", dayOff=0, visible=false, timer=null, loading=false, failed=0, firstLoad=true;
  const saveFav=()=>{ try{ localStorage.setItem(FAV_KEY, JSON.stringify([...fav].slice(-200))); }catch(e){} };
  const ymd=off=>{ const d=new Date(Date.now()+off*864e5); return d.toLocaleDateString("sv-SE",{timeZone:"Europe/Istanbul"}).replace(/-/g,""); };
  function parse(ev,lg){
    const c=ev.competitions&&ev.competitions[0]; if(!c) return null;
    const H=c.competitors.find(x=>x.homeAway==="home"), A=c.competitors.find(x=>x.homeAway==="away"); if(!H||!A) return null;
    const st=ev.status&&ev.status.type||{};
    const goals=(c.details||[]).filter(d=>d.scoringPlay).map(d=>({t:d.team&&d.team.id, who:(d.athletesInvolved&&d.athletesInvolved[0]&&d.athletesInvolved[0].displayName)||"", min:(d.clock&&d.clock.displayValue)||"", own:!!d.ownGoal, pen:!!d.penaltyKick}));
    return { id:ev.id, lg, date:ev.date, state:st.state||"pre", detail:st.shortDetail||"", clock:(ev.status&&ev.status.displayClock)||"",
      h:H.team.displayName||H.team.name, a:A.team.displayName||A.team.name, hid:H.team.id, aid:A.team.id, hl:H.team.logo||"", al:A.team.logo||"",
      hs:H.score==null||H.score===""?null:+H.score, as:A.score==null||A.score===""?null:+A.score, goals,
      rc:[H,A].map(T=>(c.details||[]).filter(d=>d.redCard&&d.team&&d.team.id===T.team.id).length) };
  }
  async function fetchLg(lg){
    const r=await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${ESPN[lg]}/scoreboard?dates=${ymd(dayOff)}`,{cache:"no-store"});
    if(!r.ok) throw new Error(r.status); const j=await r.json(); return (j.events||[]).map(e=>parse(e,lg)).filter(Boolean);
  }
  async function refresh(full){
    if(loading) return; loading=true;
    const lgs=PREFS.leagues.filter(l=>ESPN[l]);
    const want = full||visible||firstLoad ? lgs : [...new Set(Object.values(events).filter(e=>(fav.has(e.id)||PREFS.allLive)&&e.state==="in").map(e=>e.lg))];
    if(!want.length){ loading=false; return; }
    const res=await Promise.allSettled(want.map(fetchLg));
    let ok=0;
    res.forEach((r,i)=>{ if(r.status!=="fulfilled") return; ok++;
      for(const id in events) if(events[id].lg===want[i] && full) delete events[id];
      r.value.forEach(e=>{ detect(e); events[e.id]=e; }); });
    failed = ok ? 0 : failed+1;
    firstLoad=false; loading=false; render(); badge();
    if(typeof window.onLiveUpdate==="function") try{ window.onLiveUpdate(events); }catch(e){}
  }
  function detect(e){
    if(dayOff!==0) return;
    const prev=last[e.id]; last[e.id]={hs:e.hs, as:e.as};
    if(!prev || e.hs==null || prev.hs==null) return;
    const watched = fav.has(e.id) || (PREFS.allLive && PREFS.leagues.includes(e.lg));
    if(!watched || !PREFS.goals) return;
    const tk={takip:fav.has(e.id)};   // v121: ses yalnız yıldızla takip edilen maçta
    if(e.hs>prev.hs) Goal.show(e,"h",tk);
    if(e.as>prev.as) Goal.show(e,"a",tk);
  }
  function badge(){
    const n=Object.values(events).filter(e=>e.state==="in").length;
    $("liveChip").hidden=!n; $("liveCount").textContent=n; $("liveBadge").hidden=!n; $("liveBadge").textContent=n;
  }
  const tm=e=>{ if(e.state==="in") return e.clock&&e.clock!=="0'"?e.clock:(e.detail||"Canlı");
    if(e.state==="post") return /pen|AET|ET/i.test(e.detail)?e.detail.replace("FT","MS"):"MS";
    return new Date(e.date).toLocaleTimeString("tr-TR",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Istanbul"}); };
  const starSvg='<svg viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>';
  function row(e){
    const live=e.state==="in", sc=v=>v==null?"":v;
    return `<div class="fx ${live?"live":""}" data-id="${esc(e.id)}">
      <div class="time">${esc(tm(e))}</div>
      <div class="tm">
        <div class="tr">${e.hl?`<img src="${esc(e.hl)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`:""}<span>${esc(e.h)}</span><b>${e.state==="pre"?"":sc(e.hs)}</b></div>
        <div class="tr">${e.al?`<img src="${esc(e.al)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`:""}<span>${esc(e.a)}</span><b>${e.state==="pre"?"":sc(e.as)}</b></div>
      </div>
      <div class="side"><button class="star" data-star="${esc(e.id)}" aria-pressed="${fav.has(e.id)}" aria-label="Takip et">${starSvg}</button>
        ${e.state!=="post"?`<button class="mini-btn" data-pred="${esc(e.id)}">Tahmin</button>`:""}</div></div>`;
  }
  function render(){
    if(!visible) return;
    const box=$("liveList");
    let list=Object.values(events);
    if(filter==="live") list=list.filter(e=>e.state==="in");
    if(filter==="fav") list=list.filter(e=>fav.has(e.id));
    if(filter==="next") list=list.filter(e=>e.state==="pre");
    const liveN=Object.values(events).filter(e=>e.state==="in").length;
    $("liveSub").textContent = (dayOff===0?"Bugün":dayOff<0?"Dün":"Yarın")+" · "+Object.keys(events).length+" maç"+(liveN?` · ${liveN} canlı`:"");
    if(loading && !list.length){ box.innerHTML='<div class="skel"></div><div class="skel"></div><div class="skel"></div>'; return; }
    if(!list.length){
      box.innerHTML = failed ? `<div class="panel empty"><b>Canlı skorlara ulaşılamadı</b>İnternet bağlantını kontrol et. Birkaç saniye sonra yeniden denenecek.</div>`
        : `<div class="panel empty"><b>${filter==="fav"?"Takip ettiğin maç yok":filter==="live"?"Şu an canlı maç yok":"Bu gün maç yok"}</b>${filter==="fav"?"Bir maçın yanındaki yıldıza dokun; gol olunca haber veririm.":"Ayarlardan takip edilen ligleri değiştirebilirsin."}</div>`;
      return;
    }
    const order=Object.keys(ESPN);
    const by={}; list.forEach(e=>(by[e.lg]=by[e.lg]||[]).push(e));
    box.innerHTML=Object.keys(by).sort((a,b)=>order.indexOf(a)-order.indexOf(b)).map(lg=>{
      const items=by[lg].sort((x,y)=>(x.state==="in"?0:x.state==="pre"?1:2)-(y.state==="in"?0:y.state==="pre"?1:2) || x.date.localeCompare(y.date));
      return `<div class="lgroup"><h3>${esc(LEAGUES[lg]?LEAGUES[lg].n:lg)}</h3>${items.map(row).join("")}</div>`;
    }).join("");
  }
  $("liveList").addEventListener("click",e=>{
    const s=e.target.closest("[data-star]"), p=e.target.closest("[data-pred]");
    if(s){ const id=s.dataset.star; if(fav.has(id)) fav.delete(id); else { fav.add(id); Sound.star(); buzz([8,30,8]);
        if(PREFS.goals && "Notification" in window && Notification.permission==="default") toast("İpucu: Ayarlar'dan bildirim izni verirsen arka planda da haber veririm"); }
      saveFav(); s.setAttribute("aria-pressed",fav.has(id)); if(filter==="fav") render(); schedule(); return; }
    if(p){ const ev=events[p.dataset.pred]; if(ev) predictFromLive(ev); }
  });
  document.querySelectorAll("#v-canli .seg [data-f]").forEach(b=>b.addEventListener("click",()=>{
    filter=b.dataset.f; b.parentElement.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",x===b)); render(); }));
  document.querySelectorAll("#v-canli .seg [data-d]").forEach(b=>b.addEventListener("click",()=>{
    dayOff=+b.dataset.d; b.parentElement.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",x===b)); events={}; loading=false; render(); refresh(true); }));
  function schedule(){
    clearTimeout(timer);
    const anyLive=Object.values(events).some(e=>e.state==="in" && (fav.has(e.id)||PREFS.allLive||visible));
    const ms = visible ? (anyLive?20000:60000) : (anyLive?25000:180000);
    timer=setTimeout(async()=>{ await refresh(visible); schedule(); }, ms);
  }
  document.addEventListener("visibilitychange",()=>{ if(!document.hidden){ refresh(visible); schedule(); } });
  return {
    show(){ visible=true; render(); refresh(true).then(schedule); },
    hide(){ visible=false; schedule(); },
    refresh,
    start(){ refresh(true).then(schedule); },
    events:()=>events
  };
})();

// Canlı listeden tek dokunuşla tahmin
const _bwC=new Map();   // v118: anahtar kelimeleri bir kez böl
function _btTara(q, words, list){   // YH-46: özgün doğrusal tarama (yedek yol ve eşitlik sınaması için)
  let best=null, bs=0;
  for(const t of list){ for(const k of t.keys){ let s=0;
    if(k===q) s=10; else if(k.includes(q)||q.includes(k)) s=6; else if(words.length){ let kw=_bwC.get(k); if(!kw){ kw=k.split(" "); _bwC.set(k,kw); } s=words.filter(w=>kw.includes(w)).length*2; }
    if(s>bs){ bs=s; best=t; } } }
  return {best, bs};
}
// YH-46: aynı puanlama dizinle — tam eşleşme / alt dize / kelime sayımı yalnız aday anahtarlarda hesaplanır.
// Eşitlikte ilk sıradaki anahtar kazanır (özgün `s>bs` kuralı); boş anahtar ya da ayırıcı varsa özgün taramaya düşer.
let _btDz=null;
function _btDizin(list){
  if(_btDz && _btDz.list===list) return _btDz;
  const K=[], T=[], tam=new Map(), kel=new Map(); let ok=true;
  for(const t of list) for(const k of t.keys){ const i=K.length; K.push(k); T.push(t);
    if(!k || k.indexOf("\u0001")>=0){ ok=false; }
    if(!tam.has(k)) tam.set(k,[]); tam.get(k).push(i);
    for(const w of new Set(k.split(" "))){ if(!kel.has(w)) kel.set(w,[]); kel.get(w).push(i); } }
  const bas=[]; let L=0, maxL=0; for(const k of K){ bas.push(L); L+=k.length+1; if(k.length>maxL) maxL=k.length; }
  _btDz={list, K, T, tam, kel, bas, maxL, buyuk:"\u0001"+K.join("\u0001")+"\u0001", ok};
  return _btDz;
}
function _btHizli(q, words, list){
  const D=_btDizin(list); if(!D.ok || !q) return _btTara(q, words, list);
  const S=new Map();   // anahtar sırası → puan
  // k.includes(q): büyük dizgede q'nun her geçişi bir anahtara düşer (q ayırıcı içermez)
  if(q.indexOf("\u0001")>=0) return _btTara(q, words, list);
  for(let p=D.buyuk.indexOf(q); p>=0; p=D.buyuk.indexOf(q,p+1)){
    let lo=0, hi=D.bas.length-1; const x=p-1; while(lo<hi){ const m=(lo+hi+1)>>1; if(D.bas[m]<=x) lo=m; else hi=m-1; }
    S.set(lo, 6); }
  // q.includes(k): q'nun her alt dizesi tam anahtar eşlemesinde aranır
  for(let a=0;a<q.length;a++) for(let b=a+1, e=Math.min(q.length,a+D.maxL);b<=e;b++){ const ix=D.tam.get(q.slice(a,b)); if(ix) for(const i of ix) S.set(i,6); }
  const tamIx=D.tam.get(q); if(tamIx) for(const i of tamIx) S.set(i,10);
  if(words.length){ const C=new Map();
    for(const w of words){ const ix=D.kel.get(w); if(ix) for(const i of ix) C.set(i,(C.get(i)||0)+1); }
    for(const [i,c] of C) if(!S.has(i)) S.set(i,c*2); }
  let bi=-1, bs=0; for(const [i,s] of S) if(s>bs || (s===bs && s>0 && i<bi)){ bs=s; bi=i; }
  return {best: bi>=0 ? D.T[bi] : null, bs};
}
function bestTeamName(n){
  const t=findTeam(n); if(t) return t.name;
  const q=norm(n), words=q.split(" ").filter(w=>w.length>2);
  const ks=_btKisaltma(q, allTeams()); if(ks) return ks.name;
  const {best, bs}=_btHizli(q, words, allTeams());
  return bs>=2 && _btMakul(q, best) && !_btUlkeYedekRet(q, best) && !_btCelisRet(q, best) ? best.name : n;
}
// YH-154: kısaltma eşdeğerliği — "dundee utd" ~ "dundee united", "sheffield wednesday" ~ "sheffield weds". Aynı kelime sayısı (≥ 2),
// her kelime eşit ya da kısaltma (kısa ≥ 3 harf, ilk harf aynı, uzunun harf alt dizisi), en az bir ayırt edici kelime birebir,
// en az bir kısaltma; tek takım çıkarsa ve ülke / yedek reddi yoksa o takım.
function _btKisaltmaMi(s, l){ if(s.length<3 || s.length>=l.length || s[0]!==l[0]) return false; let j=0; for(const c of l){ if(c===s[j]) j++; if(j===s.length) return true; } return false; }
function _btKisaltma(q, list){ try{
  const qw=q.split(" ").filter(Boolean); if(qw.length<2) return null;
  const D=_btDizin(list); if(!D.ok) return null;
  const aday=new Set(); for(const w of qw) if(_btAyirt(w)){ const ix=D.kel.get(w); if(ix) for(const i of ix) aday.add(i); }
  const bulunan=new Set();
  for(const i of aday){ const kw=D.K[i].split(" ").filter(Boolean); if(kw.length!==qw.length) continue;
    let ok=true, ayn=false, kis=false;
    for(let j=0;j<qw.length;j++){ const a=qw[j], b=kw[j];
      if(a===b){ if(_btAyirt(a)) ayn=true; continue; }
      if(_btKisaltmaMi(a,b) || _btKisaltmaMi(b,a)){ kis=true; continue; }
      ok=false; break; }
    if(ok && ayn && kis) bulunan.add(D.T[i]); }
  if(bulunan.size!==1) return null;
  const t=[...bulunan][0]; return _btUlkeYedekRet(q, t) ? null : t;
}catch(e){ return null; } }
// YH-151: bulanık eşleme yalnız makulse kabul — kısa anahtar ("gs", "az") ya da genel kelime ("united", "stars") yanlış takıma bağlamasın
const _BT_GENEL=new Set("fc cf sc ac afc fk sk nk club united utd city town sport sports sporting stars star green real athletic atletico athletico inter wanderers rangers rovers villa rayo cska dinamo dynamo deportivo union olympic olympique racing county albion academy the".split(" "));
function _btAyirt(w){ return w.length>=4 && !_BT_GENEL.has(w) && !/^\d+$/.test(w); }
function _btMakul(q, t){ if(!t || !Array.isArray(t.keys)) return false;
  const qw=q.split(" ").filter(Boolean), qa=new Set(qw.filter(_btAyirt)), Q=" "+qw.join(" ")+" ";
  for(const k of t.keys){ const kw=String(k||"").split(" ").filter(Boolean); if(!kw.length) continue; const K=" "+kw.join(" ")+" ";
    if(K===Q) return true;
    if((Q.includes(K) || K.includes(Q)) && (Q.includes(K) ? kw : qw).some(_btAyirt)) return true;
    if(kw.some(w=>qa.has(w))) return true; }
  return false; }
// YH-152: bulanık adayda iki ek ret — fikstür ülkesi (cc) adayın lig ülkesiyle çelişiyor; ya da adda yedek / kadın işareti var, adayda yok
const _BT_ULKE=(()=>{ const o={}, A=(ks,cc)=>ks.split(" ").forEach(k=>o[k]=new Set(cc.split(" ")));
  A("en en2 en3 en4 en5 wsl","ENG GB WAL EN UK"); A("sc sc2 sc3 sc4","SCO GB SCT UK"); A("tr1 tr2","TR"); A("es es2 esw","ES AD"); A("it it2","IT SM");
  A("de de2","DE"); A("fr fr2 frw","FR MC"); A("nl nl2 nlw","NL"); A("pt","PT"); A("be","BE"); A("gr","GR"); A("at","AT"); A("dk","DK"); A("ar ar2","AR");
  A("br br2","BR"); A("cn","CN"); A("fi","FI"); A("ie","IE NIR GB IRL"); A("jp","JP"); A("mx mx2 mxw","MX"); A("no","NO"); A("pl","PL"); A("ro","RO"); A("ru","RU");
  A("se","SE"); A("ch","CH LI"); A("us usl nwsl","US CA USA"); A("col","CO"); A("chi","CL"); A("per","PE"); A("uru","UY"); A("par","PY"); A("ven","VE"); A("bol","BO");
  A("gua","GT"); A("ecu","EC"); A("ksa","SA"); A("aus ausw","AU NZ"); A("hon","HN"); A("crc","CR"); A("slv","SV"); A("ind","IN"); A("rsa","ZA"); return o; })();
const _BT_KADINLIG=new Set("esw frw nlw mxw nwsl wsl ausw".split(" "));
const _BT_YEDEK_SON=new Set("b c ii iii w u17 u18 u19 u20 u21 u22 u23 lfc wfc res".split(" "));
const _BT_YEDEK_HER=new Set("women ladies femenino feminino femminile frauen kadin reserves mestalla castilla jong youth primavera".split(" "));
const _BT_KADIN=new Set("w lfc wfc women ladies femenino feminino femminile frauen kadin".split(" "));
let _btCcF=null, _btCcM=null;
function _btCc(n){ const F=(typeof FIXTURES!=="undefined"&&Array.isArray(FIXTURES))?FIXTURES:[];
  if(_btCcF!==F || !_btCcM || _btCcM._n!==F.length){ const M=new Map();
    for(const f of F){ if(!f || f.src!=="iddaa") continue; const cc=String(f.cc||"").toUpperCase(); const ok=/^[A-Z]{2,3}$/.test(cc) && cc!=="INT";
      for(const x of [f.h,f.a]){ if(!x) continue; const k=norm(x); if(!ok){ M.set(k,null); continue; } if(!M.has(k)) M.set(k,cc); else if(M.get(k)!==cc) M.set(k,null); } }
    M._n=F.length; _btCcF=F; _btCcM=M; }
  return _btCcM.get(n)||null; }
function _btUlkeYedekRet(q, t){ try{
  const U=t && t.lg ? _BT_ULKE[t.lg] : null, cc=U ? _btCc(q) : null;
  if(U && cc && !U.has(cc)) return true;
  const qw=q.split(" ").filter(Boolean), son=qw[qw.length-1], isr=new Set(qw.filter(w=>_BT_YEDEK_HER.has(w))); if(qw.length>1 && _BT_YEDEK_SON.has(son)) isr.add(son);
  if(!isr.size) return false;
  const kw=new Set(); for(const k of (t.keys||[])) for(const w of String(k||"").split(" ")) kw.add(w);
  for(const m of isr){ if(kw.has(m)) continue; if(_BT_KADIN.has(m) && _BT_KADINLIG.has(t.lg)) continue; return true; }
  return false; }catch(e){ return false; } }
// YH-153: bulanık adayda iki ek ret — (a) ad ve aday, ortak kelimenin dışında birbiriyle çelişen ayırt edici kelime taşıyor
// (Warta Poznan → Lech Poznan, Eintracht Trier → Eintracht Frankfurt, Frankfurt 1899 → Eintracht Frankfurt; adın sayısı da
// ayırt edici sayılır); (b) ad "(A)" amatör / yedek işaretiyle bitiyor. İlk 3 harfi ortak kelimeler eş sayılır (Münih ~ München).
function _btCelisRet(q, t){ try{
  const qw=q.split(" ").filter(Boolean); if(!t || !Array.isArray(t.keys) || !qw.length) return false;
  if(qw.length>1 && qw[qw.length-1]==="a") return true;
  const es=(a,b)=>a===b || (a.length>=3 && b.length>=3 && a.slice(0,3)===b.slice(0,3));
  let enIyi=null, enOrt=-1;
  for(const k of t.keys){ const ks=String(k||"").split(" ").filter(Boolean); const ort=ks.filter(w=>qw.some(x=>es(x,w))).length; if(ort>enOrt){ enOrt=ort; enIyi=ks; } }
  if(!enIyi || enOrt<1) return false;
  const qx=qw.filter(w=>(_btAyirt(w) || /^\d+$/.test(w)) && !enIyi.some(x=>es(x,w))), kx=enIyi.filter(w=>_btAyirt(w) && !qw.some(x=>es(x,w)));
  return qx.length>0 && kx.length>0;
}catch(e){ return false; } }
function predictFromLive(ev){
  try{ LIVECTX = ev && ev.state==="in" ? {h:bestTeamName(ev.h), a:bestTeamName(ev.a), id:ev.id, lg:ev.lg} : null; }catch(e){}
  $("hn").value=bestTeamName(ev.h); $("an").value=bestTeamName(ev.a);
  $("tarih").value=new Date(ev.date).toLocaleDateString("sv-SE",{timeZone:"Europe/Istanbul"});
  ["hma","hmd","ama","amd"].forEach(id=>$(id).value="0"); ["hgk","agk","hfa","afa"].forEach(id=>$(id).checked=false);
  ["o1","ox","o2","oo","ou"].forEach(id=>$(id).value="");
  ligManual=false; autoLeague(); fillForm("h"); fillForm("a");
  if(ESPN[ev.lg] && CUP_NAMES[ev.lg]){ $("lig").value=[...$("lig").options].some(o=>o.value===ev.lg)?ev.lg:"eu"; }
  document.querySelector('nav.tabs button[data-v="tahmin"]').click();
  setTimeout(()=>$("f").requestSubmit(), 250);
}

// ---------- Gol uyarısı ----------
const Goal={
  queue:[], open:false,
  show(e,side,o){ this.queue.push({e,side,o:o||{}}); if(!this.open) this.next(); },
  next(){
    const it=this.queue.shift(); if(!it){ this.open=false; return; } this.open=true;
    const {e,side,o}=it, team=side==="h"?e.h:e.a, logo=side==="h"?e.hl:e.al, tid=side==="h"?e.hid:e.aid;
    const g=[...e.goals].reverse().find(x=>x.t===tid) || null;
    const by=g ? `${g.who}${g.min?" · "+g.min:""}${g.pen?" (penaltı)":""}${g.own?" (kendi kalesine)":""}` : "";
    const el=$("goal");
    el.innerHTML=`<div class="card" role="alertdialog" aria-label="Gol">
      <div class="word">GOL!</div>
      <div class="who">${logo?`<img src="${esc(logo)}" alt="" onerror="this.remove()">`:""}<span>${esc(team)}</span></div>
      <div class="sc2"><span>${esc(e.h)}</span><b>${e.hs} - ${e.as}</b><span>${esc(e.a)}</span></div>
      <div class="by">${esc(by)}</div>
      <button class="btn close" id="goalClose">Tamam</button></div>`;
    const card=el.querySelector(".card");
    const cols=["#9CFF57","#22D3FF","#2F7BFF","#FFFFFF","#FFB020"];
    if(!matchMedia("(prefers-reduced-motion: reduce)").matches) for(let i=0;i<36;i++){ const s=document.createElement("i"); s.className="burst";
      const a=Math.random()*Math.PI*2, d=120+Math.random()*180;
      s.style.cssText=`background:${cols[i%cols.length]};--x:${Math.cos(a)*d}px;--y:${Math.sin(a)*d}px;--r:${Math.random()*720}deg;animation-delay:${Math.random()*.15}s`;
      card.appendChild(s); }
    // v121: ekran kartıyla aynı anda gol sesi (yalnız yıldızla takip edilen maçta); takip ettiğin takım mı rakip mi ayrımı
    const taraf=Sound.taraf?Sound.taraf(e,side):"notr";
    el.hidden=false; const anons=o&&o.takip?Sound.goal({taraf, takim:team, h:e.h, a:e.a, hs:e.hs, as:e.as}):false; buzz(taraf==="rakip"?[40,60,40]:[60,40,60,40,180]);
    if(!anons) Voice.say(`Gol! ${team}. Skor ${e.h} ${e.hs}, ${e.a} ${e.as}.${g&&g.who?" Golü atan "+g.who+".":""}`);
    if((typeof window.oxxDtBildir==="function"?window.oxxDtBildir():document.hidden) && "Notification" in window && Notification.permission==="granted"){   // v150: masaüstünde pencere odakta değilken de (Ayarlar › Sesler › Masaüstü bildirimleri)
      const opt={body:`${e.h} ${e.hs} - ${e.as} ${e.a}${by?"\n"+by:""}`, icon:"icons/oxxai2-192.png", badge:"icons/oxxai2-192.png", tag:"goal-"+e.id, renotify:true};
      (navigator.serviceWorker && navigator.serviceWorker.ready ? navigator.serviceWorker.ready.then(r=>r.showNotification("GOL! "+team,opt)) : Promise.reject())
        .catch(()=>{ try{ new Notification("GOL! "+team,opt); }catch(_){} });
    }
    const row=document.querySelector(`.fx[data-id="${CSS.escape(e.id)}"]`); if(row){ row.classList.remove("flash"); void row.offsetWidth; row.classList.add("flash"); }
    const close=()=>{ el.hidden=true; el.innerHTML=""; clearTimeout(this.t); setTimeout(()=>this.next(),250); };
    $("goalClose").onclick=close; el.onclick=ev=>{ if(ev.target===el) close(); };
    this.t=setTimeout(close, 7000);
  }
};

// ---------- Paylaşım kartı ----------
async function shareCard(inp,r){
  const W=1080,H=1350,c=document.createElement("canvas"); c.width=W; c.height=H; const x=c.getContext("2d");
  const F='-apple-system,BlinkMacSystemFont,"SF Pro Display","Helvetica Neue",Arial,sans-serif';
  const g=x.createLinearGradient(0,0,0,H); g.addColorStop(0,"#0B1A3A"); g.addColorStop(1,"#03060D"); x.fillStyle=g; x.fillRect(0,0,W,H);
  const rg=x.createRadialGradient(W/2,-100,50,W/2,-100,900); rg.addColorStop(0,"rgba(47,123,255,.55)"); rg.addColorStop(1,"rgba(47,123,255,0)"); x.fillStyle=rg; x.fillRect(0,0,W,H);
  const logo=await new Promise(res=>{ const i=new Image(); i.onload=()=>res(i); i.onerror=()=>res(null); i.src="icons/oxxai-logo.png"; });
  if(logo){ x.globalCompositeOperation="screen"; const lw=250, lh=lw*logo.height/logo.width; x.drawImage(logo,(W-lw)/2,60,lw,lh); x.globalCompositeOperation="source-over"; }
  x.textAlign="center"; x.fillStyle="#fff";
  x.font=`700 52px ${F}`; x.fillText(inp.home,W/2,400); x.fillStyle="#7FA8FF"; x.font=`600 34px ${F}`; x.fillText("vs",W/2,452); x.fillStyle="#fff"; x.font=`700 52px ${F}`; x.fillText(inp.away,W/2,515);
  const box=(cx,lb,v,p,hl)=>{ const bw=290,bh=250,bx=cx-bw/2,by=580; x.fillStyle=hl?"rgba(47,123,255,.28)":"rgba(255,255,255,.07)";
    x.beginPath(); x.roundRect?x.roundRect(bx,by,bw,bh,36):x.rect(bx,by,bw,bh); x.fill();
    x.fillStyle="rgba(255,255,255,.7)"; x.font=`600 30px ${F}`; x.fillText(lb,cx,by+60);
    x.fillStyle="#fff"; x.font=`800 104px ${F}`; x.fillText(v,cx,by+170); x.fillStyle="#22D3FF"; x.font=`600 30px ${F}`; x.fillText(p,cx,by+222); };
  box(W/2-310,"İLK YARI",r.topH1[0].s,"%"+Math.round(r.topH1[0].p*100)); { const _sc=scenario(inp,r); box(W/2,"İY / MS",_sc.hf,"%"+Math.round(_sc.hfp*100)); } box(W/2+310,"MAÇ SONU",r.topFT[0].s,"%"+Math.round(r.topFT[0].p*100),true);
  x.font=`700 40px ${F}`; x.fillStyle="#fff"; x.fillText(`1  %${Math.round(r.H*100)}     X  %${Math.round(r.D*100)}     2  %${Math.round(r.A*100)}`,W/2,940);
  const best=markets(r,inp.odds).filter(m=>!/daha gollü/.test(m.n)).slice(0,3);
  x.font=`600 36px ${F}`; x.fillStyle="#AAB5CA"; best.forEach((m,i)=>x.fillText(`${m.n}  ·  %${Math.round(m.p*100)}`,W/2,1030+i*58));
  x.font=`600 30px ${F}`; x.fillStyle="#6F7B93"; x.fillText("OXXai · Sports AI Labs",W/2,H-70);
  const blob=await new Promise(res=>c.toBlob(res,"image/png"));
  const file=new File([blob],`oxxai-${slug(inp.home)}-${slug(inp.away)}.png`,{type:"image/png"});
  try{ if(navigator.canShare && navigator.canShare({files:[file]})){ await navigator.share({files:[file], title:"OXXai tahmini"}); return; } }catch(e){ if(e&&e.name==="AbortError") return; }
  const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=file.name; document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },1000);
}

// Tahmin sonucuna ses, sesli okuma ve paylaşım düğmeleri
const _renderPrediction=renderPrediction;
renderPrediction=function(inp,r){
  _renderPrediction(inp,r);
  Sound.ready(); buzz([10,40,10]);
  const bar=document.createElement("div"); bar.className="actions";
  bar.innerHTML=`<button class="btn ghost" type="button" id="sayBtn">Sesli dinle</button><button class="btn ghost" type="button" id="shareBtn">Paylaş</button>`;
  const board=$("out").querySelector(".board"); if(board) board.after(bar);
  $("sayBtn").onclick=()=>{ if(!Voice.say(predictionSpeech(inp,r), true)) toast("Bu cihazda sesli okuma desteklenmiyor"); };
  $("shareBtn").onclick=()=>shareCard(inp,r).catch(()=>toast("Paylaşım hazırlanamadı"));
  if(PREFS.voice) Voice.say(predictionSpeech(inp,r));
};

// ---------- Açılış ----------
(function boot(){
  const sp=$("splash"); const done=()=>{ sp.classList.add("out"); setTimeout(()=>sp.remove(),600); };
  if(matchMedia("(prefers-reduced-motion: reduce)").matches) done(); else setTimeout(done, 1100);
  const h=(location.hash||"").slice(1);
  if(h && document.querySelector(`nav.tabs button[data-v="${h}"]`)) setTimeout(()=>document.querySelector(`nav.tabs button[data-v="${h}"]`).click(),50);
  Live.start();
})();


// =====================================================================
// OXXai v3: kulüp logoları, karşılaşma başlığı, güncelle, bugünün maçları, H2H
// =====================================================================
const LIVE_LOGOS=new Map(); // ESPN canlı verisinden gelen logolar (yedek kaynak)
function logoFor(name){
  if(!name) return null;
  const t=findTeam(name), key=t?t.name:name;
  if(LOGOS[key]) return LOGOS[key];
  const n=norm(key);
  if(LIVE_LOGOS.has(n)) return LIVE_LOGOS.get(n);
  for(const [k,v] of LIVE_LOGOS){ if(k.includes(n)||n.includes(k)) return v; }
  return null;
}
const initials=n=>(n||"").replace(/[^A-Za-zÇĞİÖŞÜçğıöşü0-9 ]/g,"").split(" ").filter(Boolean).slice(0,2).map(w=>w[0]).join("").toLocaleUpperCase("tr")||"?";
function updateCrest(side){
  const name=$(side==="h"?"hn":"an").value.trim(), el=$(side+"c"); if(!el) return;
  const url=logoFor(name), key=url||("i:"+initials(name));
  if(el.dataset.k===key) return; el.dataset.k=key;
  el.innerHTML = url ? `<img src="${esc(url)}" alt="" onerror="this.remove()">` : (name?esc(initials(name)):"");
  el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop");
}
["hn","an"].forEach(id=>{ let t; $(id).addEventListener("input",()=>{ clearTimeout(t); t=setTimeout(()=>updateCrest(id[0]),250); }); });

// ---------- Güncelle: en son verileri yükle ve tahmini yeniden yap ----------
function paintAge(){
  const u=MODEL&&MODEL.updated; if(!u) return;
  const [d,t]=u.split(" "); const dt=new Date(d+"T"+(t||"00:00")+":00+03:00");
  const mins=Math.round((Date.now()-dt.getTime())/60000);
  const ago= mins<2?"az önce": mins<60?mins+" dk önce": mins<1440?Math.round(mins/60)+" saat önce": Math.round(mins/1440)+" gün önce";
  $("dataAge").textContent="Veriler güncellendi: "+ago+" · "+(t||"");
}
$("refreshBtn").addEventListener("click",async()=>{
  const b=$("refreshBtn"); if(b.classList.contains("spin")) return;
  b.classList.add("spin"); buzz(10);
  const before=MODEL&&MODEL.updated;
  const ok=await loadData(true);
  await Live.refresh(true);
  b.classList.remove("spin");
  if(!ok){ toast("Bağlantı yok, kayıtlı verilerle devam ediliyor"); return; }
  autoLeague(); fillForm("h"); fillForm("a"); paintAge(); renderAll(); renderStrip();
  const same=before && MODEL && MODEL.updated===before;
  toast(same?"Veriler zaten güncel · sonraki otomatik güncelleme bugün içinde":"En son veriler yüklendi");
  Sound.ready();
  if(last && $("hn").value && $("an").value) $("f").requestSubmit();
});
// Uygulama uzun süre arka planda kaldıysa geri gelince verileri sessizce tazele
let lastFresh=Date.now();
// (arka plandan dönüş yenilemesi v20 silentRefresh'e taşındı)

// ---------- Bugünün maçları şeridi ----------
const TOP_ORDER=["ucl","uel","uecl","tr1","en","es","it","de","fr","pt","nl"];
function renderStrip(){
  const box=$("todayStrip"); if(!box) return;
  const evs=Object.values(Live.events()).filter(e=>e.state!=="post");
  const today=new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Istanbul"});
  const list=evs.filter(e=>new Date(e.date).toLocaleDateString("sv-SE",{timeZone:"Europe/Istanbul"})===today)
    .sort((a,b)=>(a.state==="in"?0:1)-(b.state==="in"?0:1) || (TOP_ORDER.indexOf(a.lg)+99)%99-(TOP_ORDER.indexOf(b.lg)+99)%99 || a.date.localeCompare(b.date)).slice(0,14);
  if(!list.length){ box.innerHTML=""; return; }
  const sc=v=>v==null?"":v;
  box.innerHTML=`<div class="strip-h"><h3>Bugünün maçları</h3><a id="stripAll">Tümü</a></div><div class="strip">${list.map(e=>{
    const live=e.state==="in", tm=live?(e.clock||"Canlı"):new Date(e.date).toLocaleTimeString("tr-TR",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Istanbul"});
    return `<button class="tcard ${live?"live":""}" type="button" data-pred="${esc(e.id)}">
      <span class="lg">${esc(LEAGUES[e.lg]?LEAGUES[e.lg].n:"")}</span>
      <span class="r">${e.hl?`<img src="${esc(e.hl)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`:""}<span>${esc(e.h)}</span><b>${live?sc(e.hs):""}</b></span>
      <span class="r">${e.al?`<img src="${esc(e.al)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`:""}<span>${esc(e.a)}</span><b>${live?sc(e.as):""}</b></span>
      <span class="ft"><span>${esc(tm)}</span><em>Tahmin et</em></span></button>`; }).join("")}</div>`;
  box.querySelectorAll("[data-pred]").forEach(c=>c.onclick=()=>{ const ev=Live.events()[c.dataset.pred]; if(ev) predictFromLive(ev); });
  $("stripAll").onclick=()=>document.querySelector('nav.tabs button[data-v="canli"]').click();
}
window.onLiveUpdate=(evs)=>{
  for(const e of Object.values(evs)){ if(e.hl) LIVE_LOGOS.set(norm(e.h),e.hl); if(e.al) LIVE_LOGOS.set(norm(e.a),e.al); }
  renderStrip(); updateCrest("h"); updateCrest("a");
};

// ---------- Tahmin sonucuna logolar, iki takımın formu ve aralarındaki maçlar ----------
function h2hFor(home,away){
  const H=findTeam(home), A=findTeam(away); if(!H||!A) return [];
  const out=[];
  for(const d of Object.values(SEASON)) for(const m of d.matches||[]){
    if((m.h===H.name&&m.a===A.name)||(m.h===A.name&&m.a===H.name)) out.push(m);
  }
  return out.sort((a,b)=>b.d.localeCompare(a.d)).slice(0,6);
}
function formBadges(name){
  const f=formFor(name); if(!f) return '<span class="hint">Veri yok</span>';
  return f.list.map(m=>{ const [a,b]=m.s.split("-").map(Number); const r=a>b?"G":a===b?"B":"M";
    return `<span class="fm ${r}" title="${esc(m.opp+" "+m.s)}">${r}</span>`; }).join("");
}
const _rp2=renderPrediction;
renderPrediction=function(inp,r){
  _rp2(inp,r);
  const board=$("out").querySelector(".board");
  if(board){
    const hl=logoFor(inp.home), al=logoFor(inp.away);
    if(hl||al){ const c=document.createElement("div"); c.className="crests";
      c.innerHTML=`<span>${hl?`<img src="${esc(hl)}" alt="" onerror="this.remove()">`:""}</span><span>${al?`<img src="${esc(al)}" alt="" onerror="this.remove()">`:""}</span>`; board.prepend(c); }
  }
  const p=document.createElement("div"); p.className="panel";
  const hh=h2hFor(inp.home,inp.away);
  p.innerHTML=`<h3>Son 5 maç formu</h3>
    <div class="forms"><div><div class="note" style="margin-bottom:6px">${esc(inp.home)}</div><div class="formrow">${formBadges(inp.home)}</div></div>
    <div><div class="note" style="margin-bottom:6px">${esc(inp.away)}</div><div class="formrow">${formBadges(inp.away)}</div></div></div>
    <h3>Aralarındaki son maçlar</h3>
    ${hh.length?`<div class="h2h">${hh.map(m=>`<div><time>${esc(new Date(m.d).toLocaleDateString("tr-TR",{day:"numeric",month:"short",year:"2-digit"}))}</time><span>${esc(m.h)} – ${esc(m.a)}</span><b>${m.ft[0]}-${m.ft[1]}${m.ht?` <small style="color:var(--ink3);font-weight:600">(${m.ht[0]}-${m.ht[1]})</small>`:""}</b></div>`).join("")}</div>`
      :`<p class="note">Son iki sezonda bu iki takım resmi maçta karşılaşmamış.</p>`}`;
  const acts=$("out").querySelector(".actions");
  (acts||board||$("out").firstChild).after(p);
};

// İlk boyama
setTimeout(()=>{ paintAge(); updateCrest("h"); updateCrest("a"); renderStrip(); }, 900);
setInterval(paintAge, 60000);


// =====================================================================
// OXXai v4: tek dokunuşla uygulama yükleme ve kullanıcı sayacı
// =====================================================================
const UA=navigator.userAgent||"";
const IS_IOS=/iPhone|iPad|iPod/.test(UA) || (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1);
const IN_APP=/FBAN|FBAV|Instagram|Line\/|WhatsApp|Twitter|TikTok|Snapchat|GSA\//i.test(UA);
const IS_STANDALONE=()=> (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone===true;
let deferredPrompt=null;
window.addEventListener("beforeinstallprompt",e=>{ e.preventDefault(); deferredPrompt=e; paintInstall(); });

// ---------- Sayaç (abacus: ücretsiz, anahtar gerektirmez) ----------
const CNT_NS="bulutoxx.github.io", CNT_URL="https://abacus.jasoncameron.dev";
const Count={
  users:null, installs:null,
  async call(kind,key){ try{ const r=await fetch(`${CNT_URL}/${kind}/${CNT_NS}/${key}`,{cache:"no-store"}); if(!r.ok) return null; const j=await r.json(); return typeof j.value==="number"?j.value:null; }catch(e){ return null; } },
  async once(key, flag){ if(lsGet(flag)) return this.call("get",key); const v=await this.call("hit",key); if(v!=null) lsSet(flag,"1"); return v; },
  async load(){
    const [u,i]=await Promise.all([ this.once("users","bx-c-user"), IS_STANDALONE() ? this.once("installs","bx-c-inst") : this.call("get","installs") ]);
    if(u!=null) this.users=u; if(i!=null) this.installs=i;
    paintCount();
  },
  async installed(){ const v=await this.once("installs","bx-c-inst"); if(v!=null){ this.installs=v; paintCount(); } }
};
window.addEventListener("appinstalled",()=>{ deferredPrompt=null; Count.installed(); paintInstall(); toast("OXXai ana ekrana eklendi"); Sound.ready(); buzz([10,40,10]); });
const fmtN=n=>n==null?"–":n.toLocaleString("tr-TR");
function paintCount(){
  document.querySelectorAll("[data-count]").forEach(el=>{
    if(Count.users==null && Count.installs==null){ el.hidden=true; return; }
    el.hidden=false;
    el.innerHTML=`<span class="cdot"></span><b>${fmtN(Count.users)}</b> kullanıcı${Count.installs?` · <b>${fmtN(Count.installs)}</b> yükleme`:""}`;
  });
}

// ---------- Yükle düğmesi ve rehber ----------
function paintInstall(){
  const card=$("installCard"), pill=$("installPill"), inst=IS_STANDALONE();
  if(card) card.hidden=inst; if(pill) pill.hidden=inst;
}
const SHARE_IC='<svg viewBox="0 0 24 24"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';
const PLUS_IC='<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 8v8M8 12h8"/></svg>';
async function doInstall(){
  buzz(10);
  if(deferredPrompt){
    deferredPrompt.prompt();
    try{ const c=await deferredPrompt.userChoice; if(c&&c.outcome==="accepted"){ Count.installed(); } }catch(e){}
    deferredPrompt=null; paintInstall(); return;
  }
  const sh=$("sheet");
  let body;
  if(IN_APP){
    body=`<p class="note" style="margin:0 4px 14px">Bu uygulamanın içinden ana ekrana eklenemiyor. Bağlantıyı ${IS_IOS?"Safari":"Chrome"}'da aç:</p>
      <div class="group"><div class="istep"><span class="n">1</span><span>Sağ üst veya alttaki <b>⋯</b> menüsüne dokun</span></div>
      <div class="istep"><span class="n">2</span><span><b>${IS_IOS?"Safari'de Aç":"Tarayıcıda aç"}</b> seç</span></div>
      <div class="istep"><span class="n">3</span><span>Açılan sayfada <b>Uygulamayı Yükle</b>'ye tekrar bas</span></div></div>
      <button class="btn" id="copyLink" type="button">Bağlantıyı kopyala</button>`;
  } else if(IS_IOS){
    const chrome=/CriOS|FxiOS|EdgiOS/.test(UA);
    const DOTS='<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>';
    body= chrome ? `<p class="note" style="margin:0 4px 14px">iPhone'da Apple, uygulamanın kendini tek tuşla yüklemesine izin vermiyor. 3 dokunuşla oluyor:</p>
      <div class="group">
        <div class="istep"><span class="n">1</span><span>Adres çubuğundaki <b>Paylaş</b> simgesine dokun</span><span class="ico">${SHARE_IC}</span></div>
        <div class="istep"><span class="n">2</span><span><b>Ana Ekrana Ekle</b>'yi seç</span><span class="ico">${PLUS_IC}</span></div>
        <div class="istep"><span class="n">3</span><span>Sağ üstteki <b>Ekle</b>'ye bas</span></div>
      </div>`
    : `<p class="note" style="margin:0 4px 14px">iPhone'da Apple, uygulamanın kendini tek tuşla yüklemesine izin vermiyor. Safari'de şöyle ekleniyor:</p>
      <div class="group">
        <div class="istep"><span class="n">1</span><span>Sağ alttaki <b>•••</b> simgesine dokun<br><small class="note">Eski iPhone'larda doğrudan alttaki Paylaş simgesine dokun</small></span><span class="ico">${DOTS}</span></div>
        <div class="istep"><span class="n">2</span><span><b>Paylaş</b>'a dokun</span><span class="ico">${SHARE_IC}</span></div>
        <div class="istep"><span class="n">3</span><span>Listeyi aşağı kaydır, <b>Ana Ekrana Ekle</b>'yi seç</span><span class="ico">${PLUS_IC}</span></div>
        <div class="istep"><span class="n">4</span><span>Sağ üstteki <b>Ekle</b>'ye bas</span></div>
      </div>`;
    body+=`<p class="note" style="margin:12px 4px 10px">"Ana Ekrana Ekle" listede yoksa sayfa başka bir uygulamanın içinde açılmıştır. Safari'de aç ve tekrar dene:</p>
      <div class="actions"><a class="btn sm" href="x-safari-https://bulutoxx.github.io/" style="text-align:center;text-decoration:none">Safari'de aç</a><button class="btn sm ghost" id="copyLink" type="button">Bağlantıyı kopyala</button></div>`;
  } else {
    body=`<p class="note" style="margin:0 4px 14px">Tarayıcın tek tuşla yüklemeyi şu an sunmuyor. Elle eklemek için:</p>
      <div class="group"><div class="istep"><span class="n">1</span><span>Sağ üstteki <b>⋮</b> menüsüne dokun</span></div>
      <div class="istep"><span class="n">2</span><span><b>Uygulamayı yükle</b> veya <b>Ana ekrana ekle</b>'yi seç</span></div></div>`;
  }
  sh.innerHTML=`<div class="box" role="dialog" aria-modal="true" aria-label="Uygulamayı yükle"><div class="grab"></div>
    <div class="ihead"><img src="icons/oxxai2-192.png" alt=""><div><h2>OXXai'yi yükle</h2><p class="note">Ücretsiz · reklamsız · 1 MB'tan küçük</p></div></div>
    ${body}<button class="btn ghost" id="instClose" type="button" style="margin-top:12px">Kapat</button></div>
    ${IS_IOS&&!IN_APP&&!/CriOS|FxiOS|EdgiOS/.test(UA)?'<div class="iarrow" aria-hidden="true"></div>':""}`;
  sh.hidden=false;
  const close=()=>{ sh.hidden=true; sh.innerHTML=""; };
  $("instClose").onclick=close; sh.onclick=e=>{ if(e.target===sh) close(); };
  const cp=$("copyLink"); if(cp) cp.onclick=async()=>{ try{ await navigator.clipboard.writeText("https://bulutoxx.github.io"); toast("Bağlantı kopyalandı"); }catch(e){ toast("Kopyalanamadı · Paylaş menüsünü kullan"); } };
}
// Arkadaşına gönder
async function shareApp(){
  const data={title:"OXXai", text:"Futbol skor tahmini: ilk yarı, ikinci yarı, maç sonu. Ücretsiz uygulama:", url:"https://bulutoxx.github.io"};
  try{ if(navigator.share){ await navigator.share(data); return; } }catch(e){ if(e&&e.name==="AbortError") return; }
  try{ await navigator.clipboard.writeText(data.url); toast("Bağlantı kopyalandı"); }catch(e){ toast("Kopyalanamadı · Paylaş menüsünü kullan"); }
}

// Ana sayfaya yükleme kartı + üst bar düğmesi
(function mountInstall(){
  const strip=$("todayStrip");
  const card=document.createElement("div"); card.id="installCard"; card.className="icard";
  card.innerHTML=`<img src="icons/oxxai2-192.png" alt="" loading="lazy" decoding="async">
    <div class="tx"><b>OXXai uygulamasını yükle</b><small data-count hidden></small><small class="sub">Ana ekrandan tek dokunuşla aç, gol bildirimlerini al</small></div>
    <button class="ibtn" type="button" id="installBtn">Yükle</button>`;
  strip.parentNode.insertBefore(card, strip);
  $("installBtn").onclick=doInstall;
  const pill=document.createElement("button"); pill.id="installPill"; pill.className="ipill"; pill.type="button";
  pill.innerHTML=`<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>Yükle`;
  $("modeBtn").before(pill); pill.onclick=doInstall;
  // Rehber: sayaç ve paylaş
  const rh=document.querySelector("#v-rehber .wrap .panel");
  if(rh){ const x=document.createElement("div"); x.className="actions"; x.style.justifyContent="center";
    x.innerHTML=`<small data-count class="note" hidden></small>`;
    const b=document.createElement("div"); b.className="actions"; b.innerHTML=`<button class="btn" type="button" id="rhInstall">Uygulamayı yükle</button><button class="btn ghost" type="button" id="rhShare">Arkadaşına gönder</button>`;
    rh.appendChild(x); rh.appendChild(b); $("rhInstall").onclick=doInstall; $("rhShare").onclick=shareApp; }
  paintInstall();
  setTimeout(()=>Count.load(), 1500);
})();


// =====================================================================
// OXXai v5: Link gönder (WhatsApp, Telegram, SMS...), QR, maç bağlantıları, davet sayacı
// =====================================================================
const MY_REF=(()=>{ let r=lsGet("bx-ref"); if(!r){ r=Math.random().toString(36).slice(2,9); lsSet("bx-ref",r); } return r; })();
const SITE="https://bulutoxx.github.io/";
function appLink(extra){ const u=new URL(SITE); u.searchParams.set("r",MY_REF); if(extra) for(const [k,v] of Object.entries(extra)) u.searchParams.set(k,v); return u.toString(); }
function matchLink(home,away){ return appLink({m:home+"|"+away}); }

// Davetle gelen: davet edenin sayacını bir kez artır
(function trackRef(){
  try{
    const p=new URLSearchParams(location.search), r=p.get("r");
    if(r && r!==MY_REF && /^[a-z0-9]{5,12}$/.test(r) && !lsGet("bx-refd")){ lsSet("bx-refd",r); fetch(`${CNT_URL}/hit/${CNT_NS}/ref-${r}`).catch(()=>{}); }
  }catch(e){}
})();
async function myInvites(){ return Count.call("get","ref-"+MY_REF); }

const SH_IC={
  wa:'<svg viewBox="0 0 24 24"><path fill="#fff" stroke="none" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.8 14.1c-.2.7-1.4 1.3-2 1.4-.5.1-1.2.1-1.9-.1a17 17 0 0 1-1.8-.7 13.6 13.6 0 0 1-5.2-4.6c-.4-.5-1-1.5-1-2.8s.7-2 .9-2.3c.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.4.6-.4.5c-.2.2-.3.4-.1.7.2.3.9 1.4 1.9 2.3 1.3 1.1 2.4 1.5 2.7 1.7.3.1.5.1.7-.1l1-1.2c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.6.3.1.2.1.8-.1 1.5z"/></svg>',
  tg:'<svg viewBox="0 0 24 24"><path fill="#fff" stroke="none" d="M21.9 4.3 18.7 19c-.2 1-.9 1.3-1.7.8l-4.8-3.5-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2L6.5 12.8 1.8 11.3c-1-.3-1-1 .2-1.5L20.6 2.7c.9-.3 1.6.2 1.3 1.6z"/></svg>',
  sms:'<svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.7 7.1L3 21l1.9-6.3A8 8 0 1 1 21 12z"/></svg>',
  x:'<svg viewBox="0 0 24 24"><path fill="#fff" stroke="none" d="M17.8 3h3.1l-6.8 7.8L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.3-8.3L2 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z"/></svg>',
  fb:'<svg viewBox="0 0 24 24"><path fill="#fff" stroke="none" d="M14 8V6.3c0-.8.2-1.3 1.4-1.3H17V2.1c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.5-4 4.1V8H8v3.2h2.6V22H14V11.2h2.6L17 8z"/></svg>',
  copy:'<svg viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2.5"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
  more:'<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>',
  qr:'<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3M21 14v.01M14 21h7v-4"/></svg>'
};
function openShare(o){
  // o: {title, text, url}
  const enc=encodeURIComponent, full=o.text+"\n"+o.url;
  const opts=[
    ["wa","WhatsApp","#25D366",`https://wa.me/?text=${enc(full)}`],
    ["tg","Telegram","#2AABEE",`https://t.me/share/url?url=${enc(o.url)}&text=${enc(o.text)}`],
    ["sms","Mesaj","#34C759",`sms:${IS_IOS?"&":"?"}body=${enc(full)}`],
    ["x","X","#000",`https://twitter.com/intent/tweet?text=${enc(full)}`],
    ["fb","Facebook","#1877F2",`https://www.facebook.com/sharer/sharer.php?u=${enc(o.url)}`],
    ["copy","Kopyala","#3A4660",null],
  ];
  if(navigator.share) opts.push(["more","Diğer","#3A4660",null]);
  const sh=$("sheet");
  sh.innerHTML=`<div class="box" role="dialog" aria-modal="true" aria-label="Link gönder"><div class="grab"></div>
    <h2>${esc(o.title||"Link gönder")}</h2>
    <div class="sharegrid">${opts.map(([k,n,c,u])=>u?`<a class="sopt" href="${esc(u)}" target="_blank" rel="noopener" data-k="${k}"><span style="background:${c}">${SH_IC[k]}</span>${n}</a>`
      :`<button class="sopt" type="button" data-k="${k}"><span style="background:${c}">${SH_IC[k]}</span>${n}</button>`).join("")}</div>
    <div class="linkbox"><span>OXXai</span><button type="button" id="lbCopy">Bağlantıyı kopyala</button></div>
    <div class="qrwrap"><canvas id="qr" width="240" height="240" aria-label="QR kod"></canvas><div><b>Yanındaki arkadaşına okut</b><p class="note">Kamerayı bu koda tutunca OXXai açılır.</p></div></div>
    <div class="invite" id="inviteRow" hidden></div>
    <button class="btn ghost" type="button" id="shClose">Kapat</button></div>`;
  sh.hidden=false; buzz(10);
  const copy=async()=>{ try{ await navigator.clipboard.writeText(full); toast("Kopyalandı · istediğin yere yapıştır"); }catch(e){ toast("Kopyalanamadı · yukarıdan bir uygulama seç"); } buzz(8); };
  sh.querySelectorAll(".sopt").forEach(b=>b.addEventListener("click",async ev=>{
    const k=b.dataset.k; Count.call("hit","share-"+k);
    if(k==="copy"){ ev.preventDefault(); copy(); }
    if(k==="more"){ ev.preventDefault(); try{ await navigator.share({title:o.title,text:o.text,url:o.url}); }catch(e){} }
  }));
  $("lbCopy").onclick=copy;
  drawQR($("qr"), o.url);
  const close=()=>{ sh.hidden=true; sh.innerHTML=""; };
  $("shClose").onclick=close; sh.onclick=e=>{ if(e.target===sh) close(); };
  myInvites().then(n=>{ const r=$("inviteRow"); if(!r) return; r.hidden=false;
    r.innerHTML=n?`<span class="cdot"></span>Senin davetinle <b>${fmtN(n)}</b> kişi OXXai'ye katıldı`:`<span class="cdot"></span>Davet ettiğin herkes burada sayılır`; });
}
function drawQR(canvas, text){
  const go=()=>{ try{
    const q=qrcode(0,"M"); q.addData(text); q.make();
    const n=q.getModuleCount(), ctx=canvas.getContext("2d"), S=canvas.width, pad=14, cs=(S-pad*2)/n;
    ctx.fillStyle="#fff"; ctx.beginPath(); ctx.roundRect?ctx.roundRect(0,0,S,S,18):ctx.rect(0,0,S,S); ctx.fill();
    ctx.fillStyle="#0B1530";
    for(let r=0;r<n;r++) for(let c=0;c<n;c++) if(q.isDark(r,c)) ctx.fillRect(pad+c*cs,pad+r*cs,Math.ceil(cs),Math.ceil(cs));
    const img=new Image(); img.onload=()=>{ const L=S*.22; ctx.fillStyle="#fff"; ctx.fillRect((S-L)/2-4,(S-L)/2-4,L+8,L+8); ctx.drawImage(img,(S-L)/2,(S-L)/2,L,L); }; img.src="icons/oxxai2-192.png";
  }catch(e){ canvas.parentElement.hidden=true; } };
  if(window.qrcode) go(); else { const s=document.createElement("script"); s.src="https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js"; s.onload=go; s.onerror=()=>{ canvas.parentElement.hidden=true; }; document.head.appendChild(s); }
}
function predictionText(inp,r){
  const best=markets(r,inp.odds).filter(x=>!/daha gollü/.test(x.n)).slice(0,2);
  return `⚽ ${inp.home} – ${inp.away}\n🤖 OXXai tahmini\n`+
    `İY ${r.topH1[0].s} · 2Y ${r.topH2[0].s} · MS ${r.topFT[0].s}\n`+
    `1 %${Math.round(r.H*100)} · X %${Math.round(r.D*100)} · 2 %${Math.round(r.A*100)}\n`+
    best.map(b=>`✅ ${b.n} %${Math.round(b.p*100)}`).join("\n")+`\nSen de tahmin et 👇`;
}
const APP_TEXT="⚽ OXXai: hobi amaçlı maç tahmini ve takip aracı. İlk yarı, ikinci yarı ve maç sonu skor tahmini, canlı skor ve gol bildirimi. Şans oyunu değildir · 18+ 👇";
function shareAppSheet(){ openShare({title:"Link gönder", text:APP_TEXT, url:appLink()}); }

// Üst bara paylaş düğmesi, rehberdeki düğmeyi yeni sayfaya bağla
(function mountShare(){
  const b=document.createElement("button"); b.className="iconbtn"; b.id="shareTop"; b.type="button"; b.setAttribute("aria-label","Link gönder");
  b.innerHTML='<svg viewBox="0 0 24 24"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';
  $("modeBtn").before(b); b.onclick=shareAppSheet;
  const rs=$("rhShare"); if(rs){ rs.onclick=shareAppSheet; rs.textContent="Link gönder"; }
  // ana sayfadaki yükleme kartına da "Gönder" ekle
  const ic=$("installCard");
  if(ic){ const s=document.createElement("button"); s.className="ilink"; s.type="button"; s.textContent="Arkadaşına link gönder →"; s.onclick=shareAppSheet; ic.querySelector(".tx").appendChild(s); }
})();

// Tahmin sonucunda: "Arkadaşına gönder" → maç bağlantılı mesaj
const _rp3=renderPrediction;
renderPrediction=function(inp,r){
  _rp3(inp,r);
  const old=$("shareBtn");
  if(old){ old.textContent="Arkadaşına gönder"; old.onclick=()=>openShare({title:"Tahmini gönder", text:predictionText(inp,r), url:matchLink(inp.home,inp.away)}); }
  const acts=$("out").querySelector(".actions");
  if(acts && !$("imgBtn")){ const ib=document.createElement("button"); ib.className="btn ghost"; ib.type="button"; ib.id="imgBtn"; ib.textContent="Resim olarak paylaş";
    ib.onclick=()=>shareCard(inp,r).catch(()=>toast("Paylaşım hazırlanamadı")); acts.appendChild(ib); }
};

// Bağlantıyla gelen maçı otomatik aç: ?m=Ev|Deplasman
(function openFromLink(){
  try{
    const m=new URLSearchParams(location.search).get("m"); if(!m || !m.includes("|")) return;
    const [h,a]=m.split("|").map(s=>s.trim()).filter(Boolean); if(!h||!a) return;
    const tryRun=(n=0)=>{ if(!Object.keys(SEASON).length && n<20) return setTimeout(()=>tryRun(n+1),250);
      $("hn").value=bestTeamName(h); $("an").value=bestTeamName(a); ligManual=false; autoLeague(); fillForm("h"); fillForm("a");
      setTimeout(()=>$("f").requestSubmit(),200); };
    setTimeout(tryRun,800);
  }catch(e){}
})();


// =====================================================================
// OXXai v6: yaklaşan maçların piyasa oranları otomatik, canlı (ileriye dönük) karne
// =====================================================================
let FIXTURES=[];
async function loadFixtures(fresh){
  try{ const r=await fetch("data/fixtures.json"+(fresh?"?t="+Date.now():""),{cache:fresh?"no-store":"no-cache"}); if(r.ok) FIXTURES=await r.json(); }catch(e){}
}
function fixtureFor(home,away){
  const H=findTeam(home), A=findTeam(away); if(!H||!A) return null;
  return FIXTURES.find(f=>f.h===H.name&&f.a===A.name) || null;
}
let autoOdds=false;
function applyFixtureOdds(){
  const f=fixtureFor($("hn").value,$("an").value), hint=$("oddsHint");
  const ids=["o1","ox","o2","oo","ou"];
  if(f && f.odds){
    const vals=[...f.odds, ...(f.ou||["",""])];
    const userTyped=ids.some(id=>$(id).value && !$(id).dataset.auto);
    if(!userTyped){ ids.forEach((id,i)=>{ $(id).value=vals[i]||""; $(id).dataset.auto="1"; }); autoOdds=true; }
    const kd=f.d?ukToDate(f.d,f.t||"12:00"):null;
    if(kd) $("tarih").value=istDay(kd);
    if(hint){ hint.hidden=false; hint.innerHTML=`<span class="cdot"></span>Piyasa oranları otomatik eklendi · ${kd?esc(ist(kd,{day:"numeric",month:"long"})+(f.t?" "+ist(kd,{hour:"2-digit",minute:"2-digit"}):"")):""}`; }
  } else {
    if(autoOdds){ ids.forEach(id=>{ if($(id).dataset.auto){ $(id).value=""; delete $(id).dataset.auto; } }); autoOdds=false; }
    if(hint) hint.hidden=true;
  }
}
["o1","ox","o2","oo","ou"].forEach(id=>$(id).addEventListener("input",()=>{ delete $(id).dataset.auto; }));
(function mountOddsHint(){
  const box=$("oddsBox"); if(!box) return;
  const h=document.createElement("div"); h.id="oddsHint"; h.className="ohint"; h.hidden=true;
  box.before(h);
})();
const _ff=fillForm;
fillForm=function(side){ _ff(side); applyFixtureOdds(); };

// Bugün şeridi: canlı skor servisi boşsa oranlı fikstürlerden doldur
const _rs=renderStrip;
renderStrip=function(){
  _rs();
  const box=$("todayStrip"); if(!box || box.innerHTML) return;
  const today=new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Istanbul"});
  const order=["tr1","en","es","it","de","fr","pt","nl"];
  const list=FIXTURES.filter(f=>f.d===today||f.d===new Date(Date.now()+864e5).toLocaleDateString("sv-SE",{timeZone:"Europe/Istanbul"}))
    .sort((a,b)=>a.d.localeCompare(b.d)||((order.indexOf(a.lg)+99)%99-(order.indexOf(b.lg)+99)%99)||a.t.localeCompare(b.t)).slice(0,14);
  if(!list.length) return;
  const img=n=>{ const u=logoFor(n); return u?`<img src="${esc(u)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`:""; };
  box.innerHTML=`<div class="strip-h"><h3>Yaklaşan maçlar</h3></div><div class="strip">${list.map((f,i)=>`
    <button class="tcard" type="button" data-fx="${i}"><span class="lg">${esc(LEAGUES[f.lg]?LEAGUES[f.lg].n:"")}</span>
      <span class="r">${img(f.h)}<span>${esc(f.h)}</span></span><span class="r">${img(f.a)}<span>${esc(f.a)}</span></span>
      <span class="ft"><span>${f.d===today?"Bugün":"Yarın"} ${esc(f.t||"")}</span><em>Tahmin et</em></span></button>`).join("")}</div>`;
  box.querySelectorAll("[data-fx]").forEach(b=>b.onclick=()=>{ const f=list[+b.dataset.fx];
    $("hn").value=f.h; $("an").value=f.a; ligManual=false; autoLeague(); fillForm("h"); fillForm("a"); Sound.tap(); setTimeout(()=>$("f").requestSubmit(),150); });
};

// Motor: canlı karne (maçtan ÖNCE kilitlenen tahminlerin gerçek sonuçlarla karşılaştırması)
const _rk=renderKarne;
renderKarne=function(){
  _rk();
  const L=MODEL&&MODEL.live; const k=$("karne"); if(!k) return;
  const p=document.createElement("div"); p.className="panel";
  const st=(L&&(L.d30||L.all))||null;
  p.innerHTML=`<h2>Canlı karne</h2>
    <p class="note">Her güncellemede OXXai yaklaşan maçların tahminini maç başlamadan önce kilitler. Maç bitince gerçek sonuçla karşılaştırılır; bu, geçmişe dönük testten bağımsız, en dürüst ölçümdür.</p>
    ${st?`<div class="stats">
      <div class="stat"><div class="k">1X2 doğru · ${st.n} maç</div><div class="n">${pct(st.r1x2)}</div></div>
      <div class="stat"><div class="k">Piyasa oranları</div><div class="n">${st.market_r1x2!=null?pct(st.market_r1x2):"–"}</div></div>
      <div class="stat"><div class="k">2.5 Alt/Üst doğru</div><div class="n">${pct(st.ou25)}</div></div>
      <div class="stat"><div class="k">Maç sonu net skor</div><div class="n">${pct(st.ft_exact)}</div></div>
    </div><p class="note">${L.d30?"Son 30 gün.":"Tüm kayıtlar."} Sonucu beklenen ${L.pending||0} tahmin var.</p>`
    :`<p class="note">${L&&L.pending?`${L.pending} maçın tahmini kilitlendi; maçlar oynandıkça sonuçlar burada görünecek.`:"İlk kilitli tahminler bir sonraki otomatik güncellemede oluşturulacak."}</p>`}`;
  k.prepend(p);
};

// Güncelle düğmesi fikstürleri de tazelesin
$("refreshBtn").addEventListener("click",()=>loadFixtures(true).then(()=>{ applyFixtureOdds(); renderStrip(); }));
loadFixtures().then(()=>{ applyFixtureOdds(); renderStrip(); renderKarne(); });


// =====================================================================
// OXXai v7: Kullanım koşulları, sorumluluk reddi ve ilk açılışta onay
// =====================================================================
const TERMS_VER="2.0", TERMS_DATE="24 Ekim 2026";
const LEGAL_DEV="OXXai geliştiricisi", LEGAL_MAIL="";   // adres bilinçli olarak yayımlanmaz; iletişim Öneri ve görüşler formu üzerinden
const LEGAL_CONTACT=(t)=>`uygulamadaki <a href="#" data-fb="${t||""}">Menü › Öneri ve görüşler</a> bölümü`;
const TERMS_HTML=`
<p><b>Son güncelleme:</b> ${TERMS_DATE} · <b>Sürüm:</b> ${TERMS_VER}</p>
<h3>1. Nitelik</h3><p>OXXai yalnızca <b>hobi amaçlı bir maç tahmini ve takip aracıdır. Şans oyunu değildir.</b> Şans oyunu oynamayı önermez, teşvik etmez, tanıtmaz.</p>
<h3>2. Sunan ve kabul</h3><p>OXXai'yi ${LEGAL_DEV} ücretsiz, reklamsız ve ticari amaç gütmeden sunar. Uygulamayı kullanarak bu koşulları kabul etmiş olursunuz. Kabul etmiyorsanız uygulamayı kullanmayın.</p>
<h3>3. Yaş sınırı</h3><p><b>18 yaşını doldurmamış kişiler uygulamayı kullanamaz.</b></p>
<h3>4. Uygulamanın yaptıkları</h3><p>Maçlar için istatistiksel olasılık hesaplar. Maç sonuçlarını ve canlı skorları gösterir. "Tahmin listem" ile "Sonuç takibim" listelerini yalnızca sizin cihazınızda tutar.</p>
<h3>5. Uygulamanın yapmadıkları</h3><p>Şans oyunu oynatmaz; oyun almaz, iletmez, düzenlemez. Para, bakiye veya ödeme tutmaz. Hiçbir şans oyunu sitesine, bayiye ya da uygulamaya bağlantı vermez ve yönlendirmez. Ödül, promosyon veya kazanç vaat etmez.</p>
<h3>6. Tahminlerin niteliği</h3><p>Tahminler, geçmiş verilere dayanan istatistiksel olasılıklardır. <b>Kesin sonuç değildir ve yanılabilir.</b> "Güçlü tahmin", "Günün Altın Tahminleri" ve benzeri etiketler, modelin hesapladığı olasılığa dayanan istatistiksel işaretlerdir. Öneri veya tavsiye değildir.</p>
<h3>7. Piyasa beklentisi bilgisi</h3><p>Gösterilen oranlar, modelin girdisi olarak ve piyasanın maç hakkındaki beklentisini anlatan bilgi olarak sunulur. Oynama çağrısı değildir. Oranlar gecikmeli, eksik ya da hatalı olabilir. Güncel ve bağlayıcı bilgi yalnızca resmî kaynaktadır.</p>
<h3>8. Bağımsızlık</h3><p>OXXai; Spor Toto Teşkilatı, iddaa, herhangi bir yetkili bayi, kulüp, lig, federasyon veya ESPN ile bağlantılı değildir. Bu kuruluşlar tarafından onaylanmamış ve desteklenmemiştir. Anılan ad ve markalar sahiplerine aittir ve yalnızca verinin kaynağını belirtmek için anılır.</p>
<h3>9. Yasa dışı şans oyunları</h3><p>Türkiye'de yasa dışı şans oyunu oynatmak, buna aracılık etmek ve bunu teşvik etmek suçtur (7258 sayılı Kanun). Kumar da yasaktır. Uygulamayı ve içeriğini bu amaçlarla kullanmayın ve paylaşmayın. Destek için <b>115'i (YEDAM)</b> arayabilirsiniz.</p>
<h3>10. Yasak kullanımlar</h3><p>Uygulamayı ve içeriğini şu amaçlarla kullanamazsınız: ticari amaç gütmek; tahmin veya KUPO satmak, ücretli tahmin grupları kurmak; para veya ödül karşılığı yarışma düzenlemek; herhangi bir şans oyunu hizmetinin reklamını yapmak; otomatik araçlarla toplu veri çekmek; uygulamanın işleyişini bozmak.</p>
<h3>11. Veriler</h3><p>Hesap ve üyelik yoktur. ${LEGAL_DEV}nin sunucusu ve veri tabanı yoktur. Listeleriniz ve tercihleriniz yalnızca cihazınızın tarayıcı depolamasında tutulur. Tarayıcı verilerini silerseniz veya uygulamayı kaldırırsanız bu bilgiler kaybolabilir; yedekleri yoktur. Ayrıntılar için KVKK Aydınlatma Metni'ne bakın.</p>
<h3>12. Üçüncü taraf hizmetler</h3><p>Veriler ve bazı bileşenler üçüncü taraf hizmetlerden gelir. Bu hizmetlerin çalışması, doğruluğu ve kendi veri işlemeleri ${LEGAL_DEV}nin denetiminde değildir.</p>
<h3>13. Hizmetin durumu</h3><p>Uygulama "olduğu gibi" sunulur. Kesintisiz, hatasız veya güncel olacağı garanti edilmez. Uygulama önceden bildirim yapılmadan değiştirilebilir, durdurulabilir veya kaldırılabilir.</p>
<h3>14. Sorumluluğun sınırı</h3><p>Kast ve ağır kusur hâlleri hariç olmak üzere, kanunun izin verdiği ölçüde ${LEGAL_DEV} şunlardan sorumlu değildir: tahmin, oran, skor veya bildirimlere dayanarak verdiğiniz kararlar ve bunların sonuçları (para kaybı dâhil); veri kaybı; üçüncü taraf hizmetlerden kaynaklanan sorunlar. <b>Kararlarınızın sorumluluğu size aittir.</b></p>
<h3>15. Fikrî haklar</h3><p>Uygulamanın kodu, tasarımı, modeli ve metinleri ${LEGAL_DEV}ne aittir. Üçüncü taraf verileri, logolar ve markalar sahiplerine aittir. Hak sahibi olarak bir içeriğin kaldırılmasını istiyorsanız ${LEGAL_CONTACT("İçerik / kaldırma talebi")} üzerinden "İçerik / kaldırma talebi" konusuyla yazın. Talebiniz gecikmeden incelenir.</p>
<h3>16. Değişiklikler</h3><p>Bu koşullar güncellenebilir. Önemli bir değişiklikte uygulama içinde yeniden onay istenir.</p>
<h3>17. Uygulanacak hukuk ve iletişim</h3><p>Bu koşullara Türk hukuku uygulanır. İletişim: ${LEGAL_CONTACT()}.</p>`;
const KVKK_HTML=`
<p><b>Son güncelleme:</b> ${TERMS_DATE}</p>
<h3>1. Veri sorumlusu</h3><p>${LEGAL_DEV}. İletişim: ${LEGAL_CONTACT("KVKK başvurusu")}.</p>
<h3>2. Geliştiricinin işlediği veriler</h3><p>${LEGAL_DEV} kişisel veri toplamaz, saklamaz ve paylaşmaz. Hesap, üyelik, çerez ve reklam yoktur. Uygulama sizden ad, telefon numarası, e-posta veya konum istemez. "Tahmin listem", "Sonuç takibim" ve tercihleriniz yalnızca cihazınızın tarayıcı depolamasında (localStorage) tutulur; geliştiriciye gönderilmez ve geliştirici bunlara erişemez. Bildirimler, cihazınızın kendi bildirim sistemiyle ve sizin izninizle gösterilir.</p>
<h3>3. Dış hizmetlere bağlantılar</h3><p>Uygulamanın çalışması için cihazınız aşağıdaki hizmetlere doğrudan bağlanır. Her bağlantıda IP adresiniz, tarayıcı ve cihaz bilgisi ile isteğin zamanı, internetin işleyişi gereği ilgili hizmete iletilir. Bu hizmetler bu bilgileri kendi gizlilik politikalarına göre işler. Geliştirici bu bilgileri almaz ve göremez.</p>
<ul><li><b>GitHub Pages (GitHub Inc., ABD):</b> uygulamanın kendisini sunar; her açılışta.</li>
<li><b>iddaa sunucuları (Türkiye):</b> bülten, piyasa beklentisi bilgisi (oranlar) ve canlı skor; kullanım sırasında.</li>
<li><b>ESPN (ABD):</b> canlı skor ve takım logoları; kullanım sırasında.</li>
<li><b>abacus.jasoncameron.dev (yurt dışı):</b> yalnızca toplam kullanıcı ve yükleme sayısı; sizi tanımlayan bilgi gönderilmez.</li>
<li><b>jsDelivr ve Hugging Face (yurt dışı):</b> yalnızca "Akıllı mod"u açarsanız yapay zekâ modeli indirilir; mesajlarınız cihazınızda kalır.</li>
<li><b>cdnjs (Cloudflare, yurt dışı):</b> yalnızca paylaşım için QR kodu oluşturduğunuzda.</li><li><b>Web3Forms (yurt dışı, Amazon Web Services altyapısı):</b> yalnızca "Öneri ve görüşler" formundan mesaj gönderdiğinizde (bkz. madde 9).</li></ul>
<h3>4. Amaç ve hukuki sebep</h3><p>Bağlantılar, uygulamanın size sunulması için teknik olarak zorunludur (KVKK md. 5/2-c). Toplam kullanıcı sayısını ölçmek, geliştiricinin meşru menfaatine dayanır (KVKK md. 5/2-f). Açık rızaya dayanan bir işleme yoktur.</p>
<h3>5. Yurt dışı</h3><p>Yurt dışındaki hizmetlere bağlantı, cihazınızın bu hizmetlere doğrudan istek göndermesiyle kurulur. Geliştirici tarafından yurt dışına veri aktarımı yapılmaz. "Akıllı mod" ve QR paylaşımı isteğe bağlıdır; kullanmazsanız bu hizmetlere bağlanılmaz.</p>
<h3>6. Saklama</h3><p>Geliştirici veri saklamaz. Cihazınızdaki verileri istediğiniz zaman bu sayfadaki <b>"Bu cihazdaki OXXai verilerini sil"</b> düğmesiyle veya tarayıcı verilerini temizleyerek silebilirsiniz.</p>
<h3>7. Haklarınız (KVKK md. 11)</h3><ul><li>Kişisel verinizin işlenip işlenmediğini öğrenmek ve işlenmişse bilgi istemek;</li><li>işleme amacını ve amaca uygun kullanılıp kullanılmadığını öğrenmek;</li><li>verinin aktarıldığı üçüncü kişileri öğrenmek;</li><li>verinin düzeltilmesini, silinmesini veya yok edilmesini ve bunun aktarılan kişilere bildirilmesini istemek;</li><li>yalnızca otomatik sistemlerle yapılan analizin aleyhinize sonucuna itiraz etmek;</li><li>kanuna aykırı işleme yüzünden doğan zararın giderilmesini istemek.</li></ul>
<h3>8. Başvuru</h3><p>Taleplerinizi ${LEGAL_CONTACT("KVKK başvurusu")} üzerinden "KVKK başvurusu" konusuyla yazılı olarak iletebilirsiniz. Başvurular en geç 30 gün içinde ücretsiz olarak sonuçlandırılır (KVKK md. 13). Yanıt alamazsanız veya yanıtı yetersiz bulursanız Kişisel Verileri Koruma Kurulu'na şikâyette bulunabilirsiniz (KVKK md. 14).</p>
<h3>9. Öneri ve görüşler formu</h3><p>Formdan mesaj gönderirseniz şu bilgiler işlenir: seçtiğiniz konu, mesajınız, isteğe bağlı olarak yazdığınız e-posta adresiniz ve uygulama sürümü; iletim sırasında IP adresiniz form servisine ulaşır. <b>Amaç:</b> önerinizi, hata bildiriminizi veya talebinizi değerlendirmek ve isterseniz size dönüş yapmak. <b>Hukuki sebep:</b> talebinizin değerlendirilmesindeki meşru menfaat (KVKK md. 5/2-f); e-posta yazdıysanız size dönüş yapılması. <b>Yurt dışı:</b> mesajınız, iletim için yurt dışındaki Web3Forms servisine aktarılır; bu aktarım her gönderimde ayrıca alınan açık rızanıza dayanır (KVKK md. 9/6-a) ve rıza vermezseniz form gönderilmez. <b>Saklama:</b> mesajlar geliştiricinin e-posta kutusunda en fazla 1 yıl tutulur, sonra silinir; form servisi kendi kayıtlarını kendi politikasına göre (ücretsiz planda 30 gün) tutar. Mesajınıza kişisel bilgi (kimlik no, telefon, adres) yazmayın.</p>`;

function termsAccepted(){ try{ const t=JSON.parse(localStorage.getItem("bx-terms")||"null"); return t && t.v===TERMS_VER; }catch(e){ return false; } }
function legalWipeBtn(){ return `<div class="lg-wipe"><button type="button" class="btn ghost" data-wipe="1">🗑 Bu cihazdaki OXXai verilerini sil</button><small>Listelerin, takip ettiklerin, tercihlerin ve onayın silinir; uygulama yeniden başlar.</small></div>`; }
document.addEventListener("click",e=>{ const b=e.target.closest("[data-wipe]"); if(!b) return;
  if(b.dataset.wipe==="1"){ b.dataset.wipe="2"; b.textContent="Emin misin? Silmek için tekrar dokun"; b.classList.add("danger"); setTimeout(()=>{ if(b.dataset.wipe==="2"){ b.dataset.wipe="1"; b.textContent="🗑 Bu cihazdaki OXXai verilerini sil"; b.classList.remove("danger"); } },5000); return; }
  try{ Object.keys(localStorage).filter(k=>k.startsWith("bx-")).forEach(k=>localStorage.removeItem(k)); }catch(_){}
  toast("Bu cihazdaki OXXai verileri silindi"); setTimeout(()=>location.reload(),900); });
function showTerms(gate){
  const old=$("gate"); if(old) old.remove();
  const el=document.createElement("div"); el.className="gate"; el.id="gate";
  el.innerHTML=`<div class="gbox" role="dialog" aria-modal="true" aria-labelledby="gT">
    <img class="glogo" src="icons/oxxai-logo.webp" alt="OXXai" loading="lazy" decoding="async">
    <h2 id="gT">${gate?"OXXai'ye hoş geldin":"Kullanım koşulları ve KVKK"}</h2>
    ${gate?`<p class="note" style="text-align:center;margin-top:-4px">Devam etmeden önce lütfen oku.</p>`:""}
    <div class="gsum">
      <div><span>🧪</span><p>OXXai yalnızca <b>hobi amaçlı bir maç tahmini ve takip aracıdır. Şans oyunu değildir.</b></p></div>
      <div><span>🚫</span><p>Oyun almaz, para tutmaz. Hiçbir şans oyunu sitesine veya bayiye yönlendirmez.</p></div>
      <div><span>📊</span><p>Tahminler istatistiksel olasılıktır. <b>Yanılabilir ve tavsiye değildir.</b></p></div>
      <div><span>📈</span><p>Oranlar yalnızca piyasa beklentisi bilgisidir. Oynama çağrısı değildir.</p></div>
      <div><span>🔒</span><p>Hesap yok. Listelerin yalnızca bu cihazda kalır.</p></div>
      <div><span>⚖️</span><p><b>Yasa dışı şans oyunları suçtur.</b> Destek: <b>115 (YEDAM)</b>.</p></div>
    </div>
    <details class="gfull" id="gTerms"><summary>Kullanım Koşulları ve Sorumluluk Reddi (tam metin)</summary><div class="terms">${TERMS_HTML}</div></details>
    <details class="gfull" id="gKvkk"><summary>KVKK Aydınlatma Metni (tam metin)</summary><div class="terms">${KVKK_HTML}</div></details>
    ${gate?`<label class="gchk"><input type="checkbox" id="g18"><span>18 yaşını doldurdum.</span></label>
    <label class="gchk"><input type="checkbox" id="gNb"><span>OXXai'nin şans oyunu olmadığını ve tahminlerin kesin olmadığını anladım. Kararlarımın sorumluluğu bana aittir.</span></label>
    <label class="gchk"><input type="checkbox" id="gOk" disabled><span>Kullanım Koşulları'nı okudum ve kabul ediyorum. <small class="gneed" id="gOkN">(önce yukarıdaki tam metni aç)</small></span></label>
    <label class="gchk"><input type="checkbox" id="gKv" disabled><span>KVKK Aydınlatma Metni'ni okudum ve anladım. <small class="gneed" id="gKvN">(önce yukarıdaki tam metni aç)</small></span></label>
    <button class="btn" id="gGo" type="button" disabled>Devam et</button>
    <p class="note" style="text-align:center">Ücretsiz · Reklamsız · Ticari değildir. Resmî kurumlar, kulüpler ve şans oyunu şirketleriyle bağlantısı yoktur. Kabul etmezsen uygulama kullanılamaz.</p>`
    :`<p class="note">Kabul ettiğin sürüm ve tarih: ${(()=>{ try{ const t=JSON.parse(localStorage.getItem("bx-terms")); return "v"+t.v+" · "+new Date(t.at).toLocaleString("tr-TR")+(t.inst?" · yükleme onayı "+new Date(t.inst).toLocaleString("tr-TR"):""); }catch(e){ return "–"; } })()}</p>
    ${legalWipeBtn()}
    <button class="btn" id="gGo" type="button">Kapat</button>`}
  </div>`;
  document.body.appendChild(el);
  const go=$("gGo");
  if(gate){
    const upd=()=>{ go.disabled=!["g18","gNb","gOk","gKv"].every(id=>$(id).checked); };
    ["g18","gNb","gOk","gKv"].forEach(id=>$(id).onchange=upd);
    // koşullar görülmeden onay kutusu işaretlenemez (TBK 20-25 genel işlem koşulları)
    $("gTerms").addEventListener("toggle",()=>{ if($("gTerms").open){ $("gOk").disabled=false; const n=$("gOkN"); if(n) n.remove(); } });
    $("gKvkk").addEventListener("toggle",()=>{ if($("gKvkk").open){ $("gKv").disabled=false; const n=$("gKvN"); if(n) n.remove(); } });
    go.onclick=()=>{ try{ localStorage.setItem("bx-terms",JSON.stringify({v:TERMS_VER, at:Date.now(), kvkk:true})); }catch(e){}
      Count.call("hit","accept"); buzz(10); Sound.ready(); el.classList.add("out"); setTimeout(()=>el.remove(),400);
      if(window._pendInst){ window._pendInst=false; setTimeout(()=>doInstall(),420); } };
  } else {
    go.onclick=()=>{ el.classList.add("out"); setTimeout(()=>el.remove(),300); };
  }
}

// İlk açılışta (veya koşullar değişince) onay zorunlu
if(!termsAccepted()) setTimeout(()=>showTerms(true), 900);

// Yükleme öncesi de onay kontrolü
const _doInstall=doInstall;
doInstall=function(){ if(!termsAccepted()){ showTerms(true); return; } return _doInstall(); };
document.querySelectorAll("#installBtn,#installPill,#rhInstall").forEach(b=>b&&(b.onclick=()=>doInstall()));

// Rehber'e "Kullanım koşulları" bölümü
(function mountLegal(){
  const wrap=document.querySelector("#v-rehber .wrap"); if(!wrap) return;
  const p=document.createElement("div"); p.className="panel"; p.id="legal";
  p.innerHTML=`<h2>Kullanım Koşulları ve Sorumluluk Reddi</h2>
    <div class="terms">${TERMS_HTML}</div><h2 style="margin-top:18px">KVKK Aydınlatma Metni</h2><div class="terms">${KVKK_HTML}</div>${legalWipeBtn()}`;
  wrap.appendChild(p);
})();

// Her tahmin sonucunun altında kısa uyarı
const _rp4=renderPrediction;
renderPrediction=function(inp,r){
  _rp4(inp,r);
  const d=document.createElement("p"); d.className="disc";
  d.innerHTML=`Bu bir istatistiksel tahmindir; kesin sonuç veya tavsiye değildir. Kararlar ve olası kayıplar kullanıcıya aittir · 18+ · <a href="#rehber" id="discLink">Koşullar</a>`;
  $("out").appendChild(d);
  $("discLink").onclick=e=>{ e.preventDefault(); showTerms(false); };
};
// Ayarlar sayfasına da bağlantı (asıl açma dinleyicisinden sonra çalışır)
$("setBtn").addEventListener("click",()=>{ const box=document.querySelector("#sheet .box"); if(!box||$("termsBtn")) return;
  const b=document.createElement("button"); b.className="btn ghost"; b.type="button"; b.id="termsBtn"; b.style.marginBottom="10px"; b.textContent="Kullanım koşulları ve sorumluluk reddi";
  b.onclick=()=>{ $("sheet").hidden=true; $("sheet").innerHTML=""; showTerms(false); }; $("setDone").before(b); });


// =====================================================================
// OXXai v8: resimli, adım adım yükleme rehberi (herkes için basit)
// =====================================================================
const SAFARI_VER=+((UA.match(/Version\/(\d+)/)||[])[1]||0);
const IOS_CHROME=/CriOS|FxiOS|EdgiOS/.test(UA);
const ICN={
  dots:'<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
  share:'<svg viewBox="0 0 24 24"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>',
  plus:'<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 8v8M8 12h8"/></svg>',
  book:'<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
  tab:'<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  copy:'<svg viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5h10"/></svg>',
  back:'<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  kebab:'<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>'
};
const tapRing='<span class="tap" aria-hidden="true"></span>';
const mock={
  safariBar:(hl)=>`<div class="mk-bar"><span class="mk-c">${ICN.back}</span><span class="mk-url">OXXai</span><span class="mk-c ${hl==="dots"?"hl":""}">${ICN.dots}${hl==="dots"?tapRing:""}</span></div>`,
  oldBar:()=>`<div class="mk-bar old"><span class="mk-c">${ICN.back}</span><span class="mk-c"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></span><span class="mk-c hl">${ICN.share}${tapRing}</span><span class="mk-c">${ICN.book}</span><span class="mk-c">${ICN.copy}</span></div>`,
  menu:()=>`<div class="mk-sheet"><div class="mk-row hl">${ICN.share}<b>Paylaş</b>${tapRing}</div><div class="mk-row dim">${ICN.book}<b>Yer İşaretlerine Ekle</b></div><div class="mk-row dim">${ICN.tab}<b>Yeni Sekme</b></div></div>`,
  shareSheet:()=>`<div class="mk-sheet"><div class="mk-apps"><i style="background:#25D366"></i><i style="background:#34C759"></i><i style="background:#0A84FF"></i><i style="background:#FF9500"></i></div>
    <div class="mk-row dim">${ICN.copy}<b>Kopyala</b></div><div class="mk-row dim">${ICN.book}<b>Okuma Listesine Ekle</b></div>
    <div class="mk-row hl">${ICN.plus}<b>Ana Ekrana Ekle</b>${tapRing}</div></div>`,
  addDlg:()=>`<div class="mk-dlg"><div class="mk-top"><span>Vazgeç</span><b>Ana Ekrana Ekle</b><span class="mk-add hl">Ekle${tapRing}</span></div>
    <div class="mk-app"><img src="icons/oxxai2-192.png" alt=""><div><b>OXXai</b><small>Ana ekran uygulaması</small></div></div></div>`,
  home:()=>`<div class="mk-home">${'<i></i>'.repeat(7)}<span class="mk-me"><img src="icons/oxxai2-192.png" alt=""><small>OXXai</small></span>${'<i></i>'.repeat(4)}</div>`,
  chromeTop:()=>`<div class="mk-bar top"><span class="mk-url">OXXai</span><span class="mk-c hl">${ICN.share}${tapRing}</span></div>`,
  androidTop:()=>`<div class="mk-bar top"><span class="mk-url">OXXai</span><span class="mk-c hl">${ICN.kebab}${tapRing}</span></div>`,
  androidMenu:()=>`<div class="mk-sheet"><div class="mk-row dim">${ICN.tab}<b>Yeni sekme</b></div><div class="mk-row hl">${ICN.plus}<b>Ana ekrana ekle</b>${tapRing}</div><div class="mk-row dim">${ICN.book}<b>Yer işaretleri</b></div></div>`,
  androidDlg:()=>`<div class="mk-dlg"><div class="mk-app"><img src="icons/oxxai2-192.png" alt=""><div><b>OXXai</b><small>Ana ekran uygulaması</small></div></div><div class="mk-btns"><span>İptal</span><span class="mk-add hl">Ekle${tapRing}</span></div></div>`
};
function installSlides(){
  const done={t:"Hazır! 🎉", s:"Ana ekrandaki <b>OXXai</b> simgesine dokun. Uygulama tam ekran açılır.", m:mock.home()};
  if(IS_IOS && IOS_CHROME) return [
    {t:"Yukarıdaki <b>Paylaş</b> simgesine dokun", s:"Adres çubuğunun sağında", m:mock.chromeTop()},
    {t:"<b>Ana Ekrana Ekle</b>'ye dokun", s:"Görmüyorsan listeyi yukarı kaydır", m:mock.shareSheet()},
    {t:"Sağ üstteki <b>Ekle</b>'ye bas", s:"", m:mock.addDlg()}, done];
  if(IS_IOS && SAFARI_VER>=26) return [
    {t:"Sağ alttaki <b>•••</b> düğmesine dokun", s:"Ekranın en altında, adresin sağında", m:mock.safariBar("dots")},
    {t:"<b>Paylaş</b>'a dokun", s:"Açılan menünün en üstünde", m:mock.menu()},
    {t:"<b>Ana Ekrana Ekle</b>'ye dokun", s:"Görmüyorsan listeyi yukarı kaydır", m:mock.shareSheet()},
    {t:"Sağ üstteki <b>Ekle</b>'ye bas", s:"", m:mock.addDlg()}, done];
  if(IS_IOS) return [
    {t:"Alttaki <b>Paylaş</b> simgesine dokun", s:"Ok yukarı bakan kare simge", m:mock.oldBar()},
    {t:"<b>Ana Ekrana Ekle</b>'ye dokun", s:"Görmüyorsan listeyi yukarı kaydır", m:mock.shareSheet()},
    {t:"Sağ üstteki <b>Ekle</b>'ye bas", s:"", m:mock.addDlg()}, done];
  return [
    {t:"Sağ üstteki <b>⋮</b> menüsüne dokun", s:"Adres çubuğunun sağında", m:mock.androidTop()},
    {t:"<b>Ana ekrana ekle</b>'ye dokun", s:"Bazı telefonlarda adı “Uygulamayı yükle”", m:mock.androidMenu()},
    {t:"<b>Ekle</b>'ye bas", s:"", m:mock.androidDlg()}, done];
}
// Kompakt rehber: ekranın üstünde küçük bir kart; sayfayı ve Safari'nin alt çubuğunu kapatmaz
function openInstallGuide(){
  const slides=installSlides(); let i=0;
  const old=$("coach"); if(old) old.remove();
  const c=document.createElement("div"); c.id="coach"; c.className="coach"; c.setAttribute("role","dialog"); c.setAttribute("aria-label","Uygulamayı yükle");
  document.body.appendChild(c);
  let arrow=null;
  const close=()=>{ c.remove(); if(arrow) arrow.remove(); };
  const paint=()=>{
    const s=slides[i], last=i===slides.length-1;
    c.innerHTML=`<div class="ch-top"><span class="ch-n">${last?"✓":i+1}</span><span class="ch-of">${last?"Tamam":`Adım ${i+1} / ${slides.length-1}`}</span>
        <button class="ch-x" type="button" aria-label="Kapat">✕</button></div>
      <div class="ch-t">${s.t}</div>${s.s?`<div class="ch-s">${s.s}</div>`:""}
      <div class="ch-mock">${s.m}</div>
      <div class="ch-nav"><button class="ch-b ghost" type="button" data-a="p" ${i?"":"disabled"}>Geri</button>
        <button class="ch-b" type="button" data-a="n">${last?"Kapat":i===slides.length-2?"Ekledim ✓":"Yaptım, sonraki"}</button></div>
      ${i===0&&IS_IOS?`<div class="ch-help">Seçenek çıkmıyorsa: <a href="x-safari-https://bulutoxx.github.io/">Safari'de aç</a></div>`:""}`;
    c.querySelector(".ch-x").onclick=close;
    c.querySelector('[data-a="n"]').onclick=()=>{ if(last) close(); else { i++; paint(); Sound.tap(); buzz(6); } };
    c.querySelector('[data-a="p"]').onclick=()=>{ if(i){ i--; paint(); Sound.tap(); } };
    // İlk adımda sağ alttaki ••• (veya alttaki Paylaş) düğmesini gösteren ok
    if(arrow){ arrow.remove(); arrow=null; }
    if(i===0 && IS_IOS && !IOS_CHROME){ arrow=document.createElement("div"); arrow.className="iarrow"+(SAFARI_VER>=26?"":" mid"); document.body.appendChild(arrow); }
    if(PREFS.voiceMenu||PREFS.voice) Voice.say(c.querySelector(".ch-t").textContent, true);
  };
  paint();
}
// Yükle: Android/Chrome'da tek dokunuş, diğerlerinde resimli rehber
const _inst=doInstall;
doInstall=async function(){
  if(!termsAccepted()){ showTerms(true); return; }
  if(deferredPrompt) return _inst();
  if(IN_APP) return _inst();          // uygulama içi tarayıcı: "tarayıcıda aç" yönergesi
  openInstallGuide();
};
["installBtn","installPill","rhInstall"].forEach(id=>{ const b=$(id); if(b) b.onclick=()=>doInstall(); });


// =====================================================================
// OXXai v9: Maç seç menüsü (canlı + sıradaki maçlar, tüm ligler, arama)
// =====================================================================
// football-data saatleri İngiltere saatidir; İstanbul saatine çevir
function lastSunday(y,m){ const d=new Date(Date.UTC(y,m+1,0)); d.setUTCDate(d.getUTCDate()-d.getUTCDay()); return d; }
function ukToDate(d,t){
  const [y,mo,da]=d.split("-").map(Number), [hh,mm]=(t||"12:00").split(":").map(Number);
  const utcGuess=Date.UTC(y,mo-1,da,hh,mm);
  const s=lastSunday(y,2).getTime()+3600e3, e=lastSunday(y,9).getTime()+3600e3; // BST: Mart son pazar 01:00 UTC – Ekim son pazar 01:00 UTC
  const bst=utcGuess-3600e3>=s && utcGuess-3600e3<e;
  return new Date(utcGuess-(bst?3600e3:0));
}
const IST_F=new Map(), IST_D=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"});
const ist=(dt,o)=>{ const k=JSON.stringify(o||{}); let f=IST_F.get(k); if(!f){ f=new Intl.DateTimeFormat("tr-TR",Object.assign({timeZone:"Europe/Istanbul"},o)); IST_F.set(k,f); } return f.format(dt); };
// YH-51: Türkiye 2016-09-07'den beri sabit UTC+3 → gün aritmetikle (Intl yalnız aralık dışında / Date olmayan girdide)
const IST_T0=1473195600000, IST_T1=4102444800000, IST_P=n=>n<10?"0"+n:""+n;
const istDay=dt=>{ const t=dt instanceof Date?dt.getTime():NaN;
  if(t>=IST_T0&&t<IST_T1){ const d=new Date(t+108e5); return d.getUTCFullYear()+"-"+IST_P(d.getUTCMonth()+1)+"-"+IST_P(d.getUTCDate()); }
  return IST_D.format(dt); };

// Sıradaki maçlar için ESPN'den bugün + yarın
const Pick={ extra:{}, loaded:false,
  async loadEspn(){
    // yalnızca bugün/yarın maçı olan takip edilen ligler (+ fikstür dosyasında olmayan kupalar)
    const soon=new Set((typeof FIXTURES!=="undefined"?FIXTURES:[]).filter(f=>{ const dd=Date.parse(f.d)-Date.now(); return dd>-2*864e5&&dd<3*864e5; }).map(f=>f.lg));
    const lgs=Object.keys(ESPN).filter(l=>(PREFS.leagues.includes(l)||["tr1","en","es","it","de","fr","ucl","uel","uecl"].includes(l)) && (soon.has(l)||["ucl","uel","uecl","us","br","ar","mx","jp"].includes(l)||!soon.size));
    const days=[0,1].map(o=>new Date(Date.now()+o*864e5).toLocaleDateString("sv-SE",{timeZone:"Europe/Istanbul"}).replace(/-/g,""));
    // Amerika ligleri: ESPN günü ABD saatine göre; İstanbul gecesindeki maçlar bir önceki ABD gününde
    const AMER=new Set(["us","br","ar","mx","col","mx2","nwsl","chi","per","ecu","uru","par","ven","bol","ar2","br2","usl","hon","crc","gua","slv","mxw"]);
    const yday=new Date(Date.now()-864e5).toLocaleDateString("sv-SE",{timeZone:"Europe/Istanbul"}).replace(/-/g,"");
    // YH-76: (lig, gün) sayfası yalnız gerekince yeniden istenir — canlı maç varsa ya da bir maçın başlamasına ≤ 15 dk kaldıysa her turda;
    // yoksa (boş gün, bitmiş maçlar, saatler sonraki maçlar) en geç 30 dk'da bir ya da ilk maçtan 15 dk önce. İlk açılışta hepsi istenir.
    // YH-149: iki aşama — (A) bugün (+ Amerika liglerinde ABD dünü) hemen işlenir ve döner; (B) yarın A bittikten sonra arka planda.
    if(this.bg){ try{ await this.bg; }catch(e){} }
    const now0=Date.now(), DUE=this.due||(this.due={});
    const iste=ds=>{ const jobs=[]; for(const lg of lgs) for(const d of ds(lg)){ const key=lg+"|"+d; if(DUE[key]&&now0<DUE[key]) continue;
      jobs.push(fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${ESPN[lg]}/scoreboard?dates=${d}`,{cache:"no-store"})
      .then(r=>r.ok?r.json():null).then(j=>({lg,j,key})).catch(()=>null)); } return Promise.all(jobs); };
    this.isle(await iste(lg=>AMER.has(lg)?[yday,days[0]]:[days[0]]), now0);
    this.loaded=true;
    this.bg=iste(()=>[days[1]]).then(res=>{ this.isle(res, now0); try{ if(typeof renderBulten==="function"&&!$("v-bulten").hidden) renderBulten(); }catch(e){} })
      .catch(()=>{}).finally(()=>{ this.bg=null; });
  },
  isle(res, now0){
    const DUE=this.due||(this.due={});
    for(const x of res){ if(!x||!x.j) continue;
      let due=now0+18e5; for(const ev of x.j.events||[]){ const st=(ev.status&&ev.status.type&&ev.status.type.state)||"pre";
        if(st==="in"){ due=0; break; } if(st==="pre"){ const t=Date.parse(ev.date); due=isFinite(t)?Math.min(due,t-9e5):0; } }
      DUE[x.key]=due>now0?due:0; }
    for(const x of res){ if(!x||!x.j) continue; for(const ev of x.j.events||[]){
      const c=ev.competitions&&ev.competitions[0]; if(!c) continue;
      const H=c.competitors.find(z=>z.homeAway==="home"), A=c.competitors.find(z=>z.homeAway==="away"); if(!H||!A) continue;
      const st=ev.status&&ev.status.type||{};
      this.extra[ev.id]={id:ev.id, lg:x.lg, date:ev.date, state:st.state||"pre", clock:(ev.status&&ev.status.displayClock)||"", detail:st.shortDetail||"",
        h:H.team.displayName, a:A.team.displayName, hl:H.team.logo||"", al:A.team.logo||"", hs:H.score===""?null:+H.score, as:A.score===""?null:+A.score};
      if(H.team.logo) LIVE_LOGOS.set(norm(H.team.displayName),H.team.logo); if(A.team.logo) LIVE_LOGOS.set(norm(A.team.displayName),A.team.logo);
    } }
  },
  list(){
    const now=Date.now(), out=[], seen=new Set();
    const key=(lg,h,a)=>lg+"|"+norm(bestTeamName(h))+"|"+norm(bestTeamName(a));
    const RK={pre:0,in:1,post:2}, LE=Live.events(), espn={...LE};
    for(const [id,e] of Object.entries(this.extra)){ const o=LE[id]; if(!o || (RK[e.state]||0)>=(RK[o.state]||0)) espn[id]=e; }
    for(const e of Object.values(espn)){
      const dt=new Date(e.date); if(e.state==="post" || dt.getTime()>now+3*864e5) continue;
      const k=key(e.lg,e.h,e.a); if(seen.has(k)) continue; seen.add(k);
      out.push({src:"espn", id:e.id, lg:e.lg, dt, live:e.state==="in", clock:e.clock, h:e.h, a:e.a, hl:e.hl, al:e.al, hs:e.hs, as:e.as});
    }
    for(const f of FIXTURES){
      const dt=ukToDate(f.d,f.t); if(dt.getTime()<now-2*3600e3) continue;   // başlamış ve muhtemelen bitmiş maçları gösterme
      const k=key(f.lg,f.h,f.a); if(seen.has(k)) continue; seen.add(k);
      out.push({src:"fx", lg:f.lg, dt, live:false, h:f.h, a:f.a, odds:!!f.odds, started:dt.getTime()<now, iid:f.iid});
    }
    return out.sort((x,y)=>(y.live-x.live) || (x.dt-y.dt));
  }
};
const TOPL=["ucl","uel","uecl","tr1","en","es","it","de","fr","pt","nl","be","tr2"];
function openPicker(){
  const sh=$("sheet");
  sh.innerHTML=`<div class="box picker" role="dialog" aria-modal="true" aria-label="Maç seç"><div class="grab"></div>
    <div class="pk-h"><h2>Maç seç</h2><button class="ch-x" type="button" id="pkX" aria-label="Kapat">✕</button></div>
    <input id="pkQ" type="search" placeholder="Takım veya lig ara" autocomplete="off" aria-label="Maç ara">
    <div class="seg pk-seg" role="group"><button data-f="all" aria-pressed="true">Tümü</button><button data-f="live" aria-pressed="false">Canlı</button><button data-f="today" aria-pressed="false">Bugün</button><button data-f="tom" aria-pressed="false">Yarın</button><button data-f="top" aria-pressed="false">Büyük ligler</button></div>
    <div id="pkList" class="pk-list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div></div>`;
  sh.hidden=false;
  let f="all", q="";
  const close=()=>{ sh.hidden=true; sh.innerHTML=""; };
  $("pkX").onclick=close; sh.onclick=e=>{ if(e.target===sh) close(); };
  const today=istDay(new Date()), tom=istDay(new Date(Date.now()+864e5));
  const draw=()=>{
    const box=$("pkList"); if(!box) return;
    let L=Pick.list();
    if(f==="live") L=L.filter(m=>m.live);
    if(f==="today") L=L.filter(m=>istDay(m.dt)===today);
    if(f==="tom") L=L.filter(m=>istDay(m.dt)===tom);
    if(f==="top") L=L.filter(m=>TOPL.includes(m.lg));
    if(q){ const n=norm(q); L=L.filter(m=>norm(m.h).includes(n)||norm(m.a).includes(n)||norm(LEAGUES[m.lg]?LEAGUES[m.lg].n:"").includes(n)); }
    if(!L.length){ box.innerHTML=`<div class="empty"><b>${Pick.loaded?"Maç bulunamadı":"Maçlar yükleniyor…"}</b>${Pick.loaded?"Filtreyi değiştir ya da farklı bir arama yap.":""}</div>`; return; }
    const groups=[]; const gi={};
    for(const m of L){ const g=m.live?"🔴 Şimdi canlı":istDay(m.dt)===today?"Bugün":istDay(m.dt)===tom?"Yarın":ist(m.dt,{weekday:"long",day:"numeric",month:"long"});
      if(!(g in gi)){ gi[g]=groups.length; groups.push({g,items:[]}); } groups[gi[g]].items.push(m); }
    const lg=m=>esc(LEAGUES[m.lg]?LEAGUES[m.lg].n:"");
    const im=(u,n)=>{ const url=u||logoFor(n); return url?`<img src="${esc(url)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`:`<span class="pk-in">${esc(initials(n))}</span>`; };
    box.innerHTML=groups.map(G=>`<h3 class="pk-g">${esc(G.g)}</h3>`+G.items.slice(0,120).map((m,k)=>`
      <button class="pk-m ${m.live?"live":""}" type="button" data-i="${L.indexOf(m)}">
        <span class="pk-t">${m.live?`<b>${esc(m.clock||"Canlı")}</b>`:m.started?"Başladı":esc(ist(m.dt,{hour:"2-digit",minute:"2-digit"}))}<small>${lg(m)}</small></span>
        <span class="pk-teams"><span>${im(m.hl,m.h)}<em>${esc(m.h)}</em>${m.live?`<b>${m.hs??""}</b>`:""}</span><span>${im(m.al,m.a)}<em>${esc(m.a)}</em>${m.live?`<b>${m.as??""}</b>`:""}</span></span>
        <span class="pk-go">Tahmin<br>et ›</span></button>`).join("")).join("");
    box.querySelectorAll(".pk-m").forEach(b=>b.onclick=()=>{ const m=L[+b.dataset.i]; close(); Sound.tap(); buzz(8); pickMatch(m); });
  };
  sh.querySelectorAll(".pk-seg button").forEach(b=>b.onclick=()=>{ f=b.dataset.f; sh.querySelectorAll(".pk-seg button").forEach(x=>x.setAttribute("aria-pressed",x===b)); draw(); });
  $("pkQ").oninput=e=>{ q=e.target.value.trim(); draw(); };
  draw();
  if(!Pick.loaded || Date.now()-(Pick.at||0)>120e3){ Pick.at=Date.now(); Pick.loadEspn().then(draw); }
}
function pickMatch(m){
  $("hn").value=bestTeamName(m.h); $("an").value=bestTeamName(m.a);
  $("tarih").value=istDay(m.dt);
  ["hma","hmd","ama","amd"].forEach(id=>$(id).value="0"); ["hgk","agk","hfa","afa"].forEach(id=>$(id).checked=false);
  ["o1","ox","o2","oo","ou"].forEach(id=>{ $(id).value=""; delete $(id).dataset.auto; });
  ligManual=false; autoLeague(); fillForm("h"); fillForm("a");
  if(CUP_NAMES[m.lg] && [...$("lig").options].some(o=>o.value===m.lg)){ $("lig").value=m.lg; ligManual=true; }
  const tb=document.querySelector('nav.tabs button[data-v="tahmin"]'); if(tb.getAttribute("aria-current")!=="page") tb.click();
  window.scrollTo({top:0,behavior:"smooth"});
  setTimeout(()=>$("f").requestSubmit(),250);
}
// Tahmin sayfasına büyük "Maç seç" düğmesi
(function mountPicker(){
  const form=$("f"); if(!form) return;
  const b=document.createElement("button"); b.type="button"; b.id="pickBtn"; b.className="pickbtn";
  b.innerHTML=`<span class="pk-ic"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="17" rx="3"/><path d="M3 9h18M8 2v4M16 2v4"/></svg></span>
    <span class="pk-tx"><b>Maç seç</b><small id="pickSub">Canlı ve sıradaki maçlar · tüm ligler</small></span><span class="pk-ar">›</span>`;
  form.parentNode.insertBefore(b, form);
  b.onclick=openPicker;
  const upd=()=>{ const L=Pick.list(); const live=L.filter(m=>m.live).length; $("pickSub").textContent=(live?`🔴 ${live} canlı · `:"")+`${L.length} maç · tüm ligler`; };
  setTimeout(upd,1500); setInterval(()=>{ const v=$("v-tahmin"); if(!v||!v.hidden) upd(); },30000);   // v118: yalnız Tahmin sayfası açıkken
  document.querySelector('nav.tabs button[data-v="tahmin"]')?.addEventListener("click",()=>setTimeout(upd,0));
  Pick.loadEspn().then(upd);
})();
// Bugün şeridi: başlamış/bitmiş fikstürleri gösterme, saatleri İstanbul'a çevir
renderStrip=function(){
  const box=$("todayStrip"); if(!box) return;
  const L=Pick.list().filter(m=>m.live || (m.dt.getTime()>Date.now()-15*60e3 && m.dt.getTime()<Date.now()+36*3600e3))
    .sort((x,y)=>(y.live-x.live)||((TOPL.indexOf(x.lg)+99)%99-(TOPL.indexOf(y.lg)+99)%99)||(x.dt-y.dt)).slice(0,14);
  if(!L.length){ box.innerHTML=""; return; }
  const im=(u,n)=>{ const url=u||logoFor(n); return url?`<img src="${esc(url)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`:""; };
  const today=istDay(new Date());
  box.innerHTML=`<div class="strip-h"><h3>${L.some(m=>m.live)?"Canlı ve sıradaki":"Sıradaki maçlar"}</h3><a id="stripAll">Tümü ›</a></div><div class="strip">${L.map((m,i)=>`
    <button class="tcard ${m.live?"live":""}" type="button" data-k="${i}"><span class="lg">${esc(LEAGUES[m.lg]?LEAGUES[m.lg].n:"")}</span>
      <span class="r">${im(m.hl,m.h)}<span>${esc(m.h)}</span><b>${m.live?(m.hs??""):""}</b></span><span class="r">${im(m.al,m.a)}<span>${esc(m.a)}</span><b>${m.live?(m.as??""):""}</b></span>
      <span class="ft"><span>${m.live?esc(m.clock||"Canlı"):(istDay(m.dt)===today?"Bugün ":"Yarın ")+esc(ist(m.dt,{hour:"2-digit",minute:"2-digit"}))}</span><em>Tahmin et</em></span></button>`).join("")}</div>`;
  box.querySelectorAll("[data-k]").forEach(c=>c.onclick=()=>pickMatch(L[+c.dataset.k]));
  $("stripAll").onclick=openPicker;
};
// Canlı sekmesi: canlı skor servisi boşsa sıradaki maçları göster
const _origShow=Live.show;
Live.show=function(){ _origShow.call(Live); setTimeout(()=>{ const box=$("liveList"); if(!box) return;
  if(/ulaşılamadı|Bu gün maç yok/.test(box.textContent)){
    const L=Pick.list().slice(0,60);
    if(L.length){ box.innerHTML=`<div class="panel"><p class="note">Canlı skor servisi şu an cevap vermiyor. Sıradaki maçlar:</p><button class="btn" type="button" id="lvPick">Maç seç (${L.length})</button></div>`; $("lvPick").onclick=openPicker; }
  } },2500); };
setTimeout(()=>{ renderStrip(); },1200);
setInterval(()=>{ if(!document.hidden) renderStrip(); },60000);


// =====================================================================
// OXXai v10: Bülten (oranlar + model tahmini), arama, gün ve filtreler
// =====================================================================
const FLAG={col:"🇨🇴",mx2:"🇲🇽",nwsl:"🇺🇸",chi:"🇨🇱",per:"🇵🇪",ecu:"🇪🇨",uru:"🇺🇾",par:"🇵🇾",ven:"🇻🇪",bol:"🇧🇴",ar2:"🇦🇷",br2:"🇧🇷",ksa:"🇸🇦",aus:"🇦🇺",ausw:"🇦🇺",nl2:"🇳🇱",usl:"🇺🇸",hon:"🇭🇳",crc:"🇨🇷",gua:"🇬🇹",slv:"🇸🇻",ind:"🇮🇳",rsa:"🇿🇦",wsl:"🏴",esw:"🇪🇸",frw:"🇫🇷",mxw:"🇲🇽",nlw:"🇳🇱",tr1:"🇹🇷",tr2:"🇹🇷",en:"🏴",en2:"🏴",en3:"🏴",en4:"🏴",en5:"🏴",sc:"🏴",sc2:"🏴",sc3:"🏴",sc4:"🏴",es:"🇪🇸",es2:"🇪🇸",it:"🇮🇹",it2:"🇮🇹",de:"🇩🇪",de2:"🇩🇪",
  fr:"🇫🇷",fr2:"🇫🇷",nl:"🇳🇱",pt:"🇵🇹",be:"🇧🇪",gr:"🇬🇷",ar:"🇦🇷",at:"🇦🇹",br:"🇧🇷",cn:"🇨🇳",dk:"🇩🇰",fi:"🇫🇮",ie:"🇮🇪",jp:"🇯🇵",mx:"🇲🇽",no:"🇳🇴",pl:"🇵🇱",
  ro:"🇷🇴",ru:"🇷🇺",se:"🇸🇪",ch:"🇨🇭",us:"🇺🇸",ucl:"⭐",uel:"🟠",uecl:"🟢"};
const BT={ day:null, f:"all", q:"", cache:new Map(), open:new Set(["ucl","uel","uecl","tr1","en","es","it","de","fr"]) };
function fxOdds(m){
  const H=findTeam(m.h), A=findTeam(m.a);
  const f=FIXTURES.find(x=>x.lg===m.lg && H && A && x.h===H.name && x.a===A.name) || FIXTURES.find(x=>H&&A&&x.h===H.name&&x.a===A.name);
  return f||null;
}
// v130: Motor fixtures.json'a güç modeli olasılığı (kp: [1,X,2], ko: 2,5 Üst) eklediyse ekranlar bunu gösterir (recOf ile aynı)
function kpFix(r,f){ if(!r||!f) return r; const k=f.kp&&f.kp.length===3, u=f.ko!=null; if(!k&&!u) return r;
  return Object.assign({},r,k?{H:f.kp[0],D:f.kp[1],A:f.kp[2]}:{},u?{o25:f.ko}:{}); }
function quickPred(m, f){
  const k=m.lg+"|"+m.h+"|"+m.a+"|"+(MODEL&&MODEL.updated);
  if(BT.cache.has(k)) return BT.cache.get(k);
  const home=bestTeamName(m.h), away=bestTeamName(m.a);
  const F1=formFor(home), F2=formFor(away);
  const base={home, away, leagueKey:m.lg, league:"", leagueAvg:(LEAGUES[m.lg]||{g:2.7}).g, date:"",
    hForm:F1?F1.list.map(x=>x.s.split("-").map(Number)):[], aForm:F2?F2.list.map(x=>x.s.split("-").map(Number)):[],
    h:{ma:0,md:0,gk:false,mo:0,fa:false}, a:{ma:0,md:0,gk:false,mo:0,fa:false}, odds:{}};
  let out=null;
  try{
    let r0=predict(base);                                     // yalnız model
    const odds=f&&f.odds?{o1:f.odds[0],ox:f.odds[1],o2:f.odds[2],oo:f.ou?f.ou[0]:null,ou:f.ou?f.ou[1]:null}:{};
    let r1=f&&f.odds?predict(Object.assign({},base,{odds})):r0;   // model + piyasa
    r0=kpFix(r0,f); r1=kpFix(r1,f);
    out={p:[r0.H,r0.D,r0.A], o25:r0.o25, pm:[r1.H,r1.D,r1.A], o25m:r1.o25, lh:r1.lh, la:r1.la, ft:r1.topFT[0].s, ht:r1.topH1[0].s, best:markets(r1,odds).filter(x=>!/daha gollü/.test(x.n))[0], known:r0.source!=="form", r:r1};
  }catch(e){ out=null; }
  BT.cache.set(k,out); return out;
}
function btDays(){
  const L=Pick.list(), days=[...new Set(L.map(m=>istDay(m.dt)))].sort().slice(0,6);
  const today=istDay(new Date()), tom=istDay(new Date(Date.now()+864e5));
  if(!BT.day || !days.includes(BT.day)) BT.day=days.includes(today)?today:days[0]||today;
  $("btDays").innerHTML=days.map(d=>{ const dt=new Date(d+"T12:00:00+03:00"); const n=L.filter(m=>istDay(m.dt)===d).length;
    const lb=d===today?"Bugün":d===tom?"Yarın":ist(dt,{weekday:"short"});
    return `<button data-d="${d}" aria-pressed="${d===BT.day}"><b>${lb}</b><small>${ist(dt,{day:"numeric",month:"short"})} · ${n}</small></button>`; }).join("");
  $("btDays").querySelectorAll("button").forEach(b=>b.onclick=()=>{ BT.day=b.dataset.d; Sound.tap(); renderBulten(); });
}
function oddBtn(o,p,lab){
  if(!o) return `<span class="ob na"><u>${lab}</u>–</span>`;
  const val=p!=null && p*o>1.10, pc=p!=null?Math.round(p*100):null;
  return `<span class="ob ${val?"val":""}"><u>${lab}</u><b>${fO(o)}</b>${pc!=null?`<small>%${pc}</small>`:""}</span>`;
}
const TL={ get(){ return lsGet("bx-sort")||"saat"; }, set(v){ lsSet("bx-sort",v); } };
function renderBulten(){
  const list=$("btList"); if(!list) return;
  btDays();
  let L=Pick.list();
  const live=L.filter(m=>m.live);
  if(BT.f==="live") L=live;
  else if(BT.f==="fav") L=L.filter(m=>FAVT.has(bestTeamName(m.h))||FAVT.has(bestTeamName(m.a)));
  else L=L.filter(m=>m.live || istDay(m.dt)===BT.day);
  if(BT.q){ L=Pick.list().filter(m=>qMatch(BT.q,[m.h,m.a,(LEAGUES[m.lg]||{n:""}).n])); }
  if(BT.f==="top") L=L.filter(m=>TOPL.includes(m.lg));
  const rows=L.slice(0,800).map(m=>{ const f=m.src==="fx"?FIXTURES.find(x=>x.lg===m.lg&&x.h===m.h&&x.a===m.a):fxOdds(m); return {m,f,p:quickPred(m,f)}; });
  let R=rows;
  if(BT.f==="value") R=rows.filter(x=>x.f&&x.f.odds&&x.p&&x.p.p.some((pp,i)=>pp*x.f.odds[i]>1.10));
  if(BT.f==="sure") R=rows.filter(x=>x.p&&Math.max(...x.p.p)>=.6);
  $("btSub").textContent=`${R.length} maç${live.length?` · 🔴 ${live.length} canlı`:""} · ${Object.keys(SEASON).length} lig`;
  if(!R.length){ list.innerHTML=`<div class="panel empty"><b>${Pick.loaded||FIXTURES.length?"Bu seçimde maç yok":"Bülten yükleniyor…"}</b>Başka bir gün veya filtre seç.</div>`; return; }
  const order=Object.keys(ESPN).concat(Object.keys(SEASON));
  const timeMode=TL.get()==="saat";
  const by={}; const now=Date.now(), today=istDay(new Date());
  const gk=x=>{ if(!timeMode) return x.m.lg; if(x.m.live) return "zlive"; if(x.m.started||x.m.dt<now-110*60e3) return "zdone"; return "t"+ist(x.m.dt,{hour:"2-digit",minute:"2-digit"}).replace(":",""); };
  R.forEach(x=>(by[gk(x)]=by[gk(x)]||[]).push(x));
  const lgs=timeMode
    ? Object.keys(by).sort((a,b)=>(a==="zlive"?-1:b==="zlive"?1:a==="zdone"?1:b==="zdone"?-1:a.localeCompare(b)))
    : Object.keys(by).sort((a,b)=>((TOPL.indexOf(a)+99)%99)-((TOPL.indexOf(b)+99)%99) || order.indexOf(a)-order.indexOf(b));
  const im=(u,n)=>{ const url=u||logoFor(n); return url?`<img src="${esc(url)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`:`<i class="ni">${esc(initials(n))}</i>`; };
  const forceOpen=!!BT.q || BT.f!=="all" || lgs.length<=4;
  const nowLine=`<div class="nowline"><span>⏱ Şu an ${ist(new Date(),{hour:"2-digit",minute:"2-digit"})}</span></div>`;
  let nowPut=!(timeMode && BT.day===today);
  list.innerHTML=lgs.map(lg=>{
    const items=by[lg].sort((a,b)=>(b.m.live-a.m.live)||(a.m.dt-b.m.dt)||(((TOPL.indexOf(a.m.lg)+99)%99)-((TOPL.indexOf(b.m.lg)+99)%99))), open=timeMode?(lg!=="zdone"||BT.open.has(lg)):(forceOpen||BT.open.has(lg)||items.some(x=>x.m.live));
    let pre=""; if(!nowPut && lg!=="zlive"){ pre=nowLine; nowPut=true; }
    const head=!timeMode?`<span class="fl">${FLAG[lg]||"⚽"}</span><b>${esc(LEAGUES[lg]?LEAGUES[lg].n:lg)}</b>`
      : lg==="zlive"?`<span class="fl">🔴</span><b>Şimdi oynanıyor</b>` : lg==="zdone"?`<span class="fl">✔︎</span><b>Başlamış / biten</b>`
      : `<span class="fl">🕒</span><b class="tslot">${lg.slice(1,3)}:${lg.slice(3)}</b><small class="tleft">${(()=>{ const t0=items[0].m.dt-now; return t0>0&&t0<12*3600e3?((m_=>m_<60?m_+" dk sonra":Math.floor(m_/60)+" sa "+(m_%60)+" dk sonra")(Math.round(t0/60e3))):""; })()}</small>`;
    return pre+`<div class="bl ${open?"open":""} ${timeMode?"tl":""}" data-lg="${lg}">
      <button class="bl-h" type="button" data-lg="${lg}">${head}<span class="cnt">${items.length}</span><span class="chev"></span></button>
      <div class="bl-b">${items.map((x,i)=>{ const {m,f,p}=x, o=f&&f.odds?f.odds:null, ou=f&&f.ou?f.ou:null;
        const t=m.live?`<b class="lv">${esc(m.clock||"Canlı")}</b>`:m.started?`<b>Başladı</b>`:`<b>${esc(ist(m.dt,{hour:"2-digit",minute:"2-digit"}))}</b>`;
        return `<div class="br ${m.live?"live":""}" data-k="${lg}:${i}" data-ck="${esc(cpKey(m))}">
          ${timeMode?`<span class="br-lg">${FLAG[m.lg]||"⚽"} ${esc(LEAGUES[m.lg]?LEAGUES[m.lg].n:m.lg)}</span>`:""}<div class="br-l"><span class="br-t">${t}</span>
            <span class="br-tm">${im(m.hl,m.h)}<em>${esc(m.h)}</em>${m.live?`<b>${m.hs??""}</b>`:""}</span>
            <span class="br-tm">${im(m.al,m.a)}<em>${esc(m.a)}</em>${m.live?`<b>${m.as??""}</b>`:""}</span>
            ${p?`<span class="br-p"><i>🤖 MS ${esc(p.ft)} · İY ${esc(p.ht)}</i>${p.best?`<i class="bp">${esc(p.best.n)} %${Math.round(p.best.p*100)}</i>`:""}</span>`:""}</div>
          <div class="br-o">${oddBtn(o&&o[0],p&&p.p[0],"1")}${oddBtn(o&&o[1],p&&p.p[1],"X")}${oddBtn(o&&o[2],p&&p.p[2],"2")}
          ${oddBtn(ou&&ou[0],p&&p.o25,"2.5 Ü")}${oddBtn(ou&&ou[1],p&&1-p.o25,"2.5 A")}</div>
        </div>`; }).join("")}</div></div>`; }).join("");
  list.querySelectorAll(".bl-h").forEach(h=>h.onclick=()=>{ const lg=h.dataset.lg; const box=h.parentElement; box.classList.toggle("open"); if(box.classList.contains("open")) BT.open.add(lg); else BT.open.delete(lg); Sound.tap(); });
  list.querySelectorAll(".br").forEach(r=>r.onclick=()=>{ const [lg,i]=r.dataset.k.split(":"); const x=by[lg].sort((a,b)=>(b.m.live-a.m.live)||(a.m.dt-b.m.dt))[+i]; buzz(8); openMatch(x.m); });
}
$("btChips").querySelectorAll("button").forEach(b=>b.onclick=()=>{ BT.f=b.dataset.f; $("btChips").querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",x===b)); Sound.tap(); renderBulten(); });
$("btSearchBtn").onclick=()=>{ const box=$("btQBox"); box.hidden=!box.hidden; if(!box.hidden) setTimeout(()=>$("btQ").focus(),50); else { BT.q=""; $("btQ").value=""; renderBulten(); } };
$("btQX").onclick=()=>{ $("btQBox").hidden=true; BT.q=""; $("btQ").value=""; renderBulten(); };
let btT; $("btQ").oninput=e=>{ clearTimeout(btT); btT=setTimeout(()=>{ BT.q=e.target.value.trim(); renderBulten(); },180); };
// Bülten sekmesi açıldığında ve veriler yenilendiğinde çiz
document.querySelector('nav.tabs button[data-v="bulten"]').addEventListener("click",()=>{ renderBulten(); if(!Pick.loaded) Pick.loadEspn().then(renderBulten); });
setInterval(()=>{ if(!document.hidden && !$("v-bulten").hidden){ Pick.loadEspn().then(renderBulten); } },120000);
$("refreshBtn").addEventListener("click",()=>{ BT.cache.clear(); setTimeout(renderBulten,1500); });
// Açılış: bağlantıda başka bir sekme yoksa Bülten ile aç
setTimeout(()=>{ const h=(location.hash||"").slice(1), q=new URLSearchParams(location.search);
  if(!h && !q.get("m")) document.querySelector('nav.tabs button[data-v="bulten"]').click(); },60);

// ---------- Gezinme: alt menü, Daha Fazla, ana sayfaya dönüş ----------
function goView(v, tab){
  document.querySelectorAll("section.view").forEach(s=>s.hidden=s.id!=="v-"+v);
  document.querySelectorAll("nav.tabs button").forEach(x=>x.toggleAttribute("aria-current", x.dataset.v===(tab||v)));
  if(v==="karne") renderKarne();
  window.scrollTo({top:0});
  try{ history.replaceState(null,"","#"+v); }catch(e){}
  Sound.tab(); buzz(6);
}
function goHome(){ const b=document.querySelector('nav.tabs button[data-v="bulten"]'); if(b) b.click(); }
document.querySelectorAll("#v-more [data-go]").forEach(b=>b.onclick=()=>goView(b.dataset.go,"more"));
document.querySelectorAll("#v-more [data-act]").forEach(b=>b.onclick=()=>{ const a=b.dataset.act;
  if(a==="settings") $("setBtn").click(); if(a==="share") shareAppSheet(); if(a==="install") doInstall(); if(a==="terms") showTerms(false); });
// Alt sayfalara "geri" ve her sayfaya "Ana Sayfa" kısayolu
["karne","rehber"].forEach(v=>{ const t=document.querySelector("#v-"+v+" .ltitle"); if(!t) return;
  const b=document.createElement("button"); b.className="backlink"; b.type="button"; b.innerHTML="‹ Menü"; b.onclick=()=>goView("more"); t.parentNode.insertBefore(b,t); });
document.querySelector(".topbar .logo").style.cursor="pointer";
document.querySelector(".topbar .logo").addEventListener("click",goHome);
// Aynı sekmeye tekrar dokununca en üste kaydır
document.querySelectorAll("nav.tabs button").forEach(b=>b.addEventListener("pointerdown",()=>{ if(b.getAttribute("aria-current")==="page") window.scrollTo({top:0,behavior:"smooth"}); }));
// Kayıtlı ve sonucu beklenen tahmin sayısı rozeti
function paintSaved(){ const n=Object.values(S.matches||{}).filter(m=>!m.result).length, el=$("savedBadge"); if(el){ el.hidden=!n; el.textContent=n; } }
const _ra=renderAll; renderAll=function(){ _ra(); paintSaved(); }; paintSaved();
if(!document.querySelector("#v-sonuc .ltitle")){ const s=document.querySelector("#v-sonuc"); }
const ttl=document.querySelector("#v-sonuc .ltitle h1"); if(ttl) ttl.textContent="Tahminlerim";
TAB_NAMES.bulten="Ana sayfa"; TAB_NAMES.more="Daha fazla"; TAB_NAMES.sonuc="Tahminlerim";
setTimeout(()=>{ const h=(location.hash||"").slice(1); if(h==="karne"||h==="rehber") goView(h,"more"); },120);


// =====================================================================
// OXXai v12: Puan durumu ve ligler, kupon, favori takımlar
// =====================================================================
// ---------- Puan durumu ----------
function standings(lg){
  const d=SEASON[lg]; if(!d||d.cup) return [];
  const cur=d.matches.filter(m=>!m.season||m.season===d.season);
  const T={};
  const row=n=>T[n]||(T[n]={n,o:0,g:0,b:0,m:0,ag:0,yg:0,p:0,f:[]});
  for(const m of [...cur].sort((a,b)=>a.d.localeCompare(b.d))){
    const H=row(m.h), A=row(m.a), [x,y]=m.ft;
    H.o++; A.o++; H.ag+=x; H.yg+=y; A.ag+=y; A.yg+=x;
    if(x>y){ H.g++; H.p+=3; A.m++; H.f.push("G"); A.f.push("M"); }
    else if(x<y){ A.g++; A.p+=3; H.m++; H.f.push("M"); A.f.push("G"); }
    else { H.b++; A.b++; H.p++; A.p++; H.f.push("B"); A.f.push("B"); }
  }
  return Object.values(T).sort((a,b)=>b.p-a.p||(b.ag-b.yg)-(a.ag-a.yg)||b.ag-a.ag||a.n.localeCompare(b.n,"tr")).map((t,i)=>Object.assign(t,{s:i+1,f:t.f.slice(-5)}));
}
const FAVT=new Set((()=>{ try{ return JSON.parse(localStorage.getItem("bx-favteams")||"[]"); }catch(e){ return []; } })());
function toggleFavTeam(n){ if(FAVT.has(n)) FAVT.delete(n); else { FAVT.add(n); Sound.star(); } try{ localStorage.setItem("bx-favteams",JSON.stringify([...FAVT])); }catch(e){} buzz(8); }
const crest=(n,sz)=>{ const u=logoFor(n); return u?`<img src="${esc(u)}" alt="" loading="lazy" width="${sz||20}" height="${sz||20}" onerror="this.style.visibility='hidden'">`:`<i class="ni">${esc(initials(n))}</i>`; };
const starI=on=>`<svg viewBox="0 0 24 24" class="st ${on?"on":""}"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>`;
function tableHTML(lg, hl){
  const S=standings(lg); if(!S.length) return `<p class="note">Bu lig için puan durumu yok.</p>`;
  const n=S.length, cls=i=>i<1?"z1":i<4?"z2":i<6?"z3":i>=n-3?"z4":"";
  return `<div class="tbl"><table class="st-t"><thead><tr><th>#</th><th>Takım</th><th class="r">O</th><th class="r">AV</th><th class="r">P</th><th class="r fcol">Form</th><th></th></tr></thead><tbody>
    ${S.map((t,i)=>`<tr class="${hl&&hl.includes(t.n)?"hl":""}" data-team="${esc(t.n)}"><td><span class="pos ${cls(i)}">${t.s}</span></td>
      <td><span class="tn" data-team="${esc(t.n)}">${crest(t.n,18)}<b>${esc(t.n)}</b></span></td><td class="r">${t.o}</td><td class="r">${t.ag-t.yg>0?"+":""}${t.ag-t.yg}</td><td class="r"><b>${t.p}</b></td>
      <td class="r fcol"><span class="mf">${t.f.map(r=>`<i class="${r}">${r}</i>`).join("")}</span></td>
      <td><button class="fav" type="button" data-fav="${esc(t.n)}" aria-label="Favori">${starI(FAVT.has(t.n))}</button></td></tr>`).join("")}
    </tbody></table></div><p class="note lg-key"><span class="pos z1"></span>Lider <span class="pos z2"></span>Üst sıralar <span class="pos z4"></span>Düşme hattı · O: oynanan, AV: averaj, P: puan</p>`;
}
const LG={ lg:"tr1", t:"table" };
function renderLigler(){
  const box=$("lgBox"); if(!box) return;
  const all=Object.keys(SEASON).filter(l=>!SEASON[l].cup);
  const ord=all.sort((a,b)=>((TOPL.indexOf(a)+99)%99)-((TOPL.indexOf(b)+99)%99)||LEAGUES[a].n.localeCompare(LEAGUES[b].n,"tr"));
  if(!ord.includes(LG.lg)) LG.lg=ord[0];
  $("lgChips").innerHTML=ord.map(l=>`<button data-l="${l}" aria-pressed="${l===LG.lg}">${FLAG[l]||""} ${esc(LEAGUES[l].n)}</button>`).join("");
  $("lgChips").querySelectorAll("button").forEach(b=>b.onclick=()=>{ LG.lg=b.dataset.l; Sound.tap(); renderLigler(); });
  const sel=$("lgChips").querySelector('[aria-pressed="true"]'); if(sel) sel.scrollIntoView({inline:"center",block:"nearest"});
  const d=SEASON[LG.lg], name=LEAGUES[LG.lg].n;
  $("lgSub").textContent=`${FLAG[LG.lg]||""} ${name} · ${d.matches.filter(m=>m.season===d.season).length} maç oynandı`;
  if(LG.t==="table") box.innerHTML=`<div class="panel">${tableHTML(LG.lg)}</div>`;
  if(LG.t==="fix"){
    const L=Pick.list().filter(m=>m.lg===LG.lg).slice(0,40);
    box.innerHTML = L.length ? `<div class="panel">${L.map((m,i)=>`<button class="fxrow" type="button" data-i="${i}"><span class="t">${m.live?`<b class="lv">${esc(m.clock||"Canlı")}</b>`:esc(ist(m.dt,{weekday:"short",day:"numeric",month:"short"}))+"<br>"+esc(ist(m.dt,{hour:"2-digit",minute:"2-digit"}))}</span>
      <span class="tm">${crest(m.h)}<b>${esc(m.h)}</b></span><span class="vs2">${m.live?`${m.hs??""}-${m.as??""}`:"vs"}</span><span class="tm r">${crest(m.a)}<b>${esc(m.a)}</b></span></button>`).join("")}</div>`
      : `<div class="panel empty"><b>Yaklaşan maç yok</b>Bu ligin sıradaki maçları bültene eklenince burada görünür.</div>`;
    box.querySelectorAll(".fxrow").forEach(r=>r.onclick=()=>pickMatch(L[+r.dataset.i]));
  }
  if(LG.t==="power"){
    const F=FIT[LG.lg]; const rows=F?Object.entries(F.t).filter(([n])=>curTeams.has(n)).map(([n,t])=>({n,att:t.att,def:t.def,pw:t.att/t.def})).sort((a,b)=>b.pw-a.pw):[];
    const mx=rows.length?rows[0].pw:1;
    box.innerHTML=`<div class="panel"><p class="note">OXXai'nin maç sonuçları ve piyasa beklentisinden öğrendiği güç. 100 = lig ortalaması.</p>
      ${rows.map((t,i)=>`<div class="pw"><span class="pos">${i+1}</span><span class="tn">${crest(t.n,18)}<b>${esc(t.n)}</b></span><span class="bar"><i style="width:${Math.round(t.pw/mx*100)}%"></i></span><span class="v">${Math.round(t.pw*100)}</span></div>`).join("")}</div>`;
  }
  if(LG.t==="res"){
    const L=[...d.matches].filter(m=>m.season===d.season).sort((a,b)=>b.d.localeCompare(a.d)).slice(0,40);
    box.innerHTML=`<div class="panel h2h">${L.map(m=>`<div><time>${esc(new Date(m.d).toLocaleDateString("tr-TR",{day:"numeric",month:"short"}))}</time><span>${esc(m.h)} – ${esc(m.a)}</span><b>${m.ft[0]}-${m.ft[1]}${m.ht?` <small style="color:var(--ink3);font-weight:600">(${m.ht[0]}-${m.ht[1]})</small>`:""}</b></div>`).join("")}</div>`;
  }
  box.querySelectorAll("[data-fav]").forEach(b=>b.onclick=e=>{ e.stopPropagation(); toggleFavTeam(b.dataset.fav); b.innerHTML=starI(FAVT.has(b.dataset.fav)); });
}
$("lgSeg").querySelectorAll("button").forEach(b=>b.onclick=()=>{ LG.t=b.dataset.t; $("lgSeg").querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",x===b)); Sound.tap(); renderLigler(); });
document.querySelector('nav.tabs button[data-v="ligler"]').addEventListener("click",renderLigler);
// Bülten lig başlığına uzun dokunuş yerine küçük "Puan durumu" bağlantısı
function openLeague(lg){ LG.lg=lg; LG.t="table"; $("lgSeg").querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",x.dataset.t==="table")); document.querySelector('nav.tabs button[data-v="ligler"]').click(); }

// ---------- Kupon ----------
const CP={ items:(()=>{ try{ return JSON.parse(localStorage.getItem("bx-coupon")||"[]"); }catch(e){ return []; } })() };
CP.items=CP.items.filter(x=>Date.parse(x.dt)>Date.now()-3*3600e3);
function cpSave(){ try{ localStorage.setItem("bx-coupon",JSON.stringify(CP.items)); }catch(e){} paintCoupon(); }
const MKT_N={"1":"MS 1","X":"MS X","2":"MS 2","U":"2.5 Üst","A":"2.5 Alt"};
function mkName(k){ if(MKT_N[k]) return MKT_N[k]; const m=/^([UA])(\d+(?:\.\d+)?)$/.exec(k||""); if(m) return `${m[2].replace(".",",")} ${m[1]==="U"?"Üst":"Alt"}`;
  return {G0:"Başka gol olmaz",GG:"Başka gol olur",G1:"Sıradaki gol ev",G2:"Sıradaki gol dep."}[k]||k; }
function cpKey(m){ return m.lg+"|"+m.h+"|"+m.a; }
// v133: canlı kalemlerin anahtarı benzersizdir (temel anahtar|pazar|dakika, bk=temel anahtar); "listede mi?" kontrolü ikisini de tanır
function cpHas(m,mk){ const k=cpKey(m); return CP.items.some(c=>c.mk===mk&&(c.k===k||(c.live&&(c.bk===k||(typeof tmEq==="function"&&tmEq(c.h,m.h)&&tmEq(c.a,m.a)))))); }
function cpToggle(m,mk,odd,p){
  const k=cpKey(m), i=CP.items.findIndex(x=>x.k===k);
  if(i>=0 && CP.items[i].mk===mk){ CP.items.splice(i,1); toast("KUPO'dan çıkarıldı"); }
  else { const it={k, lg:m.lg, h:m.h, a:m.a, dt:m.dt.toISOString?m.dt.toISOString():m.dt, mk, odd, p};
    if(i>=0) CP.items[i]=it; else CP.items.push(it); Sound.toggle(true); buzz(10); }
  cpSave();
}
function cpStats(){
  const odd=CP.items.reduce((a,x)=>a*x.odd,1), p=CP.items.reduce((a,x)=>a*(x.p||0),1);
  return {n:CP.items.length, odd, p, ev:p*odd};
}
function paintCoupon(){
  const st=cpStats(), b=$("cpBadge"); if(b){ b.hidden=!st.n; b.textContent=st.n; }
  let bar=$("cpBar");
  if(!st.n || $("v-kupon").hidden===false){ if(bar) bar.remove(); }
  else { if(!bar){ bar=document.createElement("button"); bar.id="cpBar"; bar.className="cpbar"; bar.type="button"; document.body.appendChild(bar);
      bar.onclick=()=>document.querySelector('nav.tabs button[data-v="kupon"]').click(); }
    bar.innerHTML=`<span class="n">${st.n}</span><span class="tx"><b>Tahmin listem · ${st.n} maç</b><small>OXXai birlikte tutma olasılığı %${(st.p*100).toFixed(st.p<.1?1:0)}</small></span><span class="go">Gör ›</span>`; }
  document.body.classList.toggle("has-cp", !!$("cpBar"));
  document.querySelectorAll(".ob[data-mk]").forEach(o=>{ const it=CP.items.find(x=>x.k===o.dataset.k); o.classList.toggle("sel", !!it && it.mk===o.dataset.mk); });
}
function renderKupon(){
  const box=$("cpBox"); if(!box) return; const st=cpStats();
  if(!st.n){ box.innerHTML=`<div class="panel empty"><b>Tahmin listen boş</b>Bültende bir maçın seçeneğine dokunarak listene ekle. OXXai her tahminin ve listenin birlikte tutma olasılığını hesaplar.</div>
    <button class="btn" type="button" id="cpSuggest">Günün en olası tahminlerini getir</button><button class="btn ghost" type="button" id="cpGo">Bültene git</button>`;
    $("cpGo").onclick=goHome; $("cpSuggest").onclick=suggestCoupon; return; }
  const rating = st.ev>=1.05?["Değerli görünüyor","g"]: st.ev>=.92?["Adil","m"]:["Oran olasılığa göre düşük","x"];
  box.innerHTML=`<div class="panel">${CP.items.map((x,i)=>`<div class="cprow" data-cpi="${i}"><div class="l"><small>${FLAG[x.lg]||""} ${esc(LEAGUES[x.lg]?LEAGUES[x.lg].n:"")} · ${esc(ist(new Date(x.dt),{weekday:"short",hour:"2-digit",minute:"2-digit"}))}</small>
      <b>${esc(x.h)} – ${esc(x.a)}</b><span><em>${mkName(x.mk)}</em> · OXXai %${Math.round((x.p||0)*100)}</span></div><span class="o">${fO(x.odd)}</span><button class="rm" type="button" data-i="${i}" aria-label="Çıkar">✕</button></div>`).join("")}</div>
    <div class="panel cpsum">
      <div class="list"><div><span>Seçim</span><span>${st.n} maç</span></div>
      <div><span>OXXai birlikte tutma olasılığı</span><span><b>%${(st.p*100).toFixed(st.p<.1?1:0)}</b></span></div>
      </div>
      <p class="note">Olasılık, her seçimin OXXai olasılıklarının çarpımıdır; maçlar birbirinden bağımsız kabul edilir. Listedeki maç sayısı arttıkça tutma ihtimali hızla düşer.</p>
      <div class="actions"><button class="btn" type="button" id="cpShare">Listeyi paylaş</button><button class="btn ghost" type="button" id="cpClear">Temizle</button></div>
    </div>
    <p class="disc">OXXai yalnızca hobi amaçlı maç tahmini ve takip aracıdır; şans oyunu değildir, oyun almaz ve hiçbir siteye yönlendirmez · 18+</p>`;
  box.querySelectorAll(".rm").forEach(b=>b.onclick=()=>{ CP.items.splice(+b.dataset.i,1); cpSave(); renderKupon(); });
  $("cpClear").onclick=()=>{ CP.items=[]; cpSave(); renderKupon(); };
  $("cpShare").onclick=()=>{ const t=`📋 OXXai tahmin listem\n`+CP.items.map(x=>`⚽ ${x.h} – ${x.a}: ${mkName(x.mk)} (OXXai %${Math.round((x.p||0)*100)})`).join("\n")+
      `\nBirlikte tutma olasılığı %${(st.p*100).toFixed(1)}\n${LEGAL_SHARE}`; openShare({title:"Listeyi gönder", text:t, url:appLink()}); };
}
function suggestCoupon(){
  // Önümüzdeki 36 saatte, oranı ≥1.30 olan ve modelin en güvendiği 3 seçim (farklı maçlardan)
  const now=Date.now(), picks=[];
  for(const m of Pick.list()){ if(m.live||m.dt.getTime()<now||m.dt.getTime()>now+36*3600e3) continue;
    const f=FIXTURES.find(x=>x.lg===m.lg&&x.h===m.h&&x.a===m.a); if(!f||!f.odds) continue; const p=quickPred(m,f); if(!p||!p.known) continue;
    const opts=[["1",f.odds[0],p.p[0]],["X",f.odds[1],p.p[1]],["2",f.odds[2],p.p[2]]]; if(f.ou){ opts.push(["U",f.ou[0],p.o25],["A",f.ou[1],1-p.o25]); }
    for(const [mk,o,pp] of opts){ if(o>=1.3 && pp>0) picks.push({m,mk,o,pp,score:pp*Math.min(1.25,pp*o)}); } }
  picks.sort((a,b)=>b.score-a.score); const used=new Set(); CP.items=[];
  for(const x of picks){ const k=cpKey(x.m); if(used.has(k)) continue; used.add(k); cpToggle(x.m,x.mk,x.o,x.pp); if(used.size>=3) break; }
  if(!CP.items.length) toast("Şu an öneri için yeterli oranlı maç yok");
  renderKupon();
}
document.querySelector('nav.tabs button[data-v="kupon"]').addEventListener("click",()=>{ renderKupon(); paintCoupon(); });
document.querySelectorAll("nav.tabs button").forEach(b=>b.addEventListener("click",()=>setTimeout(paintCoupon,30)));

// Bülten: oran kutusuna dokun → KUPO'ya ekle; takım alanına dokun → tahmin
const _oddBtn=oddBtn;
oddBtn=function(o,p,lab){ const h=_oddBtn(o,p,lab); if(!o) return h;
  const mk={"1":"1","X":"X","2":"2","2.5 Ü":"U","2.5 A":"A"}[lab];
  return h.replace('<span class="ob','<span role="button" tabindex="0" data-mk="'+mk+'" data-o="'+o+'" data-p="'+(p==null?"":p)+'" class="ob'); };
const _rb=renderBulten;
renderBulten=function(){
  // satır bilgisini oddBtn'e taşımak için Pick.list kayıtlarını eşle
  const origList=Pick.list; let map=new Map();
  // takip edilmeyen futbol ligleri bültende gösterilmez (ayarlardan seçilir)
  const fol=new Set(PREFS.leagues||[]), ctl=new Set(Object.keys(ESPN));
  Pick.list=function(){ const L=origList.call(Pick).filter(m=>!ctl.has(m.lg)||fol.has(m.lg)); L.forEach(m=>map.set(cpKey(m),m)); return L; };
  try{ _rb(); } finally { Pick.list=origList; }
  $("btList").querySelectorAll(".br").forEach(r=>r.querySelectorAll(".ob[data-mk]").forEach(o=>o.dataset.k=r.dataset.ck));
  // favori filtresi
  if(BT.f==="fav"){ $("btList").querySelectorAll(".br").forEach(r=>{ const t=r.querySelectorAll(".br-tm em"); const hn=bestTeamName(t[0].textContent), an=bestTeamName(t[1].textContent);
      if(!FAVT.has(hn)&&!FAVT.has(an)) r.remove(); });
    $("btList").querySelectorAll(".bl").forEach(b=>{ if(!b.querySelector(".br")) b.remove(); });
    if(!$("btList").querySelector(".br")) $("btList").innerHTML=`<div class="panel empty"><b>Favori takım yok</b>Ligler sekmesinde takımların yanındaki ☆ işaretine dokun.</div>`; }
  $("btList").querySelectorAll(".ob[data-mk]").forEach(o=>o.onclick=e=>{ e.stopPropagation(); const m=map.get(o.dataset.k); if(!m) return;
    cpToggle(m,o.dataset.mk,+o.dataset.o,o.dataset.p===""?null:+o.dataset.p); });
  // lig başlığına puan durumu bağlantısı
  $("btList").querySelectorAll(".bl-h").forEach(h=>{ const lg=h.dataset.lg; if(!SEASON[lg]||SEASON[lg].cup) return;
    const a=document.createElement("span"); a.className="tbl-link"; a.textContent="Puan durumu"; a.onclick=e=>{ e.stopPropagation(); openLeague(lg); }; h.insertBefore(a,h.querySelector(".cnt")); });
  paintCoupon();
};
// Bülten filtrelerine Favoriler
(function(){ const c=$("btChips"); const b=document.createElement("button"); b.dataset.f="fav"; b.setAttribute("aria-pressed","false"); b.textContent="Favoriler";
  c.insertBefore(b,c.children[1]); b.onclick=()=>{ BT.f="fav"; c.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",x===b)); renderBulten(); }; })();

// Tahmin sonucunda iki takımı gösteren puan durumu
const _rp5=renderPrediction;
renderPrediction=function(inp,r){ _rp5(inp,r);
  const H=findTeam(inp.home), A=findTeam(inp.away); if(!H||!A) return;
  const lg=H.lg===A.lg?H.lg:null; if(!lg||!SEASON[lg]||SEASON[lg].cup) return;
  const S=standings(lg), hi=S.findIndex(t=>t.n===H.name), ai=S.findIndex(t=>t.n===A.name); if(hi<0||ai<0) return;
  const p=document.createElement("div"); p.className="panel";
  p.innerHTML=`<h3>Puan durumu · ${esc(LEAGUES[lg].n)}</h3>${tableHTML(lg,[H.name,A.name])}<button class="btn ghost sm" type="button" id="fullTbl">Tüm ligi aç</button>`;
  const anchor=$("out").querySelector(".forms"); (anchor?anchor.closest(".panel"):$("out").lastElementChild).after(p);
  const rows=p.querySelectorAll("tbody tr"); const keep=new Set(); [hi,ai].forEach(i=>{ for(let k=i-1;k<=i+1;k++) keep.add(k); }); keep.add(0);
  rows.forEach((tr,i)=>{ if(!keep.has(i)) tr.remove(); });
  p.querySelectorAll("[data-fav]").forEach(b=>b.onclick=e=>{ e.stopPropagation(); toggleFavTeam(b.dataset.fav); b.innerHTML=starI(FAVT.has(b.dataset.fav)); });
  $("fullTbl").onclick=()=>openLeague(lg);
};
paintCoupon();
TAB_NAMES.kupon="Tahmin listem"; TAB_NAMES.ligler="Ligler";


// =====================================================================
// OXXai v13: Tek ekran yükleme. Samsung'da Chrome ile güvenli kurulum, iPhone'da 3 adım tek kartta
// =====================================================================
const SITE_URL="https://bulutoxx.github.io/";
const IS_ANDROID=/Android/i.test(UA), IS_SAMSUNG=/SamsungBrowser/i.test(UA);
const IS_ANDROID_CHROME=IS_ANDROID && /Chrome\//.test(UA) && !/SamsungBrowser|EdgA|OPR|Firefox|YaBrowser|MiuiBrowser|HuaweiBrowser|; wv\)/i.test(UA);
const CHROME_INTENT="intent://bulutoxx.github.io/?kur=1#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url="+encodeURIComponent("https://play.google.com/store/apps/details?id=com.android.chrome")+";end";
const EZI={
  dots:'<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="19" cy="12" r="2.2"/></svg>',
  kebab:'<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="12" cy="19" r="2.2"/></svg>',
  share:'<svg viewBox="0 0 24 24"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>',
  plus:'<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 8v8M8 12h8"/></svg>',
  burger:'<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  ok:'<svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>'
};
const SAFE_NOTE=`<div class="ez-safe">🛡️ <b>Güvenli:</b> OXXai bir web uygulamasıdır, APK veya dosya indirilmez. Telefonuna yalnızca OXXai simgesi eklenir; kamera, rehber, konum gibi hiçbir izin istemez. İstediğin an simgeye basılı tutup kaldırabilirsin.</div>`;
function ezRow(n,t,ic,cls){ return `<div class="ez-r"><span class="n">${n}</span><span class="t">${t}</span>${ic?`<span class="k ${cls||""}">${ic}</span>`:""}</div>`; }
function ezCard(sub, body){
  document.querySelectorAll("#coach,#ez,.iarrow").forEach(x=>x.remove()); const sh=$("sheet"); if(sh&&!sh.hidden&&/Uygulamayı yükle/.test(sh.innerHTML)){ sh.hidden=true; sh.innerHTML=""; }
  const c=document.createElement("div"); c.id="ez"; c.className="ez"; c.setAttribute("role","dialog"); c.setAttribute("aria-label","OXXai'yi yükle");
  c.innerHTML=`<div class="ez-h"><img src="icons/oxxai2-192.png" alt=""><div><b>OXXai'yi ana ekrana ekle</b><small>${sub}</small></div><button class="ez-x" type="button" aria-label="Kapat">✕</button></div>${body}`;
  document.body.appendChild(c);
  c.querySelector(".ez-x").onclick=()=>{ c.remove(); document.querySelectorAll(".iarrow").forEach(x=>x.remove()); document.body.classList.remove("ios-guide"); };
  c.querySelectorAll("[data-copy]").forEach(b=>b.onclick=async(e)=>{ e.preventDefault(); try{ await navigator.clipboard.writeText(SITE_URL); toast("Bağlantı kopyalandı"); }catch(e){ toast("Kopyalanamadı · Paylaş menüsünü kullan"); } });
  if(PREFS.voiceMenu||PREFS.voice){ const t=[...c.querySelectorAll(".ez-r .t")].map(x=>x.textContent).join(". "); if(t) Voice.say(t,true); }
  return c;
}
function ezIOS(){
  const SAF=`<a class="ez-big" href="x-safari-${SITE_URL}">🧭 Safari'de aç</a>`;
  if(IOS_CHROME){
    ezCard("Chrome · 3 dokunuş", `<div class="ez-st">${ezRow(1,"Adres çubuğunun sağındaki <b>Paylaş</b> simgesine dokun",EZI.share)}${ezRow(2,"Listeyi kaydır, <b>Ana Ekrana Ekle</b>",EZI.plus)}${ezRow(3,"Sağ üstte <b>Ekle</b>","")}</div>
      <div class="ez-safe">Listede <b>Ana Ekrana Ekle</b> yoksa sayfayı Safari'de aç:</div>${SAF}`); return;
  }
  ezCard("Safari · 3 dokunuş", `<div class="ez-st">
      ${ezRow(1,"<b>Paylaş</b> simgesine dokun<br><small style='color:var(--ink3)'>Altta ortada ya da sağ altta <b>•••</b> içinde. Çubuğu görmüyorsan ekranın en altına bir kez dokun.</small>",EZI.share)}
      ${ezRow(2,"Listeyi yukarı kaydır, <b>Ana Ekrana Ekle</b>",EZI.plus)}
      ${ezRow(3,"Sağ üstte <b>Ekle</b>","")}</div>
    <div class="ez-safe">Paylaş listesinde <b>Ana Ekrana Ekle</b> yoksa sayfa WhatsApp, Instagram gibi bir uygulamanın içinde açılmıştır. Önce Safari'de aç:</div>
    <button class="ez-big" type="button" id="ezMini">Anladım, ekranı aç</button>
    <div class="ez-mini-l">① <b>Paylaş</b> (altta ⬆︎ veya •••) → ② <b>Ana Ekrana Ekle</b> → ③ <b>Ekle</b><br><small>Safari çubuğu görünmüyorsa sayfayı biraz aşağı çek.</small></div>
    ${SAF.replace('class="ez-big"','class="ez-big alt"')}<button class="ez-big alt" type="button" data-copy>Bağlantıyı kopyala (Safari'ye yapıştır)</button>`);
  document.body.classList.add("ios-guide");
  try{ window.scrollTo({top:0,behavior:"smooth"}); }catch(e){ window.scrollTo(0,0); }
  $("ezMini").onclick=()=>{ const c=$("ez"); if(c){ c.classList.add("mini"); c.querySelector(".ez-h b").textContent="Ana ekrana ekle"; } Sound.tap(); };
  const a=document.createElement("div"); a.className="iarrow"+(SAFARI_VER>=26?"":" mid"); document.body.appendChild(a); setTimeout(()=>a.remove(),12000);
}
function ezAndroid(){
  // Samsung İnternet ve diğer tarayıcılar kendi paketini üretir; Samsung/Play Protect bunu "bilinmeyen uygulama" diye uyarabiliyor.
  // Chrome'un kurulumu Google tarafından imzalanır, uyarı çıkmaz. Bu yüzden önce Chrome'a yönlendir.
  if(!IS_ANDROID_CHROME){
    ezCard(IS_SAMSUNG?"Samsung için en sorunsuz yol":"En sorunsuz yol: Chrome",
      `<a class="ez-big" href="${CHROME_INTENT}">Chrome'da aç ve tek dokunuşla yükle</a>
       <div class="ez-st" style="margin-top:10px">${ezRow(1,"Yukarıdaki düğmeye bas, sayfa <b>Chrome</b>'da açılır","")}${ezRow(2,"Çıkan <b>Yükle</b> düğmesine dokun",EZI.ok)}</div>
       ${SAFE_NOTE}
       <button class="ez-big alt" type="button" id="ezHere">${IS_SAMSUNG?"Samsung İnternet ile devam et":"Bu tarayıcıyla devam et"}</button>`);
    $("ezHere").onclick=()=>{
      if(deferredPrompt){ $("ez").remove(); _inst(); return; }
      ezCard(IS_SAMSUNG?"Samsung İnternet":"Elle ekleme", `<div class="ez-st">${IS_SAMSUNG
        ? ezRow(1,"Sağ alttaki <b>≡</b> menüye dokun",EZI.burger)+ezRow(2,"<b>Sayfayı şuraya ekle</b> → <b>Ana ekran</b>",EZI.plus)+ezRow(3,"<b>Ekle</b>'ye bas","")
        : ezRow(1,"Menüye (<b>⋮</b> veya <b>≡</b>) dokun",EZI.kebab,"dots")+ezRow(2,"<b>Ana ekrana ekle</b>'yi seç",EZI.plus)+ezRow(3,"<b>Ekle</b>'ye bas","")}</div>
        <div class="ez-safe">Telefon <b>“bilinmeyen uygulama”</b> veya <b>Play Koruma</b> uyarısı gösterirse bu, tarayıcının kısayol paketinden kaynaklanır; virüs değildir. Hiç uyarı görmemek için <a href="${CHROME_INTENT}" style="color:var(--cyan)">Chrome ile yükle</a>.</div>`);
    };
    return;
  }
  // Chrome: tek dokunuş hazır değilse 3 adım
  ezCard("Chrome · 3 dokunuş", `<div class="ez-st">${ezRow(1,"Sağ üstteki <b>⋮</b>'ye dokun",EZI.kebab,"dots")}${ezRow(2,"<b>Ana ekrana ekle</b> (veya <b>Uygulamayı yükle</b>)",EZI.plus)}${ezRow(3,"Çıkan pencerede <b>Yükle</b>'yi seç, <b>Kısayol</b>'u değil","")}</div>
    <div class="ez-safe">Kurulunca OXXai <b>uygulamalar listesinde</b> ve ana ekranda görünür. ${SAFE_NOTE.replace(/<\/?div[^>]*>/g,"")}</div>`);
  window.addEventListener("beforeinstallprompt",()=>{ const c=$("ez"); if(c){ c.remove(); toast("Tek dokunuşla yükleme hazır"); setTimeout(()=>{ const b=$("installPill")||$("installBtn"); if(b) b.classList.add("pulse"); },100); } },{once:true});
}
doInstall=async function(){
  if(!termsAccepted()){ window._pendInst=true; showTerms(true); return; }
  buzz(10);
  if(IN_APP && IS_ANDROID){ ezCard("Önce tarayıcıda aç", `<a class="ez-big" href="${CHROME_INTENT}">Chrome'da aç</a><div class="ez-f">Açılmazsa: <a href="#" data-copy>bağlantıyı kopyala</a>, Chrome'a yapıştır</div>${SAFE_NOTE}`); return; }
  if(IN_APP) return _inst();
  if(deferredPrompt && (IS_ANDROID_CHROME || !IS_ANDROID)) return _inst();   // Chrome/Edge masaüstü: gerçek tek dokunuş
  if(IS_IOS) return ezIOS();
  if(IS_ANDROID) return ezAndroid();
  if(deferredPrompt) return _inst();
  ezCard("Bilgisayar", `<div class="ez-st">${ezRow(1,"Adres çubuğunun sağındaki <b>yükle</b> simgesine tıkla",EZI.plus)}${ezRow(2,"<b>Yükle</b>'ye bas","")}</div>`);
};
["installBtn","installPill","rhInstall"].forEach(id=>{ const b=$(id); if(b) b.onclick=()=>doInstall(); });
// Chrome'a "?kur=1" ile gelindiyse yükleme penceresini hemen hazırla
if(new URLSearchParams(location.search).get("kur")==="1" && !IS_STANDALONE()){
  // Tarayıcı, yükleme penceresini yalnızca bir dokunuştan sonra açar: büyük "Yükle" düğmesi göster
  const tryNow=()=>{ if(IS_STANDALONE()) return;
    ezCard("Chrome hazır · tek dokunuş", `<button class="ez-big" type="button" id="ezGo">OXXai'yi yükle</button>${SAFE_NOTE}`);
    $("ezGo").onclick=()=>{ const c=$("ez"); if(c) c.remove(); doInstall(); }; };
  if(deferredPrompt) setTimeout(tryNow,600); else window.addEventListener("beforeinstallprompt",()=>setTimeout(tryNow,400),{once:true});
}

// =====================================================================
// OXXai v14: Basketbol (NBA, EuroLeague, EuroCup, WNBA, NBL, NCAA)
// Veriler data/basket.json: günde 3 kez GitHub'da yeniden eğitilen hücum/savunma modeli
// =====================================================================
const BK={ data:null, day:null, f:"all", q:"", live:new Map(), loading:null, open:new Set(["nba","el","ec"]) };
const BK_ESPN={nba:"nba",wnba:"wnba",nbl:"nbl",ncaa:"mens-college-basketball",ncaaw:"womens-college-basketball",gl:"nba-development"};
const BK_FLAG={nba:"🇺🇸",wnba:"🇺🇸",ncaa:"🎓",ncaaw:"🎓",gl:"🇺🇸",nbl:"🇦🇺",el:"🇪🇺",ec:"🇪🇺"};
const BK_ORDER=["nba","el","ec","wnba","gl","nbl","ncaa","ncaaw"];
function bkLoad(fresh){
  if(BK.loading && !fresh) return BK.loading;
  BK.loading=fetch("data/basket.json"+(fresh?"?t="+Date.now():""),{cache:fresh?"no-store":"no-cache"})
    .then(r=>r.ok?r.json():null).then(d=>{ if(d){ bkLogoAt(d); if(fresh&&BK.data&&d.updated!==BK.data.updated){ BK.form=undefined; BK.formP=null; } BK.data=d; } return BK.data; }).catch(()=>BK.data);
  // YH-05: canlı kazanma olasılığı bayrağı ve parametreleri (k, w, γ); yoksa / kapalıysa eski formül
  fetch("data/bk_canli.json"+(fresh?"?t="+Date.now():""),{cache:fresh?"no-store":"no-cache"}).then(r=>r.ok?r.json():null).then(j=>{ if(j) BK.cz=j; }).catch(()=>{});
  return BK.loading;
}
// YH-72 (bk:logo): yayın kopyasında maç logosu (hl / al) takımın logosuyla aynıysa basket.json'dan çıkarılır; burada geri bağlanır.
function bkLogoAt(d){ const L=d&&d.leagues; if(!L||!Array.isArray(d.fixtures)) return;
  for(const f of d.fixtures){ const T=(L[f.lg]||{}).teams; if(!T) continue;
    if(f.hl===undefined&&T[f.h]&&T[f.h].logo) f.hl=T[f.h].logo;
    if(f.al===undefined&&T[f.a]&&T[f.a].logo) f.al=T[f.a].logo; } }
// YH-42: takım "son 5 maç" formu ayrı dosyada; yalnız maç penceresi açılınca bir kez indirilir. BK.form: undefined = henüz yok, null = alınamadı.
function bkFormKey(t){ const D=BK.data; if(!D||!D.leagues||!t) return null; for(const lg in D.leagues){ const T=D.leagues[lg].teams||{}; for(const k in T) if(T[k]===t) return [lg,k]; } return null; }
function bkFormLoad(){
  if(BK.formP) return BK.formP;
  BK.formP=fetch("data/bk_form.json",{cache:"no-cache"}).then(r=>r.ok?r.json():null).then(j=>{ BK.form=j||null; return BK.form; }).catch(()=>{ BK.form=null; BK.formP=null; return null; });
  return BK.formP;
}
function bkPhi(x){ const t=1/(1+0.3275911*Math.abs(x)/Math.SQRT2);
  const y=1-((((1.061405429*t-1.453152027)*t+1.421413741)*t-0.284496736)*t+0.254829592)*t*Math.exp(-x*x/2); return x>=0?(1+y)/2:(1-y)/2; }
function bkTeam(L,n){ return L&&L.teams?L.teams[n]:null; }
// Bir maçın tam tahmini
function bkPredict(f){
  const D=BK.data; const L=D&&D.leagues[f.lg]; if(!L) return null;
  const NP=L.newp?{off:L.newp[0],def:L.newp[1],w:0,l:0,ppg:null,form:[],logo:""}:null;
  const H=bkTeam(L,f.h)||NP, A=bkTeam(L,f.a)||NP; if(!H||!A) return null;
  const hh=f.neutral?0:L.hca/2;
  let mh=L.mu+hh+H.off+A.def, ma=L.mu-hh+A.off+H.def, mkt=false;
  { const k=L.kscale||1; if(k!==1){ const t=mh+ma, d=(mh-ma)*k; mh=(t+d)/2; ma=(t-d)/2; } }   // öğrenilen fark ölçeği
  if(f.yd){ mh+=f.yd/2; ma-=f.yd/2; }   // YH-04: dinlenme / arka arkaya maç düzeltmesi (yalnız sunucuda kapıyı geçmiş grupta gelir)
  const od=f.odds;
  if(od && od.spread!=null && od.ou){ const w=(D.market&&D.market.w!=null)?D.market.w:.5;
    const mar=(1-w)*(mh-ma)+w*(-od.spread), tot=(1-w)*(mh+ma)+w*od.ou; mh=(tot+mar)/2; ma=(tot-mar)/2; mkt=true; }
  if(f.cp&&f.cp.ph!=null&&f.cp.pa!=null){ mh=+f.cp.ph; ma=+f.cp.pa; mkt=true; }   // v123: sunucuda kapıyı geçmiş piyasa çapası (yoksa yukarıdaki yol)
  const sm=L.sm||12, st=L.st||18, sh=L.shares||[.25,.25,.25,.25], s1=sh[0]+sh[1];
  const mar=mh-ma, tot=mh+ma, pH=(f.cp&&f.cp.p!=null)?+f.cp.p:bkPhi(mar/sm);   // kapıdan geçmiş grupta harmanlı olasılık
  // Tutarlı skor: MS = İY + 2Y = çeyreklerin toplamı, beraberlik yok
  let H_=Math.round(mh), A_=Math.round(ma); if(H_===A_){ if(mh>=ma) H_++; else A_++; }
  let h1=Math.round(mh*s1), a1=Math.round(ma*s1); if(h1===a1){ if(mh>=ma) h1++; else a1++; }
  const q1h=Math.round(mh*sh[0]), q1a=Math.round(ma*sh[0]), q3h=Math.round(mh*sh[2]), q3a=Math.round(ma*sh[2]);
  const q=[[q1h,q1a],[h1-q1h,a1-q1a],[q3h,q3a],[H_-h1-q3h,A_-a1-q3a]];
  // Alt/Üst ve handikap çizgileri
  const line=od&&od.ou?od.ou:Math.floor(tot)+.5;
  const totals=[-10,-5,0,5,10].map(d=>{ const l=line+d; return {l, o:1-bkPhi((l-tot)/st)}; });
  const hcap=-Math.round(mar)+(mar>=0?.5:-.5);          // ev sahibine verilen handikap
  const spreads=[-6,-3,0,3,6].map(d=>{ const l=(od&&od.spread!=null?od.spread:hcap)+d; return {l, h:bkPhi((mar+l)/sm)}; });
  // İlk yarı
  const m1=mar*s1, sd1=sm*Math.sqrt(s1)*1.05, t1=tot*s1, st1=st*Math.sqrt(s1)*1.05;
  const pD1=bkPhi((.5-m1)/sd1)-bkPhi((-.5-m1)/sd1), pH1=1-bkPhi((.5-m1)/sd1), pA1=bkPhi((-.5-m1)/sd1);
  const line1=Math.floor(t1)+.5, o1=1-bkPhi((line1-t1)/st1);
  const quarters=sh.map((s,k)=>{ const m=mar*s, sd=sm*Math.sqrt(s)*1.1; return {h:1-bkPhi((.5-m)/sd), a:bkPhi((-.5-m)/sd), t:tot*s}; });
  return {L,H,A,mh,ma,mar,tot,pH,pA:1-pH,ms:[H_,A_],iy:[h1,a1],y2:[H_-h1,A_-a1],q,line,totals,spreads,hcap,
    o:1-bkPhi((line-tot)/st),pH1,pD1,pA1,line1,o1,quarters,mkt,sm,st};
}
const bkIm=(u,n,cls)=>u?`<img src="${esc(u)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`:`<i class="ni">${esc(initials(n))}</i>`;
const bkLg=lg=>(BK.data&&BK.data.leagues[lg]&&BK.data.leagues[lg].name)||lg;
const fmtL=l=>(l>0?"+":"")+(Math.round(l*10)/10).toFixed(1).replace(".0","").replace(/\.5$/,",5");
const fmtT=l=>String(l).replace(".",",");
// Canlı skorlar: ESPN (NBA, WNBA, NBL, NCAA) her 30 sn
async function bkLive(){
  const d=new Date(), ymd=istDay(d).replace(/-/g,""), y2=istDay(new Date(Date.now()-864e5)).replace(/-/g,"");
  const fol=new Set(PREFS.bkLeagues||[]);
  const fx=(BK.data&&BK.data.fixtures)||[]; const lgs=[...new Set(fx.map(f=>f.lg))].filter(l=>BK_ESPN[l]&&fol.has(l));
  if(!lgs.includes("nba")&&fol.has("nba")) lgs.push("nba");
  await Promise.all(lgs.flatMap(lg=>[ymd,y2].map(async day=>{
    try{ const u=`https://site.api.espn.com/apis/site/v2/sports/basketball/${BK_ESPN[lg]}/scoreboard?dates=${day}`+(lg==="ncaa"||lg==="ncaaw"?"&groups=50&limit=400":"");
      const r=await fetch(u); if(!r.ok) return; const j=await r.json();
      (j.events||[]).forEach(e=>{ const c=e.competitions[0], cs={}; c.competitors.forEach(t=>cs[t.homeAway]=t); if(!cs.home||!cs.away) return;
        const s=e.status&&e.status.type||{};
        BK.live.set(lg+"|"+cs.home.team.displayName+"|"+cs.away.team.displayName, {state:s.state, clock:s.shortDetail||"", hs:+cs.home.score||0, as:+cs.away.score||0,
          hq:(cs.home.linescores||[]).map(x=>+x.value||0), aq:(cs.away.linescores||[]).map(x=>+x.value||0), dt:e.date, done:!!s.completed}); });
    }catch(e){} })));
}
function bkLiveOf(f){ return BK.live.get(f.lg+"|"+f.h+"|"+f.a)||(f.live?{state:"in",clock:f.clock||"Canlı",hs:f.hs,as:f.as}:null); }
function bkList(){
  const D=BK.data; if(!D) return [];
  const fol=new Set(PREFS.bkLeagues||Object.keys(BK_NAMES));
  const fx=(D.fixtures||[]).filter(f=>fol.has(f.lg)).map(f=>Object.assign({},f,{t:new Date(f.dt)}));
  return fx.sort((a,b)=>a.t-b.t);
}
function bkDays(){
  const L=bkList(), today=istDay(new Date()), tom=istDay(new Date(Date.now()+864e5));
  const days=[...new Set(L.map(m=>istDay(m.t)))].filter(d=>d>=istDay(new Date(Date.now()-864e5))).sort().slice(0,7);
  if(!BK.day||!days.includes(BK.day)) BK.day=days.includes(today)?today:(days.find(d=>d>today)||days[0]||today);
  $("bkDays").innerHTML=days.map(d=>{ const dt=new Date(d+"T12:00:00+03:00"), n=L.filter(m=>istDay(m.t)===d).length;
    const lb=d===today?"Bugün":d===tom?"Yarın":ist(dt,{weekday:"short"});
    return `<button data-d="${d}" aria-pressed="${d===BK.day}"><b>${lb}</b><small>${ist(dt,{day:"numeric",month:"short"})} · ${n}</small></button>`; }).join("");
  $("bkDays").querySelectorAll("button").forEach(b=>b.onclick=()=>{ BK.day=b.dataset.d; Sound.tap(); renderBasket(); });
}
function bkRow(f,i,showLg){
  const p=bkPredict(f), lv=bkLiveOf(f), started=lv&&(lv.state==="in"||lv.state==="post");
  const t=lv&&lv.state==="in"?`<b class="lv">${esc(lv.clock||"Canlı")}</b>`:lv&&lv.state==="post"?`<b>Bitti</b>`:`<b>${esc(ist(f.t,{hour:"2-digit",minute:"2-digit"}))}</b>`;
  const sc=(v,o)=>started?`<b class="${v>o?"w":""}">${v}</b>`:"";
  let tags="";
  if(p){
    const fav=p.pH>=.5?f.h:f.a, fp=Math.max(p.pH,p.pA);
    tags=`<i>🤖 MS ${p.ms[0]}-${p.ms[1]} · İY ${p.iy[0]}-${p.iy[1]}</i><i class="g">${esc(shortName(fav))} %${Math.round(fp*100)}</i><i class="n">${p.o>=.5?"Üst":"Alt"} ${fmtT(p.line)} %${Math.round(Math.max(p.o,1-p.o)*100)}</i>`;
    if(lv&&lv.state==="post"){ const ok=(p.ms[0]>p.ms[1])===(lv.hs>lv.as); tags=`<i class="${ok?"g":"x"}">${ok?"✓ Kazanan doğru":"✗ Kazanan tutmadı"}</i><i class="n">Tahmin ${p.ms[0]}-${p.ms[1]}</i>`; }
  } else tags=`<i class="n">Yeni takım: tahmin için veri birikiyor</i>`;
  return `<div class="bk-row" data-i="${i}">${showLg?`<span class="br-lg" style="padding-left:62px">${BK_FLAG[f.lg]||"🏀"} ${esc(bkLg(f.lg))}</span>`:""}<div class="bk-top"><span class="bk-t">${t}</span><span class="bk-tm">
      <span>${bkIm(f.hl,f.h)}<em>${esc(f.h)}</em>${sc(lv&&lv.hs,lv&&lv.as)}</span>
      <span>${bkIm(f.al,f.a)}<em>${esc(f.a)}</em>${sc(lv&&lv.as,lv&&lv.hs)}</span></span></div>
    <div class="bk-p">${tags}</div></div>`;
}
function shortName(n){ const w=String(n).split(" "); return w.length>2?w.slice(-1)[0]:n; }
function renderBasket(){
  const list=$("bkList"); if(!list) return;
  const D=BK.data;
  if(!D){ list.innerHTML=`<div class="panel empty"><b>Basketbol verileri yükleniyor…</b>İlk güncellemeden sonra burada maçlar görünür.</div>`; bkLoad().then(d=>{ if(d) renderBasket(); }); return; }
  bkDays();
  if(BK.f==="table") return renderBkTable();
  if(BK.f==="results") return renderBkResults();
  let L=bkList();
  if(BK.q){ const n=norm(BK.q); L=L.filter(m=>norm(m.h).includes(n)||norm(m.a).includes(n)||norm(bkLg(m.lg)).includes(n)); }
  else if(BK.f==="live") L=L.filter(m=>{ const lv=bkLiveOf(m); return lv&&lv.state==="in"; });
  else L=L.filter(m=>istDay(m.t)===BK.day || (bkLiveOf(m)||{}).state==="in");
  if(BK.f==="sure") L=L.filter(m=>{ const p=bkPredict(m); return p&&Math.max(p.pH,p.pA)>=.7; });
  const nLive=bkList().filter(m=>(bkLiveOf(m)||{}).state==="in").length;
  $("bkSub").textContent=`${L.length} maç${nLive?` · 🔴 ${nLive} canlı`:""} · ${Object.keys(D.leagues).length} lig · ${D.backtest?`test isabeti %${Math.round(D.backtest.win*100)}`:""}`;
  if(!L.length){ list.innerHTML=`<div class="panel empty"><b>${BK.f==="live"?"Şu an canlı basketbol maçı yok":"Bu seçimde maç yok"}</b>${(PREFS.bkLeagues||[]).length?"Başka bir gün veya filtre seç. NBA sezonu ekimden hazirana, EuroLeague ekimden mayısa sürer.":"Hiç basketbol ligi takip etmiyorsun. Ayarlar'dan lig seç."}</div>`; return; }
  const timeMode=TL.get()==="saat", now=Date.now();
  const gk=m=>{ if(!timeMode) return m.lg; const lv=bkLiveOf(m)||{}; if(lv.state==="in") return "zlive"; if(lv.state==="post"||m.t<now-150*60e3) return "zdone"; return "t"+ist(m.t,{hour:"2-digit",minute:"2-digit"}).replace(":",""); };
  const by={}; L.forEach(m=>(by[gk(m)]=by[gk(m)]||[]).push(m));
  const lgs=timeMode?Object.keys(by).sort((a,b)=>(a==="zlive"?-1:b==="zlive"?1:a==="zdone"?1:b==="zdone"?-1:a.localeCompare(b))):Object.keys(by).sort((a,b)=>BK_ORDER.indexOf(a)-BK_ORDER.indexOf(b));
  const force=!!BK.q||BK.f!=="all"||lgs.length<=3;
  let nowPut=!(timeMode&&BK.day===istDay(new Date()));
  BK.rows=[];
  list.innerHTML=lgs.map(lg=>{ const items=by[lg].sort((a,b)=>a.t-b.t), open=timeMode?(lg!=="zdone"||BK.open.has(lg)):(force||BK.open.has(lg)||items.some(x=>(bkLiveOf(x)||{}).state==="in"));
    const bt=!timeMode&&D.leagues[lg]&&D.leagues[lg].backtest;
    let pre=""; if(!nowPut&&lg!=="zlive"){ pre=`<div class="nowline"><span>⏱ Şu an ${ist(new Date(),{hour:"2-digit",minute:"2-digit"})}</span></div>`; nowPut=true; }
    const head=!timeMode?`<span class="fl">${BK_FLAG[lg]||"🏀"}</span><b>${esc(bkLg(lg))}</b>`:lg==="zlive"?`<span class="fl">🔴</span><b>Şimdi oynanıyor</b>`:lg==="zdone"?`<span class="fl">✔︎</span><b>Başlamış / biten</b>`
      :`<span class="fl">🕒</span><b class="tslot">${lg.slice(1,3)}:${lg.slice(3)}</b><small class="tleft">${(()=>{ const t0=items[0].t-now; return t0>0&&t0<12*3600e3?((m_=>m_<60?m_+" dk sonra":Math.floor(m_/60)+" sa "+(m_%60)+" dk sonra")(Math.round(t0/60e3))):""; })()}</small>`;
    return pre+`<div class="bl ${open?"open":""} ${timeMode?"tl":""}"><button class="bl-h" type="button" data-lg="${lg}">${head}${bt?`<span class="cnt" title="Geçmiş test isabeti">%${Math.round(bt.win*100)}</span>`:""}<span class="cnt">${items.length}</span><span class="chev"></span></button>
      <div class="bl-b">${items.map(m=>{ BK.rows.push(m); return bkRow(m,BK.rows.length-1,timeMode); }).join("")}</div></div>`; }).join("");
  list.querySelectorAll(".bl-h").forEach(h=>h.onclick=()=>{ const lg=h.dataset.lg, box=h.parentElement; box.classList.toggle("open"); box.classList.contains("open")?BK.open.add(lg):BK.open.delete(lg); Sound.tap(); });
  list.querySelectorAll(".bk-row").forEach(r=>r.onclick=()=>{ buzz(8); Sound.tap(); bkOpen(BK.rows[+r.dataset.i]); });
}
function renderBkTable(){
  const D=BK.data, list=$("bkList");
  const lgs=BK_ORDER.filter(l=>D.leagues[l]);
  $("bkSub").textContent="Sezon sıralaması ve OXXai güç puanı";
  list.innerHTML=lgs.map(lg=>{ const L=D.leagues[lg];
    const T=Object.entries(L.teams).map(([n,t])=>Object.assign({n,pw:t.off-t.def},t)).filter(t=>t.w+t.l>0||lg!=="ncaa");
    T.sort((a,b)=>((b.w/(b.w+b.l||1))-(a.w/(a.w+a.l||1)))||b.pw-a.pw);
    const show=(lg==="ncaa"||lg==="ncaaw")?T.sort((a,b)=>b.pw-a.pw).slice(0,40):T;
    return `<div class="bl ${BK.open.has(lg)?"open":""}"><button class="bl-h" type="button" data-lg="${lg}"><span class="fl">${BK_FLAG[lg]||"🏀"}</span><b>${esc(L.name)}</b><span class="cnt">${T.length} takım</span><span class="chev"></span></button>
      <div class="bl-b"><div class="tbl"><table class="bk-tb bk-st"><thead><tr><th>#  Takım</th><th>G-M</th><th>Sayı</th><th>Yediği</th><th>Güç</th></tr></thead><tbody>
      ${show.map((t,i)=>`<tr><td>${i+1}. ${t.logo?`<img src="${esc(t.logo)}" alt="" loading="lazy">`:""}${esc(t.n)}</td><td>${t.w}-${t.l}</td><td>${t.ppg??"–"}</td><td>${t.oppg??"–"}</td><td class="${t.pw>0?"hi":""}">${t.pw>0?"+":""}${t.pw.toFixed(1)}</td></tr>`).join("")}
      </tbody></table></div>${(lg==="ncaa"||lg==="ncaaw")?`<p class="note" style="padding:0 12px 10px">En güçlü 40 takım gösteriliyor.</p>`:""}</div></div>`; }).join("")
    +`<p class="note" style="margin:8px 4px">Güç: takımın ortalama bir rakibe karşı maç başı beklenen sayı farkı (hücum − savunma), son maçlara daha fazla ağırlık verilerek hesaplanır.</p>`;
  list.querySelectorAll(".bl-h").forEach(h=>h.onclick=()=>{ const lg=h.dataset.lg, box=h.parentElement; box.classList.toggle("open"); box.classList.contains("open")?BK.open.add(lg):BK.open.delete(lg); Sound.tap(); });
}
function renderBkResults(){
  const D=BK.data, list=$("bkList");
  $("bkSub").textContent="Son oynanan maçlar";
  const lgs=BK_ORDER.filter(l=>D.leagues[l]&&D.leagues[l].recent&&D.leagues[l].recent.length);
  list.innerHTML=lgs.map(lg=>{ const L=D.leagues[lg], R=L.recent.slice(0,lg==="ncaa"?20:15);
    return `<div class="bl ${BK.open.has(lg)?"open":""}"><button class="bl-h" type="button" data-lg="${lg}"><span class="fl">${BK_FLAG[lg]||"🏀"}</span><b>${esc(L.name)}</b><span class="cnt">${R.length}</span><span class="chev"></span></button>
      <div class="bl-b">${R.map(g=>{ const ht=L.teams[g.h]||{}, at=L.teams[g.a]||{};
        return `<div class="bk-row" style="cursor:default"><div class="bk-top"><span class="bk-t"><b>${esc(ist(new Date(g.dt),{day:"numeric",month:"short"}))}</b></span><span class="bk-tm">
          <span>${bkIm(ht.logo,g.h)}<em>${esc(g.h)}</em><b class="${g.s[0]>g.s[1]?"w":""}">${g.s[0]}</b></span>
          <span>${bkIm(at.logo,g.a)}<em>${esc(g.a)}</em><b class="${g.s[1]>g.s[0]?"w":""}">${g.s[1]}</b></span></span></div>
          ${g.hq&&g.aq&&g.hq.length>=2?`<div class="bk-p"><i class="n">${g.hq.map((x,k)=>`${x}-${g.aq[k]??"?"}`).join(" · ")}</i></div>`:""}</div>`; }).join("")}</div></div>`; }).join("");
  list.querySelectorAll(".bl-h").forEach(h=>h.onclick=()=>{ const lg=h.dataset.lg, box=h.parentElement; box.classList.toggle("open"); box.classList.contains("open")?BK.open.add(lg):BK.open.delete(lg); Sound.tap(); });
}
// Maç detayı
function bkOpen(f){
  const p=bkPredict(f), lv=bkLiveOf(f);
  const old=$("bkd"); if(old) old.remove();
  const box=document.createElement("div"); box.id="bkd"; box.className="bkd"; box.setAttribute("role","dialog"); box.setAttribute("aria-label","Maç tahmini");
  const L=p&&p.L, H=p&&p.H, A=p&&p.A, halves=L&&L.halves;
  const pc=x=>Math.round(x*100);
  // YH-42: takım formu data/bk_form.json'da (açılışta indirilmez); basket.json'da form varsa (eski dosya) doğrudan o kullanılır.
  const fmOf=t=>{ if(!t) return null; if(t.form) return t.form; const k=bkFormKey(t), F=BK.form; return k&&F&&F.ligler&&F.ligler[k[0]]?F.ligler[k[0]][k[1]]||null:null; };
  const formBekle=t=>!!(t&&!t.form&&BK.form===undefined&&bkFormKey(t));
  const form=t=>{ const fm=fmOf(t); return fm&&fm.length?`<div class="bk-form">${fm.map(x=>`<span class="${x.r}" title="${esc(x.o)} ${esc(x.d)}">${x.r} ${esc(x.s)}</span>`).join("")}</div>`:formBekle(t)?`<div class="bk-form-yer" data-bkf="${t===H?"h":"a"}"><p class="note">Form yükleniyor…</p></div>`:(t&&!t.form&&BK.form===null&&bkFormKey(t))?`<p class="note">Form bilgisi şu an alınamadı</p>`:`<p class="note">Bu sezon maç yok</p>`; };
  let body="";
  if(!p){ const lv2=f._lv; body=`<div class="panel"><div class="bk-vs"><div>${bkIm(f.hl,f.h)}<b>${esc(f.h)}</b></div><div class="mid">${lv2?`<b style="font-size:22px;color:var(--ink)">${lv2.hs}-${lv2.as}</b><br><small>🔴 ${esc(idlClockTxt(lv2))}</small>`:"vs"}</div><div>${bkIm(f.al,f.a)}<b>${esc(f.a)}</b></div></div>${lv2&&lv2.hq&&lv2.hq.length?`<p class="note" style="text-align:center;margin:8px 0 0">${lv2.hq.map((q,i)=>`${i+1}Ç ${q}-${(lv2.aq||[])[i]??""}`).join(" · ")}</p>`:""}</div><div class="panel empty"><b>Bu maç için yeterli veri yok</b>Takımlardan biri bu ligde yeni. Birkaç maç sonra tahmin otomatik açılır.</div>`; }
  else {
    const fav=p.pH>=.5?f.h:f.a, bt=L.backtest;
    body=`
    <div class="panel">
      <div class="bk-vs"><div>${bkIm(f.hl||H.logo,f.h)}<b>${esc(f.h)}</b><small>${H.w}-${H.l} · ${H.ppg??"–"} sayı</small></div>
        <div class="mid">${lv&&lv.state!=="pre"?`<b style="font-size:26px;color:var(--ink)">${lv.hs}-${lv.as}</b><small>${esc(lv.state==="post"?"Bitti":lv.clock)}</small>`:esc(ist(new Date(f.dt),{weekday:"short",hour:"2-digit",minute:"2-digit"}))}</div>
        <div>${bkIm(f.al||A.logo,f.a)}<b>${esc(f.a)}</b><small>${A.w}-${A.l} · ${A.ppg??"–"} sayı</small></div></div>
      <div class="bk-sc"><div><small>İLK YARI</small><b>${p.iy[0]}-${p.iy[1]}</b></div><div><small>2. YARI</small><b>${p.y2[0]}-${p.y2[1]}</b></div><div class="main"><small>MAÇ SONU</small><b>${p.ms[0]}-${p.ms[1]}</b></div></div>
      <div class="bk-bar"><span class="h" style="flex:${p.pH}">%${pc(p.pH)}</span><span class="a" style="flex:${p.pA}">%${pc(p.pA)}</span></div>
      <p class="note" style="margin:-4px 0 0">Kazanma olasılığı: <b>${esc(fav)}</b> %${pc(Math.max(p.pH,p.pA))} · beklenen fark ${Math.abs(p.mar).toFixed(1)} sayı · beklenen toplam ${p.tot.toFixed(1)}${p.mkt?" · piyasa çizgisiyle birleştirildi":""}</p>
    </div>
    <div class="panel"><h2>${halves?"Devre ve çeyrek tahmini":"Çeyrek tahmini"}</h2>
      <div class="tbl"><table class="bk-tb"><thead><tr><th>Takım</th><th>1Ç</th><th>2Ç</th><th>3Ç</th><th>4Ç</th><th>MS</th></tr></thead><tbody>
        <tr><td>${esc(shortName(f.h))}</td>${p.q.map(x=>`<td>${x[0]}</td>`).join("")}<td class="hi">${p.ms[0]}</td></tr>
        <tr><td>${esc(shortName(f.a))}</td>${p.q.map(x=>`<td>${x[1]}</td>`).join("")}<td class="hi">${p.ms[1]}</td></tr>
        <tr><td><small class="note">Ev kazanır</small></td>${p.quarters.map(x=>`<td><small>%${pc(x.h)}</small></td>`).join("")}<td><small>%${pc(p.pH)}</small></td></tr>
      </tbody></table></div>
      ${halves?`<p class="note">Bu lig 2 devre × 20 dakika oynanır; çeyrekler devrelerin yarısı olarak gösterilir.</p>`:""}
      ${lv&&lv.hq&&lv.hq.length?`<p class="note">Gerçekleşen: ${lv.hq.map((x,k)=>`${x}-${lv.aq[k]??"?"}`).join(" · ")}</p>`:""}
    </div>
    <div class="panel"><h2>Toplam sayı (Alt/Üst)</h2>
      <div class="tbl"><table class="bk-tb"><thead><tr><th>Çizgi</th><th>Alt</th><th>Üst</th></tr></thead><tbody>
      ${p.totals.map(x=>`<tr class="${x.l===p.line?"me":""}"><td>${fmtT(x.l)}${x.l===p.line&&f.odds&&f.odds.ou?" <small class='note'>piyasa</small>":""}</td><td class="${x.o<.5?"hi":""}">%${pc(1-x.o)}</td><td class="${x.o>=.5?"hi":""}">%${pc(x.o)}</td></tr>`).join("")}
      </tbody></table></div></div>
    <div class="panel"><h2>Handikap (ev sahibine)</h2>
      <div class="tbl"><table class="bk-tb"><thead><tr><th>Handikap</th><th>${esc(shortName(f.h))}</th><th>${esc(shortName(f.a))}</th></tr></thead><tbody>
      ${p.spreads.map(x=>`<tr><td>${fmtL(x.l)}</td><td class="${x.h>=.5?"hi":""}">%${pc(x.h)}</td><td class="${x.h<.5?"hi":""}">%${pc(1-x.h)}</td></tr>`).join("")}
      </tbody></table></div></div>
    <div class="panel"><h2>İlk yarı</h2>
      <div class="stats">
        <div class="stat"><div class="k">${esc(shortName(f.h))} önde</div><div class="n">%${pc(p.pH1)}</div></div>
        <div class="stat"><div class="k">${esc(shortName(f.a))} önde</div><div class="n">%${pc(p.pA1)}</div></div>
        <div class="stat"><div class="k">Berabere</div><div class="n">%${pc(p.pD1)}</div></div>
        <div class="stat"><div class="k">İY ${fmtT(p.line1)} ${p.o1>=.5?"Üst":"Alt"}</div><div class="n">%${pc(Math.max(p.o1,1-p.o1))}</div></div>
      </div></div>
    <div class="panel"><h2>Form (son 5 maç)</h2>
      <div><b>${esc(f.h)}</b>${form(H)}</div><div><b>${esc(f.a)}</b>${form(A)}</div></div>
    ${bt?`<div class="panel"><h2>Bu ligde OXXai ne kadar tutuyor?</h2>
      <p class="note">${bt.n} geçmiş ${esc(L.name)} maçı, hiç oynanmamış gibi tahmin edilip gerçek skorla karşılaştırıldı.</p>
      <div class="stats"><div class="stat"><div class="k">Kazanan doğru</div><div class="n">%${pc(bt.win)}</div></div>
        <div class="stat"><div class="k">Güçlü tahminlerde (%75+)</div><div class="n">${bt.conf_win!=null?"%"+pc(bt.conf_win):"–"}</div></div>
        <div class="stat"><div class="k">Toplam sayı ort. sapma</div><div class="n">${bt.mae_total}</div></div>
        <div class="stat"><div class="k">İlk yarı kazanan</div><div class="n">${bt.h1_win!=null?"%"+pc(bt.h1_win):"–"}</div></div></div>
      <p class="note">Hep ev sahibi dese %${pc(bt.home_base)} tutardı.</p></div>`:""}
    <div class="actions"><button class="btn" type="button" id="bkShare">Arkadaşına gönder</button></div>`;
  }
  box.innerHTML=`<div class="wrap"><div class="bkd-top"><button type="button" id="bkBack" aria-label="Geri"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><b>${BK_FLAG[f.lg]||"🏀"} ${esc(f._comp||bkLg(f.lg))}${f.round?` · ${esc(f.round)}`:""}</b></div>${body}
    <p class="disc">Hobi amaçlı istatistiksel tahmindir, tavsiye değildir. Oranlar yalnız piyasa beklentisi bilgisidir. 18+ · Yasa dışı şans oyunları suçtur · Destek: 115</p></div>`;
  document.body.appendChild(box); document.body.style.overflow="hidden";
  if(box.querySelector(".bk-form-yer")) bkFormLoad().then(()=>{ box.querySelectorAll(".bk-form-yer").forEach(el=>{ el.outerHTML=form(el.dataset.bkf==="h"?H:A); }); });
  const close=()=>{ box.remove(); document.body.style.overflow=""; };
  $("bkBack").onclick=()=>{ Sound.tap(); close(); };
  const sb=$("bkShare"); if(sb) sb.onclick=async()=>{
    const txt=`🏀 ${f.h} - ${f.a}\nOXXai tahmini: İY ${p.iy[0]}-${p.iy[1]} · 2Y ${p.y2[0]}-${p.y2[1]} · MS ${p.ms[0]}-${p.ms[1]}\nKazanan: ${p.pH>=.5?f.h:f.a} %${pc(Math.max(p.pH,p.pA))} · Toplam ${fmtT(p.line)} ${p.o>=.5?"Üst":"Alt"}\n`;
    const url=(typeof appLink==="function")?appLink({s:"bk"}):SITE;
    try{ if(navigator.share){ await navigator.share({title:"OXXai",text:txt,url}); return; } }catch(e){ if(e&&e.name==="AbortError") return; }
    try{ await navigator.clipboard.writeText(txt+url); toast("Tahmin kopyalandı"); }catch(e){ toast("Kopyalanamadı"); } };
  if(p && (PREFS.voiceMenu||PREFS.voice)) Voice.say(`${f.h}, ${f.a} maçı. İlk yarı ${p.iy[0]}'e ${p.iy[1]}, maç sonu ${p.ms[0]}'e ${p.ms[1]} tahmin ediliyor.`, true);
}
// Spor seçici: Futbol ⇄ Basketbol
const SPORT={ get(){ return lsGet("bx-sport")||"fb"; }, set(v){ lsSet("bx-sport",v); } };
function showSport(s){
  if(SPORT.get&&SPORT.get()===s) try{ window.scrollTo({top:0,behavior:"smooth"}); }catch(e){}
  SPORT.set(s);
  document.querySelectorAll(".sport-sw button").forEach(b=>b.setAttribute("aria-pressed", b.dataset.s===s));
  if(s==="bk"){ goView("basket","bulten"); renderBasket(); bkLoad().then(()=>{ renderBasket(); bkLive().then(renderBasket); }); }
  else { goView("bulten","bulten"); renderBulten(); }
}
(function mountSportSwitch(){
  // Futbol bülteninin üstüne de seçici ekle
  const head=document.querySelector("#v-bulten .bt-head");
  if(head && !head.querySelector(".sport-sw")){ const sw=document.createElement("div"); sw.className="sport-sw"; sw.setAttribute("role","group"); sw.setAttribute("aria-label","Spor");
    sw.innerHTML=`<button type="button" data-s="fb" aria-pressed="true">⚽ Futbol</button><button type="button" data-s="bk" aria-pressed="false">🏀 Basketbol</button>`; head.prepend(sw); }
  document.querySelectorAll(".sport-sw button").forEach(b=>b.onclick=()=>{ if(SPORT.get()!==b.dataset.s||$("v-"+(b.dataset.s==="bk"?"basket":"bulten")).hidden){ buzz(8); showSport(b.dataset.s); } });
  document.querySelectorAll(".sport-sw button").forEach(b=>b.setAttribute("aria-pressed", b.dataset.s===SPORT.get()));
  // Alt sekmedeki "Ana Sayfa" seçili spora gider
  const tab=document.querySelector('nav.tabs button[data-v="bulten"]');
  if(tab) tab.addEventListener("click",()=>{ if(SPORT.get()==="bk") setTimeout(()=>showSport("bk"),0); });
  // Arama, filtreler
  $("bkChips").querySelectorAll("button").forEach(b=>b.onclick=()=>{ BK.f=b.dataset.f; $("bkChips").querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",x===b)); Sound.tap(); if(BK.f==="live") bkLive().then(renderBasket); renderBasket(); });
  $("bkSearchBtn").onclick=()=>{ const q=$("bkQBox"); q.hidden=!q.hidden; if(!q.hidden) setTimeout(()=>$("bkQ").focus(),50); else { BK.q=""; $("bkQ").value=""; renderBasket(); } };
  $("bkQX").onclick=()=>{ $("bkQBox").hidden=true; BK.q=""; $("bkQ").value=""; renderBasket(); };
  let t; $("bkQ").oninput=e=>{ clearTimeout(t); t=setTimeout(()=>{ BK.q=e.target.value.trim(); renderBasket(); },180); };
  // Daha Fazla menüsüne Basketbol
  const ml=document.querySelector("#v-more .mlist");
  if(ml && !$("moreBk")){ const c=document.createElement("button"); c.className="cell"; c.id="moreBk"; c.type="button";
    c.innerHTML=`<span class="ic" style="background:linear-gradient(135deg,#FF9F0A,#FF453A)"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.6 5.6c3 3 3 9.8 0 12.8M18.4 5.6c-3 3-3 9.8 0 12.8"/></svg></span><span class="tx"><b>Basketbol</b><small>NBA, EuroLeague, EuroCup: skor ve çeyrek tahmini</small></span><span class="ar">›</span>`;
    c.onclick=()=>showSport("bk"); ml.prepend(c); }
  // Canlı sekmesine basketbol kısayolu
  const cw=document.querySelector("#v-canli .wrap");
  if(cw && !$("liveBk")){ const b=document.createElement("button"); b.className="bk-live-card"; b.id="liveBk"; b.type="button";
    b.innerHTML=`<span>🏀</span><div>Canlı basketbol<small>NBA, EuroLeague ve diğerleri: anlık skor ve tahmin</small></div>`;
    b.onclick=()=>{ BK.f="live"; $("bkChips").querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",x.dataset.f==="live")); showSport("bk"); };
    cw.prepend(b); }
  // Yenile düğmesi basketbolu da yeniler
  $("refreshBtn").addEventListener("click",()=>{ bkLoad(true).then(()=>bkLive()).then(()=>{ if(!$("v-basket").hidden) renderBasket(); }); });
  // Basketbol açıkken canlı skorları 30 sn'de bir yenile
  setInterval(()=>{ if(!document.hidden && !$("v-basket").hidden) bkLive().then(renderBasket); },30000);
  // Açılış: son seçilen spor basketbolsa veya bağlantıda #basket varsa
  setTimeout(()=>{ const h=(location.hash||"").slice(1), q=new URLSearchParams(location.search);
    if(h==="basket"||q.get("s")==="bk"||(!h&&!q.get("m")&&SPORT.get()==="bk")) showSport("bk"); },150);
})();
// Motor sayfası: basketbol karnesi
const _rk3=renderKarne;
renderKarne=function(){ _rk3(); const k=$("karne"); if(!k) return;
  const old=$("bkKarne"); if(old) old.remove();
  const D=BK.data; if(!D){ bkLoad().then(d=>{ if(d && !$("v-karne").hidden) renderKarne(); }); return; }
  const el=document.createElement("div"); el.className="panel"; el.id="bkKarne";
  const lgs=BK_ORDER.filter(l=>D.leagues[l]&&D.leagues[l].backtest);
  const lv=D.live&&D.live.all;
  el.innerHTML=`<h2>🏀 Basketbol motoru</h2>
    <p class="note">Her güncellemede her lig, geçmiş maçlarını hafta hafta hiç oynanmamış gibi tahmin eder ve ayarlarını en az hatayı verecek şekilde kendisi seçer. Son güncelleme: ${esc(D.updated||"–")}</p>
    ${D.backtest?`<div class="stats"><div class="stat"><div class="k">Kazanan doğru · ${D.backtest.n} maç</div><div class="n">%${Math.round(D.backtest.win*100)}</div></div>
      <div class="stat"><div class="k">Toplam sayı ort. sapma</div><div class="n">${D.backtest.mae_total}</div></div></div>`:""}
    <div class="tbl"><table class="bk-tb"><thead><tr><th>Lig</th><th>Maç</th><th>Kazanan</th><th>Güçlü</th><th>Hep ev</th><th>Toplam ±</th></tr></thead><tbody>
    ${lgs.map(l=>{ const b=D.leagues[l].backtest; return `<tr><td>${BK_FLAG[l]||""} ${esc(D.leagues[l].name)}</td><td>${b.n}</td><td class="hi">%${Math.round(b.win*100)}</td><td>${b.conf_win!=null?"%"+Math.round(b.conf_win*100):"–"}</td><td>%${Math.round(b.home_base*100)}</td><td>${b.mae_total}</td></tr>`; }).join("")}
    </tbody></table></div>
    <p class="note">Canlı karne (maçtan önce kilitlenen tahminler): ${lv?`${lv.n} maç, kazanan %${Math.round(lv.win*100)}`:`${(D.live&&D.live.pending)||0} tahmin sonucunu bekliyor`}.</p>`;
  k.appendChild(el);
};

// =====================================================================
// OXXai v15: Öğrenme laboratuvarı raporu, uzun vade testi, ezber koruması
// =====================================================================
let LAB=null;
fetch("data/lab_report.json",{cache:"no-cache"}).then(r=>r.ok?r.json():null).then(d=>{ LAB=d; if(!$("v-karne").hidden) renderKarne(); }).catch(()=>{});
const _rk4=renderKarne;
renderKarne=function(){ _rk4(); const k=$("karne"); if(!k) return;
  const old=$("labPanel"); if(old) old.remove();
  const bt=MODEL&&MODEL.backtest||{}, uv=bt.uzun_vade, dg=bt.dogrulama;
  const pc=x=>x==null?"–":"%"+(x*100).toFixed(1);
  const el=document.createElement("div"); el.className="panel"; el.id="labPanel";
  let h=`<h2>🧪 Öğrenme laboratuvarı</h2>
    <p class="note">OXXai her güncellemede iki sınav verir: maçı <b>1 hafta önceden</b> ve <b>3 ay önceden</b> tahmin etmek. Ayarlar maçların ilk %70'inde öğrenilir, son %30'unda doğrulanır; doğrulamada kötüleşen değişiklik kabul edilmez.</p>`;
  if(uv&&uv.mevcut){ h+=`<div class="stats">
      <div class="stat"><div class="k">3 ay önceden 1X2 · ${uv.mevcut.n} maç</div><div class="n">${pc(uv.mevcut.r1x2)}</div></div>
      <div class="stat"><div class="k">1 hafta önceden 1X2</div><div class="n">${pc(bt.r1x2)}</div></div></div>`; }
  if(dg) h+=`<p class="note">Son ayar denemesi: ${dg.kabul?"✅ doğrulamadan geçti":"🛡️ doğrulamada kötüleşti, eski ayar korundu"} (son %30 maçta log-kayıp ${dg.eski_son30} → ${dg.yeni_son30}).</p>`;
  if(LAB){
    const F=LAB.futbol.filter(x=>x.ufuk==="3 ay");
    h+=`<h3 style="margin-top:6px">Büyük deney: ${LAB.veri.futbol_mac.toLocaleString("tr-TR")} futbol + ${LAB.veri.basketbol_mac.toLocaleString("tr-TR")} basketbol maçı (${esc(LAB.veri.sezonlar)})</h3>
    <p class="note">Her maç, maçtan 3 ay önceki veriyle hiç oynanmamış gibi tahmin edildi, sonuçla karşılaştırıldı, hatalar incelendi, yeni yetenekler eklenip test tekrarlandı ve başka sezonlarda doğrulandı.</p>
    <div class="tbl"><table class="bk-tb"><thead><tr><th>Sezon (3 ay önce)</th><th>Kapsam</th><th>1X2 eski</th><th>1X2 yeni</th><th>Log-kayıp</th></tr></thead><tbody>
    ${F.map(x=>`<tr><td>${x.sezon}-${String(+x.sezon+1).slice(2)}</td><td>${pc(x.eski.kapsam)} → <b>${pc(x.yeni_tum.kapsam)}</b></td><td>${pc(x.eski["1x2"])}</td><td class="hi">${pc(x.yeni["1x2"])}</td><td>${x.eski.logloss} → <b>${x.yeni.logloss}</b></td></tr>`).join("")}
    </tbody></table></div>
    <div class="list">${LAB.denenen.map(x=>`<div><span>${x.sonuc==="kabul"?"✅":x.sonuc==="beklemede"?"⏸️":"✖️"} <b>${esc(x.ad)}</b><br><small class="note">${esc(x.not)}</small></span><span>${x.sonuc==="kabul"?"Motora eklendi":x.sonuc==="beklemede"?"Beklemede":"Elendi"}</span></div>`).join("")}</div>
    <p class="note">Dürüst kıyas: aynı maçlarda piyasanın kapanış oranları log-kayıp ${F.length?F[F.length-1].yeni.piyasa_ll:"–"} ile hâlâ daha iyi; oran girdiğinde OXXai ikisini birleştirir.</p>`;
  }
  if(bt.risk&&bt.risk.kurallar){ h+=`<h3 style="margin-top:8px">🔥 Yüksek oran kutusu: kural yarışması</h3>
    <p class="note">Her güncellemede dört kural gerçek kapanış oranlarıyla yarışır: ilk %70'te seçilir, son %30'da doğrulanır. Hiçbiri piyasayı yenmez; seçilen, en az kaybettiren ve tutarlı olandır.</p>
    <div class="tbl"><table class="bk-tb"><thead><tr><th>Kural</th><th>Tutma</th><th>Ort. oran</th><th>Getiri</th></tr></thead><tbody>
    ${bt.risk.kurallar.map(x=>`<tr class="${x.id===bt.risk.secilen?"me":""}"><td>${x.id===bt.risk.secilen?"✅ ":""}${esc(x.ad)}</td><td>%${(x.son30.tutma*100).toFixed(1)}</td><td>${x.son30.ort_oran}</td><td class="${x.id===bt.risk.secilen?"hi":""}">%${(x.son30.getiri*100).toFixed(1)}</td></tr>`).join("")}
    </tbody></table></div>`; }
  el.innerHTML=h;
  const bk=$("bkKarne"); if(bk) k.insertBefore(el,bk); else k.appendChild(el);
};
// Basketbol karnesine 3 ay önceden ve doğrulama sütunları
const _rk5=renderKarne;
renderKarne=function(){ _rk5(); const t=document.querySelector("#bkKarne table"); const D=BK.data; if(!t||!D) return;
  const lgs=BK_ORDER.filter(l=>D.leagues[l]&&D.leagues[l].backtest);
  const hr=t.querySelector("thead tr"); if(hr&&!hr.querySelector(".uv")){ hr.insertAdjacentHTML("beforeend",`<th class="uv">3 ay önce</th><th>Koruma</th>`);
    t.querySelectorAll("tbody tr").forEach((tr,i)=>{ const L=D.leagues[lgs[i]]; if(!L) return; const u=L.uzun_vade, g=L.dogrulama;
      tr.insertAdjacentHTML("beforeend",`<td>${u&&u.win!=null?"%"+Math.round(u.win*100):"–"}</td><td>${g?(g.kabul?"✅":"🛡️"):"–"}</td>`); }); }
};

// =====================================================================
// OXXai v16: Ana sayfada belirgin Güncelle şeridi + üst çubukta güncelle simgesi
// =====================================================================
const UPD={ at:Date.now() };
function agoTxt(ms){ const m=Math.round(ms/60000); return m<1?"az önce":m<60?m+" dk önce":m<1440?Math.round(m/60)+" saat önce":Math.round(m/1440)+" gün önce"; }
function nextRun(){ // motor her saat :17'de kontrol eder
  const ist=new Date(new Date().toLocaleString("en-US",{timeZone:"Europe/Istanbul"}));
  let h=ist.getHours(); if(ist.getMinutes()>=17) h=(h+1)%24; return String(h).padStart(2,"0")+":17";
}
function ageOf(u){ if(!u) return null; const [d,t]=u.split(" "); return Date.now()-new Date(d+"T"+(t||"00:00")+":00+03:00").getTime(); }
function modelAge(){ return ageOf(MODEL&&(MODEL.tuned||MODEL.updated)); }
function paintUpd(){
  document.querySelectorAll(".upd-bar").forEach(b=>{
    const ma=modelAge();
    const ca=ageOf(MODEL&&MODEL.updated);
    b.querySelector(".upd-t").innerHTML=`<b>Model ${ma!=null?agoTxt(ma):"–"} eğitildi</b><small>Motor ${ca!=null?agoTxt(ca):"–"} kontrol etti · sonraki ${nextRun()} · canlı ${agoTxt(Date.now()-UPD.at)}</small>`;
  });
}
async function doRefresh(btn){
  const all=document.querySelectorAll(".upd-go,#hdrRefresh"); if([...all].some(x=>x.classList.contains("spin"))) return;
  all.forEach(x=>x.classList.add("spin")); buzz(10); Sound.tap();
  try{
    $("refreshBtn").click();                                   // model, form, oranlar, futbol canlı, basketbol
    await Promise.all([ (typeof Pick!=="undefined"&&Pick.loadEspn)?Pick.loadEspn().catch(()=>{}):null ]);
    await new Promise(r=>setTimeout(r,1600));
    UPD.at=Date.now(); BT.cache.clear();
    if(!$("v-bulten").hidden) renderBulten(); if(!$("v-basket").hidden) renderBasket();
  } finally { all.forEach(x=>x.classList.remove("spin")); paintUpd(); }
}
(function mountUpd(){
  const IC='<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>';
  ["#v-bulten .bt-head","#v-basket .bt-head"].forEach(sel=>{ const h=document.querySelector(sel); if(!h||h.querySelector(".upd-bar")) return;
    const bar=document.createElement("div"); bar.className="upd-bar";
    bar.innerHTML=`<span class="upd-t"></span><button class="upd-go" type="button" aria-label="Verileri güncelle">${IC}<span>Güncelle</span></button>`;
    const days=h.querySelector(".bt-days"); h.insertBefore(bar, days);
    bar.querySelector(".upd-go").onclick=()=>doRefresh(); });
  // Üst çubuk: her sayfada görünen güncelle simgesi
  if(!$("hdrRefresh")){ const b=document.createElement("button"); b.className="iconbtn"; b.id="hdrRefresh"; b.type="button"; b.setAttribute("aria-label","Güncelle"); b.innerHTML=IC;
    b.onclick=()=>doRefresh(); $("modeBtn").before(b); }
  paintUpd(); setTimeout(paintUpd,1500); setTimeout(paintUpd,4000); setInterval(paintUpd,30000);
  window.addEventListener("focus",paintUpd);
  // Uygulama 10 dk'dan uzun arka planda kaldıysa açılınca kendiliğinden güncelle
  document.addEventListener("visibilitychange",()=>{ if(!document.hidden && Date.now()-UPD.at>10*60e3) silentRefresh(); });
})();

// =====================================================================
// OXXai v17: Canlı saat + Saate göre / Lige göre seçici (futbol ve basketbol)
// =====================================================================
(function mountClock(){
  ["#v-bulten .bt-head","#v-basket .bt-head"].forEach(sel=>{ const h=document.querySelector(sel); if(!h||h.querySelector(".clockbar")) return;
    const c=document.createElement("div"); c.className="clockbar";
    c.innerHTML=`<span class="clk">🕐 <span class="clkv"></span></span><div class="sortsw" role="group" aria-label="Sıralama"><button type="button" data-s="saat">Saate göre</button><button type="button" data-s="lig">Lige göre</button></div>`;
    h.insertBefore(c, h.querySelector(".bt-days"));
    c.querySelectorAll(".sortsw button").forEach(b=>b.onclick=()=>{ TL.set(b.dataset.s); paintSort(); Sound.tap(); buzz(6); if(!$("v-bulten").hidden) renderBulten(); if(!$("v-basket").hidden) renderBasket(); }); });
  const paintSort=()=>document.querySelectorAll(".sortsw button").forEach(b=>b.setAttribute("aria-pressed",b.dataset.s===TL.get()));
  paintSort();
  let lastMin=-1;
  const tick=()=>{ const d=new Date(); document.querySelectorAll(".clkv").forEach(x=>{ const t=ist(d,{weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}); if(x.textContent!==t) x.textContent=t; });
    // her dakika "şu an" çizgisini ve kalan süreleri tazele
    if(d.getMinutes()!==lastMin){ lastMin=d.getMinutes(); if(!document.hidden){ if(!$("v-bulten").hidden&&TL.get()==="saat") renderBulten(); if(!$("v-basket").hidden&&TL.get()==="saat") renderBasket(); } } };
  tick(); if(typeof everyVisible==="function") everyVisible(tick,60000,{align:60000}); else setInterval(tick,60000);   // v118: dakikada bir, yalnız görünürken
  document.addEventListener("click",e=>{ if(e.target.closest&&e.target.closest("nav.tabs button")) setTimeout(tick,0); },true);
})();

// =====================================================================
// OXXai v18: Canlı (maç içi) tahmin — dakika ve skora göre anlık olasılık
// Futbol: kalan süredeki gol beklentisi + skor durumu etkisi (geride +%10, önde −%10, berabere −%10).
// Laboratuvar: devre arası skoru bilinen 17.116 maçta 1X2 isabeti %50 → %61 (2024'te seçildi, 2025-26'da doğrulandı).
// =====================================================================
function fbMinute(clock, detail){
  const c=String(clock||"")+" "+String(detail||"");
  if(/\bHT\b|Halftime|Devre/i.test(c)) return 45;
  if(/\bFT\b|Full/i.test(c)) return 90;
  const m=String(clock||"").match(/(\d+)(?:'?\s*\+\s*(\d+))?/); if(!m) return null;
  if(m[2]) return +m[1];                       // 45'+2' ilk yarı uzatması, 90'+3' maç sonu uzatması
  return Math.min(120, +m[1]);
}
function fbRemShare(t){ const h1=(MODEL&&MODEL.params&&MODEL.params.h1)||.4428;
  if(t<45) return (45-t)/45*h1+(1-h1); if(t<=90) return Math.max(.012,(90-t)/45*(1-h1));
  return Math.max(.012,(120-t)/45*(1-h1)); }                 // uzatma devreleri (2x15 dk)
function poisV(l,K){ const o=[]; let p=Math.exp(-l); for(let k=0;k<=K;k++){ o.push(p); p*=l/(k+1); } return o; }
function fbLive(lh, la, hs, as, t){
  if(lh==null||la==null||t==null) return null;
  const rem=fbRemShare(t), d=hs-as, up=Math.exp(.1), dn=Math.exp(-.1);
  const st=t>=15?1:0;                                  // skor durumu etkisi maçın ilk dakikalarında uygulanmaz
  const fh=st?(d<0?up:dn):1, fa=st?(d>0?up:dn):1;     // geride olan hızlanır; önde olan ve berabere yavaşlar
  const LH=lh*rem*fh, LA=la*rem*fa, PH=poisV(LH,8), PA=poisV(LA,8);
  let H=0,D=0,A=0,best={p:-1}, more=0;
  for(let i=0;i<=8;i++) for(let j=0;j<=8;j++){ const p=PH[i]*PA[j], fH=hs+i, fA=as+j;
    if(fH>fA)H+=p; else if(fH===fA)D+=p; else A+=p; if(p>best.p) best={p,s:fH+"-"+fA}; if(fH+fA>2) more+=p; }
  const z=H+D+A; const p0=Math.exp(-(LH+LA));
  return {H:H/z, D:D/z, A:A/z, ft:best.s, ftp:best.p/z, nextH:(1-p0)*LH/(LH+LA||1), nextA:(1-p0)*LA/(LH+LA||1), none:p0, o25:more/z, t};
}
// Basketbol: kalan sürede beklenen sayı farkı + belirsizlik kalan sürenin kareköküyle küçülür
function bkParseClock(clock, L){
  const c=String(clock||""); const ql=(L&&L.qlen)||12, halves=L&&L.halves, per=halves?2:4, plen=halves?20:ql, total=per*plen;
  if(/half\s*time|halftime|devre/i.test(c)) return {rem:.5};
  if(/final|end of 4th|FT/i.test(c)) return {rem:0};
  let q=null; const mq=c.match(/(\d)(?:st|nd|rd|th)\b/i)||c.match(/Q(\d)/i); if(mq) q=+mq[1];
  const mt=c.match(/(\d{1,2}):(\d{2})/); const left=mt?(+mt[1]+(+mt[2])/60):null;
  if(/end of (\d)/i.test(c)){ const e=+c.match(/end of (\d)/i)[1]; return {rem:Math.max(0,(per-e)*plen/total)}; }
  if(/OT/i.test(c)) return {rem:Math.max(.01,(left||2.5)/total)};
  if(q==null||left==null) return null;
  return {rem:Math.max(0,((per-q)*plen+left)/total)};
}
// Ters normal dağılım (Acklam); scripts/bk_canli.py NormalDist.inv_cdf ile aynı (hata < 1e-9)
function bkPhiInv(p){ const a=[-39.69683028665376,220.9460984245205,-275.9285104469687,138.357751867269,-30.66479806614716,2.506628277459239],
  b=[-54.47609879822406,161.5858368580409,-155.6989798598866,66.80131188771972,-13.28068155288572],
  c=[-.007784894002430293,-.3223964580411365,-2.400758277161838,-2.549732539343734,4.374664141464968,2.938163982698783],
  d=[.007784695709041462,.3224671290700398,2.445134137142996,3.754408661907416], pl=.02425;
  if(p<pl){ const q=Math.sqrt(-2*Math.log(p)); return (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5])/((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
  if(p>1-pl){ const q=Math.sqrt(-2*Math.log(1-p)); return -(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5])/((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1); }
  const q=p-.5, r=q*q; return (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q/(((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1); }
// Canlı kazanma olasılığı. YH-05 (data/bk_canli.json kullan:true): Brown hareketi (Stern 1994) — σ tempoyla ölçeklenir,
// sürüklenme maç öncesi gösterilen olasılıktan; k, w, γ canlı kayıttan öğrenilir (scripts/bk_canli.py p_yeni ile birebir).
// Kapalıysa eski formül (fark·r sürüklenme, sm·√r belirsizlik).
function bkLivePred(p, lv){
  if(!p||!lv||lv.state!=="in") return null;
  const pc=bkParseClock(lv.clock,p.L); if(!pc) return null;
  const r=pc.rem, cur=lv.hs-lv.as, rr=Math.max(r,.003), CZ=BK.cz;
  let pH;
  if(CZ&&CZ.kullan===true&&CZ.prm&&p.pH!=null&&p.L){ const k=+CZ.prm.k||1, w=CZ.prm.w!=null?+CZ.prm.w:1, g=+CZ.prm.g||0;
    const mu2=2*(p.L.mu||0), sg=(p.tot>0&&mu2>0)?p.sm*Math.sqrt(p.tot/mu2):p.sm, p0=Math.min(Math.max(p.pH,.01),.99);
    pH=bkPhi((cur+w*sg*bkPhiInv(p0)*rr)/Math.max(1.5,k*sg*Math.pow(rr,.5+g))); }
  else { const expM=cur+p.mar*r, sd=Math.max(1.5,p.sm*Math.sqrt(rr)); pH=bkPhi(expM/sd); }
  return {pH, pA:1-pH, fh:Math.round(lv.hs+p.mh*r), fa:Math.round(lv.as+p.ma*r), rem:r};
}
// Futbol bülteni: canlı maçta maç öncesi tahmin yerine anlık tahmin
const _qp=quickPred;
quickPred=function(m,f){ const out=_qp(m,f); if(!out) return out;
  if(out.lh==null){ try{ const H=bestTeamName(m.h), A=bestTeamName(m.a); const r=predict({home:H,away:A,leagueKey:m.lg,league:"",leagueAvg:(LEAGUES[m.lg]||{g:2.7}).g,date:"",hForm:[],aForm:[],h:{ma:0,md:0,gk:false,mo:0,fa:false},a:{ma:0,md:0,gk:false,mo:0,fa:false},odds:f&&f.odds?{o1:f.odds[0],ox:f.odds[1],o2:f.odds[2]}:{}}); out.lh=r.lh; out.la=r.la; }catch(e){} }
  return out; };
function liveLine(m,p){
  const t=fbMinute(m.clock,m.detail); const L=p&&fbLive(p.lh,p.la,+m.hs||0,+m.as||0,t==null?45:t); if(!L) return "";
  const nx=L.nextH>=L.nextA?`${esc(shortTeam(m.h))} %${Math.round(L.nextH*100)}`:`${esc(shortTeam(m.a))} %${Math.round(L.nextA*100)}`;
  return `<span class="br-p lvp"><i class="lv1">🔴 Canlı tahmin: MS ${esc(L.ft)}</i><i class="n">1 %${Math.round(L.H*100)} · X %${Math.round(L.D*100)} · 2 %${Math.round(L.A*100)}</i><i class="n">Sıradaki gol: ${nx} · gol yok %${Math.round(L.none*100)}</i></span>`;
}
function shortTeam(n){ const w=String(n).split(" "); return w.length>2?w.slice(0,2).join(" "):n; }
const _rbL=renderBulten;
renderBulten=function(){ _rbL(); try{
  const L=Pick.list(), byK=new Map(L.filter(m=>m.live).map(m=>[cpKey(m),m]));
  document.querySelectorAll("#btList .br.live").forEach(r=>{ const m=byK.get(r.dataset.ck); if(!m) return;
    const f=m.src==="fx"?FIXTURES.find(x=>x.lg===m.lg&&x.h===m.h&&x.a===m.a):fxOdds(m); const p=quickPred(m,f); const html=liveLine(m,p); if(!html) return;
    const old=r.querySelector(".br-p"); if(old) old.outerHTML=html; else r.querySelector(".br-l").insertAdjacentHTML("beforeend",html); });
}catch(e){} };
// Canlı sekmesi: her canlı karta anlık tahmin satırı
const lvObs=new MutationObserver(()=>{ try{
  const L=Pick.list(), byId=new Map(L.map(m=>[String(m.id),m]));
  document.querySelectorAll("#liveList .fx.live").forEach(c=>{ if(c.querySelector(".lvp")) return; const m=byId.get(String(c.dataset.id)); if(!m) return;
    const f=fxOdds(m), p=quickPred(m,f), html=liveLine(m,p); if(html) c.insertAdjacentHTML("beforeend",`<div class="lvbox">${html}</div>`); });
}catch(e){} });
if($("liveList")) lvObs.observe($("liveList"),{childList:true,subtree:false});
// Basketbol: canlı satırda anlık kazanma olasılığı
const _bkRow=bkRow;
bkRow=function(f,i,showLg){ let h=_bkRow(f,i,showLg); try{ const lv=bkLiveOf(f), p=bkPredict(f), L=bkLivePred(p,lv);
  if(L){ const fav=L.pH>=.5?f.h:f.a; h=h.replace(/<div class="bk-p">[\s\S]*?<\/div><\/div>$/,`<div class="bk-p"><i class="x">🔴 Canlı: ${esc(shortName(fav))} kazanır %${Math.round(Math.max(L.pH,L.pA)*100)}</i><i>Tahmini son skor ${L.fh}-${L.fa}</i></div></div>`); } }catch(e){} return h; };

// v19: Canlı maç detayında anlık tahmin paneli
var LIVECTX=null;
const _pm=pickMatch;
pickMatch=function(m){ LIVECTX=m&&m.live?{h:bestTeamName(m.h),a:bestTeamName(m.a),id:m.id,lg:m.lg}:null; return _pm(m); };
const _rpL=renderPrediction;
renderPrediction=function(inp,r){ _rpL(inp,r);
  try{ if(!LIVECTX||inp.home!==LIVECTX.h||inp.away!==LIVECTX.a) return;
    const m=Pick.list().find(x=>String(x.id)===String(LIVECTX.id))||{}; if(!m.live) return;
    const t=fbMinute(m.clock,m.detail), L=fbLive(r.lh,r.la,+m.hs||0,+m.as||0,t==null?45:t); if(!L) return;
    const pc=x=>Math.round(x*100);
    const el=document.createElement("div"); el.className="panel lvpanel";
    el.innerHTML=`<h2>🔴 Canlı tahmin · ${esc(m.clock||"")} · ${m.hs}-${m.as}</h2>
      <div class="bk-sc"><div class="main"><small>EN OLASI SON SKOR</small><b>${esc(L.ft)}</b></div><div><small>SIRADAKİ GOL</small><b style="font-size:17px">${L.nextH>=L.nextA?esc(shortTeam(inp.home)):esc(shortTeam(inp.away))}</b></div><div><small>BAŞKA GOL YOK</small><b>%${pc(L.none)}</b></div></div>
      ${(()=>{ const lb=(k,v)=>v>=.18?`${k} · %${pc(v)}`:v>=.08?`%${pc(v)}`:""; return `<div class="bar3"><div class="b1" style="width:${L.H*100}%">${lb("1",L.H)}</div><div class="bx" style="width:${L.D*100}%">${lb("X",L.D)}</div><div class="b2" style="width:${L.A*100}%">${lb("2",L.A)}</div></div>
      <p class="note" style="margin:0">1 %${pc(L.H)} · X %${pc(L.D)} · 2 %${pc(L.A)}</p>`; })()}
      <p class="note">Kalan sürede beklenen gol ve skor durumu (geride olan hızlanır, önde olan yavaşlar) hesaba katılır. Devre arası skoru bilinen 17.116 maçta bu yöntem kazananı %61 doğru buldu (maç öncesi %50). Sayfayı yenileyince güncellenir.</p>`;
    const out=$("out"); out.insertBefore(el,out.firstChild);
  }catch(e){} };

// =====================================================================
// v20: Denetim düzeltmeleri — takım arama önbelleği (donma), ESPN istek kilidi, sessiz arka plan yenilemesi, geç veri sonrası yeniden çizim
// =====================================================================
(function(){
  const ver=()=>TEAMS.length+":"+Object.keys(S.teams||{}).length;
  let atV=null, atC=null; const _at=allTeams;
  allTeams=function(){ const v=ver(); if(v!==atV){ atV=v; atC=_at(); ftC.clear(); btC.clear(); } return atC; };
  const ftC=new Map(), btC=new Map(); const _ft=findTeam, _bt=bestTeamName;
  findTeam=function(n){ allTeams(); const k=String(n||""); if(ftC.has(k)) return ftC.get(k); const r=_ft(n); ftC.set(k,r); return r; };
  bestTeamName=function(n){ allTeams(); const k=String(n||""); if(btC.has(k)) return btC.get(k); const r=_bt(n); btC.set(k,r); return r; };
  // ESPN: aynı anda tek istek turu
  const _le=Pick.loadEspn.bind(Pick); let inflight=null;
  Pick.loadEspn=function(){ if(inflight) return inflight; inflight=_le().finally(()=>{ setTimeout(()=>{ inflight=null; },15000); }); return inflight; };
  // Pick.list: kısa süreli önbellek (aynı çizim turunda tekrar hesaplanmasın)
  const _pl=Pick.list.bind(Pick); let plT=0, plC=null;
  Pick.list=function(){ const now=Date.now(); if(plC&&now-plT<1500) return plC.map(x=>Object.assign({},x)); plC=_pl(); plT=now; return plC.map(x=>Object.assign({},x)); };
  window.PL_RESET=()=>{ plC=null; };
  // geç gelen veriden sonra çubuk ve bülten tazelensin
  const _ld=loadData; loadData=async function(f){ const r=await _ld(f); try{ paintUpd(); if(!$("v-bulten").hidden){ BT.cache.clear(); renderBulten(); } }catch(e){} return r; };
  if(typeof loadFixtures==="function"){ const _lf=loadFixtures; loadFixtures=async function(f){ const r=await _lf(f); try{ BT.cache.clear(); if(!$("v-bulten").hidden) renderBulten(); }catch(e){} return r; }; }
})();
// Arka plandan dönüş: sessiz yenileme (bildirim, ses, form gönderimi yok)
async function silentRefresh(){ try{ await Promise.all([loadData(true), Pick.loadEspn().catch(()=>{}), bkLoad(true).then(()=>bkLive()).catch(()=>{})]); UPD.at=Date.now(); BT.cache.clear(); if(!$("v-bulten").hidden) renderBulten(); if(!$("v-basket").hidden) renderBasket(); paintUpd(); }catch(e){} }

// v21: Bülten tahminleri arka planda parça parça (ilk açılışta donma yok)
(function(){
  const QP={t0:0, spent:0, pend:new Map(), timer:null};
  const _q=quickPred;
  const key=m=>m.lg+"|"+m.h+"|"+m.a+"|"+(MODEL&&MODEL.updated);
  function fill(){ QP.timer=null; const t0=performance.now(); QP.t0=t0; QP.spent=0;
    for(const [k,[m,f]] of QP.pend){ if(performance.now()-t0>120) break; QP.pend.delete(k); try{ _q(m,f); }catch(e){} }
    if(QP.pend.size) QP.timer=setTimeout(fill,30); else { try{ if(!$("v-bulten").hidden) renderBulten(); }catch(e){} } }
  quickPred=function(m,f){ const k=key(m); if(BT.cache.has(k)) return _q(m,f);
    const now=performance.now(); if(now-QP.t0>800){ QP.t0=now; QP.spent=0; }
    if(QP.spent>250 && !window.QP_FORCE){ QP.pend.set(k,[m,f]); if(!QP.timer) QP.timer=setTimeout(fill,40); return null; }
    const a=performance.now(); const r=_q(m,f); QP.spent+=performance.now()-a; return r; };
})();

// v22: Yeni eklenen ligler (ESPN) kullanıcının takip listesine bir kez otomatik eklenir; kullanıcı kaldırırsa geri gelmez
(function(){ const BASE=Object.keys(ESPN); const _bs=buildSeason; buildSeason=function(){ const r=_bs.apply(this,arguments); try{
  const seen=new Set(PREFS.lgSeen||BASE); let ch=false;
  for(const lg of Object.keys(ESPN)){ if(!seen.has(lg)){ seen.add(lg); if(!PREFS.leagues.includes(lg)) PREFS.leagues.push(lg); ch=true; } }
  if(!PREFS.lgSeen||ch){ PREFS.lgSeen=[...seen]; savePrefs(); } }catch(e){} return r; }; })();

// =====================================================================
// v23: Korner & kart, "Neden bu tahmin?", istatistik trendleri, takvime ekle
// =====================================================================
let CK=null; const ckLoad=()=>CK?Promise.resolve(CK):fetch("data/ck.json",{cache:"no-cache"}).then(r=>r.ok?r.json():null).then(d=>(CK=d)).catch(()=>null);
function nbOver(mean, line, r){ // negatif binom: P(X > line)
  const p=r/(r+mean); let pk=Math.pow(p,r), cdf=0; const K=Math.floor(line);
  for(let k=0;k<=K;k++){ cdf+=pk; pk=pk*(k+r)/(k+1)*(1-p); } return Math.max(0,Math.min(1,1-cdf)); }
function ckPred(lg, h, a, key){
  const L=CK&&CK.ligler&&CK.ligler[lg]&&CK.ligler[lg][key]; if(!L) return null;
  const H=L.t[h], A=L.t[a]; if(!H||!A) return null;
  const eh=L.mu*L.g*H[0]*A[1], ea=L.mu*A[0]*H[1]; return {eh, ea, tot:eh+ea, r:L.r, avg:L.avg};
}
function teamLg(name){ const t=findTeam(name); return t&&t.lg; }
function trendLines(home, away){
  const out=[]; const lg=teamLg(home)||teamLg(away); const d=lg&&SEASON[lg]; if(!d) return out;
  const ms=d.matches||[];
  const side=(team, ha)=>ms.filter(m=>ha==="H"?m.h===team:m.a===team).slice(-6);
  const say=(team, ha)=>{ const L=side(team,ha); if(L.length<5) return;
    const n=L.length, o25=L.filter(m=>m.ft[0]+m.ft[1]>2).length, kg=L.filter(m=>m.ft[0]>0&&m.ft[1]>0).length;
    const w=L.filter(m=>ha==="H"?m.ft[0]>m.ft[1]:m.ft[1]>m.ft[0]).length, l=L.filter(m=>ha==="H"?m.ft[0]<m.ft[1]:m.ft[1]<m.ft[0]).length;
    const yer=ha==="H"?"iç saha":"deplasman", T=`<b>${esc(team)}</b>`;
    if(o25>=n-1) out.push(`${T} son ${n} ${yer} maçının ${trEk(o25)} 2,5 Üst bitti`); else if(o25<=1) out.push(`${T} son ${n} ${yer} maçının ${trEk(n-o25)} 2,5 Alt bitti`);
    if(kg>=n-1) out.push(`${T} son ${n} ${yer} maçının ${trEk(kg,"nde")} iki takım da gol attı`); else if(kg<=1) out.push(`${T} son ${n} ${yer} maçının ${trEk(n-kg,"nde")} KG Yok`);
    if(w>=n-1) out.push(`${T} son ${n} ${yer} maçının ${w}'ini kazandı`); else if(l>=n-1) out.push(`${T} son ${n} ${yer} maçının ${l}'ini kaybetti`); else if(w===0) out.push(`${T} son ${n} ${yer} maçında hiç kazanamadı`);
  };
  say(home,"H"); say(away,"A");
  return out.slice(0,6);
}
function whyLines(inp, r){
  const o=[]; const pc=x=>Math.round(x*100);
  const fav=r.H>=r.A?inp.home:inp.away, gap=Math.abs(r.lh-r.la);
  o.push(`Beklenen gol <b>${fO(r.lh)} – ${fO(r.la)}</b>: ${gap<.25?"iki takım güç olarak çok yakın, bu yüzden beraberlik olasılığı yüksek (%"+pc(r.D)+")":`<b>${esc(fav)}</b> hücum ve savunma güç puanlarında önde`}.`);
  const pts=f=>f.reduce((a,[x,y])=>a+(x>y?3:x===y?1:0),0);
  if(inp.hForm&&inp.hForm.length&&inp.aForm&&inp.aForm.length){ const ph=pts(inp.hForm), pa=pts(inp.aForm);
    o.push(`Son 5 maç formu: ${esc(inp.home)} <b>${ph}</b> puan, ${esc(inp.away)} <b>${pa}</b> puan${Math.abs(ph-pa)>=5?" — form farkı belirgin":""}.`); }
  o.push(r.market?`Piyasa oranları modele katıldı (piyasa, kadro ve sakatlık bilgisini de içerir).`:`Bu maç için oran yok; tahmin yalnızca OXXai modelinden (ev sahibi avantajı ve son maçlar ağırlıklı).`);
  if(r.o25>=.6||r.o25<=.4) o.push(`Toplam beklenen gol ${(r.lh+r.la).toFixed(1)}: 2,5 ${r.o25>=.5?"Üst":"Alt"} olasılığı %${pc(Math.max(r.o25,1-r.o25))}.`);
  return o.slice(0,4);
}
function icsFor(inp){
  const f=fixtureFor(inp.home,inp.away); let st=f?ukToDate(f.d,f.t||"12:00"):null;
  if(!st){ const m=(typeof Pick!=="undefined"?Pick.list():[]).find(x=>bestTeamName(x.h)===inp.home&&bestTeamName(x.a)===inp.away); if(m) st=new Date(m.dt); }
  if(!st) return null;
  const z=d=>d.toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");
  const en=new Date(st.getTime()+115*60e3);
  return ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//OXXai//TR","BEGIN:VEVENT",`UID:${z(st)}-${slug(inp.home)}@oxxai`,`DTSTAMP:${z(new Date())}`,`DTSTART:${z(st)}`,`DTEND:${z(en)}`,
    `SUMMARY:⚽ ${(inp.home+" - "+inp.away).replace(/([,;\\])/g,"\\$1")}`,`DESCRIPTION:OXXai tahmini için: https://bulutoxx.github.io`,"BEGIN:VALARM","TRIGGER:-PT15M","ACTION:DISPLAY","DESCRIPTION:Maç 15 dk sonra","END:VALARM","END:VEVENT","END:VCALENDAR"].join("\r\n");
}
const _rpX=renderPrediction;
renderPrediction=function(inp,r){ _rpX(inp,r); try{
  const out=$("out"); const board=out.querySelector(".board"); const after=board?board.nextSibling:null;
  const pc=x=>Math.round(x*100);
  // Neden bu tahmin? + trendler
  const why=whyLines(inp,r), tr=trendLines(inp.home,inp.away);
  const el=document.createElement("div"); el.className="panel"; el.id="whyPanel";
  el.innerHTML=`<h3>🧠 Neden bu tahmin?</h3><ul class="why">${why.map(x=>`<li>${x}</li>`).join("")}</ul>
    ${tr.length?`<h3 style="margin-top:6px">📈 İstatistik trendleri</h3><ul class="why">${tr.map(x=>`<li>${x}</li>`).join("")}</ul>`:""}
    <div class="actions"><button class="btn ghost sm" type="button" id="icsBtn">📅 Takvime ekle</button></div>`;
  out.insertBefore(el, after);
  $("icsBtn").onclick=()=>{ const ics=icsFor(inp); if(!ics){ toast("Maç saati bulunamadı"); return; }
    const url=URL.createObjectURL(new Blob([ics],{type:"text/calendar"})); const a=document.createElement("a"); a.href=url; a.download=`${slug(inp.home)}-${slug(inp.away)}.ics`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),4000); toast("Takvim dosyası hazır"); };
  // Korner & kart
  ckLoad().then(()=>{ const lg=teamLg(inp.home); if(!lg||$("ckPanel")) return;
    const C=ckPred(lg,inp.home,inp.away,"c"), K=ckPred(lg,inp.home,inp.away,"k"); if(!C&&!K) return;
    const row=(P,lines,lab)=>lines.map(L=>{ const o=nbOver(P.tot,L,P.r); return `<tr><td>${lab} ${String(L).replace(".",",")}</td><td class="${o<.5?"hi":""}">%${pc(1-o)}</td><td class="${o>=.5?"hi":""}">%${pc(o)}</td></tr>`; }).join("");
    const p=document.createElement("div"); p.className="panel"; p.id="ckPanel";
    p.innerHTML=`<h3>🚩 Korner ve 🟨 kart</h3>
      <div class="stats">${C?`<div class="stat"><div class="k">Beklenen korner</div><div class="n">${C.tot.toFixed(1)}</div><div class="note">${esc(shortTeam(inp.home))} ${C.eh.toFixed(1)} · ${esc(shortTeam(inp.away))} ${C.ea.toFixed(1)}</div></div>`:""}
      ${K?`<div class="stat"><div class="k">Beklenen kart</div><div class="n">${K.tot.toFixed(1)}</div><div class="note">${esc(shortTeam(inp.home))} ${K.eh.toFixed(1)} · ${esc(shortTeam(inp.away))} ${K.ea.toFixed(1)}</div></div>`:""}</div>
      <div class="tbl"><table class="bk-tb"><thead><tr><th>Çizgi</th><th>Alt</th><th>Üst</th></tr></thead><tbody>${C?row(C,[8.5,9.5,10.5],"Korner"):""}${K?row(K,[3.5,4.5,5.5],"Kart"):""}</tbody></table></div>
      <p class="note">Takım bazlı model; geçmiş testte korner 9,5 çizgisinde ${esc(CK.test["korner_9.5"])}, kart 3,5 çizgisinde ${esc(CK.test["kart_3.5"])} isabet. Kartlar hakeme çok bağlıdır, temkinli kullan.</p>`;
    const w=$("whyPanel"); out.insertBefore(p, w?w.nextSibling:null); });
}catch(e){} };

// v24: 2. tur denetim düzeltmeleri
(function(){
  // 10) taze ESPN/canlı veriden sonra Pick.list önbelleği sıfırlansın
  const _le=Pick.loadEspn.bind(Pick); Pick.loadEspn=function(){ return _le().then(r=>{ window.PL_RESET&&PL_RESET(); return r; }); };
  if(Live&&Live.refresh){ const _lr=Live.refresh.bind(Live); Live.refresh=function(){ const r=_lr.apply(Live,arguments); Promise.resolve(r).then(()=>{ window.PL_RESET&&PL_RESET(); }); return r; }; }
  // 6-7) kupon ve günün kuponu: tahmin arka planda bekliyorsa hemen hesapla
  const _cp=cpToggle; cpToggle=function(m,mk,odd,p){ if(p==null){ window.QP_FORCE=true; try{ const q=quickPred(m,fxOdds(m)); if(q) p={"1":q.p[0],"X":q.p[1],"2":q.p[2],"U":q.o25,"A":1-q.o25}[mk]; }catch(e){} window.QP_FORCE=false; } return _cp(m,mk,odd,p); };
  const _sc=suggestCoupon; suggestCoupon=function(){ window.QP_FORCE=true; try{ return _sc.apply(this,arguments); } finally{ window.QP_FORCE=false; } };
  // 8) yeni basketbol ligleri de bir kez otomatik takibe
  try{ const seen=new Set(PREFS.bkSeen||["nba","el","ec","wnba","nbl","ncaa"]); let ch=!PREFS.bkSeen;
    for(const l of Object.keys(BK_NAMES)) if(!seen.has(l)){ seen.add(l); if(!PREFS.bkLeagues.includes(l)) PREFS.bkLeagues.push(l); ch=true; }
    if(ch){ PREFS.bkSeen=[...seen]; savePrefs(); } }catch(e){}
})();

// =====================================================================
// OXXai v25: Resmi iddaa bülteni (Bilyoner, Nesine vb. ile aynı liste)
// Canlı skor, dakika:saniye, canlı oranlar ve maç içi tahmin; bültende iddaa oranları; bulanık arama.
// Veri doğrudan tarayıcıdan iddaa.com'un herkese açık uçlarından okunur (sanal/e-spor hariç).
// =====================================================================
function qTok(s){ return norm(String(s||"")).split(" ").filter(w=>w&&!["fc","sk","fk","cf","ac","as","sc","cd","club","spor","kulubu"].includes(w)); }
function qLev(a,b){ const m=a.length,n=b.length; if(Math.abs(m-n)>2) return 9; let p=[...Array(n+1).keys()];
  for(let i=1;i<=m;i++){ const c=[i]; for(let j=1;j<=n;j++) c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1)); p=c; } return p[n]; }
function qSim(a,b){ if(a===b) return 1; if(a.length<2||b.length<2) return 0;
  const bg=w=>{ const o=new Map(); for(let i=0;i<w.length-1;i++){ const k=w.slice(i,i+2); o.set(k,(o.get(k)||0)+1); } return o; };
  const A=bg(a), B=bg(b); let n=0; for(const [k,v] of A) n+=Math.min(v,B.get(k)||0); return 2*n/((a.length-1)+(b.length-1)); }
// Arama: önce düz içerme, olmazsa her kelime için benzerlik (yazım hatasına dayanıklı: "fc kurum" → "FC Kurim")
// v151: takım adlarına bilinen takma adlar eklenir (Bayern München ↔ Münih, Leverkusen ↔ Bayer Leverkusen…); önbellekli
const _qaC=new Map(); let _qaI=null, _qaK=null;
function qAlias(fields){ try{ if(typeof TEAMS==="undefined"||typeof tmTok!=="function") return fields;
  if(!_qaI){ _qaI=new Map(); _qaK=new Map();
    for(const t of TEAMS){ for(const k of t.keys) if(!_qaK.has(k)) _qaK.set(k,t); for(const w of new Set(tmTok(t.name))){ if(!_qaI.has(w)) _qaI.set(w,[]); _qaI.get(w).push(t); } } }
  const out=fields.slice();
  for(const f of fields){ const s=String(f||""); if(!s||s.length>48) continue; let a=_qaC.get(s);
    if(a===undefined){ a=""; let x=_qaK.get(norm(s));
      if(!x){ for(const w of tmTok(s)){ const C=_qaI.get(w); if(C){ x=C.find(t=>tmEq(t.name,s)); if(x) break; } } }
      if(x) a=x.keys.join(" "); if(_qaC.size>20000) _qaC.clear(); _qaC.set(s,a); }
    if(a) out.push(a); }
  return out; }catch(e){ return fields; } }
function qMatch(q, fields){
  const n=norm(q); if(!n) return true;
  const hay=fields.map(f=>norm(String(f||""))).join(" | ");
  if(hay.includes(n)) return true;
  let qt=qTok(q); if(!qt.length) return false;
  const fa=qAlias(fields); if(fa.length>fields.length&&fa.slice(fields.length).some(a=>a.includes(n))) return true;
  const ft=fa.flatMap(qTok);
  const hit=w=>ft.some(t=>t.startsWith(w)||(w.length>=4&&qSim(w,t)>=.7)||(w.length>=4&&t.length>=4&&(t.includes(w)||w.includes(t)))||(w.length>=4&&qLev(w,t.slice(0,w.length+1))<=(w.length>=7?2:1)));
  if(qt.every(hit)) return true;
  // v151: "Bayer 04", "Mainz 05" gibi yalnız rakamdan oluşan ekler takım adında yoksa yok sayılır (en az bir harfli kelime eşleşmeli)
  const qw=qt.filter(w=>!/^\d+$/.test(w)); return qw.length>0&&qw.length<qt.length&&qw.every(hit);
}
function ccFlag(cc){ cc=String(cc||"").toUpperCase(); if(cc==="GB"||cc==="EN"||cc==="UK") return "🏴"; if(cc==="EU"||cc==="UEFA") return "🇪🇺";
  if(!/^[A-Z]{2}$/.test(cc)) return "⚽"; return String.fromCodePoint(...[...cc].map(c=>127397+c.charCodeAt(0))); }
const IDL_SKIP=/(e-?spor|e-?futbol|e-?soccer|esoccer|efootball|e-?basket|ebasket|sanal|virtual|simul|nba ?2k|cyber)/i;
const IDL={ live:{1:[],2:[]}, byId:{1:{},2:{}}, at:{1:0,2:0}, ok:{1:false,2:false}, busy:{}, lam:{}, sp:1, failed:0,
  async lamLoad(){ try{ const r=await fetch("data/iddaa.json",{cache:"no-cache"}); if(r.ok){ const d=await r.json(); this.lam=d.lam||{}; } }catch(e){} },
  async load(sp, force){
    if(this.busy[sp]) return; if(!force && Date.now()-this.at[sp]<10000) return;
    this.busy[sp]=true;
    try{
      const get=u=>fetch(u,{cache:"no-store"}).then(r=>r.ok?r.json():null).catch(()=>null);
      const [a,b]=await Promise.all([get(`https://statisticsv2.iddaa.com/live-results?sportId=${sp}`), get(`https://sportsbookv2.iddaa.com/sportsbook/events?st=${sp}&type=1&version=0`)]);
      const d=a&&a.data; if(!d) throw new Error("veri yok");
      const comps=d.competitions||{}, sc=d.sc||{}, odds={}, liveSb=new Set();
      for(const e of ((b&&b.data&&b.data.events)||[])){ if(e.s===1) liveSb.add(e.i); odds[e.i]=idlOdds(e,sp); }
      const out=[], by={};
      for(const e of (d.events||[])){
        if(e.phase!==1 && !liveSb.has(e.eventId)) continue;
        const s=sc[String(e.eventId)]||{}, c=comps[String(e.ci)]||{}, H=s.ht||{}, A=s.at||{};
        if(IDL_SKIP.test(c.n||"")||IDL_SKIP.test(e.homeTeam||"")) continue;
        const m={id:e.eventId, sp, ci:e.ci, comp:c.n||"", cc:c.cid||"", h:e.homeTeam, a:e.awayTeam, ts:e.eventDate*1000,
          hs:+H.c||0, as:+A.c||0, h1:H.ht, a1:A.ht, min:s.min, sec:s.sec, t:s.t||Date.now(), st:s.s, got:Date.now(),
          co:[H.co,A.co], yc:[H.yc,A.yc], rc:[+H.rc||0,+A.rc||0], hq:(H.qs||[]).map(q=>q.s), aq:(A.qs||[]).map(q=>q.s), odds:odds[e.eventId]||null};
        out.push(m); by[m.id]=m;
      }
      out.sort((x,y)=>x.ts-y.ts || x.comp.localeCompare(y.comp,"tr") || x.h.localeCompare(y.h,"tr"));
      this.live[sp]=out; this.byId[sp]=by; this.at[sp]=Date.now(); this.ok[sp]=true; this.failed=0;
      idlBadge();
    }catch(e){ this.failed++; }
    finally{ this.busy[sp]=false; }
  }
};
function idlOdds(e, sp){
  const o={}; let ous=[];
  const isLive=e.s===1;
  for(const m of (e.m||[])){
    if(isLive && m.t!==4) continue;     // canlı maçta yalnız canlı pazarlar (t=4); maç öncesi pazarlar eski oranla listede kalabiliyor
    const v={}; (m.o||[]).forEach(x=>{ if(x.odd>1.01) v[x.n]=x.odd; });
    const lock=m.s!==1;
    if(sp===1){
      if(!o.ms && v["1"]&&v["0"]&&v["2"] && (m.st===4||m.st===1)) o.ms={v:[v["1"],v["0"],v["2"]],lock};
      if(!o.ng && m.st===34 && v["1"]&&v["Olmaz"]&&v["2"]) o.ng={v:[v["1"],v["Olmaz"],v["2"]],n:m.sov,lock};
      if(v["Alt"]&&v["Üst"]&&m.sov&&(m.st===14||m.st===101)) ous.push({l:+m.sov,alt:v["Alt"],ust:v["Üst"],lock});
    } else {
      if(!o.ms && v["1"]&&v["2"]&&!v["0"]&&!m.sov) o.ms={v:[v["1"],v["2"]],lock};
      if(v["Alt"]&&v["Üst"]&&m.sov) ous.push({l:+m.sov,alt:v["Alt"],ust:v["Üst"],lock});
    }
  }
  if(ous.length){ if(sp===2){ const mx=Math.max(...ous.map(x=>x.l)); ous=ous.filter(x=>x.l>=.85*mx); }
    o.ou=ous.sort((x,y)=>Math.abs(x.alt-x.ust)-Math.abs(y.alt-y.ust))[0]; }
  return o;
}
// Maç saati: son veri anından bu yana geçen süre eklenir (futbolda saat ileri işler)
function idlSecs(m){
  if(m.min==null) return null;
  let s=m.min*60+(m.sec||0);
  if(m.sp===1 && (m.st===2||m.st===3) && m.sec!=null){ const el=(Date.now()-m.t)/1000; if(el>0&&el<900) s+=el; }
  return s;
}
function idlClockTxt(m){
  if(m.sp===2){ const q=Math.max(m.hq.length,m.aq.length,1); return m.min!=null?`${q}.Ç ${m.min}:${String(m.sec||0).padStart(2,"0")}`:`${q}.Çeyrek`; }
  const s=idlSecs(m);
  if(s==null) return m.h1!=null&&m.st!==2&&m.st!==3?"İY":"Canlı";
  if(m.st!==2&&m.st!==3&&m.min>=45&&m.min<=47) return "Devre arası";
  const mm=Math.floor(s/60), ss=Math.floor(s%60);
  if(m.st===2&&mm>=45) return `45+${mm-44}'`;
  if(mm>=90) return `90+${mm-89}'`;
  return `${mm}:${String(ss).padStart(2,"0")}'`;
}
function poisCdf(k,l){ if(k<0) return 0; let p=Math.exp(-l), c=p; for(let i=1;i<=k;i++){ p*=l/i; c+=p; } return Math.min(1,c); }
// Maç içi tahmin: maç öncesi piyasa gol beklentisi (motor saatlik kaydeder) + kalan süre + skor durumu
function idlPred(m){
  if(m.sp!==1) return null;
  let L=IDL.lam[String(m.id)], src="iddaa";
  if(!L){ const f=FIXTURES.find(x=>x.iid===m.id); if(f){ try{ const p=quickPred({lg:f.lg,h:f.h,a:f.a},f); if(p&&p.lh!=null) L=[p.lh,p.la]; src="model"; }catch(e){} } }
  if(!L){ L=[1.45,1.15]; src="ort"; }
  const s=idlSecs(m), t=s==null?(m.h1!=null?46:30):Math.min(120,s/60);
  const P=fbLive(L[0],L[1],m.hs,m.as,t); if(!P) return null;
  // kırmızı kart: eksik takımın gol beklentisi düşer, rakibinki artar
  const rem=fbRemShare(t,m), d=m.hs-m.as, st=t>=15?1:0, up=Math.exp(.1), dn=Math.exp(-.1);
  let LH=L[0]*rem*(st?(d<0?up:dn):1), LA=L[1]*rem*(st?(d>0?up:dn):1);
  LH*=Math.pow(.72,m.rc[0])*Math.pow(1.25,m.rc[1]); LA*=Math.pow(.72,m.rc[1])*Math.pow(1.25,m.rc[0]);
  const tot=m.hs+m.as, ou=m.odds&&m.odds.ou;
  const line=ou?ou.l:tot+.5, pOver=1-poisCdf(Math.floor(line)-tot, LH+LA);
  return Object.assign(P,{line, pOver, src});
}
function idlPick(m,P){
  if(!P) return null; const od=m.odds||{}, ms=od.ms&&!od.ms.lock?od.ms.v:null, ou=od.ou&&!od.ou.lock?od.ou:null, ng=od.ng&&!od.ng.lock?od.ng.v:null;
  const c=[{k:"1",n:"MS 1",p:P.H,o:ms&&ms[0]},{k:"X",n:"MS X",p:P.D,o:ms&&ms[1]},{k:"2",n:"MS 2",p:P.A,o:ms&&ms[2]},
           {k:"A",n:`${lnF(P.line)} Alt`,p:1-P.pOver,o:ou&&ou.alt},{k:"U",n:`${lnF(P.line)} Üst`,p:P.pOver,o:ou&&ou.ust},
           {k:"G1",n:"Sıradaki gol ev",p:P.nextH,o:ng&&ng[0]},{k:"G0",n:"Başka gol olmaz",p:P.none,o:ng&&ng[1]},{k:"G2",n:"Sıradaki gol dep.",p:P.nextA,o:ng&&ng[2]}];
  c.forEach(x=>x.val=!!(x.o&&x.p*x.o>1.08));
  const best=c.slice().sort((a,b)=>b.p-a.p)[0];
  // v133: ek canlı pazarlar (öneri seçiminde yer almaz; pencereden / KUPO'dan eklenebilir): başka gol olur + ilk yarı 0,5 / 1,5
  const ext=[], H=idlH1(m,P), ok=v=>v>.005&&v<.995;
  if(ok(1-P.none)) ext.push({k:"GG",n:"Başka gol olur",p:1-P.none,o:null});
  if(H){ if(H.g<1&&ok(H.o05)) ext.push({k:"IO05",n:"İY 0,5 Üst",p:H.o05,o:null},{k:"IU05",n:"İY 0,5 Alt",p:1-H.o05,o:null});
    if(H.g<2&&ok(H.o15)) ext.push({k:"IO15",n:"İY 1,5 Üst",p:H.o15,o:null},{k:"IU15",n:"İY 1,5 Alt",p:1-H.o15,o:null}); }
  return {all:c, best, ext, h1:H};
}
// v133 · ilk yarı devam ederken İY gol olasılığı: kalan maç gol beklentisinin (canlı model LH+LA) ilk yarıya düşen payı,
// pay = (kalan pay − ikinci yarı payı) / kalan pay (fbRemShare: uzatma + yoğunluk modeli); Poisson, İY'de şu ana kadarki gol = skor.
function idlH1(m,P){ try{ if(!m||m.sp!==1||!P) return null;
  if(m.st===3||m.st===49) return null;                                   // ikinci yarı / devre arası
  const t=P.t!=null?P.t:(()=>{ const s=idlSecs(m); return s==null?null:s/60; })(); if(t==null) return null;
  if(m.st!==2&&t>=45) return null;                                       // devre bilgisi yoksa 45' sonrası ilk yarı sayılmaz
  const h1=(typeof MODEL!=="undefined"&&MODEL&&MODEL.params&&MODEL.params.h1)||.4428;
  const rem=fbRemShare(t,m), part=Math.max(0,rem-(1-h1)); if(!(rem>0)) return null;
  const tot=(P.LH!=null&&P.LA!=null)?P.LH+P.LA:(1.45+1.15)*rem;          // kalan maç toplam gol beklentisi
  let lam=tot*part/rem; if(m.st===2&&t>=45) lam=Math.max(lam,tot*.004);    // ilk yarı uzatması
  const g=(+m.hs||0)+(+m.as||0), e=Math.exp(-lam);
  const o05=g>=1?1:1-e, o15=g>=2?1:g===1?1-e:1-e*(1+lam);
  return {lam,g,t,o05,o15}; }catch(e){ return null; } }
function lnF(l){ return String(l).replace(".",","); }
function pc9(p){ return Math.min(99,Math.max(1,Math.round(p*100))); }
function idlRow(m){
  const od=m.odds||{}, P=idlPred(m), K=idlPick(m,P), ms=od.ms, ou=od.ou, ng=od.ng;
  // v140: satırdaki yüzdeler gösterilen (kalibre) canlı olasılık — maç penceresi, KUPO ve canlı altın işaretle aynı değer
  const cq=p=>{ try{ return m.sp===1&&typeof liveCal==="function"?Math.min(.99,liveCal(p).p):p; }catch(e){ return p; } };
  const ob=(lab,v,lock,key)=>{ const x=K&&K.all.find(z=>z.k===key), xp=x?cq(x.p):null;
    const cls=[lock?"lk":"", K&&K.best.k===key&&K.best.p>=.6?"pk":"", x&&x.val&&!lock?"val":"", !lock&&x?ptier(xp):""].join(" ");
    return `<span class="${cls}"><u>${!lock&&x&&ptier(xp)==="t3"?"🔥 ":""}${lab}</u>${lock?"🔒":fO(v)}${x&&!lock?`<small>%${pc9(xp)}</small>`:""}</span>`; };
  // yalnız açık olan pazarlar gösterilir (boş kutu yok)
  const B=[];
  if(m.sp===1){
    if(ms) B.push(ob("1",ms.v[0],ms.lock,"1"),ob("X",ms.v[1],ms.lock,"X"),ob("2",ms.v[2],ms.lock,"2"));
    else if(ng) B.push(ob(`${ng.n||""}.gol 1`,ng.v[0],ng.lock,"G1"),ob("Gol yok",ng.v[1],ng.lock,"G0"),ob(`${ng.n||""}.gol 2`,ng.v[2],ng.lock,"G2"));
    if(ou) B.push(ob(lnF(ou.l)+" Alt",ou.alt,ou.lock,"A"),ob(lnF(ou.l)+" Üst",ou.ust,ou.lock,"U"));
  } else {
    if(ms) B.push(ob("1",ms.v[0],ms.lock,"1"),ob("2",ms.v[1],ms.lock,"2"));
    if(ou) B.push(ob(lnF(ou.l)+" A",ou.alt,ou.lock,"A"),ob(lnF(ou.l)+" Ü",ou.ust,ou.lock,"U"));
  }
  const odds=B.length?`<div class="lv-od" style="grid-template-columns:repeat(${B.length},1fr)">${B.join("")}</div>`:"";
  // v141: gol seçenekleri satırda da (maç penceresiyle aynı mOpt + aynı idlPick olasılığı/oranı; dokun → canlı cpToggle yolu)
  let gl="";
  if(m.sp===1&&P&&K){ try{ const mm=idlMM(m), ng=od.ng&&!od.ng.lock?od.ng.v:null, ex=k=>(K.ext||[]).find(x=>x.k===k), gg=ex("GG");
    const O=[], h1=ex("IO05")?["IO05","İY 0,5 Üst"]:ex("IO15")?["IO15","İY 1,5 Üst"]:null; if(gg) O.push(mOpt("GG","Başka gol olur",gg.p,null,mm));
    const n4=gg&&h1, tn=n=>{ const t=shortTeam(n), w=t.split(" ")[0]; return n4&&w.length>=4?w:t; };   // 4 kutuda dar ekran: ilk ad
    O.push(mOpt("G1",(n4?"Sıradaki: ":"Sıradaki gol: ")+tn(m.h),P.nextH,ng&&ng[0],mm),mOpt("G2",tn(m.a),P.nextA,ng&&ng[2],mm));
    if(h1){ const x=ex(h1[0]); O.push(mOpt(h1[0],h1[1],x.p,x.o,mm)); }
    gl=`<div class="lv-gl" data-lvg="${m.id}" style="grid-template-columns:repeat(${O.length},minmax(0,1fr))">${O.join("")}</div>`; }catch(e){ gl=""; } }
  const st=m.sp===1?[m.h1!=null?`İY ${m.h1}-${m.a1}`:"", m.co[0]!=null?`K ${m.co[0]}-${m.co[1]}`:"", m.yc[0]!=null?`🟨 ${m.yc[0]}-${m.yc[1]}`:""].filter(Boolean).join(" · ")
    : (m.hq.length?m.hq.map((q,i)=>`${i+1}Ç ${q}-${m.aq[i]??0}`).join(" "):"");
  let pr="";
  if(P){ const b=K.best, pc=pc9(cq(b.p));
    // v141: en olası seçim etiketi dokunulabilir (pencere ile aynı anahtar/oran; Alt/Üst canlı çizgiyle)
    const bk=b.k==="U"||b.k==="A"?b.k+P.line:b.k, bo=b.o||(b.p>0.005?(1/b.p).toFixed(2):"");
    pr=`<div class="lv-pr">🔮 <b>${esc(P.ft)}</b> <span class="pp">1 %${pc9(cq(P.H))} · X %${pc9(cq(P.D))} · 2 %${pc9(cq(P.A))}</span> <button type="button" class="lv-bp ${pc>=70?"hit":"mid"}${cpHas(idlMM(m),bk)?" sel":""}" data-mk="${esc(bk)}" data-o="${bo}" data-p="${b.p}" aria-label="${esc(b.n)} KUPO'ya ekle / çıkar">${pc>=70?"🎯":"⚖️"} ${esc(b.n)} %${pc}</button>${st?` <small>${esc(st)}</small>`:""}</div>`; }
  else if(m.sp===2){ const f=BK.data&&(BK.data.fixtures||[]).find(x=>x.iid===m.id); const p=f&&bkPredict(f);
    let r=null; if(p) r=bkLivePred({mar:p.mar,sm:p.sm,mh:p.mh,ma:p.ma,L:p.L,pH:p.pH,tot:p.tot},{state:"in",clock:`${Math.max(m.hq.length,1)}th ${m.min||0}:${String(m.sec||0).padStart(2,"0")}`,hs:m.hs,as:m.as});
    if(r){ const pc=pc9(Math.max(r.pH,r.pA)); pr=`<div class="lv-pr">🔮 <b>${r.fh}-${r.fa}</b> <span class="${pc>=70?"hit":"mid"}">${pc>=70?"🎯":"⚖️"} MS ${r.pH>=r.pA?"1":"2"} %${pc}</span>${st?` <small>${esc(st)}</small>`:""}</div>`; }
    else if(st) pr=`<div class="lv-pr"><small>${esc(st)}</small></div>`; }
  const rc=n=>n?`<i class="rc"></i>`.repeat(Math.min(n,3)):"";
  return `<div class="lv-c" data-id="${m.id}">
    <div class="lv-top"><span class="lv-ko">${esc(ist(new Date(m.ts),{hour:"2-digit",minute:"2-digit"}))}</span>
      <span class="lv-tm"><span>${esc(m.h)}${rc(m.rc[0])}</span><span>${esc(m.a)}${rc(m.rc[1])}</span></span>
      <span class="lv-sc"><b>${m.hs}-${m.as}</b><i class="lclk" data-id="${m.id}" data-sp="${m.sp}">${esc(idlClockTxt(m))}</i></span></div>
    ${odds}${gl}${pr}</div>`;
}
function idlMM(m){ return {lg:"i"+m.ci,h:m.h,a:m.a,dt:new Date(m.ts)}; }
// v141: canlı satırdaki gol seçenekleri / en olası etiket → maç penceresindeki ile aynı cpToggle (çoklu canlı tahmin, aynı bildirim)
document.addEventListener("click",e=>{ const b=e.target.closest&&e.target.closest(".lv-gl .mo,.lv-bp"); if(!b) return; const r=b.closest(".lv-c[data-id]"); if(!r) return;
  const m=(IDL.byId[1]||{})[+r.dataset.id]; if(!m) return; e.preventDefault(); e.stopPropagation();
  const mk=b.dataset.mk; if(/^[UA][\d.]+$/.test(mk)) MKT_N[mk]=`${lnF(mk.slice(1))} ${mk[0]==="U"?"Üst":"Alt"}`;
  const mm=idlMM(m); cpToggle(mm,mk,+b.dataset.o,+b.dataset.p); if(typeof paintCoupon==="function") paintCoupon();
  document.querySelectorAll(`.lv-c[data-id="${m.id}"]`).forEach(c=>c.querySelectorAll(".lv-gl .mo,.lv-bp").forEach(x=>x.classList.toggle("sel",cpHas(mm,x.dataset.mk)))); });
const IDLV={ sp:1, sort:(()=>{ try{ return localStorage.getItem("bx-lvsort")||"saat"; }catch(e){ return "saat"; } })() };
function idlListHtml(sp, q){
  let L=IDL.live[sp]||[];
  if(q) L=L.filter(m=>qMatch(q,[m.h,m.a,m.comp]));
  if(!L.length) return `<div class="panel idl-empty"><b>${IDL.ok[sp]?(q?"Aramaya uyan canlı maç yok":"Şu an canlı "+(sp===1?"futbol":"basketbol")+" maçı yok"):(IDL.failed?"Canlı bülten alınamadı, birazdan tekrar denenecek":"Canlı maçlar yükleniyor…")}</b></div>`;
  if(IDLV.sort==="lig") L=L.slice().sort((x,y)=>x.comp.localeCompare(y.comp,"tr")||x.ts-y.ts);
  const G=[]; for(const m of L){ const g=G[G.length-1]; if(g&&g.comp===m.comp) g.items.push(m); else G.push({comp:m.comp,cc:m.cc,items:[m]}); }
  return G.map(g=>`<div class="idl-g${IDLV.shut&&IDLV.shut.has(g.comp)?" shut":""}" data-comp="${esc(g.comp||"")}"><div class="idl-gh"><span>${ccFlag(g.cc)}</span>${esc(g.comp||"Diğer")}<small>${g.items.length}</small></div>${g.items.map(idlRow).join("")}</div>`).join("");
}
function idlBoxHtml(){
  const n1=IDL.live[1].length, n2=IDL.live[2].length;
  return `<div class="idl-bar"><div class="sp" role="group" aria-label="Spor"><button type="button" data-sp="1" aria-pressed="${IDLV.sp===1}">⚽ Futbol (${n1})</button><button type="button" data-sp="2" aria-pressed="${IDLV.sp===2}">🏀 Basketbol (${n2})</button></div>
    <div class="sp" role="group" aria-label="Sıralama"><button type="button" data-so="saat" aria-pressed="${IDLV.sort==="saat"}">Saat</button><button type="button" data-so="lig" aria-pressed="${IDLV.sort==="lig"}">Lig</button></div>
    <span class="idl-up">${IDL.at[IDLV.sp]?"Güncellendi "+ist(new Date(IDL.at[IDLV.sp]),{hour:"2-digit",minute:"2-digit",second:"2-digit"}):""}</span></div>
    <div class="idl-list">${idlListHtml(IDLV.sp)}</div>`;
}
function idlWire(box){
  box.querySelectorAll("[data-sp]").forEach(b=>b.onclick=()=>{ IDLV.sp=+b.dataset.sp; Sound.tap(); buzz(6); idlRenderAll(); IDL.load(IDLV.sp,true).then(idlRenderAll); });
  box.querySelectorAll("[data-so]").forEach(b=>b.onclick=()=>{ IDLV.sort=b.dataset.so; try{ localStorage.setItem("bx-lvsort",IDLV.sort); }catch(e){} Sound.tap(); idlRenderAll(); });
}
function idlCanliVisible(){ const v=$("v-canli"); return v&&!v.hidden&&!document.hidden; }
function idlBultenLive(){ const v=$("v-bulten"); return v&&!v.hidden&&!document.hidden&&BT.f==="live"&&!BT.q; }
function idlRenderAll(){
  // Canlı sekmesi
  const cw=document.querySelector("#v-canli .wrap");
  if(cw){ let box=$("idlBox");
    if(!box){ box=document.createElement("div"); box.id="idlBox"; box.className="idl"; cw.prepend(box); }
    if(idlCanliVisible()||!box.innerHTML){ box.innerHTML=idlBoxHtml(); idlWire(box); }
    const ok=IDL.ok[1]||IDL.ok[2];
    cw.querySelectorAll(":scope > .seg, #liveList, #liveBk").forEach(x=>x.style.display=ok?"none":"");
    const nt=cw.querySelector(":scope > p.note"); if(nt&&ok) nt.textContent="Canlı skor, dakika ve oranlar resmi iddaa bülteninden 10 saniyede bir yenilenir. Tahminler OXXai modelinindir; kesinlik içermez. 18+";
    const sub=$("liveSub"); if(sub&&ok) sub.textContent=`${IDL.live[1].length} futbol · ${IDL.live[2].length} basketbol maçı oynanıyor${IDL.at[IDLV.sp]?" · "+ist(new Date(IDL.at[IDLV.sp]),{hour:"2-digit",minute:"2-digit",second:"2-digit"}):""}`;
  }
  if(idlBultenLive()) renderBulten();
}
function idlBadge(){
  const n=IDL.live[1].length+IDL.live[2].length, b=$("liveBadge"), nb=document.querySelector('nav.tabs button[data-v="canli"]');
  if(b){ b.hidden=!n; b.textContent=n>99?"99+":String(n); }
  if(nb) nb.classList.toggle("nolive",!n);
}
// Bülten "Canlı" çipi: iddaa canlı listesi (futbol)
const _rbIdl=renderBulten;
renderBulten=function(){
  if(BT.f==="live" && !BT.q && (IDL.ok[1]||IDL.failed<3)){
    const list=$("btList"); if(!list) return _rbIdl();
    btDays();
    $("btSub").textContent=`🔴 ${IDL.live[1].length} canlı maç · resmi iddaa bülteni`;
    list.innerHTML=`<div class="idl">${idlListHtml(1)}</div>`;
    if(!IDL.ok[1]) IDL.load(1,true).then(()=>{ if(idlBultenLive()) renderBulten(); });
    return;
  }
  const r=_rbIdl();
  if(BT.q && IDL.ok[1]){ const h=IDL.live[1].filter(m=>qMatch(BT.q,[m.h,m.a,m.comp])); const list=$("btList");
    if(h.length&&list){ const em=list.querySelector(".panel.empty"); if(em) em.remove();
      const sb=$("btSub"); if(sb&&/^0 maç/.test(sb.textContent)) sb.textContent=`${h.length} canlı maç bulundu`;
      list.insertAdjacentHTML("afterbegin",`<div class="idl" style="margin-bottom:12px"><div class="idl-gh" style="border-radius:12px">🔴 Şu an canlı · ${h.length}</div>${idlListHtml(1,BT.q)}</div>`); } }
  return r;
};
// Bültendeki maçlara canlı durum (iddaa) ve lig adları
const _plIdl=Pick.list;
Pick.list=function(){ const L=_plIdl.call(Pick); const by=IDL.byId[1];
  for(const m of L){ const x=m.iid&&by[m.iid]; if(x){ m.live=true; m.hs=x.hs; m.as=x.as; m.clock=idlClockTxt(x); m.detail=""; } }
  return L; };
function idlRegisterLeagues(){
  for(const f of FIXTURES){ if(f.ln && !LEAGUES[f.lg]){ LEAGUES[f.lg]={n:f.ln,g:2.6,idd:true}; FLAG[f.lg]=ccFlag(f.cc); }
    if(f.io && !f._io){ f._io=1; f.oddsAvg=f.odds; f.odds=f.io; if(f.iou){ f.ouAvg=f.ou; f.ou=f.iou; } } }   // bültende Bilyoner ile aynı oranlar
}
const _lfIdl=loadFixtures;
loadFixtures=async function(...a){ const r=await _lfIdl.apply(this,a); idlRegisterLeagues(); try{ if(typeof PL_RESET==="function") PL_RESET(); }catch(e){} return r; };
idlRegisterLeagues();
// Basketbol: iddaa'daki tüm maçlar (Türkiye BSL dahil) + canlı skor
const _bkListIdl=bkList;
bkList=function(){ const D=BK.data; if(!D) return [];
  const base=_bkListIdl(); if(PREFS.bkIddaa===false) return base;
  const ext=(D.fixtures||[]).filter(f=>String(f.lg).startsWith("i")).map(f=>Object.assign({},f,{t:new Date(f.dt)}));
  return base.concat(ext).sort((a,b)=>a.t-b.t); };
const _bkLiveOfIdl=bkLiveOf;
bkLiveOf=function(f){ const x=f.iid&&IDL.byId[2][f.iid];
  if(x) return {state:"in", clock:idlClockTxt(x), hs:x.hs, as:x.as, hq:x.hq, aq:x.aq};
  return _bkLiveOfIdl(f); };
const _bkPredIdl=bkPredict;
bkPredict=function(f){ const D=BK.data, L=D&&D.leagues[f.lg];
  if(L&&L.syn&&D.market){ const w=D.market.w; D.market.w=1; try{ return _bkPredIdl(f); } finally{ D.market.w=w; } }
  return _bkPredIdl(f); };
const _bkLoadIdl=bkLoad;
bkLoad=async function(...a){ const d=await _bkLoadIdl.apply(this,a); try{ for(const [lg,L] of Object.entries((BK.data||{}).leagues||{})) if(L.syn) BK_FLAG[lg]=ccFlag(L.cc); }catch(e){} return d; };
// Saniye saniye maç saati
setInterval(()=>{ if(document.hidden) return;
  document.querySelectorAll(".lclk").forEach(el=>{ const m=IDL.byId[+el.dataset.sp][+el.dataset.id]; if(m) el.textContent=idlClockTxt(m); }); },1000);
// Yenileme: Canlı sekmesi veya bülten canlı filtresi açıkken 10 sn'de bir; arka planda rozet için 60 sn'de bir
setInterval(()=>{ if(document.hidden) return;
  if(idlCanliVisible()) IDL.load(IDLV.sp).then(idlRenderAll);
  else if(idlBultenLive()) IDL.load(1).then(()=>{ if(idlBultenLive()) renderBulten(); });
  else if(!$("v-basket").hidden && BK.f==="live") IDL.load(2).then(()=>{ if(!$("v-basket").hidden) renderBasket(); }); },10000);
setInterval(()=>{ if(!document.hidden) Promise.all([IDL.load(1),IDL.load(2)]); },60000);
document.querySelector('nav.tabs button[data-v="canli"]').addEventListener("click",()=>{ idlRenderAll(); Promise.all([IDL.load(1,true),IDL.load(2,true)]).then(idlRenderAll); });
setTimeout(()=>{ IDL.lamLoad(); Promise.all([IDL.load(1),IDL.load(2)]).then(()=>{ idlRenderAll(); if(!$("v-bulten").hidden) renderBulten(); }); },1500);
setInterval(()=>IDL.lamLoad(),30*60e3);

// =====================================================================
// OXXai v26: iddaa düzeninde tam bülten — maç saatine göre sıralı, eksiksiz, lig başlıklı,
// her maç takibe alınabilir (yıldız): takip edilen maç canlıya geçince gol uyarısı gelir.
// =====================================================================
const FOLLOW=new Set((()=>{ try{ return JSON.parse(localStorage.getItem("bx-follow")||"[]"); }catch(e){ return []; } })());
function saveFollow(){ try{ localStorage.setItem("bx-follow",JSON.stringify([...FOLLOW].slice(-300))); }catch(e){} }
function fkey(m){ return m.iid?"i"+m.iid:(m.sp?"i"+m.id:cpKey(m)); }
function starBtn(k){ const on=FOLLOW.has(k); return `<button type="button" class="ib-st" data-fk="${esc(k)}" aria-pressed="${on}" aria-label="${on?"Takipten çıkar":"Takibe al"}">${on?"★":"☆"}</button>`; }
document.addEventListener("click",e=>{ const b=e.target.closest(".ib-st"); if(!b) return; e.stopPropagation(); e.preventDefault();
  const k=b.dataset.fk; const on=!FOLLOW.has(k); if(on) FOLLOW.add(k); else FOLLOW.delete(k); saveFollow();
  document.querySelectorAll(`.ib-st[data-fk="${CSS.escape(k)}"]`).forEach(x=>{ x.setAttribute("aria-pressed",on); x.textContent=on?"★":"☆"; });
  buzz(on?[10,30,10]:8); Sound.tap(); toast(on?"Takibe alındı · gol olunca haber veririm":"Takipten çıkarıldı"); },true);
// Canlı satırlarına da yıldız
const _idlRowF=idlRow;
idlRow=function(m){ return _idlRowF(m).replace('<div class="lv-top"><span class="lv-ko">',`<div class="lv-top">${starBtn("i"+m.id)}<span class="lv-ko">`); };
// Takip edilen canlı maçta gol uyarısı
const IDL_LAST={};
const _idlLoadF=IDL.load.bind(IDL);
IDL.load=async function(sp,force){ await _idlLoadF(sp,force);
  for(const m of (this.live[sp]||[])){ const k="i"+m.id, prev=IDL_LAST[k], now=[m.hs,m.as]; IDL_LAST[k]=now;
    if(!prev||!FOLLOW.has(k)||sp!==1) continue;
    const e={id:k,h:m.h,a:m.a,hs:m.hs,as:m.as,hl:"",al:"",hid:"h",aid:"a",goals:[]};
    if(now[0]>prev[0]) Goal.show(e,"h",{takip:true}); else if(now[1]>prev[1]) Goal.show(e,"a",{takip:true}); } };
setInterval(()=>{ if(document.hidden) return; const any=IDL.live[1].some(m=>FOLLOW.has("i"+m.id)); if(any&&!idlCanliVisible()&&!idlBultenLive()) IDL.load(1); },15000);

const IB={rows:[], i:0, lastLg:null, obs:null};
// v36: Her maçta tek öneri — en yüksek kazanma olasılıklı seçenek (MS 1/X/2, 2,5 Alt/Üst; iddaa oranı ≥1,15),
// olasılık motorun geçmiş maçlardan öğrendiği öneri kalibrasyonuyla düzeltilir (geçmişte bu güvendeki önerilerin gerçek tutma oranı).
function recCal(pp){ const B=MODEL&&MODEL.oneri&&MODEL.oneri.dogrulama&&MODEL.oneri.dogrulama.kabul&&MODEL.oneri.bins; if(!B) return {p:pp};
  for(const [lo,hi,n,h] of B) if(pp>=lo&&pp<hi&&n&&h!=null) return {p:(h*n+pp*50)/(n+50), n, h};
  return {p:pp}; }
function recOf(P, f){
  if(!P) return null; const o=f&&f.odds, ou=f&&f.ou;
  // Robot konseyi kanıtlanıp devreye girdiyse (motor fixtures.json'a ekler) onun olasılıkları kullanılır
  if(f&&f.kp&&f.kp.length===3) P=Object.assign({},P,{H:f.kp[0],D:f.kp[1],A:f.kp[2]});
  if(f&&f.ko!=null) P=Object.assign({},P,{o25:f.ko});
  const c=[{k:"1",n:"MS 1",p:P.H,o:o&&o[0]},{k:"X",n:"MS X",p:P.D,o:o&&o[1]},{k:"2",n:"MS 2",p:P.A,o:o&&o[2]},
           {k:"U",n:"2,5 Üst",p:P.o25,o:ou&&ou[0]},{k:"A",n:"2,5 Alt",p:1-P.o25,o:ou&&ou[1]}].filter(x=>x.p!=null&&!isNaN(x.p));
  // en olası seçenek önerilir (toplayıcı ve arşivle aynı kural). Oranı açık seçenekler önceliklidir; favorinin oranı düşükse öneri yine favoridir.
  const hasOdds=c.some(x=>x.o); const ok=hasOdds?c.filter(x=>x.o):c;
  const b=(ok.length?ok:c).sort((a,b)=>b.p-a.p)[0]; if(!b) return null;
  const C=recCal(b.p);
  // 📊 Analist botunun doğrulanmış lig güven katsayısı (kilitli öneri arşivinden)
  const comp=f&&(f.cn||f.ln), AF=(typeof ANALYST!=="undefined"&&ANALYST&&ANALYST.kabul&&comp)?(ANALYST.ligler||{})[comp]:null;
  if(AF&&AF.k) C.p=Math.min(.97,Math.max(.03,C.p*AF.k));
  const tier=C.p>=.70?"g":C.p>=.58?"m":"w";
  return Object.assign({},b,{cp:C.p, cn:C.n, ch:C.h, tier, label:tier==="g"?"Güçlü tahmin":tier==="m"?"Tahmin":"Pas"});
}
function recLine(R, extra){ if(!R) return "";
  // Yanılma payını düşürmek için pas geçme: güven %58'in altındaysa öneri verilmez, yalnız en olası seçenek bilgi olarak gösterilir
  if(R.tier==="w") return `<div class="rec rec-w"><span class="rec-ic">⏸️</span><span class="rec-t">Pas · net tahmin yok</span><small>en olası ${esc(R.n)} %${pc9(R.cp)}${extra?" · "+extra:""}</small></div>`;
  return `<div class="rec rec-${R.tier}"><span class="rec-ic">${R.tier==="g"?"✅":R.tier==="m"?"👍":"⚠️"}</span><span class="rec-t">${R.label}: <b>${esc(R.n)}</b></span><span class="rec-p">%${pc9(R.cp)}</span>${R.o?`<span class="rec-o">oran ${fO(R.o)}</span>`:""}${extra?`<small>${extra}</small>`:""}</div>`; }
function ptier(pr){ return pr==null?"":pr>=.7?"t3":pr>=.55?"t2":""; }
function ibRow(x){
  const {m,f,p}=x, o=f&&f.odds?f.odds:null, ou=f&&f.ou?f.ou:null, k=fkey(m);
  const pq=p&&p.pm?{H:p.pm[0],D:p.pm[1],A:p.pm[2],o25:p.o25m}:p?{H:p.p[0],D:p.p[1],A:p.p[2],o25:p.o25}:null;   // oranla birleşmiş olasılık (maç sayfasıyla aynı)
  const R=pq?recOf(pq,f):null; x.rec=R;
  const ob=(lab,v,pr,key)=>{ if(!v) return `<span class="na"><u>${lab}</u>–</span>`;
    const isR=R&&R.k===key&&R.tier!=="w"; const inCp=CP.items.some(c=>c.k===cpKey(m)&&c.mk===key);
    return `<span role="button" tabindex="0" data-mk="${key}" data-o="${v}" data-p="${pr==null?"":pr}" class="${isR?"rk rk-"+R.tier:""} ${inCp?"sel":""}"><u>${isR?"✓ ":""}${lab}</u>${fO(v)}</span>`; };
  const mbs=f&&f.mbs?`<span class="ib-mbs" title="Minimum seçim sayısı (MBS)">${f.mbs}</span>`:"";
  const t=m.started?"Başladı":((BT.q||BT.f==="fav")&&istDay(m.dt)!==istDay(new Date())?ist(m.dt,{day:"numeric",month:"short"})+" ":"")+ist(m.dt,{hour:"2-digit",minute:"2-digit"});
  return `<div class="ib-r" data-i="${x.idx}"><div class="ib-top">${starBtn(k)}<span class="ib-t">${esc(t)}</span>${mbs}<span class="ib-tm">${esc(m.h)} - ${esc(m.a)}</span></div>
    <div class="ib-od">${ob("MS 1",o&&o[0],p&&p.p[0],"1")}${ob("MS X",o&&o[1],p&&p.p[1],"X")}${ob("MS 2",o&&o[2],p&&p.p[2],"2")}${ob("2,5 Alt",ou&&ou[1],p&&1-p.o25,"A")}${ob("2,5 Üst",ou&&ou[0],p&&p.o25,"U")}</div>
    ${R?recLine(R,`skor ${esc(p.ft)}`):""}</div>`;
}
function ibChunk(box){
  const end=Math.min(IB.rows.length, IB.i+120); let h="";
  for(; IB.i<end; IB.i++){ const x=IB.rows[IB.i]; x.idx=IB.i;
    if(x.m.lg!==IB.lastLg){ IB.lastLg=x.m.lg; const n=IB.rows.filter(y=>y.m.lg===x.m.lg).length;
      h+=`<div class="ib-h"><span>${FLAG[x.m.lg]||"⚽"}</span>${esc(LEAGUES[x.m.lg]?LEAGUES[x.m.lg].n:x.m.lg)}</div>`; }
    h+=ibRow(x); }
  const s=box.querySelector(".ib-more"); if(s) s.remove();
  box.insertAdjacentHTML("beforeend", h+(IB.i<IB.rows.length?`<div class="ib-more">Devamı yükleniyor… (${IB.rows.length-IB.i} maç daha)</div>`:""));
  const more=box.querySelector(".ib-more"); if(more&&IB.obs) IB.obs.observe(more);
}
const _rbIB=renderBulten;
renderBulten=function(){
  if(FIXTURES.length!==IB.nfx){ IB.nfx=FIXTURES.length; idlRegisterLeagues(); }
  if(TL.get()!=="saat" || (BT.f==="live"&&!BT.q)) return _rbIB();
  const list=$("btList"); if(!list) return _rbIB();
  btDays();
  const now=Date.now(), today=istDay(new Date());
  let L=Pick.list();
  const favOk=m=>FOLLOW.has(fkey(m))||FAVT.has(bestTeamName(m.h))||FAVT.has(bestTeamName(m.a));
  if(BT.q) L=L.filter(m=>qMatch(BT.q,[m.h,m.a,(LEAGUES[m.lg]||{n:""}).n]));
  else if(BT.f==="fav") L=L.filter(favOk);
  else L=L.filter(m=>istDay(m.dt)===BT.day);
  if(BT.f==="top") L=L.filter(m=>TOPL.includes(m.lg));
  IB.dayList=L.filter(m=>!m.live && m.dt.getTime()>now-5*60e3);
  if(BT.lg) L=L.filter(m=>m.lg===BT.lg);
  L=L.filter(m=>!m.live && m.dt.getTime()>now-5*60e3);               // iddaa gibi: başlamış maçlar bültenden düşer, canlıda görünür
  L.sort((a,b)=>(a.dt-b.dt)||((TOPL.indexOf(a.lg)+99)%99-(TOPL.indexOf(b.lg)+99)%99)||String(a.lg).localeCompare(String(b.lg))||a.h.localeCompare(b.h,"tr"));
  let R=L.map(m=>{ const f=m.src==="fx"?FIXTURES.find(x=>x.lg===m.lg&&x.h===m.h&&x.a===m.a):fxOdds(m); const p=quickPred(m,f);
    if(p){ const c=[["1",p.p[0]],["X",p.p[1]],["2",p.p[2]]].sort((a,b)=>b[1]-a[1])[0]; p.best=p.best||{n:"MS "+c[0],p:c[1]}; p.best.k=p.best.k||(/MS 1|^1$/.test(p.best.n)?"1":/MS X|^X$/.test(p.best.n)?"X":/MS 2|^2$/.test(p.best.n)?"2":/2[.,]5 Alt|Alt 2[.,]5/.test(p.best.n)?"A":/2[.,]5 Üst|Üst 2[.,]5/.test(p.best.n)?"U":""); }
    return {m,f,p}; });
  if(BT.f==="value") R=R.filter(x=>x.f&&x.f.odds&&x.p&&x.p.p.some((pp,i)=>pp*x.f.odds[i]>1.10));
  if(BT.f==="sure") R=R.filter(x=>x.p&&Math.max(...x.p.p)>=.6);
  // Canlı maçlar (bugün): iddaa canlı listesinden, en üstte
  let lv=[];
  if(IDL.ok[1] && (BT.day===today||BT.q||BT.f==="fav")){
    lv=IDL.live[1].filter(m=>BT.q?qMatch(BT.q,[m.h,m.a,m.comp]):BT.f==="fav"?FOLLOW.has("i"+m.id):BT.f==="top"?false:true); }
  $("btSub").textContent=`${R.length} maç${lv.length?` · 🔴 ${lv.length} canlı`:""}${BT.lg?" · "+((LEAGUES[BT.lg]||{n:""}).n):""}`;
  if(!R.length && !lv.length){ list.innerHTML=`<div class="panel empty"><b>${Pick.loaded||FIXTURES.length?(BT.f==="fav"?"Takip ettiğin maç yok":"Bu seçimde maç yok"):"Bülten yükleniyor…"}</b>${BT.f==="fav"?"Maçların yanındaki ☆ ile takibe al; gol olunca haber veririm.":"Başka bir gün veya filtre seç."}</div>`; return; }
  const lvHtml=lv.length?`<div class="idl" style="margin-bottom:12px"><button type="button" id="ibAllLive" class="idl-gh" style="border-radius:12px;width:100%;background:linear-gradient(135deg,#1FBF5B,#14984A)">🔴 Şu an ${lv.length} maç canlı oynanıyor<small style="color:#fff">Canlı ›</small></button>${
    (()=>{ const G=[]; for(const m of lv){ const g=G[G.length-1]; if(g&&g.comp===m.comp) g.items.push(m); else G.push({comp:m.comp,cc:m.cc,items:[m]}); }
      const top=BT.q||BT.f==="fav"?G:[]; return top.map(g=>`<div class="idl-g"><div class="idl-gh"><span>${ccFlag(g.cc)}</span>${esc(g.comp)}<small>${g.items.length}</small></div>${g.items.map(idlRow).join("")}</div>`).join("")+""; })()}</div>`:"";
  const nowL=BT.day===today&&!BT.q?`<div class="ib-now">⏱ Şu an ${ist(new Date(),{hour:"2-digit",minute:"2-digit"})} · sıradaki maçlar</div>`:"";
  const legend=`<div class="pleg"><span><i class="lg3"></i>✅ Güçlü tahmin %70+</span><span><i class="lg2"></i>👍 Tahmin %58+</span><span>⏸️ Pas (net öneri yok)</span></div>`;
  list.innerHTML=lvHtml+(R.length?legend+`<div class="ib">${nowL}</div>`:"");
  const allL=$("ibAllLive"); if(allL) allL.onclick=()=>document.querySelector('nav.tabs button[data-v="canli"]').click();
  const sig=[BT.day,BT.f,BT.q].join("|"), keep=IB.sig===sig?IB.i:0; IB.sig=sig;
  IB.rows=R; IB.i=0; IB.lastLg=null;
  const box=list.querySelector(".ib"); if(!box) return;
  if(IB.obs) IB.obs.disconnect();
  IB.obs="IntersectionObserver" in window?new IntersectionObserver(es=>{ if(es.some(e=>e.isIntersecting)) ibChunk(box); },{rootMargin:"600px"}):null;
  ibChunk(box); while(IB.i<IB.rows.length && (IB.i<keep || !IB.obs)) ibChunk(box);   // dakikalık tazelemede kaydırma yeri korunur
  box.onclick=e=>{ const r=e.target.closest(".ib-r"); if(!r||e.target.closest(".ib-st")) return; const x=IB.rows[+r.dataset.i]; if(!x) return;
    const ob=e.target.closest(".ib-od span[data-mk]");
    if(ob){ const mk=ob.dataset.mk, pr=ob.dataset.p===""?null:+ob.dataset.p; cpToggle(x.m,mk,+ob.dataset.o,pr);
      r.querySelectorAll(".ib-od span[data-mk]").forEach(z=>z.classList.toggle("sel",CP.items.some(c=>c.k===cpKey(x.m)&&c.mk===z.dataset.mk)));
      if(typeof paintCoupon==="function") paintCoupon(); return; }
    buzz(8); openMatch(x.m); };
};

// =====================================================================
// OXXai v27: Maç detayında tarih, saat, lig, MBS ve iddaa oranları (bültenden seçilen maç)
// =====================================================================
let PICKED=null;
const _pickV27=pickMatch;
pickMatch=function(m){
  const f=m.src==="fx"?FIXTURES.find(x=>x.lg===m.lg&&x.h===m.h&&x.a===m.a):(typeof fxOdds==="function"?fxOdds(m):null);
  PICKED={m, f, h:bestTeamName(m.h), a:bestTeamName(m.a)};
  _pickV27(m);
  // iddaa oranlarını forma işle (tahmin piyasa bilgisiyle birleşir)
  if(f&&f.odds){ const set=(id,v)=>{ if(v){ $(id).value=(+v).toFixed(2); $(id).dataset.auto="1"; } };
    set("o1",f.odds[0]); set("ox",f.odds[1]); set("o2",f.odds[2]); if(f.ou){ set("oo",f.ou[0]); set("ou",f.ou[1]); } }
};
function matchInfoHtml(inp){
  let dt=null, lg="", mbs=null, f=null, live=null;
  if(PICKED && PICKED.h===inp.home && PICKED.a===inp.away){ dt=PICKED.m.dt; lg=LEAGUES[PICKED.m.lg]?LEAGUES[PICKED.m.lg].n:""; f=PICKED.f; mbs=f&&f.mbs; live=PICKED.m.live?PICKED.m:null; }
  else if(inp.date){ dt=new Date(inp.date+"T12:00:00+03:00"); lg=inp.league||""; }
  if(!dt) return "";
  const day=ist(dt,{weekday:"long",day:"numeric",month:"long",year:"numeric"});
  const tm=PICKED&&PICKED.h===inp.home?ist(dt,{hour:"2-digit",minute:"2-digit"}):"";
  const left=dt-Date.now(); const rel=left>0&&left<48*3600e3?(left<3600e3?`${Math.round(left/60e3)} dk sonra`:`${Math.floor(left/3600e3)} sa ${Math.round(left%3600e3/60e3)} dk sonra`):"";
  const o=f&&f.odds;
  return `<div class="mi"><div class="mi-r"><span>📅 <b>${esc(day)}</b></span>${tm?`<span>⏰ <b>${esc(tm)}</b>${rel?` <small>(${esc(rel)})</small>`:""}</span>`:""}</div>
    <div class="mi-r">${lg?`<span>${FLAG[PICKED&&PICKED.m.lg]||"🏆"} ${esc(lg)}</span>`:""}${mbs?`<span class="ib-mbs" title="MBS">${mbs}</span><small>MBS</small>`:""}${live?`<span class="mi-live">🔴 Canlı ${esc(live.clock||"")} · ${live.hs??0}-${live.as??0}</span>`:""}</div>
    ${o?`<div class="mi-r mi-o"><span>iddaa: <b>1</b> ${fO(o[0])} · <b>X</b> ${fO(o[1])} · <b>2</b> ${fO(o[2])}${f.ou?` · <b>2,5 Ü</b> ${fO(f.ou[0])} · <b>A</b> ${fO(f.ou[1])}`:""}</span></div>`:""}</div>`;
}
const _rpV27=renderPrediction;
renderPrediction=function(inp,r){ _rpV27(inp,r);
  try{ const b=document.querySelector("#out .board"); if(!b||b.querySelector(".mi")) return; const t=b.querySelector(".teamsline");
    const h=matchInfoHtml(inp); if(h&&t) t.insertAdjacentHTML("afterend",h); }catch(e){} };

// =====================================================================
// OXXai v28: iddaa gibi lig seçimi (o günün ligleri, maç sayılarıyla) + oranlara dokununca KUPO'ya ekleme
// =====================================================================
(function(){ const c=$("btChips"); if(!c||$("btLgChip")) return;
  const b=document.createElement("button"); b.type="button"; b.id="btLgChip"; b.setAttribute("aria-pressed","false"); b.textContent="Lig seç";
  c.insertBefore(b, c.children[1]||null);
  const paint=()=>{ b.textContent=BT.lg?`${(LEAGUES[BT.lg]||{n:BT.lg}).n} ✕`:BT.f==="top"?"Büyük ligler ✕":"Lig"; b.setAttribute("aria-pressed",!!BT.lg||BT.f==="top"); };
  window.lgChipPaint=paint;
  b.onclick=e=>{ e.stopPropagation(); Sound.tap();
    if(BT.lg||BT.f==="top"){ BT.lg=null; if(BT.f==="top"){ BT.f="all"; $("btChips").querySelectorAll("button[data-f]").forEach(z=>z.setAttribute("aria-pressed",z.dataset.f==="all")); } paint(); renderBulten(); return; }
    // tüm yaklaşan maçların ligleri (bugün + ileriki günler), o günkü maç sayısı önde
    const now=Date.now(), all=Pick.list().filter(m=>!m.live&&m.dt.getTime()>now-5*60e3), cnt={}, dayCnt={};
    all.forEach(m=>{ cnt[m.lg]=(cnt[m.lg]||0)+1; if(istDay(m.dt)===BT.day) dayCnt[m.lg]=(dayCnt[m.lg]||0)+1; });
    const lgs=Object.keys(cnt).sort((a,b)=>(!!dayCnt[b]-!!dayCnt[a])||((TOPL.indexOf(a)+99)%99)-((TOPL.indexOf(b)+99)%99)||(LEAGUES[a]||{n:a}).n.localeCompare((LEAGUES[b]||{n:b}).n,"tr"));
    const sh=$("sheet");
    sh.innerHTML=`<div class="box" role="dialog" aria-modal="true" aria-label="Lig seç"><div class="grab"></div><div class="pk-h"><h2>Lig seç · ${lgs.length} lig</h2><button class="ch-x" type="button" id="lgX" aria-label="Kapat">✕</button></div>
      <input id="lgQ" type="search" placeholder="Lig ara" autocomplete="off"><div class="lgpick"><button type="button" id="lgTop" class="lg-top">⭐ Büyük ligler<small>Avrupa'nın büyük ligleri, kupalar ve Süper Lig</small></button></div><div class="lgpick" id="lgList"></div></div>`;
    const draw=q=>{ $("lgList").innerHTML=lgs.filter(l=>!q||qMatch(q,[(LEAGUES[l]||{n:l}).n])).map(l=>`<button type="button" data-l="${esc(l)}">${FLAG[l]||"⚽"} ${esc((LEAGUES[l]||{n:l}).n)}<small>${dayCnt[l]?`bugün ${dayCnt[l]} · `:""}${cnt[l]} maç</small></button>`).join("")||`<p class="note">Lig bulunamadı</p>`;
      $("lgList").querySelectorAll("button").forEach(x=>x.onclick=()=>{ BT.lg=x.dataset.l; close(); paint();
        // filtreleri sıfırla, seçilen ligin maçı bu gün yoksa ilk maç gününe geç
        BT.f="all"; BT.q=""; const qb=$("btQBox"); if(qb){ qb.hidden=true; $("btQ").value=""; }
        $("btChips").querySelectorAll("button[data-f]").forEach(z=>z.setAttribute("aria-pressed",z.dataset.f==="all"));
        if(!dayCnt[BT.lg]){ const d=all.filter(m=>m.lg===BT.lg).map(m=>istDay(m.dt)).sort()[0]; if(d) BT.day=d; } if(TL.get()!=="saat"){ TL.set("saat"); document.querySelectorAll(".sortsw button").forEach(z=>z.setAttribute("aria-pressed",z.dataset.s==="saat")); } renderBulten(); window.scrollTo({top:0}); }); };
    const close=()=>{ sh.hidden=true; sh.innerHTML=""; };
    sh.hidden=false; draw(""); $("lgX").onclick=close;
    $("lgTop").onclick=()=>{ close(); BT.lg=null; BT.f="top"; $("btChips").querySelectorAll("button[data-f]").forEach(z=>z.setAttribute("aria-pressed",z.dataset.f==="top")); paint(); renderBulten(); window.scrollTo({top:0}); }; sh.onclick=ev=>{ if(ev.target===sh) close(); };
    $("lgQ").oninput=ev=>draw(ev.target.value.trim()); };
  // gün değişince lig seçimi korunur; seçili lig o gün yoksa liste boş görünür, çipten kaldırılabilir
})();

// =====================================================================
// OXXai v29: Kompakt üst bölüm — spor seçimi, ara, sıralama ve güncelle tek satırda;
// maç sayısı, model yaşı ve saat tek bilgi satırında; gün ve filtreler ince; başlık alanı kaydırırken yukarıda kalır
// =====================================================================
(function compactHeads(){
  const IC_S='<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>';
  const IC_R='<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>';
  const sortIc=()=>TL.get()==="saat"?'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>':'<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h10M4 18h6"/></svg>';
  const mk=(sec, subId, searchId)=>{
    const h=document.querySelector(sec+" .bt-head"); if(!h||h.classList.contains("cmp")) return;
    h.classList.add("cmp");
    const row=document.createElement("div"); row.className="tb-row";
    const sw=h.querySelector(".sport-sw"); if(sw) row.appendChild(sw);
    const bS=document.createElement("button"); bS.type="button"; bS.className="tb-ic"; bS.setAttribute("aria-label","Ara"); bS.innerHTML=IC_S;
    bS.onclick=()=>{ $(searchId).click(); };
    const bO=document.createElement("button"); bO.type="button"; bO.className="tb-ic tb-sort"; bO.setAttribute("aria-label","Sıralama: saate / lige göre"); bO.innerHTML=sortIc();
    bO.onclick=()=>{ const nx=TL.get()==="saat"?"lig":"saat"; const t=h.querySelector(`.sortsw button[data-s="${nx}"]`); if(t) t.click(); else { TL.set(nx); renderBulten(); }
      document.querySelectorAll(".tb-sort").forEach(x=>x.innerHTML=sortIc()); toast(nx==="saat"?"🕒 Maç saatine göre sıralandı":"🏆 Lige göre gruplandı"); };
    const bR=document.createElement("button"); bR.type="button"; bR.className="tb-ic upd-go"; bR.setAttribute("aria-label","Verileri güncelle"); bR.innerHTML=IC_R;
    bR.onclick=()=>doRefresh();
    row.append(bS,bO,bR);
    h.prepend(row);
    const meta=document.createElement("div"); meta.className="tb-meta";
    const sub=$(subId); if(sub){ sub.classList.add("sub"); meta.appendChild(sub); }
    const age=document.createElement("span"); age.className="tb-age"; meta.appendChild(age);
    const ck=document.createElement("span"); ck.className="clkv"; meta.appendChild(ck);
    row.after(meta);
  };
  mk("#v-bulten","btSub","btSearchBtn");
  mk("#v-basket","bkSub","bkSearchBtn");
  // bülten başlığında spor anahtarı yoksa (ilk açılış) sonradan eklendiğinde araç satırına taşı
  const fix=()=>document.querySelectorAll(".bt-head.cmp").forEach(h=>{ const sw=h.querySelector(":scope > .sport-sw"); const row=h.querySelector(".tb-row"); if(sw&&row) row.prepend(sw); });
  setTimeout(fix,0); setTimeout(fix,800);
  const _sS=showSport; showSport=function(s){ const r=_sS.apply(this,arguments); fix(); return r; };
  // model yaşı bilgi satırında
  const _pu=paintUpd; paintUpd=function(){ _pu(); const ma=modelAge(); document.querySelectorAll(".tb-age").forEach(a=>a.textContent=ma!=null?"· model "+agoTxt(ma):""); };
  paintUpd();
})();

// =====================================================================
// OXXai v30: Arama kutusunda "Ara" düğmesi (Enter ile de çalışır): sonuçları hemen getirir, klavyeyi kapatır
// =====================================================================
[["btQBox","btQ","bt"],["bkQBox","bkQ","bk"]].forEach(([boxId,inId,k])=>{
  const box=$(boxId), inp=$(inId); if(!box||!inp||box.querySelector(".q-go")) return;
  const go=document.createElement("button"); go.type="button"; go.className="q-go"; go.disabled=true;
  go.innerHTML='<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>Ara';
  inp.after(go);
  const run=()=>{ const q=inp.value.trim(); if(!q){ inp.focus(); return; }
    if(k==="bt"){ BT.q=q; renderBulten(); } else { BK.q=q; renderBasket(); }
    inp.blur(); buzz(8); Sound.tap();
    const list=$(k==="bt"?"btList":"bkList"); if(list){ const y=list.getBoundingClientRect().top+window.scrollY-200; window.scrollTo({top:Math.max(0,y),behavior:"smooth"}); }
    const n=k==="bt"?$("btList").querySelectorAll(".ib-r,.br,.lv-c").length:$("bkList").querySelectorAll(".bk-row").length;
    toast(n?`"${q}" için ${n} maç bulundu`:`"${q}" için maç bulunamadı · yazımı kontrol et`); };
  go.onclick=run;
  inp.addEventListener("input",()=>{ go.disabled=!inp.value.trim(); });
  inp.addEventListener("keydown",e=>{ if(e.key==="Enter"){ e.preventDefault(); run(); } });
  inp.setAttribute("enterkeyhint","search");
});

// =====================================================================
// OXXai v32: Maç sayfası (iddaa/Bilyoner düzeni) — tek dokunuşla maçın her şeyi:
// başlık (lig, tarih, saat, MBS, canlı skor), sekmeler: Tahmin · Oranlar (tüm pazarlar, KUPO'ya ekle) · Form.
// Kupon: tutar, olası kazanç ve MBS kuralı kontrolü.
// =====================================================================
Object.assign(MKT_N,{"1X":"Çifte şans 1X","12":"Çifte şans 12","X2":"Çifte şans X2","O15":"1,5 Üst","U15":"1,5 Alt","O35":"3,5 Üst","U35":"3,5 Alt",
  "KGV":"KG Var","KGY":"KG Yok","IY1":"İY 1","IYX":"İY X","IY2":"İY 2","IO05":"İY 0,5 Üst","IU05":"İY 0,5 Alt","IO15":"İY 1,5 Üst","IU15":"İY 1,5 Alt"});
function fullPred(m,f){
  const home=bestTeamName(m.h), away=bestTeamName(m.a), F1=formFor(home), F2=formFor(away);
  const odds=f&&f.odds?{o1:f.odds[0],ox:f.odds[1],o2:f.odds[2],oo:f.ou?f.ou[0]:null,ou:f.ou?f.ou[1]:null}:{};
  const inp={home, away, leagueKey:m.lg, league:(LEAGUES[m.lg]||{n:""}).n, leagueAvg:(LEAGUES[m.lg]||{g:2.7}).g, date:istDay(m.dt||new Date()),
    hForm:F1?F1.list.map(x=>x.s.split("-").map(Number)):[], aForm:F2?F2.list.map(x=>x.s.split("-").map(Number)):[],
    h:{ma:0,md:0,gk:false,mo:0,fa:false}, a:{ma:0,md:0,gk:false,mo:0,fa:false}, odds};
  try{ return {inp, r:predict(inp), F1, F2}; }catch(e){ return null; }
}
const fair=p=>p>0.005?fO(1/p):"–";
function mOpt(key,name,p,o,m){
  const inCp=cpHas(m,key), val=o&&p*o>1.08, t=ptier(p);
  return `<button type="button" class="mo ${inCp?"sel":""} ${val?"val":""} ${t}" data-mk="${key}" data-o="${o||(p>0.005?(1/p).toFixed(2):"")}" data-p="${p}" ${o?"":'data-fair="1"'}>
    <span class="mo-n">${t==="t3"?"🔥 ":""}${esc(name)}</span><b>${o?fO(o):fair(p)}</b><small>%${pc9(p)}${o?"":" · adil"}</small></button>`;
}
function mGroup(title,opts,cols){ return `<div class="mg"><h4>${esc(title)}</h4><div class="mg-o" style="grid-template-columns:repeat(${cols||opts.length},1fr)">${opts.join("")}</div></div>`; }
const MS={m:null,f:null,tab:"tahmin",live:null};
function openMatch(m, tab){
  const f=m.src==="fx"?FIXTURES.find(x=>x.lg===m.lg&&x.h===m.h&&x.a===m.a):(m.sp?FIXTURES.find(x=>x.iid===m.id):fxOdds(m));
  MS.m=m; MS.f=f; MS.tab=tab||"tahmin"; MS.live=m.sp?m:(m.iid&&IDL.byId[1][m.iid])||null;
  let el=$("msheet"); if(!el){ el=document.createElement("div"); el.id="msheet"; el.className="msheet"; document.body.appendChild(el); }
  el.hidden=false; document.body.classList.add("ms-open"); buzz(8);
  try{ history.pushState({ms:1},"","#mac"); }catch(e){}
  msRender(); el.scrollTop=0;
  if(f&&f.iid) msForm(f.iid);
}
function closeMatch(){ const el=$("msheet"); if(el){ el.hidden=true; el.innerHTML=""; } document.body.classList.remove("ms-open"); MS.m=null; }
window.addEventListener("popstate",()=>{ if(MS.m) closeMatch(); });
function msRender(){
  const el=$("msheet"), m=MS.m, f=MS.f; if(!el||!m) return;
  const lg=m.sp?m.comp:(LEAGUES[m.lg]?LEAGUES[m.lg].n:""), flag=m.sp?ccFlag(m.cc):(FLAG[m.lg]||"⚽");
  const dt=m.sp?new Date(m.ts):m.dt, lv=MS.live;
  const pm=m.sp?{lg:"i"+m.ci,h:m.h,a:m.a,dt}:m;
  const FP=fullPred(pm,f), r=FP&&kpFix(FP.r,f);
  const left=dt-Date.now(), rel=left>0&&left<72*3600e3?(left<3600e3?`${Math.round(left/60e3)} dk sonra`:`${Math.floor(left/3600e3)} sa ${Math.round(left%3600e3/60e3)} dk sonra`):"";
  const im=n=>{ const u=logoFor(n); return u?`<img src="${esc(u)}" alt="" onerror="this.replaceWith(Object.assign(document.createElement('i'),{className:'ni',textContent:'${esc(initials(n))}'}))">`:`<i class="ni">${esc(initials(n))}</i>`; };
  const k=fkey(m.sp?{sp:1,id:m.id}:m);
  let center;
  if(lv) center=`<div class="ms-sc live"><b>${lv.hs}-${lv.as}</b><i class="lclk" data-id="${lv.id}" data-sp="1">${esc(idlClockTxt(lv))}</i></div>`;
  else center=`<div class="ms-sc"><small>Tahmin</small><b>${r?esc(r.topFT[0].s):"–"}</b><i>İY ${r?esc(r.topH1[0].s):"–"}</i></div>`;
  const tabs=[["tahmin","Tahmin"],["oran","Oranlar"],["form","Form"]];
  el.innerHTML=`<div class="ms-top"><button type="button" class="ms-x" aria-label="Kapat">‹</button><span class="ms-lg">${flag} ${esc(lg)}${f&&f.mbs?` <span class="ib-mbs">${f.mbs}</span>`:""}</span>${starBtn(k)}</div>
    <div class="ms-hd">
      <div class="ms-when">${lv?`<span class="ms-live">🔴 CANLI</span>`:`📅 ${esc(ist(dt,{weekday:"long",day:"numeric",month:"long"}))} · ⏰ <b>${esc(ist(dt,{hour:"2-digit",minute:"2-digit"}))}</b>${rel?` <small>(${rel})</small>`:""}`}</div>
      <div class="ms-teams"><div class="ms-t">${im(m.h)}<b>${esc(m.h)}</b></div>${center}<div class="ms-t">${im(m.a)}<b>${esc(m.a)}</b></div></div>
    </div>
    <div class="ms-tabs" role="tablist">${tabs.map(([t,n])=>`<button type="button" role="tab" data-t="${t}" aria-selected="${MS.tab===t}">${n}</button>`).join("")}</div>
    <div class="ms-body">${MS.tab==="tahmin"?msTahmin(m,f,r,lv):MS.tab==="oran"?msOran(m,f,r,lv):`<div id="msForm">${msFormHtml(FP)}</div>`}</div>
    <p class="disc">Hobi amaçlı istatistiksel tahmindir, tavsiye değildir. Oranlar yalnız piyasa beklentisi bilgisidir. 18+ · Yasa dışı şans oyunları suçtur · Destek: 115</p>`;
  el.querySelector(".ms-x").onclick=()=>{ try{ history.back(); }catch(e){ closeMatch(); } setTimeout(()=>{ if(MS.m) closeMatch(); },120); };
  el.querySelectorAll(".ms-tabs button").forEach(b=>b.onclick=()=>{ MS.tab=b.dataset.t; Sound.tap(); msRender(); if(MS.tab==="form"&&f&&f.iid) msForm(f.iid); });
  el.querySelectorAll(".mo").forEach(b=>b.onclick=()=>{ const mm=m.sp?{lg:"i"+m.ci,h:m.h,a:m.a,dt}:m; cpToggle(mm,b.dataset.mk,+b.dataset.o,+b.dataset.p); if(typeof paintCoupon==="function") paintCoupon(); msRender(); });
  const det=$("msDetail"); if(det) det.onclick=()=>{ const mm=m.sp?{lg:"i"+m.ci,h:m.h,a:m.a,dt,src:"x"}:m; closeMatch(); pickMatch(mm); };
  msWire(el,m);
}
// Maç sayfasında ölü hücre kalmasın: özet kutular ilgili oran grubuna, takım adı forma, lig adı puan durumuna götürür
function msGo(tab,key){ MS.tab=tab; Sound.tap(); msRender(); if(tab==="form"&&MS.f&&MS.f.iid) msForm(MS.f.iid);
  if(!key) return; const el=$("msheet"); const g=[...el.querySelectorAll(".mg,.ms-card")].find(x=>{ const h=x.querySelector("h4"); return h&&norm(h.textContent).includes(norm(key)); });
  if(g){ g.scrollIntoView({behavior:"smooth",block:"center"}); g.classList.remove("flash"); void g.offsetWidth; g.classList.add("flash"); } }
function msWire(el,m){
  const on=(sel,fn)=>el.querySelectorAll(sel).forEach(x=>{ x.classList.add("mtap"); x.onclick=e=>{ if(e.target.closest("button,.mo,a")&&!x.matches("button")) return; buzz(6); fn(x,e); }; });
  on(".ms-t",()=>msGo("form"));
  on(".ms-sc",()=>msGo("oran",MS.live?"Maç sonucu":"En olası skorlar"));
  on(".ms-lg",()=>{ if(!m.sp&&LEAGUES[m.lg]&&SEASON[m.lg]&&!SEASON[m.lg].cup){ closeMatch(); openLeague(m.lg); } else toast(`${m.sp?m.comp:(LEAGUES[m.lg]||{n:""}).n} · bu lig için puan durumu yok`); });
  on(".ms-when",()=>{ const d=m.sp?new Date(m.ts):m.dt; toast(`Başlama: ${ist(d,{weekday:"long",day:"numeric",month:"long",hour:"2-digit",minute:"2-digit"})} (Türkiye saati)`); });
  on(".recbig",x=>{ const ad=x.querySelector(".rb-add"); if(ad){ ad.click(); return; }
    const nm=norm((x.querySelector("b")||{}).textContent||""); const mo=[...el.querySelectorAll(".mo")].find(b=>norm(mkName(b.dataset.mk))===nm);
    if(mo){ mo.click(); return; }
    if(x.classList.contains("rec-w")) toast("Pas: güven %58'in altında. Yine de oynamak istersen Oranlar sekmesinden seçebilirsin."); else msGo("oran"); });
  on(".ms-bar span",x=>msGo("oran","Maç sonucu"));
  on(".ms-kv span",x=>{ const t=norm(x.textContent); msGo("oran",t.includes("kg")?"Karşılıklı gol":t.includes("1,5")||t.includes("1 5")?"1,5 Alt":t.includes("ilk gol")?"Maç sonucu":"2,5 Alt"); });
  on(".ms-pick",x=>{ const t=(x.querySelector("b")||{}).textContent||""; const n=norm(t); msGo("oran",/kg|karsilikli/.test(n)?"Karşılıklı gol":/(\d)[.,](\d)/.test(t)?t.match(/(\d)[.,](\d)/)[0].replace(".",",")+" Alt":/iy|ilk yari/.test(n)?"İlk yarı":"Maç sonucu"); });
  on(".ms-big>div",x=>{ const t=norm(x.textContent); if(t.includes("ilk yari")) msGo("oran","İlk yarı"); else if(t.includes("gol ol")) msGo("tahmin","Maçta başka gol"); else msGo("oran",MS.live?"Maç sonucu":"En olası skorlar"); });
  on(".msc",x=>{ toast(`Skor ${(x.querySelector("b")||{}).textContent||""}: olasılık ${(x.querySelector("small")||{}).textContent||""}. Kesin skor tek başına düşük olasılıklıdır; KUPO için Maç sonucu veya Alt/Üst daha güvenli.`); });
  on(".ff",x=>{ const t=(x.querySelector("b")||{}).textContent||""; msGo("form", t); });
  on(".fr",x=>{ const sp=[...x.querySelectorAll("span")].map(s=>s.textContent).find(s=>/🏠|✈️/.test(s)); const n=sp?sp.replace(/🏠|✈️/g,"").trim():""; if(n) openTeam(n); });
}
function bar3(H,D,A){ return `<div class="ms-bar"><span style="flex:${H}" class="h"><b>1</b> %${pc9(H)}</span><span style="flex:${D}" class="d"><b>X</b> %${pc9(D)}</span><span style="flex:${A}" class="a"><b>2</b> %${pc9(A)}</span></div>`; }
function msTahmin(m,f,r,lv){
  if(lv){ const P=idlPred(lv), K=idlPick(lv,P); if(!P) return `<p class="note">Canlı tahmin hesaplanamadı.</p>`;
    // Canlı: tüm seçenekler kutu kutu, kazanma olasılığı yüksek olan yeşil; dokun → KUPO'ya ekle
    const mm={lg:"i"+lv.ci,h:lv.h,a:lv.a,dt:new Date(lv.ts)}, od=lv.odds||{};
    const ms_=od.ms&&!od.ms.lock?od.ms.v:null, ou=od.ou&&!od.ou.lock?od.ou:null, ng=od.ng&&!od.ng.lock?od.ng.v:null;
    const kU="U"+P.line, kA="A"+P.line; MKT_N[kU]=`${lnF(P.line)} Üst`; MKT_N[kA]=`${lnF(P.line)} Alt`;
    Object.assign(MKT_N,{G0:"Başka gol olmaz",GG:"Başka gol olur",G1:"Sıradaki gol ev",G2:"Sıradaki gol dep."});
    const C=liveCal(K.best.p), cp=Math.min(C.p,.99), tier=cp>=.70?"g":cp>=.58?"m":"w";
    const big=tier==="w"?`<div class="recbig rec-w"><small>CANLI · ${esc(idlClockTxt(lv))}</small><b>⏸️ Pas</b><div class="rb-p">Şu an güvenilir bir canlı öneri yok. En olası: <em>${esc(K.best.n)}</em> %${pc9(cp)}</div></div>`
      :`<div class="recbig rec-${tier}"><small>OXXai CANLI TAHMİNİ · ${esc(idlClockTxt(lv))}</small><b>${esc(K.best.n)}</b><div class="rb-p">Kazanma olasılığı <em>%${pc9(cp)}</em>${K.best.o?` · oran <em>${fO(K.best.o)}</em>`:""}</div>${C.n?`<p>Geçmişte bu güvendeki ${C.n} canlı seçimin ${trYz(Math.round(C.h*100))} tuttu.</p>`:""}</div>`;
    return big+`<div class="ms-card"><div class="ms-big"><div><small>Tahmini son skor</small><b>${esc(P.ft)}</b></div><div><small>Başka gol olur</small><b>%${pc9(1-P.none)}</b></div><div><small>Başka gol olmaz</small><b>%${pc9(P.none)}</b></div></div>
      ${mGroup("Maç sonucu",[mOpt("1","1",P.H,ms_&&ms_[0],mm),mOpt("X","X",P.D,ms_&&ms_[1],mm),mOpt("2","2",P.A,ms_&&ms_[2],mm)])}
      ${mGroup(`${lnF(P.line)} Alt / Üst`,[mOpt(kA,"Alt",1-P.pOver,ou&&ou.alt,mm),mOpt(kU,"Üst",P.pOver,ou&&ou.ust,mm)])}
      ${mGroup("Maçta başka gol",[mOpt("GG","Olur",1-P.none,null,mm),mOpt("G0","Olmaz",P.none,ng&&ng[1],mm)])}
      ${mGroup("Sıradaki golü kim atar",[mOpt("G1",shortTeam(lv.h),P.nextH,ng&&ng[0],mm),mOpt("G2",shortTeam(lv.a),P.nextA,ng&&ng[2],mm)])}
      ${lvH1Group(K,mm)}
      <p class="note">Kalın sayı iddaa canlı oranı; "adil" yazanlar iddaa'da şu an açık olmayan seçeneklerde OXXai olasılığından hesaplanan orandır. Yeşil: kazanma olasılığı yüksek (🔥 %70+, açık yeşil %55+). Dokun → listene ekle. Aynı maça farklı seçeneklerle birden çok canlı tahmin ekleyebilirsin.</p></div>
      <button type="button" class="btn ghost" id="msDetail">Ayrıntılı tahmin et (kadro, eksik, senaryo)</button>`; }
  if(!r) return `<p class="note">Bu maç için tahmin hesaplanamadı.</p>`;
  const R=recOf(r,f), mm=m.sp?{lg:"i"+m.ci,h:m.h,a:m.a}:m, inCp=R&&CP.items.some(c=>c.k===cpKey(mm)&&c.mk===R.k);
  const big=R&&R.tier==="w"?`<div class="recbig rec-w"><small>OXXai</small><b>⏸️ Pas</b><div class="rb-p">Bu maçta güvenilir bir öneri yok. En olası seçenek <em>${esc(R.n)}</em> ancak olasılığı %${pc9(R.cp)}.</div><p>Yanılma payını düşük tutmak için güven %58'in altındaysa öneri vermiyoruz.</p></div>`
    :R?`<div class="recbig rec-${R.tier}"><small>OXXai TAHMİNİ</small><b>${esc(R.n)}</b><div class="rb-p">Kazanma olasılığı <em>%${pc9(R.cp)}</em>${R.o?` · iddaa oranı <em>${fO(R.o)}</em>`:""}</div>
    ${R.cn&&R.ch!=null?`<p>Geçmişte bu güvendeki ${R.cn.toLocaleString("tr-TR")} önerinin ${trYz(Math.round(R.ch*100))} tuttu.</p>`:""}
    ${R.o?`<button type="button" class="mo rb-add ${inCp?"sel":""}" data-mk="${R.k}" data-o="${R.o}" data-p="${R.p}">${inCp?"✓ KUPO'da":"+ KUPO"}</button>`:""}</div>`:"";
  const ms=markets(r,{}); const best=ms.filter(x=>!/daha gollü/.test(x.n))[0];
  const SC=scenario({home:m.h,away:m.a},r);
  return big+`<details class="ms-more"><summary>Skor, ilk yarı ve diğer olasılıklar</summary><div class="ms-card"><div class="ms-big"><div><small>Maç sonu</small><b>${esc(r.topFT[0].s)}</b><i>%${pc9(r.topFT[0].p)}</i></div><div><small>İlk yarı</small><b>${esc(r.topH1[0].s)}</b><i>%${pc9(r.topH1[0].p)}</i></div><div><small>İY / MS</small><b>${esc(SC.hf)}</b><i>%${pc9(SC.hfp)}</i></div></div>
    ${bar3(r.H,r.D,r.A)}
    <div class="ms-kv"><span>2,5 Üst <b>%${pc9(r.o25)}</b></span><span>KG Var <b>%${pc9(r.btts)}</b></span><span>1,5 Üst <b>%${pc9(r.o15)}</b></span><span>İlk golü <b>${esc(shortTeam(SC.first))}</b> %${pc9(SC.firstP)}</span></div>
    ${best?`<div class="ms-pick ${best.p>=.7?"g":""}">${best.p>=.7?"🎯 Güçlü seçim":"⚖️ En olası"}: <b>${esc(best.n)}</b> %${pc9(best.p)}</div>`:""}
    <p class="note">Beklenen gol ${fO(r.lh)} – ${fO(r.la)}${f&&f.odds?" · iddaa oranlarıyla birleştirildi":""}.</p></div></details>
    <button type="button" class="btn ghost" id="msDetail">Ayrıntılı analiz (kadro, eksik, senaryo)</button>`;
}
// v133: ilk yarı sürerken İY 0,5 / 1,5 Alt-Üst (kesinleşmiş seçenek gösterilmez; oran yoksa adil oran)
const H1_N={IO05:"İlk yarı 0,5 Üst (İY'de gol olur)",IU05:"İlk yarı 0,5 Alt (İY golsüz biter)",IO15:"İlk yarı 1,5 Üst (İY'de 2+ gol)",IU15:"İlk yarı 1,5 Alt (İY'de en çok 1 gol)"};
function lvH1Group(K,mm){ if(!K||!K.h1) return ""; const E=(K.ext||[]).filter(x=>/^I[OU](05|15)$/.test(x.k)); if(!E.length) return "";
  const lab={IU05:"0,5 Alt · golsüz",IO05:"0,5 Üst · 1+ gol",IU15:"1,5 Alt · en çok 1",IO15:"1,5 Üst · 2+ gol"};
  const g=K.h1.g, o=["IU05","IO05","IU15","IO15"].map(k=>E.find(x=>x.k===k)).filter(Boolean);
  return mGroup(`İlk yarı gol · devre sonuna kadar${g?` (İY'de ${g} gol oldu)`:""}`,o.map(x=>mOpt(x.k,lab[x.k],x.p,x.o,mm)),2); }
function msOran(m,f,r,lv){
  const mm=m.sp?{lg:"i"+m.ci,h:m.h,a:m.a}:m;
  if(lv){ const P=idlPred(lv), od=lv.odds||{}; if(!P) return `<p class="note">Canlı oran yok.</p>`; const G=[];
    if(od.ms&&!od.ms.lock) G.push(mGroup("Maç sonucu (canlı)",[mOpt("1","1",P.H,od.ms.v[0],mm),mOpt("X","X",P.D,od.ms.v[1],mm),mOpt("2","2",P.A,od.ms.v[2],mm)]));
    if(od.ou&&!od.ou.lock){ const kA="A"+od.ou.l, kU="U"+od.ou.l; MKT_N[kA]=`${lnF(od.ou.l)} Alt`; MKT_N[kU]=`${lnF(od.ou.l)} Üst`; G.push(mGroup(`${lnF(od.ou.l)} Alt/Üst (canlı)`,[mOpt(kA,"Alt",1-P.pOver,od.ou.alt,mm),mOpt(kU,"Üst",P.pOver,od.ou.ust,mm)])); }
    const hg=lvH1Group(idlPick(lv,P),mm); if(hg) G.push(hg);
    return G.join("")||`<p class="note">Şu an açık canlı oran yok (piyasa bu dakikada oranları kapatmış olabilir).</p>`; }
  if(!r) return `<p class="note">Oran hesaplanamadı.</p>`;
  const o=f&&f.odds||[], ou=f&&f.ou||[], kg=f&&f.ikg||[];
  const ht={}; (r.htft||[]).forEach(([k,p])=>{ const a=k.split("/")[0]; ht[a]=(ht[a]||0)+p; });
  const G=[
    mGroup("Maç sonucu",[mOpt("1","1",r.H,o[0],mm),mOpt("X","X",r.D,o[1],mm),mOpt("2","2",r.A,o[2],mm)]),
    mGroup("Çifte şans",[mOpt("1X","1-X",r.H+r.D,null,mm),mOpt("12","1-2",r.H+r.A,null,mm),mOpt("X2","X-2",r.D+r.A,null,mm)]),
    mGroup("2,5 Alt / Üst",[mOpt("A","Alt",1-r.o25,ou[1],mm),mOpt("U","Üst",r.o25,ou[0],mm)]),
    mGroup("1,5 Alt / Üst",[mOpt("U15","Alt",1-r.o15,null,mm),mOpt("O15","Üst",r.o15,null,mm)]),
    mGroup("3,5 Alt / Üst",[mOpt("U35","Alt",1-r.o35,null,mm),mOpt("O35","Üst",r.o35,null,mm)]),
    mGroup("Karşılıklı gol",[mOpt("KGV","Var",r.btts,kg[0],mm),mOpt("KGY","Yok",1-r.btts,kg[1],mm)]),
    mGroup("İlk yarı sonucu",[mOpt("IY1","1",ht["1"]||0,null,mm),mOpt("IYX","X",ht["X"]||0,null,mm),mOpt("IY2","2",ht["2"]||0,null,mm)]),
    mGroup("İlk yarı 0,5 / 1,5",[mOpt("IU05","0,5 Alt",1-r.h1o05,null,mm),mOpt("IO05","0,5 Üst",r.h1o05,null,mm),mOpt("IU15","1,5 Alt",1-r.h1o15,null,mm),mOpt("IO15","1,5 Üst",r.h1o15,null,mm)],4),
  ];
  const sc=(r.topFT||[]).slice(0,9).map(x=>`<span class="msc"><b>${esc(x.s)}</b><small>%${(x.p*100).toFixed(1)}</small></span>`).join("");
  const hf=(r.htft||[]).slice().sort((a,b)=>b[1]-a[1]).slice(0,6).map(([k,p])=>`<span class="msc"><b>${esc(k)}</b><small>%${(p*100).toFixed(1)}</small></span>`).join("");
  return `<p class="note ms-leg">Kalın sayı iddaa oranı; "adil" yazanlar iddaa'da bu pazar için oran alamadığımız seçeneklerde OXXai olasılığından hesaplanan orandır. Dokun → listene ekle.</p>${G.join("")}
    <div class="mg"><h4>En olası skorlar</h4><div class="msc-w">${sc}</div></div><div class="mg"><h4>İlk yarı / Maç sonu</h4><div class="msc-w">${hf}</div></div>`;
}
const MSF=new Map();
function msFormHtml(FP){
  const d=MS.f&&MS.f.iid&&MSF.get(MS.f.iid);
  const fx=l=>(l||[]).map(x=>`<span class="fm ${x==="G"?"G":x==="B"?"B":"M"}">${x}</span>`).join("");
  const our=F=>F?F.list.map(x=>{ const [a,b]=x.s.split("-").map(Number), rr=a>b?"G":a===b?"B":"M"; return `<div class="fr"><span class="fm ${rr}">${rr}</span><span>${x.ha==="H"?"🏠":"✈️"} ${esc(x.opp||"")}</span><b>${esc(x.s)}</b><small>${esc(x.d?fD(x.d):"")}</small></div>`; }).join(""):"";
  const m=MS.m;
  let h=`<div class="ms-card"><h4>Son 5 maç</h4>
    <div class="ff"><b>${esc(m.h)}</b><span>${d&&d.h?fx(d.h):""}</span></div><div class="ff"><b>${esc(m.a)}</b><span>${d&&d.a?fx(d.a):""}</span></div>
    ${d===undefined&&MS.f&&MS.f.iid?`<p class="note">iddaa istatistikleri yükleniyor…</p>`:""}</div>`;
  if(FP&&(FP.F1||FP.F2)) h+=`<div class="ms-card"><h4>${esc(m.h)} · son maçlar</h4>${our(FP.F1)||'<p class="note">Kayıt yok</p>'}</div><div class="ms-card"><h4>${esc(m.a)} · son maçlar</h4>${our(FP.F2)||'<p class="note">Kayıt yok</p>'}</div>`;
  else if(!d) h+=`<p class="note">Bu takımlar için form kaydı yok.</p>`;
  return h;
}
async function msForm(iid){
  if(MSF.has(iid)){ return; }
  MSF.set(iid,undefined);
  try{ const r=await fetch(`https://statisticsv2.iddaa.com/statistics/soccer/match-card/${iid}`,{cache:"no-store"}); const j=r.ok?await r.json():null; const d=j&&j.data;
    MSF.set(iid, d?{h:(d.h&&d.h.lfive)||[], a:(d.a&&d.a.lfive)||[], hl:d.h&&d.h.lu, al:d.a&&d.a.lu}:null); }catch(e){ MSF.set(iid,null); }
  if(MS.m&&MS.tab==="form"){ const b=$("msForm"); if(b){ const pm=MS.m.sp?{lg:"i"+MS.m.ci,h:MS.m.h,a:MS.m.a,dt:new Date(MS.m.ts)}:MS.m; b.innerHTML=msFormHtml(fullPred(pm,MS.f)); msWire($("msheet"),MS.m); } }
}
// Bülten ve canlı satırlarına dokununca maç sayfası açılır

document.addEventListener("click",e=>{
  const lc=e.target.closest(".lv-c"); if(!lc||e.target.closest(".ib-st,button,a")) return;
  const id=+lc.dataset.id; const m=IDL.byId[1][id]||IDL.byId[2][id]; if(m){ e.stopPropagation(); openAny(m); } },true);
// Kupon: tutar, olası kazanç, MBS kontrolü
const _cpTogV32=cpToggle;
cpToggle=function(m,mk,odd,p){ const r=_cpTogV32(m,mk,odd,p); try{ const it=CP.items.find(x=>x.k===cpKey(m)); if(it){ const f=FIXTURES.find(x=>x.lg===m.lg&&x.h===m.h&&x.a===m.a); it.mbs=(f&&f.mbs)||it.mbs||1; cpSave(); } }catch(e){} return r; };
const _rkV32=renderKupon;
renderKupon=function(){ _rkV32(); const box=$("cpBox"), st=cpStats(); if(!box||!st.n) return;
  return; // v64: tutar, olası kazanç ve MBS kaldırıldı (hobi tahmin aracı)
  const sum=null;
  let stake=50; try{ stake=+(localStorage.getItem("bx-stake")||50)||50; }catch(e){}
  const mbs=Math.max(...CP.items.map(x=>x.mbs||1));
  sum.insertAdjacentHTML("beforeend",`<div><span>Tutar (TL)</span><span><input id="cpStake" type="number" inputmode="decimal" min="1" step="1" value="${stake}" style="width:90px;padding:6px 8px;text-align:right"></span></div>
    <div><span>Olası kazanç</span><span><b id="cpWin">${(stake*st.odd).toLocaleString("tr-TR",{maximumFractionDigits:2})} TL</b></span></div>
    <div><span>MBS</span><span>${st.n>=mbs?`<span class="pill g">Uygun (en az ${mbs})</span>`:`<span class="pill x">En az ${mbs} maç gerekli</span>`}</span></div>`);
  $("cpStake").oninput=e=>{ const v=Math.max(0,+e.target.value||0); try{ localStorage.setItem("bx-stake",v); }catch(_){} $("cpWin").textContent=(v*st.odd).toLocaleString("tr-TR",{maximumFractionDigits:2})+" TL"; };
};

// =====================================================================
// OXXai v33: Sade ve kapsamlı gezinme (iddaa/Bilyoner düzeni)
// Alt menü: Canlı · Bülten · [KUPON ortada: maç sayısı + toplam oran] · Sonuçlar · Menü
// Sonuçlar: biten maçlar, maç öncesi OXXai tahmini ve tuttu/tutmadı; günlük isabet özeti.
// =====================================================================
(function navV33(){
  const nav=document.querySelector("nav.tabs .in"); if(!nav||$("navRes")) return;
  const bB=nav.querySelector('button[data-v="bulten"]'), bK=nav.querySelector('button[data-v="kupon"]'), bL=nav.querySelector('button[data-v="ligler"]'), bM=nav.querySelector('button[data-v="more"]');
  // Ana Sayfa → Bülten
  if(bB){ const t=[...bB.childNodes].find(n=>n.nodeType===3&&/Ana Sayfa/.test(n.textContent)); if(t) t.textContent="Bülten"; }
  if(bM){ const t=[...bM.childNodes].find(n=>n.nodeType===3&&/Daha Fazla/.test(n.textContent)); if(t) t.textContent="Menü"; }
  // Kupon ortada, büyük
  if(bK){ bK.classList.add("kc-btn"); bK.innerHTML=`<span class="kc"><b id="kcN">0 Maç</b><i id="kcO">0,00</i></span><span class="badge" id="cpBadge" hidden></span>`; }
  // Ligler alt menüden Menü'ye taşınır (gizli sekme olarak çalışmaya devam eder)
  if(bL) bL.classList.add("hidtab");
  const bR=document.createElement("button"); bR.id="navRes"; bR.dataset.v="sonuclar";
  bR.innerHTML=`<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="17" rx="3"/><path d="M8.5 12.5l2.5 2.5 4.5-5M8 2v4M16 2v4"/></svg>Sonuçlar`;
  nav.insertBefore(bR, bM);
  bR.addEventListener("click",()=>{ document.querySelectorAll("nav button").forEach(x=>x.removeAttribute("aria-current")); bR.setAttribute("aria-current","page");
    document.querySelectorAll("section.view").forEach(s=>s.hidden=s.id!=="v-sonuclar"); window.scrollTo(0,0); try{ history.replaceState(null,"","#sonuclar"); }catch(e){} Sound.tab(); buzz(6); RS.load(RS.day).then(renderRes); renderRes(); });
  // Menü'ye Ligler
  const ml=document.querySelector("#v-more .mlist");
  if(ml&&!$("moreLg")){ const c=document.createElement("button"); c.className="cell"; c.id="moreLg"; c.type="button";
    c.innerHTML=`<span class="ic" style="background:linear-gradient(135deg,#FFD60A,#FF9F0A)"><svg viewBox="0 0 24 24"><path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 13v4M8 21h8M9 17h6"/></svg></span><span class="tx"><b>Ligler</b><small>Puan durumu, fikstür, takım güçleri</small></span><span class="ar">›</span>`;
    c.onclick=()=>{ document.querySelector('nav.tabs button[data-v="ligler"]').click(); renderLigler(); }; ml.prepend(c); }
  // Kupon sayısı ve oranı ortadaki düğmede; yüzen kupon şeridi kaldırıldı
  const _pc=paintCoupon;
  paintCoupon=function(){ _pc(); const bar=$("cpBar"); if(bar) bar.remove(); document.body.classList.remove("has-cp");
    const st=cpStats(); const n=$("kcN"), o=$("kcO"); if(n){ n.textContent=`${st.n} Maç`; o.textContent=st.n?st.odd.toLocaleString("tr-TR",{minimumFractionDigits:2,maximumFractionDigits:2}):"0,00"; }
    const kb=document.querySelector(".kc-btn"); if(kb) kb.classList.toggle("has",!!st.n); };
  paintCoupon();
  // Sonuçlar görünümü
  const main=document.querySelector("main"); if(main&&!$("v-sonuclar")){ const s=document.createElement("section"); s.className="view"; s.id="v-sonuclar"; s.hidden=true;
    s.innerHTML=`<div class="bt-head cmp rs-head"><div class="tb-row"><div class="rs-title">Sonuçlar</div><button type="button" class="tb-ic" id="rsSearch" aria-label="Ara"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg></button><button type="button" class="tb-ic upd-go" id="rsRef" aria-label="Yenile"><svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg></button></div>
      <div class="bt-q" id="rsQBox" hidden><input id="rsQ" type="search" placeholder="Takım veya lig ara" autocomplete="off" enterkeyhint="search"><button type="button" id="rsQX">Vazgeç</button></div>
      <div class="bt-days" id="rsDays"></div><div class="bt-chips" id="rsChips"><button data-f="all" aria-pressed="true">Tümü</button><button data-f="hit" aria-pressed="false">✅ Tuttu</button><button data-f="miss" aria-pressed="false">❌ Tutmadı</button><button data-f="sure" aria-pressed="false">Güçlü tahminler</button></div></div>
      <div id="rsSum"></div><div id="rsList"></div>
      <p class="disc">Sonuçlar resmi iddaa canlı sonuç servisinden. Tahmin, maç başlamadan önce kaydedilen iddaa oranlarından OXXai'nin hesapladığı beklentidir; maçtan sonra değiştirilmez. Kesinlik içermez · 18+</p>`;
    main.appendChild(s);
    $("rsChips").querySelectorAll("button").forEach(b=>b.onclick=()=>{ RS.f=b.dataset.f; $("rsChips").querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",x===b)); Sound.tap(); renderRes(); });
    $("rsSearch").onclick=()=>{ const q=$("rsQBox"); q.hidden=!q.hidden; if(!q.hidden) setTimeout(()=>$("rsQ").focus(),50); else { RS.q=""; $("rsQ").value=""; renderRes(); } };
    $("rsQX").onclick=()=>{ $("rsQBox").hidden=true; RS.q=""; $("rsQ").value=""; renderRes(); };
    let t; $("rsQ").oninput=e=>{ clearTimeout(t); t=setTimeout(()=>{ RS.q=e.target.value.trim(); renderRes(); },200); };
    $("rsRef").onclick=()=>{ $("rsRef").classList.add("spin"); RS.cache.delete(RS.day); RS.load(RS.day,true).then(()=>{ $("rsRef").classList.remove("spin"); renderRes(); }); };
  }
})();
const RS={day:istDay(new Date()), f:"all", q:"", cache:new Map(), busy:{}};
RS.load=async function(day, force){
  const c=this.cache.get(day); if(c&&!force&&(day!==istDay(new Date())||Date.now()-c.at<60e3)) return c;
  if(this.busy[day]) return this.busy[day];
  this.busy[day]=(async()=>{ try{
    const r=await fetch(`https://statisticsv2.iddaa.com/live-results?sportId=1&date=${day}`,{cache:"no-store"}); const j=r.ok?await r.json():null; const d=j&&j.data; if(!d) throw 0;
    const comps=d.competitions||{}, sc=d.sc||{}; const out=[];
    for(const e of d.events||[]){ if(e.phase!==2) continue; const s=sc[String(e.eventId)]; if(!s||!s.ht||s.ht.c==null) continue; const c=comps[String(e.ci)]||{};
      if(IDL_SKIP.test(c.n||"")||IDL_SKIP.test(e.homeTeam||"")) continue;
      out.push({id:e.eventId, comp:c.n||"", cc:c.cid||"", h:e.homeTeam, a:e.awayTeam, ts:e.eventDate*1000, hs:+s.ht.c, as:+s.at.c, h1:s.ht.ht, a1:s.at.ht}); }
    out.sort((x,y)=>x.ts-y.ts||x.comp.localeCompare(y.comp,"tr"));
    const v={at:Date.now(), list:out}; this.cache.set(day,v); return v;
  }catch(e){ const v={at:Date.now(), list:null}; return v; } finally{ delete this.busy[day]; } })();
  return this.busy[day];
};
// maç öncesi beklentiden tahmin (tek tip, tutarlı): MS, skor, 2,5, KG
function rsPred(l){
  if(!l) return null; const PH=poisV(l[0],8), PA=poisV(l[1],8); let H=0,D=0,A=0,o=0,kg=0; const sc=[];
  for(let i=0;i<=8;i++) for(let j=0;j<=8;j++){ const p=PH[i]*PA[j]; if(i>j)H+=p; else if(i===j)D+=p; else A+=p; if(i+j>2)o+=p; if(i&&j)kg+=p; sc.push([i,j,p]); }
  const z=H+D+A, pk=H>=D&&H>=A?"1":A>=D?"2":"X";
  const ok=s=>pk==="1"?s[0]>s[1]:pk==="2"?s[1]>s[0]:s[0]===s[1];
  const best=sc.filter(ok).sort((a,b)=>b[2]-a[2])[0];
  return {H:H/z,D:D/z,A:A/z,o25:o/z,kg:kg/z,pk,pp:Math.max(H,D,A)/z,score:best?`${best[0]}-${best[1]}`:"1-1"};
}
function rsEval(m){
  const P=rsPred(IDL.lam[String(m.id)]); if(!P) return {P:null};
  const res=m.hs>m.as?"1":m.hs<m.as?"2":"X", tot=m.hs+m.as;
  return {P, ms:P.pk===res, ou:(P.o25>=.5)===(tot>2), kg:(P.kg>=.5)===(m.hs>0&&m.as>0), sc:P.score===`${m.hs}-${m.as}`};
}
function rsDays(){
  const box=$("rsDays"); if(!box) return; const out=[];
  for(let k=0;k<7;k++){ const d=new Date(Date.now()-k*864e5), key=istDay(d); out.push(`<button data-d="${key}" aria-pressed="${key===RS.day}"><b>${k===0?"Bugün":k===1?"Dün":esc(ist(d,{weekday:"short"}))}</b><small>${esc(ist(d,{day:"numeric",month:"short"}))}</small></button>`); }
  box.innerHTML=out.join("");
  box.querySelectorAll("button").forEach(b=>b.onclick=()=>{ RS.day=b.dataset.d; Sound.tap(); renderRes(); RS.load(RS.day).then(renderRes); });
}
function renderRes(){
  const list=$("rsList"); if(!list) return; rsDays();
  const c=RS.cache.get(RS.day);
  if(!c){ list.innerHTML=`<div class="panel empty"><b>Sonuçlar yükleniyor…</b></div>`; $("rsSum").innerHTML=""; return; }
  if(!c.list){ list.innerHTML=`<div class="panel empty"><b>Sonuçlar alınamadı</b>İnternet bağlantını kontrol edip ↻ ile tekrar dene.</div>`; $("rsSum").innerHTML=""; return; }
  let L=c.list.map(m=>Object.assign({},m,rsEval(m)));
  const withP=L.filter(x=>x.P);
  // günlük özet
  const n=withP.length, r=k=>n?Math.round(withP.filter(x=>x[k]).length/n*100):0;
  const strong=withP.filter(x=>x.P.pp>=.6), sr=strong.length?Math.round(strong.filter(x=>x.ms).length/strong.length*100):0;
  $("rsSum").innerHTML=n?`<div class="rs-sum"><div><small>Biten maç</small><b>${L.length}</b></div><div><small>MS tuttu</small><b>%${r("ms")}</b></div><div><small>2,5 A/Ü</small><b>%${r("ou")}</b></div><div><small>Güçlü</small><b>%${sr}</b><i>${strong.length} maç</i></div></div>`
    :`<p class="note" style="margin:6px 2px">${L.length} maç bitti. Bu günün maç öncesi tahmin kaydı yok (kayıtlar son 8 günü kapsar).</p>`;
  if(RS.q) L=L.filter(m=>qMatch(RS.q,[m.h,m.a,m.comp]));
  if(RS.f==="hit") L=L.filter(x=>x.P&&x.ms); else if(RS.f==="miss") L=L.filter(x=>x.P&&!x.ms); else if(RS.f==="sure") L=L.filter(x=>x.P&&x.P.pp>=.6);
  if(!L.length){ list.innerHTML=`<div class="panel empty"><b>${c.list.length?"Bu seçimde maç yok":"Bu gün için biten maç yok"}</b></div>`; return; }
  const G=[]; for(const m of L){ const g=G[G.length-1]; if(g&&g.comp===m.comp) g.items.push(m); else G.push({comp:m.comp,cc:m.cc,items:[m]}); }
  const mark=(ok,t)=>`<span class="rs-m ${ok?"y":"n"}">${ok?"✓":"✗"} ${t}</span>`;
  list.innerHTML=`<div class="ib">`+G.map(g=>`<div class="ib-h"><span>${ccFlag(g.cc)}</span>${esc(g.comp||"Diğer")}</div>`+g.items.map(m=>`<div class="rs-r">
      <div class="ib-top"><span class="ib-t">${esc(ist(new Date(m.ts),{hour:"2-digit",minute:"2-digit"}))}</span><span class="ib-tm">${esc(m.h)} - ${esc(m.a)}</span><span class="rs-sc">${m.hs}-${m.as}${m.h1!=null?`<small>İY ${m.h1}-${m.a1}</small>`:""}</span></div>
      ${m.P?`<div class="rs-p">🔮 <b>MS ${m.P.pk}</b> %${pc9(m.P.pp)} · ${esc(m.P.score)} · ${m.P.o25>=.5?"2,5 Üst":"2,5 Alt"} ${mark(m.ms,"MS")}${mark(m.ou,"2,5")}${mark(m.kg,"KG")}${m.sc?`<span class="rs-m y">🎯 Skor</span>`:""}</div>`:`<div class="rs-p rs-np">Maç öncesi tahmin kaydı yok</div>`}
    </div>`).join("")).join("")+`</div>`;
}
setInterval(()=>{ const v=$("v-sonuclar"); if(v&&!v.hidden&&!document.hidden&&RS.day===istDay(new Date())) RS.load(RS.day,true).then(renderRes); },90000);
if((location.hash||"")==="#sonuclar") setTimeout(()=>$("navRes").click(),200);

// =====================================================================
// OXXai v35: Otomatik sürüm güncelleme — yeni sürüm yayınlanınca uygulama kendini yeniler
// =====================================================================
// APP_V index.html içindeki <script id="surum"> satırında (update.yml ve oxxLatestV oradan okur)
(function autoUpdate(){
  let shown=false;
  async function check(auto){
    try{
      const nv=await oxxLatestV(false); if(!nv||nv===APP_V) return;   // v118: data/version.json (birkaç bayt)
      if(navigator.serviceWorker&&navigator.serviceWorker.getRegistration){ const reg=await navigator.serviceWorker.getRegistration(); if(reg) reg.update().catch(()=>{}); }
      if(auto){ apply(); return; }
      if(shown) return; shown=true;
      const b=document.createElement("button"); b.type="button"; b.id="updBanner";
      b.style.cssText="position:fixed;left:12px;right:12px;top:calc(64px + env(safe-area-inset-top,0px));z-index:90;padding:12px 14px;border-radius:14px;background:linear-gradient(135deg,#1FBF5B,#14984A);color:#fff;font-weight:800;font-size:15px;box-shadow:0 10px 30px -8px rgba(0,0,0,.6)";
      b.textContent="✨ Yeni sürüm hazır — dokun, hemen güncelle"; b.onclick=apply; document.body.appendChild(b);
    }catch(e){}
  }
  async function apply(){
    try{ if(window.caches){ const ks=await caches.keys(); await Promise.all(ks.map(k=>caches.delete(k))); } }catch(e){}
    try{ const reg=navigator.serviceWorker&&await navigator.serviceWorker.getRegistration(); if(reg) await reg.update(); }catch(e){}
    if(window.bxRepair) window.bxRepair(); else location.reload();
  }
  let hiddenAt=0;
  document.addEventListener("visibilitychange",()=>{ if(document.hidden){ hiddenAt=Date.now(); return; } check(hiddenAt>0&&Date.now()-hiddenAt>60e3); });   // v164: açılışta (hiddenAt=0) otomatik yenileme yok
  setTimeout(()=>check(false),5000); setInterval(()=>{ if(!document.hidden) check(false); },3*60e3);
  window.addEventListener("focus",()=>{ if(!document.hidden) check(false); });   // v118: odaklanınca da (önbellekli, en sık 20 sn'de bir)
  // Güncelle düğmesi: yeni sürüm varsa onu da getirir
  const _dr=doRefresh; doRefresh=function(){ check(true); return _dr.apply(this,arguments); };
})();

// v36: Maç tahmini sayfasında en üstte tek öneri
const _rpV36=renderPrediction;
renderPrediction=function(inp,r){ _rpV36(inp,r);
  try{ const b=document.querySelector("#out .board"); if(!b||b.querySelector(".recbig")) return;
    const o=inp.odds||{}, f={odds:o.o1&&o.ox&&o.o2?[o.o1,o.ox,o.o2]:null, ou:o.oo&&o.ou?[o.oo,o.ou]:null};
    const R=recOf(r,f); if(!R) return;
    const h=`<div class="recbig rec-${R.tier}" style="margin:8px 0"><small>OXXai TAHMİNİ</small><b>${esc(R.n)}</b><div class="rb-p">Kazanma olasılığı <em>%${pc9(R.cp)}</em>${R.o?` · oran <em>${fO(R.o)}</em>`:""}</div>${R.cn&&R.ch!=null?`<p>Geçmişte bu güvendeki ${R.cn.toLocaleString("tr-TR")} önerinin ${trYz(Math.round(R.ch*100))} tuttu.</p>`:""}</div>`;
    const anchor=b.querySelector(".mi")||b.querySelector(".teamsline"); if(anchor) anchor.insertAdjacentHTML("afterend",h); }catch(e){} };

// v37: Motor sayfası — haftalık otomatik laboratuvar sonucu (açık kaynak modellerle yarış)
let AUTOLAB=null;
fetch("data/auto_lab.json",{cache:"no-cache"}).then(r=>r.ok?r.json():null).then(d=>{ AUTOLAB=d; if(!$("v-karne").hidden) renderKarne(); }).catch(()=>{});
const _rkV37=renderKarne;
renderKarne=function(){ _rkV37(); const k=$("karne"); if(!k||!AUTOLAB) return; const old=$("autoLab"); if(old) old.remove();
  const A=AUTOLAB, ss=A.sezonlar||[]; const el=document.createElement("div"); el.className="panel"; el.id="autoLab";
  const rows=Object.entries(A.sonuc||{}).map(([n,v])=>`<tr${(A.karar&&A.karar.kabul===n)||(!A.karar.kabul&&/mevcut/.test(n))?' style="color:#3BEA7E;font-weight:700"':""}><td>${esc(n)}</td>${ss.map(s=>`<td>${v[s]?v[s].logloss:"–"}</td><td>%${v[s]?Math.round(v[s].isabet*1000)/10:"–"}</td>`).join("")}</tr>`).join("");
  el.innerHTML=`<h2>🤖 Otomatik laboratuvar</h2><p class="note">Her pazar GitHub üzerinde kendiliğinden çalışır: açık kaynak <b>penaltyblog</b> (MIT) modellerini ve kendi motorumuzu ${A.ligler.length} ligde, ${A.n.toLocaleString("tr-TR")} maçta hafta hafta "oynanmamış gibi" yarıştırır. İki sezonun ikisinde de kazanan aday motora otomatik uygulanır. Son çalışma: ${esc(fD(A.tarih))}.</p>
    <div class="tbl"><table class="bk-tb"><thead><tr><th>Aday</th>${ss.map(s=>`<th>${s} log-loss</th><th>isabet</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>
    <p class="note"><b>Karar:</b> ${esc(A.karar.aciklama)} (Log-loss düşük = daha iyi.)</p>`;
  k.appendChild(el); };

// =====================================================================
// OXXai v38: "Dün %X tuttu" — kilitli öneri arşivinden (scripts/collector.py) günlük karne + paylaşılabilir kart
// =====================================================================
let DAILY=null;
function dailyLoad(){ return fetch("data/daily.json?t="+Date.now(),{cache:"no-store"}).then(r=>r.ok?r.json():null).then(d=>{ DAILY=d; dailyBanner(); if($("v-sonuclar")&&!$("v-sonuclar").hidden) renderRes(); return d; }).catch(()=>null); }
function dayStat(day){ return DAILY&&(DAILY.gunler||[]).find(x=>x.d===day&&x.n>0); }
function lastFull(){ const today=istDay(new Date()); const g=(DAILY&&DAILY.gunler||[]).filter(x=>x.n>=20&&x.d<today); return g[g.length-1]||null; }
function dailyBanner(){
  const head=document.querySelector("#v-bulten .bt-head"); if(!head) return; let b=$("dayBan"); const L=lastFull();
  if(!L){ if(b) b.remove(); return; }
  const g=L.guclu&&L.guclu.n?L.guclu:null, yest=L.d===istDay(new Date(Date.now()-864e5));
  if(!b){ b=document.createElement("button"); b.type="button"; b.id="dayBan"; b.className="dayban"; head.after(b);
    b.onclick=()=>{ RS.day=L.d; $("navRes").click(); }; }
  b.innerHTML=`<span>${yest?"Dün":esc(ist(new Date(L.d+"T12:00:00+03:00"),{day:"numeric",month:"long"}))}</span><b>${g?`güçlü önerilerin ${trYz(Math.round(g.hit*100))} tuttu`:`önerilerin ${trYz(Math.round(L.hit*100))} tuttu`}</b><small>${g?`${Math.round(g.hit*g.n)}/${g.n}`:`${L.n} maç`} ›</small>`;
}
async function shareDay(day){
  const st=dayStat(day); if(!st){ toast("Bu gün için puanlanmış öneri yok"); return; }
  const g=st.guclu&&st.guclu.n?st.guclu:null, pct=Math.round((g?g.hit:st.hit)*100);
  const c=document.createElement("canvas"); c.width=1080; c.height=1350; const x=c.getContext("2d");
  const gr=x.createLinearGradient(0,0,1080,1350); gr.addColorStop(0,"#071426"); gr.addColorStop(1,"#03060D"); x.fillStyle=gr; x.fillRect(0,0,1080,1350);
  x.font="800 64px system-ui,sans-serif"; x.fillStyle="#F7CD55"; x.fillText("OXX",80,140); x.fillStyle="#7FC4FF"; x.fillText("ai",80+x.measureText("OXX").width+2,140);
  x.fillStyle="#AAB5CA"; x.font="600 40px system-ui,sans-serif"; x.fillText(ist(new Date(day+"T12:00:00+03:00"),{day:"numeric",month:"long",weekday:"long"}),80,210);
  x.fillStyle="#3BEA7E"; x.font="900 260px system-ui,sans-serif"; x.fillText("%"+pct,70,500);
  x.fillStyle="#F4F7FC"; x.font="700 52px system-ui,sans-serif"; x.fillText(g?"güçlü önerilerimiz tuttu":"önerilerimiz tuttu",80,580);
  x.fillStyle="#AAB5CA"; x.font="500 38px system-ui,sans-serif"; x.fillText(g?`${Math.round(g.hit*g.n)} / ${g.n} güçlü öneri · toplam ${st.n} maç`:`${st.n} maç`,80,640);
  let y=740; x.font="600 38px system-ui,sans-serif";
  for(const e of (st.ornek||[]).slice(0,5)){ x.fillStyle="#3BEA7E"; x.fillText("✓",80,y); x.fillStyle="#F4F7FC"; const t=`${e.h} - ${e.a}`; x.fillText(t.length>30?t.slice(0,29)+"…":t,130,y);
    x.fillStyle="#22D3FF"; x.fillText(`${e.o} · ${e.s}`,130,y+48); y+=118; }
  x.fillStyle="#6F7B93"; x.font="500 28px system-ui,sans-serif"; x.fillText("OXXai · öneriler maçtan önce kilitlenir · 18+",80,1305);
  const text=`OXXai ${ist(new Date(day+"T12:00:00+03:00"),{day:"numeric",month:"long"})}: ${g?"güçlü önerilerin":"önerilerin"} ${trYz(pct)} tuttu${g?` (${Math.round(g.hit*g.n)}/${g.n})`:""}. Sen de dene: https://bulutoxx.github.io`;
  const blob=await new Promise(r=>c.toBlob(r,"image/png")); const file=new File([blob],`oxxai-${day}.png`,{type:"image/png"});
  try{ if(navigator.canShare&&navigator.canShare({files:[file]})){ await navigator.share({files:[file],text}); return; } if(navigator.share){ await navigator.share({text,url:"https://bulutoxx.github.io"}); return; } }catch(e){ if(e&&e.name==="AbortError") return; }
  const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=file.name; a.click(); try{ await navigator.clipboard.writeText(text); toast("Kart indirildi, metin kopyalandı"); }catch(e){ toast("Kart indirildi"); }
}
const _rrV38=renderRes;
renderRes=function(){ _rrV38(); const st=dayStat(RS.day), box=$("rsSum"); if(!box||!st) return;
  const g=st.guclu||{}, o=st.oneri||{}, r=st.riskli||{}, f=v=>v&&v.n?`%${Math.round(v.hit*100)}<i>${Math.round(v.hit*v.n)}/${v.n}</i>`:"–";
  box.innerHTML=`<div class="rs-sum"><div><small>Puanlanan öneri</small><b>${st.n}</b></div><div><small>Tümü tuttu</small><b>%${Math.round(st.hit*100)}</b></div><div><small>Güçlü</small><b>${f(g)}</b></div><div><small>Öneri</small><b>${f(o)}</b></div></div>
    <button type="button" class="rs-share" id="rsShare">Paylaş: ${g.n?`güçlü önerilerin ${trYz(Math.round(g.hit*100))} tuttu`:`önerilerin ${trYz(Math.round(st.hit*100))} tuttu`}</button>`;
  $("rsShare").onclick=()=>{ buzz(8); shareDay(RS.day); }; };
setTimeout(dailyLoad,2500); setInterval(()=>{ if(!document.hidden) dailyLoad(); },15*60e3);

// =====================================================================
// OXXai v39: POWER NOW — alt menünün ortasında logolu düğme.
// Canlı maçlardan %75 ve üzeri tutma olasılıklı "yıldız kupon", canlı tekli yıldızlar ve bugünün en güçlü önerileri.
// Kupon artık Power Now sayfasının üstündeki "Kuponum" şeridinden ve Menü'den açılır.
// =====================================================================
const PW={th:0.75, pick:0.80, timer:null, last:null};
// v136: canlı altın eşikleri veriden seçilir (lab/canli_altin_lab.py → data/canli_altin.json; 48 saatlik canlı denemede tutmazsa
// kendiliğinden geri alınır). Dosya yoksa ya da bozuksa eski değerler. Toplayıcı aynı kuralı scripts/canli_altin.py ile işaretler.
const LGF={tekli:.85, kombine:.75, aday:.80, dkmax:75, durum:null, isaret:{esik:.80, kapanis:.77, dkmax:75, durum:"deneme", olcum:null}};
try{ fetch("data/canli_altin.json",{cache:"no-cache"}).then(r=>r.ok?r.json():null).then(j=>{ if(!j) return; const v=k=>{ const x=+j[k]; return j[k]!=null&&isFinite(x)?x:null; };
  // v140: canlı altın İŞARET bayrağı (tek maç rozeti; KUPO eşiklerinden bağımsız). Python eşi: scripts/canli_altin.py isaret_ayar()
  try{ const I=j.isaret; if(I&&typeof I==="object"){ const n=k=>{ const x=+I[k]; return I[k]!=null&&isFinite(x)?x:null; }, e=n("esik"), c=n("kapanis"), d=n("dkmax");
    if(e!=null&&c!=null&&d!=null&&c>=.5&&c<=e&&e<=.99&&d>=30&&d<=120) Object.assign(LGF.isaret,{esik:e,kapanis:c,dkmax:d});
    LGF.isaret.durum=I.durum||"deneme"; LGF.isaret.olcum=I.olcum||null; try{ if(window.aiDeco) window.aiDeco(); }catch(_){} } }catch(e){}
  const t=v("tekli"), k=v("kombine"), a=v("aday"), d=v("dkmax");
  if(t!=null&&k!=null&&a!=null&&d!=null&&t>=.5&&t<=.99&&k>=.5&&k<=.99&&a>=.5&&a<=.99&&d>=30&&d<=120){ Object.assign(LGF,{tekli:t,kombine:k,aday:a,dkmax:d,durum:j.durum||null}); PW.pick=a; } }).catch(()=>{}); }catch(e){}
// Canlı seçim kalibrasyonu: 15 dakikada bir kilitlenen canlı seçimlerin gerçek tutma oranı (data/daily.json → canli)
function liveCal(pp){ const C=DAILY&&DAILY.canli; if(!C||!C.bins) return {p:pp};
  for(const [lo,hi,n,h] of C.bins) if(pp>=lo&&pp<hi&&n>=30&&h!=null) return {p:(h*n+pp*50)/(n+50), n, h};
  return {p:pp}; }
function pwLiveCands(){
  const out=[];
  for(const m of (IDL.live[1]||[])){
    let P=null, K=null; try{ P=idlPred(m); K=idlPick(m,P); }catch(e){}
    if(!P||!K) continue;
    const best=K.all.filter(c=>c.o&&c.o>=1.03&&c.p>=.6&&isFinite(c.p)).sort((a,b)=>b.p-a.p)[0];
    if(m.min!=null&&+m.min>=LGF.dkmax) continue;   // v135: son dakikalarda tavsiye yok (istatistiği şişiriyordu); v136: sınır bayraktan
    if(best){ const C=liveCal(best.p), Q=Math.min(C.q!=null?C.q:C.p,.99); if(Q>=PW.pick) out.push({m, k:best.k, n:best.n, p:Math.min(C.p,.99), q:Q, raw:best.p, cn:C.n, ch:C.h, o:best.o, clock:idlClockTxt(m)}); }   // YH-129: seçim q ile, gösterim p
  }
  return out.sort((a,b)=>b.q-a.q);
}
function pwCoupon(c){
  // en olası seçimlerden başlayıp toplam olasılık %75'in üstünde kaldıkça ekle (en fazla 4 maç, farklı maçlardan)
  const sel=[]; let p=1, q=1, o=1;
  for(const x of c){ if(sel.length>=4) break; const xq=x.q!=null?x.q:x.p; if(q*xq<PW.th) continue; sel.push(x); q*=xq; p*=x.p; o*=x.o; }
  return sel.length>=2?{sel,p,o}:null;
}
function pwPreCands(){
  const now=Date.now(), out=[];
  for(const m of Pick.list()){
    if(m.live||m.dt.getTime()<now||m.dt.getTime()>now+24*3600e3) continue;
    const f=m.src==="fx"?FIXTURES.find(x=>x.lg===m.lg&&x.h===m.h&&x.a===m.a):null; if(!f||!f.odds) continue;
    let p=null; try{ p=quickPred(m,f); }catch(e){} if(!p||!p.pm) continue;
    const R=recOf({H:p.pm[0],D:p.pm[1],A:p.pm[2],o25:p.o25m},f); if(R&&R.o&&R.cp>=PW.th) out.push({m,R});
  }
  return out.sort((a,b)=>b.R.cp-a.R.cp).slice(0,8);
}
function pwKey(x){ return x.m.sp?{lg:"i"+x.m.ci,h:x.m.h,a:x.m.a,dt:new Date(x.m.ts)}:x.m; }
function pwAdd(list){ let n=0;
  for(const x of list){ const mm=pwKey(x), k0=x.k||x.R.k, k=(x.m.sp&&(k0==="U"||k0==="A"))?k0+(/[\d,]+/.exec(x.n)||["2.5"])[0].replace(",","."):k0, o=x.o||x.R.o, p=x.p||x.R.cp;
    if(CP.items.some(c=>c.k===cpKey(mm)&&c.mk===k)) continue; cpToggle(mm,k,+o,p); n++; }
  if(typeof paintCoupon==="function") paintCoupon(); toast(n?`${n} seçim KUPO'ya eklendi`:"Bu seçimler zaten KUPO'nda"); renderPower(); }
function renderPower(){
  const v=$("v-power"); if(!v) return;
  const st=cpStats(), L=pwLiveCands(), C=pwCoupon(L), pre=pwPreCands();
  const row=(m,txt,p,o,clock)=>`<div class="pw-r"${omA(m)}><div class="pw-m"><b>${esc(m.h)} - ${esc(m.a)}</b><small>${clock?`🔴 ${esc(clock)} · ${m.hs}-${m.as}`:esc(ist(m.dt,{hour:"2-digit",minute:"2-digit"}))+" · "+esc((LEAGUES[m.lg]||{n:""}).n)}</small></div><div class="pw-s"><span>${esc(txt)}</span><b>%${pc9(p)}</b>${o?`<i>${fO(o)}</i>`:""}</div></div>`;
  v.querySelector(".pw-body").innerHTML=`
    <button type="button" class="pw-cp" id="pwCp">📋 Tahmin listem · <b>${st.n} maç</b><span>Aç ›</span></button>
    <div class="pw-card pw-star"><div class="pw-h"><span>Canlı yıldız tahminler</span><small>${IDL.ok[1]?`${IDL.live[1].length} canlı maç tarandı`:"canlı maçlar yükleniyor…"}</small></div>
      ${C?`${C.sel.map(x=>row(x.m,x.n,x.p,x.o,x.clock)).join("")}
        <div class="pw-tot"><span>Birlikte tutma olasılığı</span><b>%${pc9(C.p)}</b></div>
        <button type="button" class="pw-add" id="pwAddC">+ Yıldız tahminleri KUPO'ya ekle</button>`
      :`<p class="note">${IDL.ok[1]?"Şu an %75 üzeri tutma olasılığına sahip, en az iki maçlık canlı tahmin grubu yok. Liste her 15 saniyede yenilenir.":"Canlı veriler alınıyor…"}</p>`}</div>
    <div class="pw-card"><div class="pw-h"><span>Canlı tekli yıldızlar</span><small>%80+ olasılık · açık oranlı</small></div>
      ${L.length?L.slice(0,8).map(x=>`<div class="pw-line">${row(x.m,x.n,x.p,x.o,x.clock)}<button type="button" class="pw-one" data-i="${L.indexOf(x)}">+</button></div>`).join(""):`<p class="note">Şu an %80 üzeri canlı seçim yok.</p>`}</div>
    <div class="pw-card"><div class="pw-h"><span>Bugünün en güçlü önerileri</span><small>maç öncesi · %75+</small></div>
      ${pre.length?pre.map((x,i)=>`<div class="pw-line">${row(x.m,x.R.n,x.R.cp,x.R.o)}<button type="button" class="pw-pre" data-i="${i}">+</button></div>`).join(""):`<p class="note">Önümüzdeki 24 saatte %75 üzeri öneri yok.</p>`}</div>
    ${DAILY&&DAILY.canli&&DAILY.canli.n?`<div class="pw-card"><div class="pw-h"><span>Canlı karne</span><small>kilitli canlı seçimler</small></div><p class="note" style="margin:0">Şimdiye kadar ${DAILY.canli.n.toLocaleString("tr-TR")} canlı seçim kaydedildi ve sonuçlandı; ${trYz(Math.round(DAILY.canli.hit*100))} tuttu. ${DAILY.canli.bins.filter(b=>b[0]>=.75&&b[2]).map(b=>`%${Math.round(b[0]*100)}–${Math.min(100,Math.round(b[1]*100))}: ${b[2]} seçim, %${Math.round(b[3]*100)} tuttu`).join(" · ")}. Yüzdeler bu gerçek sonuçlarla düzeltilir.</p></div>`:`<div class="pw-card"><div class="pw-h"><span>Canlı karne</span></div><p class="note" style="margin:0">Canlı seçimler 15 dakikada bir kilitlenip kaydediliyor; sonuçlandıkça burada gerçek isabet görünecek ve yüzdeler buna göre düzeltilecek.</p></div>`}
    <p class="disc">Olasılıklar OXXai modelinin tahminidir; %75 de kesinlik değildir (yaklaşık her 4 tahmin grubundan 1'i tutmaz). Canlı oranlar maç içinde hızla değişir; piyasa bu dakikada oranları kapatmış olabilir · 18+</p>`;
  $("pwCp").onclick=()=>{ document.querySelector('nav.tabs button[data-v="kupon"]').click(); };
  const ac=$("pwAddC"); if(ac) ac.onclick=()=>{ buzz([10,30,10]); pwAdd(C.sel); };
  v.querySelectorAll(".pw-one").forEach(b=>b.onclick=()=>{ buzz(8); pwAdd([L[+b.dataset.i]]); });
  v.querySelectorAll(".pw-pre").forEach(b=>b.onclick=()=>{ buzz(8); pwAdd([pre[+b.dataset.i]]); });
  const bd=$("pwBadge"); if(bd){ bd.hidden=!L.length; bd.textContent=L.length; }
}
(function powerNow(){
  const nav=document.querySelector("nav.tabs .in"); if(!nav||$("navPow")) return;
  const bK=nav.querySelector('button[data-v="kupon"]'); if(bK) bK.classList.add("hidtab");
  const b=document.createElement("button"); b.id="navPow"; b.dataset.v="power"; b.className="pw-btn";
  b.innerHTML=`<span class="pw-logo"><img src="icons/oxxai-mark.webp" alt=""><span class="badge" id="pwBadge" hidden></span></span><span class="pw-lb">POWER NOW</span>`;
  nav.insertBefore(b, $("navRes")||nav.querySelector('button[data-v="more"]'));
  const main=document.querySelector("main");
  if(main&&!$("v-power")){ const s=document.createElement("section"); s.className="view"; s.id="v-power"; s.hidden=true;
    s.innerHTML=`<div class="pw-top"><img src="icons/oxxai-mark.webp" alt=""><div><h1>Power Now</h1><p>Yüksek olasılıklı canlı tahminler</p></div></div><div class="pw-body"></div>`; main.appendChild(s); }
  b.addEventListener("click",()=>{ document.querySelectorAll("nav button").forEach(x=>x.removeAttribute("aria-current")); b.setAttribute("aria-current","page");
    document.querySelectorAll("section.view").forEach(x=>x.hidden=x.id!=="v-power"); window.scrollTo(0,0);
    try{ history.replaceState(null,"","#power"); }catch(e){} Sound.tab(); buzz(6);
    renderPower(); IDL.load(1,true).then(renderPower); });
  setInterval(()=>{ const v=$("v-power"); if(v&&!v.hidden&&!document.hidden) IDL.load(1).then(renderPower); },15000);
  // rozet: arka planda canlı veri geldiğinde yıldız sayısı
  const _ld=IDL.load.bind(IDL); IDL.load=async function(sp,f){ const r=await _ld(sp,f); if(sp===1){ try{ const n=pwLiveCands().length, bd=$("pwBadge"); if(bd){ bd.hidden=!n; bd.textContent=n; } }catch(e){} } return r; };
  // Menü'ye Kuponum
  const ml=document.querySelector("#v-more .mlist");
  if(ml&&!$("moreCp")){ const c=document.createElement("button"); c.className="cell"; c.id="moreCp"; c.type="button";
    c.innerHTML=`<span class="ic" style="background:linear-gradient(135deg,#2F7BFF,#22D3FF)"><svg viewBox="0 0 24 24"><path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-5a2 2 0 0 0 0-4z"/></svg></span><span class="tx"><b>Tahmin listem</b><small>Seçtiğin tahminler ve sonuç takibi</small></span><span class="ar">›</span>`;
    c.onclick=()=>document.querySelector('nav.tabs button[data-v="kupon"]').click(); ml.prepend(c); }
  if((location.hash||"")==="#power") setTimeout(()=>b.click(),250);
})();

// =====================================================================
// OXXai v40: 🤖 Otonom ekip — araştırmacı, analist, tasarımcı/kalite, bekçi, laboratuvar; Motor sayfasında rapor, sorun varsa bültende uyarı
// =====================================================================
let ANALYST=null, RESEARCH=null, QA=null, HEALTH=null, DQ=null, CHG=null, RBK=null, ARENA=null;
function teamLoad(){ const g=u=>fetch(u+"?t="+Date.now(),{cache:"no-store"}).then(r=>r.ok?r.json():null).catch(()=>null);
  return Promise.all([g("data/analyst.json"),g("data/research.json"),g("data/qa.json"),g("data/health.json"),g("data/dq.json"),g("data/changes.json"),g("data/rollback.json"),g("data/arena.json")]).then(([a,r,q,h,dq,ch,rb,ar])=>{ ANALYST=a; RESEARCH=r; QA=q; HEALTH=h; DQ=dq; CHG=ch; RBK=rb; ARENA=ar;
    healthBanner(); if(!$("v-karne").hidden) renderKarne(); if(a&&a.kabul){ BT.cache.clear(); if(!$("v-bulten").hidden) renderBulten(); } }); }
function healthBanner(){ const head=document.querySelector("#v-bulten .bt-head"); if(!head) return; let b=$("hlBan");
  const bad=HEALTH&&HEALTH.alarm; if(!bad){ if(b) b.remove(); return; }
  if(!b){ b=document.createElement("div"); b.id="hlBan"; b.className="hlban"; head.after(b); }
  b.textContent="⚠️ Veriler gecikiyor: "+(HEALTH.sorun||[]).join(" · ")+". Otomatik sistem sorunu bildirdi; tahminler son güncel veriyle gösteriliyor."; }
const _rkV40=renderKarne;
renderKarne=function(){ _rkV40(); const k=$("karne"); if(!k) return; const old=$("teamPanel"); if(old) old.remove();
  const el=document.createElement("div"); el.className="panel"; el.id="teamPanel";
  const ago=s=>{ if(!s) return "–"; const t=Date.parse(s.length<=10?s+"T12:00:00Z":s.replace(" ","T")+(/Z|\+/.test(s)?"":":00+03:00")); return isNaN(t)?s:agoTxt(Date.now()-t); };
  const row=(ic,ad,ne,durum)=>`<div class="tm-r"><span class="tm-ic">${ic}</span><div><b>${ad}</b><small>${ne}</small>${durum?`<p>${durum}</p>`:""}</div></div>`;
  const h=HEALTH, a=ANALYST, r=RESEARCH, q=QA, al=typeof AUTOLAB!=="undefined"?AUTOLAB:null, d=typeof DAILY!=="undefined"?DAILY:null;
  el.innerHTML=`<h2>🤖 Otonom ekip</h2><p class="note">Hepsi GitHub üzerinde kendiliğinden ve ücretsiz çalışır. Hiçbir bulgu doğrulanmadan sisteme girmez: önce eski veride öğrenilir, yeni veride sınanır.</p>
    ${row("🧠","Motor","her saat: veri, eğitim, ayar seçimi",`Son eğitim ${MODEL?esc(agoTxt(modelAge()||0)):"–"} · geriye dönük test ${MODEL&&MODEL.backtest?MODEL.backtest.n.toLocaleString("tr-TR")+" maç":"–"}`)}
    ${row("🗂️","Veri toplayıcı","her saat: öneriler maçtan önce kilitlenir, sonuçla puanlanır",d?`Arşivde ${((d.toplam||{}).n||0).toLocaleString("tr-TR")} puanlanmış öneri · canlıda ${((d.canli||{}).n||0).toLocaleString("tr-TR")} seçim · ${esc(ago(d.updated))}`:"")}
    ${row("🔬","Araştırmacı","her gün: yeni ligler, açık kaynak sürümleri, marj ayırma deneyi",r?`${esc(fD(r.tarih))} · iddaa'da ${r.yarisma_sayisi||"?"} yarışma · marj yöntemi: ${esc(r.devig||"power")}<br>${(r.bulgular||[]).map(esc).join("<br>")}`:"İlk rapor bu gece")}
    ${row("📊","Analist","her gün: lig bazında gerçek isabet, güven katsayısı",a?esc(a.aciklama)+(a.zayif_ligler&&a.zayif_ligler.length?`<br>En zayıf: ${a.zayif_ligler.slice(0,3).map(z=>`${esc(z.lig)} (%${Math.round(z.gercek*100)} / beklenen %${Math.round(z.beklenen*100)})`).join(", ")}`:""):"İlk rapor bu gece")}
    ${row("🎨","Tasarımcı / kalite","her gün: yayındaki uygulamayı telefonda açıp her düğmeyi dener",q?`${esc(ago(q.zaman))} · ${q.dugme.tiklanan} düğme denendi · ${q.hatalar.length?`<b style="color:#ff8a95">${q.hatalar.length} sorun</b>`:"hata yok ✓"} · açılış ${(q.acilis_ms/1000).toFixed(1)} sn`:"İlk rapor bu gece")}
    ${row("🛡️","Bekçi","15 dakikada bir: motor ve toplayıcı zamanında mı",h?(h.alarm?`<b style="color:#ff8a95">${esc(h.sorun.join(" · "))}</b>`:`Her şey zamanında ✓ (${esc(ago(h.zaman))})`):"–")}
    ${row("🧪","Laboratuvar","her pazar: açık kaynak modellerle yarış",al?`${esc(fD(al.tarih))} · ${esc(al.karar.aciklama)}`:"–")}
    ${row("🤖","Robot arenası","her pazar: 5 bağımsız tahmin robotu (piyasa, Poisson, Elo, form, momentum) + öğrenen konsey",typeof ARENA!=="undefined"&&ARENA?`${esc(fD(ARENA.tarih))} · ${ARENA.n.toLocaleString("tr-TR")} maç · ${esc(ARENA.karar)}<br>${Object.entries(ARENA.robotlar||{}).map(([n,v])=>{ const x=v[String(ARENA.sezonlar.slice(-1)[0])]; return x?`${esc(n)}: MS %${Math.round(x.isabet_1x2*1000)/10}${x.isabet_ou!=null?` · A/Ü %${Math.round(x.isabet_ou*1000)/10}`:""}`:""; }).filter(Boolean).join("<br>")}`:"İlk rapor pazar")}
    ${row("🛟","Koruyucu","her gün: otomatik her değişikliği izler; isabet düşerse 14 gün geri alır",RBK&&RBK.aktif?`<b style="color:#ff8a95">Geri alma aktif (${esc(RBK.bitis)}'e kadar): ${esc(RBK.neden)}</b>`:CHG?`${(CHG.degisiklikler||[]).length} değişiklik kayıtlı · son: ${esc(((CHG.degisiklikler||[]).slice(-1)[0]||{}).durum||"–")} · geri alma yok ✓`:"İlk rapor bu gece")}
    ${row("🧹","Veri ve güvenlik denetçisi","her gün: tekrar/hatalı kayıt, isim eşleme, eski lig, sızan anahtar",DQ?`${(DQ.bilgi||{}).mac?(DQ.bilgi.mac).toLocaleString("tr-TR")+" maç tarandı · ":""}güvenlik: ${esc((DQ.bilgi||{}).guvenlik_tarama||"–")}${DQ.ciddi&&DQ.ciddi.length?`<br><b style="color:#ff8a95">${DQ.ciddi.map(esc).join(" · ")}</b>`:""}${DQ.uyari&&DQ.uyari.length?`<br>${DQ.uyari.map(esc).join("<br>")}`:""}`:"İlk rapor bu gece")}`;
  k.prepend(el); };
setTimeout(teamLoad,3000); setInterval(()=>{ if(!document.hidden) teamLoad(); },20*60e3);

// =====================================================================
// OXXai v41: 📈 Gelişim günlüğü — sistemin onay beklemeden kendi yaptığı gelişmeler, ölçümler ve karneler
// =====================================================================
let GELISIM=null;
function gelLoad(){ return fetch("data/gelisim.json?t="+Date.now(),{cache:"no-store"}).then(r=>r.ok?r.json():null).then(d=>{ GELISIM=d; const v=$("v-gelisim"); if(v&&!v.hidden) renderGel(); gelBadge(); }).catch(()=>{}); }
function gelBadge(){ const c=$("moreGel"); if(!c||!GELISIM) return; let seen=""; try{ seen=localStorage.getItem("bx-gel-seen")||""; }catch(e){}
  const n=(GELISIM.olaylar||[]).filter(e=>e.tarih>seen&&e.tur!=="olcum").length; const b=c.querySelector(".gel-n"); if(b){ b.hidden=!n; b.textContent=n; } }
function renderGel(){ const box=$("gelList"); if(!box) return;
  const IC={gelisme:"🚀",ogrenme:"🧠",onay:"✅",geri:"🛟",olcum:"🔬",karne:"📒"};
  const E=(GELISIM&&GELISIM.olaylar||[]).slice().reverse();
  if(!E.length){ box.innerHTML=`<div class="panel empty"><b>Henüz kayıt yok</b></div>`; return; }
  let last=""; box.innerHTML=E.map(e=>{ const h=e.tarih!==last?`<h3 class="gel-d">${esc(ist(new Date(e.tarih+"T12:00:00+03:00"),{day:"numeric",month:"long",weekday:"long"}))}</h3>`:""; last=e.tarih;
    return h+`<div class="gel-e gel-${esc(e.tur)}"><span>${IC[e.tur]||"•"}</span><div><b>${esc(e.baslik)}</b><p>${esc(e.detay||"")}</p></div></div>`; }).join("");
  try{ localStorage.setItem("bx-gel-seen",istDay(new Date())); }catch(e){} gelBadge(); }
(function(){ const main=document.querySelector("main"); if(main&&!$("v-gelisim")){ const s=document.createElement("section"); s.className="view"; s.id="v-gelisim"; s.hidden=true;
    s.innerHTML=`<div class="ltitle"><div><h1>Gelişim günlüğü</h1><p>OXXai kendi kendine öğrenir; her gelişme önce sınanır, sonra onay beklemeden uygulanır</p></div></div><div class="wrap"><div id="gelList"></div>
    <p class="note">🚀 gelişme · 🧠 yeniden öğrenme · ✅ kalıcı oldu · 🛟 geri alındı · 🔬 ölçüm · 📒 karne. Hiçbir değişiklik kanıtsız uygulanmaz; uygulanan her değişikliği Koruyucu izler, isabet düşerse kendiliğinden geri alır.</p></div>`; main.appendChild(s); }
  const ml=document.querySelector("#v-more .mlist");
  if(ml&&!$("moreGel")){ const c=document.createElement("button"); c.className="cell"; c.id="moreGel"; c.type="button";
    c.innerHTML=`<span class="ic" style="background:linear-gradient(135deg,#3BEA7E,#118A43)"><svg viewBox="0 0 24 24"><path d="M3 17l6-6 4 4 8-8M14 7h7v7"/></svg></span><span class="tx"><b>Gelişim günlüğü</b><small>Sistemin kendi yaptığı gelişmeler ve karneler</small></span><span class="badge gel-n" hidden></span><span class="ar">›</span>`;
    c.onclick=()=>{ goView("gelisim","more"); renderGel(); gelLoad(); }; ml.prepend(c); }
  setTimeout(gelLoad,3500); setInterval(()=>{ if(!document.hidden) gelLoad(); },30*60e3);
})();

// =====================================================================
// OXXai v42: "OXXai" sohbet asistanı — ücretsiz, tamamen telefonda çalışır (yapay zekâ servisine bağlanmaz, para harcatmaz).
// Sıradaki/bugünkü/yarınki maçlardan tutma olasılığı yüksek önerileri, canlı yıldızları ve hazır kuponu sohbetle verir.
// Kişiye özel öğrenir: adını, sevdiğin ligleri ve takımları, risk tarzını, önerilerinin sonuçlarını (kilitli arşivden) hatırlar.
// =====================================================================
const BOT={ st:(()=>{ try{ return Object.assign({ad:"",lg:{},tm:{},risk:"orta",n:0,oner:[],karne:{n:0,hit:0},son:""},JSON.parse(localStorage.getItem("bx-bot")||"{}")); }catch(e){ return {ad:"",lg:{},tm:{},risk:"orta",n:0,oner:[],karne:{n:0,hit:0},son:""}; } })(),
  log:[], last:null };
function botSave(){ try{ localStorage.setItem("bx-bot",JSON.stringify(BOT.st)); }catch(e){} }
const BOT_LG={"super lig":"tr1","süper lig":"tr1","turkiye":"tr1","1. lig":"tr2","tff 1":"tr2","premier":"en","ingiltere":"en","ingiliz":"en","la liga":"es","ispanya":"es",
  "serie a":"it","italya":"it","bundesliga":"de","almanya":"de","ligue 1":"fr","fransa":"fr","hollanda":"nl","eredivisie":"nl","portekiz":"pt","belcika":"be",
  "sampiyonlar":"ucl","champions":"ucl","avrupa ligi":"uel","konferans":"uecl"};
const rnd=a=>a[Math.floor(Math.random()*a.length)];
function botName(){ return BOT.st.ad?` ${BOT.st.ad}`:""; }
function botLgName(lg){ return (LEAGUES[lg]||{n:lg}).n; }
// ---------- aday öneriler ----------
function botPre(o){ o=o||{}; const now=Date.now(), from=o.from||now, to=o.to||now+36*3600e3, out=[];
  const minO=o.minO||(BOT.st.risk==="cesur"?1.55:BOT.st.risk==="saglam"?1.12:1.2);
  for(const m of Pick.list()){
    if(m.live||m.started) continue; const t=m.dt.getTime(); if(t<from||t>=to) continue;   // YH-89: yarı açık aralık [from, to) — bitiş anındaki (ertesi gün 00:00) maç dahil edilmez
    if(o.lg&&m.lg!==o.lg) continue;
    const f=m.src==="fx"?FIXTURES.find(x=>x.lg===m.lg&&x.h===m.h&&x.a===m.a):fxOdds(m); if(!f||!f.odds) continue;
    if(o.cn&&!norm((f.cn||f.ln||"")+" "+((LEAGUES[m.lg]||{}).n||"")).includes(o.cn)) continue;
    let p=null; try{ p=quickPred(m,f); }catch(e){} if(!p||!p.pm) continue;
    const R=o.market?mktPick(p,f,o.market):recOf({H:p.pm[0],D:p.pm[1],A:p.pm[2],o25:p.o25m},f);
    if(!R||R.tier==="w"||(!R.o&&!["IO05","O15"].includes(R.k))||(R.o&&R.o<minO)) continue;
    if(o.minP&&R.cp<o.minP) continue;
    // kişiye özel sıralama: sevdiğin lig / takım ve takip ettiğin maçlar öne çıkar (olasılık asla değişmez, yalnız sıra)
    const lgW=Math.min(.04,(BOT.st.lg[m.lg]||0)*.01), tmW=Math.min(.05,((BOT.st.tm[norm(m.h)]||0)+(BOT.st.tm[norm(m.a)]||0))*.015), fw=FOLLOW.has(fkey(m))?.04:0;
    const sc=(BOT.st.risk==="cesur"||o.bold)?R.cp*Math.min(R.o,3):R.cp;
    out.push({m,f,R,p,sc:sc+lgW+tmW+fw});
  }
  return out.sort((a,b)=>b.sc-a.sc);
}
// Belirli pazar (KG, alt/üst, MS, İY) için olasılık + iddaa oranı
Object.assign(MKT_N,{KGV:"KG Var",KGY:"KG Yok",IO05:"İY 0,5 Üst",O15:"1,5 Üst"});
function mktPick(p,f,mk){ const r=p.r||{}, o=f&&f.odds||[], ou=f&&f.ou||[], kg=f&&f.ikg||[];
  const M={ms1:["1","MS 1",p.pm[0],o[0]], msx:["X","MS X",p.pm[1],o[1]], ms2:["2","MS 2",p.pm[2],o[2]], ust:["U","2,5 Üst",p.o25m,ou[0]], alt:["A","2,5 Alt",1-p.o25m,ou[1]],
    kg_var:["KGV","KG Var",r.btts,kg[0]], kg_yok:["KGY","KG Yok",r.btts!=null?1-r.btts:null,kg[1]], iy05:["IO05","İY 0,5 Üst",r.h1o05,null], u15:["O15","1,5 Üst",r.o15,null]}[mk];
  if(!M||M[2]==null||isNaN(M[2])) return null;
  let cp=M[2]; if(["1","X","2","U","A"].includes(M[0])){ try{ cp=recCal(cp).p; }catch(e){} }
  const tier=cp>=.70?"g":cp>=.58?"m":"w";
  return {k:M[0],n:M[1],p:M[2],cp,o:M[3]||null,tier,label:tier==="g"?"Güçlü tahmin":tier==="m"?"Tahmin":"Pas"};
}
function botLive(min){ const out=[];
  for(const m of (IDL.live[1]||[])){ let P=null,K=null; try{ P=idlPred(m); K=idlPick(m,P); }catch(e){} if(!P||!K) continue;
    for(const c of K.all){ if(!c.o||c.o<1.05) continue; const cp=Math.min(liveCal(c.p).p,.99); if(cp>=(min||.72)) out.push({m,c,cp}); } }
  const seen=new Set(); return out.sort((a,b)=>b.cp-a.cp).filter(x=>!seen.has(x.m.id)&&seen.add(x.m.id));
}
// ---------- kartlar ----------
function botCard(x,i){ const {m,R}=x, t=ist(m.dt,{weekday:"short",hour:"2-digit",minute:"2-digit"}), lg=(x.f&&(x.f.cn||x.f.ln))||botLgName(m.lg);
  const inCp=CP.items.some(c=>c.k===cpKey(m)&&c.mk===R.k);
  return `<div class="bt-card t-${R.tier}"${omA(m)}><div class="bt-cm"><b>${esc(m.h)} - ${esc(m.a)}</b><small>${esc(t)} · ${esc(lg)}</small></div>
    <div class="bt-cp"><span class="bt-pick">${R.tier==="g"?"🔥 ":""}${esc(R.n)}</span><b>%${pc9(R.cp)}</b><i>${R.o?fO(R.o):"adil "+fO(1/R.cp)}</i></div>
    <div class="bt-cb"><button type="button" data-ba="add" data-i="${i}" class="${inCp?"on":""}">${inCp?"✓ KUPO'da":"+ KUPO"}</button><button type="button" data-ba="open" data-i="${i}">Maçı aç ›</button></div></div>`; }
function botLiveCard(x,i){ const {m,c,cp}=x;
  return `<div class="bt-card t-${cp>=.7?"g":"m"}"${omA(m)}><div class="bt-cm"><b>${esc(m.h)} ${m.hs}-${m.as} ${esc(m.a)}</b><small>🔴 ${esc(idlClockTxt(m))} · ${esc(m.comp||"")}</small></div>
    <div class="bt-cp"><span class="bt-pick">${cp>=.7?"🔥 ":""}${esc(c.n)}</span><b>%${pc9(cp)}</b><i>${fO(c.o)}</i></div>
    <div class="bt-cb"><button type="button" data-ba="ladd" data-i="${i}">+ KUPO</button><button type="button" data-ba="lopen" data-i="${i}">Maçı aç ›</button></div></div>`; }
function botRemember(list){ const d=istDay(new Date());
  for(const x of list){ const iid=x.f&&x.f.iid; if(!iid||BOT.st.oner.some(o=>o.iid===iid)) continue;
    BOT.st.oner.push({iid,day:istDay(x.m.dt),k:x.R.k,p:+x.R.cp.toFixed(3),o:x.R.o,lg:x.m.lg,h:x.m.h,a:x.m.a,at:d}); }
  BOT.st.oner=BOT.st.oner.slice(-250); botSave(); }
// ---------- öğrenme: önerilerimin sonucu kilitli arşivden puanlanır ----------
async function botGrade(){
  const today=istDay(new Date()), days=[...new Set(BOT.st.oner.filter(o=>o.ok==null&&o.day<=today).map(o=>o.day))].slice(-8);
  for(const d of days){ let A=null; try{ const r=await fetch(`data/archive/${d}.json`,{cache:"no-cache"}); if(r.ok) A=await r.json(); }catch(e){}
    if(!A) continue;
    for(const o of BOT.st.oner){ if(o.day!==d||o.ok!=null) continue; const r=A[String(o.iid)]; if(!r||r.hs==null||r.ok==null) continue;
      const h=r.hs,a=r.as; o.ok=o.k==="1"?h>a:o.k==="X"?h===a:o.k==="2"?h<a:o.k==="U"?h+a>2:o.k==="A"?h+a<3:null; o.s=`${h}-${a}`; } }
  const g=BOT.st.oner.filter(o=>o.ok!=null); BOT.st.karne={n:g.length,hit:g.length?g.filter(o=>o.ok).length/g.length:0};
  // hangi liglerde sana yaptığım öneriler tutmuyor? (en az 6 öneri) → o ligleri sıralamada geri it
  const by={}; g.forEach(o=>{ (by[o.lg]=by[o.lg]||[]).push(o.ok); });
  BOT.st.zayif=Object.entries(by).filter(([l,v])=>v.length>=6&&v.filter(Boolean).length/v.length<.45).map(([l])=>l);
  botSave();
}
// ---------- metin anlama (v43: yazım hatasına dayanıklı, Türkçe ek ayıklayan, bağlamı hatırlayan anlama katmanı) ----------
const NLU_SUF=["lerinden","larindan","lerinde","larinda","lerini","larini","inden","indan","leri","lari","nden","ndan","inde","inda","ler","lar","nin","nun","den","dan","ten","tan","yla","yle","de","da","te","ta","yi","yu","ye","ya","ni","nu","in","un","mi","mu","i","u","e","a"];
function nluStem(w){ if(w.length<=4) return w; for(const s of NLU_SUF) if(w.length-s.length>=4&&w.endsWith(s)) return w.slice(0,-s.length); return w; }
function nluFz(t,kw){ // t: kullanıcı kelimesi, kw: anahtar (ikisi de normalize); "!" ile biten anahtar yalnız önekle eşleşir
  if(kw.endsWith("!")){ kw=kw.slice(0,-1); return t===kw||t.startsWith(kw); }
  if(kw.length<=3) return t===kw;   // kısa anahtarlar (sa, hey, mac) yalnız birebir: "samsunspor" selam sayılmasın
  if(t===kw||t.startsWith(kw)) return true;
  if(kw.length>=4&&t.length>=kw.length-1){ const st=nluStem(t); if(st===kw||kw.startsWith(st)&&st.length>=4) return true;
    const lim=kw.length>=7?2:1; if(qLev(t.slice(0,kw.length),kw)<=lim) return true; }
  return false; }
// [anahtar, ağırlık] — ağırlık ne kadar özgülse o kadar yüksek
const NLU_I={
  kuponum:[["kupo",10],["kupoyu",10],["kupoda",10],["kupom",9],["kuponum",10],["listem!",10],["listemi!",10],["listemde!",10],["kuponumda",10],["kupondaki",9],["kuponumu",10],["kuponumun",10]],
  kupon:[["kupon",6],["liste",6],["kombine",6],["kombin",5],["maclik",3],["ikili",2],["uclu",2],["dortlu",2],["besli",2],["sistem",2]],
  canli:[["canli",7],["su an",6],["simdi oynanan",8],["oynanan!",7],["oynaniyor!",7],["oynayan!",6],["live",6],["mac ici",6],["devam eden",6]],
  karne:[["kac",3],["nasildi!",3],["nasil gecti",6],["basarili!",7],["dunku!",5],["dun",4],["tuttu!",4],["tutan!",4],["karne",7],["kac tut",7],["basari",7],["isabet",7],["tuttu mu",7],["istatistik",7],["performans",7],["rapor",4],["kac mac tut",8],["oranin ne",4]],
  risk_saglam:[["banko",7],["garanti",7],["kesin",7],["saglam",7],["guvenli",6],["yatmaz",7],["kasa",4]],
  risk_cesur:[["yuksek oran",9],["surpriz",7],["cesur",7],["riskli",6],["buyuk oran",9],["yuksek oranli",9],["bol para",6]],
  selam:[["selam",7],["merhaba",7],["mrb",6],["slm",6],["naber",6],["nasilsin!",6],["iyi aksam",6],["gunaydin",7],["hey",3],["sa",2]],
  tesekkur:[["tesekkur",8],["sagol",7],["sag ol",7],["eyv",6],["eyvallah",8],["helal",5],["cok iyi",4],["super",3],["harika",4],["efsane",4]],
  kayip:[["kaybet!",8],["kaybett!",8],["yatti!",8],["yandi!",7],["batti!",7],["tutmadi!",8],["kahrol!",6],["patladi!",7]],
  kazanc:[["kazandi!",8],["kazandim!",9],["vurdum!",7],["hepsi! tuttu!",10],["para! geldi!",8],["tuttu! ya!",8],["kuponum! tuttu!",10]],
  yardim:[["yardim",7],["ne yapabil",9],["neler yap",9],["nasil kullan",9],["komut",6],["ne ise yarar",8]],
  kim:[["kimsin",8],["oxx kim",8],["oxx nedir",8],["oxxai kim",8],["oxxai nedir",8],["sen kim",8],["robot mu",6],["yapay zeka",8],["adin ne",7],["bot mu",6]],
  espri:[["espri",7],["fikra",7],["saka",5],["guldur",7],["komik",5]],
  neden:[["neden",6],["niye",6],["nasil hesap",9],["neye gore",8],["nereden biliyor",8],["mantigi ne",8]],
  ekle:[["ekle",6],["hepsini ekle",10],["kupona ekle",9],["bunu ekle",9]],
  baska:[["baska",6],["diger",6],["bir tane daha",9],["daha var mi",8],["devam",4]],
  takimq:[["kim kazan",7],["kazanir!",6],["kazanacak!",6],["ne olur",3],["skor",3]],
  oner:[["oner",6],["tavsiye",6],["oynay!",4],["oynas!",4],["oynan!",3],["oynamal!",4],["sec",5],["goster",5],["listele",5],["getir",4],["bak",2],["ver!",2],["tahmin",5],["mac!",2],["bulten",5],["firsat",5],["hangi",2],["iyi mac",6],["ne var",3],["soyle",2],["sirad",6],["guclu",4],["bugun",2],["yarin",2],["aksam",2],["kazan",2]],
};
const NLU_MK=[["kg_yok",["kg yok","karsilikli gol yok","kg olmaz"]],["kg_var",["kg var","karsilikli gol","iki takim da gol","kg olur","kg"]],
  ["iy05",["ilk yari gol","iy gol","ilk yarida gol","iy 0 5"]],["u15",["1 5 ust","1 5 u"]],
  ["alt",["2 5 alt","alt!","az gol","golsuz","gol olmaz","gol cikmaz","az gollu"]],["ust",["2 5 ust","ust!","gollu","gol olacak","gol olur","bol gol","cok gol","gol yagmuru"]],
  ["msx",["beraber","beraberlik","berabere"]],["ms1",["ev sahibi kazan","ev sahibi"]],["ms2",["deplasman kazan","deplasman"]]];
const NLU_STOP=new Set(["oxx","oxxai","ganyan","altili","hipodrom","bulut","mac","maci","macini","maclari","ne","olur","oner","oneri","onerir","misin","mi","mu","tahmin","tahminin","bugun","yarin","kim","kazanir","kazanacak","icin","bu","aksam","nasil","sence","ve","ile","bir","bi","de","da","sonuc","sonucu","kac","gol","olsun","oynar","oynayalim","oynasam","var","yok","peki","ya","hangi","takim","kupon","kuponu","lig","ligi","ligde","bana","ver","lazim","acaba","olacak","ust","alt","kg","ilk","yari","canli","banko","kesin","maclar","maclarda","hafta","sonu","yap","yapar","yapsana","daha","oran","oranli","hepsi","hepsini","ekle","dun","neden","niye","gibi","guzel","iyi","en","cok","icinde","olan","olanlar","hangileri","lutfen","abi","kanka","usta","hocam","reis","bro","bisey","sey","dunya","zaman","kupasi","diyor","durum","durumda","bitecek","biter","biten","bitirir","gider","gecer","birsey","nedir","ne","midir","kural","kurali","istiyorum","istiyom","olsun","bakalim","bak","musun","misin","mi","mu"]);
let NLU_CC=null;   // bültendeki ülke/yarışma adlarından öğrenilen sözlük (ör. "polonya", "japonya")
function nluCountries(){ if(NLU_CC) return NLU_CC; const s=new Set();
  for(const f of FIXTURES){ const w=norm(f.cn||"").split(" ")[0]; if(w&&w.length>=4) s.add(w); } NLU_CC=s; return s; }
function nluPhraseAt(toks, ph){ const pw=ph.split(" ");   // eşleşen kelimelerin sırası (yoksa null)
  const pk=pw.length>1?pw.map(w=>w.length<=3&&!w.endsWith("!")?w+"!":w):pw;   // çok kelimeli ifadede kısa kelimeler önekle eşleşir ("robot mu" → "musun")
  for(let i=0;i+pk.length<=toks.length;i++){ if(pk.every((w,j)=>nluFz(toks[i+j],w))) return pk.map((_,j)=>i+j); } return null; }
function nluPhrase(toks, ph){ return !!nluPhraseAt(toks,ph); }
// YH-85: lig ifadesi önce birebir (yalnız Türkçe ek payıyla) aranır; bulanık eşleşme ancak birebir yoksa ("slovenya kupası" → Slovakya Kupası, "ligden 2" → Ligue 2 olmasın)
function nluFzExact(t,kw){ if(kw.endsWith("!")) return t.startsWith(kw.slice(0,-1)); return kw.length<=3?t===kw:(t===kw||t.startsWith(kw)); }
function nluLgExact(toks){ try{ for(const [k,v] of Object.entries(BOT_LG)){ if(!LEAGUES[v]) continue; const pw=norm(k).split(" "), pk=pw.length>1?pw.map(w=>w.length<=3&&!w.endsWith("!")?w+"!":w):pw;
    for(let i=0;i+pk.length<=toks.length;i++) if(pk.every((w,j)=>nluFzExact(toks[i+j],w))) return v; } }catch(e){} return null; }
function botIntent(raw, ctx){
  const low=String(raw).toLocaleLowerCase("tr"), s=norm(String(raw).slice(0,240)), toks=s.split(" ").filter(Boolean), has=r=>r.test(" "+s+" ");
  const nm=/(?:ad[ıi]m|ismim)\s+([a-zçğıöşü]{2,15})/.exec(low)||/bana\s+([a-zçğıöşü]{2,15})\s+de(?:sene|r misin|)\b/.exec(low);
  if(nm&&!/öner|oner|kupon|maç|mac|bir|ne/.test(nm[1])) return {t:"ad",v:nm[1],conf:9};
  // varlıklar
  let lg=nluLgExact(toks), cn=null; if(!lg) for(const [k,v] of Object.entries(BOT_LG)) if(LEAGUES[v]&&nluPhrase(toks,norm(k))){ lg=v; break; }
  if(!lg){ const C=nluCountries(); for(const t of toks){ if(t.length<4) continue; for(const c of C) if((t.startsWith(c)||c.length>=5&&t.length>=5&&c.startsWith(nluStem(t)))&&!NLU_STOP.has(t)){ cn=c; break; } if(cn) break; } }
  const day=has(/ yarin/)?"yarin":has(/ bu ?aksam| bu gece| aksam| gece /)?"aksam":has(/ bugun/)?"bugun":has(/ hafta ?sonu/)?"hs":null;
  const WN={tek:1,tekli:1,ikili:2,iki:2,uclu:3,uc:3,dortlu:4,dort:4,besli:5,bes:5};
  let n=+((/(\d)\s*(?:l[iu]|lik|luk|mac|maclik|li kupon)\b/.exec(s)||[])[1]||0); if(!n){ for(const t of toks) if(WN[t]&&/kupon|kombin|mac|li|lu/.test(s)){ n=WN[t]; break; } }
  const od=/(?:oran[ıi]?\s*|oranli\s*)(\d+(?:[.,]\d+)?)|(\d+(?:[.,]\d+)?)\s*oran/.exec(low.replace(/ı/g,"i")); const target=od?parseFloat((od[1]||od[2]).replace(",",".")):null;
  const mp=/%\s?(\d{2})|yuzde\s?(\d{2})/.exec(s.replace(/ /g," ")+" "+low); const minP=mp?(+(mp[1]||mp[2]))/100:null;
  let market=null; for(const [k,phs] of NLU_MK){ if(phs.some(ph=>nluPhrase(toks,ph))){ market=k; break; } }
  // niyet puanları
  // her kelime bir niyete en fazla bir kez puan verir (en ağır anahtarı sayılır)
  const sc={}; for(const [k,L] of Object.entries(NLU_I)){ const used=new Set(); let v=0;
    for(const [ph,w] of L.slice().sort((a,b)=>b[1]-a[1])){ const at=nluPhraseAt(toks,ph); if(at&&!at.every(i=>used.has(i))){ v+=w; at.forEach(i=>used.add(i)); } } if(v) sc[k]=v; }
  if(sc.kuponum&&sc.kupon) delete sc.kupon;
  if(sc.kazanc&&sc.kuponum) delete sc.kuponum;
  if(sc.kayip&&sc.kuponum) delete sc.kuponum;
  const best=Object.entries(sc).sort((a,b)=>b[1]-a[1])[0]||[null,0]; BOT._sc=sc;
  // takım
  const lgW=new Set(); for(const k of Object.keys(BOT_LG)) for(const w of norm(k).split(" ")) if(w.length>=3) lgW.add(w);
  const isKw=t=>[...lgW].some(w=>nluFz(t,w))||(cn&&t.startsWith(cn))||nluCountries().has(nluStem(t))||Object.values(NLU_I).some(L=>L.some(([ph])=>ph.split(" ").some(w=>nluFz(t,w))))||NLU_MK.some(([,phs])=>phs.some(ph=>ph.split(" ").some(w=>w.length>=3&&nluFz(t,w))));
  const macW=t=>/^mac(a|i|in|ini|ta|tan|taki|lar|lari|larda|larin|larini|lardan|lik|imiz)?$/.test(t);
  let L=null; const tq=toks.filter(t=>t.length>=3&&!NLU_STOP.has(t)&&!macW(t)&&!isKw(t)&&!(cn&&nluFz(t,cn))).join(" ");
  if(tq.length>=3&&!lg){ // sıkı takım eşleşmesi: kelime takım adının başı olmalı (yazım hatasında en fazla 1 harf)
    const PL=Pick.list(), tw=tq.split(" ").filter(w=>w.length>=4);
    const hit=(w,name)=>qTok(name).some(t=>t.length>=3&&(t.startsWith(w)||w.startsWith(t)&&t.length>=5||(w.length>=5&&qLev(w,t.slice(0,w.length))<=1)));
    let bestN=0; for(const m of PL){ const k=tw.filter(w=>hit(w,m.h)||hit(w,m.a)).length; if(k>bestN){ bestN=k; L=[m]; } else if(k&&k===bestN) L.push(m); }
    if(!bestN||!L||L.length>6) L=null; }
  const E={lg,cn,day,n,target,minP,market};
  const unk=toks.filter(t=>t.length>=3&&!NLU_STOP.has(t)&&!macW(t)&&!isKw(t)&&!(L&&L.some(m=>qMatch(t,[m.h,m.a])))).length;
  const ent=!!(lg||cn||day||n||target||minP||market);
  const top=best[0], conf=best[1];
  if(top==="kuponum"||top==="kayip"||top==="kazanc"||top==="karne"&&conf>=7) return Object.assign({t:top,conf},E);
  if(L&&!["kupon","canli","yardim","kim","risk_saglam","risk_cesur","karne","espri","tesekkur"].includes(top)) return Object.assign({t:"takim",L,conf:8},E);
  if(top==="ekle"&&ctx) return {t:"ekle",conf,all:!!sc.ekle&&/hepsi/.test(s)};
  if(top==="neden"&&ctx) return {t:"neden",conf};
  if(top==="baska"&&ctx) return Object.assign({},ctx,{t:ctx.t,more:(ctx.more||0)+4,conf,follow:true},ent?E:{});
  if(top==="risk_saglam"||top==="risk_cesur") return Object.assign({t:"risk",v:top==="risk_saglam"?"saglam":"cesur",conf},E);
  if(top&&conf>=5&&top!=="oner"&&top!=="takimq") return Object.assign({t:top,conf},E);
  if((top==="oner"||top==="takimq")&&(conf>=4||unk===0)||(top&&top!=="oner"&&top!=="takimq"&&conf>=4)) return Object.assign({t:"oner",next:/sirad|ilk mac|en yakin/.test(s),conf},E);
  // bağlamdan devam: "peki yarın?", "premier lig olsun", "kg var olanlar"
  if(ent&&unk===0&&ctx&&["oner","kupon","risk","takim"].includes(ctx.t)){ const b=Object.assign({},ctx); ["more"].forEach(k=>delete b[k]);
    for(const k of Object.keys(E)) if(E[k]!=null&&E[k]!==0) b[k]=E[k]; if(b.t==="takim"&&!(b.L&&E.market)) b.t="oner"; return Object.assign(b,{conf:5,follow:true}); }
  if(ent&&unk===0) return Object.assign({t:target||n?"kupon":"oner",conf:4},E);
  return {t:"bilinmez",conf:0};
}
function botWindow(day){ const now=Date.now(), d0=new Date(new Date().toLocaleString("en-US",{timeZone:"Europe/Istanbul"}));
  const midnight=now+((24-d0.getHours())*3600-d0.getMinutes()*60-d0.getSeconds())*1e3;
  if(day==="bugun") return {from:now,to:midnight};
  if(day==="aksam") return {from:Math.max(now,midnight-6*3600e3),to:midnight+2*3600e3};
  if(day==="yarin") return {from:midnight,to:midnight+864e5};
  if(day==="hs") return {from:now,to:now+3*864e5};
  return {from:now,to:now+(BOT._lg?4*864e5:36*3600e3)};   // lig istendiyse hafta içine yayılan maçlar da gelsin
}
// ---------- cevaplar ----------
const BOT_J={
  selam:["Selam{ad}! Ben OXXai. Bülteni senin için tarıyorum; \"sıradaki maçı öner\" demen yeter.","Hoş geldin{ad}! Kahveni al, ben de en yüksek olasılıklı maçları getireyim ☕","Merhaba{ad}! Bugün hangi ligde gol avına çıkıyoruz? ⚽"],
  tesekkur:["Rica ederim{ad}! Tutarsa paylaşırız, tutmazsa bir sonrakine bakarız 😉","Ne demek{ad}, ben buradayım. Bir daha sorarsan yine hesaplarım 🤓","Eyvallah! Benim işim olasılık, seninki sabır 😄"],
  kayip:["Geçmiş olsun{ad} 😔 Futbolda %80 bile her 5 maçtan 1'inde yatar, bu işin doğası. Bugünlük bütçeni aşma, yarın taze bülten var.","Top yuvarlak{ad}, en sağlam tahmin bile bazen yatar 🌧️ Kaybı kovalamak en pahalı hatadır; mola verip yarın bakalım mı?","Üzülme{ad}. Kalecinin günü olur, VAR'ın günü olur... Yarın daha seçici oynayalım: sadece 🔥 olanlar."],
  kazanc:["Helal olsun{ad}! 🎉 Taç bugün sende 👑 Kazancın bir kısmını kenara koy, sonra tekrar bakarız 😉","Vuruşu yaptın{ad}! 🥳 Ama hatırla: olasılık tutunca dahi, tutmayınca şanssızız — bu işte dengeyi koru.","İşte bu! ⚡ Bunu Power Now kutlaması sayıyorum{ad}."],
  bilinmez:["Bunu tam anlayamadım{ad} 🤔 \"bugün hangi maçlar öne çıkıyor\", \"3 maçlık liste\", \"canlı\" ya da bir takım adı yazabilirsin.","OXXai'nin kafası biraz karıştı 🤔 Takım adı yaz ya da aşağıdaki düğmelerden birini seç."],
  espri:["Hakem neden yapay zekâyı kıskanır? Çünkü OXXai maçı bin kez oynatır ama hiç düdük çalmaz 😄","Benim favori takımım? Olasılık FC. Hiç küme düşmez, ama bazen yağmur yağdırır 🌧️","Bana \"kesin maç\" diyenlere bir cevabım var: kesin olan tek şey uzatmada 3 dakika eklenmesi ⏱️"],
};
function bj(k){ return rnd(BOT_J[k]).replace(/\{ad\}/g,botName()); }
// ---------- 🧠 Akıllı mod: telefonda çalışan açık kaynak dil modeli (WebLLM + Qwen 3.5, Apache 2.0) ----------
// İsteğe bağlıdır; bir kez indirilir, sonra internetsiz ve ücretsiz çalışır. Rakamları ASLA model üretmez:
// model yalnız mesajı anlar (niyet, takım, lig, gün...) ve serbest sohbete kısa cevap verir; öneriler OXXai motorundan gelir.
const BRAIN_MB={hafif:424,guclu:1059};   // indirme boyutları (MB)
const WEBLLM_URL="https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.85/+esm";
const BRAIN={ st:"off", eng:null, prog:0, txt:"", id:"", err:"",
  M:{hafif:{n:"Hafif",b:"Qwen3.5-0.8B",mb:BRAIN_MB&&BRAIN_MB.hafif},guclu:{n:"Güçlü",b:"Qwen3.5-2B",mb:BRAIN_MB&&BRAIN_MB.guclu}},
  pref(){ try{ return localStorage.getItem("bx-brain")||""; }catch(e){ return ""; } },
  ready(){ return this.st==="ready"&&!!this.eng; } };
const BRAIN_SYS=`Sen OXXai adlı futbol tahmin uygulamasının Türkçe sohbet asistanısın; adın OXXai. Kullanıcının mesajını anla ve YALNIZCA tek satır JSON döndür.
Alanlar:
"niyet": şunlardan biri:
 oner (maç önerisi, tahmin, ne oynayalım), kupon (kupon/kombine hazırla), canli (şu an oynanan maçlar), takim (belirli bir takımın maçı),
 karne (dünkü/genel başarı, kaç tuttu), kuponum (kullanıcının kuponu), risk_saglam (banko, garanti, kesin maç), risk_cesur (yüksek oran, sürpriz),
 selam, tesekkur, kayip (kaybettim, yattı), kazanc (kazandım, tuttu), yardim (neler yapabilirsin), espri (şaka, fıkra), kim (sen kimsin), sohbet (diğer her şey)
"takim": geçen takım adı yoksa "", "lig": geçen lig/ülke yoksa "", "gun": bugun|aksam|yarin|"" , "adet": kupondaki maç sayısı yoksa 0,
"pazar": ms1|msx|ms2|ust|alt|kg_var|kg_yok|"" ,
"cevap": yalnız niyet sohbet ise en fazla 2 cümlelik samimi, esprili Türkçe cevap; diğer niyetlerde "". Asla oran, yüzde veya skor uydurma.
Örnek: {"niyet":"kupon","takim":"","lig":"süper lig","gun":"yarin","adet":3,"pazar":"","cevap":""}`;
async function brainSupport(){ try{ if(!("gpu" in navigator)) return null; const a=await navigator.gpu.requestAdapter(); if(!a) return null; return {f16:a.features.has("shader-f16")}; }catch(e){ return null; } }
async function brainLoad(kind){
  if(BRAIN.st==="loading") return; const sup=await brainSupport();
  if(!sup){ BRAIN.st="nogpu"; brainUI(); return; }
  const M=BRAIN.M[kind]||BRAIN.M.hafif, id=M.b+(sup.f16?"-q4f16_1-MLC":"-q4f32_1-MLC");
  BRAIN.st="loading"; BRAIN.prog=0; BRAIN.txt="Hazırlanıyor…"; BRAIN.err=""; brainUI();
  try{
    const W=await import(WEBLLM_URL);
    const wk=new Worker("brain-worker.js",{type:"module"});
    BRAIN.eng=await W.CreateWebWorkerMLCEngine(wk,id,{initProgressCallback:r=>{ BRAIN.prog=r.progress||0; BRAIN.txt=r.text||""; brainUI(); }});
    BRAIN.st="ready"; BRAIN.id=id; BRAIN.nf=0; try{ localStorage.setItem("bx-brain",kind); }catch(e){}
    setTimeout(()=>{ const b=$("botBrain"); if(b&&BRAIN.ready()) b.hidden=true; },1800);
    try{ if(navigator.storage&&navigator.storage.persist) navigator.storage.persist(); }catch(e){}
  }catch(e){ BRAIN.st="error"; BRAIN.err=String(e&&e.message||e).slice(0,160); BRAIN.eng=null; }
  brainUI();
}
async function brainOff(del){ const id=BRAIN.id; try{ if(BRAIN.eng) await BRAIN.eng.unload(); }catch(e){}
  BRAIN.eng=null; BRAIN.st="off"; try{ localStorage.removeItem("bx-brain"); }catch(e){}
  if(del&&id){ try{ const W=await import(WEBLLM_URL); await W.deleteModelAllInfoInCache(id); toast("Yapay zekâ modeli telefondan silindi"); }catch(e){} }
  brainUI(); }
async function brainAsk(raw){
  if(!BRAIN.ready()) return null;
  const sys=BRAIN_SYS+(BOT.st.ad?`\nKullanıcının adı: ${BOT.st.ad}.`:"");
  const msgs=[{role:"system",content:sys},...(BOT.hist||[]).slice(-4),{role:"user",content:String(raw).slice(0,300)}];
  const call=async json=>{ const r=await BRAIN.eng.chat.completions.create(Object.assign({messages:msgs,temperature:0,max_tokens:140,extra_body:{enable_thinking:false}},json?{response_format:{type:"json_object"}}:{}));
    return r.choices[0].message.content||""; };
  // Telefon belleği yetmezse GPU düşebilir: 25 sn'de cevap yoksa normal moda dön, 2 hatada modeli kapat
  const tmo=(pr)=>Promise.race([pr,new Promise((_,rj)=>setTimeout(()=>rj(new Error("zaman aşımı")),25000))]);
  const fail=e=>{ BRAIN.nf=(BRAIN.nf||0)+1; if(BRAIN.nf>=2){ BRAIN.eng=null; BRAIN.st="error"; BRAIN.err="Telefonun belleği bu modele yetmedi; Hafif modu dene. Normal mod çalışıyor."; brainUI(); } return null; };
  let t=""; try{ t=await tmo(call(true)); }catch(e){ if(/zaman|lost|dropped|device/i.test(String(e&&e.message||e))) return fail(e); try{ t=await tmo(call(false)); }catch(e2){ return fail(e2); } }
  BRAIN.nf=0;
  try{ const j=JSON.parse(t.slice(t.indexOf("{"),t.lastIndexOf("}")+1)); return j&&typeof j==="object"?j:null; }catch(e){ return null; }
}
function brainToIntent(J,prev){
  const NI={oner:"oner",kupon:"kupon",canli:"canli",takim:"takim",karne:"karne",kuponum:"kuponum",selam:"selam",tesekkur:"tesekkur",kayip:"kayip",kazanc:"kazanc",yardim:"yardim",espri:"espri",kim:"kim",sohbet:"sohbet"};
  let t=NI[J.niyet]||(J.niyet==="risk_saglam"||J.niyet==="risk_cesur"?"risk":"sohbet");
  const I={t,conf:6,brain:true};
  if(t==="risk") I.v=J.niyet==="risk_saglam"?"saglam":"cesur";
  const lgq=norm(J.lig||""); if(lgq){ for(const [k,v] of Object.entries(BOT_LG)) if(LEAGUES[v]&&(lgq.includes(norm(k))||norm(k).includes(lgq))){ I.lg=v; break; } if(!I.lg) I.cn=lgq.split(" ")[0]; }
  if(["bugun","aksam","yarin"].includes(J.gun)) I.day=J.gun;
  if(+J.adet>=1&&+J.adet<=8) I.n=+J.adet;
  const MK={ms1:"ms1",msx:"msx",ms2:"ms2",ust:"ust",alt:"alt",kg_var:"kg_var",kg_yok:"kg_yok"}; if(MK[J.pazar]) I.market=MK[J.pazar];
  if(J.takim){ const L=Pick.list().filter(m=>qMatch(J.takim,[m.h,m.a])); if(L.length&&L.length<=6){ I.L=L; if(t==="oner"||t==="sohbet") I.t="takim"; } }
  if(I.t==="takim"&&!I.L) I.t="oner";
  if(I.t==="sohbet") I.cevap=String(J.cevap||"").replace(/%\s?\d+|\b\d+[.,]\d+\b/g,"").slice(0,400);
  return I;
}
function brainUI(){ const box=$("botBrain"); const btn=$("botBrainBtn");
  if(btn){ btn.classList.toggle("on",BRAIN.ready()); btn.textContent=BRAIN.st==="loading"?`🧠 %${Math.round(BRAIN.prog*100)}`:BRAIN.ready()?"🧠 Akıllı":"🧠"; }
  if(!box||box.hidden) return;
  const mb=k=>BRAIN.M[k].mb?`~${BRAIN.M[k].mb>=1000?(BRAIN.M[k].mb/1000).toFixed(1).replace(".",",")+" GB":Math.round(BRAIN.M[k].mb)+" MB"}`:"";
  let h=`<b>🧠 Akıllı mod</b><p>Telefonunda çalışan açık kaynak yapay zekâ (Qwen 3.5, Apache 2.0 lisans). Mesajını gerçekten anlar, serbest soruları cevaplar. Bir kez indirilir, sonra <b>internetsiz ve ücretsiz</b> çalışır; hiçbir sunucuya mesaj gönderilmez. Öneri ve yüzdeler yine OXXai motorundan gelir.</p>`;
  if(BRAIN.st==="loading") h+=`<div class="br-bar"><i style="width:${Math.round(BRAIN.prog*100)}%"></i></div><small>${esc(BRAIN.txt.slice(0,120))}</small>`;
  else if(BRAIN.ready()) h+=`<p class="br-ok">✅ Açık · ${esc(BRAIN.id.split("-q")[0])}</p><div class="br-b"><button type="button" data-br="off">Kapat</button><button type="button" data-br="del">Kapat ve sil</button></div>`;
  else if(BRAIN.st==="nogpu") h+=`<p class="br-err">Bu tarayıcı telefonda yapay zekâ çalıştırmayı (WebGPU) desteklemiyor. iPhone'da iOS 26 ve Safari, Android'de güncel Chrome gerekir. Normal mod çalışmaya devam ediyor.</p>`;
  else h+=`${BRAIN.st==="error"?`<p class="br-err">Yüklenemedi: ${esc(BRAIN.err)}</p>`:""}<div class="br-b"><button type="button" data-br="hafif">Hafif ${mb("hafif")}<small>hızlı, her telefona</small></button><button type="button" data-br="guclu">Güçlü ${mb("guclu")}<small>daha iyi anlar, yeni telefonlar</small></button></div><small>Wi-Fi önerilir. İndirme bir kez yapılır.</small>`;
  box.innerHTML=h;
  box.querySelectorAll("[data-br]").forEach(b=>b.onclick=()=>{ const a=b.dataset.br; buzz(8); if(a==="off") brainOff(false); else if(a==="del") brainOff(true); else brainLoad(a); });
}
function botWhyHtml(x){ const {m,f,R,p}=x; if(!R) return "";
  const io={"1":f&&f.odds&&f.odds[0],"X":f&&f.odds&&f.odds[1],"2":f&&f.odds&&f.odds[2],"U":f&&f.ou&&f.ou[0],"A":f&&f.ou&&f.ou[1],"KGV":f&&f.ikg&&f.ikg[0],"KGY":f&&f.ikg&&f.ikg[1]}[R.k];
  const L=[]; L.push(`<b>${esc(m.h)} - ${esc(m.a)} · ${esc(R.n)}</b>`);
  if(io){ const all=R.k==="U"||R.k==="A"?f.ou:R.k==="KGV"||R.k==="KGY"?f.ikg:f.odds; const ov=all.reduce((a,o)=>a+1/o,0); L.push(`💹 İddaa oranı ${fO(io)}: piyasa marjı çıkarılınca piyasa bu sonuca <b>%${pc9(1/io/ov)}</b> veriyor.`); }
  if(p&&p.lh!=null) L.push(`⚽ Gol beklentisi: ${esc(m.h)} <b>${fO(p.lh)}</b>, ${esc(m.a)} <b>${fO(p.la)}</b> (lig ortalaması, iç/dış saha gücü, son form ve piyasa birlikte).`);
  if(p&&p.ft) L.push(`🎯 En olası skor ${esc(p.ft)}${p.ht?`, ilk yarı ${esc(p.ht)}`:""}.`);
  if(R.cn) L.push(`📒 Geçmişte bu güven seviyesindeki <b>${R.cn}</b> öneriden ${trYz(Math.round((R.ch||0)*100))} tuttu; gösterdiğim %${pc9(R.cp)} bu gerçek sonuçlara göre düzeltilmiş olasılık.`);
  else L.push(`📒 Gösterdiğim %${pc9(R.cp)}, model ile piyasanın birleşik olasılığı.`);
  L.push(`<small>Yani "kesin" değil: 10 benzer maçın yaklaşık ${Math.round(R.cp*10)}'unda tutması beklenir.</small>`);
  return L.join("<br>"); }
// KUPO (kullanıcının tahmin listelerinin markası): "KUPO'yu aç", "kupo'larım", "kupoya ekle" gibi yazımları
// sohbetin eski "kupon" çekimleriyle aynı anlaması için girdiyi çevirir. Yalnız girdi; görünür metne dokunmaz.
function kupoIn(raw){ const W="A-Za-zÇĞİÖŞÜçğıöşüâîû", V="aeıioöuüâîû";
  return String(raw==null?"":raw).replace(new RegExp(`(^|[^0-9${W}])kupo(?:['’\`´] ?([${W}]+)|([${W}]*))(?![0-9${W}])`,"gi"),(m,pre,sa,sb)=>{
    const x=String(sa!=null?sa:(sb||"")).toLocaleLowerCase("tr"); if(sa==null&&x[0]==="n") return m;
    let y; if(!x) y=""; else if(/^[ysn]/.test(x)&&x.length>1&&V.includes(x[1])) y=x.slice(1); else if(x[0]==="m"||x[0]==="n") y="u"+x; else y=x;
    return pre+"kupon"+y; }); }
window.kupoIn=kupoIn;
async function botAnswer(raw){
  let I=botIntent(raw,BOT.ctx);
  if(BRAIN.ready()&&(I.t==="bilinmez"||(I.conf<6&&!I.follow&&I.t!=="ad"))){ const J=await brainAsk(raw); if(J){ const B=brainToIntent(J,I); if(!(I.t!=="bilinmez"&&B.t==="sohbet")) I=B; } }
  BOT._lg=!!(I.lg||I.cn); BOT.st.n++; BOT.st.son=istDay(new Date());
  if(I.lg){ BOT.st.lg[I.lg]=(BOT.st.lg[I.lg]||0)+1; }
  const R={html:"",chips:null,ctx:null}; const C=BOT.ctx||{};
  const lgTxt=I.lg?botLgName(I.lg):I.cn?I.cn.charAt(0).toLocaleUpperCase("tr")+I.cn.slice(1):"";
  const MKN={ms1:"MS 1",msx:"beraberlik",ms2:"MS 2",ust:"2,5 Üst",alt:"2,5 Alt",kg_var:"KG Var",kg_yok:"KG Yok",iy05:"ilk yarı gol",u15:"1,5 Üst"};
  const opt=()=>Object.assign({lg:I.lg,cn:I.cn,market:I.market,minP:I.minP},botWindow(I.day));
  switch(I.t){
    case "ad": BOT.st.ad=I.v.charAt(0).toLocaleUpperCase("tr")+I.v.slice(1); R.html=`Tanıştığıma memnun oldum <b>${esc(BOT.st.ad)}</b>! 🤝 Artık seni adınla çağıracağım. Sevdiğin ligi söylersen (ör. "Süper Lig severim") önerilerimi ona göre sıralarım.`; break;
    case "selam": { R.html=bj("selam"); const k=BOT.st.karne; if(k.n>=5) R.html+=`<br><small>Bu arada sana önerdiğim ${k.n} maçın ${trYz(Math.round(k.hit*100))} tuttu 📒</small>`; break; }
    case "tesekkur": R.html=bj("tesekkur"); break;
    case "kayip": R.html=bj("kayip")+`<div class="bt-note">18+ · Tahmin eğlence içindir. Kaybı telafi etmek için daha yüksek tutar yatırma.</div>`; R.chips=["Sadece 🔥 olanlar","Dünkü karne"]; break;
    case "kazanc": R.html=bj("kazanc"); break;
    case "espri": R.html=bj("espri"); break;
    case "sohbet": R.html=I.cevap?esc(I.cevap)+`<br><small>🧠 Akıllı mod</small>`:bj("bilinmez"); R.chips=["Sıradaki maçı öner","3 maçlık liste yap","Canlı"]; break;
    case "kim": R.html=`Ben <b>OXXai</b> — OXXai uygulamasının sohbet asistanıyım. Hiçbir sunucuya bağlanmam, tamamen telefonunda çalışırım; bu yüzden bedava ve hızlıyım. Rakamlarım OXXai modelinden, iddaa oranlarından ve maçtan önce kilitlenen arşivden gelir.${BRAIN.ready()?" Şu an 🧠 Akıllı mod açık: mesajlarını telefonundaki açık kaynak yapay zekâ ile anlıyorum.":" Üstteki 🧠 düğmesiyle telefonda çalışan açık kaynak yapay zekâyı (Akıllı mod) açabilirsin."}`; break;
    case "yardim": R.html=`Bana şunları yazabilirsin (yazım hatası olsa da anlarım):<ul class="bt-ul"><li><b>sıradaki maçı öner</b> · <b>bu akşam hangi maçlar</b> · <b>yarın</b></li><li><b>3 maçlık liste yap</b> · <b>Süper Lig'den 2 maçlık liste</b> · <b>yarın için 3 maç</b></li><li><b>KG var olacak maçlar</b> · <b>gol olacak maç</b> · <b>az gollü maçlar</b> · <b>%80 üstü</b></li><li><b>canlı</b> → şu an oynanan maçlarda %72+ seçimler</li><li><b>en güvenli</b> · <b>yüksek oran</b></li><li>takım adı: <b>Galatasaray maçında gol olur mu</b></li><li><b>neden?</b> → son önerinin gerekçesi · <b>başka</b> · <b>hepsini ekle</b> · <b>peki yarın?</b></li><li><b>dünkü karne</b> · <b>listem</b> · <b>adım Deniz</b></li></ul>`; break;
    case "ekle": { const L=C.pre||[]; if(!L.length){ R.html="Ekleyecek bir öneri yok; önce \"maç öner\" ya da \"3 maçlık liste\" de 📋"; break; }
      const A=I.all?L:L.slice(0,1); let n=0; for(const x of A){ if(!CP.items.some(c=>c.k===cpKey(x.m)&&c.mk===x.R.k)){ cpToggle(x.m,x.R.k,+(x.R.o||(1/x.R.cp).toFixed(2)),x.R.cp); n++; botLearnPick(x.m); } }
      try{ paintCoupon(); }catch(e){} const st=cpStats(); R.html=n?`${n} seçim KUPO'ya eklendi 📋 KUPO'nda artık ${st.n} maç var.`:"Bunlar zaten KUPO'nda 😉"; R.chips=["Listeyi aç","Listem"]; break; }
    case "neden": { const x=(C.pre||[])[0]; R.html=x?botWhyHtml(x):"Hangi öneriyi soruyorsun? Önce bir maç önereyim, sonra \"neden\" de 🙂"; R.ctx=C.pre?{pre:C.pre}:null; break; }
    case "risk": BOT.st.risk=I.v;
      R.html=I.v==="saglam"?`Tamam${botName()}, <b>sağlam mod</b> 🛡️ En yüksek olasılıklı maçları öne alıyorum. Ama dürüst olayım: futbolda "kesin" yok; %85 bile 7 maçta 1 yatar.`
        :I.v==="cesur"?`<b>Cesur mod</b> açık 🚀 Oranı 1,55 ve üstü, olasılık × oran dengesi iyi olan seçimleri öne alacağım. Daha çok kazandırır, daha sık yatar — bunu bilerek 😉`
        :`<b>Dengeli mod</b> ⚖️ Olasılık öncelikli, oran 1,20 ve üstü.`;
      if(I.v!=="orta"){ const L=botPre(opt()).slice(0,4); if(L.length){ R.html+=`<div class="bt-cards">${L.map(botCard).join("")}</div>`; R.ctx={pre:L}; botRemember(L); } }
      break;
    case "kuponum": { const st=cpStats(); R.html=st.n?`Listende <b>${st.n} maç</b> var. ${CP.items.length?`Birlikte tutma olasılığı OXXai'ye göre <b>%${pc9(CP.items.reduce((a,c)=>a*(c.p||.5),1))}</b>.`:""} ${st.n>4?"Çok maçlı liste zor tutar; 2-3 maçta kalmak olasılığı ciddi artırır.":""}`:`Listen boş${botName()}. "3 maçlık liste yap" dersen hemen hazırlarım 📋`; R.chips=["Listeyi aç","3 maçlık liste yap"]; break; }
    case "karne": { await botGrade(); const L=typeof lastFull==="function"?lastFull():null, k=BOT.st.karne;
      let h=""; if(L){ const g=L.guclu&&L.guclu.n?L.guclu:null; h+=`📒 ${L.d===istDay(new Date(Date.now()-864e5))?"Dün":L.d} OXXai ${L.n} maç önerdi, <b>%${Math.round(L.hit*100)}</b>'${trSfx(Math.round(L.hit*100))} tuttu.${g?` Güçlü (%70+) önerilerde <b>%${Math.round(g.hit*100)}</b> (${Math.round(g.hit*g.n)}/${g.n}).`:""}`; }
      else { const T=DAILY&&DAILY.toplam; h+=T&&T.n?`📒 Kilitli arşivde şimdiye kadar ${T.n} öneri puanlandı: <b>%${Math.round(T.hit*100)}</b> tuttu${T.guclu_n?`; güçlü (%70+) önerilerde <b>%${Math.round(T.guclu_hit*100)}</b> (${Math.round(T.guclu_hit*T.guclu_n)}/${T.guclu_n})`:""}. Tam günlük karne maçlar bittikçe oluşuyor.`:"Henüz puanlanmış öneri yok; maçlar bittikçe kilitli arşivden puanlanıyor."; }
      h+=k.n?`<br>🤝 Sana özel: önerdiğim ${k.n} maçtan <b>${Math.round(k.hit*k.n)}</b>'${trSfx(Math.round(k.hit*k.n))} tuttu (%${Math.round(k.hit*100)}).`:`<br>Sana önerdiğim maçlar bitince kendi karnemi de tutacağım.`;
      R.html=h; R.chips=["Bugünün öne çıkanları","Sonuçlar"]; break; }
    case "canli": { if(!IDL.ok[1]) { try{ await IDL.load(1,true); }catch(e){} }
      const L=botLive(I.minP||.72).slice(0,5);
      R.html=L.length?`Şu an ${IDL.live[1].length} canlı maçı taradım${botName()} 🔴 Olasılığı en yüksek canlı seçimler:<div class="bt-cards">${L.map(botLiveCard).join("")}</div><div class="bt-note">Canlı oranlar saniyeler içinde değişir; piyasa bu dakikada oranları kapatmış olabilir.</div>`
        :`${IDL.live[1].length} canlı maçı taradım ama şu an %${Math.round((I.minP||.72)*100)}'yi geçen açık oranlı seçim yok. Zorlamayalım${botName()} — bazen en iyi tahmin beklemektir 😌`;
      R.ctx={live:L}; R.chips=["Power Now","Bugünün öne çıkanları"]; break; }
    case "kupon": { const L=botPre(opt()).slice(I.more||0); let sel=[];
      if(I.target&&I.target>1.2){ const A=botPre(Object.assign(opt(),{minO:1.1})).filter(x=>x.R.o); let bestS=null,bp=0;
        for(let k=2;k<=6;k++){ const t=Math.pow(I.target,1/k), C=A.filter(x=>x.R.o>=t*.7&&x.R.o<=t*2).sort((a,b)=>b.R.cp-a.R.cp);
          const pick=[]; let o=1; for(const x of C){ if(pick.length>=k) break; if(pick.some(y=>y.m===x.m)) continue;
            const need=Math.pow(I.target/o,1/(k-pick.length)); if(x.R.o<need*.93) continue; pick.push(x); o*=x.R.o; }
          if(pick.length===k&&o>=I.target*.9&&o<=I.target*1.5){ const pp=pick.reduce((a,x)=>a*x.R.cp,1); if(pp>bp){ bp=pp; bestS=pick; } } }
        sel=bestS||[];
        if(!sel.length){ R.html=`${I.target.toLocaleString("tr-TR")} oranlı KUPO'yu en fazla 6 sağlam maçla tutturamadım${botName()}. Daha düşük oran ya da "yüksek oran" moduyla deneyelim mi?`; R.chips=["Cesur tahminler","3 maçlık liste yap"]; break; } }
      else sel=L.slice(0,Math.min(Math.max(I.n||3,2),6));
      if(sel.length<2){ R.html=`${lgTxt?lgTxt+" için ":""}${I.market?MKN[I.market]+" ":""}bu aralıkta listeye koyacak kadar sağlam maç bulamadım${botName()}. Başka gün ya da lig deneyelim mi?`; R.chips=["Yarın için liste","Canlı"]; break; }
      const p=sel.reduce((a,x)=>a*x.R.cp,1), o=sel.reduce((a,x)=>a*(x.R.o||1/x.R.cp),1);
      R.html=`İşte ${sel.length} maçlık tahmin listen${botName()} 📋${lgTxt||I.market?` (${esc([lgTxt,I.market?MKN[I.market]:""].filter(Boolean).join(" · "))})`:""}<div class="bt-cards">${sel.map(botCard).join("")}</div>
        <div class="bt-tot"><span>Birlikte tutma olasılığı <b>%${pc9(p)}</b></span></div><button type="button" class="bt-all" data-ba="all">+ Hepsini KUPO'ya ekle</button>
        ${p<.35?`<div class="bt-note">Dürüst not: ${sel.length} maç birlikte zor tutar. 2 maçlık liste olasılığı belirgin artırır.</div>`:""}`;
      R.ctx={pre:sel}; botRemember(sel); R.chips=["Neden bunlar?",`${sel.length>2?2:3} maçlık liste`,"Başka","Cesur tahminler"]; break; }
    case "takim": { const L=I.L.slice(0,3), cards=[], extra=[]; for(const m of L){ BOT.st.tm[norm(m.h)]=(BOT.st.tm[norm(m.h)]||0)+.5; BOT.st.tm[norm(m.a)]=(BOT.st.tm[norm(m.a)]||0)+.5;
        if(m.live){ const lv=m.iid&&IDL.byId[1][m.iid]; if(lv){ const P=idlPred(lv),K=idlPick(lv,P); if(K){ const cp=Math.min(liveCal(K.best.p).p,.99); cards.push({live:{m:lv,c:K.best,cp}}); continue; } } }
        const f=m.src==="fx"?FIXTURES.find(x=>x.lg===m.lg&&x.h===m.h&&x.a===m.a):fxOdds(m); let p=null; try{ p=quickPred(m,f); }catch(e){}
        if(!p) continue;
        let Rr=null; if(I.market&&p.pm){ Rr=mktPick(p,f,I.market); if(Rr) cards.push({mk:{m,f,R:Rr,p}}); if(Rr) extra.push(`<p>${Rr.cp>=.58?"✅":"⚠️"} <b>${esc(m.h)} - ${esc(m.a)}</b> · ${esc(Rr.n)}: <b>%${pc9(Rr.cp)}</b>${Rr.o?` (oran ${fO(Rr.o)})`:""}. ${Rr.cp>=.7?"Güçlü görünüyor.":Rr.cp>=.58?"Makul.":Rr.cp>=.45?"Yazı tura gibi, dikkat.":"Olası değil, önermem."}</p>`); }
        const R0=recOf(p.pm?{H:p.pm[0],D:p.pm[1],A:p.pm[2],o25:p.o25m}:{H:p.p[0],D:p.p[1],A:p.p[2],o25:p.o25},f); if(R0) cards.push({pre:{m,f,R:R0,p}}); }
      const pre=cards.filter(c=>c.pre).map(c=>c.pre), live=cards.filter(c=>c.live).map(c=>c.live);
      if(!pre.length&&!live.length){ R.html=`Bu takımın yakında maçını buldum ama tahmin için yeterli veri yok 🤷`; break; }
      const pas=pre.filter(x=>x.R.tier==="w"), ok=pre.filter(x=>x.R.tier!=="w"&&x.R.o);
      const sum=pre[0]&&pre[0].p&&pre[0].p.pm?`<p>📊 ${esc(pre[0].m.h)} %${pc9(pre[0].p.pm[0])} · beraberlik %${pc9(pre[0].p.pm[1])} · ${esc(pre[0].m.a)} %${pc9(pre[0].p.pm[2])} · tahmini skor <b>${esc(pre[0].p.ft||"")}</b></p>`:"";
      R.html=`${extra.join("")}${sum}${live.length?`<div class="bt-cards">${live.map(botLiveCard).join("")}</div>`:""}${ok.length?`<div class="bt-cards">${ok.map(botCard).join("")}</div>`:""}
        ${pas.map(x=>`<p>⏸️ <b>${esc(x.m.h)} - ${esc(x.m.a)}</b>: net öneri yok, maç dengeli. En olası ${esc(x.R.n)} %${pc9(x.R.cp)}. Bu maçı pas geçmeni öneririm.</p>`).join("")}`;
      const mkx=cards.filter(c=>c.mk).map(c=>c.mk);
      R.ctx={pre:mkx.length?mkx.concat(ok):(ok.length?ok:pre),live}; if(ok.length) botRemember(ok); R.chips=["Neden?","KG var mı?","Gol olur mu?","Kim kazanır?"]; break; }
    case "oner": default: if(I.t!=="oner"){ R.html=bj("bilinmez")+(BRAIN.st!=="ready"&&!BOT._tipBrain?`<br><small>İpucu: üstteki <b>🧠</b> düğmesiyle telefonda çalışan açık kaynak yapay zekâyı açarsan serbest yazdıklarını da anlarım.</small>`:""); BOT._tipBrain=1; R.chips=["Sıradaki maçı öner","3 maçlık liste yap","Canlı","Dünkü karne"]; break; }
      { const W=botWindow(I.day); let L=botPre(Object.assign(opt(),W)); const z=new Set(BOT.st.zayif||[]); if(!I.lg&&z.size) L=L.filter(x=>!z.has(x.m.lg)).concat(L.filter(x=>z.has(x.m.lg)));
        if(I.next){ L=L.filter(x=>x.R.cp>=.62).sort((a,b)=>a.m.dt-b.m.dt); }
        const top=L.slice(I.more||0,(I.more||0)+4), when=I.day==="yarin"?"Yarın":I.day==="aksam"?"Bu akşam":I.day==="bugun"?"Bugün":I.day==="hs"?"Önümüzdeki günlerde":"Önümüzdeki saatlerde";
        const what=[lgTxt,I.market?MKN[I.market]:"",I.minP?`%${Math.round(I.minP*100)} üstü`:""].filter(Boolean).join(" · ");
        if(!top.length){ R.html=I.more?`Bu kadar${botName()}, daha fazla sağlam seçim yok. Kalitesizi önermem 😎`:`${when}${what?" ("+esc(what)+")":""} %58 üstü güvenli öneri bulamadım${botName()}. Pas geçmek de bir stratejidir 😎`; R.chips=["Yarın","Canlı"]; break; }
        const fav=Object.entries(BOT.st.lg).sort((a,b)=>b[1]-a[1])[0];
        R.html=`${I.more?"Devam ediyorum, sıradaki seçimler":I.next?`Sıradaki maçlardan olasılığı yüksek ${top.length} seçim`:`${when} en yüksek olasılıklı ${top.length} seçim`}${what?" ("+esc(what)+")":""}${botName()} 👇${fav&&fav[1]>=2&&!I.lg&&!I.more?` <small>(${esc(botLgName(fav[0]))} sevdiğini biliyorum, öne aldım)</small>`:""}<div class="bt-cards">${top.map(botCard).join("")}</div>`;
        R.ctx={pre:top}; botRemember(top); R.chips=["Neden bunlar?","Başka","Hepsini ekle","Bunlardan liste yap"]; }
  }
  // bağlam: bir sonraki mesaj "peki yarın?", "başka", "neden", "hepsini ekle" olabilir
  if(["oner","kupon","risk","takim"].includes(I.t)) BOT.ctx={t:I.t==="risk"?"oner":I.t,lg:I.lg,cn:I.cn,day:I.day,n:I.n,market:I.market,minP:I.minP,target:I.target,more:I.more,L:I.L,pre:(R.ctx&&R.ctx.pre)||[]};
  else if(R.ctx&&R.ctx.pre) BOT.ctx=Object.assign({},BOT.ctx||{},{pre:R.ctx.pre});
  BOT.hist=(BOT.hist||[]).concat([{role:"user",content:String(raw).slice(0,200)},{role:"assistant",content:R.html.replace(/<[^>]+>/g," ").replace(/\s+/g," ").slice(0,160)}]).slice(-6);
  botSave(); return R;
}
// ---------- arayüz ----------
function botEl(){ let el=$("botSheet"); if(el) return el;
  el=document.createElement("div"); el.id="botSheet"; el.className="bt-sheet"; el.hidden=true;
  el.innerHTML=`<div class="bt-h"><span class="bt-av" aria-hidden="true"></span><div><b>OXXai</b><small>Sohbet asistanı · ücretsiz</small></div><button type="button" class="bt-br" id="botBrainBtn" aria-label="Akıllı mod">🧠</button><button type="button" class="bt-x" id="botX" aria-label="Kapat">✕</button></div><div class="bt-brain" id="botBrain" hidden></div>
    <div class="bt-log" id="botLog" aria-live="polite"></div><div class="bt-chips" id="botChips"></div>
    <form class="bt-in" id="botForm" autocomplete="off"><input id="botQ" type="text" placeholder="Yaz: sıradaki maçı öner, 3 maçlık liste, canlı…" aria-label="OXXai'ye yaz" enterkeyhint="send"><button type="submit" aria-label="Gönder">➤</button></form>`;
  document.body.appendChild(el);
  $("botX").onclick=botClose;
  $("botBrainBtn").onclick=()=>{ const b=$("botBrain"); b.hidden=!b.hidden; brainUI(); };
  $("botForm").onsubmit=e=>{ e.preventDefault(); const q=$("botQ").value.trim(); if(!q){ $("botQ").focus(); toast("Bir şey yaz ya da aşağıdaki hazır sorulardan birine dokun"); return; } $("botQ").value=""; botSend(q); };
  $("botLog").onclick=e=>{ const b=e.target.closest("[data-ba]"); if(!b) return; const a=b.dataset.ba, box=b.closest(".bt-msg"), C=box&&box._ctx||{}; buzz(8);
    const pre=C.pre||[], live=C.live||[], i=+b.dataset.i;
    if(a==="add"){ const x=pre[i]; if(!x) return; cpToggle(x.m,x.R.k,+(x.R.o||(1/x.R.cp).toFixed(2)),x.R.cp); const on=CP.items.some(c=>c.k===cpKey(x.m)&&c.mk===x.R.k); b.classList.toggle("on",on); b.textContent=on?"✓ KUPO'da":"+ KUPO"; if(on) botLearnPick(x.m); }
    if(a==="all"){ let n=0; for(const x of pre){ if(!CP.items.some(c=>c.k===cpKey(x.m)&&c.mk===x.R.k)){ cpToggle(x.m,x.R.k,+(x.R.o||(1/x.R.cp).toFixed(2)),x.R.cp); n++; botLearnPick(x.m); } } toast(n?`${n} maç KUPO'ya eklendi 📋`:"Hepsi zaten KUPO'nda"); box.querySelectorAll('[data-ba="add"]').forEach(z=>{ z.classList.add("on"); z.textContent="✓ KUPO'da"; }); }
    if(a==="open"){ const x=pre[i]; if(x) botThen(()=>openMatch(x.m)); }
    if(a==="ladd"){ const x=live[i]; if(!x) return; const mm={lg:"i"+x.m.ci,h:x.m.h,a:x.m.a,dt:new Date(x.m.ts)}; const k=(x.c.k==="U"||x.c.k==="A")?x.c.k+((/[\d,]+/.exec(x.c.n)||["2.5"])[0].replace(",",".")):x.c.k;
      cpToggle(mm,k,+x.c.o,x.cp); b.classList.add("on"); b.textContent="✓ KUPO'da"; }
    if(a==="lopen"){ const x=live[i]; if(x) botThen(()=>openMatch(x.m)); }
    if(typeof paintCoupon==="function") try{ paintCoupon(); }catch(e){} };
  $("botChips").onclick=e=>{ const b=e.target.closest("button"); if(!b) return; const t=b.dataset.q;
    if(t==="Listeyi aç"){ botThen(()=>document.querySelector('nav.tabs button[data-v="kupon"]').click()); return; }
    if(t==="Power Now"){ botThen(()=>$("navPow")&&$("navPow").click()); return; }
    if(t==="Sonuçlar"){ botThen(()=>$("navRes")&&$("navRes").click()); return; }
    if(t==="Bunlardan liste yap") return botSend("3 maçlık liste yap");
    if(t==="Sadece 🔥 olanlar") return botSend("banko");
    botSend(t); };
  return el; }
function botLearnPick(m){ BOT.st.lg[m.lg]=(BOT.st.lg[m.lg]||0)+1; BOT.st.tm[norm(m.h)]=(BOT.st.tm[norm(m.h)]||0)+1; BOT.st.tm[norm(m.a)]=(BOT.st.tm[norm(m.a)]||0)+1;
  const t=BOT.st.tm, ks=Object.keys(t); if(ks.length>300) ks.sort((a,b)=>t[a]-t[b]).slice(0,100).forEach(k=>delete t[k]); botSave(); }
function botPush(who,html,ctx){ const log=$("botLog"); const d=document.createElement("div"); d.className="bt-msg "+who; d.innerHTML=html; d._ctx=ctx||null; log.appendChild(d);
  requestAnimationFrame(()=>{ log.scrollTop=log.scrollHeight; }); return d; }
function botChips(list){ $("botChips").innerHTML=(list||["Sıradaki maçı öner","Bu akşam hangi maçlar","3 maçlık liste yap","Canlı","Dünkü karne"]).map(t=>`<button type="button" data-q="${esc(t)}">${esc(t)}</button>`).join(""); }
async function botSend(q){ botPush("me",esc(q)); const w=botPush("bot",`<span class="bt-dots"><i></i><i></i><i></i></span>`);
  let R; try{ await new Promise(r=>setTimeout(r,350+Math.random()*350)); R=await botAnswer(kupoIn(q)); }catch(e){ R={html:"Bir şeyler ters gitti, bir daha dener misin? 🙏"}; }
  w.innerHTML=R.html; w._ctx=R.ctx; botChips(R.chips); const log=$("botLog"); requestAnimationFrame(()=>{ w.scrollIntoView({block:"start",behavior:"smooth"}); }); }
function botOpen(){ const el=botEl(); el.hidden=false; brainUI(); if(BRAIN.st==="off"&&BRAIN.pref()) brainLoad(BRAIN.pref()); document.body.classList.add("bt-open"); buzz(6);
  try{ history.pushState({bt:1},"","#oxxai"); }catch(e){}
  if(!$("botLog").children.length){ const h=new Date(new Date().toLocaleString("en-US",{timeZone:"Europe/Istanbul"})).getHours();
    const sel=h<11?"Günaydın":h<18?"Selam":"İyi akşamlar"; const k=BOT.st.karne;
    botPush("bot",`${sel}${botName()}! Ben <b>OXXai</b>. Sana tutma olasılığı yüksek maçları bulurum, tahmin listesi hazırlarım, canlı maçları tararım.${BOT.st.n?"":" İstersen önce adını söyle: \"adım …\""}${k.n>=5?`<br><small>📒 Sana önerdiğim ${k.n} maçın ${trYz(Math.round(k.hit*100))} tuttu.</small>`:""}<div class="bt-note">Olasılıklar OXXai modelinindir, kesinlik değildir · 18+</div>`);
    botChips(); botGrade().catch(()=>{}); }
  setTimeout(()=>{ try{ $("botQ").focus({preventScroll:true}); }catch(e){} },150); }
// Sohbeti kapatıp sonra başka sayfa aç: kapanıştaki "geri" adımı yeni açılan sayfayı kapatmasın
function botThen(fn){ const was=location.hash==="#oxxai"; botClose(); if(!was){ fn(); return; } let done=false; const go=()=>{ if(done) return; done=true; window.removeEventListener("popstate",go); setTimeout(fn,0); }; window.addEventListener("popstate",go); setTimeout(go,400); }
function botClose(){ const el=$("botSheet"); if(el) el.hidden=true; document.body.classList.remove("bt-open"); if(location.hash==="#oxxai") try{ history.back(); }catch(e){} }
window.addEventListener("popstate",()=>{ const el=$("botSheet"); if(el&&!el.hidden&&location.hash!=="#oxxai"){ el.hidden=true; document.body.classList.remove("bt-open"); } });
(function botInit(){
  if(!$("botFab")){ const b=document.createElement("button"); b.id="botFab"; b.type="button"; b.className="bt-fab"; b.setAttribute("aria-label","OXXai sohbet asistanı");
    b.innerHTML=`<img class="bt-fab-m" src="icons/oxxai-mark-crown-s.webp" alt="" width="26" height="20"><b>Sor</b>`; b.onclick=botOpen; document.body.appendChild(b); }
  const ml=document.querySelector("#v-more .mlist");
  if(ml&&!$("moreBot")){ const c=document.createElement("button"); c.className="cell"; c.id="moreBot"; c.type="button";
    c.innerHTML=`<span class="ic oxic"><img src="icons/oxxai-mark-crown-s.webp" alt=""></span><span class="tx"><b>OXXai · sohbet asistanı</b><small>"Sıradaki maçı öner", "3 maçlık liste", "canlı" de</small></span><span class="ar">›</span>`;
    c.onclick=botOpen; ml.prepend(c); }
  if(/^#(oxxai|bulut)$/.test(location.hash||"")) setTimeout(botOpen,600);
})();

// ---------- Ölü hücre kalmasın: maç ya da takım adına dokununca o maçın sayfası açılır ----------
const OMR=new Map();
function omA(m){ if(!m) return ""; let k; try{ k=m.sp?`L${m.sp}:${m.id}`:fkey(m); }catch(e){ return ""; } OMR.set(k,m); return ` data-om="${esc(k)}"`; }
const TM_GEN=new Set("fc cf ac as sc cd ud sk fk if bk afc club kulubu spor sport sporting united city real atletico athletic deportivo union racing olympique dinamo dynamo women kadin u19 u20 u21 u23 ii b de del la le cp sv vfl tsv".split(" "));
function tmTok(x){ return norm(x||"").replace(/\(k\)/g," ").split(/[^a-z0-9]+/).filter(w=>w.length>=3&&!TM_GEN.has(w)); }
function tmEq(x,y){ const nx=norm(x||""), ny=norm(y||""); if(!nx||!ny) return false; if(nx===ny) return true;
  if(/\(k\)|women|kadin/.test(nx)!==/\(k\)|women|kadin/.test(ny)) return false;
  if(/u1\d|u2\d/.test(nx+ny)&&(nx.match(/u\d\d/)||[""])[0]!==(ny.match(/u\d\d/)||[""])[0]) return false;
  const a=tmTok(x), b=tmTok(y); if(!a.length||!b.length) return false;
  const [s1,s2]=a.length<=b.length?[a,b]:[b,a]; if(s1.every(w=>s2.includes(w))) return true;
  return a.some(w=>w.length>=5&&b.includes(w)); }
function omPool(){ let L=[]; try{ L=L.concat(IDL.live[1]||[],IDL.live[2]||[]); }catch(e){} try{ L=L.concat(Pick.list()); }catch(e){} return L; }
function findMatchByTeams(h,a){ return omPool().find(m=>tmEq(m.h,h)&&tmEq(m.a,a))||null; }
function bkFromLive(m){ const F=(BK.data&&BK.data.fixtures)||[]; return F.find(x=>x.iid===m.id)||F.find(x=>tmEq(x.h,m.h)&&tmEq(x.a,m.a))||{h:m.h,a:m.a,t:new Date(m.ts),lg:"",iid:m.id,_comp:m.comp,_lv:m}; }
function openAny(m){ if(!m) return; if($("botSheet")&&!$("botSheet").hidden){ botThen(()=>openAny(m)); return; }
  if(m.sp===2){ try{ bkOpen(bkFromLive(m)); }catch(e){ toast("Bu basketbol maçı için tahmin verisi yok"); } return; }
  openMatch(m); }
function openTeam(n){
  const L=omPool().filter(m=>tmEq(m.h,n)||tmEq(m.a,n)).sort((x,y)=>(!!(y.sp||y.live)-!!(x.sp||x.live))||((x.dt?x.dt.getTime():x.ts)-(y.dt?y.dt.getTime():y.ts)));
  if(L.length){ buzz(8); openAny(L[0]); return; }
  toast(`${n}: önümüzdeki günlerde bültende maçı yok`); }
document.addEventListener("click",e=>{
  if(e.target.closest("button,a,input,select,label,.mo,[data-star],[data-fav]")){
    const r0=e.target.closest("[data-om],[data-cpi],[data-team]"); const inner=e.target.closest("button,a,input,select,label,.mo,[data-star],[data-fav]");
    if(!r0||inner!==r0&&r0.contains(inner)) return; }
  const r=e.target.closest("[data-om]");
  if(r){ const m=OMR.get(r.dataset.om); if(m){ e.preventDefault(); buzz(8); openAny(m); } return; }
  const c=e.target.closest("[data-cpi]");
  if(c){ const x=CP.items[+c.dataset.cpi]; if(!x) return; buzz(8);
    const m=findMatchByTeams(x.h,x.a)||{lg:x.lg,h:x.h,a:x.a,dt:new Date(x.dt),src:"x"}; openAny(m); return; }
  const t=e.target.closest("[data-team]"); if(t&&!e.target.closest("#msheet")){ openTeam(t.dataset.team); return; }
  const pt=e.target.closest(".pw-tot"); if(pt){ const ad=$("pwAddC"); if(ad){ ad.click(); return; } }
  const tl=e.target.closest(".cpsum .list>div,.pw-h,.ltitle"); if(tl){ const k=norm(tl.textContent);
    const T=[["secim","Listedeki maç sayısı. Bir maça dokunursan o maçın sayfası açılır."],["toplam oran","Toplam oran, seçimlerin oranlarının çarpımıdır."],["tutma olasiligi","Her seçimin OXXai olasılığının çarpımı; maçlar birbirinden bağımsız sayılır."],
      ["degerlendirme","Oran × olasılık 1,05 üstündeyse değerli, 0,92–1,05 arası adil, altındaysa oran düşük demektir."],["mbs","MBS: o maçın oynanabilmesi için KUPO'daki en az maç sayısı."],["en az","MBS: KUPO'daki maç sayısı, en yüksek MBS kuralını karşılıyor mu?"],
      ["tekli yildiz","Şu an %80 ve üzeri olasılıklı, oranı açık canlı seçimler. Satıra dokun: maç sayfası; + ile listene ekle."],["en guclu","Önümüzdeki 24 saatte %75 üzeri maç öncesi öneriler. Satıra dokun: maç sayfası."],["yildiz kupo","En yüksek olasılıklı canlı seçimlerden kurulan tahmin grubu; toplam olasılık en az %75."],["canli karne","Kilitlenip sonuçlanan canlı seçimlerin gerçek isabeti."],
      ["canli","Canlı maçlar 15 saniyede bir yenilenir. Maça dokun: maç sayfası ve canlı tahmin."],["kupo","Seçimlerini birleştir; OXXai toplam olasılığı hesaplar."],["veriler","Veriler GitHub üzerinde otomatik güncellenir; elle yenilemek için üstteki ↻ düğmesi."]];
    const f=T.find(([w])=>k.includes(w)); if(f){ toast(f[1]); return; } }
  const g=e.target.closest(".idl-gh"); if(g){ const G=g.parentElement; const on=G.classList.toggle("shut"); IDLV.shut=IDLV.shut||new Set(); IDLV.shut[on?"add":"delete"](G.dataset.comp||""); buzz(5); }
});

// ---------- 📋 Sonuç takibim: her maçta her seçeneği işaretle, kaydet, sonuç otomatik kontrol edilsin ----------
const OYN={ L:(()=>{ try{ return JSON.parse(localStorage.getItem("bx-oyn")||"[]"); }catch(e){ return []; } })(),
  save(){ try{ localStorage.setItem("bx-oyn",JSON.stringify(this.L.slice(0,200))); }catch(e){} } };
function oynItem(x){ const it={h:x.h,a:x.a,lg:x.lg,dt:x.dt,mk:x.mk,odd:+x.odd||null,p:x.p||null,ok:null,s:null};
  // canlı maçta oynandıysa o anki skoru sakla ("başka gol olur/olmaz" kontrolü için)
  try{ const lv=(IDL.live[1]||[]).find(m=>tmEq(m.h,x.h)&&tmEq(m.a,x.a)); if(lv){ it.s0=`${lv.hs}-${lv.as}`; it.live=1; } }catch(e){}
  return it; }
function oynAdd(items,name){ if(!items.length) return;
  const sl={id:Date.now().toString(36), at:Date.now(), n:name||"", items:items.map(oynItem)};
  OYN.L.unshift(sl); OYN.save(); buzz([10,30,10]); try{ Sound.toggle(true); }catch(e){}
  toast(`📋 Takibe alındı: ${items.length} tahmin. Maç bitince sonuç otomatik kontrol edilir (Tahmin listem › Sonuç takibim).`); oynBadge(); setTimeout(oynGrade,500); }
// pazar sonucu: true tuttu, false yattı, null kontrol edilemez (elle işaretlenir)
function mkHit(mk,hs,as,h1,a1,s0){ const t=hs+as, h=h1!=null&&a1!=null, ht=h?h1+a1:null;
  const lm=/^([UA])(\d+\.\d+)$/.exec(mk||""); if(lm){ const l=+lm[2]; return lm[1]==="U"?t>l:t<l; }
  const s0t=s0?s0.split("-").reduce((a,b)=>a+ +b,0):null;
  switch(mk){
    case "1": return hs>as; case "X": return hs===as; case "2": return hs<as;
    case "1X": return hs>=as; case "12": return hs!==as; case "X2": return hs<=as;
    case "U": return t>2.5; case "A": return t<2.5; case "O15": return t>1.5; case "U15": return t<1.5; case "O35": return t>3.5; case "U35": return t<3.5;
    case "KGV": return hs>0&&as>0; case "KGY": return !(hs>0&&as>0);
    case "IY1": return h?h1>a1:null; case "IYX": return h?h1===a1:null; case "IY2": return h?h1<a1:null;
    // İY skoru yoksa: maç sonu toplam gol İY eşiğinin altındaysa İY'de de altındadır (kesin); değilse null (sonuç bekleniyor / elle)
    case "IO05": return h?ht>0.5:(t<1?false:null); case "IU05": return h?ht<0.5:(t<1?true:null); case "IO15": return h?ht>1.5:(t<2?false:null); case "IU15": return h?ht<1.5:(t<2?true:null);
    case "GG": return s0t!=null?t>s0t:null; case "G0": return s0t!=null?t===s0t:null;
  } return null; }
let oynBusy=false;
async function oynGrade(){ if(oynBusy) return; oynBusy=true; let ch=0;
  try{ const due=[]; for(const sl of OYN.L) for(const it of sl.items) if(it.ok==null&&!it.man&&Date.now()-new Date(it.dt).getTime()>100*60e3) due.push(it);
    const days=[...new Set(due.map(it=>istDay(new Date(it.dt))))].slice(0,6);
    for(const d of days){ const R=await RS.load(d); if(!R||!R.list) continue;
      for(const it of due){ if(istDay(new Date(it.dt))!==d) continue; const m=R.list.find(x=>tmEq(x.h,it.h)&&tmEq(x.a,it.a)); if(!m) continue;
        it.s=`${m.hs}-${m.as}`; it.s1=m.h1!=null?`${m.h1}-${m.a1}`:null; const ok=mkHit(it.mk,m.hs,m.as,m.h1,m.a1,it.s0); if(ok!=null){ it.ok=ok; ch++; } else it.need=1; } }
  }catch(e){} oynBusy=false; if(ch){ OYN.save(); oynBadge(); if($("oynBox")) renderOyn(); } }
function oynSt(sl){ const I=sl.items; if(I.some(x=>x.ok===false)) return "x"; if(I.every(x=>x.ok===true)) return "g"; return "w"; }
function oynBadge(){ const n=OYN.L.filter(sl=>oynSt(sl)==="w").length; const c=$("moreOyn"); if(c){ const b=c.querySelector(".tx small"); if(b) b.textContent=n?`${n} liste sonuç bekliyor`:"Takip ettiğin listeler ve sonuçları"; } }
function renderOyn(){ const box=$("oynBox"); if(!box) return;
  if(!OYN.L.length){ box.innerHTML=`<div class="panel oyn-e"><b>Sonuç takibim</b><p class="note">Henüz kayıt yok. Tahmin listeni kurunca aşağıdaki <b>“Sonucunu takip et”</b> düğmesine bas; ya da maç sayfasında seçtiğin kutunun altındaki <b>“📋 Takip et”</b> ile tek maçı kaydet. Sonuçlar maç bitince otomatik kontrol edilir.</p></div>`; return; }
  const g=OYN.L.filter(sl=>oynSt(sl)==="g").length, x=OYN.L.filter(sl=>oynSt(sl)==="x").length, it=OYN.L.flatMap(sl=>sl.items).filter(i=>i.ok!=null), ih=it.filter(i=>i.ok).length;
  const pill=i=>i.ok===true?`<span class="pill g">✅ Tuttu</span>`:i.ok===false?`<span class="pill x">❌ Yattı</span>`:`<span class="pill">⏳ ${Date.now()<new Date(i.dt).getTime()?"Başlamadı":i.need?"Elle işaretle":"Bekliyor"}</span>`;
  box.innerHTML=`<div class="panel oyn"><div class="oyn-h"><b>Sonuç takibim</b><small>${OYN.L.length} liste · ${g} tamamı tuttu · ${x} tutmayan var${it.length?` · seçim isabeti %${Math.round(ih/it.length*100)}`:""}</small></div>
    ${OYN.L.slice(0,30).map(sl=>{ const st=oynSt(sl), od=sl.items.reduce((a,i)=>a*(i.odd||1),1);
      return `<div class="oyn-s st-${st}" data-sl="${sl.id}"><div class="oyn-t"><span>${esc(ist(new Date(sl.at),{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}))} · ${sl.items.length} maç</span>${st==="g"?`<span class="pill g">HEPSİ TUTTU</span>`:st==="x"?`<span class="pill x">TUTMAYAN VAR</span>`:`<span class="pill">Devam ediyor</span>`}<button type="button" class="oyn-del" data-del="${sl.id}" aria-label="Sil">🗑</button></div>
        ${sl.items.map((i,k)=>`<div class="oyn-i" data-oi="${sl.id}:${k}"><div class="l"><b>${esc(i.h)} – ${esc(i.a)}</b><small>${esc(mkName(i.mk))}${i.odd?` · ${fO(i.odd)}`:""}${i.s?` · Skor ${esc(i.s)}${i.s1?` (İY ${esc(i.s1)})`:""}`:""}${i.s0?` · oynarken ${esc(i.s0)}`:""}</small></div>${pill(i)}${i.ok==null&&(i.need||Date.now()-new Date(i.dt).getTime()>100*60e3)?`<span class="oyn-m"><button type="button" data-mo="${sl.id}:${k}:1">✅</button><button type="button" data-mo="${sl.id}:${k}:0">❌</button></span>`:""}</div>`).join("")}</div>`; }).join("")}
    <p class="note">Sonuçlar resmi iddaa sonuçlarından otomatik kontrol edilir (İY seçimleri ilk yarı skoruyla). Kontrol edilemeyen seçimleri ✅/❌ ile elle işaretleyebilirsin. Kayıtlar yalnızca bu telefonda tutulur.</p></div>`;
}
document.addEventListener("click",e=>{
  const d=e.target.closest("[data-del]"); if(d&&e.target.closest("#oynBox")){ OYN.L=OYN.L.filter(sl=>sl.id!==d.dataset.del); OYN.save(); renderOyn(); oynBadge(); toast("Kayıt silindi"); return; }
  const mo=e.target.closest("[data-mo]"); if(mo){ const [id,k,v]=mo.dataset.mo.split(":"); const sl=OYN.L.find(x=>x.id===id); if(sl&&sl.items[+k]){ sl.items[+k].ok=v==="1"; sl.items[+k].man=1; OYN.save(); renderOyn(); oynBadge(); buzz(8); } return; }
  const oi=e.target.closest("[data-oi]"); if(oi){ const [id,k]=oi.dataset.oi.split(":"); const sl=OYN.L.find(x=>x.id===id), i=sl&&sl.items[+k]; if(!i) return;
    const m=findMatchByTeams(i.h,i.a); if(m){ buzz(8); openAny(m); return; }
    toast(i.s?`${i.h} ${i.s} ${i.a}${i.s1?` (İY ${i.s1})`:""} · ${mkName(i.mk)} ${i.ok===true?"tuttu":i.ok===false?"yattı":"sonuç bekleniyor"}`:"Bu maç artık bültende değil; sonuç gelince burada görünür."); }
});
// Kupon sayfası: Oynadıklarım bölümü + “Oynadım, kaydet”
const _rkOyn=renderKupon;
renderKupon=function(){ _rkOyn();
  const v=$("v-kupon"); if(!v) return; let ob=$("oynBox"); if(!ob){ ob=document.createElement("div"); ob.id="oynBox"; ($("cpBox")||v).after(ob); }
  const box=$("cpBox"); if(box&&CP.items.length&&!$("cpPlay")){ const b=document.createElement("button"); b.className="btn"; b.type="button"; b.id="cpPlay"; b.textContent="Sonucunu takip et";
    const act=box.querySelector(".cpsum .actions"); (act||box).before(b);
    b.onclick=()=>{ oynAdd(CP.items.slice(),""); CP.items=[]; cpSave(); try{ paintCoupon(); }catch(e){} renderKupon(); setTimeout(()=>{ const o=$("oynBox"); if(o) o.scrollIntoView({behavior:"smooth",block:"start"}); },150); }; }
  renderOyn(); oynGrade(); };
// Maç sayfası ve ayrıntılı analiz: seçili kutuyu tek tıkla “oynadım” olarak kaydet
function playBar(mm){ const it=CP.items.filter(c=>c.k===cpKey(mm));
  return `<div class="oyn-bar">${it.length?`<span>Seçimin: <b>${it.map(c=>esc(mkName(c.mk))).join(", ")}</b></span><button type="button" class="btn sm" data-play="1">Sonucunu takip et</button>`:`<span>Tahminini seçmek için kutusuna dokun; sonucunu izlemek için <b>📋 Takip et</b>. İY 1/X/2, çifte şans, alt/üst, KG hepsi var.</span>`}</div>`; }
function playBind(root,mm,re){ const b=root.querySelector("[data-play]"); if(b) b.onclick=()=>{ const it=CP.items.filter(c=>c.k===cpKey(mm)); oynAdd(it,`${mm.h} – ${mm.a}`); re&&re(); }; }
// Maç sayfası Oranlar sekmesine kaydet çubuğu
const _msOranO=msOran;
msOran=function(m,f,r,lv){ const h=_msOranO(m,f,r,lv); const mm=m.sp?{lg:"i"+m.ci,h:m.h,a:m.a,dt:new Date(m.ts)}:m; return playBar(mm)+h; };
const _msTahO=msTahmin;
msTahmin=function(m,f,r,lv){ const h=_msTahO(m,f,r,lv); const mm=m.sp?{lg:"i"+m.ci,h:m.h,a:m.a,dt:new Date(m.ts)}:m; return h+playBar(mm)+`<button type="button" class="btn ghost" data-allm="1">Tüm seçenekler (İY, çifte şans, alt/üst, KG…)</button>`; };
const _msRenO=msRender;
msRender=function(){ _msRenO(); const el=$("msheet"), m=MS.m; if(!el||!m) return; const mm=m.sp?{lg:"i"+m.ci,h:m.h,a:m.a,dt:new Date(m.ts)}:m;
  playBind(el,mm,msRender); const al=el.querySelector("[data-allm]"); if(al) al.onclick=()=>msGo("oran"); };
// Ayrıntılı analiz sayfası: tüm pazarlar kutu kutu + oynadım
const _rpOyn=renderPrediction;
renderPrediction=function(inp,r){ _rpOyn(inp,r); try{ const out=$("out"); if(!out) return;
  const dt=inp.date?new Date(inp.date+"T12:00:00+03:00"):new Date();
  const real=(()=>{ try{ return Pick.list().find(m=>tmEq(m.h,inp.home)&&tmEq(m.a,inp.away)); }catch(e){ return null; } })();
  const mm=real||{lg:inp.leagueKey||"x",h:inp.home,a:inp.away,dt};
  const o=inp.odds||{}; const f=real&&!real.sp?(real.src==="fx"?FIXTURES.find(x=>x.lg===real.lg&&x.h===real.h&&x.a===real.a):fxOdds(real)):null;
  const ff=f&&f.odds?f:{odds:[o.o1,o.ox,o.o2],ou:[o.oo,o.ou],ikg:[]};
  let box=$("apBox"); if(!box){ box=document.createElement("div"); box.id="apBox"; box.className="panel ap"; const first=out.firstElementChild; first?first.after(box):out.appendChild(box); }
  const draw=()=>{ box.innerHTML=`<h3 class="ap-h">📋 Tahminini seç · Takip et</h3>${_msOranO(mm,ff,r,null)}${playBar(mm)}`;
    box.querySelectorAll(".mo").forEach(b=>b.onclick=()=>{ cpToggle(mm,b.dataset.mk,+b.dataset.o,+b.dataset.p); try{ paintCoupon(); }catch(e){} draw(); });
    playBind(box,mm,draw); };
  draw(); }catch(e){} };
(function oynInit(){
  const ml=document.querySelector("#v-more .mlist");
  if(ml&&!$("moreOyn")){ const c=document.createElement("button"); c.className="cell"; c.id="moreOyn"; c.type="button";
    c.innerHTML=`<span class="ic" style="background:linear-gradient(135deg,#2BD46B,#14A44D)"><svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-11"/></svg></span><span class="tx"><b>Oynadıklarım</b><small>Takip ettiğin listeler ve sonuçları</small></span>`;
    c.onclick=()=>{ document.querySelector('nav.tabs button[data-v="kupon"]').click(); setTimeout(()=>{ const b=$("oynBox"); if(b) b.scrollIntoView({behavior:"smooth",block:"start"}); },250); };
    const first=ml.querySelector(".cell"); first?first.before(c):ml.prepend(c); }
  oynBadge(); setTimeout(oynGrade,4000); setInterval(oynGrade,5*60e3);
})();
// ---------- v57 📋 Sonuç takibim zekâsı: maç bitince otomatik sonuç, kişisel istatistik, öğrenip öneriye yansıtma ----------
const OYN_G={"1":"MS","X":"MS","2":"MS","1X":"Çifte şans","12":"Çifte şans","X2":"Çifte şans","U":"Alt/Üst","A":"Alt/Üst","O15":"Alt/Üst","U15":"Alt/Üst","O35":"Alt/Üst","U35":"Alt/Üst",
  "KGV":"KG","KGY":"KG","IY1":"İlk yarı","IYX":"İlk yarı","IY2":"İlk yarı","IO05":"İlk yarı","IU05":"İlk yarı","IO15":"İlk yarı","IU15":"İlk yarı","GG":"Canlı gol","G0":"Canlı gol","G1":"Canlı gol","G2":"Canlı gol"};
function oynGrp(mk){ return OYN_G[mk]||(/^[UA]\d+\.\d+$/.test(mk||"")?"Alt/Üst":"Diğer"); }
// kayıtta iddaa maç numarasını da sakla: sonuç takım adı yerine kesin numarayla bulunur
const _oynItem0=oynItem;
oynItem=function(x){ const it=_oynItem0(x);
  try{ const m=findMatchByTeams(x.h,x.a);
    if(m){ if(m.sp) it.iid=m.id; else { const f=m.src==="fx"?FIXTURES.find(y=>y.lg===m.lg&&y.h===m.h&&y.a===m.a):fxOdds(m); if(f&&f.iid) it.iid=f.iid; else if(m.iid) it.iid=m.iid; }
      it.lgN=m.sp?m.comp:((LEAGUES[m.lg]||{}).n||""); } }catch(e){}
  if(!it.lgN) it.lgN=(LEAGUES[x.lg]||{}).n||"";
  return it; };
const _oynAdd0=oynAdd;
oynAdd=function(items,name){ _oynAdd0(items,name); try{ const sl=OYN.L[0]; if(sl&&!sl.stake){ sl.stake=+(localStorage.getItem("bx-stake")||0)||null; OYN.save(); } }catch(e){} };
function oynNotify(sl){ const st=oynSt(sl), od=sl.items.reduce((a,i)=>a*(i.odd||1),1);
  const t=st==="g"?`🎉 Takip ettiğin listenin tüm tahminleri tuttu (${sl.items.length} maç)`:`Takip ettiğin liste sonuçlandı · ${sl.items.filter(i=>i.ok).length}/${sl.items.length} tuttu`;
  toast(t); try{ Sound.toggle(st==="g"); }catch(e){}
  try{ if(document.hidden&&"Notification" in window&&Notification.permission==="granted"&&navigator.serviceWorker) navigator.serviceWorker.ready.then(r=>r.showNotification("OXXai · Sonuç takibim",{body:t,icon:"icons/oxxai2-192.png",tag:"oyn-"+sl.id})); }catch(e){} }
// maç bitince sonucu tara: önce iddaa maç numarasıyla, yoksa takım adlarıyla; 30 saatte bulunamayan elle işaretlenir
oynGrade=async function(){ if(oynBusy) return; oynBusy=true; let ch=0; const before=new Map(OYN.L.map(sl=>[sl.id,oynSt(sl)]));
  try{ const now=Date.now(), due=[];
    for(const sl of OYN.L) for(const it of sl.items) if(it.ok==null&&!it.man&&now-new Date(it.dt).getTime()>100*60e3) due.push(it);
    const days=[...new Set(due.map(it=>istDay(new Date(it.dt))))].slice(0,8);
    for(const d of days){ const R=await RS.load(d,d===istDay(new Date())); if(!R||!R.list) continue;
      for(const it of due){ if(istDay(new Date(it.dt))!==d) continue;
        const m=(it.iid&&R.list.find(x=>x.id===it.iid))||R.list.find(x=>tmEq(x.h,it.h)&&tmEq(x.a,it.a));
        if(!m){ if(now-new Date(it.dt).getTime()>30*3600e3) it.need=1; continue; }
        it.s=`${m.hs}-${m.as}`; it.s1=m.h1!=null?`${m.h1}-${m.a1}`:null; it.at=now;
        const ok=mkHit(it.mk,m.hs,m.as,m.h1,m.a1,it.s0); if(ok!=null){ it.ok=ok; ch++; } else it.need=1; } }
  }catch(e){}
  oynBusy=false;
  if(ch){ const fin=[]; for(const sl of OYN.L){ const b=before.get(sl.id), a=oynSt(sl); if(b==="w"&&a!=="w"&&!sl.done){ sl.done=Date.now(); fin.push(sl); } }
    if(fin.length===1) oynNotify(fin[0]);
    else if(fin.length>1){ const w=fin.filter(sl=>oynSt(sl)==="g").length, t=`${fin.length} listen sonuçlandı: ${w} tanesinde tüm tahminler tuttu`; toast(t);
      try{ if(document.hidden&&"Notification" in window&&Notification.permission==="granted"&&navigator.serviceWorker) navigator.serviceWorker.ready.then(r=>r.showNotification("OXXai · Sonuç takibim",{body:t,icon:"icons/oxxai2-192.png",tag:"oyn-toplu"})); }catch(e){} }
    OYN.save(); oynBadge(); oynLearn(); if($("oynBox")) renderOyn(); } };
// kişisel istatistik
function oynStats(){ const I=OYN.L.flatMap(sl=>sl.items.map(i=>Object.assign({sl},i))).filter(i=>i.ok!=null);
  const agg=(key)=>{ const M={}; for(const i of I){ const k=key(i); if(k==null) continue; const a=M[k]=M[k]||{n:0,h:0,ep:0,np:0,od:0}; a.n++; if(i.ok) a.h++; if(i.p){ a.ep+=i.p; a.np++; } if(i.odd) a.od+=i.odd; } return M; };
  const band=o=>!o?null:o<1.4?"1,01–1,39":o<1.8?"1,40–1,79":o<2.5?"1,80–2,49":"2,50+";
  const pb=p=>!p?null:p>=.7?"%70 ve üstü":p>=.58?"%58–69":"%58 altı";
  const S={n:I.length,h:I.filter(i=>i.ok).length,grp:agg(i=>oynGrp(i.mk)),odd:agg(i=>band(i.odd)),pb:agg(i=>pb(i.p)),lg:agg(i=>i.lgN||null)};
  const done=OYN.L.filter(sl=>oynSt(sl)!=="w"); S.sl=done.length; S.slw=done.filter(sl=>oynSt(sl)==="g").length;
  let st=0,ret=0,ns=0; for(const sl of done){ if(!sl.stake) continue; ns++; st+=sl.stake; if(oynSt(sl)==="g") ret+=sl.stake*sl.items.reduce((a,i)=>a*(i.odd||1),1); }
  S.stake=st; S.ret=ret; S.ns=ns;
  // öğrendiklerim: en az 5 sonuçlanmış seçim olan gruplarda beklenenle gerçekleşeni kıyasla
  const ins=[];
  for(const [k,a] of Object.entries(S.grp)){ if(a.n<5) continue; const hit=a.h/a.n, ep=a.np?a.ep/a.np:null;
    if(ep!=null&&hit<ep-.12) ins.push(`⚠️ <b>${esc(k)}</b> seçimlerinde ${a.h}/${a.n} tuttu (%${Math.round(hit*100)}); OXXai ortalama %${Math.round(ep*100)} bekliyordu. Bu pazarda daha seçici ol ya da daha az oyna.`);
    else if(ep!=null&&hit>ep+.08) ins.push(`💪 <b>${esc(k)}</b> senin güçlü yanın: ${a.h}/${a.n} (%${Math.round(hit*100)}), beklenen %${Math.round(ep*100)}.`); }
  const hi=S.pb["%70 ve üstü"], lo=S.pb["%58 altı"];
  if(hi&&hi.n>=4) ins.push(`🎯 OXXai %70+ dediğinde takip ettiklerinin <b>${hi.h}/${hi.n}</b>'${trSfx(hi.h)} tuttu.`);
  if(lo&&lo.n>=4&&hi&&hi.n>=4&&lo.h/lo.n<hi.h/hi.n-.15) ins.push(`⏸️ Güveni %58'in altındaki (Pas) maçlarda ${lo.h}/${lo.n} tuttu; bu maçları pas geçmek sana kazandırır.`);
  const big=S.odd["2,50+"]; if(big&&big.n>=5&&big.h/big.n<.3) ins.push(`📉 2,50 üstü oranlarda ${big.h}/${big.n} tuttu; düşük olasılıklı tahminler sende sık tutmuyor.`);
  const lgs=Object.entries(S.lg).filter(([,a])=>a.n>=4).sort((a,b)=>a[1].h/a[1].n-b[1].h/b[1].n);
  if(lgs.length&&lgs[0][1].h/lgs[0][1].n<.4) ins.push(`🏳️ <b>${esc(lgs[0][0])}</b> maçlarında ${lgs[0][1].h}/${lgs[0][1].n} tuttu; bu ligde dikkatli ol.`);
  const multi=done.filter(sl=>sl.items.length>=4), single=done.filter(sl=>sl.items.length<=2);
  if(multi.length>=4&&single.length>=4){ const wm=multi.filter(sl=>oynSt(sl)==="g").length/multi.length, ws=single.filter(sl=>oynSt(sl)==="g").length/single.length; if(ws>wm+.2) ins.push(`🧩 1-2 maçlık listelerinin ${trYz(Math.round(ws*100))}, 4+ maçlıların ${trYz(Math.round(wm*100),"nde")} tüm tahminler tuttu. Az maçlı liste daha isabetli.`); }
  S.ins=ins; return S; }
function oynStatsHtml(){ const S=oynStats(); if(!S.n) return `<div class="oyn-st"><p class="note" style="margin:0">📊 İstatistik, ilk maçların sonuçlanınca burada otomatik oluşur.</p></div>`;
  const pc=(h,n)=>n?Math.round(h/n*100):0;
  const rows=(M,ord)=>Object.entries(M).sort((a,b)=>ord?ord.indexOf(a[0])-ord.indexOf(b[0]):b[1].n-a[1].n).map(([k,a])=>{ const ep=a.np?Math.round(a.ep/a.np*100):null;
    return `<div class="os-r"><span class="os-k">${esc(k)}</span><span class="os-b"><i style="width:${pc(a.h,a.n)}%"></i>${ep!=null?`<u style="left:${ep}%" title="OXXai beklentisi %${ep}"></u>`:""}</span><span class="os-v">${a.h}/${a.n} · <b>%${pc(a.h,a.n)}</b></span></div>`; }).join("");
  const net=S.ns?S.ret-S.stake:null;
  return `<div class="oyn-st"><div class="os-t"><div><b>%${pc(S.h,S.n)}</b><small>seçim isabeti<br>${S.h}/${S.n}</small></div><div><b>${S.slw}/${S.sl}</b><small>tamamı tutan<br>liste</small></div></div>
    ${S.ins.length?`<div class="os-ins"><b>🧠 Öğrendiklerim</b>${S.ins.map(t=>`<p>${t}</p>`).join("")}</div>`:`<p class="note" style="margin:8px 0 0">🧠 En az 5 sonuçlanmış seçim olan pazarlarda sana özel tespitler burada çıkar.</p>`}
    <details class="os-d"><summary>Ayrıntılı istatistik</summary>
      <h4>Pazar türüne göre</h4>${rows(S.grp)}
      <h4>Oran aralığına göre</h4>${rows(S.odd,["1,01–1,39","1,40–1,79","1,80–2,49","2,50+"])}
      <h4>OXXai güvenine göre</h4>${rows(S.pb,["%70 ve üstü","%58–69","%58 altı"])}
      ${Object.keys(S.lg).length?`<h4>Lige göre</h4>${rows(S.lg)}`:""}
      <p class="note">Çubuk: tutma oranın · ince çizgi: OXXai'nin o seçimler için beklediği olasılık. Çizginin solunda kalıyorsan beklenenden kötü, sağındaysan iyi gidiyorsun.</p></details></div>`; }
const _renderOyn0=renderOyn;
renderOyn=function(){ _renderOyn0(); const box=$("oynBox"); if(!box||!OYN.L.length) return; const h=box.querySelector(".oyn-h"); if(h&&!box.querySelector(".oyn-st")) h.insertAdjacentHTML("afterend",oynStatsHtml()); };
// öğrenme: kişisel sonuçlar OXXai'nin öneri sıralamasına yansır (olasılık değişmez, yalnız sıra ve uyarılar)
function oynLearn(){ try{ const S=oynStats(); const g={}, l={};
    for(const [k,a] of Object.entries(S.grp)) g[k]={n:a.n,h:a.h,ep:a.np?a.ep/a.np:null};
    for(const [k,a] of Object.entries(S.lg)) l[k]={n:a.n,h:a.h};
    BOT.st.oyn={g,l,n:S.n,h:S.h,upd:Date.now()}; botSave(); }catch(e){} }
function oynAdj(lgN,mk){ const O=BOT.st.oyn; if(!O) return 0; let d=0;
  const a=O.g&&O.g[oynGrp(mk)]; if(a&&a.n>=6&&a.ep!=null) d+=Math.max(-.04,Math.min(.03,(a.h/a.n-a.ep)*.25));
  const b=lgN&&O.l&&O.l[lgN]; if(b&&b.n>=5) d+=Math.max(-.03,Math.min(.02,(b.h/b.n-.55)*.1));
  return d; }
const _botPre0=botPre;
botPre=function(o){ const L=_botPre0(o); if(!BOT.st.oyn) return L;
  for(const x of L){ const lgN=(x.f&&(x.f.ln||x.f.cn))||((LEAGUES[x.m.lg]||{}).n)||""; x.sc+=oynAdj(lgN,x.R.k); }
  return L.sort((a,b)=>b.sc-a.sc); };
const _botAnswer0=botAnswer;
botAnswer=async function(raw){ const R=await _botAnswer0(raw); try{ const q=norm(raw||"");
    if(/karne|istatist|basari|oynadik|kuponlarim|nasil gidiyor|kazanc|kayip|zarar/.test(q)){ await oynGrade(); const S=oynStats();
      if(S.n){ R.html=(R.html||"")+`<br><br>📋 <b>Takip ettiklerin:</b> ${S.n} seçimin ${trEk(S.h)} tuttu (%${Math.round(S.h/S.n*100)}), ${S.sl} listenin ${S.slw} tanesinde tüm tahminler tuttu.${S.ins.length?"<br>"+S.ins.slice(0,2).join("<br>"):""}`;
        R.chips=Array.from(new Set([...(R.chips||[]),"Listeyi aç"])); } } }catch(e){} return R; };
// KUPO'ya eklerken: o pazar türünde geçmişin zayıfsa nazikçe hatırlat (oturum başına bir kez)
const _cpTogOyn=cpToggle, OYN_WARN=new Set();
cpToggle=function(m,mk,odd,p){ const had=CP.items.some(c=>c.k===cpKey(m)&&c.mk===mk); const r=_cpTogOyn(m,mk,odd,p);
  try{ const O=BOT.st.oyn, gN=oynGrp(mk), a=O&&O.g&&O.g[gN]; if(!had&&a&&a.n>=6&&a.ep!=null&&a.h/a.n<a.ep-.12&&!OYN_WARN.has(gN)){ OYN_WARN.add(gN); setTimeout(()=>toast(`Not: ${gN} seçimlerinde geçmişin ${a.h}/${a.n}. Emin değilsen OXXai'nin güçlü önerilerine bak.`),900); } }catch(e){}
  return r; };
// tarama sıklığı: 2 dakikada bir + uygulamaya her dönüşte
setInterval(()=>{ if(!document.hidden) oynGrade(); },2*60e3);
document.addEventListener("visibilitychange",()=>{ if(!document.hidden) setTimeout(oynGrade,1500); });
setTimeout(()=>{ oynGrade(); oynLearn(); },2500);

// ---------- v58: "Maç tahmini yap" her girişte temiz form (son tahminde kalmaz) ----------
function tahminReset(){ try{
  ["hn","an","hf","af"].forEach(id=>{ const e=$(id); if(e) e.value=""; });
  ["hma","hmd","ama","amd","hmo","amo"].forEach(id=>{ const e=$(id); if(e) e.value="0"; });
  ["hgk","agk","hfa","afa"].forEach(id=>{ const e=$(id); if(e) e.checked=false; });
  ["o1","ox","o2","oo","ou"].forEach(id=>{ const e=$(id); if(e){ e.value=""; delete e.dataset.auto; } });
  ["hfi","afi"].forEach(id=>{ const e=$(id); if(e) e.innerHTML=""; });
  const t=$("tarih"); if(t) t.value=istDay(new Date());
  ligManual=false; try{ autoLeague(); }catch(e){} const lh=$("ligHint"); if(lh) lh.textContent="";
  try{ updateCrest("h"); updateCrest("a"); }catch(e){}
  const o=$("out"); if(o) o.innerHTML=""; last=null; PICKED=null;
  document.querySelectorAll("#f details[open]").forEach(d=>d.open=false);
  window.scrollTo({top:0});
}catch(e){} }
document.addEventListener("click",e=>{ if(e.target.closest('[data-go="tahmin"]')) tahminReset(); },true);
// ---------- v59 Adım 1: Menü 4 başlıkta, her özelliğin tek yeri ve anlaşılır adı ----------
const MENU_PLAN=[
  ["Listelerim",[["#moreCp","Tahmin listem","Seçtiğin tahminler ve sonuç takibi"],["#moreOyn","Oynadıklarım",null]]],
  ["Analiz",[["[data-go=\"tahmin\"]","Maç tahmini yap","İki takımı seç, ayrıntılı İY · 2Y · MS analizi"],["#moreLg","Ligler","Puan durumu, fikstür, takım güçleri"],["[data-go=\"sonuc\"]","Kayıtlı tahminler","Kaydettiğin analizler ve sonuçları"],["#moreBot",null,null]]],
  ["Karne",[["[data-go=\"karne\"]","Tahmin karnesi","OXXai ne kadar tuttu: günlük, canlı, lig lig"],["#moreGel","Gelişim günlüğü","Yenilikler ve sistemin kendi geliştirmeleri"]]],
  ["Uygulama",[["[data-act=\"settings\"]","Ayarlar","Ses, titreşim, gol uyarısı, ligler"],["[data-act=\"share\"]","Arkadaşına gönder","WhatsApp, Telegram, SMS, QR"],["[data-act=\"install\"]","Uygulamayı yükle","Ana ekrana ekle"],["[data-go=\"rehber\"]","Rehber","Nasıl çalışır, telefona kurulum"],["[data-act=\"terms\"]","Kullanım koşulları","Sorumluluk reddi · 18+"]]]];
const MENU_HIDE=["#moreBk"];   // Basketbol: Bülten'deki ⚽/🏀 seçiciden açılır (tek kapı)
function menuOrganize(){ const v=$("v-more"); if(!v) return; const wrap=v.querySelector(".wrap"); if(!wrap) return;
  const h1=v.querySelector(".ltitle h1"), p=v.querySelector(".ltitle p"); if(h1) h1.textContent="Menü"; if(p) p.textContent="Tahmin listen, analiz, karne ve ayarlar";
  let host=$("menuGroups"); if(!host){ host=document.createElement("div"); host.id="menuGroups"; wrap.prepend(host); }
  for(const [title,items] of MENU_PLAN){ const id="mg-"+norm(title).replace(/\s+/g,"");
    let g=$(id); if(!g){ host.insertAdjacentHTML("beforeend",`<h3 class="mg-h">${esc(title)}</h3><div class="group mlist" id="${id}"></div>`); g=$(id); }
    for(const [sel,t,sub] of items){ const c=v.querySelector(sel); if(!c) continue;
      if(t){ const b=c.querySelector(".tx b"); if(b&&b.firstChild) b.firstChild.nodeType===3?b.firstChild.textContent=t:b.textContent=t; }
      if(sub){ const s=c.querySelector(".tx small"); if(s) s.textContent=sub; }
      if(c.parentElement!==g) g.appendChild(c); } }
  MENU_HIDE.forEach(sel=>{ const c=v.querySelector(sel); if(c) c.hidden=true; });
  // eski boş gruplar kalkar
  wrap.querySelectorAll(":scope > .group.mlist").forEach(g=>{ if(!g.querySelector(".cell:not([hidden])")) g.hidden=true; });
  // ekran başlıkları yeni adlarla
  const hs=document.querySelector("#v-sonuc .ltitle h1"); if(hs) hs.textContent="Kayıtlı tahminler";
  const hk=document.querySelector("#v-karne .ltitle h1"); if(hk) hk.textContent="Tahmin karnesi";
  const ht=document.querySelector("#v-tahmin .ltitle h1"); if(ht) ht.textContent="Maç tahmini";
}
TAB_NAMES.sonuc="Kayıtlı tahminler"; TAB_NAMES.karne="Tahmin karnesi"; TAB_NAMES.more="Menü";
menuOrganize(); setTimeout(menuOrganize,1500); setTimeout(menuOrganize,5000);
document.addEventListener("click",e=>{ if(e.target.closest('nav.tabs button[data-v="more"]')) setTimeout(menuOrganize,0); });
// ---------- v59 Adım 2: üst çubukta yalnız OXXai + Ses; Kupon tek kapı, içinde Kuponum / Oynadıklarım ----------
(function topbarTidy(){
  const tin=document.querySelector(".topbar .in"); if(!tin) return;
  if(!$("hdrBot")){ const b=document.createElement("button"); b.className="iconbtn"; b.id="hdrBot"; b.type="button"; b.setAttribute("aria-label","OXXai sohbet asistanı");
    b.innerHTML=`<svg viewBox="0 0 24 24"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>`; b.onclick=()=>{ buzz(6); try{ botOpen(); }catch(e){} };
    const mode=$("modeBtn"); mode?mode.before(b):tin.appendChild(b); }
  document.body.classList.add("tb2");
})();
const KP={tab:"cp"};
function kuponTab(t){ KP.tab=t; const v=$("v-kupon"); if(!v) return;
  let sg=$("kpSeg"); if(!sg){ const cb0=$("cpBox"); (cb0||v).insertAdjacentHTML(cb0?"beforebegin":"afterbegin",`<div class="seg kp-seg" id="kpSeg" role="group" aria-label="Tahmin listem"><button type="button" data-kt="cp">Listem <small id="kpN1"></small></button><button type="button" data-kt="oyn">Sonuç takibim <small id="kpN2"></small></button></div>`); sg=$("kpSeg");
    sg.onclick=e=>{ const b=e.target.closest("[data-kt]"); if(!b) return; buzz(6); kuponTab(b.dataset.kt); window.scrollTo({top:0}); }; }
  sg.querySelectorAll("[data-kt]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.kt===t));
  const n1=$("kpN1"), n2=$("kpN2"); if(n1) n1.textContent=CP.items.length||""; if(n2){ const w=OYN.L.filter(sl=>oynSt(sl)==="w").length; n2.textContent=OYN.L.length?(w?`${w} bekliyor`:OYN.L.length):""; }
  const cb=$("cpBox"), ob=$("oynBox"); if(cb) cb.hidden=t!=="cp"; if(ob) ob.hidden=t!=="oyn";
  const h1=v.querySelector(".ltitle h1"), hp=v.querySelector(".ltitle p"); if(h1) h1.textContent=t==="oyn"?"Sonuç takibim":"Tahmin listem";
  if(hp) hp.textContent=t==="oyn"?"Takip ettiğin listeler, sonuçları ve kişisel istatistiğin":"Tahminlerini listele, OXXai birlikte tutma olasılığını hesaplasın";
  if(t==="oyn"){ try{ renderOyn(); oynGrade(); }catch(e){} } }
const _rkKP=renderKupon;
renderKupon=function(){ _rkKP(); kuponTab(KP.tab); };
document.addEventListener("click",e=>{ if(e.target.closest('nav.tabs button[data-v="kupon"]')&&!e.target.closest("#moreOyn")) KP.tab=KP.tab||"cp"; },true);
// Menü: Oynadıklarım artık Kupon'un sekmesi (tek kapı); bekleyen sayısı Kupon satırında görünür
MENU_PLAN[0][1]=[["#moreCp","Tahmin listem","Seçtiğin tahminler ve sonuç takibi"]];
MENU_PLAN[1][1]=MENU_PLAN[1][1].filter(x=>x[0]!=="#moreBot");
MENU_HIDE.push("#moreOyn","#moreBot");
oynBadge=function(){ const n=OYN.L.filter(sl=>oynSt(sl)==="w").length; const c=$("moreCp"); if(c){ const b=c.querySelector(".tx small"); if(b) b.textContent=n?`Seçtiğin tahminler · ${n} liste sonuç bekliyor`:"Seçtiğin tahminler ve sonuç takibi"; }
  if($("kpSeg")) kuponTab(KP.tab); };
function openOyn(){ KP.tab="oyn"; const b=document.querySelector('nav.tabs button[data-v="kupon"]'); if(b) b.click(); setTimeout(()=>kuponTab("oyn"),60); }
const mc=$("moreCp"); if(mc) mc.onclick=()=>{ KP.tab="cp"; document.querySelector('nav.tabs button[data-v="kupon"]').click(); };
document.addEventListener("click",e=>{ if(e.target.closest("#cpPlay")) KP.tab="oyn"; },true);
menuOrganize(); oynBadge();

// ---------- v61 Adım 3: Bülten üstü sade — ⚽/🏀 · Ara · ⋯ ; tarih ; tek sıra filtre ----------
(function btTidy(){
  const h=document.querySelector("#v-bulten .bt-head"); if(!h) return; document.body.classList.add("bt3");
  const row=h.querySelector(".tb-row");
  if(row&&!$("btMore")){ const b=document.createElement("button"); b.type="button"; b.className="tb-ic"; b.id="btMore"; b.setAttribute("aria-label","Sıralama ve güncelleme"); b.textContent="⋯"; row.appendChild(b);
    b.onclick=e=>{ e.stopPropagation(); buzz(6); let m=$("btMoreMenu"); if(m){ m.remove(); return; }
      m=document.createElement("div"); m.id="btMoreMenu"; m.className="bt-pop";
      const srt=TL.get();
      m.innerHTML=`<button type="button" data-o="saat">${srt==="saat"?"✓ ":""}🕒 Saate göre sırala</button><button type="button" data-o="lig">${srt!=="saat"?"✓ ":""}🏆 Lige göre grupla</button><button type="button" data-o="upd">↻ Verileri güncelle</button><button type="button" data-o="help">❔ İşaretler ne demek?</button>`;
      b.after(m);
      m.onclick=ev=>{ const x=ev.target.closest("[data-o]"); if(!x) return; const o=x.dataset.o; m.remove();
        if(o==="upd"){ try{ doRefresh(); }catch(_){} return; }
        if(o==="help"){ toast("✅ Güçlü tahmin: olasılık %70+ · 👍 Tahmin: %58+ · ⏸️ Pas: net tahmin yok · 🥇 Altın: OXXai'nin en güvendiği seçim"); return; }
        if(TL.get()!==o){ const so=h.querySelector(".tb-sort"); if(so) so.click(); else { TL.set(o); renderBulten(); } } };
      setTimeout(()=>document.addEventListener("click",function cl(ev){ if(!ev.target.closest("#btMoreMenu")){ const mm=$("btMoreMenu"); if(mm) mm.remove(); document.removeEventListener("click",cl); } }),0); }; }
  try{ if(window.lgChipPaint) lgChipPaint(); }catch(e){}
  const fav=[...h.querySelectorAll('#btChips button[data-f="fav"]')][0]; if(fav) fav.textContent="Favori";
})();
// ---------- v62 Adım 4: isabet bilgisi tek yerde — Tahmin karnesi ----------
function karneOzetHtml(){ const T=DAILY&&DAILY.toplam, C=DAILY&&DAILY.canli, L=lastFull(), k=BOT.st.karne||{n:0};
  let O=null; try{ O=oynStats(); }catch(e){}
  const pc=x=>Math.round((x||0)*100);
  const tile=(v,l,s)=>`<div><b>${v}</b><small>${l}${s?`<br>${s}`:""}</small></div>`;
  let h=`<div class="panel kz"><h2>📒 Karne özeti</h2><p class="note" style="margin-top:0">Tahminler maç başlamadan kilitlenir, sonuç gelince puanlanır. Aşağıdakiler gerçek sonuçlardır.</p><div class="kz-t">`;
  h+=T&&T.n?tile(`%${pc(T.hit)}`,"maç öncesi öneri",`${T.n} öneri`):tile("–","maç öncesi öneri","veri birikiyor");
  h+=T&&T.guclu_n?tile(`%${pc(T.guclu_hit)}`,"güçlü öneri (%70+)",`${T.guclu_n} öneri`):"";
  h+=C&&C.n?tile(`%${pc(C.hit)}`,"canlı seçim",`${C.n} seçim`):"";
  h+=O&&O.n?tile(`%${pc(O.h/O.n)}`,"senin takip ettiklerin",`${O.h}/${O.n} seçim`):"";
  h+=`</div>`;
  const rows=[];
  if(L){ const g=L.guclu&&L.guclu.n?L.guclu:null; rows.push(`🗓️ <b>${L.d===istDay(new Date(Date.now()-864e5))?"Dün":esc(L.d)}</b>: ${L.n} öneri, <b>%${pc(L.hit)}</b> tuttu${g?` · güçlü önerilerde %${pc(g.hit)} (${Math.round(g.hit*g.n)}/${g.n})`:""}.`); }
  if(C&&C.bins){ const hb=C.bins.filter(b=>b[0]>=.75&&b[2]); if(hb.length){ const n=hb.reduce((a,b)=>a+b[2],0), hh=hb.reduce((a,b)=>a+b[2]*b[3],0); rows.push(`🔴 Canlıda %75 ve üstü güvenli seçimler: <b>%${pc(hh/n)}</b> tuttu (${n} seçim).`); } }
  if(k.n) rows.push(`🤖 OXXai'nin sana önerdikleri: ${Math.round(k.hit*k.n)}/${k.n} tuttu (%${pc(k.hit)}).`);
  if(O&&O.n) rows.push(`📋 Takip ettiğin listeler: ${O.slw}/${O.sl} tanesinde tüm tahminler tuttu. <a href="#" data-kz="oyn">Sonuç takibim ›</a>`);
  if(rows.length) h+=`<div class="kz-r">${rows.map(r=>`<p>${r}</p>`).join("")}</div>`;
  const KR=(GELISIM&&GELISIM.olaylar||[]).filter(e=>e.tur==="karne").slice(-7).reverse();
  if(KR.length) h+=`<h3>Günlük karneler</h3>${KR.map(e=>`<p class="kz-g"><b>${esc(e.baslik)}</b> ${esc(e.detay||"")}</p>`).join("")}`;
  return h+`</div>`; }
const _renderKarne4=renderKarne;
renderKarne=function(){ _renderKarne4(); const box=$("karne"); if(!box) return;
  const h1=document.querySelector("#v-karne .ltitle h1"), hp=document.querySelector("#v-karne .ltitle p"); if(h1) h1.textContent="Tahmin karnesi"; if(hp) hp.textContent="OXXai ne kadar tuttu: maç öncesi, canlı ve senin takip ettiklerin";
  let oz=$("kzBox"); if(!oz){ oz=document.createElement("div"); oz.id="kzBox"; box.prepend(oz); } oz.innerHTML=karneOzetHtml();
  // canlı karne paneli özetin hemen altında; teknik paneller tek katlanır başlıkta
  const panels=[...box.querySelectorAll(":scope > .panel, :scope > div > .panel")].filter(p=>!oz.contains(p));
  const live=panels.find(p=>/Canlı karne/.test((p.querySelector("h2")||{}).textContent||""));
  if(live) oz.after(live);
  let det=$("kzTech"); if(!det){ det=document.createElement("details"); det.id="kzTech"; det.className="kz-tech"; det.innerHTML=`<summary>⚙️ Motorun içi: veri, öğrenme, laboratuvar, takım güçleri</summary>`; box.appendChild(det); }
  panels.filter(p=>p!==live&&!det.contains(p)).forEach(p=>det.appendChild(p));
  const a=oz.querySelector('[data-kz="oyn"]'); if(a) a.onclick=e=>{ e.preventDefault(); try{ openOyn(); }catch(_){} };
};
// Gelişim günlüğü yalnız yenilikler ve geliştirmeler; karneler Tahmin karnesinde
const _renderGel4=renderGel;
renderGel=function(){ const G=GELISIM; let saved=null; if(G&&G.olaylar){ saved=G.olaylar; G.olaylar=saved.filter(e=>e.tur!=="karne"); }
  try{ _renderGel4(); } finally{ if(saved) G.olaylar=saved; }
  const p=document.querySelector("#v-gelisim .ltitle p"); if(p) p.textContent="Yenilikler ve sistemin kendi yaptığı geliştirmeler (karneler Tahmin karnesinde)"; };
// Power Now: canlı karne tek satır, ayrıntısı Tahmin karnesinde
const _renderPower4=renderPower;
renderPower=function(){ _renderPower4(); const v=$("v-power"); if(!v) return;
  const c=[...v.querySelectorAll(".pw-card")].find(x=>/Canlı karne/.test(x.textContent)); if(!c) return; const C=DAILY&&DAILY.canli;
  c.innerHTML=`<button type="button" class="pw-kz">📒 Canlı karne${C&&C.n?`: ${C.n} seçim, <b>%${Math.round(C.hit*100)}</b> tuttu`:""}<span>Tahmin karnesi ›</span></button>`;
  c.querySelector(".pw-kz").onclick=()=>{ goView("karne","more"); }; };
const ml4=$("moreGel"); if(ml4){ const s=ml4.querySelector(".tx small"); if(s) s.textContent="Yenilikler ve sistemin kendi geliştirmeleri"; }
// ---------- v63 Adım 5: 🥇 OXXai Altın — günün en güvenilir seçimleri (temkinli, günde en fazla 3) ----------
const GOLD={ thr:.78, omin:1.15, omax:2.00, perDay:3, set:null, at:0, karne:null };
function goldCalc(){ const now=Date.now(), sig=Pick.list().length+"|"+FIXTURES.length+"|"+(MODEL&&MODEL.updated)+"|"+GOLD.thr+"|"+(window.RECV||0)+"|"+(()=>{ try{ const P=DAILY&&DAILY.canli&&DAILY.canli.platt; return P&&P.kabul?P.a+":"+P.b:"-"; }catch(e){ return "-"; } })(); if(GOLD.set&&GOLD.sig===sig&&now-GOLD.at<60e3) return GOLD.set; GOLD.sig=sig;
  const by={};
  for(const m of Pick.list()){ if(m.live||m.started) continue; const t=m.dt.getTime(); if(t<now+30*60e3||t>now+7*864e5) continue;
    const f=m.src==="fx"?FIXTURES.find(x=>x.lg===m.lg&&x.h===m.h&&x.a===m.a):fxOdds(m); if(!f||!f.odds) continue;
    let p=null; try{ p=quickPred(m,f); }catch(e){} if(!p||!p.pm) continue;
    let R=null; try{ R=recOf({H:p.pm[0],D:p.pm[1],A:p.pm[2],o25:p.o25m},f); }catch(e){}
    if(!R||!R.o||R.cp<GOLD.thr||R.o<GOLD.omin||R.o>GOLD.omax) continue;
    (by[istDay(m.dt)]=by[istDay(m.dt)]||[]).push({m,f,R,p}); }
  const S=new Map(); for(const d in by) by[d].sort((a,b)=>b.R.cp-a.R.cp).slice(0,GOLD.perDay).forEach(x=>S.set(fkey(x.m),x));
  GOLD.set=S; GOLD.at=now; return S; }
function goldOf(m){ try{ return goldCalc().get(fkey(m))||null; }catch(e){ return null; } }
const GOLD_SEAL=`<span class="gold-seal"><img src="icons/oxxai-mark.webp" alt="">ALTIN</span>`;
// Bülten satırı
const _ibRowG=ibRow;
ibRow=function(x){ let h=_ibRowG(x); const g=goldOf(x.m); if(!g) return h;
  h=h.replace('<div class="ib-r"','<div class="ib-r gold-row"');
  const i=h.indexOf('<div class="ib-od">'); const j=h.lastIndexOf("</div>",i); if(j>0) h=h.slice(0,j)+GOLD_SEAL+h.slice(j);
  h=h.replace(/class="rk rk-g ?( ?sel)?\s*"/,(s,a)=>`class="rk rk-g gold-odd${a?" sel":""}"`);
  h=h.replace('<div class="rec rec-g">','<div class="rec rec-g rec-gold">');
  return h; };
// 🥇 Altın filtresi
(function(){ const c=$("btChips"); if(!c||$("btGold")) return; const b=document.createElement("button"); b.id="btGold"; b.dataset.f="gold"; b.setAttribute("aria-pressed","false"); b.innerHTML="🥇 Altın"; c.insertBefore(b,c.children[1]||null); b.onclick=()=>{ buzz(6); BT.f="gold"; c.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",x===b)); try{ lgChipPaint(); }catch(e){} renderBulten(); window.scrollTo({top:0}); }; })();
const _rbGold=renderBulten;
renderBulten=function(){ if(BT.f!=="gold") return _rbGold();
  BT.f="all"; try{ _rbGold(); } finally{ BT.f="gold"; }
  const list=$("btList"), box=list&&list.querySelector(".ib"); if(!box) return;
  IB.rows=IB.rows.filter(x=>goldOf(x.m)); IB.i=0; IB.lastLg=null; box.querySelectorAll(".ib-r,.ib-h,.ib-more").forEach(e=>e.remove());
  if(!IB.rows.length){ box.insertAdjacentHTML("beforeend",`<div class="panel empty"><b>Bu gün için Altın seçim yok</b>Altın, OXXai'nin en güvendiği seçimdir: kazanma olasılığı %${Math.round(GOLD.thr*100)} ve üstü, oranı ${GOLD.omin.toFixed(2).replace(".",",")}–${GOLD.omax.toFixed(2).replace(".",",")} arası, günde en fazla ${GOLD.perDay}. Hak eden yoksa rozet verilmez.</div>`); }
  else { ibChunk(box); }
  $("btSub").textContent=`🥇 ${IB.rows.length} Altın seçim`; };
// Power Now: Günün Altın Tahminleri
const _renderPowerG=renderPower;
renderPower=function(){ _renderPowerG(); const v=$("v-power"), body=v&&v.querySelector(".pw-body"); if(!body) return;
  const today=istDay(new Date()), tom=istDay(new Date(Date.now()+864e5));
  let L=[...goldCalc().values()].filter(x=>istDay(x.m.dt)===today); let dayLbl="Bugün";
  if(L.length<2){ L=[...goldCalc().values()].filter(x=>istDay(x.m.dt)===tom); dayLbl="Yarın"; }
  let card=$("pwGold"); if(!card){ card=document.createElement("div"); card.id="pwGold"; card.className="pw-card pw-gold"; body.prepend(card); }
  if(L.length<2){ card.innerHTML=`<div class="pw-h"><span>${GOLD_SEAL} Günün Altın Tahminleri</span></div><p class="note" style="margin:0">Şu an Altın kuralına uyan en az 2 maç yok (olasılık %${Math.round(GOLD.thr*100)}+, oran ${GOLD.omin.toFixed(2).replace(".",",")}–${GOLD.omax.toFixed(2).replace(".",",")}). Hak eden olmadığında OXXai zorlamaz.</p>`; return; }
  L=L.slice(0,3); const P=L.reduce((a,x)=>a*x.R.cp,1), O=L.reduce((a,x)=>a*x.R.o,1);
  card.innerHTML=`<div class="pw-h"><span>${GOLD_SEAL} Günün Altın Tahminleri</span><small>${dayLbl} · ${L.length} maç</small></div>
    ${L.map(x=>`<div class="pw-r"${omA(x.m)}><div class="pw-m"><b>${esc(x.m.h)} - ${esc(x.m.a)}</b><small>${esc(ist(x.m.dt,{hour:"2-digit",minute:"2-digit"}))} · ${esc((x.f&&(x.f.cn||x.f.ln))||(LEAGUES[x.m.lg]||{n:""}).n)}</small></div><div class="pw-s"><span>${esc(x.R.n)}</span><b>%${pc9(x.R.cp)}</b><i>${fO(x.R.o)}</i></div></div>`).join("")}
    <div class="pw-tot"><span>Birlikte tutma olasılığı</span><b>%${pc9(P)}</b></div>
    <button type="button" class="pw-add gold-btn" id="pwGoldAdd">+ Altın tahminleri KUPO'ya ekle</button>${GOLD.karne&&GOLD.karne.n?`<p class="note" style="margin:8px 0 0">📒 Altın kuralına uyan geçmiş tahminler: ${GOLD.karne.h}/${GOLD.karne.n} tuttu (%${Math.round(GOLD.karne.h/GOLD.karne.n*100)}).</p>`:""}`;
  $("pwGoldAdd").onclick=()=>{ buzz([10,30,10]); let n=0; for(const x of L){ if(!CP.items.some(c=>c.k===cpKey(x.m)&&c.mk===x.R.k)){ cpToggle(x.m,x.R.k,+x.R.o,x.R.cp); n++; } } try{ paintCoupon(); }catch(e){} toast(n?`🥇 ${n} Altın seçim KUPO'ya eklendi`:"Altın seçimler zaten KUPO'nda"); };
  // en güçlü önerilerde Altın olanlar mühürlü
  v.querySelectorAll(".pw-line .pw-r[data-om]").forEach(r=>{ const m=OMR.get(r.dataset.om); if(m&&!m.sp&&goldOf(m)&&!r.querySelector(".gold-seal")){ r.classList.add("gold-row"); r.querySelector(".pw-m b")?.insertAdjacentHTML("afterend",GOLD_SEAL); } }); };
// OXXai kartları ve maç sayfası
const _botCardG=botCard;
botCard=function(x,i){ let h=_botCardG(x,i); if(goldOf(x.m)) h=h.replace('<div class="bt-card','<div class="bt-card gold-row').replace('</b><small>',`</b>${GOLD_SEAL}<small>`); return h; };
const _msRenderG=msRender;
msRender=function(){ _msRenderG(); const el=$("msheet"), m=MS.m; if(!el||!m||m.sp) return; const g=goldOf(m); if(!g) return;
  const rb=el.querySelector(".recbig"); if(rb&&!rb.querySelector(".gold-seal")){ rb.classList.add("rec-goldbig"); rb.querySelector("small")?.insertAdjacentHTML("afterend",`<div>${GOLD_SEAL}</div>`); }
  el.querySelectorAll(`.mo[data-mk="${g.R.k}"]`).forEach(b=>b.classList.add("gold-odd")); };
// YH-48: karne hesapları için arşiv günü. Yayın kopyasında data/arsiv_ozet.json (yalnız karne alanları, tek dosya) varsa oradan;
// yoksa ya da gün özette değilse tam data/archive/<gün>.json (eski davranış). Özet tek kez indirilir.
let _AOZ=null;
function arsivKarne(d){ if(!_AOZ) _AOZ=fetch("data/arsiv_ozet.json",{cache:"no-cache"}).then(r=>r.ok?r.json():null).catch(()=>null);
  return _AOZ.then(O=>{ if(O&&O.v===1&&O.g&&Object.prototype.hasOwnProperty.call(O.g,d)) return O.g[d];
    return fetch(`data/archive/${d}.json`,{cache:"no-cache"}).then(r=>r.ok?r.json():null).catch(()=>null); }); }
window.arsivKarne=arsivKarne;
// Altın karnesi: kilitli arşivde aynı kurala uyan önerilerin gerçek sonucu; isabet %72'nin altına düşerse eşik %82'ye çıkar
async function goldKarne(){ try{ const days=(DAILY&&DAILY.gunler||[]).filter(g=>g.n>0).map(g=>g.d).slice(-30); let n=0,h=0;
    for(const d of days){ let A=null; try{ A=await arsivKarne(d); }catch(e){} if(!A) continue;
      for(const v of Object.values(A)){ if(v.ok==null||v.rp==null||!v.ro) continue; if(v.rp>=.78&&v.ro>=GOLD.omin&&v.ro<=GOLD.omax){ n++; if(v.ok) h++; } } }
    GOLD.karne={n,h}; const thr=n>=20&&h/n<.72?.82:.78; if(thr!==GOLD.thr){ GOLD.thr=thr; GOLD.set=null; }
  }catch(e){} }
setTimeout(()=>goldKarne().then(()=>{ try{ if(!$("v-power").hidden) renderPower(); }catch(e){} }),6000);
// Tahmin karnesi özetine Altın satırı
const _karneOzetG=karneOzetHtml;
karneOzetHtml=function(){ let h=_karneOzetG(); const K=GOLD.karne;
  const line=`<p>${GOLD_SEAL} Altın kuralı: olasılık %${Math.round(GOLD.thr*100)}+, oran ${GOLD.omin.toFixed(2).replace(".",",")}–${GOLD.omax.toFixed(2).replace(".",",")}, günde en fazla ${GOLD.perDay}. ${K&&K.n?`Kurala uyan geçmiş tahminler: <b>${K.h}/${K.n}</b> (%${Math.round(K.h/K.n*100)}).`:"Kilitli arşivde henüz yeterli örnek yok; geçmiş sınamada bu güvendeki öneriler %82 tuttu."}</p>`;
  return h.includes('<div class="kz-r">')?h.replace('<div class="kz-r">','<div class="kz-r">'+line):h.replace(/<\/div>$/,`<div class="kz-r">${line}</div></div>`); };

// ---------- v64: yalnızca hobi amaçlı tahmin ve takip aracı — şans oyunu çağrışımlı işlevler kapalı ----------
const LEGAL_SHARE="OXXai: hobi amaçlı maç tahmini ve takip aracı. Şans oyunu değildir. 18+";
// OXXai: hedef orana göre kupon hazırlamaz
const _botAnswerL=botAnswer;
botAnswer=async function(raw){ let I=null; try{ I=botIntent(raw,BOT.ctx); }catch(e){}
  if(I&&I.target) return {html:`OXXai bir şans oyunu aracı değil${botName()}; hedef orana göre liste hazırlamıyorum. İstersen tutma olasılığı en yüksek tahminleri getireyim.`, chips:["Sıradaki maçı öner","3 maçlık liste yap"]};
  return _botAnswerL(raw); };

// ---------- v65: ana ekrana ekleme (yükleme) her seferinde ayrı onay ----------
const _doInstallL=doInstall;
doInstall=function(){ if(!termsAccepted()){ window._pendInst=true; showTerms(true); return; }
  const old=$("instGate"); if(old) old.remove();
  const el=document.createElement("div"); el.className="gate"; el.id="instGate";
  el.innerHTML=`<div class="gbox" role="dialog" aria-modal="true" aria-labelledby="iT"><img class="glogo" src="icons/oxxai-logo.webp" alt="OXXai" loading="lazy" decoding="async">
    <h2 id="iT">OXXai'yi ana ekrana ekle</h2>
    <p>OXXai ana ekranına bir uygulama simgesi olarak eklenir. Çalışması için gereken dosyalar cihazında saklanır ve listelerin yalnızca bu cihazda kalır. Simgeyi kaldırmak veya tarayıcı verilerini silmek listelerini de silebilir. <b>OXXai hobi amaçlı bir maç tahmini ve takip aracıdır; şans oyunu değildir.</b></p>
    <label class="gchk"><input type="checkbox" id="iOk"><span>Anladım. OXXai'yi yalnızca maç tahmini ve takip amacıyla kullanacağım.</span></label>
    <button class="btn" id="iGo" type="button" disabled>Ana ekrana ekle</button><button class="btn ghost" id="iNo" type="button">Şimdi değil</button></div>`;
  document.body.appendChild(el);
  $("iOk").onchange=()=>{ $("iGo").disabled=!$("iOk").checked; };
  $("iNo").onclick=()=>{ el.classList.add("out"); setTimeout(()=>el.remove(),300); };
  $("iGo").onclick=()=>{ try{ const t=JSON.parse(localStorage.getItem("bx-terms")||"{}"); t.inst=Date.now(); localStorage.setItem("bx-terms",JSON.stringify(t)); }catch(e){}
    el.classList.add("out"); setTimeout(()=>el.remove(),300); buzz(10); return _doInstallL(); };
};
document.querySelectorAll("#installBtn,#installPill,#rhInstall").forEach(b=>b&&(b.onclick=()=>doInstall()));
// ---------- v66 💡 Öneri ve görüşler: mesaj geliştiriciye iletilir, iletişim adresi hiçbir yerde görünmez ----------
const FB_KEY="322c9d90-c807-42cd-b2b3-aab8997ca714";   // Web3Forms erişim anahtarı (adres değil; sayfada kullanılmak için)
function openFeedback(topic){
  const old=$("fbGate"); if(old) old.remove();
  let last=0; try{ last=+(localStorage.getItem("bx-fb-last")||0); }catch(e){}
  const el=document.createElement("div"); el.className="gate"; el.id="fbGate";
  el.innerHTML=`<div class="gbox fb" role="dialog" aria-modal="true" aria-labelledby="fbT">
    <h2 id="fbT">💡 Öneri ve görüşler</h2>
    <p>OXXai hobi olarak geliştirilen, ticari olmayan bir projedir. Fikirlerin, hata bildirimlerin ve taleplerin bizim için değerli. Mesajın geliştiriciye iletilir; her mesaja dönüş yapamayabiliriz.</p>
    <label class="fb-l">Konu<select id="fbTopic"><option>Öneri</option><option>Hata bildirimi</option><option>İçerik / kaldırma talebi</option><option>KVKK başvurusu</option><option>Diğer</option></select></label>
    <label class="fb-l">Mesajın<textarea id="fbMsg" maxlength="2000" rows="6" placeholder="Ne düşünüyorsun? Kişisel bilgi (TC kimlik no, telefon, adres) yazma."></textarea><small id="fbCnt">0 / 2000</small></label>
    <label class="fb-l">Cevap istersen e-postan <small>(isteğe bağlı)</small><input id="fbMail" type="email" inputmode="email" autocomplete="email" placeholder="ornek@eposta.com"></label>
    <input id="fbHp" type="checkbox" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px;opacity:0" aria-hidden="true">
    <p class="note fb-n">Mesajın, konu ve (yazdıysan) e-postan, iletim için yurt dışındaki form servisi (Web3Forms) üzerinden geliştiriciye gönderilir; uygulama sürümü dışında cihazından bilgi eklenmez. Ayrıntı: KVKK Aydınlatma Metni md. 9.</p>
    <label class="gchk"><input type="checkbox" id="fbOk"><span>Mesajımın iletilmesi için yurt dışındaki form servisine aktarılmasına açık rıza veriyorum.</span></label>
    <button class="btn" id="fbGo" type="button" disabled>Gönder</button><button class="btn ghost" id="fbNo" type="button">Vazgeç</button>
    <p class="note" id="fbSt" style="text-align:center"></p></div>`;
  document.body.appendChild(el);
  if(topic) $("fbTopic").value=topic;
  const msg=$("fbMsg"), ok=$("fbOk"), go=$("fbGo");
  const upd=()=>{ $("fbCnt").textContent=`${msg.value.length} / 2000`; go.disabled=!(ok.checked&&msg.value.trim().length>=5); };
  msg.oninput=upd; ok.onchange=upd;
  $("fbNo").onclick=()=>{ el.classList.add("out"); setTimeout(()=>el.remove(),300); };
  go.onclick=async()=>{
    if(Date.now()-last<60e3){ $("fbSt").textContent="Biraz önce mesaj gönderdin; lütfen bir dakika sonra tekrar dene."; return; }
    const mail=$("fbMail").value.trim(); if(mail&&!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail)){ $("fbSt").textContent="E-posta adresini kontrol et ya da boş bırak."; return; }
    if($("fbHp").checked){ el.remove(); return; }   // bot tuzağı
    go.disabled=true; $("fbSt").textContent="Gönderiliyor…";
    const body={access_key:FB_KEY, subject:`OXXai · ${$("fbTopic").value}`, from_name:"OXXai Öneri ve görüşler", konu:$("fbTopic").value, message:msg.value.trim().slice(0,2000), surum:(typeof APP_V!=="undefined"?APP_V:""), botcheck:false};
    if(mail){ body.email=mail; body.replyto=mail; }
    try{ const r=await fetch("https://api.web3forms.com/submit",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify(body)});
      const j=await r.json().catch(()=>({}));
      if(r.ok&&j.success!==false){ try{ localStorage.setItem("bx-fb-last",Date.now()); }catch(e){}
        el.querySelector(".gbox").innerHTML=`<h2>Teşekkürler 💙</h2><p>Mesajın geliştiriciye iletildi. Her mesajı okuyoruz; hobi projesi olduğumuz için her birine dönüş yapamayabiliriz.</p><button class="btn" type="button" id="fbClose">Kapat</button>`;
        $("fbClose").onclick=()=>{ el.classList.add("out"); setTimeout(()=>el.remove(),300); }; buzz([10,30,10]); return; }
      throw new Error(j.message||"gönderilemedi");
    }catch(e){ go.disabled=false; $("fbSt").textContent="Mesaj gönderilemedi. İnternet bağlantını kontrol edip tekrar dene."; }
  };
  setTimeout(()=>msg.focus(),200);
}
window.openFeedback=openFeedback;
(function fbMount(){
  const ml=document.querySelector("#v-more .mlist");
  if(ml&&!$("moreFb")){ const c=document.createElement("button"); c.className="cell"; c.id="moreFb"; c.type="button";
    c.innerHTML=`<span class="ic" style="background:linear-gradient(135deg,#FFD166,#F59E0B)"><svg viewBox="0 0 24 24"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/></svg></span><span class="tx"><b>Öneri ve görüşler</b><small>Fikrini, hata bildirimini veya talebini yaz</small></span><span class="ar">›</span>`;
    c.onclick=()=>openFeedback(); ml.appendChild(c); }
  try{ MENU_PLAN[3][1].splice(4,0,["#moreFb","Öneri ve görüşler","Fikrini, hata bildirimini veya talebini yaz"]); menuOrganize(); }catch(e){}
})();
document.addEventListener("click",e=>{ const a=e.target.closest("[data-fb]"); if(!a) return; e.preventDefault(); openFeedback(a.dataset.fb||""); });
// ---------- v68: 🥇 Hazır tahminler — "Maç tahmini" açılınca en yakın maçlardan Altın ve Güçlü net tahminler; tarih seçilerek ileri günler ----------
const TP={ mode:"near", day:null, karne:null };
const tpDay=o=>istDay(new Date(Date.now()+o*864e5));
function tpCands(){ const now=Date.now(), out=[];
  for(const m of Pick.list()){ const t=m.dt.getTime(); if(!m.live&&t<now-2*3600e3) continue;
    const f=m.src==="fx"?FIXTURES.find(x=>x.lg===m.lg&&x.h===m.h&&x.a===m.a):fxOdds(m); if(!f||!f.odds) continue;
    let p=null; try{ p=quickPred(m,f); }catch(e){} if(!p||!p.pm) continue;
    let R=null; try{ R=recOf({H:p.pm[0],D:p.pm[1],A:p.pm[2],o25:p.o25m},f); }catch(e){}
    if(!R||!R.o||R.cp<.70||R.o<GOLD.omin||R.o>GOLD.omax) continue;   // yalnız güçlü ve anlamlı oranlı (GOLD.omin–GOLD.omax) seçimler
    out.push({m,f,R,p,d:istDay(m.dt),on:m.live||m.started||t<=now}); }
  // Altın: günde en fazla 3, olasılık eşiği GOLD.thr (Bülten ve Power Now ile aynı kural)
  const by={}; for(const x of out) (by[x.d]=by[x.d]||[]).push(x);
  for(const d in by) by[d].filter(x=>x.R.cp>=GOLD.thr).sort((a,b)=>b.R.cp-a.R.cp).slice(0,GOLD.perDay).forEach(x=>x.gold=true);
  for(const x of out) if(!x.gold&&goldOf(x.m)) x.gold=true;
  return out; }
function tpPick(){ const all=tpCands(), now=Date.now(); let L, lbl;
  if(TP.mode==="near"){ L=all.filter(x=>x.on||x.m.dt.getTime()<now+36*3600e3); lbl="Başlamış ve önümüzdeki 36 saat"; }
  else { const d=TP.mode==="today"?tpDay(0):TP.mode==="tom"?tpDay(1):TP.day; L=all.filter(x=>x.d===d); lbl=ist(new Date(d+"T12:00:00+03:00"),{day:"numeric",month:"long",weekday:"long"}); }
  const G=L.filter(x=>x.gold).sort((a,b)=>(b.on-a.on)||(a.m.dt-b.m.dt));
  const S=L.filter(x=>!x.gold).sort((a,b)=>b.R.cp-a.R.cp).slice(0,8).sort((a,b)=>(b.on-a.on)||(a.m.dt-b.m.dt));
  return {G,S,lbl,maxDay:all.reduce((a,x)=>x.d>a?x.d:a,tpDay(0))}; }
function tpRow(x){ const m=x.m, lg=(x.f&&(x.f.cn||x.f.ln))||(LEAGUES[m.lg]||{n:""}).n;
  const t=m.live?`<em class="tp-live">● ${esc(m.hs??0)}-${esc(m.as??0)}${m.clock?" · "+esc(m.clock):""}</em>`:x.on?`<em class="tp-live">Başladı</em>`:esc((istDay(m.dt)===tpDay(0)?"":ist(m.dt,{day:"numeric",month:"short"})+" ")+ist(m.dt,{hour:"2-digit",minute:"2-digit"}));
  const inCp=CP.items.some(c=>c.k===cpKey(m)&&c.mk===x.R.k);
  return `<div class="tp-r${x.gold?" gold-row":""}"${omA(m)}><div class="tp-m"><b>${esc(m.h)} - ${esc(m.a)}</b><small>${t} · ${esc(lg)}</small></div>
    <div class="tp-p">${x.gold?GOLD_SEAL:`<span class="tp-g">GÜÇLÜ</span>`}<span class="tp-n">${esc(x.R.n)}</span><span class="tp-pc">%${pc9(x.R.cp)} · ${fO(x.R.o)}</span></div>
    <button type="button" class="tp-add${inCp?" on":""}" data-tpk="${esc(fkey(m))}" aria-label="${inCp?"KUPO'dan çıkar":"KUPO'ya ekle"}">${inCp?"✓":"+"}</button></div>`; }
function renderTP(){ const v=$("v-tahmin"); if(!v) return; let box=$("tpBox");
  if(!box){ box=document.createElement("div"); box.id="tpBox"; box.className="tp-box"; const s=$("todayStrip"); s.parentNode.insertBefore(box,s); }
  const {G,S,lbl,maxDay}=tpPick(); TP.rows=[...G,...S];
  const K=TP.karne, kl=K&&K.n>=10?`📒 Bu kurala uyan geçmiş tahminler (${K.g==null?"son 30 gün":K.g<=1?"kilitli kayıt, şimdilik 1 gün — örnek az":"kilitli kayıtlar, son "+K.g+" gün"}): <b>${K.h}/${K.n}</b> tuttu (%${Math.round(K.h/K.n*100)}).`:"";
  const ch=(k,t)=>`<button type="button" data-tpm="${k}" aria-pressed="${TP.mode===k}">${t}</button>`;
  box.innerHTML=`<div class="tp-h"><div><b>${GOLD_SEAL} Hazır tahminler</b><small>${esc(lbl)}</small></div></div>
    <div class="tp-ch">${ch("near","En yakın")}${ch("today","Bugün")}${ch("tom","Yarın")}<label class="tp-dt${TP.mode==="date"?" on":""}">📅 <span>${TP.mode==="date"?esc(ist(new Date(TP.day+"T12:00:00+03:00"),{day:"numeric",month:"short"})):"Tarih"}</span><input type="date" id="tpDate" min="${tpDay(0)}" max="${maxDay}" value="${TP.day||tpDay(2)}" aria-label="Tarih seç"></label></div>
    ${G.length||S.length?`${G.map(tpRow).join("")}${S.length?`${G.length?`<div class="tp-sep">Güçlü tahminler</div>`:""}${S.map(tpRow).join("")}`:""}
    <button type="button" class="pw-add gold-btn" id="tpAll">+ ${G.length?"Altın tahminleri":"Tümünü"} KUPO'ya ekle</button>`
    :`<p class="note tp-empty">Bu aralıkta kurala uyan tahmin yok. OXXai zorlamaz: yalnız kazanma olasılığı %70+ ve oranı ${GOLD.omin.toFixed(2).replace(".",",")}–${GOLD.omax.toFixed(2).replace(".",",")} olan seçimleri gösterir. Başka bir gün seç.</p>`}
    <p class="note tp-k">Altın: olasılık %${Math.round(GOLD.thr*100)}+, günde en fazla ${GOLD.perDay} · Güçlü: %70+. ${kl} Tahmindir, garanti değildir.</p>`;
  box.querySelectorAll("[data-tpm]").forEach(b=>b.onclick=()=>{ buzz(6); TP.mode=b.dataset.tpm; renderTP(); });
  const di=$("tpDate"); di.onchange=()=>{ if(!di.value) return; TP.mode="date"; TP.day=di.value; renderTP(); };
  box.querySelectorAll(".tp-add").forEach(b=>b.onclick=e=>{ e.stopPropagation(); const x=TP.rows.find(r=>fkey(r.m)===b.dataset.tpk); if(!x) return; buzz(8);
    cpToggle(x.m,x.R.k,+x.R.o,x.R.cp); try{ paintCoupon(); }catch(e){} renderTP(); });
  const all=$("tpAll"); if(all) all.onclick=()=>{ buzz([10,30,10]); let n=0; for(const x of (G.length?G:TP.rows)){ if(!CP.items.some(c=>c.k===cpKey(x.m)&&c.mk===x.R.k)){ cpToggle(x.m,x.R.k,+x.R.o,x.R.cp); n++; } } try{ paintCoupon(); }catch(e){} toast(n?`🥇 ${n} tahmin KUPO'ya eklendi`:"Bu tahminler zaten KUPO'nda"); renderTP(); }; }
async function tpKarne(){ try{ const days=(DAILY&&DAILY.gunler||[]).filter(g=>g.n>0).map(g=>g.d).slice(-30); let n=0,h=0;
  for(const d of days){ let A=null; try{ A=await arsivKarne(d); }catch(e){} if(!A) continue;
    for(const v of Object.values(A)){ if(v.ok==null||v.rp==null||!v.ro) continue; if(v.rp>=.70&&v.ro>=GOLD.omin&&v.ro<=GOLD.omax){ n++; if(v.ok) h++; } } }
  TP.karne={n,h}; }catch(e){} }
const _tahminResetTP=tahminReset;
tahminReset=function(){ _tahminResetTP(); TP.mode="near"; TP.day=null; try{ renderTP(); }catch(e){} };
const _renderStripTP=renderStrip;
renderStrip=function(){ _renderStripTP(); try{ const v=$("v-tahmin"); if(v&&(!v.hidden||!$("tpBox"))) renderTP(); }catch(e){} };
setTimeout(()=>tpKarne().then(()=>{ try{ renderTP(); }catch(e){} }),7000);
setTimeout(()=>{ try{ renderTP(); }catch(e){} },1500);
