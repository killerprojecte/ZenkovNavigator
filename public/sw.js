const cachePrefix='zenkov:'+new URL(self.registration.scope).pathname+':';
const cacheName=cachePrefix+'zenkov-v1';
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(['./','./data/darkwater.mapdata','./mark.svg','./manifest.webmanifest'])).then(()=>self.skipWaiting()));
});
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith(cachePrefix)&&key!==cacheName).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch', event => {
  if(event.request.method!=='GET'||new URL(event.request.url).origin!==location.origin)return;
  const cacheFirst=new URL(event.request.url).pathname.includes('/assets/');
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName),hit=await cache.match(event.request,{ignoreVary:true});
    if(cacheFirst&&hit)return hit;
    try {const response=await fetch(event.request);if(response.ok)await cache.put(event.request,response.clone());return response}
    catch {return hit??(event.request.mode==='navigate'?await cache.match('./',{ignoreVary:true}):null)??Response.error()}
  })());
});
