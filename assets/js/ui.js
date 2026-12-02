// Utilidades de interfaz compartidas por todas las vistas.

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const nl2br = (v) => esc(v).replace(/\n/g, '<br>');
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ---------------------------------------------------------------------------
// Tema (claro / oscuro)
// ---------------------------------------------------------------------------
const THEME_KEY = 'is-theme';

export function getTheme() {
  try { return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
}

export function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem(THEME_KEY, theme); } catch { /* sin almacenamiento: se aplica igual, no se recuerda */ }
}

/** Se llama una vez al arrancar (el <head> ya hizo lo mismo antes de pintar, para evitar parpadeos). */
export function initTheme() {
  document.documentElement.dataset.theme = getTheme();
  document.documentElement.dataset.contrast = getContrast() ? 'high' : '';
}

// Alto contraste (DUA): independiente del modo oscuro.
const CONTRAST_KEY = 'is-contrast';

export function getContrast() {
  try { return localStorage.getItem(CONTRAST_KEY) === 'high'; } catch { return false; }
}

export function setContrast(on) {
  document.documentElement.dataset.contrast = on ? 'high' : '';
  try { localStorage.setItem(CONTRAST_KEY, on ? 'high' : ''); } catch { /* sin almacenamiento */ }
}

export function excerpt(text, len) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  return t.length <= len ? t : t.slice(0, len).trimEnd() + '…';
}

export function debounce(fn, ms = 300) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

// ---------------------------------------------------------------------------
// Iconos (trazos de 24 px estilo Lucide)
// ---------------------------------------------------------------------------
const ICONS = {
  home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  book: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  megaphone: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
  menu: '<line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/>',
  grid: '<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" x2="3" y1="12" y2="12"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  pill: '<path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z"/><path d="m8.5 8.5 7 7"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>',
  pin: '<line x1="12" x2="12" y1="17" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"/>',
  edit: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/>',
  briefcase: '<rect width="20" height="14" x="2" y="7" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  clipboard: '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  image: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/>',
  phoneApp: '<rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/>',
  printer: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect width="12" height="8" x="6" y="14"/>',
  siren: '<path d="M7 18v-6a5 5 0 1 1 10 0v6"/><path d="M5 21a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-1a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2z"/><path d="M21 12h1"/><path d="M18.5 4.5 18 5"/><path d="M2 12h1"/><path d="M12 2v1"/><path d="m4.93 4.93.71.71"/><path d="M12 12v6"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  smile: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" x2="9.01" y1="9" y2="9"/><line x1="15" x2="15.01" y1="9" y2="9"/>',
  bag: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  cap: '<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>',
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  layers: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
  idcard: '<rect width="20" height="14" x="2" y="5" rx="2"/><circle cx="8" cy="12" r="2"/><path d="M14 10h4"/><path d="M14 14h4"/>',
  message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  wifiOff: '<path d="M12 20h.01"/><path d="M8.5 16.43a5 5 0 0 1 7 0"/><path d="M2 8.82a15 15 0 0 1 4.17-2.65"/><path d="M10.66 5c4.01-.36 8.14.9 11.34 3.76"/><path d="M16.85 11.25a10 10 0 0 1 2.22 1.68"/><path d="M5 13a10 10 0 0 1 5.24-2.76"/><path d="m2 2 20 20"/>',
  sparkles: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/>',
  chart: '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  building: '<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/><path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" x2="15.42" y1="13.51" y2="17.49"/><line x1="15.41" x2="8.59" y1="6.51" y2="10.49"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
  contrast: '<circle cx="12" cy="12" r="10"/><path d="M12 18a6 6 0 0 0 0-12v12z"/>',
  wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  map: '<polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" x2="9" y1="3" y2="18"/><line x1="15" x2="15" y1="6" y2="21"/>',
  list: '<line x1="8" x2="21" y1="6" y2="6"/><line x1="8" x2="21" y1="12" y2="12"/><line x1="8" x2="21" y1="18" y2="18"/><line x1="3" x2="3.01" y1="6" y2="6"/><line x1="3" x2="3.01" y1="12" y2="12"/><line x1="3" x2="3.01" y1="18" y2="18"/>',
  handshake: '<path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2"/><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"/><path d="M3 4h8"/>',
};

