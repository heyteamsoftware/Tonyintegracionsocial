// Componentes comunes a trabajadoras y Dirección.
import { get, post, apiUrl, session } from '../api.js?v=2';
import {
  esc, nl2br, icon, badge, avatar, typeChip, progressBar, emptyState, skeleton, excerpt, options, linkifyPhones,
  modal, toast, confirmDialog, busy, formValues, showFormError, bindTabs, fmt, scoreClass, weekStart, addDays, localDateTimeValue,
  ACHIEVEMENT, AREAS, OBJ_STATUS, ANN_CATEGORIES, INC_SEVERITY, INC_CATEGORY, INC_STATUS, RUBRIC, LEVEL_NAMES,
  getTheme, setTheme,
} from '../ui.js?v=2';

// ---------------------------------------------------------------------------
// Preferencias (tema)
// ---------------------------------------------------------------------------

/** Fila de menú con el interruptor de modo oscuro; llama bindThemeToggle() tras insertarla. */
export function themeToggleItem() {
  const dark = getTheme() === 'dark';
  return `
    <li>
      <label class="switch" style="padding:12px 16px" data-theme-toggle>
        ${icon(dark ? 'moon' : 'sun')}
        <span style="flex:1">Modo oscuro</span>
        <input type="checkbox" ${dark ? 'checked' : ''} aria-label="Activar modo oscuro">
      </label>
    </li>`;
}

export function bindThemeToggle(root) {
  root.querySelector('[data-theme-toggle] input')?.addEventListener('change', (e) => {
    setTheme(e.target.checked ? 'dark' : 'light');
    const ic = e.target.closest('label').querySelector('.icon');
    ic?.replaceWith(document.createRange().createContextualFragment(icon(e.target.checked ? 'moon' : 'sun')).firstChild);
  });
}

// ---------------------------------------------------------------------------
// Diario de intervenciones
// ---------------------------------------------------------------------------

export function scorePill(score) {
  return `<span class="score-pill ${scoreClass(score)}">${fmt.score(score)}<small>/10</small></span>`;
}

export function interventionCard(it, { showAuthor = false, showEval = true, extra = '' } = {}) {
  const a = ACHIEVEMENT[it.achievement] || { label: '—', variant: 'gray' };
  const evalBadge = it.evaluation ? scorePill(it.evaluation.score) : badge('Pendiente de evaluar', 'gray');
  return `
    <article class="card entry ${it.highlighted ? 'entry-flag' : ''}" data-entry="${it.id}" tabindex="0" role="button" aria-label="Ver registro de ${esc(it.client_name)} del ${esc(fmt.date(it.date))}">
      <div class="entry-top">
        ${typeChip(it.type)}
        ${it.highlighted ? badge('Incidencia destacada', 'red', 'flag') : ''}
        <span class="entry-date">${fmt.dateWeek(it.date)}</span>
      </div>
      <h3 class="entry-title">
        ${showAuthor ? `${avatar(it.user_name, it.user_color, 'xs')} ${esc(it.user_name)} <span class="muted">·</span>` : ''}
        ${esc(it.client_name)}
      </h3>
      <p class="entry-text">${esc(excerpt(it.description, 200))}</p>
      <div class="entry-foot">
        ${badge(a.label, a.variant)}
        ${it.has_image ? `<span class="meta">${icon('image')}Imagen</span>` : ''}
        ${it.objective_title ? `<span class="meta">${icon('target')}${esc(excerpt(it.objective_title, 38))}</span>` : ''}
        <span class="spacer"></span>
        ${extra}
        ${showEval ? evalBadge : ''}
      </div>
    </article>`;
}

/** Abre el detalle al pulsar (o Enter) sobre cualquier [data-entry] dentro de container. */
export function bindEntryClicks(container, handler) {
  const open = (e) => {
    if (e.target.closest('button, a')) return;
    const card = e.target.closest('[data-entry]');
    if (card) handler(Number(card.dataset.entry), card);
  };
  container.addEventListener('click', open);
  container.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(e); });
}

export function evaluationHTML(it) {
  const e = it.evaluation;
  if (!e) {
    return `
      <div class="row">${icon('clipboard')}<strong>Evaluación</strong><span class="spacer"></span>${badge('Pendiente de evaluar', 'gray')}</div>
      <p class="small muted" style="margin-top:6px">Dirección revisará este registro con la rúbrica de calidad profesional.</p>`;
  }
  return `
    <div class="row">${icon('clipboard')}<strong>Evaluación de Dirección</strong><span class="spacer"></span>${scorePill(e.score)}</div>
    <div class="crit-bars" style="margin-top:12px">
      ${RUBRIC.map((c) => `
        <div class="crit-bar">
          <span>${esc(c.label)}</span>
          <strong>${esc(LEVEL_NAMES[e[c.key] - 1] || '')} · ${e[c.key]}/4</strong>
          ${progressBar(e[c.key] * 25, { label: false })}
        </div>`).join('')}
    </div>
    ${e.feedback ? `<div class="notice notice-info" style="margin-top:12px">${icon('message')}<div><strong>Retroalimentación</strong><br>${nl2br(e.feedback)}</div></div>` : ''}
    <p class="small muted" style="margin-top:8px">Evaluado por ${esc(e.evaluator_name || 'Dirección')} · ${fmt.dateTime(e.evaluated_at)}</p>`;
}

