// Cliente de la API PHP (api/index.php?r=modulo.accion).

const ENDPOINT = new URL('api/index.php', document.baseURI);

export const session = { user: null, csrf: null };

let unauthorizedHandler = null;
export const onUnauthorized = (fn) => { unauthorizedHandler = fn; };

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.status = status;
  }
}

export function apiUrl(route, params = {}) {
  const url = new URL(ENDPOINT);
  url.searchParams.set('r', route);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '' && v !== false) url.searchParams.set(k, v === true ? '1' : v);
  }
  return url.toString();
}

const storage = {
  get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* sin almacenamiento */ } },
  del: (k) => { try { sessionStorage.removeItem(k); } catch { /* sin almacenamiento */ } },
};

export async function api(route, { method = 'GET', params, body, form, retried = false } = {}) {
  const init = { method, credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } };
  if (method !== 'GET') {
    init.headers['X-CSRF-Token'] = session.csrf || '';
    if (form) {
      init.body = form;
    } else {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body || {});
    }
  }

  // Tiempo límite: en un hosting lento es mejor un error claro que un cuelgue silencioso.
  const timeout = AbortController ? new AbortController() : null;
  const timer = timeout && setTimeout(() => timeout.abort(), 20000);
  if (timeout) init.signal = timeout.signal;

  let res;
  try {
    res = await fetch(apiUrl(route, params), init);
  } catch (err) {
    throw new ApiError(err?.name === 'AbortError'
      ? 'El servidor está tardando demasiado en responder. Inténtalo de nuevo.'
      : navigator.onLine === false
        ? 'Sin conexión a internet. Comprueba tu red e inténtalo de nuevo.'
        : 'No se ha podido contactar con el servidor. Inténtalo de nuevo.', 0);
  } finally {
    clearTimeout(timer);
  }

  const type = res.headers.get('content-type') || '';
  if (!type.includes('application/json')) {
    // El hosting gratuito a veces responde con su página anti-bots: recargar la resuelve.
    if (res.ok && !storage.get('is-reload')) {
      storage.set('is-reload', '1');
      location.reload();
    }
    throw new ApiError('El servidor ha devuelto una respuesta inesperada. Recarga la aplicación.', res.status);
  }
  storage.del('is-reload');

  const json = await res.json().catch(() => null);
  if (!json) throw new ApiError('Respuesta no válida del servidor.', res.status);

  if (!json.ok) {
    if (res.status === 419 && !retried) {
      const me = await api('auth.me');
      session.csrf = me.csrf;
      if (me.user) return api(route, { method, params, body, form, retried: true });
    }
    if (res.status === 403 && json.error?.startsWith('Acceso restringido')) location.reload();
    if (res.status === 401 && route !== 'auth.enter') unauthorizedHandler?.();
    throw new ApiError(json.error || 'Ha ocurrido un error.', res.status);
  }
  return json.data;
}

export const get = (route, params) => api(route, { params });
export const post = (route, body) => api(route, { method: 'POST', body });
export const postForm = (route, form) => api(route, { method: 'POST', form });
