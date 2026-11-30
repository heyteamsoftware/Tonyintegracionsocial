// Arranque, sesión, estructura (barra lateral / pestañas) y enrutado por hash.
import { get, post, session, onUnauthorized } from './api.js?v=3';
import { $, $$, esc, icon, avatar, avatarStack, toast, modal, busy, LOGO, skeleton, emptyState, ROLE_LABELS } from './ui.js?v=3';
import { renderLogin } from './views/login.js?v=3';
import { workerRoutes, workerNav } from './views/worker.js?v=3';
import { adminRoutes, adminNav } from './views/admin.js?v=3';
import { companyRoutes } from './views/companies.js?v=3';
import { supportRoutes, supportNav } from './views/support.js?v=3';
import { personRoutes, personNav } from './views/person.js?v=3';
import { openSessionSwitcher, openGlobalSearch } from './views/shared.js?v=3';

const root = document.getElementById('app');
let routes = [];
let cleanups = [];
let viewToken = 0;
let inAppNavigations = 0;
let hashBound = false;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.__installPrompt = e;
});

onUnauthorized(() => {
  if (!session.user) return;
  session.user = null;
  toast('Tu sesión ha caducado. Vuelve a iniciar sesión.', 'warning');
  showLogin();
});

function compile(list) {
  return list.map((r) => {
    const keys = [];
    const re = new RegExp('^' + r.path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
    return { ...r, re, keys };
  });
}

function currentHash() {
  const h = location.hash.replace(/^#/, '') || '/';
  const [path, qs = ''] = h.split('?');
  return { path, query: Object.fromEntries(new URLSearchParams(qs)) };
}

function matchRoute(path) {
  for (const r of routes) {
    const m = r.re.exec(path);
    if (m) {
      const params = {};
      r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
      return { r, params };
    }
  }
  return null;
}

function stopView() {
  cleanups.splice(0).forEach((fn) => { try { fn(); } catch { /* ignorar */ } });
}

// ---------------------------------------------------------------------------

function showLogin() {
  stopView();
  viewToken++;
  document.title = 'Acceso · ALMA-Talent';
  renderLogin(root, {
    onLogin(data) {
      session.user = data.user;
      session.csrf = data.csrf;
      startApp(true);
    },
  });
}

function navLink(item) {
  const badge = item.badge ? `<span class="nav-badge ${item.badgeClass || ''}" data-badge="${item.badge}" hidden></span>` : '';
  return `<a href="#${item.path}" data-nav="${item.path}">${icon(item.icon)}<span>${esc(item.label)}</span>${badge}</a>`;
}

function tabLink(item) {
  const badge = item.badge ? `<span class="dot-badge" data-badge="${item.badge}" hidden></span>` : '';
  return `<a href="#${item.path}" data-nav="${item.path}">${icon(item.icon)}<span>${esc(item.label)}</span>${badge}</a>`;
}

const ROLE_SETUP = {
  admin: () => [[...adminRoutes, ...companyRoutes], adminNav],
  worker: () => [[...workerRoutes, ...companyRoutes], workerNav],
  support: () => [supportRoutes, supportNav],
  user: () => [personRoutes, personNav],
};

function shellHTML(u, nav) {
  const roleLabel = u.position || ROLE_LABELS[u.role] || '';
  const staff = u.role === 'admin' || u.role === 'worker';
  return `
  <div class="shell role-${esc(u.role)}">
    <aside class="sidebar" aria-label="Navegación principal">
      <div class="sidebar-brand">${LOGO}<div><strong>ALMA-Talent</strong><span>Agencia Simulada · CIFP Tony Gallardo</span></div></div>
      <nav class="sidebar-nav">
        ${nav.sidebar.map((g) => `<p class="nav-group">${esc(g.group)}</p>${g.items.map(navLink).join('')}`).join('')}
      </nav>
      <div class="sidebar-user">
        <button type="button" class="sidebar-user-id" data-account>
          ${u.session_mates?.length ? avatarStack([{ name: u.name, color: u.color }, ...u.session_mates], 3) : avatar(u.name, u.color, 'sm')}
          <div><strong>${esc(u.name)}</strong><span>${u.session_mates?.length ? `+ ${u.session_mates.map((m) => m.name).join(', ')}` : esc(roleLabel)}</span></div>
        </button>
        <button class="btn-icon" type="button" data-action="logout" title="Cerrar sesión" aria-label="Cerrar sesión">${icon('logout')}</button>
      </div>
    </aside>
    <div class="main">
      <header class="topbar">
        <button class="btn-icon" type="button" data-action="back" aria-label="Volver" hidden>${icon('left')}</button>
        <span class="topbar-brand-mobile" data-brand>${LOGO}</span>
        <div class="topbar-title"><h1 id="view-title">ALMA-Talent</h1><p id="view-subtitle" hidden></p></div>
        <div class="topbar-actions">
          ${u.role === 'admin' ? `<span class="visit-counter" title="Personas distintas que han abierto la aplicación" aria-label="Personas distintas que han abierto la aplicación">${icon('user')}<b data-visit-count>${visitCount ?? '—'}</b></span>` : ''}
          ${staff ? `<button type="button" class="btn-icon" data-action="search" aria-label="Buscar" title="Buscar (Ctrl/Cmd+K)">${icon('search')}</button>
          <a class="btn-icon" href="#/avisos" aria-label="Tablón de comunicados" title="Tablón de comunicados">${icon('bell')}<span class="dot-badge" data-badge="unread" hidden></span></a>` : ''}
          <a class="topbar-avatar" href="#/mas" aria-label="Mi cuenta" data-account>
            ${u.session_mates?.length ? avatarStack([{ name: u.name, color: u.color }, ...u.session_mates], 3) : avatar(u.name, u.color)}
          </a>
        </div>
      </header>
      <div class="offline-banner" data-offline hidden>${icon('wifiOff')} Sin conexión: los datos no se actualizarán hasta recuperar la red.</div>
      <main id="view" class="view" tabindex="-1"></main>
    </div>
    <nav class="tabbar" aria-label="Navegación">${nav.tabs.map(tabLink).join('')}</nav>
  </div>`;
}

function startApp(fresh) {
  const u = session.user;
  const [roleRoutes, nav] = (ROLE_SETUP[u.role] || ROLE_SETUP.worker)();
  routes = compile(roleRoutes);
  root.innerHTML = shellHTML(u, nav);

  root.querySelector('[data-action="logout"]').addEventListener('click', logout);
  root.querySelector('[data-action="back"]').addEventListener('click', goBack);
  root.querySelector('[data-action="search"]')?.addEventListener('click', openSearch);
  root.querySelectorAll('[data-account]').forEach((el) => el.addEventListener('click', (e) => {
    e.preventDefault();
    if (!session.user.session_mates?.length) { navigate('/mas'); return; }
    openSessionSwitcher(session.user, {
      onSwitched: (newUser) => {
        if (!newUser) { session.user = null; session.csrf = null; showLogin(); return; }
        session.user = newUser;
        startApp(false);
      },
    });
  }));
  const offline = root.querySelector('[data-offline]');
  const syncOnline = () => { offline.hidden = navigator.onLine; };
  window.addEventListener('online', syncOnline);
  window.addEventListener('offline', syncOnline);
  syncOnline();

  if (!hashBound) {
    window.addEventListener('hashchange', () => { inAppNavigations++; route(); });
    hashBound = true;
  }
  if (fresh || !matchRoute(currentHash().path)) {
    history.replaceState(null, '', '#' + routes[0].path);
  }
  route();
  releaseNotice(u);
}

// Al publicar una actualización: cambia `id` (fecha nueva) y reescribe `items`.
// Cada persona ve el aviso una vez por versión, en este mismo dispositivo.
const RELEASE = {
  id: '2026-11-30-2',
  items: [
    { icon: 'phoneApp', title: 'Mejor en el móvil', text: 'El formulario del cuaderno y el panel ya caben en pantallas pequeñas. El botón ahora dice «Guardar en el cuaderno».', roles: ['admin', 'worker'] },
    { icon: 'sparkles', title: 'Ahora somos la Agencia ALMA-Talent', text: 'La app sigue la especificación de la agencia: binomios, personas usuarias y cuaderno de campo.', roles: ['admin', 'worker'] },
    { icon: 'idcard', title: 'Expediente completo', text: 'Cada persona usuaria tiene ficha ampliada, entrevista diagnóstica, plan de acción (IPI) con firma, derivaciones y cuaderno.', roles: ['admin', 'worker'] },
    { icon: 'building', title: 'Prospección de empresas', text: 'Nuevo directorio de empresas con análisis del puesto, tareas, ambiente y bitácora de contactos.', roles: ['admin', 'worker'] },
    { icon: 'wrench', title: 'Cuaderno de campo', text: 'Cada sesión de taller recoge indicadores, nivel de autonomía (1-4) y apoyos SAAC.', roles: ['admin', 'worker'] },
    { icon: 'chart', title: 'Cuadro de mando', text: 'El panel muestra los IPIs completados, las empresas contactadas y las alertas de seguimiento.', roles: ['admin'] },
    { icon: 'download', title: 'PDF en un clic', text: 'Descarga en PDF el IPI, la ficha de empresa y el resumen del cuaderno.', roles: ['admin', 'worker'] },
    { icon: 'contrast', title: 'Alto contraste', text: 'Actívalo en Más / Ajustes para leer mejor la pantalla.' },
  ],
};

function releaseNotice(user) {
  const key = `is-release-seen-${user.id}`;
  try {
    if (localStorage.getItem(key) === RELEASE.id) return;
  } catch { return; }
  const items = RELEASE.items.filter((i) => !i.roles || i.roles.includes(user.role));
  modal({
    title: 'Novedades',
    size: 'sm',
    className: 'modal-release',
    onClose: () => {
      try { localStorage.setItem(key, RELEASE.id); } catch { /* sin almacenamiento */ }
    },
    body: `<ul class="release-list">${items.map((i) => `
      <li>${icon(i.icon)}<div><strong>${esc(i.title)}</strong><span>${esc(i.text)}</span></div></li>`).join('')}
    </ul>`,
    actions: [{ label: 'Entendido', variant: 'primary', icon: 'check' }],
  });
}

function openSearch() {
  if (!session.user || !['admin', 'worker'].includes(session.user.role)) return;
  openGlobalSearch({ user: session.user, navigate });
}

// Ctrl/Cmd+K abre la búsqueda desde cualquier pantalla, salvo mientras se escribe en un campo.
document.addEventListener('keydown', (e) => {
  if (!(e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey))) return;
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  e.preventDefault();
  openSearch();
});

async function logout() {
  try { await post('auth.logout'); } catch { /* la sesión se cierra igualmente en local */ }
  session.user = null;
  session.csrf = null;
  history.replaceState(null, '', location.pathname + location.search);
  showLogin();
}

function setTitle(title, subtitle = '') {
  const h = $('#view-title', root);
  const s = $('#view-subtitle', root);
  if (!h) return;
  h.textContent = title;
  s.textContent = subtitle;
  s.hidden = !subtitle;
  document.title = `${title} · ALMA-Talent`;
}

function setBadge(key, n) {
  $$(`[data-badge="${key}"]`, root).forEach((el) => {
    el.textContent = n > 99 ? '99+' : String(n);
    el.hidden = !n;
  });
}

function navigate(path, { replace = false } = {}) {
  const target = '#' + path;
  if (replace) {
    history.replaceState(null, '', target);
    route();
  } else if (location.hash === target) {
    route();
  } else {
    location.hash = target;
  }
}

function goBack() {
  const back = root.querySelector('[data-action="back"]').dataset.back || routes[0].path;
  if (inAppNavigations > 0 && history.length > 1) history.back();
  else navigate(back, { replace: true });
}

async function route() {
  if (!session.user) return;
  const { path, query } = currentHash();
  const found = matchRoute(path);
  if (!found) {
    history.replaceState(null, '', '#' + routes[0].path);
    route();
    return;
  }
  const { r, params } = found;
  stopView();
  const token = ++viewToken;

  const view = document.getElementById('view');
  view.className = 'view' + (r.wide ? ' view-wide' : '');
  // Cada vista pinta en su propio contenedor: si la usuaria navega mientras
  // carga, la vista anterior escribe en un nodo ya desconectado.
  const el = document.createElement('div');
  el.innerHTML = skeleton();
  view.replaceChildren(el);

  const key = r.nav || r.path;
  $$('.sidebar [data-nav]', root).forEach((a) => a.classList.toggle('active', a.dataset.nav === key));
  const tabs = $$('.tabbar [data-nav]', root);
  const inTabs = tabs.some((a) => a.dataset.nav === key);
  tabs.forEach((a) => a.classList.toggle('active', inTabs ? a.dataset.nav === key : a.dataset.nav === '/mas'));

  const backBtn = root.querySelector('[data-action="back"]');
  backBtn.hidden = !r.back;
  backBtn.dataset.back = r.back || '';
  root.querySelector('[data-brand]').hidden = !!r.back;
  setTitle(r.title, r.subtitle || '');
  window.scrollTo(0, 0);

  const ctx = {
    el,
    params,
    query,
    user: session.user,
    isActive: () => token === viewToken,
    onCleanup: (fn) => { if (token === viewToken) cleanups.push(fn); else fn(); },
    setTitle: (t, s) => { if (token === viewToken) setTitle(t, s); },
    navigate,
    setBadge,
    logout,
    reload: () => { if (token === viewToken) route(); },
  };

  try {
    await r.render(ctx);
  } catch (e) {
    if (token !== viewToken) return;
    el.innerHTML = `<div class="card">${emptyState({
      icon: 'alert',
      title: 'No se ha podido cargar esta sección',
      text: e?.message || 'Error inesperado.',
      action: `<button type="button" class="btn btn-primary" data-retry>${icon('refresh')} Reintentar</button>`,
    })}</div>`;
    el.querySelector('[data-retry]').addEventListener('click', () => route());
  }
}

// ---------------------------------------------------------------------------

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(location.hostname)) return;
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloading) {
      reloading = true;
      location.reload();
    }
  });
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('sw.js');
      const offer = (worker) => toast('Hay una nueva versión de la aplicación disponible.', 'info', {
        ms: 0,
        action: { label: 'Actualizar', onClick: () => worker.postMessage('SKIP_WAITING') },
      });
      if (reg.waiting && hadController) offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w);
        });
      });
    } catch { /* sin service worker la app funciona igual, solo online */ }
  });
}

