// YH-116 belirsiz ad sondası (YH-92 sondası iskeleti): bültendeki her takım için "<takım> maçı" sorusu + büyük kulüp kontrol soruları; cevap sorulan takımın maçına mı gidiyor?
// doğru = cevap metni takımın bültendeki adını içeriyor, genel liste ("Önümüzdeki …") değil, "bulamadım" değil.
// Kullanım: node lab/bot_tek_takim_sonda.mjs <çıktı.json>   (BOT_COACH_TIME ile saat sabitlenir; kök = bu dosyanın deposu)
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
await p.waitForTimeout(2500); await p.evaluate(async () => { try { PL_RESET(); } catch (e) { } try { await (window.BOT70 && BOT70.ready); } catch (e) { } });
// belirsiz kelimeler: bültende (8 gün, başlamamış, genç / kadın / B takımı hariç) en az iki farklı takımın adında geçen ayırt edici kelime;
// adaylardan en az biri büyük ligde (findTeam(ad).lg ∈ TOP), en az biri değil. Soru "<kelime> maçı"; doğru = cevap büyük lig adaylarından birinin adını içeriyor.
const cases = await p.evaluate(() => { const TOP = new Set(["tr1","tr2","en","es","it","de","fr","pt","nl","ucl","uel","uecl","be"]);
  const GX = /\(k\)|\(frw\)|\bwomen\b|\bkadin\b|\bu ?1\d\b|\bu ?2\d\b|\bii\b|\breserves?\b| b$/;
  const now = Date.now(), T = new Set(); for (const m of Pick.list()) { const t = m.dt.getTime(); if (t < now || t > now + 8 * 864e5 || m.live || m.started) continue; for (const n of [m.h, m.a]) if (!GX.test(norm(n) + " ")) T.add(n); }
  let S = new Set(); try { S = BOT69._stop || new Set(); } catch (e) { }
  const by = {}; for (const n of T) for (const w of new Set(tmTok(n))) { if (w.length < 4 || S.has(w)) continue; (by[w] = by[w] || []).push(n); }
  const top = n => { try { const t = findTeam(n); return !!(t && TOP.has(t.lg)); } catch (e) { return false; } };
  const out = []; for (const [w, L] of Object.entries(by)) { if (L.length < 2) continue; const B = L.filter(top), K = L.filter(n => !top(n)); if (B.length && K.length) out.push({ w, buyuk: B, kucuk: K }); }
  return out.sort((a, b) => a.w.localeCompare(b.w)); });
const rows = [];
for (const c of cases) { const q = c.w + " maçı";
  const r = await p.evaluate(async q => { BOT.ctx = null; BOT.hist = []; if (window.BOT70) { BOT70.resetSession(); BOT70.testMode(true); }
    let R; try { R = await botAnswer(q); } catch (e) { R = { html: "" }; } const d = document.createElement("div"); d.innerHTML = R.html || ""; return d.textContent.replace(/\s+/g, " ").trim(); }, q);
  const lo = r.toLowerCase(), bas = r.slice(0, 160).toLowerCase();
  const ilk = n => { const i = bas.indexOf(n.toLowerCase()); return i < 0 ? 1e9 : i; };
  const ib = Math.min(...c.buyuk.map(ilk)), ik = Math.min(...c.kucuk.map(ilk));
  rows.push({ soru: q, buyuk: c.buyuk, kucuk: c.kucuk, dogru: ib < 1e9 && ib <= ik, text: r.slice(0, 300) });
}
fs.writeFileSync(OUT, JSON.stringify({ saat: NOW.toISOString(), n: rows.length, pageerror: errs, rows }, null, 1));
console.log(`[belirsiz] ${rows.length} soru · büyük lig takımına giden ${rows.filter(x => x.dogru).length} · pageerror ${errs.length}`);
await b.close(); srv.close();