export async function openInterventionDetail(id, { onChanged, navigate } = {}) {
  const isAdmin = session.user.role === 'admin';
  const m = modal({ title: 'Registro de intervención', size: 'lg', body: skeleton([40, 140, 90]) });
  let it;
  try {
    it = await get('interventions.get', { id });
  } catch (e) {
    m.body.innerHTML = emptyState({ icon: 'alert', title: 'No disponible', text: e.message });
    return;
  }

  const render = () => {
    const isAuthor = it.user_id === session.user.id;
    const canEdit = isAuthor && !it.evaluation;
    const a = ACHIEVEMENT[it.achievement] || {};
    const imgSrc = it.has_image ? apiUrl('interventions.image', { id: it.id, v: it.updated_at || it.created_at }) : '';
    m.body.innerHTML = `
      <div class="stack-lg">
        <div class="row">${typeChip(it.type)} ${badge(a.label, a.variant)} ${it.highlighted ? badge('Incidencia destacada', 'red', 'flag') : ''}</div>
        <dl class="kv">
          <div><dt>Usuario atendido</dt><dd>${esc(it.client_name)}${it.client_code ? ` <span class="muted">· ${esc(it.client_code)}</span>` : ''}</dd></div>
          <div><dt>Fecha</dt><dd>${fmt.dateLong(it.date)}</dd></div>
          <div><dt>Redactado por</dt><dd>${esc(it.user_name)}</dd></div>
          <div><dt>Cuadrilla</dt><dd>${esc(it.team_name || '—')}</dd></div>
          <div><dt>Objetivo vinculado</dt><dd>${esc(it.objective_title || '—')}</dd></div>
          <div><dt>Duración</dt><dd>${it.duration_min ? `${it.duration_min} min` : '—'}</dd></div>
        </dl>
        <section>
          <h4 class="field-label" style="margin-bottom:6px">Descripción de la intervención</h4>
          <div class="prose">${nl2br(it.description)}</div>
        </section>
        ${imgSrc ? `<section><h4 class="field-label" style="margin-bottom:6px">Imagen adjunta</h4><img class="entry-image" loading="lazy" alt="Imagen adjunta al registro" src="${imgSrc}"></section>` : ''}
        ${(isAdmin || isAuthor) ? `<section class="card" style="background:var(--surface-2)">${evaluationHTML(it)}</section>` : ''}
        <p class="small muted">Registrado el ${fmt.dateTime(it.created_at)}${it.updated_at ? ` · última edición ${fmt.dateTime(it.updated_at)}` : ''}</p>
        <div class="row" style="justify-content:flex-end">
          ${(canEdit || isAdmin) ? `<button type="button" class="btn btn-danger-outline" data-delete>${icon('trash')} Eliminar</button>` : ''}
          ${canEdit ? `<button type="button" class="btn btn-secondary" data-edit>${icon('edit')} Editar</button>` : ''}
          ${isAdmin ? `<button type="button" class="btn btn-primary" data-evaluate>${icon('clipboard')} ${it.evaluation ? 'Editar evaluación' : 'Evaluar con rúbrica'}</button>` : ''}
        </div>
      </div>`;

    m.body.querySelector('.entry-image')?.addEventListener('click', () => window.open(imgSrc, '_blank', 'noopener'));
    m.body.querySelector('[data-edit]')?.addEventListener('click', () => { m.close(); navigate?.(`/diario/editar/${it.id}`); });
    m.body.querySelector('[data-evaluate]')?.addEventListener('click', () => openRubric(it, {
      onSaved: (updated) => { it = updated; render(); onChanged?.(updated); },
    }));
    m.body.querySelector('[data-delete]')?.addEventListener('click', async (e) => {
      const ok = await confirmDialog({ title: 'Eliminar registro', message: 'El registro y su imagen se eliminarán definitivamente. ¿Continuar?', confirmLabel: 'Eliminar', danger: true });
      if (!ok) return;
      await busy(e.target.closest('button'), async () => {
        await post('interventions.delete', { id: it.id });
        toast('Registro eliminado', 'success');
        m.close();
        onChanged?.(null);
      });
    });
  };
  render();
}

const QUICK_FEEDBACK = [
  'Buena descripción objetiva de los hechos.',
  'Evita juicios de valor: describe conductas observables.',
  'Incluye la respuesta del usuario a la intervención.',
  'Relaciona la actuación con el objetivo de la semana.',
  'Añade una valoración y una propuesta de mejora.',
  'Cuida la confidencialidad: usa iniciales o el código del usuario.',
  'Emplea terminología técnica propia del ámbito.',
];