function showGate() {
  root.innerHTML = `
    <div class="boot">
      <form class="card gate-card" data-gate>
        <div class="gate-icon">${icon('lock')}</div>
        <h2>Acceso restringido</h2>
        <p class="small muted">Introduce la contraseña de la aplicación para continuar.</p>
        <input class="input" type="password" name="password" autocomplete="current-password" aria-label="Contraseña" required autofocus>
        <p class="form-error" data-gate-error hidden></p>
        <button type="submit" class="btn btn-primary btn-block" data-gate-submit>${icon('check')} Entrar</button>
      </form>
    </div>`;
  const form = root.querySelector('[data-gate]');
  const input = form.querySelector('input');
  const error = form.querySelector('[data-gate-error]');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    busy(form.querySelector('[data-gate-submit]'), async () => {
      try {
        await post('auth.gate', { password: input.value });
        location.reload();
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
        input.select();
      }
    });
  });
}

const VISIT_KEY = 'is-visitor';
let visitCount = null;

function newVisitorId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}

function visitorId() {
  try {
    const saved = localStorage.getItem(VISIT_KEY);
    if (saved) return saved;
    const id = newVisitorId();
    localStorage.setItem(VISIT_KEY, id);
    return id;
  } catch {
    return newVisitorId();
  }
}

