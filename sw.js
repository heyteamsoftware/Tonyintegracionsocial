// Service worker: la interfaz funciona como app instalada y abre sin conexión.
// Los datos (api/) SIEMPRE van a la red: fichajes y registros deben ser reales.
// Al publicar cambios en assets/, sube VERSION para que los móviles se actualicen.
const VERSION = 'is-2026.12.02-2';

const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'assets/css/app.css',
  'assets/js/app.js',
  'assets/js/api.js',
  'assets/js/ui.js',
  'assets/js/views/login.js',
  'assets/js/views/shared.js',
  'assets/js/views/worker.js',
  'assets/js/views/admin.js',
  'assets/js/views/agency.js',
  'assets/js/views/companies.js',
  'assets/js/views/support.js',
  'assets/js/views/person.js',
  'assets/icons/icon.svg',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/apple-touch-icon.png',
];

const looksValid = (url, res) => {
  if (!res.ok) return false;
  const type = res.headers.get('content-type') || '';
  // Evita cachear la página anti-bots del hosting en lugar de un JS/CSS.
  return /\.(js|css|png|svg|webmanifest)$/.test(new URL(url).pathname) ? !type.includes('text/html') : true;
};

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // En paralelo: en un hosting lento, una a una tarda varios segundos de más.
    await Promise.all(SHELL.map(async (path) => {
      const url = new URL(path, self.registration.scope).href;
      const res = await fetch(new Request(url, { cache: 'reload', credentials: 'same-origin' }));
      if (!looksValid(url, res)) throw new Error('Recurso no válido: ' + path);
      await cache.put(url, res);
    }));
    // Se activa sola en cuanto está lista: en una app interna, que una
    // pestaña se quede "pegada" a un service worker viejo pesa más que el
    // pequeño corte de una recarga automática al publicar una versión nueva.
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('is-') && k !== VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/') || url.pathname.endsWith('.php')) return;

  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(async () => (await caches.match(new URL('index.html', self.registration.scope).href)) || Response.error()));
    return;
  }

  // Red primero: así un despliegue nuevo llega enseguida (el .htaccess ya
  // evita el cacheo agresivo del hosting). La caché solo se usa sin conexión,
  // nunca como sustituto silencioso de una respuesta más reciente.
  event.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (looksValid(req.url, res) && url.pathname.includes('/assets/')) {
        const cache = await caches.open(VERSION);
        cache.put(req, res.clone());
      }
      return res;
    } catch {
      const cached = await caches.match(req);
      return cached || Response.error();
    }
  })());
});