export function openRubric(it, { onSaved, hasNext = false } = {}) {
  const e = it.evaluation || {};
  const a = ACHIEVEMENT[it.achievement] || {};
  const body = `
    <form class="rubric" novalidate>
      <div class="card" style="background:var(--surface-2)">
        <div class="row">${avatar(it.user_name, it.user_color, 'sm')}<strong>${esc(it.user_name)}</strong><span class="muted">· ${esc(it.client_name)}</span><span class="spacer"></span>${typeChip(it.type)}</div>
        <p class="small muted" style="margin-top:6px">${fmt.dateLong(it.date)} · Logro: ${esc(a.label || '—')}${it.highlighted ? ' · <strong style="color:var(--red-700)">Incidencia destacada</strong>' : ''}</p>
        <div class="prose" style="margin-top:8px;max-height:220px;overflow:auto">${nl2br(it.description)}</div>
        ${it.has_image ? `<a class="link row" style="margin-top:8px" target="_blank" rel="noopener" href="${apiUrl('interventions.image', { id: it.id })}">${icon('image')} Ver imagen adjunta</a>` : ''}
      </div>
      ${RUBRIC.map((c) => `
        <fieldset class="criterion">
          <legend><h4>${esc(c.label)}</h4></legend>
          <p class="hint">${esc(c.hint)}</p>
          <div class="levels">
            ${c.levels.map((txt, i) => `
              <label class="level">
                <input type="radio" name="${c.key}" value="${i + 1}" ${e[c.key] === i + 1 ? 'checked' : ''}>
                <b><i>${i + 1}</i>${esc(LEVEL_NAMES[i])}</b>
                <small>${esc(txt)}</small>
              </label>`).join('')}
          </div>
        </fieldset>`).join('')}
      <div class="rubric-score">
        <div><span class="eyebrow">Nota resultante</span><br><strong data-score>—</strong> <span class="muted">/ 10</span></div>
        <span class="spacer"></span>
        <span class="small muted" data-missing></span>
      </div>
      <div class="field">
        <label for="rubric-fb-${it.id}">Retroalimentación para la trabajadora</label>
        <div class="chips">${QUICK_FEEDBACK.map((q) => `<button type="button" class="chip-btn" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
        <textarea id="rubric-fb-${it.id}" name="feedback" rows="4" placeholder="Comentario constructivo sobre el registro…">${esc(e.feedback || '')}</textarea>
      </div>
    </form>`;

  const save = async (close, next) => {
    const form = m.body.querySelector('form');
    const v = formValues(form);
    if (RUBRIC.some((c) => !v[c.key])) {
      toast('Puntúa los cuatro criterios de la rúbrica.', 'warning');
      return;
    }
    const updated = await post('interventions.evaluate', { intervention_id: it.id, ...v });
    toast('Evaluación guardada', 'success');
    close();
    onSaved?.(updated, { next });
  };

  const actions = [{ label: 'Cancelar' }];
  if (hasNext) actions.push({ label: 'Guardar y siguiente', variant: 'secondary', onClick: ({ close }) => save(close, true) });
  actions.push({ label: 'Guardar evaluación', variant: 'primary', icon: 'check', onClick: ({ close }) => save(close, false) });

  const m = modal({ title: it.evaluation ? 'Editar evaluación' : 'Evaluar intervención', size: 'lg', body, backdrop: false, actions });
  const form = m.body.querySelector('form');
  const scoreEl = form.querySelector('[data-score]');
  const missingEl = form.querySelector('[data-missing]');
  const update = () => {
    const v = formValues(form);
    const vals = RUBRIC.map((c) => Number(v[c.key]) || 0);
    const missing = vals.filter((x) => !x).length;
    const sum = vals.reduce((s, x) => s + x, 0);
    scoreEl.textContent = missing ? '—' : fmt.score((sum / 16) * 10);
    missingEl.textContent = missing ? `Faltan ${missing} criterio${missing > 1 ? 's' : ''}` : '';
  };
  form.addEventListener('change', update);
  form.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => {
    const ta = form.querySelector('textarea');
    ta.value = (ta.value.trim() ? ta.value.trim() + '\n' : '') + b.dataset.q;
    ta.focus();
  }));
  update();
  return m;
}

// ---------------------------------------------------------------------------
// Ficha de usuario IFC+21 y protocolo SOS
// ---------------------------------------------------------------------------

const hasText = (v) => typeof v === 'string' && v.trim() !== '';
const textBlock = (v, empty = 'Sin información registrada.') => (hasText(v)
  ? `<div class="prose">${nl2br(v)}</div>`
  : `<p class="prose prose-empty">${esc(empty)}</p>`);

export function clientProfileHTML(c, { admin = false } = {}) {
  const age = fmt.age(c.birth_date);
  const id = `cp${c.id}`;
  const sub = [c.code, c.group_name, age != null ? `${age} años` : ''].filter(Boolean).map(esc).join(' · ');
  const health = (hasText(c.allergies) || hasText(c.medication)) ? `
    <div class="health-strip">
      ${hasText(c.allergies) ? `<div class="health-alert allergy">${icon('alert')}<div><strong>Alergias</strong><p>${esc(c.allergies)}</p></div></div>` : ''}
      ${hasText(c.medication) ? `<div class="health-alert meds">${icon('pill')}<div><strong>Medicación</strong><p>${esc(c.medication)}</p></div></div>` : ''}
    </div>` : '';

  const teams = (c.teams || []).map((t) => `
    <div class="list-item">
      <span class="avatar sm" style="--av:${esc(t.color)}">${icon('users')}</span>
      <div class="list-item-body">
        <div class="list-item-title">${esc(t.name)}</div>
        <div class="team-members">${(t.members || []).map((mb) => `<span class="member-chip">${avatar(mb.name, mb.color, 'xs')}${esc(mb.name)}</span>`).join('')}</div>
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
        <div class="row" style="gap:6px">${typeChip(r.type)}${Number(r.highlighted) ? badge('Destacada', 'red', 'flag') : ''}<span class="small muted">${fmt.dateShort(r.date)} · ${esc(r.user_name)}</span></div>
        <div class="list-item-sub" style="margin-top:4px">${esc(excerpt(r.excerpt, 140))}</div>
      </div>
    </div>`).join('');

  return `
    <div class="stack">
      <section class="card profile-head">
        ${avatar(c.name, '#0B7A6E', 'xl')}
        <div>
          <h2>${esc(c.name)}</h2>
          ${sub ? `<p class="sub">${sub}</p>` : ''}
          ${admin
            ? (c.active ? '' : `<div style="margin-top:6px">${badge('Ficha desactivada', 'gray')}</div>`)
            : `<span class="readonly-note">${icon('lock')} Ficha de solo lectura · Información confidencial</span>`}
        </div>
      </section>
      ${health}
      <div data-tabs class="stack">
        <div class="seg seg-block" role="tablist" aria-label="Secciones de la ficha">
          <button type="button" role="tab" aria-controls="${id}-g" class="active">General</button>
          <button type="button" role="tab" aria-controls="${id}-a">Apoyos</button>
          <button type="button" role="tab" aria-controls="${id}-s">Salud</button>
          <button type="button" role="tab" aria-controls="${id}-e">Equipo</button>
        </div>
        <div class="tab-panels">
          <section class="card" role="tabpanel" id="${id}-g">
            <div class="info-block"><h4>${icon('info')} Datos generales</h4>${textBlock(c.general_info)}</div>
            <div class="info-block"><h4>${icon('message')} Comunicación</h4>${textBlock(c.communication)}</div>
            <div class="info-block"><h4>${icon('sparkles')} Intereses y motivadores</h4>${textBlock(c.interests)}</div>
          </section>
          <section class="card" role="tabpanel" id="${id}-a" hidden>
            <div class="info-block"><h4>${icon('heart')} Necesidades de apoyo</h4>${textBlock(c.support_needs)}</div>
            <div class="info-block"><h4>${icon('alert')} Señales de alerta</h4>${textBlock(c.crisis_signs)}</div>
            <div class="info-block"><h4>${icon('activity')} Posibles desencadenantes</h4>${textBlock(c.crisis_triggers)}</div>
          </section>
          <section class="card" role="tabpanel" id="${id}-s" hidden>
            <div class="info-block"><h4>${icon('alert')} Alergias</h4>${textBlock(c.allergies, 'No constan alergias.')}</div>
            <div class="info-block"><h4>${icon('pill')} Medicación</h4>${textBlock(c.medication, 'No consta medicación.')}</div>
            <div class="info-block"><h4>${icon('heart')} Otras observaciones de salud</h4>${textBlock(c.health_notes)}</div>
            <div class="info-block"><h4>${icon('phone')} Contacto de emergencia</h4>${hasText(c.emergency_contact) ? `<div class="prose">${linkifyPhones(c.emergency_contact)}</div>` : textBlock('')}</div>
          </section>
          <section class="card" role="tabpanel" id="${id}-e" hidden>
            <div class="info-block"><h4>${icon('users')} Cuadrilla asignada</h4>${teams ? `<div class="list">${teams}</div>` : textBlock('', 'Sin cuadrilla asignada.')}</div>
            <div class="info-block"><h4>${icon('target')} Objetivos de esta semana</h4>${objectives || textBlock('', 'No hay objetivos para esta semana.')}</div>
            <div class="info-block"><h4>${icon('book')} Últimos registros del equipo</h4>${recent ? `<div class="list">${recent}</div>` : textBlock('', 'Todavía no hay registros.')}</div>
          </section>
        </div>
      </div>
    </div>`;
}

export function bindClientProfile(container, { navigate } = {}) {
  const tabs = container.querySelector('[data-tabs]');
  if (tabs) bindTabs(tabs);
  bindEntryClicks(container, (id) => openInterventionDetail(id, { navigate }));
}

const DEFAULT_PROTOCOL = [
  'Mantén la calma. Habla despacio, con voz tranquila y frases cortas.',
  'Reduce estímulos: aleja al usuario del ruido, del público o de lo que ha provocado la situación.',
  'Garantiza la seguridad: retira objetos peligrosos y no dejes solo al usuario.',
  'No lo sujetes ni fuerces el contacto físico salvo peligro inminente.',
  'Avisa inmediatamente al profesorado responsable.',
  'Si hay riesgo para la salud o la integridad física, llama al 112.',
  'Cuando la situación se estabilice, registra la incidencia en la aplicación.',
];

const lines = (v) => String(v || '').split('\n').map((s) => s.replace(/^\s*(\d+[.)-]?|[-•*])\s+/, '').trim()).filter(Boolean);

export function openSOS(c) {
  const steps = lines(c.crisis_protocol);
  const specific = steps.length > 0;
  const list = (v) => (lines(v).length ? `<ul class="sos-list">${lines(v).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : '<p class="muted">Sin información registrada.</p>');
  const body = `
    <p class="sos-calm">Mantén la calma. Prioriza la seguridad del usuario, la tuya y la de quienes estén cerca.</p>
    <a class="btn btn-danger btn-lg btn-block" href="tel:112">${icon('phone')} Llamar al 112</a>
    <section class="sos-section">
      <h3>${specific ? 'Pasos de actuación' : 'Pautas generales de actuación'}</h3>
      ${specific ? '' : '<p class="small muted" style="margin-bottom:8px">Esta ficha no tiene protocolo específico: sigue las pautas generales y avisa a Dirección.</p>'}
      <ol class="sos-steps">${(specific ? steps : DEFAULT_PROTOCOL).map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
    </section>
    ${lines(c.crisis_avoid).length ? `<section class="sos-section sos-avoid"><h3>Qué NO hacer</h3>${list(c.crisis_avoid)}</section>` : ''}
    <div class="sos-grid sos-section">
      <section><h3>Señales de alerta</h3>${list(c.crisis_signs)}</section>
      <section><h3>Desencadenantes</h3>${list(c.crisis_triggers)}</section>
    </div>
    <section class="sos-section">
      <h3>Salud</h3>
      <div class="health-strip">
        ${hasText(c.allergies) ? `<div class="health-alert allergy">${icon('alert')}<div><strong>Alergias</strong><p>${esc(c.allergies)}</p></div></div>` : ''}
        ${hasText(c.medication) ? `<div class="health-alert meds">${icon('pill')}<div><strong>Medicación</strong><p>${esc(c.medication)}</p></div></div>` : ''}
        ${!hasText(c.allergies) && !hasText(c.medication) ? '<p class="muted">No constan alergias ni medicación.</p>' : ''}
      </div>
    </section>
    <section class="sos-section">
      <h3>Contacto de emergencia</h3>
      <div class="sos-contact">${hasText(c.emergency_contact) ? linkifyPhones(c.emergency_contact) : '<span class="muted">No registrado. Contacta con Dirección.</span>'}</div>
    </section>
    <button type="button" class="btn btn-secondary btn-lg btn-block sos-section" data-incident>${icon('file')} Registrar incidencia</button>`;

  const m = modal({
    title: 'Protocolo de emergencia',
    size: 'full',
    className: 'sos',
    headHTML: `<div class="sos-title" style="flex:1">${icon('siren')}<div><h2 style="font-size:18px">Protocolo de emergencia</h2><small>${esc(c.name)}${c.code ? ` · ${esc(c.code)}` : ''}</small></div></div>`,
    body,
  });
  m.body.querySelector('[data-incident]').addEventListener('click', () => openIncidentForm({
    clients: [{ id: c.id, name: c.name }], clientId: c.id, severity: 'alta',
  }));
}