export function icon(name, cls = '') {
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

export const LOGO = `<span class="brand-mark"><svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="13" fill="#16A34A"/><path d="M0 34 C14 28 30 40 48 30 V35 A13 13 0 0 1 35 48 H13 A13 13 0 0 1 0 35 Z" fill="#86EFAC"/><circle cx="18" cy="16" r="5.2" fill="#fff"/><circle cx="31" cy="18.5" r="4.4" fill="#DCFCE7"/><path d="M8.5 34.5c0-6.4 4.3-10.6 9.5-10.6s9.5 4.2 9.5 10.6" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/><path d="M23.5 35c.6-5.2 3.8-8.4 7.5-8.4 4.1 0 7.5 3.4 7.5 8.4" fill="none" stroke="#DCFCE7" stroke-width="3" stroke-linecap="round"/></svg></span>`;

// ---------------------------------------------------------------------------
// Catálogos (espejo de las constantes de la API)
// ---------------------------------------------------------------------------
export const TYPES = {
  taller: { label: 'Sesión de taller', icon: 'wrench', hint: 'Seguimiento in situ en el taller (jueves)' },
  acogida: { label: 'Entrevista / acogida', icon: 'message', hint: 'Acogida, entrevista o pacto' },
  bae: { label: 'Búsqueda de empleo', icon: 'search', hint: 'CV, entrevistas, autocandidaturas' },
  empresa: { label: 'Apoyo en empresa', icon: 'building', hint: 'Acompañamiento en el puesto' },
};
export const WORKSHOPS = {
  almacen: 'Almacén',
  restaurante: 'Restaurante / Bar',
  carpinteria: 'Carpintería',
  fabricacion: 'Fabricación',
};
export const PROGRAMS = { 'IFC+21': 'IFC+21', CFGB: 'CFGB' };
export const ROLE_LABELS = {
  admin: 'Docente / Administración',
  worker: 'Preparador/a laboral',
  support: 'Apoyo natural / Docente de taller',
  user: 'Persona usuaria',
};
export const SUPPORTS = {
  modelado: 'Modelado',
  encadenamiento: 'Encadenamiento',
  instruccion_verbal: 'Instrucción verbal',
  pictogramas_qr: 'Pictogramas QR',
  agendas_visuales: 'Agendas visuales DUA',
};
export const INDICATORS = {
  puntualidad: 'Puntualidad',
  asistencia: 'Asistencia',
  uniforme_epis: 'Uniforme / EPIs',
  herramientas_orden: 'Cuidado de herramientas y orden',
};
export const INDICATOR_VALUES = {
  si: { label: 'Sí', variant: 'green' },
  parcial: { label: 'A medias', variant: 'amber' },
  no: { label: 'No', variant: 'red' },
};
export const AUTONOMY = {
  1: { label: 'En desarrollo (apoyo total)', easy: 'Necesito ayuda', variant: 'red' },
  2: { label: 'Apoyo puntual', easy: 'Necesito un poco de ayuda', variant: 'amber' },
  3: { label: 'Autónomo/a con supervisión', easy: 'Lo hago casi solo/a', variant: 'blue' },
  4: { label: 'Plenamente autónomo/a', easy: '¡Lo hago solo/a!', variant: 'green' },
};
export const IPI_STATUS = {
  borrador: { label: 'Borrador', variant: 'gray' },
  enviado: { label: 'Pendiente de validar', variant: 'amber' },
  validado: { label: 'Validado', variant: 'green' },
  devuelto: { label: 'Devuelto para revisar', variant: 'red' },
};
export const PHASE_STATUS = {
  pendiente: { label: 'Pendiente', variant: 'gray' },
  en_curso: { label: 'En curso', variant: 'blue' },
  conseguido: { label: 'Conseguido', variant: 'green' },
};
export const COMPANY_STATUS = {
  en_espera: { label: 'En espera', variant: 'gray' },
  contactada: { label: 'Contactada', variant: 'blue' },
  propuesta: { label: 'Propuesta presentada', variant: 'violet' },
  colabora: { label: 'Colabora', variant: 'green' },
  no_colabora: { label: 'No colabora', variant: 'red' },
};
export const ENTITY_TYPES = {
  ordinaria: 'Empresa ordinaria',
  cee: 'Centro Especial de Empleo',
  insercion: 'Empresa de Inserción',
  ong: 'ONG',
};
export const CONTACT_KINDS = { visita: 'Visita', llamada: 'Llamada', correo: 'Correo', reunion: 'Reunión' };
export const REFERRAL_STATUS = {
  abierta: { label: 'En curso', variant: 'amber' },
  cerrada: { label: 'Finalizada', variant: 'green' },
};
export const ACHIEVEMENT = {
  1: { label: 'No conseguido', variant: 'red' },
  2: { label: 'En proceso', variant: 'amber' },
  3: { label: 'Conseguido', variant: 'green' },
  4: { label: 'Superado', variant: 'teal' },
};
export const AREAS = {
  autonomia: 'Autonomía personal',
  comunicacion: 'Comunicación',
  social: 'Habilidades sociales',
  ocio: 'Ocio y tiempo libre',
  academico: 'Académico',
  conductual: 'Conductual',
};
export const OBJ_STATUS = {
  pendiente: { label: 'Pendiente', variant: 'gray' },
  en_curso: { label: 'En curso', variant: 'blue' },
  conseguido: { label: 'Conseguido', variant: 'green' },
  no_conseguido: { label: 'No conseguido', variant: 'red' },
};
export const ANN_CATEGORIES = {
  noticia: { label: 'Noticia', variant: 'blue', icon: 'megaphone' },
  recordatorio: { label: 'Recordatorio', variant: 'teal', icon: 'clock' },
  protocolo: { label: 'Cambio de protocolo', variant: 'violet', icon: 'shield' },
  urgente: { label: 'Urgente', variant: 'red', icon: 'alert' },
};
export const INC_SEVERITY = {
  baja: { label: 'Baja', variant: 'gray' },
  media: { label: 'Media', variant: 'amber' },
  alta: { label: 'Alta', variant: 'red' },
  critica: { label: 'Crítica', variant: 'solid-red' },
};
export const INC_CATEGORY = {
  conducta: 'Conducta',
  salud: 'Salud',
  accidente: 'Accidente / caída',
  convivencia: 'Convivencia',
  perdida: 'Pérdida / desorientación',
  material: 'Material / instalaciones',
  otra: 'Otra',
};
export const INC_STATUS = {
  abierta: { label: 'Abierta', variant: 'red' },
  en_revision: { label: 'En revisión', variant: 'amber' },
  cerrada: { label: 'Cerrada', variant: 'green' },
};
export const SHIFT_STATUS = {
  working: 'Trabajando',
  paused: 'En pausa',
  offline: 'Fuera de turno',
  closed: 'Cerrada',
};
export const LEVEL_NAMES = ['Insuficiente', 'Básico', 'Competente', 'Excelente'];
export const RUBRIC = [
  {
    key: 'objectivity', label: 'Objetividad y rigor descriptivo',
    hint: 'Describe hechos observables, sin juicios de valor.',
    levels: ['Predominan opiniones; los hechos no quedan claros', 'Mezcla hechos y opiniones', 'Mayoritariamente objetiva y concreta', 'Precisa, objetiva y con datos observables'],
  },
  {
    key: 'relevance', label: 'Adecuación de la intervención',
    hint: 'Pertinente a las necesidades de la persona usuaria y al objetivo.',
    levels: ['No se ajusta a necesidades ni objetivos', 'Relación débil con el objetivo', 'Adecuada a necesidades y objetivo', 'Muy ajustada y con decisiones justificadas'],
  },
  {
    key: 'language', label: 'Lenguaje profesional y confidencialidad',
    hint: 'Terminología técnica, trato respetuoso y protección de datos.',
    levels: ['Lenguaje coloquial o poco respetuoso', 'Algún término inadecuado', 'Profesional y respetuoso', 'Técnico, preciso y cuida la confidencialidad'],
  },
  {
    key: 'completeness', label: 'Registro completo y reflexión',
    hint: 'Contexto, actuación, respuesta de la persona usuaria y propuesta de mejora.',
    levels: ['Faltan elementos esenciales', 'Registro incompleto', 'Completo y con valoración', 'Completo, reflexivo y con propuestas de mejora'],
  },
];

// ---------------------------------------------------------------------------
// Fechas y formatos
// ---------------------------------------------------------------------------
export function parseDate(v) {
  if (!v) return null;
  if (v instanceof Date) return v;
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date(s.replace(' ', 'T'));
}

export function isoDate(d = new Date()) {
  const x = parseDate(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

export function addDays(iso, n) {
  const d = parseDate(iso);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

export function weekStart(iso = isoDate()) {
  const d = parseDate(iso);
  const day = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - day);
  return isoDate(d);
}

export function localDateTimeValue(d = new Date()) {
  return `${isoDate(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const dfLong = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const dfShort = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });
const dfWeekShort = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const dfFull = new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
const tf = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });

export const fmt = {
  dateLong: (v) => (v ? cap(dfLong.format(parseDate(v))) : '—'),
  dateShort: (v) => (v ? dfShort.format(parseDate(v)) : '—'),
  dateWeek: (v) => (v ? cap(dfWeekShort.format(parseDate(v))) : '—'),
  date: (v) => (v ? dfFull.format(parseDate(v)) : '—'),
  time: (v) => (v ? tf.format(parseDate(v)) : '—'),
  dateTime: (v) => (v ? `${dfFull.format(parseDate(v))} · ${tf.format(parseDate(v))}` : '—'),
  relative(v) {
    if (!v) return 'nunca';
    const diff = (Date.now() - parseDate(v).getTime()) / 1000;
    if (diff < 45) return 'ahora mismo';
    if (diff < 3600) return `hace ${Math.round(diff / 60)} min`;
    if (diff < 86400) return `hace ${Math.round(diff / 3600)} h`;
    if (diff < 86400 * 7) {
      const d = Math.round(diff / 86400);
      return d === 1 ? 'ayer' : `hace ${d} días`;
    }
    return dfFull.format(parseDate(v));
  },
  duration(sec) {
    const s = Math.max(0, Math.round(sec || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
  },
  clock(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, '0')).join(':');
  },
  hours: (sec) => `${(Math.max(0, sec || 0) / 3600).toLocaleString('es-ES', { maximumFractionDigits: 1 })} h`,
  score: (n) => (n == null ? '—' : Number(n).toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 2 })),
  age(birth) {
    if (!birth) return null;
    const b = parseDate(birth);
    const now = new Date();
    let a = now.getFullYear() - b.getFullYear();
    if (now < new Date(now.getFullYear(), b.getMonth(), b.getDate())) a--;
    return a;
  },
  weekRange(startIso) {
    const s = parseDate(startIso);
    const e = parseDate(addDays(startIso, 6));
    const sameMonth = s.getMonth() === e.getMonth();
    const startTxt = sameMonth ? s.getDate() : dfShort.format(s);
    return `${startTxt} – ${dfShort.format(e)} ${e.getFullYear()}`;
  },
};

export function scoreClass(score) {
  if (score >= 8.5) return 'score-top';
  if (score >= 6.5) return 'score-good';
  if (score >= 5) return 'score-ok';
  return 'score-low';
}

// ---------------------------------------------------------------------------
// Fragmentos de HTML
// ---------------------------------------------------------------------------
export const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((p) => p[0] || '').join('').toUpperCase();

// Cada persona tiene siempre el mismo animal (según su nombre): más fácil de
// reconocer de un vistazo en una tablet compartida que unas iniciales.
const AVATAR_ANIMALS = ['🐶', '🐱', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮', '🐷', '🐸', '🐵', '🐰', '🐹', '🐭', '🦄', '🐔', '🐧', '🦉', '🐢', '🐺', '🦝', '🐹', '🦒'];
function avatarAnimal(name = '') {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_ANIMALS[h % AVATAR_ANIMALS.length];
}

export const avatar = (name, color = '#1463B3', size = '', extra = '') =>
  `<span class="avatar ${size}" style="--av:${esc(color || '#1463B3')}" title="${esc(name)}" aria-hidden="true">${avatarAnimal(name)}${extra}</span>`;

export function avatarStack(members = [], max = 4) {
  const shown = members.slice(0, max).map((m) => avatar(m.name, m.color, 'sm')).join('');
  const more = members.length > max ? `<span class="avatar sm more">+${members.length - max}</span>` : '';
  return `<span class="avatar-stack">${shown}${more}</span>`;
}

export const badge = (text, variant = 'gray', ic = '') => `<span class="badge badge-${variant}">${ic ? icon(ic) : ''}${esc(text)}</span>`;

export function typeChip(type) {
  const t = TYPES[type] || { label: type, icon: 'book' };
  return `<span class="type-chip type-${esc(type)}">${icon(t.icon)}${esc(t.label)}</span>`;
}

export function progressBar(value, { label = true } = {}) {
  const v = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  const bar = `<div class="progress ${v >= 100 ? 'done' : ''}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}"><span style="width:${v}%"></span></div>`;
  return label ? `<div class="progress-row">${bar}<strong>${v}%</strong></div>` : bar;
}

export function statusPill(status) {
  return `<span class="status-pill status-${esc(status)}"><i></i>${esc(SHIFT_STATUS[status] || status)}</span>`;
}

export function emptyState({ icon: ic = 'info', title = '', text = '', action = '' } = {}) {
  return `<div class="empty"><div class="empty-icon">${icon(ic)}</div>${title ? `<h4>${esc(title)}</h4>` : ''}${text ? `<p>${esc(text)}</p>` : ''}${action}</div>`;
}

export function skeleton(blocks = [120, 80, 80]) {
  return `<div class="view-loading">${blocks.map((h) => `<div class="skeleton" style="height:${h}px"></div>`).join('')}</div>`;
}

export function options(map, selected = '', { empty = null } = {}) {
  const entries = Array.isArray(map) ? map : Object.entries(map).map(([value, v]) => [value, typeof v === 'string' ? v : v.label]);
  return (empty !== null ? `<option value="">${esc(empty)}</option>` : '')
    + entries.map(([value, label]) => `<option value="${esc(value)}" ${String(value) === String(selected ?? '') ? 'selected' : ''}>${esc(label)}</option>`).join('');
}

/** Convierte teléfonos del texto en enlaces tel:, sobre texto ya escapado. */
export function linkifyPhones(text) {
  return nl2br(text).replace(/(\+?\d[\d\s.-]{7,}\d)/g, (m) => `<a href="tel:${m.replace(/[^\d+]/g, '')}">${m}</a>`);
}

// ---------------------------------------------------------------------------
// Avisos, modales y confirmaciones
// ---------------------------------------------------------------------------
export function toast(message, type = 'info', { ms = 4000, action } = {}) {
  const host = document.getElementById('toasts');
  if (!host) return;
  const ic = { success: 'check', error: 'alert', warning: 'alert', info: 'info' }[type] || 'info';
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.innerHTML = `${icon(ic)}<span>${esc(message)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
  const remove = () => { el.classList.remove('show'); setTimeout(() => el.remove(), 250); };
  if (action) el.querySelector('button').addEventListener('click', () => { action.onClick(); remove(); });
  host.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  if (ms) setTimeout(remove, ms);
  return remove;
}

let openModals = 0;

/**
 * backdrop: pulsar fuera cierra (desactívalo en formularios para no perder datos).
 * closable: muestra la X y permite Escape (desactívalo solo en pasos obligatorios).
 */
export function modal({ title = '', body = '', actions = [], size = 'md', className = '', onClose, backdrop = true, closable = true, headHTML = '' } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `
    <div class="modal modal-${size} ${className}" role="dialog" aria-modal="true" aria-label="${esc(title)}" tabindex="-1">
      <header class="modal-head">${headHTML || `<h2>${esc(title)}</h2>`}<button type="button" class="btn-icon" data-close aria-label="Cerrar">${icon('x')}</button></header>
      <div class="modal-body"></div>
      ${actions.length ? '<footer class="modal-foot"></footer>' : ''}
    </div>`;
  const dialog = wrap.firstElementChild;
  const bodyEl = wrap.querySelector('.modal-body');
  if (typeof body === 'string') bodyEl.innerHTML = body;
  else if (body) bodyEl.appendChild(body);

  let closed = false;
  const prevFocus = document.activeElement;
  const close = (result) => {
    if (closed) return;
    closed = true;
    wrap.classList.remove('open');
    document.removeEventListener('keydown', onKey);
    openModals = Math.max(0, openModals - 1);
    if (!openModals) document.body.classList.remove('no-scroll');
    setTimeout(() => wrap.remove(), 220);
    prevFocus?.focus?.({ preventScroll: true });
    onClose?.(result);
  };
  const onKey = (e) => {
    if (e.key === 'Escape' && closable && wrap === [...document.querySelectorAll('.modal-backdrop')].pop()) close();
  };

  const foot = wrap.querySelector('.modal-foot');
  const buttons = actions.map((a) => {
    const b = document.createElement('button');
    b.type = a.submit ? 'submit' : 'button';
    b.className = `btn btn-${a.variant || 'secondary'}`;
    b.innerHTML = a.icon ? `${icon(a.icon)}${esc(a.label)}` : esc(a.label);
    if (a.form) b.setAttribute('form', a.form);
    if (!a.submit) {
      b.addEventListener('click', () => (a.onClick ? busy(b, () => a.onClick({ close, body: bodyEl, button: b })) : close()));
    }
    foot.appendChild(b);
    return b;
  });

  wrap.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]') || (backdrop && closable && e.target === wrap)) close();
  });
  if (!closable) wrap.querySelector('[data-close]').hidden = true;
  document.addEventListener('keydown', onKey);
  document.body.appendChild(wrap);
  openModals++;
  document.body.classList.add('no-scroll');
  requestAnimationFrame(() => wrap.classList.add('open'));
  setTimeout(() => (bodyEl.querySelector('[autofocus]') || dialog).focus({ preventScroll: true }), 60);
  return { el: wrap, body: bodyEl, close, buttons };
}

export function confirmDialog({ title = '¿Confirmar?', message = '', confirmLabel = 'Confirmar', danger = false } = {}) {
  return new Promise((resolve) => {
    let ok = false;
    modal({
      title,
      size: 'sm',
      body: `<p class="confirm-text">${esc(message)}</p>`,
      actions: [
        { label: 'Cancelar' },
        { label: confirmLabel, variant: danger ? 'danger' : 'primary', onClick: ({ close }) => { ok = true; close(); } },
      ],
      onClose: () => resolve(ok),
    });
  });
}

/** Ejecuta fn mostrando el botón ocupado; los errores se muestran como aviso. */
export async function busy(btn, fn) {
  if (btn?.disabled) return undefined;
  if (btn) { btn.disabled = true; btn.classList.add('is-busy'); }
  try {
    return await fn();
  } catch (e) {
    toast(e?.message || 'Ha ocurrido un error inesperado.', 'error');
    return undefined;
  } finally {
    if (btn) { btn.disabled = false; btn.classList.remove('is-busy'); }
  }
}

export function formValues(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled || el.type === 'file') continue;
    if (el.type === 'checkbox') {
      if (el.name.endsWith('[]')) {
        const k = el.name.slice(0, -2);
        out[k] = out[k] || [];
        if (el.checked) out[k].push(el.value);
      } else {
        out[el.name] = el.checked;
      }
    } else if (el.type === 'radio') {
      if (el.checked) out[el.name] = el.value;
      else if (!(el.name in out)) out[el.name] = '';
    } else {
      out[el.name] = el.value;
    }
  }
  return out;
}

