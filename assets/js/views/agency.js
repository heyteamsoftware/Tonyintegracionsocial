// Expediente de la persona usuaria (Agencia ALMA-Talent): ficha y perfil
// (Módulo 1), entrevista diagnóstica (Módulo 2), Plan de Acción / IPI con firma
// y derivaciones (Módulo 3) y cuaderno de campo por persona (Módulo 5).
import { get, post, session } from '../api.js?v=3';
import {
  esc, nl2br, icon, badge, avatar, typeChip, progressBar, emptyState, skeleton, excerpt, options, linkifyPhones,
  modal, toast, confirmDialog, busy, formValues, showFormError, fmt, isoDate,
  AREAS, OBJ_STATUS, WORKSHOPS, PROGRAMS, IPI_STATUS, PHASE_STATUS, REFERRAL_STATUS, AUTONOMY, TYPES,
} from '../ui.js?v=3';
import {
  openSOS, openInterventionDetail, bindEntryClicks, interventionCard, hasText, textBlock,
  reportHeader, REPORT_FOOT, printDocument, indicatorsHTML, supportsText, feedbackListHTML,
} from './shared.js?v=3';

// ---------------------------------------------------------------------------
// Formularios estructurados: una misma definición sirve para editar,
// leer los valores y mostrarlos en modo lectura o en PDF.
// ---------------------------------------------------------------------------

const YESNO = [['si', 'Sí'], ['no', 'No']];
let seq = 0;
const nextId = () => `af${++seq}`;
const pick = (opts, v) => (opts.find(([k]) => String(k) === String(v)) || [])[1] ?? v;
const isEmpty = (v) => v == null || v === '' || (Array.isArray(v) && !v.length)
  || (typeof v === 'object' && !Array.isArray(v) && Object.values(v).every(isEmpty));

