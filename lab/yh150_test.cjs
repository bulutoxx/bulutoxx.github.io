// YH-150 sınaması: sohbette lig için liste isteğinde yalnız 1 sağlam maç varken tek maçın gösterilmesi.
// Kullanım: node lab/yh150_test.cjs <taban_kok> <aday_kok>   → data/yh150_lab.json, çıkış 0 = kapı (1) geçti
// İki kök aynı veriyle (aday kökün data/ klasörü) sunulur; saat sabit, dış istekler engelli, 390 px, SW kapalı.
const fs = require("fs"), path = require("path"), http = require("http");
const { chromium } = require("playwright");
const [TABAN, ADAY] = process.argv.slice(2).map(p => path.resolve(p));
const DATA = path.join(ADAY, "data");
const NOW = new Date(process.env.YH150_TIME || Date.now());
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
function serve(root) {
  return new Promise(res => { const s = http.createServer((q, r) => {
    let p = decodeURIComponent((q.url || "/").split("?")[0]); if (p === "/") p = "/index.html";
    const rel = path.normalize(p).replace(/^(\.\.[/\\])+/, "");
    const f = rel.startsWith("/data/") ? path.join(DATA, rel.slice(6)) : path.join(root, rel);
    fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream", "cache-control": "no-store" }); r.end(b); });
  }); s.listen(0, "127.0.0.1", () => res(s)); });
}
async function open(browser, port) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  await ctx.addInitScript(() => { localStorage.setItem("bx-terms", JSON.stringify({ v: "2.0", at: Date.now(), kvkk: true, inst: Date.now() })); localStorage.setItem("bx-oxxai-hos", "1"); localStorage.setItem("bx-oxxai-ikon", "1"); });
  const p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(String(e && e.message || e).slice(0, 200)));
  await p.clock.setFixedTime(NOW);
  await p.route(/iddaa\.com|espn|jasoncameron|jsdelivr|api-sports|huggingface|googleapis|gstatic/, r => r.fulfill({ status: 404, body: "" }));
  await p.goto(`http://127.0.0.1:${port}/index.html`, { timeout: 90000 });
  await p.waitForTimeout(3000);
  for (let i = 0; i < 45; i++) {
    const st = await p.evaluate(() => { try { if (FIXTURES.length && window.PL_RESET) PL_RESET(); return [FIXTURES.length, Pick.list().length, !!DAILY]; } catch (e) { return [0, 0, false]; } });
    if (st[0] && st[1] && st[2]) break;
    if (i % 5 === 4) await p.evaluate(() => { try { dailyLoad(); } catch (e) { } });
    await p.waitForTimeout(1000);
  }
  try { await p.waitForLoadState("networkidle", { timeout: 20000 }); } catch (e) { }
  await p.waitForTimeout(1500);
  await p.evaluate(async () => { try { PL_RESET(); GOLD.set = null; } catch (e) { } try { await (window.BOT70 && BOT70.ready); } catch (e) { } });
  let prev = -1;
  for (let i = 0; i < 15; i++) { const n = await p.evaluate(() => { try { const t = Date.now(); return botPre({ from: t, to: t + 4 * 864e5 }).length; } catch (e) { return -1; } }); if (n > 0 && n === prev) break; prev = n; await p.waitForTimeout(1000); }
  return { ctx, p, errs };
}
async function ask(p, q) {
  return p.evaluate(async q => {
    BOT.ctx = null; BOT.hist = []; Object.assign(BOT.st, { ad: "", lg: {}, tm: {}, risk: "orta", oner: [], karne: { n: 0, hit: 0 } });
    if (BOT.v69) BOT.v69 = {}; CP.items.length = 0; if (window.BOT70) { BOT70.resetSession(); BOT70.testMode(true); }
    let R; try { R = await botAnswer(q); } catch (e) { R = { html: "HATA " + e }; }
    const d = document.createElement("div"); d.innerHTML = R.html || "";
    return { html: R.html || "", text: d.textContent.replace(/\s+/g, " ").trim(), cards: (R.html || "").split(/class="bt-card(?=[ "])/).length - 1, chips: R.chips || [] };
  }, q);
}
// Soru, istenen lige çözümlenmeli: cevapta "(<lig adı>)" geçmeli. İlk koşuda "La Liga 2 maçlık" → La Liga 2 (es2),
// "Mısır Premier Lig" → başka lig oldu (ölçüm aracı hatası; ölçüt değişmedi). Çözümlenmeyen soru biçimi atlanır, sonraki denenir.
const BICIM = [ad => `${ad} 2 maçlık liste`, ad => `${ad} için 2 maçlık liste yap`, ad => `2 maçlık liste ${ad}`];
async function sor(A, B, ad) {
  for (const f of BICIM) { const q = f(ad); const a = await ask(A.p, q), b = await ask(B.p, q);
    if (b.text.includes(`(${ad})`) || a.text.includes(`(${ad})`)) return { q, a, b, cozuldu: true }; }
  return { q: BICIM[0](ad), cozuldu: false };
}
(async () => {
  const browser = await chromium.launch();
  const sA = await serve(TABAN), sB = await serve(ADAY);
  const A = await open(browser, sA.address().port), B = await open(browser, sB.address().port);
  // lig başına 4 günlük farklı sağlam maç sayısı (aday sayfasında; veri ortak)
  const say = await B.p.evaluate(() => { const t = Date.now(), L = botPre({ from: t, to: t + 4 * 864e5 }), o = {};
    for (const x of L) { (o[x.m.lg] = o[x.m.lg] || new Set()).add(x.m.lg + "|" + x.m.h + "|" + x.m.a); }
    const ad = {}; for (const k of Object.keys(LEAGUES)) ad[k] = LEAGUES[k].n; const out = {}; for (const [k, v] of Object.entries(o)) out[k] = { n: v.size, ad: ad[k], m: [...v] }; return out; });
  const tek = Object.entries(say).filter(([, v]) => v.n === 1), cok = Object.entries(say).filter(([, v]) => v.n >= 2).sort((a, b) => b[1].n - a[1].n);
  const sifir = await B.p.evaluate(() => { const t = Date.now(), has = new Set(botPre({ from: t, to: t + 4 * 864e5 }).map(x => x.m.lg)); return Object.keys(LEAGUES).filter(k => !has.has(k) && LEAGUES[k].n).slice(0, 4).map(k => [k, LEAGUES[k].n]); });
  const rap = { zaman: new Date().toISOString(), saat: NOW.toISOString(), tek: [], cok: [], ligsiz: [], sifir: [], hata: { taban: A.errs, aday: B.errs } };
  let ok = tek.length >= 1 && cok.length >= 3;
  for (const [lg, v] of tek) {
    const S = await sor(A, B, v.ad); if (!S.cozuldu) { rap.tek.push({ lg, q: S.q, cozulmedi: true }); continue; }
    const { q, a, b } = S; const [, h, aw] = v.m[0].split("|");
    const g = b.cards === 1 && b.text.includes(h) && b.text.includes(aw) && !/birlikte tutma/i.test(b.text) && !/KUPO'ya ekle/.test(b.html) && /yalnız 1 maç/.test(b.text);
    rap.tek.push({ lg, q, mac: v.m[0], taban: a.text.slice(0, 200), aday: b.text.slice(0, 300), gecti: g }); ok = ok && g;
  }
  for (const [lg, v] of cok) { const S = await sor(A, B, v.ad); if (!S.cozuldu) { rap.cok.push({ lg, n: v.n, q: S.q, cozulmedi: true }); continue; }
    const { q, a, b } = S; const g = a.html === b.html && b.cards >= 2; rap.cok.push({ lg, n: v.n, q, birebir: a.html === b.html, kart: b.cards, gecti: g, aday: b.text.slice(0, 160) }); ok = ok && g; }
  for (const q of ["3 maçlık liste yap", "2 maçlık kupon yap", "4lü kupon hazırla", "bana yarın için 3 maçlık kupon", "kupon yap"]) { const a = await ask(A.p, q), b = await ask(B.p, q); const g = a.html === b.html; rap.ligsiz.push({ q, birebir: g, kart: b.cards }); ok = ok && g; }
  for (const [lg, ad] of sifir) { const S = await sor(A, B, ad); if (!S.cozuldu) { rap.sifir.push({ lg, q: S.q, cozulmedi: true }); continue; } const { q, a, b } = S; const g = a.html === b.html; rap.sifir.push({ lg, q, birebir: g, aday: b.text.slice(0, 160) }); ok = ok && g; }
  const say1 = a => a.filter(x => !x.cozulmedi).length;
  ok = ok && say1(rap.tek) >= 1 && say1(rap.cok) >= 3 && say1(rap.sifir) >= 1 && !A.errs.length && !B.errs.length;
  rap.gecti = ok;
  fs.writeFileSync(path.join(ADAY, "data", "yh150_lab.json"), JSON.stringify(rap, null, 1) + "\n");
  console.log(JSON.stringify({ tek: rap.tek.map(x => [x.lg, x.cozulmedi ? "çözülmedi" : x.gecti]), cok: rap.cok.map(x => [x.lg, x.n, x.cozulmedi ? "çözülmedi" : x.birebir]), ligsiz: rap.ligsiz.map(x => x.birebir), sifir: rap.sifir.map(x => x.birebir), hata: rap.hata, gecti: ok }));
  await browser.close(); sA.close(); sB.close(); process.exit(ok ? 0 : 1);
})();