export function showFormError(form, message) {
  const box = form.querySelector('.form-error');
  if (!box) { toast(message, 'error'); return; }
  box.textContent = message;
  box.hidden = !message;
  if (message) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/** Pestañas accesibles dentro de un contenedor con [role=tab] y [role=tabpanel]. */
export function bindTabs(container) {
  const tabs = $$('[role=tab]', container);
  const select = (tab) => {
    tabs.forEach((t) => {
      const on = t === tab;
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', on);
      const panel = container.querySelector(`#${t.getAttribute('aria-controls')}`);
      if (panel) panel.hidden = !on;
    });
  };
  tabs.forEach((t) => t.addEventListener('click', () => select(t)));
  if (tabs[0]) select(tabs.find((t) => t.classList.contains('active')) || tabs[0]);
}

/** Sondeo que se detiene con la pestaña oculta y refresca al volver. */
export function poll(fn, ms) {
  let timer;
  let stopped = false;
  let running = false;
  const run = async () => {
    if (stopped || running) return;
    running = true;
    try { await fn(); } catch { /* el siguiente ciclo lo reintenta */ }
    running = false;
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (!document.hidden) await run();
      if (!stopped) schedule();
    }, ms);
  };
  const onVisible = () => { if (!document.hidden && !stopped) { run(); schedule(); } };
  document.addEventListener('visibilitychange', onVisible);
  schedule();
  return () => { stopped = true; clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); };
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copiado al portapapeles', 'success', { ms: 2000 });
  } catch {
    toast('No se ha podido copiar automáticamente. Selecciona el texto y cópialo.', 'warning');
  }
}

/** Reduce fotos del móvil antes de subirlas (máx. 1600 px, JPEG). */
export async function compressImage(file, max = 1600, quality = 0.82) {
  if (!file || !file.type.startsWith('image/')) return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 900000 && /jpe?g|png|webp/.test(file.type)) { bmp.close?.(); return file; }
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close?.();
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', quality));
    return blob ? new File([blob], 'registro.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}

export function downloadUrl(url) {
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  a.download = '';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