function fieldHTML(f, value, path) {
  const id = nextId();
  const label = `<label for="${id}">${esc(f.label)}${f.req ? ' <span class="req">*</span>' : ''}</label>`;
  const hint = f.hint ? `<span class="hint">${esc(f.hint)}</span>` : '';
  const cls = `field${f.full || ['textarea', 'checks', 'rows', 'matrix', 'likert'].includes(f.type) ? ' field-full' : ''}`;
  const v = value ?? '';
  switch (f.type) {
    case 'textarea':
      return `<div class="${cls}">${label}<textarea id="${id}" data-path="${path}" rows="${f.rows || 3}" maxlength="4000" placeholder="${esc(f.ph || '')}">${esc(v)}</textarea>${hint}</div>`;
    case 'select':
      return `<div class="${cls}">${label}<select id="${id}" data-path="${path}">${options(f.options, v, { empty: '— Selecciona —' })}</select>${hint}</div>`;
    case 'radio':
      return `<div class="${cls}"><span class="field-label">${esc(f.label)}</span><div class="seg seg-wrap" role="radiogroup" aria-label="${esc(f.label)}">
        ${f.options.map(([k, l]) => `<label><input type="radio" name="${id}" data-path="${path}" value="${esc(k)}" ${String(v) === String(k) ? 'checked' : ''}>${esc(l)}</label>`).join('')}
      </div>${hint}</div>`;
    case 'checks': {
      const list = Array.isArray(v) ? v.map(String) : [];
      return `<div class="${cls}"><span class="field-label">${esc(f.label)}</span><div class="check-grid">
        ${f.options.map(([k, l]) => `<label class="check"><input type="checkbox" data-path="${path}" data-multi value="${esc(k)}" ${list.includes(String(k)) ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}
      </div>${hint}</div>`;
    }
    case 'likert': {
      const o = v && typeof v === 'object' ? v : {};
      return `<div class="${cls} likert">
        <span class="field-label">${esc(f.label)}</span>
        <div class="seg" role="radiogroup" aria-label="${esc(f.label)}">
          ${[1, 2, 3, 4].map((n) => `<label><input type="radio" name="${id}" data-path="${path}.score" data-num value="${n}" ${Number(o.score) === n ? 'checked' : ''}>${n}</label>`).join('')}
        </div>
        <textarea data-path="${path}.note" rows="2" maxlength="4000" aria-label="Explicación: ${esc(f.label)}" placeholder="Texto explicativo…">${esc(o.note || '')}</textarea>
      </div>`;
    }
    case 'matrix': {
      const o = v && typeof v === 'object' ? v : {};
      return `<div class="${cls}"><span class="field-label">${esc(f.label)}</span>
        <div class="matrix">
          <div class="matrix-row matrix-head"><span>Medio</span><span>¿Lo usa?</span><span>Resultados</span></div>
          ${f.rowsDef.map(([k, l]) => {
            const r = o[k] || {};
            const rid = nextId();
            return `<div class="matrix-row">
              <span>${esc(l)}</span>
              <div class="seg seg-sm">${YESNO.map(([yk, yl]) => `<label><input type="radio" name="${rid}" data-path="${path}.${k}.used" value="${yk}" ${r.used === yk ? 'checked' : ''}>${yl}</label>`).join('')}</div>
              <input class="input" data-path="${path}.${k}.result" value="${esc(r.result || '')}" maxlength="400" aria-label="Resultados: ${esc(l)}">
            </div>`;
          }).join('')}
        </div></div>`;
    }
    case 'rows': {
      const list = Array.isArray(v) ? v : [];
      return `<div class="${cls}"><span class="field-label">${esc(f.label)}</span>
        <div class="rows-editor" data-rows="${path}">
          <div data-rows-list>${list.map((r) => rowItemHTML(f, r)).join('')}</div>
          <button type="button" class="btn btn-ghost btn-sm" data-row-add>${icon('plus')} ${esc(f.add || 'Añadir')}</button>
        </div>${hint}</div>`;
    }
    default:
      return `<div class="${cls}">${label}<input id="${id}" class="input" type="${f.type || 'text'}" data-path="${path}" value="${esc(v)}" ${f.type === 'number' ? `inputmode="decimal" ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''}` : 'maxlength="400"'} placeholder="${esc(f.ph || '')}">${hint}</div>`;
  }
}

function rowItemHTML(f, r = {}) {
  return `<div class="row-item" data-row>
    ${f.cols.map((c) => `<div class="field"><label>${esc(c.label)}</label>${c.type === 'select'
      ? `<select data-col="${c.k}">${options(c.options, r[c.k] ?? '', { empty: '—' })}</select>`
      : `<input class="input" type="${c.type || 'text'}" data-col="${c.k}" value="${esc(r[c.k] ?? '')}" maxlength="400">`}</div>`).join('')}
    <button type="button" class="btn-icon" data-row-del aria-label="Quitar fila">${icon('trash')}</button>
  </div>`;
}

export function sectionHTML(section, data = {}) {
  const d = data[section.k] || {};
  return `
    <fieldset class="form-grid form-cols" data-section="${section.k}">
      <legend class="fieldset-title">${icon(section.icon)} ${esc(section.title)}${section.sensitive ? ` ${badge('Dato protegido', 'violet', 'lock')}` : ''}</legend>
      ${section.hint ? `<p class="small muted field-full">${esc(section.hint)}</p>` : ''}
      ${section.fields.map((f) => fieldHTML(f, d[f.k], `${section.k}.${f.k}`)).join('')}
    </fieldset>`;
}

/** Enlaza añadir/quitar filas de los editores repetibles dentro de root. */
export function bindSections(root, sections) {
  root.addEventListener('click', (e) => {
    const add = e.target.closest('[data-row-add]');
    if (add) {
      const box = add.closest('[data-rows]');
      const [sk, fk] = box.dataset.rows.split('.');
      const f = sections.find((s) => s.k === sk)?.fields.find((x) => x.k === fk);
      if (!f) return;
      box.querySelector('[data-rows-list]').insertAdjacentHTML('beforeend', rowItemHTML(f));
      return;
    }
    const del = e.target.closest('[data-row-del]');
    if (del) del.closest('[data-row]').remove();
  });
}

function setPath(obj, path, value) {
  const keys = path.split('.');
  let o = obj;
  keys.slice(0, -1).forEach((k) => { o[k] = o[k] && typeof o[k] === 'object' ? o[k] : {}; o = o[k]; });
  o[keys[keys.length - 1]] = value;
}

/** Lee todos los [data-path] y editores de filas de root como objeto anidado. */
export function readSections(root) {
  const out = {};
  root.querySelectorAll('[data-path]').forEach((el) => {
    const path = el.dataset.path;
    if (el.type === 'radio') {
      if (el.checked) setPath(out, path, el.hasAttribute('data-num') ? Number(el.value) : el.value);
    } else if (el.type === 'checkbox' && el.hasAttribute('data-multi')) {
      const keys = path.split('.');
      let cur = out;
      keys.forEach((k) => { cur = cur?.[k]; });
      const list = Array.isArray(cur) ? cur : [];
      if (el.checked) list.push(el.value);
      setPath(out, path, list);
    } else {
      setPath(out, path, el.value.trim());
    }
  });
  root.querySelectorAll('[data-rows]').forEach((box) => {
    const list = [...box.querySelectorAll('[data-row]')].map((row) => {
      const r = {};
      row.querySelectorAll('[data-col]').forEach((el) => { r[el.dataset.col] = el.value.trim(); });
      return r;
    }).filter((r) => Object.values(r).some(Boolean));
    setPath(out, box.dataset.rows, list);
  });
  return out;
}

function valueText(f, v) {
  if (isEmpty(v)) return '';
  switch (f.type) {
    case 'select':
    case 'radio': return esc(pick(f.options, v));
    case 'checks': return esc(v.map((k) => pick(f.options, k)).join(', '));
    case 'date': return fmt.date(v);
    case 'textarea': return nl2br(v);
    case 'likert': return `${v.score ? `<strong>${v.score}/4</strong>` : ''}${v.note ? ` · ${nl2br(v.note)}` : ''}`;
    case 'matrix':
      return `<table class="mini-table"><tbody>${f.rowsDef.filter(([k]) => v[k] && !isEmpty(v[k])).map(([k, l]) => `<tr><td>${esc(l)}</td><td>${esc(pick(YESNO, v[k].used) || '—')}</td><td>${esc(v[k].result || '')}</td></tr>`).join('')}</tbody></table>`;
    case 'rows':
      return `<table class="mini-table"><thead><tr>${f.cols.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${v.map((r) => `<tr>${f.cols.map((c) => `<td>${esc(c.type === 'select' ? pick(c.options, r[c.k]) : c.type === 'date' && r[c.k] ? fmt.date(r[c.k]) : (r[c.k] || ''))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    default: return esc(v);
  }
}

/** Vista de lectura de una sección (también se usa en los PDF). */
export function sectionView(section, data = {}, { compact = false } = {}) {
  const d = data[section.k] || {};
  const items = section.fields.filter((f) => !isEmpty(d[f.k]));
  return `
    <div class="info-block">
      <h4>${icon(section.icon)} ${esc(section.title)}</h4>
      ${items.length
        ? `<dl class="kv kv-wide">${items.map((f) => `<div class="${['textarea', 'rows', 'matrix', 'likert'].includes(f.type) ? 'kv-full' : ''}"><dt>${esc(f.label)}</dt><dd>${valueText(f, d[f.k])}</dd></div>`).join('')}</dl>`
        : `<p class="prose prose-empty">${compact ? '—' : 'Sin datos registrados.'}</p>`}
    </div>`;
}

// ---------------------------------------------------------------------------
// Definiciones de la especificación
// ---------------------------------------------------------------------------

export const PROFILE_SECTIONS = [
  {
    k: 'personal', title: '1. Datos personales y demográficos', icon: 'user', sensitive: true,
    fields: [
      { k: 'full_name', label: 'Nombre completo' },
      { k: 'nif', label: 'NIF / NIE' },
      { k: 'address', label: 'Dirección postal', full: true },
      { k: 'phone', label: 'Teléfono principal', type: 'tel' },
      { k: 'email', label: 'Correo electrónico', type: 'email' },
      { k: 'civil_status', label: 'Estado civil', type: 'select', options: [['soltero', 'Soltero/a'], ['pareja', 'Casado/a o pareja de hecho'], ['separado', 'Separado/a o divorciado/a'], ['viudo', 'Viudo/a']] },
      { k: 'dependents', label: 'Personas a su cargo', ph: 'Ej.: ninguna, una hija…' },
    ],
  },
  {
    k: 'emergency', title: '2. Datos de emergencia y red social', icon: 'phone', sensitive: true,
    fields: [
      { k: 'contact_name', label: 'Persona de contacto de referencia' },
      { k: 'contact_relation', label: 'Parentesco' },
      { k: 'contact_phone', label: 'Teléfono', type: 'tel' },
      { k: 'contact_address', label: 'Dirección' },
      { k: 'social_worker', label: 'Trabajador/a social de referencia (si procede)', full: true, ph: 'Nombre, centro y teléfono' },
    ],
  },
  {
    k: 'health', title: '3. Estado de salud y discapacidad', icon: 'heart', sensitive: true,
    fields: [
      { k: 'certificate', label: 'Certificado de discapacidad', type: 'radio', options: YESNO },
      { k: 'degree', label: 'Grado (%)', type: 'number', min: 0, max: 100 },
      { k: 'types', label: 'Calificación / tipo', type: 'checks', options: [['intelectual', 'Intelectual'], ['fisica', 'Física'], ['sensorial', 'Sensorial'], ['mental', 'Mental']] },
      { k: 'job_impact', label: 'Impacto sobre el puesto de trabajo', type: 'textarea' },
      { k: 'technical_aids', label: 'Ayudas técnicas necesarias', type: 'textarea', rows: 2 },
      { k: 'appointments', label: 'Citas y medicación que afectan al horario', type: 'textarea', rows: 2 },
      { k: 'saac', label: 'Apoyos de comunicación (SAAC)', type: 'textarea', rows: 2 },
    ],
  },
  {
    k: 'benefits', title: '4. Prestaciones económicas', icon: 'file', sensitive: true,
    fields: [
      {
        k: 'items', label: 'Pensiones o subsidios que percibe', type: 'rows', add: 'Añadir prestación',
        cols: [
          { k: 'type', label: 'Tipo' },
          { k: 'amount', label: 'Cantidad (€)', type: 'number' },
          { k: 'frequency', label: 'Frecuencia', type: 'select', options: [['mensual', 'Mensual'], ['anual', 'Anual'], ['unico', 'Pago único']] },
        ],
      },
      { k: 'relevance', label: 'Relevancia para incompatibilidades laborales o incentivos a la contratación', type: 'textarea', rows: 2 },
    ],
  },
  {
    k: 'education', title: '5. Estudios y formación', icon: 'cap',
    fields: [
      { k: 'basic', label: 'Estudios académicos básicos', type: 'checks', options: [['eso', 'Certificado ESO'], ['escolaridad', 'Certificado de Escolaridad'], ['fpb', 'Formación Profesional Básica'], ['cp', 'Certificados de Profesionalidad']] },
      { k: 'complementary', label: 'Formación complementaria', type: 'checks', options: [['carnet_b', 'Carnet de conducir B'], ['carnet_c', 'Carnet de conducir C'], ['carretilla', 'Carretilla'], ['manipulador', 'Manipulación de alimentos'], ['idiomas', 'Idiomas']] },
      { k: 'notes', label: 'Detalle (idiomas, otros cursos…)', type: 'textarea', rows: 2 },
    ],
  },
  {
    k: 'work', title: '6. Historia laboral previa', icon: 'briefcase',
    fields: [
      {
        k: 'items', label: 'Experiencias laborales anteriores', type: 'rows', add: 'Añadir experiencia',
        cols: [
          { k: 'company', label: 'Empresa' },
          { k: 'tasks', label: 'Puesto / tareas' },
          { k: 'start', label: 'Inicio', type: 'date' },
          { k: 'end', label: 'Fin', type: 'date' },
          { k: 'reason', label: 'Causa de cese' },
          { k: 'reference', label: 'Contacto para referencias' },
        ],
      },
    ],
  },
  {
    k: 'hobbies', title: '7. Aficiones e intereses', icon: 'sparkles',
    fields: [{ k: 'hobbies', label: 'Hobbies, ocio, deporte o actividades comunitarias', type: 'textarea', hint: 'Ayudan a identificar fortalezas no formales.' }],
  },
];

export const INTERVIEW_SECTIONS = [
  {
    k: 'availability', title: '1. Disponibilidad laboral', icon: 'calendar',
    fields: [
      { k: 'schedule', label: 'Jornada', type: 'checks', options: [['indiferente', 'Indiferente'], ['partida', 'Partida'], ['intensiva_m', 'Intensiva de mañana'], ['intensiva_t', 'Intensiva de tarde'], ['intensiva_n', 'Intensiva de noche'], ['fines_semana', 'Fines de semana'], ['parcial', 'Parcial']] },
      { k: 'start', label: 'Incorporación', type: 'radio', options: [['inmediata', 'Inmediata'], ['preaviso', 'Con preaviso']] },
      { k: 'geo', label: 'Disponibilidad geográfica', type: 'select', options: [['municipio', 'Municipio'], ['comarca', 'Comarca'], ['provincia', 'Provincia']] },
      { k: 'vehicle', label: 'Vehículo', type: 'select', options: [['no', 'Sin vehículo'], ['propio', 'Vehículo propio'], ['empresa', 'Acepta vehículo de empresa']] },
      { k: 'min_salary', label: 'Salario mínimo aceptable (€/mes)', type: 'number', min: 0 },
    ],
  },
  {
    k: 'interests', title: '2. Intereses y valores', icon: 'sparkles',
    fields: [
      { k: 'activities', label: 'Tipos de actividades preferidas', type: 'textarea' },
      { k: 'opinion', label: 'Opinión sobre su situación de desempleo', type: 'textarea' },
      { k: 'attitude', label: 'Actitud ante la búsqueda activa de trabajo', type: 'textarea' },
    ],
  },
  {
    k: 'competencies', title: '3. Diagnóstico competencial', icon: 'target', hint: 'Escala Likert de 1 (bajo) a 4 (alto) con texto explicativo.',
    fields: [
      { k: 'bae', label: 'Competencias de búsqueda de empleo', type: 'likert' },
      { k: 'basic', label: 'Competencias básicas', type: 'likert' },
      { k: 'identification', label: 'Soft skills · Identificación', type: 'likert' },
      { k: 'relation', label: 'Soft skills · Relación', type: 'likert' },
      { k: 'coping', label: 'Soft skills · Afrontamiento', type: 'likert' },
      { k: 'hard', label: 'Hard skills técnicas detectadas', type: 'likert' },
    ],
  },
  {
    k: 'bae', title: '4. Búsqueda activa de empleo (BAE)', icon: 'search',
    fields: [
      { k: 'means', label: 'Medios utilizados', type: 'matrix', rowsDef: [['cv', 'Envío de CV'], ['visitas', 'Visitas presenciales'], ['anuncios', 'Anuncios'], ['contactos', 'Red de contactos'], ['sepe', 'SEPE / Servicio Canario de Empleo'], ['bolsas', 'Bolsas de trabajo'], ['etts', 'ETTs'], ['cursos', 'Cursos']] },
      { k: 'time', label: 'Tiempo en búsqueda activa', ph: 'Ej.: 6 meses' },
    ],
  },
  {
    k: 'goals', title: '5. Aproximación a objetivos', icon: 'flag',
    fields: [
      { k: 'job_types', label: 'Tipos de trabajo que busca (y formación/experiencia relacionada)', type: 'textarea' },
      { k: 'wishes', label: 'Trabajos que le gustaría hacer', type: 'textarea' },
      { k: 'obstacles', label: 'Obstáculos percibidos', type: 'textarea' },
      { k: 'facilitators', label: 'Factores facilitadores', type: 'textarea' },
    ],
  },
];

const PACT_SECTION = {
  k: 'pact', title: '4.1 Pacto de inicio del proceso', icon: 'handshake',
  fields: [
    { k: 'start_date', label: 'Fecha de inicio', type: 'date', req: true },
    { k: 'next_appointment', label: 'Fecha de nueva cita', type: 'date' },
    { k: 'preparer', label: 'Preparador/a asignado/a' },
    { k: 'candidate', label: 'Candidato/a' },
    { k: 'eca', label: '¿Sigue la metodología de Empleo con Apoyo?', type: 'radio', options: [['si', 'Sí'], ['no', 'No: derivación a otro servicio']] },
    { k: 'referral_service', label: 'Servicio al que se deriva (si no sigue EcA)' },
    { k: 'more_info', label: '¿Se necesita información adicional?', type: 'radio', options: YESNO },
    { k: 'more_info_detail', label: 'Qué información y de quién' },
    { k: 'consent', label: 'Consentimiento expreso para contactar con otros agentes', type: 'checks', options: [['sanitarios', 'Sanitarios'], ['sociales', 'Sociales'], ['educativos', 'Educativos']], hint: 'Marca solo los agentes que la persona autoriza.' },
  ],
};

export const IPI_PHASES = [
  { title: 'Compromiso con la persona', objective: 'Establecer la relación de apoyo y pacto inicial.', action: 'Entrevistas de acogida y clarificación de expectativas.', resources: 'Entorno tranquilo, contrato en Lectura Fácil.', responsible: 'TSIS', check: 'Firma del Pacto de Inicio' },
  { title: 'Perfil profesional', objective: 'Definir competencias, capacidades y apoyos.', action: 'Evaluación in situ en taller y entrevista diagnóstica.', resources: 'Ficha FTR, pautas de observación.', responsible: 'TSIS', check: 'Perfilado registrado en la web' },
  { title: 'Búsqueda de empleo', objective: 'Capacitar en BAE y prospección de puestos.', action: 'Taller de CV, ensayos de entrevista y mapa de empresas.', resources: 'Currículum adaptado, Guía de empresas.', responsible: 'TSIS + Usuario', check: 'CV finalizado y autocandidaturas' },
  { title: 'Compromiso empresa', objective: 'Conseguir convenio de prácticas Dual / FEOE.', action: 'Visita de prospección y análisis del puesto en La Isleta.', resources: 'Dossier de prospección, análisis de tareas.', responsible: 'TSIS + Raúl (Empresas)', check: 'Convenio firmado / Ficha Puesto' },
  { title: 'Apoyo dentro y fuera', objective: 'Garantizar la adaptación y autonomía en el puesto.', action: 'Acompañamiento in situ (1-3 días) y retirada gradual.', resources: 'Kits SAAC, Pictogramas QR, Apoyo Natural.', responsible: 'TSIS + Tutor Empresa', check: 'Registro en Diario de Campo' },
];
const PHASE_COLS = [
  ['objective', '¿Qué quiero conseguir? (Objetivo)'],
  ['action', '¿Cómo lo quiero conseguir? (Acción)'],
  ['resources', '¿Qué necesito? (Recursos / DUA)'],
  ['responsible', 'Responsable'],
  ['check', 'Comprobación de logros'],
];

const REFERRAL_TARGETS = ['Servicios Sociales', 'Salud Mental', 'Servicio Canario de Empleo', 'ADEPSI', 'Centro de Salud', 'Orientación educativa'];

// ---------------------------------------------------------------------------
// Ficha (alta y perfilado)
// ---------------------------------------------------------------------------

const DEFAULT_PROTOCOL_TEXT = [
  'Mantén la calma. Habla despacio, con voz tranquila y frases cortas.',
  'Reduce estímulos: aleja a la persona del ruido o de lo que ha provocado la situación.',
  'Garantiza la seguridad: retira objetos peligrosos y no la dejes sola.',
  'No la sujetes ni fuerces el contacto físico salvo peligro inminente.',
  'Avisa inmediatamente al profesorado responsable.',
  'Si hay riesgo para la salud o la integridad física, llama al 112.',
  'Cuando la situación se estabilice, registra la incidencia en la aplicación.',
].join('\n');

/** Alta (solo docente) o edición de la ficha completa: datos básicos, protocolo SOS y Módulo 1. */
export function openClientForm(c, onSaved) {
  const ta = (name, label, { rows = 3, hint = '', placeholder = '' } = {}) => `
    <div class="field field-full">
      <label for="cf-${name}">${label}</label>
      <textarea id="cf-${name}" name="${name}" rows="${rows}" maxlength="6000" placeholder="${esc(placeholder)}">${esc(c?.[name] || '')}</textarea>
      ${hint ? `<span class="hint">${esc(hint)}</span>` : ''}
    </div>`;
  const body = `
    <form class="stack-lg" novalidate>
      <div class="notice notice-info">${icon('lock')}<span>Los datos personales, de salud y económicos se guardan cifrados y solo los ven la docente y el binomio asignado (LOPD/RGPD).</span></div>
      <fieldset class="form-grid form-cols">
        <legend class="fieldset-title">${icon('idcard')} Identificación y servicio</legend>
        <div class="field"><label for="cf-name">Nombre de uso <span class="req">*</span></label><input id="cf-name" class="input" name="name" maxlength="120" value="${esc(c?.name || '')}" placeholder="Ej.: Álex R."></div>
        <div class="field"><label for="cf-code">Código interno</label><input id="cf-code" class="input" name="code" maxlength="20" value="${esc(c?.code || '')}" placeholder="Ej.: ALMA-01"></div>
        <div class="field"><label for="cf-program">Programa</label><select id="cf-program" name="program">${options(PROGRAMS, c?.program || 'IFC+21')}</select></div>
        <div class="field"><label for="cf-workshop">Taller</label><select id="cf-workshop" name="workshop">${options(WORKSHOPS, c?.workshop || '', { empty: '— Sin taller —' })}</select></div>
        <div class="field"><label for="cf-birth">Fecha de nacimiento</label><input id="cf-birth" class="input" type="date" name="birth_date" value="${esc(c?.birth_date || '')}"></div>
        <div class="field"><label for="cf-group">Grupo</label><input id="cf-group" class="input" name="group_name" maxlength="80" value="${esc(c?.group_name || '')}" placeholder="Ej.: IFC+21 Almacén · 1.º"></div>
      </fieldset>
      <div data-profile>${PROFILE_SECTIONS.map((s) => sectionHTML(s, c?.profile || {})).join('')}</div>
      <fieldset class="form-grid form-cols">
        <legend class="fieldset-title">${icon('heart')} Apoyos y comunicación en el día a día</legend>
        ${ta('communication', 'Cómo se comunica y cómo darle instrucciones')}
        ${ta('support_needs', 'Necesidades de apoyo', { rows: 3 })}
        ${ta('interests', 'Intereses y motivadores', { rows: 2 })}
        ${ta('general_info', 'Otra información relevante', { rows: 2 })}
      </fieldset>
      <fieldset class="form-grid form-cols">
        <legend class="fieldset-title">${icon('siren')} Salud y protocolo de emergencia (botón SOS) ${badge('Dato protegido', 'violet', 'lock')}</legend>
        ${ta('allergies', 'Alergias', { rows: 2 })}
        ${ta('medication', 'Medicación', { rows: 2, placeholder: 'Nombre, pauta y quién la administra' })}
        ${ta('health_notes', 'Otras observaciones de salud', { rows: 2 })}
        ${ta('emergency_contact', 'Contacto de emergencia', { rows: 2, placeholder: 'Madre: 600 000 000', hint: 'Los teléfonos se convierten en botones de llamada.' })}
        ${ta('crisis_signs', 'Señales de alerta', { hint: 'Una por línea.' })}
        ${ta('crisis_triggers', 'Posibles desencadenantes', { hint: 'Uno por línea.' })}
        ${ta('crisis_protocol', 'Pasos de actuación ante una crisis', { rows: 5, hint: 'Un paso por línea; se muestran numerados en la pantalla SOS.' })}
        <div class="field-full"><button type="button" class="btn btn-ghost btn-sm" data-template>${icon('file')} Usar plantilla de pasos</button></div>
        ${ta('crisis_avoid', 'Qué NO hacer', { hint: 'Una pauta por línea.' })}
      </fieldset>
      <p class="form-error" hidden></p>
    </form>`;
  const m = modal({
    title: c ? `Ficha de ${c.name}` : 'Alta de persona usuaria',
    size: 'full',
    backdrop: false,
    body,
    actions: [
      { label: 'Cancelar' },
      {
        label: 'Guardar ficha', variant: 'primary', icon: 'check',
        onClick: async ({ close, body: b }) => {
          const form = b.querySelector('form');
          const v = formValues(form);
          if (!v.name.trim()) return showFormError(form, 'El nombre es obligatorio.');
          try {
            const r = await post('clients.save', { ...v, id: c?.id, profile: readSections(b.querySelector('[data-profile]')) });
            toast('Ficha guardada', 'success');
            close();
            onSaved?.(r.id);
          } catch (e) {
            showFormError(form, e.message);
          }
          return undefined;
        },
      },
    ],
  });
  bindSections(m.body, PROFILE_SECTIONS);
  m.body.querySelector('[data-template]').addEventListener('click', () => {
    const t = m.body.querySelector('[name=crisis_protocol]');
    if (t.value.trim() && !window.confirm('¿Sustituir los pasos actuales por la plantilla?')) return;
    t.value = DEFAULT_PROTOCOL_TEXT;
  });
}

// ---------------------------------------------------------------------------
// Expediente
// ---------------------------------------------------------------------------

const FILE_TABS = [
  ['ficha', 'Ficha', 'idcard'],
  ['entrevista', 'Entrevista', 'message'],
  ['plan', 'Plan de acción', 'target'],
  ['ipi', 'IPI y pacto', 'map'],
  ['derivaciones', 'Derivaciones', 'share'],
  ['cuaderno', 'Cuaderno', 'book'],
  ['binomio', 'Binomio', 'users'],
];

export function clientSubtitle(c) {
  const age = fmt.age(c.birth_date);
  return [c.code, c.program, WORKSHOPS[c.workshop], age != null ? `${age} años` : ''].filter(Boolean).join(' · ');
}

export async function renderClientFile(ctx, { admin = false } = {}) {
  const c = await get('clients.get', { id: ctx.params.id });
  if (!ctx.isActive()) return;
  ctx.setTitle(c.name, 'Expediente de la persona usuaria');
  let current = FILE_TABS.some(([k]) => k === ctx.query.tab) ? ctx.query.tab : 'ficha';

  const health = (hasText(c.allergies) || hasText(c.medication)) ? `
    <div class="health-strip">
      ${hasText(c.allergies) ? `<div class="health-alert allergy">${icon('alert')}<div><strong>Alergias</strong><p>${esc(c.allergies)}</p></div></div>` : ''}
      ${hasText(c.medication) ? `<div class="health-alert meds">${icon('pill')}<div><strong>Medicación</strong><p>${esc(c.medication)}</p></div></div>` : ''}
    </div>` : '';

  ctx.el.innerHTML = `
    <div class="${admin ? '' : 'has-sos'} stack">
      <section class="card profile-head">
        ${avatar(c.name, '#0B7A6E', 'xl')}
        <div style="flex:1;min-width:0">
          <h2>${esc(c.name)}</h2>
          <p class="sub">${esc(clientSubtitle(c)) || '&nbsp;'}</p>
          <div class="row" style="gap:6px;margin-top:6px">
            ${c.active ? '' : badge('Ficha desactivada', 'gray')}
            ${badge(`Entrevista: ${c.interview_status === 'completa' ? 'completa' : c.interview_status ? 'en borrador' : 'pendiente'}`, c.interview_status === 'completa' ? 'green' : 'gray', 'message')}
            ${badge(`IPI: ${IPI_STATUS[c.ipi_status]?.label || 'sin empezar'}`, IPI_STATUS[c.ipi_status]?.variant || 'gray', 'map')}
          </div>
        </div>
        <div class="profile-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-edit>${icon('edit')} Editar ficha</button>
          ${admin ? `<button type="button" class="btn btn-danger btn-sm" data-sos>${icon('siren')} SOS</button>` : ''}
        </div>
      </section>
      ${health}
      <div class="seg file-tabs" role="tablist" aria-label="Secciones del expediente">
        ${FILE_TABS.map(([k, l, ic]) => `<button type="button" role="tab" data-tab="${k}" class="${k === current ? 'active' : ''}">${icon(ic)}${esc(l)}</button>`).join('')}
      </div>
      <div data-panel></div>
    </div>
    ${admin ? '' : `<button type="button" class="sos-fab" data-sos>${icon('siren')} Protocolo de emergencia (SOS)</button>`}`;

  const tabCtx = { c, ctx, admin };

  const show = async (tab) => {
    current = tab;
    ctx.el.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    history.replaceState(null, '', `#/usuarios/${c.id}?tab=${tab}`);
    const token = Symbol(tab);
    tabCtx.token = token;
    tabCtx.alive = () => ctx.isActive() && tabCtx.token === token;
    // Contenedor nuevo por pestaña: los escuchadores de la anterior desaparecen con ella.
    const panel = document.createElement('div');
    panel.dataset.panel = '';
    ctx.el.querySelector('[data-panel]').replaceWith(panel);
    tabCtx.panel = panel;
    panel.innerHTML = skeleton([90, 140, 90]);
    try {
      await TAB_RENDERERS[tab](tabCtx);
    } catch (e) {
      if (tabCtx.alive()) panel.innerHTML = `<div class="card">${emptyState({ icon: 'alert', title: 'No se ha podido cargar esta sección', text: e.message })}</div>`;
    }
  };

  ctx.el.querySelector('.file-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (b && b.dataset.tab !== current) show(b.dataset.tab);
  });
  ctx.el.querySelector('[data-edit]').addEventListener('click', () => openClientForm(c, () => ctx.reload()));
  ctx.el.querySelectorAll('[data-sos]').forEach((b) => b.addEventListener('click', () => openSOS(c)));
  await show(current);
}

const TAB_RENDERERS = {
  ficha: renderFichaTab,
  entrevista: renderInterviewTab,
  plan: renderActionPlanTab,
  ipi: renderIpiTab,
  derivaciones: renderReferralsTab,
  cuaderno: renderNotebookTab,
  binomio: renderTeamTab,
};

function renderFichaTab({ c, panel }) {
  const p = c.profile || {};
  panel.innerHTML = `
    <section class="card">
      <div class="info-block"><h4>${icon('idcard')} Identificación</h4>
        <dl class="kv kv-wide">
          <div><dt>Programa</dt><dd>${esc(c.program || '—')}</dd></div>
          <div><dt>Taller</dt><dd>${esc(WORKSHOPS[c.workshop] || '—')}</dd></div>
          <div><dt>Fecha de nacimiento</dt><dd>${c.birth_date ? `${fmt.date(c.birth_date)} (${fmt.age(c.birth_date)} años)` : '—'}</dd></div>
          <div><dt>Grupo</dt><dd>${esc(c.group_name || '—')}</dd></div>
        </dl>
      </div>
      ${PROFILE_SECTIONS.map((s) => sectionView(s, p)).join('')}
    </section>
    <section class="card">
      <div class="info-block"><h4>${icon('message')} Comunicación</h4>${textBlock(c.communication)}</div>
      <div class="info-block"><h4>${icon('heart')} Necesidades de apoyo</h4>${textBlock(c.support_needs)}</div>
      <div class="info-block"><h4>${icon('sparkles')} Intereses y motivadores</h4>${textBlock(c.interests)}</div>
      <div class="info-block"><h4>${icon('info')} Otra información</h4>${textBlock(c.general_info)}</div>
    </section>
    <section class="card">
      <div class="info-block"><h4>${icon('alert')} Alergias</h4>${textBlock(c.allergies, 'No constan alergias.')}</div>
      <div class="info-block"><h4>${icon('pill')} Medicación</h4>${textBlock(c.medication, 'No consta medicación.')}</div>
      <div class="info-block"><h4>${icon('heart')} Otras observaciones de salud</h4>${textBlock(c.health_notes)}</div>
      <div class="info-block"><h4>${icon('phone')} Contacto de emergencia</h4>${hasText(c.emergency_contact) ? `<div class="prose">${linkifyPhones(c.emergency_contact)}</div>` : textBlock('')}</div>
      <div class="info-block"><h4>${icon('siren')} Señales de alerta y desencadenantes</h4>${textBlock([c.crisis_signs, c.crisis_triggers].filter(hasText).join('\n'))}</div>
    </section>`;
}

// --- Entrevista diagnóstica -------------------------------------------------

async function renderInterviewTab(t) {
  const iv = await get('interviews.get', { client_id: t.c.id });
  if (!t.alive()) return;
  const view = () => {
    t.panel.innerHTML = `
      <section class="card">
        <header class="card-head">
          <h3>${icon('message')} Protocolo de entrevista diagnóstica inicial</h3>
          ${badge(iv.status === 'completa' ? 'Completa' : iv.status ? 'Borrador' : 'Sin empezar', iv.status === 'completa' ? 'green' : 'gray')}
        </header>
        <p class="small muted">Se cumplimenta durante las dos primeras sesiones de acogida.${iv.updated_at ? ` Última edición: ${fmt.dateTime(iv.updated_at)} · ${esc(iv.updated_by_name || '')}` : ''}</p>
        <div class="row" style="margin:12px 0"><button type="button" class="btn btn-primary" data-edit>${icon('edit')} ${iv.status ? 'Editar entrevista' : 'Empezar entrevista'}</button></div>
        ${INTERVIEW_SECTIONS.map((s) => sectionView(s, iv.data)).join('')}
      </section>`;
    t.panel.querySelector('[data-edit]').addEventListener('click', edit);
  };
  const edit = () => {
    t.panel.innerHTML = `
      <form class="card stack-lg" novalidate data-form>
        ${INTERVIEW_SECTIONS.map((s) => sectionHTML(s, iv.data)).join('')}
        <p class="form-error" hidden></p>
        <div class="row form-actions">
          <button type="button" class="btn btn-secondary" data-cancel>Cancelar</button>
          <span class="spacer"></span>
          <button type="button" class="btn btn-secondary" data-save="borrador">${icon('check')} Guardar borrador</button>
          <button type="button" class="btn btn-primary" data-save="completa">${icon('check')} Marcar como completa</button>
        </div>
      </form>`;
    const form = t.panel.querySelector('[data-form]');
    bindSections(form, INTERVIEW_SECTIONS);
    form.querySelector('[data-cancel]').addEventListener('click', view);
    form.querySelectorAll('[data-save]').forEach((b) => b.addEventListener('click', () => busy(b, async () => {
      try {
        Object.assign(iv, await post('interviews.save', { client_id: t.c.id, status: b.dataset.save, data: readSections(form) }));
        toast(b.dataset.save === 'completa' ? 'Entrevista completada' : 'Borrador guardado', 'success');
        view();
      } catch (e) {
        showFormError(form, e.message);
      }
    })));
  };
  view();
}

// --- IPI ---------------------------------------------------------------------

function phasesWithDefaults(phases = []) {
  return IPI_PHASES.map((d, i) => ({
    objective: d.objective, action: d.action, resources: d.resources, responsible: d.responsible, check: d.check,
    due_date: '', status: 'pendiente', notes: '',
    ...(phases[i] || {}),
  }));
}

function phaseMatrixHTML(phases) {
  return `<div class="table-wrap"><table class="table phase-table">
    <thead><tr><th>Fase</th>${PHASE_COLS.map(([, l]) => `<th>${esc(l)}</th>`).join('')}<th>Fecha</th><th>Estado</th></tr></thead>
    <tbody>${phases.map((p, i) => `<tr>
      <td><strong>${i + 1}. ${esc(IPI_PHASES[i].title)}</strong></td>
      ${PHASE_COLS.map(([k]) => `<td>${nl2br(p[k] || '')}</td>`).join('')}
      <td class="nowrap">${p.due_date ? fmt.date(p.due_date) : '—'}</td>
      <td>${badge(PHASE_STATUS[p.status]?.label || 'Pendiente', PHASE_STATUS[p.status]?.variant || 'gray')}${p.notes ? `<br><span class="small muted">${esc(p.notes)}</span>` : ''}</td>
    </tr>`).join('')}</tbody>
  </table></div>`;
}

function signatureHTML(src, label) {
  return `<figure class="signature">${src ? `<img src="${src}" alt="Firma de ${esc(label)}">` : '<div class="signature-empty">Sin firmar</div>'}<figcaption>${esc(label)}</figcaption></figure>`;
}

/** Lienzo de firma táctil. value() devuelve PNG en data URL, o '' si está vacío. */
function signaturePad(box, initial = '') {
  box.innerHTML = `
    <canvas class="sig-canvas" width="600" height="220" aria-label="Zona de firma"></canvas>
    <div class="row"><span class="small muted">Firma con el dedo o el ratón.</span><span class="spacer"></span><button type="button" class="btn btn-ghost btn-sm" data-clear>${icon('trash')} Borrar</button></div>`;
  const canvas = box.querySelector('canvas');
  const g = canvas.getContext('2d');
  let state = initial ? 'initial' : 'empty';
  let drawing = false;
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = '#0f1e33';
  if (initial) {
    const img = new Image();
    img.onload = () => g.drawImage(img, 0, 0, canvas.width, canvas.height);
    img.src = initial;
  }
  const pos = (e) => {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) * (canvas.width / r.width), (e.clientY - r.top) * (canvas.height / r.height)];
  };
  canvas.addEventListener('pointerdown', (e) => {
    drawing = true;
    canvas.setPointerCapture(e.pointerId);
    const [x, y] = pos(e);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 0.1, y + 0.1);
    g.stroke();
    state = 'drawn';
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const [x, y] = pos(e);
    g.lineTo(x, y);
    g.stroke();
  });
  const end = () => { drawing = false; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  box.querySelector('[data-clear]').addEventListener('click', () => {
    g.clearRect(0, 0, canvas.width, canvas.height);
    state = 'empty';
  });
  return { value: () => (state === 'empty' ? '' : state === 'initial' ? initial : canvas.toDataURL('image/png')) };
}

async function renderIpiTab(t) {
  const [ipi, referrals] = await Promise.all([
    get('ipi.get', { client_id: t.c.id }),
    get('referrals.list', { client_id: t.c.id }),
  ]);
  if (!t.alive()) return;
  const isAdmin = t.admin;
  const locked = () => !isAdmin && ['enviado', 'validado'].includes(ipi.status);

  const view = () => {
    const phases = phasesWithDefaults(ipi.phases);
    const st = IPI_STATUS[ipi.status] || IPI_STATUS.borrador;
    const done = phases.filter((p) => p.status === 'conseguido').length;
    t.panel.innerHTML = `
      <section class="card">
        <header class="card-head">
          <h3>${icon('map')} Plan de Acción · Itinerario Personalizado de Inserción</h3>
          ${badge(ipi.exists ? st.label : 'Sin empezar', ipi.exists ? st.variant : 'gray')}
        </header>
        ${ipi.status === 'devuelto' && ipi.review_note ? `<div class="notice notice-danger">${icon('alert')}<div><strong>La docente ha devuelto el plan</strong><br>${nl2br(ipi.review_note)}</div></div>` : ''}
        ${ipi.status === 'validado' ? `<div class="notice notice-success">${icon('check')}<span>Validado por ${esc(ipi.validated_by_name || 'la docente')} el ${fmt.dateTime(ipi.validated_at)}${ipi.review_note ? ` · «${esc(ipi.review_note)}»` : ''}</span></div>` : ''}
        ${ipi.status === 'enviado' ? `<div class="notice notice-info">${icon('clock')}<span>Enviado a validar el ${fmt.dateTime(ipi.submitted_at)}.${isAdmin ? '' : ' Mientras tanto no se puede editar.'}</span></div>` : ''}
        <div style="margin:12px 0">${progressBar(done * 20)}<p class="small muted" style="margin-top:4px">${done} de 5 fases conseguidas</p></div>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          ${locked() ? '' : `<button type="button" class="btn btn-primary" data-edit>${icon('edit')} ${ipi.exists ? 'Editar plan' : 'Crear plan'}</button>`}
          ${!isAdmin && ipi.exists && ['borrador', 'devuelto'].includes(ipi.status) ? `<button type="button" class="btn btn-secondary" data-submit>${icon('check')} Enviar a validar</button>` : ''}
          ${isAdmin && ipi.status === 'enviado' ? `<button type="button" class="btn btn-primary" data-review="validar">${icon('check')} Validar</button><button type="button" class="btn btn-danger-outline" data-review="devolver">${icon('left')} Devolver</button>` : ''}
          ${isAdmin && ipi.status === 'validado' ? `<button type="button" class="btn btn-ghost" data-review="devolver">${icon('left')} Devolver para revisar</button>` : ''}
          <span class="spacer"></span>
          ${ipi.exists ? `<button type="button" class="btn btn-secondary" data-print>${icon('download')} Descargar PDF</button>` : ''}
        </div>
      </section>
      ${ipi.exists ? `
        <section class="card">
          ${sectionView(PACT_SECTION, { pact: ipi.pact })}
          <div class="info-block"><h4>${icon('pen')} Firmas del pacto</h4>
            <div class="signatures">${signatureHTML(ipi.signature_user, `Persona usuaria · ${t.c.name}`)}${signatureHTML(ipi.signature_prep, `Preparador/a · ${ipi.pact.preparer || ipi.preparers.join(', ') || ''}`)}</div>
            ${ipi.signed_at ? `<p class="small muted">Firmado el ${fmt.dateTime(ipi.signed_at)}</p>` : ''}
          </div>
        </section>
        <section class="card">
          <header class="card-head"><h3>${icon('list')} 4.2 Matriz del Pacto del Plan de Acción (fases EcA · EUSE)</h3></header>
          ${phaseMatrixHTML(phases)}
        </section>`
      : `<div class="card">${emptyState({ icon: 'map', title: 'Aún no hay plan de acción', text: 'Crea el pacto de inicio con la persona usuaria y la matriz de las 5 fases de Empleo con Apoyo.' })}</div>`}`;

    t.panel.querySelector('[data-edit]')?.addEventListener('click', edit);
    t.panel.querySelector('[data-print]')?.addEventListener('click', () => printIPI(t.c, ipi, referrals));
    t.panel.querySelector('[data-submit]')?.addEventListener('click', (e) => busy(e.currentTarget, async () => {
      Object.assign(ipi, await post('ipi.submit', { client_id: t.c.id }));
      toast('Plan enviado a la docente para su validación', 'success');
      view();
    }));
    t.panel.querySelectorAll('[data-review]').forEach((b) => b.addEventListener('click', () => openReview(b.dataset.review)));
  };

  const openReview = (decision) => {
    modal({
      title: decision === 'validar' ? 'Validar el plan' : 'Devolver el plan',
      size: 'sm',
      body: `<form novalidate class="form-grid"><div class="field"><label for="rv-note">${decision === 'validar' ? 'Comentario (opcional)' : 'Qué hay que revisar'}</label><textarea id="rv-note" name="note" rows="4" maxlength="2000"></textarea></div><p class="form-error" hidden></p></form>`,
      actions: [
        { label: 'Cancelar' },
        {
          label: decision === 'validar' ? 'Validar' : 'Devolver', variant: decision === 'validar' ? 'primary' : 'danger', icon: 'check',
          onClick: async ({ close, body }) => {
            const form = body.querySelector('form');
            try {
              Object.assign(ipi, await post('ipi.review', { client_id: t.c.id, decision, note: form.note.value }));
              toast(decision === 'validar' ? 'Plan validado' : 'Plan devuelto a la preparadora', 'success');
              close();
              view();
            } catch (e) {
              showFormError(form, e.message);
            }
          },
        },
      ],
    });
  };

  const edit = () => {
    const pact = { preparer: ipi.preparers.join(', '), candidate: t.c.name, start_date: isoDate(), ...ipi.pact };
    const phases = phasesWithDefaults(ipi.phases);
    t.panel.innerHTML = `
      <form class="stack-lg" novalidate data-form>
        <section class="card">
          <div data-pact>${sectionHTML(PACT_SECTION, { pact })}</div>
          <div class="sig-grid">
            <div><h4 class="field-label">Firma de la persona usuaria</h4><div data-sig="user"></div></div>
            <div><h4 class="field-label">Firma del preparador/a</h4><div data-sig="prep"></div></div>
          </div>
        </section>
        <section class="card">
          <h3 class="fieldset-title">${icon('list')} 4.2 Matriz del Pacto del Plan de Acción</h3>
          <div class="phase-edit">${phases.map((p, i) => `
            <details class="phase-card" ${i === 0 ? 'open' : ''} data-phase="${i}">
              <summary><strong>${i + 1}. ${esc(IPI_PHASES[i].title)}</strong> ${badge(PHASE_STATUS[p.status]?.label, PHASE_STATUS[p.status]?.variant)}</summary>
              <div class="form-grid form-cols">
                ${PHASE_COLS.map(([k, l]) => `<div class="field ${k === 'responsible' ? '' : 'field-full'}"><label>${esc(l)}</label><textarea data-ph="${k}" rows="2" maxlength="2000">${esc(p[k] || '')}</textarea></div>`).join('')}
                <div class="field"><label>Fecha límite</label><input class="input" type="date" data-ph="due_date" value="${esc(p.due_date || '')}"></div>
                <div class="field"><label>Estado</label><select data-ph="status">${options(PHASE_STATUS, p.status)}</select></div>
                <div class="field field-full"><label>Notas de seguimiento</label><input class="input" data-ph="notes" maxlength="400" value="${esc(p.notes || '')}"></div>
              </div>
            </details>`).join('')}
          </div>
        </section>
        <p class="form-error" hidden></p>
        <div class="row form-actions">
          <button type="button" class="btn btn-secondary" data-cancel>Cancelar</button>
          <span class="spacer"></span>
          <button type="submit" class="btn btn-primary btn-lg">${icon('check')} Guardar plan</button>
        </div>
      </form>`;
    const form = t.panel.querySelector('[data-form]');
    const sigUser = signaturePad(form.querySelector('[data-sig="user"]'), ipi.signature_user);
    const sigPrep = signaturePad(form.querySelector('[data-sig="prep"]'), ipi.signature_prep);
    form.querySelector('[data-cancel]').addEventListener('click', view);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      busy(form.querySelector('[type=submit]'), async () => {
        const pactData = readSections(form.querySelector('[data-pact]')).pact || {};
        if (!pactData.start_date) { showFormError(form, 'Indica la fecha de inicio del proceso.'); return; }
        const phaseData = [...form.querySelectorAll('[data-phase]')].map((d) => {
          const o = {};
          d.querySelectorAll('[data-ph]').forEach((el) => { o[el.dataset.ph] = el.value.trim(); });
          return o;
        });
        try {
          Object.assign(ipi, await post('ipi.save', {
            client_id: t.c.id, pact: pactData, phases: phaseData,
            signature_user: sigUser.value(), signature_prep: sigPrep.value(),
          }));
          toast('Plan guardado', 'success');
          view();
        } catch (err) {
          showFormError(form, err.message);
        }
      });
    });
  };

  view();
}

