// Build: validate data.json, write dist/site (for Netlify/PWA) and dist/warsaw-trip-offline.html (single file, data inlined).
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
const root = path.dirname(new URL(import.meta.url).pathname);
// usage: node build.mjs [--data path/to/data.json] [--out dir]   (tests build tests/fixture → dist-test)
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const src = path.join(root, "src");
const dataPath = path.resolve(arg("--data") || path.join(src, "data.json"));
const out = path.resolve(arg("--out") || path.join(root, "dist")), site = path.join(out, "site");
const data = JSON.parse(fs.readFileSync(dataPath, "utf8"));
// menus live in <data dir>/menus/<placeId>.json and are merged into data.menus
const menuDir = path.join(path.dirname(dataPath), "menus");
data.menus = data.menus || {};
if (fs.existsSync(menuDir)) for (const f of fs.readdirSync(menuDir).filter(f => f.endsWith(".json")).sort()) {
  const m = JSON.parse(fs.readFileSync(path.join(menuDir, f), "utf8"));
  data.menus[m.placeId] = m;
}

// ---- validation ----
const errors = [], warnings = [];
const ids = new Set(), bids = new Set(data.bookings.map(b => b.id));
const timeRe = /^([01]\d|2[0-4]):[0-5]\d$/, dateRe = /^\d{4}-\d{2}-\d{2}$/;
const rangeOk = s => s === "closed" || s.split(",").every(r => { const [a, b] = r.trim().split("-"); return timeRe.test(a || "") && timeRe.test(b || ""); });
const CATS = ["restaurant","cafe","bakery","sweets","foodhall","site","museum","shopping","hotel","transport","event"];
for (const p of data.places) {
  if (ids.has(p.id)) errors.push(`duplicate place id ${p.id}`); ids.add(p.id);
  if (!p.name) errors.push(`${p.id}: missing Hebrew name`);
  if (!p.nameEn && !p.nameLocal) errors.push(`${p.id}: missing English/local name`);
  if (!CATS.includes(p.category)) errors.push(`${p.id}: unknown category ${p.category}`);
  if (typeof p.lat !== "number" || typeof p.lon !== "number") errors.push(`${p.id}: missing lat/lon`);
  if (p.hours) for (const [k, v] of Object.entries(p.hours)) { if (!["all","mon","tue","wed","thu","fri","sat","sun"].includes(k)) errors.push(`${p.id}: bad hours key ${k}`); if (!rangeOk(v)) errors.push(`${p.id}: bad hours ${k}=${v}`); }
  if (p.hoursExceptions) for (const [k, v] of Object.entries(p.hoursExceptions)) { if (!dateRe.test(k)) errors.push(`${p.id}: bad exception date ${k}`); if (!rangeOk(v)) errors.push(`${p.id}: bad exception ${v}`); }
  if (p.bookingId && !bids.has(p.bookingId)) errors.push(`${p.id}: unknown bookingId ${p.bookingId}`);
  for (const d of [].concat(p.order?.family || [], p.order?.afikOnly || [])) if (!d.local || !d.he) errors.push(`${p.id}: dish missing local/he`);
  if (p.website && !/^https?:\/\//.test(p.website)) errors.push(`${p.id}: website must be http(s)`);
}
if (!ids.has(data.hotel.placeId)) errors.push("hotel.placeId not found");
for (const b of data.bookings) { if (b.placeId && !ids.has(b.placeId)) errors.push(`booking ${b.id}: unknown place ${b.placeId}`); if (!dateRe.test(b.date) || !timeRe.test(b.time)) errors.push(`booking ${b.id}: bad date/time`); }
for (const e of data.emergency) if (e.placeId && !ids.has(e.placeId)) errors.push(`emergency: unknown place ${e.placeId}`);
for (const s of data.shopping) if (s.placeId && !ids.has(s.placeId)) errors.push(`shopping ${s.id}: unknown place ${s.placeId}`);
for (const d of data.days) {
  if (!dateRe.test(d.date)) errors.push(`day bad date ${d.date}`);
  if (!data.meta.cities[d.city]) errors.push(`day ${d.date}: unknown city ${d.city}`);
  let prev = "";
  for (const it of d.items) {
    if (!timeRe.test(it.time) || (it.end && !timeRe.test(it.end))) errors.push(`day ${d.date} "${it.title}": bad time`);
    if (it.time < prev) errors.push(`day ${d.date}: items not sorted at ${it.time}`); prev = it.time;
    if (it.placeId && !ids.has(it.placeId)) errors.push(`day ${d.date} "${it.title}": unknown place ${it.placeId}`);
    if (it.bookingId && !bids.has(it.bookingId)) errors.push(`day ${d.date} "${it.title}": unknown booking ${it.bookingId}`);
    for (const a of it.altPlaceIds || []) if (!ids.has(a)) errors.push(`day ${d.date} "${it.title}": unknown alt place ${a}`);
    if (it.backupPlaceId && !ids.has(it.backupPlaceId)) errors.push(`day ${d.date} "${it.title}": unknown backup place ${it.backupPlaceId}`);
  }
  for (const k of ["rain","tired"]) for (const x of (d.planB?.[k] || [])) if (x.placeId && !ids.has(x.placeId)) errors.push(`day ${d.date} planB ${k}: unknown place ${x.placeId}`);
  const mp = d.meetingPoint;
  if (!mp) warnings.push(`day ${d.date}: no meeting point`);
  else {
    const mpl = data.places.find(p => p.id === mp.placeId);
    if (!mpl) errors.push(`day ${d.date} meetingPoint: unknown place ${mp.placeId}`);
    else {
      if (mpl.lat == null || mpl.lon == null || !mpl.address) errors.push(`day ${d.date} meetingPoint ${mp.placeId}: needs lat/lon + address (navigation & driver card)`);
      if (mpl.city !== d.city) warnings.push(`day ${d.date} meetingPoint ${mp.placeId} is in ${mpl.city}, day city is ${d.city}`);
    }
    if (!mp.spot || !String(mp.spot).trim()) errors.push(`day ${d.date} meetingPoint: "spot" (exact spot, e.g. by the main entrance) is required`);
  }
}
const TAGS = new Set(["pork", "seafood", "fish", "veg", "vegan", "spicy", "alcohol"]);
for (const [pid, m] of Object.entries(data.menus)) {
  if (!ids.has(pid)) errors.push(`menu ${pid}: unknown place`);
  if (!m.source || !/^https?:/.test(m.source) || !dateRe.test(m.checked || "")) errors.push(`menu ${pid}: needs source URL + checked date`);
  if (!Array.isArray(m.sections) || !m.sections.length) { errors.push(`menu ${pid}: no sections`); continue; }
  for (const sec of m.sections) {
    if (!sec.he || !Array.isArray(sec.items) || !sec.items.length) errors.push(`menu ${pid}: bad section ${sec.he || "?"}`);
    for (const it of sec.items || []) {
      const nm = `menu ${pid} "${it.he || it.en}"`;
      if (!it.he || !it.en) errors.push(`${nm}: needs Hebrew + English name`);
      const prices = it.priceText ? [] : (it.variants ? it.variants.map(v => v.pln) : [it.pln]);
      if (prices.some(x => typeof x !== "number" || !(x > 0))) errors.push(`${nm}: bad price`);
      if (it.variants && it.variants.some(v => !v.he)) errors.push(`${nm}: variant needs Hebrew label`);
      for (const t of it.tags || []) if (!TAGS.has(t)) errors.push(`${nm}: unknown tag ${t}`);
      if (/חזיר|בייקון|גואנצ'?לה|פרושוטו|נקניק|קותל|שפק/.test((it.he || "") + " " + (it.desc || "")) && !(it.tags || []).includes("pork") && !it.porkChecked) warnings.push(`${nm}: mentions pork-like word but no "pork" tag`);
      if (/שרימפס|סרטן|צדפ|תמנון|קלמרי|דיונון|לובסטר|מולים|פירות ים/.test((it.he || "") + " " + (it.desc || "")) && !(it.tags || []).includes("seafood") && !it.seafoodChecked) warnings.push(`${nm}: mentions seafood-like word but no "seafood" tag`);
    }
  }
}
if (warnings.length) console.warn("DATA WARNINGS:\n" + warnings.join("\n"));
if (errors.length) { console.error("DATA ERRORS:\n" + errors.join("\n")); process.exit(1); }

// ---- build ----
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(site, "icons"), { recursive: true });
const html = fs.readFileSync(path.join(src, "index.html"), "utf8");
const dataStr = JSON.stringify(data);
const buildId = crypto.createHash("sha256").update(html + dataStr + fs.readFileSync(path.join(src, "sw.js"))).digest("hex").slice(0, 10);
fs.writeFileSync(path.join(site, "index.html"), html);
fs.writeFileSync(path.join(site, "data.json"), JSON.stringify(data, null, 2));
fs.writeFileSync(path.join(site, "sw.js"), fs.readFileSync(path.join(src, "sw.js"), "utf8").replace("__BUILD_ID__", buildId));
fs.copyFileSync(path.join(src, "manifest.webmanifest"), path.join(site, "manifest.webmanifest"));
for (const f of fs.readdirSync(path.join(src, "icons"))) fs.copyFileSync(path.join(src, "icons", f), path.join(site, "icons", f));
fs.writeFileSync(path.join(site, "_headers"), "/sw.js\n  Cache-Control: no-cache\n/data.json\n  Cache-Control: no-cache\n/index.html\n  Cache-Control: no-cache\n/manifest.webmanifest\n  Content-Type: application/manifest+json\n");

// single-file offline copy: data inlined, icons as data URIs, no manifest/SW
const iconUri = f => "data:image/png;base64," + fs.readFileSync(path.join(src, "icons", f)).toString("base64");
const safeJson = dataStr.replace(/</g, "\\u003c");
let off = html
  .replace('<link rel="manifest" href="manifest.webmanifest">\n', "")
  .replace('href="icons/icon-192.png"', `href="${iconUri("icon-192.png")}"`)
  .replace('href="icons/apple-touch-icon.png"', `href="${iconUri("apple-touch-icon.png")}"`)
  .replace('<script type="application/json" id="inline-data"></script>', () => `<script type="application/json" id="inline-data">${safeJson}</script>`);
if (!off.includes(safeJson.slice(0, 40))) { console.error("inline failed"); process.exit(1); }
fs.writeFileSync(path.join(out, "warsaw-trip-offline.html"), off);
console.log(`OK build ${buildId}: ${data.places.length} places, ${data.days.length} days, ${data.bookings.length} bookings, ${Object.keys(data.menus).length} menus; offline file ${(off.length/1024).toFixed(0)} KB`);
