#!/usr/bin/env node
"use strict";
// Builds the Dialed In Health topic pages (one per topic + an index) from
// data/episode-tags.json and providers.json. Output matches the dist-kv
// manifest format, so scripts/upload-kv.js can publish it:
//   DIH_TOPICS_BASE=/directory/topics DIH_STATIC_OUT=dist-topics node scripts/generate-topics.js
// Never run upload with --prune against this output.

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.env.DIH_STATIC_OUT || path.join(ROOT, "dist-topics"));
const BASE = ("/" + String(process.env.DIH_TOPICS_BASE || "/topics").replace(/^\/+|\/+$/g, "")).replace(/\/$/, "");
const DIR_BASE = ("/" + String(process.env.DIH_DIRECTORY_BASE || "/directory").replace(/^\/+|\/+$/g, ""));
const ORIGIN = (process.env.DIH_SITE_ORIGIN || "https://www.dialedin.health").replace(/\/$/, "");
const tags = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "episode-tags.json"), "utf8"));
const pdata = JSON.parse(fs.readFileSync(path.join(ROOT, "providers.json"), "utf8"));
const providers = pdata.providers || pdata;

const TOPICS = [
  ["Neuropathy and nerve health", ["functional-medicine", "chiropractic-care", "physical-therapy"]],
  ["Hormones and menopause", ["hormone-therapy", "functional-medicine", "womens-health"]],
  ["Weight and metabolism", ["hormone-therapy", "nutrition", "functional-medicine", "wellness-coaching"]],
  ["Longevity and aging well", ["functional-medicine", "iv-therapy", "hyperbaric-therapy", "fitness-studios"]],
  ["Pain, injury and recovery", ["physical-therapy", "chiropractic-care", "massage", "acupuncture-tcm", "hyperbaric-therapy", "orthopedic", "sports-medicine"]],
  ["Hearing and tinnitus", ["hearing", "ent-allergy"]],
  ["Caring for aging parents", ["home-health-caregiving"]],
  ["Mental health and anxiety", ["mental-health", "behavioral-health", "neurofeedback"]],
  ["Trouble sleeping", ["sleep-medicine", "functional-medicine", "mental-health"]],
  ["Nutrition and supplements", ["nutrition", "supplements", "functional-medicine"]],
  ["Thyroid and gut health", ["functional-medicine", "integrative-naturopathic", "nutrition"]],
  ["Women's health", ["womens-health", "hormone-therapy", "functional-medicine"]],
  ["Pelvic floor", ["physical-therapy", "womens-health"]],
  ["Birth and postpartum", ["womens-health", "pediatric-wellness", "mental-health"]],
  ["Babies and kids", ["pediatric-wellness"]],
  ["End of life", ["home-health-caregiving", "spiritual-health-sacred-wellness"]],
  ["Alzheimer's and dementia", ["home-health-caregiving", "neurofeedback", "hearing"]],
  ["Stress, burnout and nervous system", ["energy-medicine-alternative-healing", "massage", "mental-health", "wellness-coaching"]],
  ["Addiction and recovery", ["behavioral-health", "mental-health"]],
  ["Fitness and strength", ["fitness-studios", "sports-medicine"]],
  ["Peptides and IV therapy", ["iv-therapy", "functional-medicine"]],
  ["Cancer support", ["integrative-naturopathic", "functional-medicine", "hair-restoration-pmu"]],
  ["Skin and aesthetics", ["dermatology", "medical-aesthetics", "beauty-grooming", "plastic-surgery"]],
  ["POTS, long COVID and fatigue", ["functional-medicine", "chiropractic-care", "neurofeedback"]],
  ["Spiritual health", ["spiritual-health-sacred-wellness", "energy-medicine-alternative-healing"]],
  ["Water, toxins and home", ["non-toxic-home", "functional-medicine"]],
  ["Healthcare costs and access", ["primary-care", "public-health"]],
];
// Podcast guests listed in the directory, by name fragment -> episode numbers.
const GUESTS = [["revive functional", [45]], ["metanoia", [34]], ["hightail", [30]], ["puryear", [32]], ["lymphman", [44]], ["ossipinsky", [44]], ["beewell", [35]], ["well balanced", [36]], ["rooted", [47]], ["tiny tots", [48]], ["happy & healthy", [50]], ["happy and healthy", [50]], ["reach new heights", [38]], ["jada dobesh", [39]], ["stenzel", [17, 37]], ["midwest hyperbarics", [1]], ["kore cares", [2, 9]], ["transitions doula", [3]], ["vitalis", [4]], ["encompass wellness", [5]], ["prairie roots", [6, 33]], ["kinetico", [7]], ["alchemy house", [8]], ["radiant health", [10, 27]], ["paula lain", [11]], ["street medicine", [12]], ["origin health", [13]], ["empower", [14]], ["modern midlife", [15, 49]], ["oknin", [15, 49]], ["baker audiology", [16]], ["radiance day spa", [18]], ["wayne", [19]], ["archway counseling", [20]], ["mb wellness", [21]], ["tallgrass", [22]], ["mega strong", [23]], ["megastrong", [23]], ["audiology associates", [24, 31]], ["brain health", [26]], ["relaxin", [28]], ["rise skin", [29]], ["move u", [40]], ["healing hearts", [41]], ["evolve consulting", [42]], ["prime iv", [43]], ["divinity", [46]]];
const guestEps = (p) => { const n = String(p.name || "").toLowerCase(); const hit = GUESTS.find((g) => n.includes(g[0])); return hit ? hit[1] : []; };
const TOP8 = TOPICS.slice(0, 8).map((t) => t[0]);