// --- Plan de acción del curso ---------------------------------------------------

const EMP_LEVELS = [
  ['bajo', 'Bajo', 'red'],
  ['medio_bajo', 'Medio-bajo', 'amber'],
  ['medio_alto', 'Medio-alto', 'blue'],
  ['alto', 'Alto', 'green'],
];
const EMP_TEXTS = [
  ['strengths', 'Fortalezas para el empleo', 'Qué le ayuda: formación, experiencia, actitud, apoyos…'],
  ['difficulties', 'Dificultades o barreras', 'Qué le frena: competencias, salud, transporte, horarios…'],
  ['justification', 'Justificación del grado', 'Por qué valoráis ese grado de empleabilidad.'],
];
const ACT_TYPES = {
  prep: { label: 'Actividad a realizar por el preparador/a', short: 'Actividad del preparador/a', variant: 'green', icon: 'user' },
  ext: { label: 'Derivación a entidad externa', short: 'Derivación a entidad externa', variant: 'violet', icon: 'share' },
};
// Campos de cada tipo, en el orden del documento.
const ACT_FIELDS = {
  prep: [
    ['name', 'Nombre de la actividad', 'input'],
    ['objectives', 'Objetivo(s) que cubre', 'objectives'],
    ['steps', 'Desarrollo de la actividad detallada paso a paso', 'area', 6],
    ['place', 'Espacio', 'input'],
    ['resources', 'Recursos humanos, materiales y económicos', 'area', 3],
    ['timing', 'Temporalización', 'input'],
    ['results', 'Resultados esperados', 'area', 3],
  ],
  ext: [
    ['entity', 'Nombre de la entidad', 'input'],
    ['contact', 'Persona de referencia o de contacto', 'input'],
    ['name', 'Actividad a realizar (título)', 'input'],
    ['objectives', 'Objetivo(s) que cubre', 'objectives'],
    ['steps', 'Desarrollo de la actividad detallada paso a paso', 'area', 6],
    ['place', 'Lugar de desarrollo de la actividad', 'input'],
    ['resources', 'Recursos humanos, materiales y económicos', 'area', 3],
    ['timing', 'Temporalización', 'input'],
    ['results', 'Resultados esperados', 'area', 3],
  ],
};
const newKey = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const objLabel = (objs, id) => { const i = objs.findIndex((o) => o.id === id); return i < 0 ? '' : `O${i + 1}`; };

