const CACHE="chaxini-travel-shell-v2";
const SHELL=["./","./index.html","./style.css","./app.js","./manifest.json","./vendor/leaflet/leaflet.js","./vendor/leaflet/leaflet.css","./icons/icon-192.png","./icons/icon-512.png","./icons/icon-180.png","./icons/favicon.ico","./data/travel.json","./data/berlin.json","./data/bremen.json","./data/amsterdam.json","./data/koln.json"];
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("chaxini-travel-shell-")&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{
  const u=new URL(event.request.url);
  // Respect third-party map and route services: never prefetch or cache their responses in the service worker.
  if(event.request.method!=="GET"||u.origin!==self.location.origin)return;
  event.respondWith(fetch(event.request).then(response=>{
    if(response.ok){const copy=response.clone();caches.open(CACHE).then(c=>c.put(event.request,copy));}return response;
  }).catch(async()=>await caches.match(event.request)||(event.request.mode==="navigate"?await caches.match("./index.html"):Response.error())));
});
