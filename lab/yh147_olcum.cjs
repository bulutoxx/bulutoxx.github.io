#!/usr/bin/env node
// YH-147 ölçümü (kapı lab/YOL_HARITASI.md YH-147'de önceden kayıtlı, 2026-12-13 00:40 UTC).
// Kullanım: node lab/yh147_olcum.cjs <taban_klasör> <aday_klasör> [tur=7]  → data/yh147_lab.json
// Yerel sunucu, 390 px, soğuk önbellek, SW kapalı. ESPN skor tablosu istekleri sahte yanıt (300 ms gecikme, lig başına tek "pre" maç);
// diğer dış alan adları engelli (tjk / atyarisi dahil hiçbir dış istek gitmez).
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const [TABAN, ADAY] = [path.resolve(process.argv[2]), path.resolve(process.argv[3])], TUR = +(process.argv[4] || 7);
const TIP = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
function sunucu(kok, port) {
  return new Promise(r => { const s = http.createServer((q, w) => {
    let f = decodeURIComponent(q.url.split("?")[0]); if (f.endsWith("/")) f += "index.html";
    const fp = path.join(kok, f); if (!fp.startsWith(kok) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { w.writeHead(404); return w.end(); }
    w.writeHead(200, { "Content-Type": TIP[path.extname(fp)] || "application/octet-stream", "Cache-Control": "no-cache" }); w.end(fs.readFileSync(fp)); }).listen(port, () => r(s)); });
}
const sahte = slug => JSON.stringify({ events: [{ id: "yh147-" + slug, date: new Date(Date.now() + 6 * 3600e3).toISOString(), status: { type: { state: "pre", shortDetail: "" } },
  competitions: [{ competitors: [{ homeAway: "home", score: "", team: { id: "1", displayName: "Ev " + slug, logo: "" } }, { homeAway: "away", score: "", team: { id: "2", displayName: "Dep " + slug, logo: "" } }], details: [] }] }] });
async function tur(br, port) {
  const c = await br.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  const t0 = Date.now(), sb = [];
  await c.route(u => !u.href.startsWith(`http://localhost:${port}`), async r => {
    const u = r.request().url();
    if (/espn\.com\/apis\/site\/v2\/sports\/soccer\/[^/]+\/scoreboard/.test(u)) {
      sb.push({ u, t: Date.now() - t0 }); await new Promise(z => setTimeout(z, 300));
      const slug = u.split("/soccer/")[1].split("/")[0];
      return r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: sahte(slug) }).catch(() => {});
    }
    return r.abort().catch(() => {});
  });
  const p = await c.newPage(), err = []; p.on("pageerror", e => err.push(String(e).slice(0, 160)));
  await p.goto(`http://localhost:${port}/?qa=1`, { waitUntil: "domcontentloaded", timeout: 120000 });
  let pick = null;
  try { await p.waitForFunction(() => typeof Pick !== "undefined" && Pick.loaded, null, { timeout: 60000, polling: 50 }); pick = Date.now() - t0; } catch (e) {}
  const kalan = 10000 - (Date.now() - t0); if (kalan > 0) await p.waitForTimeout(kalan);
  const sb10 = sb.filter(x => x.t <= 10000).length;
  const ilk = await p.evaluate(() => [...new Set(Object.values(Live.events()).map(e => e.lg))].sort());
  const yakin = await p.evaluate(() => { const n = Date.now(); return [...new Set(FIXTURES.filter(f => { const d = Date.parse(f.d) - n; return d > -2 * 864e5 && d < 3 * 864e5; }).map(f => f.lg))].sort(); });
  await p.evaluate(() => document.querySelector('nav.tabs button[data-v="canli"]').click());
  await p.waitForTimeout(6000);
  const canli = await p.evaluate(() => [...new Set(Object.values(Live.events()).map(e => e.lg))].sort());
  await c.close();
  return { pick_ms: pick, espn_10sn: sb10, ilk, yakin, canli, err };
}
const med = a => { const b = [...a].sort((x, y) => x - y), n = b.length; return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2; };
function mwP(a, b) { // tek yanlı H1: a < b; normal yaklaşım, bağlar ortalama sıra
  const all = [...a.map(v => [v, 0]), ...b.map(v => [v, 1])].sort((x, y) => x[0] - y[0]); const r = new Array(all.length);
  for (let i = 0; i < all.length;) { let j = i; while (j + 1 < all.length && all[j + 1][0] === all[i][0]) j++; for (let k = i; k <= j; k++) r[k] = (i + j) / 2 + 1; i = j + 1; }
  let ra = 0; all.forEach((x, i) => { if (x[1] === 0) ra += r[i]; }); const n1 = a.length, n2 = b.length, U = ra - n1 * (n1 + 1) / 2;
  const mu = n1 * n2 / 2, sd = Math.sqrt(n1 * n2 * (n1 + n2 + 1) / 12), z = (U - mu + 0.5) / sd;
  return 0.5 * (1 + erf(z / Math.SQRT2));
}
function erf(x) { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; }
(async () => {
  const s1 = await sunucu(TABAN, 8781), s2 = await sunucu(ADAY, 8782); const br = await chromium.launch();
  const T = [], A = [];
  for (let i = 0; i < TUR; i++) { if (i % 2 === 0) { T.push(await tur(br, 8781)); A.push(await tur(br, 8782)); } else { A.push(await tur(br, 8782)); T.push(await tur(br, 8781)); } process.stderr.write(`tur ${i + 1}: taban ${T[i].pick_ms} ms / ${T[i].espn_10sn} · aday ${A[i].pick_ms} ms / ${A[i].espn_10sn}\n`); }
  await br.close(); s1.close(); s2.close();
  const pt = T.map(x => x.pick_ms ?? 1e9), pa = A.map(x => x.pick_ms ?? 1e9), et = T.map(x => x.espn_10sn), ea = A.map(x => x.espn_10sn);
  const k1 = { taban_med: med(pt), aday_med: med(pa), oran: +(med(pa) / med(pt)).toFixed(3), p: +mwP(pa, pt).toFixed(4) }; k1.gecti = k1.oran <= 0.80 && k1.p <= 0.05;
  const k2 = { taban_med: med(et), aday_med: med(ea), oran: +(med(ea) / med(et)).toFixed(3) }; k2.gecti = k2.oran <= 0.60;
  const ayni = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  const canliAyni = T.every((t, i) => ayni(t.canli, A[i].canli)) && T.every(t => ayni(t.canli, T[0].canli));
  const kapsar = A.every((a, i) => T[i].ilk.filter(l => a.yakin.includes(l) || ["ucl", "uel", "uecl"].includes(l)).every(l => a.ilk.includes(l)));
  const hata = [...T, ...A].reduce((s, x) => s + x.err.length, 0);
  const k3 = { canli_kume_ayni: canliAyni, canli_lig_sayisi: T[0].canli.length, ilk_kapsar: kapsar, taban_ilk_lig: T[0].ilk.length, aday_ilk_lig: A[0].ilk.length, sayfa_hatasi: hata, hatalar: [...new Set([...T, ...A].flatMap(x => x.err))].slice(0, 5) };
  k3.gecti = canliAyni && kapsar && hata === 0;
  const out = { madde: "YH-147", zaman: new Date().toISOString(), tur: TUR, kosul: "390 px, soğuk önbellek, SW kapalı, ESPN sahte yanıt 300 ms, diğer dış alan adları engelli, dönüşümlü kollar",
    k1_pick_ms: k1, k2_espn_istek_10sn: k2, k3_islev: k3, ham: { taban: T.map(x => ({ pick_ms: x.pick_ms, espn_10sn: x.espn_10sn })), aday: A.map(x => ({ pick_ms: x.pick_ms, espn_10sn: x.espn_10sn })) },
    gecti_1_3: k1.gecti && k2.gecti && k3.gecti };
  fs.writeFileSync("data/yh147_lab.json", JSON.stringify(out, null, 1)); console.log(JSON.stringify(out, null, 1).slice(0, 2500));
})();