function planViewHTML(d) {
  const emp = d.employability || {};
  const objs = d.objectives || [];
  const acts = d.activities || [];
  const lv = EMP_LEVELS.find(([k]) => k === emp.level);
  return `
    <section class="card">
      <h3 class="fieldset-title">${icon('chart')} Grado de empleabilidad ${lv ? badge(lv[1], lv[2]) : badge('Sin valorar', 'gray')}</h3>
      <dl class="kv kv-wide">${EMP_TEXTS.map(([k, l]) => `<div class="kv-full"><dt>${esc(l)}</dt><dd>${emp[k] ? nl2br(emp[k]) : '<span class="muted">—</span>'}</dd></div>`).join('')}</dl>
    </section>
    <section class="card">
      <h3 class="fieldset-title">${icon('target')} Objetivos para el curso</h3>
      ${objs.length ? `<ol class="plan-objs">${objs.map((o, i) => `<li><span class="obj-tag">O${i + 1}</span><div><p>${nl2br(o.text)}</p>${o.indicator ? `<span class="small muted">Cómo sabremos que se ha logrado: ${esc(o.indicator)}</span>` : ''}</div></li>`).join('')}</ol>` : '<p class="muted">Todavía no hay objetivos.</p>'}
    </section>
    <section>
      <h3 class="section-title">${icon('list')} Actividades (${acts.length})</h3>
      ${acts.length ? acts.map((a, i) => {
        const t = ACT_TYPES[a.type] || ACT_TYPES.prep;
        return `<article class="card act-card act-${esc(a.type)}">
          <div class="row" style="gap:8px;margin-bottom:8px">${badge(`${i + 1} · ${t.short}`, t.variant, t.icon)}</div>
          <dl class="kv kv-wide">${ACT_FIELDS[a.type === 'ext' ? 'ext' : 'prep'].map(([k, l]) => {
            const v = k === 'objectives'
              ? (a.objectives || []).map((id) => { const o = objs.find((x) => x.id === id); return o ? `<span class="obj-tag">${objLabel(objs, id)}</span> ${esc(excerpt(o.text, 80))}` : ''; }).filter(Boolean).join('<br>')
              : (a[k] ? nl2br(a[k]) : '');
            return `<div class="${['steps', 'resources', 'results', 'objectives'].includes(k) ? 'kv-full' : ''}"><dt>${esc(l)}</dt><dd>${v || '<span class="muted">—</span>'}</dd></div>`;
          }).join('')}</dl>
        </article>`;
      }).join('') : `<div class="card">${emptyState({ icon: 'list', title: 'Sin actividades', text: 'Añadid actividades del preparador/a o derivaciones a entidades externas.' })}</div>`}
    </section>`;
}

