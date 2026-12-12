#!/usr/bin/env node
// YH-146 ölçümü (kapı lab/YOL_HARITASI.md YH-146'da önceden kayıtlı, 2026-12-12 18:40 UTC).
// Kullanım: node lab/yh146_olcum.cjs <taban_klasör> <aday_klasör> [tur=9]  → data/yh146_lab.json
// İki yayın kopyası gzip'li yerel sunucuda; CDP ağ kısıtı (150 ms, 1,6 / 0,75 Mbit/s) + CPU 4×; 390 px; soğuk önbellek; dış alan adları engelli.
const http = require("http"), fs = require("fs"), path = require("path"), zlib = require("zlib");
const { chromium } = require("playwright");
const [TABAN, ADAY] = [process.argv[2], process.argv[3]], TUR = +(process.argv[4] || 9);
const TIP = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
function sunucu(kok, port) {
  return new Promise(r => { const s = http.createServer((q, w) => {
    let f = decodeURIComponent(q.url.split("?")[0]); if (f.endsWith("/")) f += "index.html";
    const fp = path.join(kok, f); if (!fp.startsWith(kok) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { w.writeHead(404); return w.end(); }
    const ext = path.extname(fp), b = fs.readFileSync(fp), h = { "Content-Type": TIP[ext] || "application/octet-stream", "Cache-Control": "no-cache" };
    if (/\.(html|js|css|json|svg|webmanifest)$/.test(ext) && /gzip/.test(q.headers["accept-encoding"] || "")) { h["Content-Encoding"] = "gzip"; w.writeHead(200, h); return w.end(zlib.gzipSync(b, { level: 6 })); }
    w.writeHead(200, h); w.end(b); }).listen(port, () => r(s)); });
}
async function tur(br, port, opt = {}) {
  const c = await br.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  await c.route(u => !u.href.startsWith(`http://localhost:${port}`), r => r.abort());
  if (opt.kupo) await c.addInitScript(k => { try { localStorage.setItem("bx-kuponlar", k); } catch (e) {} }, opt.kupo);
  const p = await c.newPage(), err = [];
  p.on("pageerror", e => err.push(String(e).slice(0, 160)));
  const s = await c.newCDPSession(p);
  await s.send("Network.enable"); await s.send("Network.setCacheDisabled", { cacheDisabled: true });
  await s.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 0.75e6 / 8 });
  await s.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const enc = new Map(); s.on("Network.loadingFinished", e => enc.set(e.requestId, e.encodedDataLength));
  const t0 = Date.now(); await p.goto(`http://localhost:${port}/?qa=1`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await p.waitForFunction(() => { const s = document.getElementById("v-bulten"); return s && !s.hidden && s.innerText.trim().length > 200; }, null, { timeout: 180000, polling: 100 });
  const ms = Date.now() - t0;
  const metin = await p.evaluate(() => document.getElementById("v-bulten").innerText.replace(/\d{1,2}[:.]\d{2}/g, "").replace(/\s+/g, " ").trim());
  await p.waitForTimeout(1500);
  let akt = 0; for (const v of enc.values()) akt += v;
  const bk15 = await p.evaluate(() => !!(window.BK && BK.data) || (typeof BK !== "undefined" && !!BK.data));
  const out = { ms, akt_kb: Math.round(akt / 1024), bk_1_5: bk15, metin, err };
  if (opt.bekle) { const t1 = Date.now(); try { await p.waitForFunction(() => typeof BK !== "undefined" && !!BK.data, null, { timeout: opt.bekle, polling: 100 }); out.bk_ms = Date.now() - t0; } catch (e) { out.bk_ms = null; } }
  if (opt.islev) {
    await s.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); await s.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    await p.waitForFunction(() => typeof BK !== "undefined" && !!BK.data, null, { timeout: 20000 }).catch(() => {});
    await p.evaluate(() => { const b = document.querySelector('button[data-s="bk"]'); if (b) b.click(); });
    await p.waitForTimeout(2500);
    out.bk_mac = await p.evaluate(() => typeof bkList === "function" ? bkList().length : -1);
    out.bk_satir = await p.evaluate(() => document.querySelectorAll("#v-basket .bk-row, #v-basket [data-i]").length);
    await p.evaluate(() => goView("karne")); await p.waitForTimeout(2500);
    out.bkKarne = await p.evaluate(() => !!document.getElementById("bkKarne"));
  }
  await c.close(); return out;
}
function med(a) { const b = [...a].sort((x, y) => x - y), n = b.length; return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2; }
function mwP(a, b) { // tek yanlı: a < b ; normal yaklaşım, bağlar ortalama sıra
  const all = [...a.map(v => [v, 0]), ...b.map(v => [v, 1])].sort((x, y) => x[0] - y[0]); const r = new Array(all.length);
  for (let i = 0; i < all.length;) { let j = i; while (j + 1 < all.length && all[j + 1][0] === all[i][0]) j++; for (let k = i; k <= j; k++) r[k] = (i + j) / 2 + 1; i = j + 1; }
  let Ra = 0; all.forEach((x, i) => { if (x[1] === 0) Ra += r[i]; }); const n1 = a.length, n2 = b.length, U = Ra - n1 * (n1 + 1) / 2, mu = n1 * n2 / 2, sd = Math.sqrt(n1 * n2 * (n1 + n2 + 1) / 12);
  const z = (U - mu + 0.5) / sd; return 0.5 * (1 + erf(z / Math.SQRT2)); }
