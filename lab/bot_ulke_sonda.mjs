// YH-117 ülke adı sondası: bültende (8 gün) maçı olan ve ülkesi CC'de karşılıksız (CC2 listesi) her lig için İngilizce ülke adıyla soru.
// "<ingilizce ülke> <lig adının geri kalanı> maçları" ve aynı sorunun "league" yazımı; doğru = cevabın ilk 160 karakteri ligin adını taşıyor.
// Kontrol: Türkçe "<lig adı> maçları" + büyük lig soruları (A / B metni birebir aynı olmalı). Kullanım: node lab/bot_ulke_sonda.mjs <çıktı.json>
import fs from "fs"; import path from "path"; import http from "http"; import { createRequire } from "module"; import { fileURLToPath } from "url";
const require = createRequire(import.meta.url);
const ROOT = process.env.SONDA_KOK || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.argv[2] || "sonda.json";
const NOW = new Date(process.env.BOT_COACH_TIME || Date.now());
const { chromium } = require("playwright");
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const srv = await new Promise(res => { const s = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html";
  const f = path.join(ROOT, path.normalize(p).replace(/^(\.\.[/\\])+/, "")); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream" }); r.end(b); }); });
  s.listen(0, "127.0.0.1", () => res(s)); });
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
await ctx.addInitScript(() => { localStorage.setItem("bx-terms", JSON.stringify({ v: "2.0", at: Date.now(), kvkk: true, inst: Date.now() })); localStorage.setItem("bx-oxxai-hos", "1"); localStorage.setItem("bx-oxxai-ikon", "1"); });
const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(String(e.message || e).slice(0, 200)));
await p.clock.setFixedTime(NOW);
await p.route(/iddaa\.com|espn|jasoncameron|jsdelivr|api-sports|huggingface|googleapis|gstatic/, r => r.fulfill({ status: 404, body: "" }));
await p.goto(`http://127.0.0.1:${srv.address().port}/index.html`, { timeout: 90000 }); await p.waitForTimeout(3000);
for (let i = 0; i < 45; i++) { const ok = await p.evaluate(() => { try { if (FIXTURES.length && window.PL_RESET) PL_RESET(); return FIXTURES.length && Pick.list().length && !!DAILY; } catch (e) { return false; } }); if (ok) break; if (i % 5 === 4) await p.evaluate(() => { try { dailyLoad(); } catch (e) { } }); await p.waitForTimeout(1000); }
try { await p.waitForLoadState("networkidle", { timeout: 20000 }); } catch (e) { }
const CC2 = {lubnan:"lebanon",urdun:"jordan",ozbekistan:"uzbekistan",katar:"qatar",umman:"oman",nikaragua:"nicaragua","birlesik arap emirlikleri":"uae emirates",
  irak:"iraq",bahreyn:"bahrain",iran:"iran",zambiya:"zambia",ruanda:"rwanda",uganda:"uganda",guatemala:"guatemala",honduras:"honduras",myanmar:"myanmar",kenya:"kenya",
  nijerya:"nigeria",gana:"ghana",cezayir:"algeria",tunus:"tunisia",kuveyt:"kuwait",suriye:"syria",filistin:"palestine",hindistan:"india",vietnam:"vietnam",malezya:"malaysia",
  singapur:"singapore",kanada:"canada","kosta rika":"costa rica",panama:"panama","el salvador":"el salvador",jamaika:"jamaica",tanzanya:"tanzania",etiyopya:"ethiopia",
  "hong kong":"hong kong",kamerun:"cameroon",senegal:"senegal","fildisi sahili":"ivory coast",bangladesh:"bangladesh",tacikistan:"tajikistan",kirgizistan:"kyrgyzstan",
  turkmenistan:"turkmenistan",moldova:"moldova",belarus:"belarus",luksemburg:"luxembourg",malta:"malta",andorra:"andorra","san marino":"san marino",cebelitarik:"gibraltar"};
const KONTROL = ["süper lig maçları","türkiye süper lig","premier lig maçları","england premier league","ingiltere premier lig","bundesliga","almanya 2 bundesliga","la liga maçları",
  "serie a","ligue 1","eredivisie","şampiyonlar ligi","avrupa ligi","mısır premier lig","egypt premier league","zambiya süper lig","ispanya kupası","katar yıldızlar ligi",
  "lübnan premier lig maçları","ürdün pro ligi","umman ligi","yunanistan süper lig","czech cup","polonya kupası","saudi pro league","iskoçya premiership"];
const cases = await p.evaluate(CC2 => { const keys = Object.keys(CC2).sort((a, b) => b.split(" ").length - a.split(" ").length);
  const now = Date.now(), seen = new Set(), out = [];
  for (const m of Pick.list()) { const t = m.dt.getTime(); if (t < now || t > now + 8 * 864e5 || m.live || m.started || seen.has(m.lg)) continue; seen.add(m.lg);
    const L = LEAGUES[m.lg]; const lab = (L && L.n) || ""; const raw = lab.split(/,| - /)[0].trim(); const n = norm(raw);
    if (!raw || /women|kadin|\(k\)|\bu ?\d\d\b|juvenil|youth|kupa|cup/.test(n)) continue;
    const c = keys.find(k => n === k || n.startsWith(k + " ")); if (!c) continue;
    const words = raw.split(/\s+/); const rest = words.slice(c.split(" ").length).join(" ").toLocaleLowerCase("tr"); if (!rest) continue;
    for (const a of CC2[c].split(" ")) { out.push({ lg: m.lg, ad: raw, soru: `${a} ${rest} maçları` });
      const lgq = rest.replace(/\blig(i)?\b/g, "league"); if (lgq !== rest) out.push({ lg: m.lg, ad: raw, soru: `${a} ${lgq}` }); }
    out.push({ lg: m.lg, ad: raw, soru: `${raw.toLocaleLowerCase("tr")} maçları`, kontrol: true }); }
  return out; }, CC2);
for (const q of KONTROL) cases.push({ soru: q, kontrol: true });
const rows = [];
for (const c of cases) {
  const r = await p.evaluate(async q => { BOT.ctx = null; BOT.hist = []; if (window.BOT70) { BOT70.resetSession(); BOT70.testMode(true); }
    let R; try { R = await botAnswer(q); } catch (e) { R = { html: "" }; } const d = document.createElement("div"); d.innerHTML = R.html || ""; return d.textContent.replace(/\s+/g, " ").trim(); }, c.soru);
  const dogru = c.ad ? await p.evaluate(([t, a]) => norm(t.slice(0, 160)).includes(norm(a)), [r, c.ad]) : null;
  rows.push({ ...c, dogru, text: r.slice(0, 400) });
}
const S = rows.filter(x => !x.kontrol);
fs.writeFileSync(OUT, JSON.stringify({ saat: NOW.toISOString(), n: S.length, dogru: S.filter(x => x.dogru).length, kontrol: rows.length - S.length, pageerror: errs, rows }, null, 1));
console.log(`[ülke] ${S.length} soru · doğru lig ${S.filter(x => x.dogru).length} · kontrol ${rows.length - S.length} · pageerror ${errs.length}`);
await b.close(); srv.close();