// ---------------------------------------------------------------------------
// Incidencias
// ---------------------------------------------------------------------------

export async function openIncidentForm({ clientId = '', clients = null, severity = 'media', onSaved } = {}) {
  if (!clients) {
    try { clients = await get('clients.list'); } catch { clients = []; }
  }
  const now = localDateTimeValue();
  const body = `
    <form class="form-grid" novalidate>
      <div class="notice notice-info">${icon('info')}<span>Si hay riesgo inmediato, atiende primero la situación y llama al 112. Registra la incidencia en cuanto sea posible.</span></div>
      <div class="field-row">
        <div class="field"><label for="inc-client">Usuario implicado</label><select id="inc-client" name="client_id">${options(clients.map((c) => [c.id, c.name]), clientId, { empty: '— Ninguno / incidencia general —' })}</select></div>
        <div class="field"><label for="inc-when">Fecha y hora</label><input id="inc-when" type="datetime-local" name="occurred_at" value="${now}" max="${now}"></div>
      </div>
      <div class="field"><span class="field-label">Gravedad</span>
        <div class="seg seg-block" role="radiogroup" aria-label="Gravedad">${Object.entries(INC_SEVERITY).map(([k, v]) => `<label><input type="radio" name="severity" value="${k}" ${k === severity ? 'checked' : ''}>${esc(v.label)}</label>`).join('')}</div>
      </div>
      <div class="field-row">
        <div class="field"><label for="inc-cat">Categoría</label><select id="inc-cat" name="category">${options(INC_CATEGORY, 'conducta')}</select></div>
        <div class="field"><label for="inc-title">Título breve <span class="req">*</span></label><input id="inc-title" name="title" maxlength="160" placeholder="Ej.: Crisis de ansiedad en el autobús"></div>
      </div>
      <div class="field"><label for="inc-desc">¿Qué ha ocurrido? <span class="req">*</span></label><textarea id="inc-desc" name="description" rows="5" placeholder="Describe los hechos de forma objetiva: antecedentes, conducta observada, duración…"></textarea></div>
      <div class="field"><label for="inc-actions">Actuación realizada</label><textarea id="inc-actions" name="actions_taken" rows="3" placeholder="Qué hicisteis, a quién se avisó y cómo terminó la situación."></textarea></div>
      <p class="form-error" hidden></p>
    </form>`;
  modal({
    title: 'Reportar incidencia',
    size: 'lg',
    body,
    backdrop: false,
    actions: [
      { label: 'Cancelar' },
      {
        label: 'Enviar a Dirección', variant: 'danger', icon: 'alert',
        onClick: async ({ close, body: b }) => {
          const form = b.querySelector('form');
          const v = formValues(form);
          if (!v.title.trim() || v.description.trim().length < 10) {
            showFormError(form, 'Pon un título y describe lo ocurrido (mínimo 10 caracteres).');
            return;
          }
          try {
            const saved = await post('incidents.save', v);
            toast('Incidencia enviada a Dirección', 'success');
            close();
            onSaved?.(saved);
          } catch (e) {
            showFormError(form, e.message);
          }
        },
      },
    ],
  });
}