const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slugify = (s) => String(s).toLowerCase().replace(/'/g, "").replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const isOnline = (p) => /virtual|online|nationwide/i.test(`${p.market_label || ""} ${p.market || ""}`);
const marketOf = (p) => {
  const m = `${p.market_label || ""} ${p.market || ""}`;
  const out = [];
  if (/sioux falls/i.test(m)) out.push("sf");
  if (/minneapolis|twin cities|st\.? paul|, mn/i.test(m)) out.push("tc");
  if (isOnline(p)) out.push("online");
  return out;
};
const marketLabel = (p) => p.market_label || p.market || "";
const providerUrl = (p) => `${DIR_BASE}/${p.category_slug}/${p.slug}`;
const rank = (p, eps) => (guestEps(p).some((e) => eps.has(e)) ? 1000 : 0) + (p.tier === "Featured" ? 500 : 0) + (p.tier === "Activated" ? 300 : 0) + (Number(p.google_rating) || 0) * Math.log10((Number(p.reviews) || 0) + 1);

const manifest = [];
function write(key, html) {
  const file = path.join(OUT, key.replace(/^\//, "") + (key.endsWith(".css") ? "" : "/index.html"));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
  manifest.push({ key, file: path.relative(OUT, file), contentType: key.endsWith(".css") ? "text/css; charset=utf-8" : "text/html; charset=utf-8", bytes: Buffer.byteLength(html) });
}

const CSS = `
*{box-sizing:border-box}body{margin:0;font-family:Montserrat,Arial,sans-serif;color:#111;background:#fff}
a{color:inherit}.wrap{max-width:1040px;margin:0 auto;padding:0 18px}
.nav{background:#000;color:#fff}.nav .wrap{display:flex;align-items:center;justify-content:space-between;height:64px}
.logo{font-weight:800;letter-spacing:1px;line-height:1;text-decoration:none}.logo span{display:block;font-weight:500;letter-spacing:5px;font-size:13px}
.nav nav a{color:#fff;text-decoration:none;font-weight:700;font-size:13px;text-transform:uppercase;margin-left:18px}
.hero{background:#000;color:#fff;padding:22px 0 30px}.crumbs{font-size:12px;color:#fff;opacity:.85;margin-bottom:14px}.crumbs a{text-decoration:none}
h1{font-weight:800;text-transform:uppercase;font-size:34px;line-height:1.05;margin:0 0 8px}h1 b{color:#00BFB2}
.sub{font-size:16px;font-weight:500;margin:0}
.k{font-size:12px;font-weight:800;letter-spacing:2px;color:#00A79C;text-transform:uppercase;margin:0 0 6px}
h2{font-size:24px;font-weight:800;text-transform:uppercase;margin:0 0 14px}.sec{padding:30px 0}
.causes{display:flex;gap:8px;overflow-x:auto;padding:4px 0 6px;scrollbar-width:none}.causes::-webkit-scrollbar{display:none}
.cause{flex:0 0 auto;background:transparent;color:#fff;border:1.5px solid #555;border-radius:999px;padding:9px 16px;cursor:pointer;font:inherit;font-size:14px;font-weight:700;white-space:nowrap}
.cause span{opacity:.6;margin-left:6px;font-weight:500}
.cause[aria-pressed=true]{background:#00BFB2;border-color:#00BFB2;color:#000}.cause[aria-pressed=true] span{opacity:.8}
.panel{margin-top:18px}
.vgrid{display:grid;grid-template-columns:1fr;gap:18px}@media(min-width:600px){.vgrid{grid-template-columns:repeat(2,1fr)}}@media(min-width:900px){.vgrid{grid-template-columns:repeat(3,1fr)}}
.v{display:block;text-decoration:none;color:#fff}
.v .im{position:relative;aspect-ratio:16/9;border-radius:10px;overflow:hidden;background:#222}
.v img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .3s}.v:hover img{transform:scale(1.04)}
.v .pl{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}
.v .pl i{width:54px;height:54px;border-radius:50%;background:rgba(0,0,0,.55);border:2px solid #fff;display:flex;align-items:center;justify-content:center}
.v .pl i:after{content:"";border-left:16px solid #fff;border-top:10px solid transparent;border-bottom:10px solid transparent;margin-left:4px}
.v .tag{position:absolute;left:8px;top:8px;background:#000;color:#00BFB2;font-size:11px;font-weight:800;padding:4px 7px;border-radius:4px}
.v .ts{position:absolute;right:8px;bottom:8px;background:rgba(0,0,0,.8);color:#fff;font-size:12px;font-weight:700;padding:3px 7px;border-radius:4px}
.v .t{font-weight:700;font-size:15px;line-height:1.3;margin-top:10px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.v-more{display:inline-block;font-size:12px;color:#00BFB2;text-decoration:none;margin-top:4px;font-weight:700}
.hero{position:relative;overflow:hidden}.hero .bg{position:absolute;inset:0;background-size:cover;background-position:center;opacity:.18;filter:blur(6px) grayscale(.4);transform:scale(1.1)}.hero .bg:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.2),#000 92%)}.hero .wrap{position:relative}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}.chip{border:1px solid #111;background:#fff;border-radius:20px;padding:7px 14px;font:inherit;font-size:13px;font-weight:700;cursor:pointer}
.chip[aria-pressed=true]{background:#111;color:#fff}
.provs{display:grid;grid-template-columns:1fr;gap:10px}@media(min-width:760px){.provs{grid-template-columns:repeat(3,1fr)}}
.prov{display:block;border:1px solid #E0E0E0;border-radius:8px;padding:14px;text-decoration:none;background:#F5F5F5}
.provs.short .prov.x{display:none!important}.prov b{display:block;font-size:14px;margin-bottom:4px}.prov span{display:block;font-size:12px;color:#333}.prov i{font-style:normal;font-size:11px;font-weight:800;color:#00A79C;text-transform:uppercase}
.btn{display:block;text-align:center;border:2px solid #111;border-radius:6px;padding:13px;font-weight:800;text-transform:uppercase;font-size:13px;letter-spacing:1px;text-decoration:none;margin-top:14px}
.tgrid{display:grid;grid-template-columns:repeat(2,1fr);gap:16px 12px}@media(min-width:760px){.tgrid{grid-template-columns:repeat(4,1fr)}}
.tcard{display:block;text-decoration:none;color:#111}
.tcard .im{aspect-ratio:16/9;border-radius:10px;overflow:hidden;background:#111}
.tcard img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .3s}.tcard:hover img{transform:scale(1.05)}
.tcard b{display:block;font-size:15px;font-weight:800;line-height:1.2;margin-top:8px}
.tcard span{display:block;font-size:12px;font-weight:700;color:#00A79C;margin-top:2px}
.foot{background:#000;color:#fff;font-size:12px;padding:22px 0}.foot p{margin:4px 0}
.empty{font-size:14px}`;

function shell({ title, desc, canonical, schema, body }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(ORIGIN + canonical)}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@500;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${BASE}/style.css">
<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, "\\u003c")}</script></head><body>
<header class="nav"><div class="wrap"><a class="logo" href="/">DIALED IN<span>HEALTH</span></a><nav><a href="/podcast">Podcast</a><a href="${BASE}">Topics</a><a href="${DIR_BASE}">Directory</a></nav></div></header>
${body}
<footer class="foot"><div class="wrap"><p>Dialed In Health</p><p>For education only. Not medical advice.</p></div></footer>
</body></html>`;
}

function topicPage(name, cats) {
  const slug = slugify(name);
  const rows = tags.filter((r) => r.topic === name);
  const causes = [];
  rows.forEach((r) => { let c = causes.find((x) => x.name === r.cause); if (!c) causes.push((c = { name: r.cause, eps: [] })); c.eps.push(r); });
  causes.sort((a, b) => b.eps.length - a.eps.length);
  const allEps = []; const seenEp = new Set();
  rows.slice().sort((a, b) => (b.ep - a.ep) || ((a.start == null ? 1e9 : a.start) - (b.start == null ? 1e9 : b.start))).forEach((r) => { if (!seenEp.has(r.ep)) { seenEp.add(r.ep); allEps.push(r); } });
  causes.unshift({ name: "All episodes", eps: allEps });
  const seen = new Set();
  const epSet = new Set(rows.map((r) => r.ep));
  const provs = providers.filter((p) => cats.includes(p.category_slug) || guestEps(p).some((e) => epSet.has(e))).filter((p) => (seen.has(p.slug) ? false : seen.add(p.slug))).sort((a, b) => rank(b, epSet) - rank(a, epSet)).slice(0, 60);
  const epHtml = (r) => `<div><a class="v" href="https://www.youtube.com/watch?v=${esc(r.vid)}${r.start != null ? `&amp;t=${r.start}s` : ""}" target="_blank" rel="noopener"><div class="im">${img(r.vid)}<div class="pl"><i></i></div><span class="tag">EP ${String(r.ep).padStart(2, "0")}</span>${r.start != null ? `<span class="ts">▶ ${mmss(r.start)}</span>` : ""}</div><div class="t">${esc(r.title)}</div></a><a class="v-more" href="${esc(r.page)}">Show notes →</a></div>`;
  const panels = causes.map((c, i) => `<div class="panel" id="c${i}" ${i ? "hidden" : ""}><div class="vgrid">${c.eps.map(epHtml).join("")}</div></div>`).join("");
  const causeBtns = causes.map((c, i) => `<button class="cause" type="button" data-c="c${i}" aria-pressed="${i ? "false" : "true"}">${esc(c.name)}<span>${c.eps.length}</span></button>`).join("");
  const provHtml = provs.length
    ? provs.map((p, i) => `<a class="prov${i >= 9 ? " x" : ""}" href="${esc(providerUrl(p))}" data-m="${marketOf(p).join(" ")}"><i>${esc(guestEps(p).some((e) => epSet.has(e)) ? "Podcast guest" : p.master_category || "")}</i><b>${esc(p.name)}</b><span>${esc(marketLabel(p))}${isOnline(p) ? " · Online" : ""}</span></a>`).join("")
    : `<p class="empty">Providers for this topic are coming soon.</p>`;
  const others = TOPICS.filter((t) => t[0] !== name).slice(0, 8).map((t) => tcard(t[0])).join("");
  const words = name.split(" ");
  const h1 = words.length > 1 ? `${esc(words.slice(0, -1).join(" "))} <b>${esc(words[words.length - 1])}</b>` : `<b>${esc(name)}</b>`;
  const body = `<section class="hero">${topicThumb(name) ? `<div class="bg" style="background-image:url(${topicThumb(name)})"></div>` : ""}<div class="wrap"><div class="crumbs"><a href="/">Home</a> › <a href="${BASE}">Topics</a> › ${esc(name)}</div>
<h1>${h1}</h1><p class="sub">Tap to explore more.</p>
<div class="sec" style="padding-bottom:0"><div class="causes">${causeBtns}</div>${panels}</div></div></section>
<section class="sec"><div class="wrap"><p class="k">The directory</p><h2>Find help</h2>
<div class="chips"><button class="chip" data-f="all" aria-pressed="true">All</button><button class="chip" data-f="sf" aria-pressed="false">Sioux Falls</button><button class="chip" data-f="tc" aria-pressed="false">Twin Cities</button><button class="chip" data-f="online" aria-pressed="false">Online</button></div>
<div class="provs short">${provHtml}</div>${provs.length > 9 ? `<button class="btn more" type="button" style="width:100%;background:#fff;cursor:pointer;font:inherit;font-weight:800">Show all ${provs.length} providers</button>` : ""}<a class="btn" href="${DIR_BASE}">Browse the directory</a></div></section>
<section class="sec" style="background:#F5F5F5"><div class="wrap"><p class="k">Keep exploring</p><h2>More topics</h2><div class="tgrid">${others}</div><a class="btn" href="${BASE}">See all topics</a></div></section>
<script>(function(){var b=document.querySelectorAll('.cause');b.forEach(function(x){x.addEventListener('click',function(){b.forEach(function(y){y.setAttribute('aria-pressed','false');document.getElementById(y.dataset.c).hidden=true;});x.setAttribute('aria-pressed','true');var p=document.getElementById(x.dataset.c);p.hidden=false;});});
var m=document.querySelector('.more');if(m)m.addEventListener('click',function(){document.querySelector('.provs').classList.remove('short');m.remove();});var c=document.querySelectorAll('.chip');c.forEach(function(x){x.addEventListener('click',function(){c.forEach(function(y){y.setAttribute('aria-pressed','false')});x.setAttribute('aria-pressed','true');var f=x.dataset.f;document.querySelectorAll('.prov').forEach(function(p){document.querySelector('.provs').classList.remove('short');var mm=document.querySelector('.more');if(mm)mm.remove();p.style.display=(f==='all'||(' '+p.dataset.m+' ').indexOf(' '+f+' ')>-1)?'':'none';});});});})();</script>`;
  const url = `${BASE}/${slug}`;
  const schema = { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", name: `${name} | Dialed In Health`, url: ORIGIN + url, about: name,
      hasPart: rows.map((r) => ({ "@type": "PodcastEpisode", name: r.title, url: ORIGIN + r.page, episodeNumber: r.ep })) },
    { "@type": "BreadcrumbList", itemListElement: [["Home", "/"], ["Topics", BASE], [name, url]].map((x, i) => ({ "@type": "ListItem", position: i + 1, name: x[0], item: ORIGIN + x[1] })) },
  ] };
  write(url, shell({ title: `${name} | Dialed In Health`, desc: `${name}: episodes from Dialed In Health, grouped by cause, plus providers who can help.`, canonical: url, schema, body }));
}

function thumb(vid) { return `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`; }
function big(vid) { return `https://i.ytimg.com/vi/${vid}/maxresdefault.jpg`; }
function img(vid) { return `<img src="${big(vid)}" onerror="this.onerror=null;this.src='${thumb(vid)}'" alt="" loading="lazy">`; }
const TVID = {}; { const used = new Set(); TOPICS.forEach(([n]) => { const c = [...new Set(tags.filter((x) => x.topic === n && x.vid).sort((a, b) => b.ep - a.ep).map((x) => x.vid))]; const v = c.find((x) => !used.has(x)) || c[0]; if (v) { used.add(v); TVID[n] = v; } }); }
function topicThumb(name) { return TVID[name] ? big(TVID[name]) : ""; }
function tcard(t) { const n = countEps(t); const im = topicThumb(t); return `<a class="tcard" href="${BASE}/${slugify(t)}"><div class="im">${TVID[t] ? img(TVID[t]) : ""}</div><b>${esc(t)}</b><span>${n} episode${n === 1 ? "" : "s"}</span></a>`; }
function countEps(name) { return new Set(tags.filter((r) => r.topic === name).map((r) => r.ep)).size; }

function indexPage() {
  const card = tcard;
  const rest = TOPICS.map((t) => t[0]).filter((t) => !TOP8.includes(t)).sort();
  const body = `<section class="hero"><div class="wrap"><div class="crumbs"><a href="/">Home</a> › Topics</div><h1>Browse by <b>topic</b></h1><p class="sub">Tap to explore more.</p></div></section>
<section class="sec"><div class="wrap"><p class="k">Most watched</p><h2>Popular topics</h2><div class="tgrid">${TOP8.map(card).join("")}</div></div></section>
<section class="sec" style="background:#F5F5F5"><div class="wrap"><p class="k">Everything else</p><h2>All topics</h2><div class="tgrid">${rest.map(card).join("")}</div></div></section>`;
  const schema = { "@context": "https://schema.org", "@type": "CollectionPage", name: "Topics | Dialed In Health", url: ORIGIN + BASE,
    hasPart: TOPICS.map((t) => ({ "@type": "CollectionPage", name: t[0], url: `${ORIGIN}${BASE}/${slugify(t[0])}` })) };
  write(BASE, shell({ title: "Browse by topic | Dialed In Health", desc: "Every Dialed In Health topic, with episodes and providers for each.", canonical: BASE, schema, body }));
}


// ---------- Preview pages (staging only): new homepage + podcast page ----------
function previewPages() {
  const eps = {}; tags.forEach((r) => { if (!eps[r.ep]) eps[r.ep] = { ep: r.ep, vid: r.vid, title: r.title, page: r.page, topics: new Set() }; eps[r.ep].topics.add(r.topic); });
  const list = Object.values(eps).sort((a, b) => b.ep - a.ep);
  const pad = (n) => String(n).padStart(2, "0");
  const card = (e) => `<div class="ec" data-t="${esc([...e.topics].map(slugify).join(" "))}" data-s="${esc(e.title.toLowerCase())}"><a class="v" href="https://www.youtube.com/watch?v=${esc(e.vid)}" target="_blank" rel="noopener"><div class="im">${img(e.vid)}<div class="pl"><i></i></div><span class="tag">EP ${pad(e.ep)}</span></div><div class="t">${esc(e.title)}</div></a><a class="v-more" href="${esc(e.page)}">Show notes →</a></div>`;
  const host = "data:image/jpeg;base64," + fs.readFileSync(path.join(__dirname, "..", "assets", "dih-host.jpg")).toString("base64");
  const PCSS = `<style>
.hhero{position:relative;background:#000;color:#fff;min-height:560px;display:flex;align-items:flex-end;overflow:hidden}
.hhero .ph{position:absolute;inset:0;background:url(${host}) center top/cover}.hhero .ph:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,0) 30%,rgba(0,0,0,.92) 78%)}
@media(min-width:900px){.hhero .ph{left:55%;background-position:center 30%}.hhero .ph:after{background:linear-gradient(90deg,#000 0%,rgba(0,0,0,0) 40%)}.hhero{align-items:center}}
.hhero .wrap{position:relative;padding:40px 20px 34px}.hhero h1{font-size:40px;max-width:560px}
.go{display:grid;gap:10px;margin-top:20px;max-width:520px}@media(min-width:600px){.go{grid-template-columns:repeat(3,1fr)}}
.go a{display:block;background:#00BFB2;color:#000;text-decoration:none;font-weight:800;text-transform:uppercase;font-size:13px;letter-spacing:1px;padding:14px;border-radius:8px;text-align:center}.go a.o{background:transparent;color:#fff;border:1.5px solid #fff}
.plats{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}.plats a{border:1.5px solid #fff;color:#fff;text-decoration:none;border-radius:999px;padding:9px 16px;font-weight:700;font-size:13px}
.feat{display:grid;gap:18px;margin-top:22px}@media(min-width:800px){.feat{grid-template-columns:1.4fr 1fr;align-items:center}}
.feat .k{color:#00BFB2}.feat h3{font-size:24px;margin:4px 0 14px;line-height:1.2}
.dark{background:#000;color:#fff}.dark .v-more{color:#00BFB2}
.srch{width:100%;font:inherit;font-size:16px;padding:14px 16px;border:2px solid #111;border-radius:8px;margin-bottom:12px}
.tchips{display:flex;gap:8px;overflow-x:auto;padding-bottom:6px;margin-bottom:18px}.tchips button{flex:0 0 auto;border:1.5px solid #111;background:#fff;border-radius:999px;padding:8px 14px;font:inherit;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap}.tchips button[aria-pressed=true]{background:#111;color:#fff}
.light .v{color:#111}.light .v-more{color:#00A79C}
.hostb{display:flex;gap:18px;align-items:center}.hostb img{width:96px;height:96px;border-radius:50%;object-fit:cover;object-position:center 20%}
.nl{background:#00BFB2;color:#000;text-align:center}.nl a{display:inline-block;background:#000;color:#fff;text-decoration:none;font-weight:800;text-transform:uppercase;letter-spacing:1px;font-size:13px;padding:14px 28px;border-radius:8px;margin-top:6px}
</style>`;
  const PLATS = [["YouTube", "https://www.youtube.com/@dialedinhealth"], ["Spotify", "https://open.spotify.com/show/2AIQu4k8DINEq06vl3LITn"], ["Apple Podcasts", "https://podcasts.apple.com/us/podcast/dialed-in-health/id1885383990"], ["iHeartRadio", "https://www.iheart.com/podcast/263-dialed-in-health-326899524"]];
  const plats = `<div class="plats">${PLATS.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${n}</a>`).join("")}</div>`;
  const NL = `<section class="sec nl"><div class="wrap"><h2>Get the newsletter</h2><a href="https://dialedinhealth.kit.com/bc70e0bc47">Subscribe free</a></div></section>`;
  const guests = providers.filter((p) => guestEps(p).length).filter((p, i, a) => a.findIndex((q) => q.slug === p.slug) === i).slice(0, 6);
  const provHtml = guests.map((p) => `<a class="prov" href="${esc(providerUrl(p))}"><i>Podcast guest</i><b>${esc(p.name)}</b><span>${esc(marketLabel(p))}</span></a>`).join("");
  const latest = list.slice(0, 3);
  const home = `${PCSS}<section class="hhero"><div class="ph"></div><div class="wrap"><p class="k" style="color:#00BFB2">Let's get dialed in</p><h1>What you ask ChatGPT at midnight. <b>Answered by experts.</b></h1>
