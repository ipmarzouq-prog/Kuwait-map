#!/usr/bin/env node
/* يضيف درب وصلك (ملف GPX) لطبقة دروب الناس.
   node tools/add-track.js darb.gpx [--name "اسم"] [--by "اسم المرسل"] [--out community-tracks.geojson]
   - إذا الملف ما جا من زر "أرسل دربي" نقص أول وآخر كيلو بنفسنا.
   - نخفف النقاط (كل 5 م تقريباً) ونشيل الأوقات والصور. */
const fs = require('fs');
const a = process.argv.slice(2), opt = k => { const i = a.indexOf(k); return i >= 0 ? a.splice(i, 2)[1] : null; };
const name = opt('--name'), by = opt('--by'), out = opt('--out') || 'community-tracks.geojson', file = a[0];
if (!file) { console.error('usage: add-track.js file.gpx [--name] [--by] [--out]'); process.exit(1); }
const x = fs.readFileSync(file, 'utf8');
const un = s => s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&').trim();
const tag = (s, t) => { const m = s.match(new RegExp('<' + t + '[^>]*>([\\s\\S]*?)</' + t + '>')); return m ? un(m[1].replace(/<[^>]+>/g, '')) : ''; };
let pts = [...x.matchAll(/<(?:trkpt|rtept)\b([^>]*)>/g)].map(m => [parseFloat((m[1].match(/lon="([^"]+)"/)||[])[1]), parseFloat((m[1].match(/lat="([^"]+)"/)||[])[1])])
  .filter(p => isFinite(p[0]) && isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90);
if (pts.length < 2) { console.error('no track points'); process.exit(1); }
const R = 6371000, rad = d => d * Math.PI / 180;
const dist = (p, q) => { const a = Math.sin(rad(q[1]-p[1])/2)**2 + Math.cos(rad(p[1]))*Math.cos(rad(q[1]))*Math.sin(rad(q[0]-p[0])/2)**2; return 2*R*Math.asin(Math.sqrt(a)); };
const meta = (x.match(/<metadata>[\s\S]*?<\/metadata>/) || [''])[0], fromApp = /kmap:community/.test(x);
if (!fromApp) { let i = 0, d = 0; while (i < pts.length-1 && d < 1000) { d += dist(pts[i], pts[i+1]); i++; }
  let j = pts.length-1; d = 0; while (j > i && d < 1000) { d += dist(pts[j-1], pts[j]); j--; } pts = pts.slice(i, j+1); }
if (pts.length < 2) { console.error('track too short after trimming'); process.exit(1); }
function dp(p, eps) { // Douglas-Peucker بالأمتار
  const k = Math.cos(rad(p[0][1])) * 111320, K = 111320, keep = new Uint8Array(p.length); keep[0] = keep[p.length-1] = 1; const st = [[0, p.length-1]];
  while (st.length) { const [s, e] = st.pop(); let m = -1, md = 0;
    const ax = p[s][0]*k, ay = p[s][1]*K, bx = p[e][0]*k, by = p[e][1]*K, dx = bx-ax, dy = by-ay, L = dx*dx+dy*dy;
    for (let i = s+1; i < e; i++) { const px = p[i][0]*k, py = p[i][1]*K; let t = L ? ((px-ax)*dx+(py-ay)*dy)/L : 0; t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(px-ax-t*dx, py-ay-t*dy); if (d > md) { md = d; m = i; } }
    if (m > 0 && md > eps) { keep[m] = 1; st.push([s, m], [m, e]); } }
  return p.filter((_, i) => keep[i]); }
const c = dp(pts, 5).map(p => [Math.round(p[0]*1e5)/1e5, Math.round(p[1]*1e5)/1e5]);
let km = 0; for (let i = 1; i < c.length; i++) km += dist(c[i-1], c[i]);
const fc = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {type: 'FeatureCollection', features: []};
const nm = (name || tag(x.match(/<trk\b[\s\S]*?<\/trk>/)?.[0] || '', 'name') || tag(meta, 'name') || file.replace(/^.*\//, '').replace(/\.\w+$/, '')).slice(0, 60);
const sender = (by || tag((meta.match(/<author>[\s\S]*?<\/author>/) || [''])[0], 'name')).slice(0, 30);
const date = (tag(meta, 'time') || new Date().toISOString()).slice(0, 10);
const id = 'c' + Date.now().toString(36);
fc.features.push({type: 'Feature', properties: {id, name: nm, by: sender, date, km: Math.round(km/100)/10}, geometry: {type: 'LineString', coordinates: c}});
fs.writeFileSync(out, JSON.stringify(fc) + '\n');
console.log(`added ${id} "${nm}" by "${sender}" ${date} ${Math.round(km/100)/10} km, ${c.length} points (from ${pts.length}); trimmed here: ${!fromApp}; total ${fc.features.length}`);