function activityEditHTML(a, objs) {
  const t = ACT_TYPES[a.type] || ACT_TYPES.prep;
  return `<fieldset class="card act-card act-${esc(a.type)}" data-act="${esc(a.id)}" data-type="${esc(a.type)}">
    <div class="row" style="gap:8px;margin-bottom:10px">${badge(t.label, t.variant, t.icon)}<span class="spacer"></span><button type="button" class="btn btn-ghost btn-sm" data-act-del>${icon('trash')} Quitar</button></div>
    <div class="form-grid form-cols">
      ${ACT_FIELDS[a.type].map(([k, l, kind, rows]) => {
        if (kind === 'objectives') return `<div class="field field-full"><span class="field-label">${esc(l)}</span><div class="check-grid" data-objchecks>${objChecksHTML(objs, a.objectives || [])}</div></div>`;
        if (kind === 'area') return `<div class="field field-full"><label>${esc(l)}</label><textarea data-k="${k}" rows="${rows}" maxlength="10000">${esc(a[k] || '')}</textarea></div>`;
        return `<div class="field ${k === 'name' ? 'field-full' : ''}"><label>${esc(l)}</label><input class="input" data-k="${k}" maxlength="400" value="${esc(a[k] || '')}"></div>`;
      }).join('')}
    </div>
  </fieldset>`;
}