<div class="go"><a href="${BASE}">Topics</a><a class="o" href="/podcast">Podcast</a><a class="o" href="${DIR_BASE}">Directory</a></div></div></section>
<section class="sec"><div class="wrap"><p class="k">Browse by topic</p><h2>Popular topics</h2><div class="tgrid">${TOP8.map(tcard).join("")}</div><a class="btn" href="${BASE}">See all topics</a></div></section>
<section class="sec dark"><div class="wrap"><p class="k" style="color:#00BFB2">The podcast</p><h2>Latest episodes</h2><div class="vgrid">${latest.map(card).join("")}</div><a class="btn" style="border-color:#fff;color:#fff" href="/podcast">See all ${list.length} episodes</a></div></section>
<section class="sec"><div class="wrap"><p class="k">The directory</p><h2>Find help near you</h2><div class="provs">${provHtml}</div><a class="btn" href="${DIR_BASE}">Browse the directory</a></div></section>
<section class="sec" style="background:#F5F5F5"><div class="wrap hostb"><img src="${host}" alt="Melissa Goodwin"><div><p class="k">Meet the host</p><h2 style="margin:0 0 6px">Melissa Goodwin</h2><p style="margin:0">Chemist. 15+ years leading innovation in health and wellness. 140+ launches. 10K+ ideas analyzed. Bush Foundation Fellow.</p></div></div></section>${NL}`;
  write(`${DIR_BASE}/home-preview`, shell({ title: "Dialed In Health", desc: "Health and wellness questions, answered by experts.", canonical: "/", schema: { "@context": "https://schema.org", "@type": "WebSite", name: "Dialed In Health", url: ORIGIN }, body: home }));

  const top = [32, 17, 6].map((n) => eps[n]).filter(Boolean);
  const chips = `<div class="tchips"><button data-f="all" aria-pressed="true">All</button>${TOPICS.map((t) => t[0]).filter((t) => countEps(t)).map((t) => `<button data-f="${slugify(t)}" aria-pressed="false">${esc(t)}</button>`).join("")}</div>`;
  const pod = `${PCSS}<section class="hero"><div class="wrap"><p class="k" style="color:#00BFB2">The podcast</p><h1>What you ask ChatGPT at midnight. <b>Answered by experts.</b></h1>${plats}
