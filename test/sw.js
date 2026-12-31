/* خريطة الكويت 3D: يخلي الخريطة تشتغل بدون نت
   - الصفحة نفسها: من النت أول، وإذا ما فيه نت من المحفوظ
   - قطع الخريطة والصور: من المحفوظ أول، وإذا مو موجودة من النت وتنحفظ
   - صور Esri: من النت بس (شروطهم ما تسمح نخزنها) */
const SHELL='kmap-test-shell-v43', TILES='kmap-tiles', OFF='kmap-offline';
const SHELL_URLS=['./Kuwait-3D.html','./manifest.webmanifest','./icon-180.png','./ui/top.webp','./ui/leds.webp','./ui/dash.webp','./ui/lit.webp','./ui/car.webp','./ui/car2.webp',
  'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js','https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css',
  'https://unpkg.com/@mapbox/mapbox-gl-rtl-text@0.2.3/mapbox-gl-rtl-text.min.js'];
const tileKey=u=>u.replace(/^(https:\/\/tiles\.openfreemap\.org\/planet\/)[^/]+\/(\d+\/\d+\/\d+\.pbf)/,'$1_/$2');

self.addEventListener('install',e=>{
  e.waitUntil(caches.open(SHELL).then(c=>Promise.all(SHELL_URLS.map(u=>c.add(u).catch(()=>{})))));
  self.skipWaiting();
});
self.addEventListener('activate',e=>{
  e.waitUntil((async()=>{
    for(const k of await caches.keys()) if(/^kmap-(test-)?shell-/.test(k) && k!==SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

const late=(p,ms)=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no(new Error('timeout')),ms))]);
const keep=r=>r && (r.ok || r.type==='opaque');

async function netFirst(req,store,key,ms,nav){
  try{
    const r=await late(fetch(req),ms);
    if(r.ok){ const cp=r.clone(); cOpen(store).then(c=>c.put(key,cp)).catch(()=>{}); }
    return r;
  }catch(err){
    const hit=await caches.match(key,{ignoreSearch:!!nav});
    if(hit) return hit;
    if(nav){ const p=await caches.match('./Kuwait-3D.html'); if(p) return p; }
    throw err;
  }
}
let puts=0, trimming=false;
// نقص القطع القديمة بهدوء: مرة كل 400 قطعة، ونخلي آخر 3000 بس
async function trim(){
  if(++puts%400 || trimming) return; trimming=true;
  try{ const c=await caches.open(TILES), ks=await c.keys(); for(let i=0;i<ks.length-3000;i++) await c.delete(ks[i]); }catch{} trimming=false;
}
// نشوف بالمخزن الصح بس (مو كل المخازن)، وإذا تأخر نروح للنت على طول عشان الخريطة ما تعلق
const cOpen=n=>caches.open(n);
async function matchIn(key,store){ for(const n of store===TILES?[TILES,OFF]:[store]){ const h=await (await cOpen(n)).match(key); if(h) return h; } return null; }
async function cacheFirst(req,key,store){
  const hit=await late(matchIn(key,store),300).catch(()=>null);
  if(hit) return hit;
  const r=await fetch(req);
  if(keep(r)){ const cp=r.clone(); cOpen(store).then(c=>c.put(key,cp)).then(()=>store===TILES&&trim()).catch(()=>{}); }
  return r;
}

self.addEventListener('fetch',e=>{
  const req=e.request; if(req.method!=='GET') return;
  const u=new URL(req.url);
  if(u.origin===location.origin){                       // الصفحة: نتأكد من السيرفر إن فيه نسخة أجدد
    e.respondWith(netFirst(new Request(req.url,{cache:'no-cache',credentials:'same-origin'}),SHELL,req.url,5000,req.mode==='navigate')); return; }
  if(req.cache==='no-store') return;                     // تحميل يدوي من الصفحة، الصفحة تحفظه بنفسها
  if(u.hostname==='server.arcgisonline.com') return;     // Esri: من النت بس
  if(u.hostname==='unpkg.com' || u.hostname==='fonts.googleapis.com' || u.hostname==='fonts.gstatic.com'){
    e.respondWith(cacheFirst(req,req.url,SHELL)); return; }
  const map = u.hostname==='tiles.openfreemap.org' || u.hostname==='tiles.maps.eox.at' || u.hostname==='upload.wikimedia.org'
    || u.hostname==='tiles.mapterhorn.com' || (u.hostname==='s3.amazonaws.com' && u.pathname.startsWith('/elevation-tiles-prod/'));
  if(!map) return;                                       // البحث والمسارات والسرعات: من النت بس
  const key=tileKey(req.url);
  const tile=/\.(pbf|png|jpe?g|webp|json)$/.test(u.pathname) && !u.pathname.startsWith('/styles/');
  e.respondWith(tile ? cacheFirst(req,key,TILES) : netFirst(req,SHELL,key,5000));
});