function objChecksHTML(objs, selected) {
  return objs.length
    ? objs.map((o, i) => `<label class="check"><input type="checkbox" value="${esc(o.id)}" ${selected.includes(o.id) ? 'checked' : ''}><span><b>O${i + 1}</b> ${esc(excerpt(o.text || 'Objetivo sin texto', 70))}</span></label>`).join('')
    : '<p class="small muted">Escribe primero los objetivos del curso.</p>';
}

async function renderActionPlanTab(t) {
  let plan = await get('plan.get', { client_id: t.c.id });
  if (!t.alive()) return;
  const draftKey = `is-plan-draft-${t.c.id}`;

  const view = () => {
    const d = plan.data || {};
    t.panel.innerHTML = `
      <section class="card">
        <header class="card-head">
          <h3>${icon('target')} Plan de acción del curso</h3>
          <div class="row" style="gap:6px">
            <button type="button" class="btn btn-primary btn-sm" data-edit>${icon('edit')} ${plan.exists ? 'Editar plan' : 'Empezar el plan'}</button>
            ${plan.exists ? `<button type="button" class="btn btn-secondary btn-sm" data-print>${icon('download')} PDF</button>` : ''}
          </div>
        </header>
        <p class="small muted">Lo redacta el binomio a partir de la entrevista: grado de empleabilidad, objetivos para todo el curso y actividades detalladas.${plan.updated_at ? ` Última edición: ${fmt.dateTime(plan.updated_at)} · ${esc(plan.updated_by_name || '')}` : ''}</p>
      </section>
      ${plan.exists ? planViewHTML(d) : ''}`;
    t.panel.querySelector('[data-edit]').addEventListener('click', edit);
    t.panel.querySelector('[data-print]')?.addEventListener('click', () => printActionPlan(t.c, plan));
  };

  const edit = () => {
    let draft = null;
    try { draft = JSON.parse(localStorage.getItem(draftKey) || 'null'); } catch { draft = null; }
    const d = draft || plan.data || {};
    const emp = d.employability || {};
    const objs = (d.objectives || []).map((o) => ({ ...o }));
    const acts = d.activities || [];
    t.panel.innerHTML = `
      <form class="stack-lg" novalidate data-form>
        ${draft ? `<div class="notice notice-info">${icon('history')}<span style="flex:1">Se ha recuperado un borrador que no llegaste a guardar.</span><button type="button" class="btn btn-ghost btn-sm" data-discard>Descartar</button></div>` : ''}
        <section class="card form-grid">
          <h3 class="fieldset-title">${icon('chart')} Grado de empleabilidad</h3>
          <div class="seg seg-wrap" role="radiogroup" aria-label="Grado de empleabilidad">
            ${EMP_LEVELS.map(([k, l]) => `<label><input type="radio" name="emp_level" value="${k}" ${emp.level === k ? 'checked' : ''}>${esc(l)}</label>`).join('')}
          </div>
          ${EMP_TEXTS.map(([k, l, ph]) => `<div class="field"><label>${esc(l)}</label><textarea data-emp="${k}" rows="3" maxlength="10000" placeholder="${esc(ph)}">${esc(emp[k] || '')}</textarea></div>`).join('')}
        </section>
        <section class="card form-grid">
          <h3 class="fieldset-title">${icon('target')} Objetivos para el curso</h3>
          <p class="small muted">Concretos y pactados con la persona. Cada actividad indicará qué objetivos cubre.</p>
          <div class="plan-obj-list" data-objs></div>
          <div><button type="button" class="btn btn-secondary btn-sm" data-obj-add>${icon('plus')} Añadir objetivo</button></div>
        </section>
        <section class="stack">
          <h3 class="section-title">${icon('list')} Actividades</h3>
          <div class="stack" data-acts>${acts.map((a) => activityEditHTML(a, objs)).join('')}</div>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-secondary" data-act-add="prep">${icon('plus')} Actividad del preparador/a</button>
            <button type="button" class="btn btn-secondary" data-act-add="ext">${icon('plus')} Derivación a entidad externa</button>
          </div>
        </section>
        <p class="form-error" hidden></p>
        <div class="row form-actions plan-save">
          <button type="button" class="btn btn-secondary" data-cancel>Cancelar</button>
          <span class="spacer"></span>
          <button type="submit" class="btn btn-primary btn-lg">${icon('check')} Guardar plan</button>
        </div>
      </form>`;
    const form = t.panel.querySelector('[data-form]');
    const objBox = form.querySelector('[data-objs]');
    const actBox = form.querySelector('[data-acts]');

    const readObjs = () => [...objBox.querySelectorAll('[data-obj]')].map((row) => ({
      id: row.dataset.obj,
      text: row.querySelector('[data-o="text"]').value.trim(),
      indicator: row.querySelector('[data-o="indicator"]').value.trim(),
    }));
    const renderObjs = (list) => {
      objBox.innerHTML = list.map((o, i) => `
        <div class="plan-obj" data-obj="${esc(o.id)}">
          <span class="obj-tag">O${i + 1}</span>
          <div class="form-grid" style="gap:8px">
            <textarea data-o="text" rows="2" maxlength="2000" placeholder="Objetivo concreto (p. ej.: Elaborar su currículum adaptado antes de febrero)">${esc(o.text || '')}</textarea>
            <input class="input" data-o="indicator" maxlength="400" placeholder="Cómo sabremos que se ha logrado" value="${esc(o.indicator || '')}">
          </div>
          <button type="button" class="btn-icon" data-obj-del aria-label="Quitar objetivo">${icon('trash')}</button>
        </div>`).join('');
    };
    const syncChecks = () => {
      const list = readObjs();
      actBox.querySelectorAll('[data-objchecks]').forEach((box) => {
        const sel = [...box.querySelectorAll('input:checked')].map((i) => i.value);
        box.innerHTML = objChecksHTML(list, sel);
      });
    };
    const collect = () => ({
      employability: {
        level: form.querySelector('[name=emp_level]:checked')?.value || '',
        ...Object.fromEntries([...form.querySelectorAll('[data-emp]')].map((el) => [el.dataset.emp, el.value.trim()])),
      },
      objectives: readObjs(),
      activities: [...actBox.querySelectorAll('[data-act]')].map((card) => ({
        id: card.dataset.act,
        type: card.dataset.type,
        ...Object.fromEntries([...card.querySelectorAll('[data-k]')].map((el) => [el.dataset.k, el.value.trim()])),
        objectives: [...card.querySelectorAll('[data-objchecks] input:checked')].map((i) => i.value),
      })),
    });
    const saveDraft = () => { try { localStorage.setItem(draftKey, JSON.stringify(collect())); } catch { /* sin almacenamiento */ } };
    let draftTimer;
    form.addEventListener('input', (e) => {
      if (e.target.dataset.o === 'text') syncChecks();
      clearTimeout(draftTimer);
      draftTimer = setTimeout(saveDraft, 700);
    });
    form.addEventListener('change', () => { clearTimeout(draftTimer); draftTimer = setTimeout(saveDraft, 300); });

    renderObjs(objs.length ? objs : [{ id: newKey('o'), text: '', indicator: '' }]);
    syncChecks();

    form.addEventListener('click', async (e) => {
      if (e.target.closest('[data-obj-add]')) {
        renderObjs([...readObjs(), { id: newKey('o'), text: '', indicator: '' }]);
        syncChecks();
        objBox.querySelector('[data-obj]:last-child textarea')?.focus();
      }
      const od = e.target.closest('[data-obj-del]');
      if (od) {
        od.closest('[data-obj]').remove();
        renderObjs(readObjs());
        syncChecks();
        saveDraft();
      }
      const add = e.target.closest('[data-act-add]');
      if (add) {
        actBox.insertAdjacentHTML('beforeend', activityEditHTML({ id: newKey('a'), type: add.dataset.actAdd, objectives: [] }, readObjs()));
        const last = actBox.lastElementChild;
        last.scrollIntoView({ block: 'start', behavior: 'smooth' });
        last.querySelector('input,textarea')?.focus({ preventScroll: true });
      }
      const del = e.target.closest('[data-act-del]');
      if (del && await confirmDialog({ title: 'Quitar actividad', message: 'Se quitará esta actividad del plan (al guardar).', confirmLabel: 'Quitar', danger: true })) {
        del.closest('[data-act]').remove();
        saveDraft();
      }
    });
    form.querySelector('[data-cancel]').addEventListener('click', view);
    form.querySelector('[data-discard]')?.addEventListener('click', () => {
      try { localStorage.removeItem(draftKey); } catch { /* sin almacenamiento */ }
      edit();
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const data = collect();
      const bad = data.activities.find((a) => !a.name || (a.type === 'ext' && !a.entity));
      if (bad) {
        showFormError(form, bad.type === 'ext' && !bad.entity ? 'Cada derivación necesita el nombre de la entidad.' : 'Cada actividad necesita un nombre o título.');
        actBox.querySelector(`[data-act="${CSS.escape(bad.id)}"]`)?.scrollIntoView({ block: 'center' });
        return;
      }
      busy(form.querySelector('[type=submit]'), async () => {
        try {
          plan = await post('plan.save', { client_id: t.c.id, data });
          try { localStorage.removeItem(draftKey); } catch { /* sin almacenamiento */ }
          toast('Plan de acción guardado', 'success');
          view();
        } catch (err) {
          showFormError(form, err.message);
        }
      });
    });
  };

  view();
}

