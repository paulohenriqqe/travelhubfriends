/* Service Worker: deixa o app abrir sem internet.
   - Arquivos do app: busca na rede e, sem rede, usa a cópia guardada. Assim ninguém fica preso numa versão velha.
   - Bibliotecas e fontes: usa a cópia guardada e atualiza por trás.
   - Supabase e mapas: nunca passam por aqui. A última cópia dos momentos é guardada pelo próprio app (assets/journey-source.js). */
const CACHE = 'thf-v1'; // mude o número se um dia quiser limpar tudo

const APP = [
  './', 'index.html', 'config.js', 'manifest.json', 'assets/app.css',
  'assets/account.js', 'assets/app.js', 'assets/calendar.js', 'assets/capitals.js', 'assets/cities-pt.js',
  'assets/city-search.js', 'assets/cover.js', 'assets/holidays.js', 'assets/home.js', 'assets/icons.js', 'assets/install.js',
  'assets/journey-model.js', 'assets/journey-period.js', 'assets/journey-route.js', 'assets/journey-source.js', 'assets/journeys.js',
  'assets/map-look.js', 'assets/pages.js', 'assets/pickers.js', 'assets/reach.js', 'assets/retro.js', 'assets/route-editor.js', 'assets/feed.js', 'assets/social.js', 'assets/trip-video.js', 'assets/ways.js', 'assets/homes.js', 'assets/globe.js', 'assets/show-video.js', 'assets/mp4.js', 'assets/videos.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
// Mapas do TravelHub, no mesmo endereço: guardados para o Mapa abrir sem internet.
const SHARED = ['cover.json', 'world-countries.geojson', 'brazil-states.geojson'].map(name => `../app_travelhub/assets/geo/${name}`);
const LIBRARIES = [
  'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css',
  'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'];
const LIBRARY_HOSTS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(APP.map(url => new Request(url, { cache: 'reload' })));
    // Se uma biblioteca falhar agora, ela é guardada no próximo uso.
    await Promise.allSettled([...LIBRARIES, ...SHARED].map(url => cache.add(new Request(url, { mode: 'cors' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter(name => name.startsWith('thf-') && name !== CACHE);
    await Promise.all(old.map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== 'GET') return;
  if (url.origin === location.origin) event.respondWith(networkFirst(request));
  else if (LIBRARY_HOSTS.includes(url.hostname)) event.respondWith(cacheFirst(event));
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE), page = request.mode === 'navigate';
  try {
    // O GitHub deixa cada arquivo valer 10 minutos; aqui sempre se pergunta se mudou, para a página e o código serem da mesma versão.
    const response = await fetch(request, request.url.startsWith(registration.scope) ? { cache: 'no-cache' } : {});
    // Endereços com "?code=" (volta do login) não são guardados.
    if (response.ok && !(page && new URL(request.url).search)) cache.put(request, response.clone());
    return response;
  } catch (error) {
    const saved = await cache.match(page ? 'index.html' : request, { ignoreSearch: true });
    if (saved) return saved;
    throw error;
  }
}

async function cacheFirst(event) {
  const cache = await caches.open(CACHE), saved = await cache.match(event.request);
  const fresh = fetch(event.request).then(response => {
    if (response.ok) cache.put(event.request, response.clone());
    return response;
  });
  if (!saved) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return saved;
}
