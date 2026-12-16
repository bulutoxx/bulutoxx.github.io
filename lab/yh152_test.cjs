// YH-152: taban (8766) ve aday (8767) yayın kopyasında takım adı eşlemesi; FIXTURES adların kendi cc'siyle doldurulur.
// Kullanım: node lab/yh152_test.cjs <adlar.json> <çıktı.json>
const {chromium}=require('playwright');const fs=require('fs');
const NM=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
async function run(b,url){const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.route(/^https?:\/\/(?!localhost)/,r=>r.abort());await p.goto(url);await p.waitForTimeout(8000);
 const r=await p.evaluate(NM=>{const o={};for(const set of Object.keys(NM)){
   FIXTURES=Object.entries(NM[set]).map(([n,v])=>({src:v.src==='iddaa'?'iddaa':undefined,h:n,a:'',cc:v.cc}));
   o[set]={};for(const n of Object.keys(NM[set])){const t=findTeam(n);const bt=bestTeamName(n);const T=allTeams().find(x=>x.name===bt);o[set][n]={exact:!!t,bt,blg:T?(T.lg||null):null};}}return o;},NM);
 await p.close();return {r,errs};}
(async()=>{const b=await chromium.launch();const A=await run(b,'http://localhost:8766/');const B=await run(b,'http://localhost:8767/');await b.close();
 const out={};for(const set of Object.keys(NM)){out[set]=[];for(const n of Object.keys(NM[set])){const a=A.r[set][n],c=B.r[set][n];
  out[set].push({ad:n,...NM[set][n],exact:a.exact,taban:a.bt,taban_lig:a.blg,aday:c.bt,degisti:a.bt!==c.bt,bulanik:!a.exact&&a.bt!==n});}}
 out.sayfa_hatasi={taban:A.errs.length,aday:B.errs.length};
 fs.writeFileSync(process.argv[3],JSON.stringify(out,null,1));
 for(const set of Object.keys(NM)){const L=out[set];if(!Array.isArray(L))continue;console.log(set,'ad',L.length,'bulanık',L.filter(x=>x.bulanik).length,'değişen',L.filter(x=>x.degisti).length,'tam eşleşmede değişen',L.filter(x=>x.exact&&x.degisti).length,'model ligi değişen',L.filter(x=>x.src!=='iddaa'&&x.degisti).length,'yeni eşlenen',L.filter(x=>!x.bulanik&&!x.exact&&x.aday!==x.ad).length);}
 console.log('sayfa hatası',out.sayfa_hatasi);})();