<div class="feat"><div class="vgrid" style="grid-template-columns:1fr">${card(list[0]).replace('class="ec"', 'class="ec big"').replace(/<div class="t">[\s\S]*?<\/div><\/a><a class="v-more"[^>]*>[^<]*<\/a>/, '</a>')}</div><div><p class="k">Newest · EP ${pad(list[0].ep)}</p><h3>${esc(list[0].title)}</h3><div class="go" style="margin-top:0"><a href="https://www.youtube.com/watch?v=${esc(list[0].vid)}" target="_blank" rel="noopener">Watch now</a></div></div></div></div></section>
<section class="sec dark" style="padding-top:0"><div class="wrap"><p class="k" style="color:#00BFB2">Start here</p><h2>Top episodes</h2><div class="vgrid">${top.map(card).join("")}</div></div></section>
<section class="sec light"><div class="wrap"><h2>All ${list.length} episodes</h2><input class="srch" type="search" placeholder="Search episodes">${chips}<div class="vgrid" id="all">${list.map(card).join("")}</div></div></section>${NL}
<script>(function(){var q=document.querySelector('.srch'),f='all',b=document.querySelectorAll('.tchips button');function run(){var s=(q.value||'').toLowerCase();document.querySelectorAll('#all .ec').forEach(function(e){var ok=(f==='all'||(' '+e.dataset.t+' ').indexOf(' '+f+' ')>-1)&&(!s||e.dataset.s.indexOf(s)>-1);e.style.display=ok?'':'none';});}
q.addEventListener('input',run);b.forEach(function(x){x.addEventListener('click',function(){b.forEach(function(y){y.setAttribute('aria-pressed','false')});x.setAttribute('aria-pressed','true');f=x.dataset.f;run();});});})();</script>`;
  write(`${DIR_BASE}/podcast-preview`, shell({ title: "The Podcast | Dialed In Health", desc: "Every Dialed In Health episode.", canonical: "/podcast", schema: { "@context": "https://schema.org", "@type": "PodcastSeries", name: "Dialed In Health", url: ORIGIN + "/podcast" }, body: pod }));
}

fs.rmSync(OUT, { recursive: true, force: true });
write(`${BASE}/style.css`, CSS);
indexPage();
TOPICS.forEach(([n, c]) => topicPage(n, c));
if (process.env.DIH_PREVIEW_PAGES === "true") previewPages();
fs.writeFileSync(path.join(OUT, "kv-manifest.json"), JSON.stringify({ generatedAt: new Date().toISOString(), keys: manifest }, null, 1));
console.log(`Built ${manifest.length} keys into ${OUT} under ${BASE}`);