export function incidentCard(inc, { admin = false } = {}) {
  const sev = INC_SEVERITY[inc.severity] || { label: inc.severity, variant: 'gray' };
  const st = INC_STATUS[inc.status] || { label: inc.status, variant: 'gray' };
  return `
    <article class="card incident sev-${esc(inc.severity)} ${admin ? 'is-clickable' : ''}" data-incident="${inc.id}" ${admin ? 'tabindex="0" role="button"' : ''}>
      <div class="entry-top">
        ${badge(st.label, st.variant)}
        ${badge(`Gravedad ${sev.label.toLowerCase()}`, sev.variant)}
        ${badge(INC_CATEGORY[inc.category] || inc.category, 'gray')}
        <span class="entry-date">${fmt.dateTime(inc.occurred_at)}</span>
      </div>
      <h3 class="entry-title">${esc(inc.title)}</h3>
      <p class="entry-text">${esc(excerpt(inc.description, 240))}</p>
      <div class="entry-foot">
        ${admin ? `<span class="meta">${icon('user')}${esc(inc.user_name)}</span>` : ''}
        ${inc.client_name ? `<span class="meta">${icon('idcard')}${esc(inc.client_name)}</span>` : ''}
      </div>
      ${hasText(inc.resolution) ? `<div class="notice notice-success" style="margin-top:12px">${icon('check')}<div><strong>Respuesta de Dirección</strong><br>${nl2br(inc.resolution)}</div></div>` : ''}
    </article>`;
}