function erf(x) { const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; }
(async () => {
  const sT = await sunucu(path.resolve(TABAN), 8791), sA = await sunucu(path.resolve(ADAY), 8792);
  const br = await chromium.launch(); const R = { taban: [], aday: [] };
  for (let i = 0; i < TUR; i++) for (const [k, port] of (i % 2 ? [["aday", 8792], ["taban", 8791]] : [["taban", 8791], ["aday", 8792]])) {
    const o = await tur(br, port, { bekle: k === "aday" && i === 0 ? 9000 : 0 }); R[k].push(o); console.log(i, k, o.ms, o.akt_kb, o.bk_1_5, o.bk_ms || "", o.err.length); }
  const fT = await tur(br, 8791, { islev: 1 }), fA = await tur(br, 8792, { islev: 1, bekle: 8000 });
  const kupo = JSON.stringify([{ id: "t1", ad: "t", durum: "acik", items: [{ sp: "bk", h: "A", a: "B", mk: "1", dt: new Date(Date.now() + 864e5).toISOString() }] }]);
  const kA = await tur(br, 8792, { kupo, bekle: 3000 });
  const msT = R.taban.map(x => x.ms), msA = R.aday.map(x => x.ms), aT = R.taban.map(x => x.akt_kb), aA = R.aday.map(x => x.akt_kb);
  const p = mwP(msA, msT);
  const res = { v: 1, madde: "YH-146", zaman: new Date().toISOString(), tur: TUR, ag: { gecikme_ms: 150, inis_mbit: 1.6, cikis_mbit: 0.75, cpu: 4 },
    bulten_ms: { taban: msT, aday: msA, med_taban: med(msT), med_aday: med(msA), oran: +(med(msA) / med(msT)).toFixed(3), p_mw: +p.toFixed(4) },
    aktarim_kb: { taban: aT, aday: aA, med_taban: med(aT), med_aday: med(aA), fark: med(aA) - med(aT) },
    islev: { aday_bk_8sn: fA.bk_ms != null && fA.bk_ms <= 8000, aday_bk_ms: fA.bk_ms, kupo_bk_ms: kA.bk_ms, kupo_bk_3sn: kA.bk_ms != null && kA.bk_ms <= 3000,
      bk_mac: [fT.bk_mac, fA.bk_mac], bk_satir: [fT.bk_satir, fA.bk_satir], bkKarne: [fT.bkKarne, fA.bkKarne],
      metin_ayni: R.taban.every(x => x.metin === R.taban[0].metin) ? R.aday.every(x => x.metin === R.taban[0].metin) : null,
      sayfa_hatasi: [...R.taban, ...R.aday, fT, fA, kA].reduce((s, x) => s + x.err.length, 0) } };
  const k = res.kapi = {
    "1_sure": res.bulten_ms.oran <= 0.95 && p <= 0.05,
    "2_aktarim": res.aktarim_kb.fark <= -80,
    "3_islev": res.islev.aday_bk_8sn && res.islev.kupo_bk_3sn && fT.bk_mac === fA.bk_mac && fT.bk_satir === fA.bk_satir && fT.bkKarne && fA.bkKarne && res.islev.metin_ayni === true };
  console.log(JSON.stringify(res, null, 1));
  fs.writeFileSync(path.join(__dirname, "..", "data", "yh146_lab.json"), JSON.stringify(res));
  await br.close(); sT.close(); sA.close();
})();