function printActionPlan(c, plan) {
  const d = plan.data || {};
  const emp = d.employability || {};
  const objs = d.objectives || [];
  const lv = EMP_LEVELS.find(([k]) => k === emp.level);
  printDocument(`
    <div class="report">
      ${reportHeader('Plan de acción', `Persona usuaria: ${c.name}${plan.updated_at ? ` · actualizado el ${fmt.date(plan.updated_at)}` : ''}`)}
      ${personBlock(c)}
      <h2>Grado de empleabilidad: ${esc(lv ? lv[1] : 'sin valorar')}</h2>
      <table><tbody>${EMP_TEXTS.map(([k, l]) => `<tr><th>${esc(l)}</th><td>${nl2br(emp[k] || '')}</td></tr>`).join('')}</tbody></table>
      <h2>Objetivos para el curso</h2>
      ${objs.length ? `<table><thead><tr><th>N.º</th><th>Objetivo</th><th>Cómo sabremos que se ha logrado</th></tr></thead><tbody>${objs.map((o, i) => `<tr><td>O${i + 1}</td><td>${nl2br(o.text)}</td><td>${esc(o.indicator || '')}</td></tr>`).join('')}</tbody></table>` : '<p>Sin objetivos.</p>'}
      <h2>Actividades</h2>
      ${(d.activities || []).map((a, i) => `
        <div class="report-entry">
          <h3>${i + 1}. ${esc((ACT_TYPES[a.type] || ACT_TYPES.prep).label)}</h3>
          <table><tbody>${ACT_FIELDS[a.type === 'ext' ? 'ext' : 'prep'].map(([k, l]) => `<tr><th>${esc(l)}</th><td>${k === 'objectives'
            ? (a.objectives || []).map((id) => { const o = objs.find((x) => x.id === id); return o ? `${objLabel(objs, id)} · ${esc(o.text)}` : ''; }).filter(Boolean).join('<br>')
            : nl2br(a[k] || '')}</td></tr>`).join('')}</tbody></table>
        </div>`).join('') || '<p>Sin actividades.</p>'}
      ${REPORT_FOOT}
    </div>`);
}

// --- Derivaciones -------------------------------------------------------------

async function renderReferralsTab(t) {
  let list = await get('referrals.list', { client_id: t.c.id });
  if (!t.alive()) return;
  const render = () => {
    t.panel.innerHTML = `
      <section class="card">
        <header class="card-head">
          <h3>${icon('share')} 4.3 Protocolo de derivación externa</h3>
          <button type="button" class="btn btn-primary btn-sm" data-new>${icon('plus')} Nueva derivación</button>
        </header>
        <p class="small muted" style="margin-bottom:12px">Para cuando la persona necesita servicios externos especializados (Servicios Sociales, Salud Mental, Servicio Canario de Empleo, ADEPSI…). El motivo técnico se guarda cifrado.</p>
        ${list.length ? `<div class="list">${list.map((r) => `
          <div class="list-item referral" data-ref="${r.id}">
            <span class="avatar sm" style="--av:#4338CA">${icon('share')}</span>
            <div class="list-item-body">
              <div class="list-item-title">${esc(r.target_center)} ${badge(REFERRAL_STATUS[r.status]?.label || r.status, REFERRAL_STATUS[r.status]?.variant || 'gray')}</div>
              <div class="list-item-sub">${esc(r.origin_center || '—')} · Técnico/a: ${esc(r.technician || '—')}${r.contact ? ` · ${esc(r.contact)}` : ''}</div>
              <p class="small" style="margin-top:4px">${nl2br(r.reason)}</p>
              <div class="small muted">Revisión / fin previsto: ${r.review_date ? fmt.date(r.review_date) : '—'} · Registrada por ${esc(r.author_name || '—')} el ${fmt.date(r.created_at)}</div>
            </div>
            <div class="row" style="gap:4px">
              <button type="button" class="btn-icon" data-edit aria-label="Editar">${icon('edit')}</button>
              <button type="button" class="btn-icon" data-del aria-label="Eliminar">${icon('trash')}</button>
            </div>
          </div>`).join('')}</div>`
        : emptyState({ icon: 'share', title: 'Sin derivaciones', text: 'No consta ninguna derivación a servicios externos.' })}
      </section>`;
    t.panel.querySelector('[data-new]').addEventListener('click', () => openReferralForm(null));
  };
  t.panel.addEventListener('click', async (e) => {
    const item = e.target.closest('[data-ref]');
    if (!item) return;
    const r = list.find((x) => x.id === Number(item.dataset.ref));
    if (e.target.closest('[data-edit]')) openReferralForm(r);
    const del = e.target.closest('[data-del]');
    if (del && await confirmDialog({ title: 'Eliminar derivación', message: `Se eliminará la derivación a ${r.target_center}.`, confirmLabel: 'Eliminar', danger: true })) {
      await busy(del, async () => { list = await post('referrals.delete', { id: r.id }); render(); });
    }
  });
  const openReferralForm = (r) => {
    const v = r || { origin_center: 'Agencia Simulada ALMA-Talent · CIFP Tony Gallardo', technician: session.user.name, status: 'abierta' };
    const listId = nextId();
    modal({
      title: r ? 'Editar derivación' : 'Nueva derivación externa',
      body: `<form class="form-grid form-cols" novalidate>
        <div class="field"><label for="rf-o">Centro derivante</label><input id="rf-o" class="input" name="origin_center" maxlength="160" value="${esc(v.origin_center || '')}"></div>
        <div class="field"><label for="rf-t">Técnico/a responsable</label><input id="rf-t" class="input" name="technician" maxlength="120" value="${esc(v.technician || '')}"></div>
        <div class="field"><label for="rf-c">Centro al que se deriva <span class="req">*</span></label><input id="rf-c" class="input" name="target_center" maxlength="160" list="${listId}" value="${esc(v.target_center || '')}"><datalist id="${listId}">${REFERRAL_TARGETS.map((x) => `<option value="${esc(x)}">`).join('')}</datalist></div>
        <div class="field"><label for="rf-k">Contacto</label><input id="rf-k" class="input" name="contact" maxlength="200" value="${esc(v.contact || '')}" placeholder="Persona, teléfono o correo"></div>
        <div class="field field-full"><label for="rf-r">Motivo técnico de la derivación <span class="req">*</span></label><textarea id="rf-r" name="reason" rows="4" maxlength="4000">${esc(v.reason || '')}</textarea></div>
        <div class="field"><label for="rf-d">Fecha prevista de finalización o revisión</label><input id="rf-d" class="input" type="date" name="review_date" value="${esc(v.review_date || '')}"></div>
        <div class="field"><label for="rf-s">Estado</label><select id="rf-s" name="status">${options(REFERRAL_STATUS, v.status)}</select></div>
        <p class="form-error field-full" hidden></p>
      </form>`,
      actions: [
        { label: 'Cancelar' },
        {
          label: 'Guardar', variant: 'primary', icon: 'check',
          onClick: async ({ close, body }) => {
            const form = body.querySelector('form');
            try {
              list = await post('referrals.save', { ...formValues(form), id: r?.id, client_id: t.c.id });
              toast('Derivación guardada', 'success');
              close();
              render();
            } catch (e) {
              showFormError(form, e.message);
            }
          },
        },
      ],
    });
  };
  render();
}

// --- Cuaderno de campo de la persona -------------------------------------------