// ---------------------------------------------------------------------------
// Comunicados
// ---------------------------------------------------------------------------

export function announcementCard(a, { admin = false, total = 0 } = {}) {
  const cat = ANN_CATEGORIES[a.category] || ANN_CATEGORIES.noticia;
  const unread = !admin && !a.read_at;
  const long = (a.body || '').length > 420;
  const foot = admin
    ? `<button type="button" class="btn btn-secondary btn-sm" data-readers>${icon('eye')} Leído por ${a.read_count ?? 0}/${total}</button>
       <span class="spacer"></span>
       <button type="button" class="btn btn-ghost btn-sm" data-edit>${icon('edit')} Editar</button>
       <button type="button" class="btn btn-ghost btn-sm" data-delete style="color:var(--red-700)">${icon('trash')} Eliminar</button>`
    : (a.read_at
      ? `<span class="read-ok">${icon('check')} Lectura confirmada · ${fmt.dateTime(a.read_at)}</span>`
      : `<button type="button" class="btn btn-primary btn-sm" data-read>${icon('check')} He leído este comunicado</button>`);
  return `
    <article class="card ann ${unread ? 'unread' : ''}" data-ann="${a.id}">
      <div class="ann-head">
        ${badge(cat.label, cat.variant, cat.icon)}
        ${Number(a.pinned) ? badge('Fijado', 'gray', 'pin') : ''}
        ${unread ? badge('Nuevo', 'blue') : ''}
      </div>
      <h3>${esc(a.title)}</h3>
      <p class="ann-meta">${esc(a.author_name || 'Dirección')} · ${fmt.dateTime(a.created_at)}${a.updated_at ? ' · actualizado' : ''}</p>
      <div class="ann-body ${long ? 'clamp' : ''}">${nl2br(a.body)}</div>
      ${long ? '<button type="button" class="btn btn-ghost btn-sm" data-expand>Leer completo</button>' : ''}
      <div class="ann-foot">${foot}</div>
    </article>`;
}

// ---------------------------------------------------------------------------
// Objetivos
// ---------------------------------------------------------------------------

export function objectiveCard(o, { canUpdate = true, admin = false } = {}) {
  const st = OBJ_STATUS[o.status] || OBJ_STATUS.pendiente;
  return `
    <article class="card objective" data-objective="${o.id}">
      <div class="objective-head">${badge(AREAS[o.area] || o.area, 'teal')}${badge(st.label, st.variant)}</div>
      <h4>${esc(o.title)}</h4>
      ${hasText(o.description) ? `<p class="desc">${nl2br(o.description)}</p>` : ''}
      ${progressBar(o.progress)}
      <div class="objective-foot">
        <span>${o.updated_at ? `Actualizado por ${esc(o.updated_by_name || '—')} · ${fmt.relative(o.updated_at)}` : 'Sin actualizaciones todavía'}</span>
        <span class="spacer"></span>
        <button type="button" class="btn btn-ghost btn-sm" data-logs>${icon('history')} Historial</button>
        ${canUpdate ? `<button type="button" class="btn btn-secondary btn-sm" data-progress>${icon('activity')} Actualizar</button>` : ''}
        ${admin ? `<button type="button" class="btn-icon" data-edit aria-label="Editar objetivo" title="Editar">${icon('edit')}</button><button type="button" class="btn-icon" data-delete aria-label="Eliminar objetivo" title="Eliminar">${icon('trash')}</button>` : ''}
      </div>
    </article>`;
}

