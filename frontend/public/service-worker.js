const CACHE = 'majitrack-staff-v1';
const SHELL = ['/staff/app/dashboard','/staff/app/incidents','/manifest.webmanifest','/icon-192.png','/icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if(request.method !== 'GET')return;
  if(new URL(request.url).pathname.startsWith('/api/'))return;
  event.respondWith(fetch(request).catch(async()=> {
    const cached=await caches.match(request);
    if(cached)return cached;
    if(request.mode==='navigate')return caches.match('/staff/app/dashboard');
    return Response.error();
  }));
});
