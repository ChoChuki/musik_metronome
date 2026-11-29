'use strict';
const root = self.registration.scope;
const prefix = 'musik-metronome:' + root + ':';
const cacheName = prefix + '1.0.0';
const files = ['index.html','styles.css','rhythm.js','audio.js','i18n.js','display.js','app.js','manifest.webmanifest','icon-192.png','icon-512.png','apple-touch-icon.png'];
const assets = new Set(files.map(path => new URL(path, root).href));
const entry = new URL('index.html', root).href;
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll([...assets].map(url => new Request(url, { cache:'reload', credentials:'same-origin' })))));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url); url.search = ''; url.hash = '';
  let key = url.href;
  if (event.request.mode === 'navigate' && key === root) key = entry;
  if (!assets.has(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(key) || fetch(event.request);
  })());
});