function logsHTML(list) {
  if (!list.length) return '<p class="small muted">Todavía no hay actualizaciones.</p>';
  return `<div class="list">${list.map((l) => `
    <div class="list-item">
      ${avatar(l.user_name || '—', l.user_color, 'sm')}
      <div class="list-item-body">
        <div class="row" style="gap:6px"><strong style="font-size:14px">${esc(l.user_name || '—')}</strong>${badge(`${l.progress}%`, 'blue')}${badge(OBJ_STATUS[l.status]?.label || l.status, OBJ_STATUS[l.status]?.variant || 'gray')}<span class="small muted">${fmt.relative(l.created_at)}</span></div>
        ${hasText(l.note) ? `<div class="list-item-sub" style="margin-top:4px">${nl2br(l.note)}</div>` : ''}
      </div>
    </div>`).join('')}</div>`;
}

export function openObjectiveLogs(o) {
  const m = modal({ title: 'Historial del objetivo', body: `<p style="font-weight:600;margin-bottom:12px">${esc(o.title)}</p><div data-logs>${skeleton([44, 44])}</div>` });
  get('objectives.logs', { id: o.id })
    .then((list) => { m.body.querySelector('[data-logs]').innerHTML = logsHTML(list); })
    .catch((e) => { m.body.querySelector('[data-logs]').innerHTML = `<p class="form-error">${esc(e.message)}</p>`; });
}

export function openObjectiveProgress(o, { onSaved } = {}) {
  const body = `
    <form class="form-grid" novalidate>
      <div>
        <span class="eyebrow">${esc(AREAS[o.area] || '')}</span>
        <h3 style="font-size:17px;margin-top:2px">${esc(o.title)}</h3>
        <p class="small muted">${esc(o.team_name || '')}${o.client_name ? ` · ${esc(o.client_name)}` : ''}</p>
      </div>
      <div class="big-progress" data-out>${o.progress}%</div>
      <input type="range" name="progress" min="0" max="100" step="5" value="${o.progress}" aria-label="Progreso del objetivo">
      <div class="chips" style="justify-content:center">${[0, 25, 50, 75, 100].map((v) => `<button type="button" class="chip-btn" data-set="${v}">${v}%</button>`).join('')}</div>
      <div class="field"><label for="obj-status">Estado</label><select id="obj-status" name="status"><option value="">Automático según el progreso</option>${options(OBJ_STATUS, '')}</select></div>
      <div class="field"><label for="obj-note">Observaciones</label><textarea id="obj-note" name="note" rows="3" placeholder="¿Qué avances o dificultades habéis observado?"></textarea></div>
      <div><h4 class="field-label" style="margin-bottom:6px">Historial</h4><div data-logs>${skeleton([40, 40])}</div></div>
    </form>`;
  const m = modal({
    title: 'Actualizar progreso',
    body,
    backdrop: false,
    actions: [
      { label: 'Cancelar' },
      {
        label: 'Guardar progreso', variant: 'primary', icon: 'check',
        onClick: async ({ close, body: b }) => {
          const v = formValues(b.querySelector('form'));
          const saved = await post('objectives.progress', { id: o.id, ...v });
          toast('Progreso actualizado', 'success');
          close();
          onSaved?.(saved);
        },
      },
    ],
  });
  const range = m.body.querySelector('[name=progress]');
  const out = m.body.querySelector('[data-out]');
  range.addEventListener('input', () => { out.textContent = `${range.value}%`; });
  m.body.querySelectorAll('[data-set]').forEach((b) => b.addEventListener('click', () => { range.value = b.dataset.set; out.textContent = `${range.value}%`; }));
  get('objectives.logs', { id: o.id })
    .then((list) => { m.body.querySelector('[data-logs]').innerHTML = logsHTML(list.slice(0, 5)); })
    .catch(() => { m.body.querySelector('[data-logs]').innerHTML = ''; });
}

export function weekNavHTML(week) {
  const current = weekStart();
  return `
    <div class="week-nav card" style="padding:8px">
      <button type="button" class="btn-icon" data-week="${addDays(week, -7)}" aria-label="Semana anterior">${icon('left')}</button>
      <div class="week-label">
        <strong>Semana del ${esc(fmt.weekRange(week))}</strong>
        ${week === current ? '<span>Semana actual</span>' : `<button type="button" class="btn btn-ghost btn-sm" data-week="${current}">Ir a la semana actual</button>`}
      </div>
      <button type="button" class="btn-icon" data-week="${addDays(week, 7)}" aria-label="Semana siguiente">${icon('right')}</button>
    </div>`;
}

// ---------------------------------------------------------------------------
// Cuenta
// ---------------------------------------------------------------------------

/**
 * Con quién se ha entrado a la vez (acceso por Grupos): permite cambiar al
 * momento quién es la autora activa de lo que se registre a partir de ahora.
 */