function countVisit() {
  post('visits.ping', { visitor: visitorId() })
    .then((r) => {
      visitCount = r.count;
      document.querySelector('[data-visit-count]')?.replaceChildren(String(visitCount));
    })
    .catch(() => { /* sin contador: la app funciona igual */ });
}

async function boot() {
  registerServiceWorker();
  countVisit();

  // El hosting gratuito a veces tarda: si en unos segundos no hay respuesta,
  // que se note (en vez de dejar el logo estático sin explicación).
  const slowNotice = setTimeout(() => {
    const hint = document.querySelector('.boot [data-slow]');
    if (hint) hint.hidden = false;
  }, 4000);

  try {
    const me = await get('auth.me');
    if (me.gate) {
      clearTimeout(slowNotice);
      showGate();
      return;
    }
    session.user = me.user;
    session.csrf = me.csrf;
  } catch (e) {
    clearTimeout(slowNotice);
    root.innerHTML = `<div class="boot"><div class="card" style="max-width:420px;margin:16px">${emptyState({
      icon: 'wifiOff',
      title: 'No se puede conectar con el servidor',
      text: e.message,
      action: `<button type="button" class="btn btn-primary" data-retry>${icon('refresh')} Reintentar</button>`,
    })}</div></div>`;
    root.querySelector('[data-retry]').addEventListener('click', () => location.reload());
    return;
  }
  clearTimeout(slowNotice);
  if (session.user) startApp(false);
  else showLogin();
}

boot();
