/* Service Worker: o app abre na hora e sem internet.
   - Arquivos do app: ficam guardados por versão. Ao abrir, só o config.js é buscado na rede: se a versão (APP_VERSION) é a mesma, tudo vem
     da cópia; se mudou, a versão nova é baixada inteira antes de abrir. Assim a página e o código são sempre da mesma versão.
     Por isso toda publicação precisa mudar APP_VERSION.
   - Bibliotecas, fontes, cidades e contornos dos mapas: usa a cópia guardada e atualiza por trás.
   - Supabase e mapas de rua: nunca passam por aqui. A última cópia dos momentos é guardada pelo próprio app (assets/journey-source.js). */
const VERSION = 'thf-app-', OTHERS = 'thf-geral';

const APP = [
  'index.html', 'config.js', 'manifest.json', 'assets/app.css',
  'assets/account.js', 'assets/app.js', 'assets/bring.js', 'assets/calendar.js', 'assets/capitals.js', 'assets/cities-pt.js',
  'assets/city-search.js', 'assets/cover.js', 'assets/feed.js', 'assets/globe.js', 'assets/holidays.js', 'assets/home.js', 'assets/homes.js', 'assets/icons.js', 'assets/install.js',
  'assets/journey-model.js', 'assets/journey-period.js', 'assets/journey-route.js', 'assets/journey-source.js', 'assets/journeys.js',
  'assets/map-look.js', 'assets/money.js', 'assets/mp4.js', 'assets/pages.js', 'assets/pickers.js', 'assets/plan.js', 'assets/reach.js', 'assets/retro.js', 'assets/route-editor.js',
  'assets/show-video.js', 'assets/social.js', 'assets/split.js', 'assets/theme.js', 'assets/trip-video.js', 'assets/videos.js', 'assets/ways.js',
  'icons/logo.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
// Mapas do TravelHub, no mesmo endereço: guardados para o Mapa abrir sem internet.
const SHARED = ['cover.json', 'world-countries.geojson', 'brazil-states.geojson'].map(name => `../app_travelhub/assets/geo/${name}`);
const LIBRARIES = [
  'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css',
  'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/dist/umd/supabase.js'];
const LIBRARY_HOSTS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

const versionIn = text => text.match(/APP_VERSION\s*=\s*['"]([^'"]+)/)?.[1] || '';
/* A versão guardada inteira: o config.js é o último a entrar. */
async function kept() {
  for (const name of (await caches.keys()).filter(name => name.startsWith(VERSION)).reverse()) if (await (await caches.open(name)).match('config.js')) return name;
  return '';
}
async function published() {
  const response = await fetch('config.js', { cache: 'no-cache', signal: AbortSignal.timeout?.(2500) });
  return response.ok ? versionIn(await response.text()) : '';
}
/* Baixa todos os arquivos e só troca a cópia quando estão todos aqui. */
async function build(version) {
  const name = VERSION + version, files = await Promise.all(APP.map(async url => {
    const response = await fetch(url, { cache: 'no-cache' });
    if (!response.ok) throw new Error(url);
    // Sem o prazo de 10 minutos do GitHub: o navegador guardaria na memória um arquivo da versão anterior.
    return [url, new Response(await response.blob(), { headers: { 'content-type': response.headers.get('content-type') || '', 'cache-control': 'no-cache' } })];
  }));
  const config = files.find(([url]) => url === 'config.js');
  if (versionIn(await config[1].clone().text()) !== version) throw new Error('versão trocada no meio');
  const cache = await caches.open(name);
  await Promise.all(files.filter(file => file !== config).map(([url, response]) => cache.put(url, response)));
  await cache.put(...config);
  await clean(name);
  return name;
}
/* As outras versões, e o que as antigas guardavam, saem. */
const clean = async name => name && Promise.all((await caches.keys()).filter(other => other.startsWith('thf-') && ![name, OTHERS].includes(other)).map(other => caches.delete(other)));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    await build(await published());
    const others = await caches.open(OTHERS);
    // Se uma biblioteca falhar agora, ela é guardada no próximo uso.
    await Promise.allSettled([...LIBRARIES, ...SHARED].map(url => others.add(new Request(url, { mode: 'cors' }))));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => event.waitUntil((async () => { await clean(await kept()); await self.clients.claim(); })()));

self.addEventListener('fetch', event => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== 'GET') return;
  if (request.mode === 'navigate' && url.href.startsWith(registration.scope)) event.respondWith(page(request));
  else if (url.href.startsWith(registration.scope)) event.respondWith(file(request));
  else if (LIBRARY_HOSTS.includes(url.hostname) || url.origin === location.origin) event.respondWith(quick(event));
});

async function page(request) {
  let name = await kept();
  try {
    const version = await published();
    if (version && name !== VERSION + version) name = await build(version);
  } catch { /* sem rede ou no meio de uma publicação: abre a versão guardada */ }
  return name && await (await caches.open(name)).match('index.html') || fetch(request);
}
async function file(request) {
  const name = await kept();
  return name && await (await caches.open(name)).match(request, { ignoreSearch: true }) || fetch(request);
}
async function quick(event) {
  // O "?v=" dos arquivos compartilhados não conta: cada versão do app guardaria outra cópia do mesmo mapa.
  const { request } = event, own = new URL(request.url).origin === location.origin, cache = await caches.open(OTHERS), key = own ? request.url.split('?')[0] : request, saved = await cache.match(key);
  const fresh = fetch(request).then(response => {
    if (response.ok) cache.put(key, response.clone());
    return response;
  });
  if (!saved) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return saved;
}