export function openSessionSwitcher(user, { onSwitched } = {}) {
  const all = [{ id: user.id, name: user.name, color: user.color }, ...user.session_mates];
  const body = `
    <p class="muted">Habéis entrado juntas en esta tablet. Elige quién va a registrar ahora.</p>
    <div class="pick-list">
      ${all.map((u) => `
        <label class="pick ${u.id === user.id ? 'is-active' : ''}">
          <input type="radio" name="active-user" value="${u.id}" ${u.id === user.id ? 'checked' : ''}>
          ${avatar(u.name, u.color, 'sm')}
          <span class="pick-body"><strong>${esc(u.name)}</strong>${u.id === user.id ? '<span>Actuando ahora</span>' : ''}</span>
        </label>`).join('')}
    </div>
    <button type="button" class="btn btn-ghost btn-sm" data-leave style="margin-top:6px">${icon('logout')} Ya no trabajo en esta tablet</button>`;
  const m = modal({
    title: 'Cambiar de persona',
    size: 'sm',
    body,
    actions: [
      { label: 'Cancelar' },
      {
        label: 'Cambiar', variant: 'primary',
        onClick: async ({ close }) => {
          const id = Number(m.body.querySelector('input[name=active-user]:checked')?.value);
          if (!id || id === user.id) { close(); return; }
          const r = await post('auth.switch', { user_id: id });
          toast(`Ahora estás actuando como ${r.user.name}`, 'success');
          close();
          onSwitched?.(r.user);
        },
      },
    ],
  });
  m.body.querySelector('[data-leave]').addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Salir de esta tablet', message: 'Dejarás de aparecer como conectada en esta sesión compartida. Tu compañera seguirá trabajando con normalidad.', confirmLabel: 'Salir' });
    if (!ok) return;
    const r = await post('auth.leave', { user_id: user.id });
    m.close();
    onSwitched?.(r.user);
  });
}

// ---------------------------------------------------------------------------
// Búsqueda global
// ---------------------------------------------------------------------------

/** Un usuario IFC+21, trabajadora o cuadrilla que puede tocarse para navegar a su ficha. */
function searchRow(name, sub, color, onClick) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'list-item search-row';
  el.innerHTML = `${avatar(name, color, 'sm')}<div class="list-item-body"><div class="list-item-title">${esc(name)}</div>${sub ? `<div class="list-item-sub">${esc(sub)}</div>` : ''}</div>${icon('right')}`;
  el.addEventListener('click', onClick);
  return el;
}

export async function openGlobalSearch(ctx) {
  const isAdmin = ctx.user.role === 'admin';
  const m = modal({
    title: 'Buscar',
    size: 'lg',
    body: `
      <input class="input" type="search" placeholder="Nombre de una alumna o de un usuario IFC+21…" data-gs-input autocomplete="off" aria-label="Buscar">
      <div data-gs-results style="margin-top:14px">${skeleton([48, 48, 48])}</div>`,
    actions: [{ label: 'Cerrar' }],
  });
  const input = m.body.querySelector('[data-gs-input]');
  const results = m.body.querySelector('[data-gs-results]');

  let clients = [];
  let workers = [];
  let teams = [];
  try {
    const loads = [get('clients.list')];
    if (isAdmin) loads.push(get('users.list'), get('teams.list'));
    const loaded = await Promise.all(loads);
    clients = loaded[0];
    if (isAdmin) {
      workers = loaded[1].filter((u) => u.role === 'worker');
      teams = loaded[2];
    }
  } catch (e) {
    results.innerHTML = `<p class="form-error">${esc(e.message)}</p>`;
    return;
  }
  if (!m.el.isConnected) return; // se cerró mientras cargaba

  const render = (q) => {
    const n = q.trim().toLowerCase();
    const match = (list) => (n ? list.filter((x) => x.name.toLowerCase().includes(n)) : list).slice(0, 8);
    const mc = match(clients);
    const mw = isAdmin ? match(workers) : [];
    const mt = isAdmin ? match(teams) : [];

    if (!mc.length && !mw.length && !mt.length) {
      results.innerHTML = emptyState({ icon: 'search', title: 'Sin resultados', text: 'Prueba con otro nombre.' });
      return;
    }
    results.innerHTML = '';
    const addSection = (title, rows) => {
      if (!rows.length) return;
      const h = document.createElement('p');
      h.className = 'eyebrow';
      h.style.margin = '14px 4px 4px';
      h.textContent = title;
      results.appendChild(h);
      const wrap = document.createElement('div');
      wrap.className = 'list';
      rows.forEach((r) => wrap.appendChild(r));
      results.appendChild(wrap);
    };
    addSection('Usuarios IFC+21', mc.map((c) => searchRow(c.name, c.code, '#0B7A6E', () => { m.close(); ctx.navigate(`/usuarios/${c.id}`); })));
    addSection('Trabajadoras', mw.map((w) => searchRow(w.name, w.position, w.color, () => { m.close(); ctx.navigate(`/plantilla?q=${encodeURIComponent(w.name)}`); })));
    addSection('Cuadrillas', mt.map((t) => searchRow(t.name, t.client_name, t.color, () => { m.close(); ctx.navigate('/cuadrillas'); })));
  };

  input.addEventListener('input', () => render(input.value));
  render('');
  setTimeout(() => input.focus(), 60);
}

export function canOfferInstall() {
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (standalone) return false;
  return !!window.__installPrompt || /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export async function installApp() {
  const prompt = window.__installPrompt;
  if (prompt) {
    prompt.prompt();
    const choice = await prompt.userChoice;
    window.__installPrompt = null;
    if (choice.outcome === 'accepted') toast('Aplicación instalada en tu dispositivo', 'success');
    return;
  }
  modal({
    title: 'Instalar en iPhone o iPad',
    size: 'sm',
    body: `<ol class="sos-list" style="font-size:15px;gap:8px">
      <li>Abre esta web en <strong>Safari</strong>.</li>
      <li>Pulsa el botón <strong>Compartir</strong> (cuadrado con flecha).</li>
      <li>Elige <strong>«Añadir a pantalla de inicio»</strong> y confirma.</li>
    </ol>`,
    actions: [{ label: 'Entendido', variant: 'primary' }],
  });
}