function autonomyChartSVG(entries) {
  const pts = entries.filter((e) => e.autonomy).slice(0, 20).reverse();
  if (pts.length < 2) return '';
  const w = 600, h = 120, pad = 18;
  const step = (w - pad * 2) / (pts.length - 1);
  const y = (lv) => h - pad - ((lv - 1) / 3) * (h - pad * 2);
  const line = pts.map((p, i) => `${(pad + i * step).toFixed(1)},${y(p.autonomy).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 ${w} ${h}" class="autonomy-chart" role="img" aria-label="Evolución del nivel de autonomía">
    ${[1, 2, 3, 4].map((lv) => `<line x1="${pad}" x2="${w - pad}" y1="${y(lv)}" y2="${y(lv)}" style="stroke:var(--border)"/><text x="2" y="${y(lv) + 4}" style="font-size:10px;fill:var(--muted)">${lv}</text>`).join('')}
    <polyline points="${line}" fill="none" style="stroke:var(--brand-500)" stroke-width="2.5"/>
    ${pts.map((p, i) => `<circle cx="${(pad + i * step).toFixed(1)}" cy="${y(p.autonomy).toFixed(1)}" r="4" style="fill:var(--brand-600)"><title>${esc(fmt.date(p.date))}: ${esc(AUTONOMY[p.autonomy]?.label || '')}</title></circle>`).join('')}
  </svg>`;
}

async function renderNotebookTab(t) {
  const [data, feedback] = await Promise.all([
    get('interventions.list', { client_id: t.c.id, limit: 200 }),
    get('feedback.list', { client_id: t.c.id }),
  ]);
  if (!t.alive()) return;
  const entries = data.items;
  const general = feedback.filter((f) => !f.intervention_id);
  t.panel.innerHTML = `
    <section class="card">
      <header class="card-head">
        <h3>${icon('book')} Cuaderno de campo digital</h3>
        <div class="row" style="gap:6px">
          ${t.admin ? '' : `<a class="btn btn-primary btn-sm" href="#/diario/nuevo?cliente=${t.c.id}">${icon('plus')} Nuevo registro</a>`}
          <button type="button" class="btn btn-secondary btn-sm" data-print ${entries.length ? '' : 'disabled'}>${icon('download')} Resumen PDF</button>
        </div>
      </header>
      ${autonomyChartSVG(entries) ? `<p class="small muted">Evolución del nivel de autonomía (1 = apoyo total · 4 = plenamente autónomo/a)</p>${autonomyChartSVG(entries)}` : ''}
    </section>
    ${general.length ? `<section class="card"><h3 class="fieldset-title">${icon('message')} Feedback del taller</h3>${feedbackListHTML(general)}</section>` : ''}
    <div class="entries" data-list>${entries.length
      ? entries.map((it) => interventionCard(it, { showAuthor: true, showEval: t.admin })).join('')
      : `<div class="card">${emptyState({ icon: 'book', title: 'Sin registros', text: 'Los registros del cuaderno de campo de esta persona aparecerán aquí.' })}</div>`}</div>`;
  bindEntryClicks(t.panel.querySelector('[data-list]'), (id) => openInterventionDetail(id, { navigate: t.ctx.navigate, onChanged: () => renderNotebookTab(t) }));
  t.panel.querySelector('[data-print]').addEventListener('click', () => printNotebook(t.c, entries, feedback));
}

// --- Binomio ----------------------------------------------------------------------

function renderTeamTab({ c, panel, ctx }) {
  const teams = (c.teams || []).map((tm) => `
    <div class="list-item">
      <span class="avatar sm" style="--av:${esc(tm.color)}">${icon('users')}</span>
      <div class="list-item-body">
        <div class="list-item-title">${esc(tm.name)}</div>
        <div class="team-members">${(tm.members || []).map((mb) => `<span class="member-chip">${avatar(mb.name, mb.color, 'xs')}${esc(mb.name)}</span>`).join('')}</div>
      </div>
    </div>`).join('');
  const objectives = (c.objectives || []).map((o) => `
    <div class="mini-obj">
      <div class="mini-obj-title">${esc(o.title)}</div>
      <div class="mini-obj-sub">${esc(AREAS[o.area] || o.area)} · ${esc(OBJ_STATUS[o.status]?.label || o.status)}</div>
      ${progressBar(o.progress)}
    </div>`).join('');
  const recent = (c.recent || []).map((r) => `
    <div class="list-item" data-entry="${r.id}" style="cursor:pointer">
      ${avatar(r.user_name, r.user_color, 'sm')}
      <div class="list-item-body">
        <div class="row" style="gap:6px">${typeChip(r.type)}<span class="small muted">${fmt.dateShort(r.date)} · ${esc(r.user_name)}</span></div>
        <div class="list-item-sub" style="margin-top:4px">${esc(excerpt(r.excerpt, 140))}</div>
      </div>
    </div>`).join('');
  panel.innerHTML = `
    <section class="card">
      <div class="info-block"><h4>${icon('users')} Binomio asignado (preparadoras)</h4>${teams ? `<div class="list">${teams}</div>` : textBlock('', 'Sin binomio asignado: la docente lo asigna en «Binomios».')}</div>
      <div class="info-block"><h4>${icon('target')} Objetivos de esta semana</h4>${objectives || textBlock('', 'No hay objetivos semanales.')}</div>
      <div class="info-block"><h4>${icon('book')} Últimos registros</h4>${recent ? `<div class="list">${recent}</div>` : textBlock('', 'Todavía no hay registros.')}</div>
    </section>`;
  bindEntryClicks(panel, (id) => openInterventionDetail(id, { navigate: ctx.navigate }));
}

// ---------------------------------------------------------------------------
// PDF (impresión)
// ---------------------------------------------------------------------------

function personBlock(c) {
  return `<table><tbody>
    <tr><th>Persona usuaria</th><td>${esc(c.name)}</td><th>Código</th><td>${esc(c.code || '—')}</td></tr>
    <tr><th>Programa</th><td>${esc(c.program || '—')}</td><th>Taller</th><td>${esc(WORKSHOPS[c.workshop] || '—')}</td></tr>
  </tbody></table>`;
}

function printIPI(c, ipi, referrals) {
  const phases = phasesWithDefaults(ipi.phases);
  const pact = ipi.pact || {};
  const pactRow = (f) => `<tr><th>${esc(f.label)}</th><td>${isEmpty(pact[f.k]) ? '—' : valueText(f, pact[f.k])}</td></tr>`;
  printDocument(`
    <div class="report">
      ${reportHeader('Plan de Acción · IPI', `Estado: ${IPI_STATUS[ipi.status]?.label || 'Borrador'}${ipi.validated_at ? ` · validado el ${fmt.date(ipi.validated_at)} por ${ipi.validated_by_name || ''}` : ''}`)}
      ${personBlock(c)}
      <h2>4.1 Pacto de inicio del proceso</h2>
      <table><tbody>${PACT_SECTION.fields.map(pactRow).join('')}</tbody></table>
      <div class="report-sign report-sign-img">
        <div>${ipi.signature_user ? `<img src="${ipi.signature_user}" alt="">` : ''}Persona usuaria: ${esc(c.name)}</div>
        <div>${ipi.signature_prep ? `<img src="${ipi.signature_prep}" alt="">` : ''}Preparador/a: ${esc(pact.preparer || '')}</div>
      </div>
      ${ipi.signed_at ? `<p class="small">Firmado el ${fmt.dateTime(ipi.signed_at)}</p>` : ''}
      <h2>4.2 Matriz del Pacto del Plan de Acción</h2>
      <table><thead><tr><th>Fase</th>${PHASE_COLS.map(([, l]) => `<th>${esc(l)}</th>`).join('')}<th>Fecha</th><th>Estado</th></tr></thead>
        <tbody>${phases.map((p, i) => `<tr><td><strong>${i + 1}. ${esc(IPI_PHASES[i].title)}</strong></td>${PHASE_COLS.map(([k]) => `<td>${nl2br(p[k] || '')}</td>`).join('')}<td>${p.due_date ? fmt.date(p.due_date) : ''}</td><td>${esc(PHASE_STATUS[p.status]?.label || '')}${p.notes ? `<br>${esc(p.notes)}` : ''}</td></tr>`).join('')}</tbody></table>
      <h2>4.3 Derivaciones externas</h2>
      ${referrals.length ? `<table><thead><tr><th>Centro derivante</th><th>Técnico/a</th><th>Se deriva a</th><th>Contacto</th><th>Motivo técnico</th><th>Revisión / fin</th><th>Estado</th></tr></thead>
        <tbody>${referrals.map((r) => `<tr><td>${esc(r.origin_center)}</td><td>${esc(r.technician)}</td><td>${esc(r.target_center)}</td><td>${esc(r.contact)}</td><td>${nl2br(r.reason)}</td><td>${r.review_date ? fmt.date(r.review_date) : ''}</td><td>${esc(REFERRAL_STATUS[r.status]?.label || '')}</td></tr>`).join('')}</tbody></table>` : '<p>Sin derivaciones.</p>'}
      ${ipi.review_note ? `<h2>Observaciones de la docente</h2><p>${nl2br(ipi.review_note)}</p>` : ''}
      ${REPORT_FOOT}
    </div>`);
}

function printNotebook(c, entries, feedback) {
  const general = feedback.filter((f) => !f.intervention_id);
  const byEntry = (id) => feedback.filter((f) => f.intervention_id === id);
  const sorted = [...entries].sort((a, b) => (a.date < b.date ? -1 : 1));
  const avg = (() => {
    const xs = sorted.filter((e) => e.autonomy).map((e) => e.autonomy);
    return xs.length ? (xs.reduce((s, x) => s + x, 0) / xs.length).toLocaleString('es-ES', { maximumFractionDigits: 1 }) : '—';
  })();
  printDocument(`
    <div class="report">
      ${reportHeader('Resumen del Cuaderno de Campo', `${sorted.length} registros${sorted.length ? ` · del ${fmt.date(sorted[0].date)} al ${fmt.date(sorted[sorted.length - 1].date)}` : ''} · autonomía media ${avg}/4`)}
      ${personBlock(c)}
      <h2>Registros de sesión</h2>
      ${sorted.map((it) => `
        <div class="report-entry">
          <h3>${fmt.date(it.date)} · ${esc(TYPES[it.type]?.label || it.type)}${it.workshop ? ` · ${esc(WORKSHOPS[it.workshop])}` : ''} · ${esc(it.user_name)}${it.autonomy ? ` · Autonomía ${it.autonomy}/4 (${esc(AUTONOMY[it.autonomy]?.label || '')})` : ''}${it.highlighted ? ' · INCIDENCIA DESTACADA' : ''}</h3>
          <p><strong>Indicadores:</strong> ${Object.keys(it.indicators || {}).length ? indicatorsHTML(it.indicators).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') : '—'}<br><strong>Apoyos / SAAC:</strong> ${esc(supportsText(it.supports) || '—')}</p>
          <p>${esc(it.description)}</p>
          ${byEntry(it.id).map((f) => `<p class="fb">Feedback de ${esc(f.author_name || 'taller')}: ${esc(f.body)}</p>`).join('')}
          ${it.evaluation ? `<p class="fb">Evaluación docente: ${fmt.score(it.evaluation.score)}/10${it.evaluation.feedback ? ` — ${esc(it.evaluation.feedback)}` : ''}</p>` : ''}
        </div>`).join('') || '<p>Sin registros.</p>'}
      ${general.length ? `<h2>Feedback del taller</h2>${general.map((f) => `<div class="report-entry"><p>${esc(f.body)}</p><p class="fb">${esc(f.author_name || '')} · ${fmt.date(f.created_at)}</p></div>`).join('')}` : ''}
      ${REPORT_FOOT}
    </div>`);
}
