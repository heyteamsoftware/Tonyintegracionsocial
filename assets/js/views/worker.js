// Vistas del preparador/a laboral (alumnado de 1.º GS Integración Social).
import { get, post, postForm, apiUrl } from '../api.js?v=3';
import {
  esc, icon, badge, avatar, avatarStack, progressBar, statusPill, emptyState, skeleton, options,
  toast, confirmDialog, busy, formValues, showFormError, fmt, isoDate, addDays, weekStart, poll, debounce, compressImage,
  TYPES, ACHIEVEMENT, AREAS, WORKSHOPS, INDICATORS, INDICATOR_VALUES, AUTONOMY, SUPPORTS, IPI_STATUS,
} from '../ui.js?v=3';
import {
  interventionCard, bindEntryClicks, openInterventionDetail, openSOS,
  openIncidentForm, incidentCard, announcementCard, objectiveCard, openObjectiveProgress, openObjectiveLogs,
  weekNavHTML, canOfferInstall, installApp, themeToggleItem, contrastToggleItem, bindThemeToggle,
} from './shared.js?v=3';
import { renderClientFile, openClientForm } from './agency.js?v=3';

export const workerNav = {
  tabs: [
    { path: '/inicio', label: 'Inicio', icon: 'home' },
    { path: '/usuarios', label: 'Personas', icon: 'users' },
    { path: '/diario', label: 'Cuaderno', icon: 'book' },
    { path: '/empresas', label: 'Empresas', icon: 'building' },
    { path: '/mas', label: 'Más', icon: 'menu' },
  ],
  sidebar: [
    { group: 'Mi jornada', items: [
      { path: '/inicio', label: 'Inicio y fichaje', icon: 'home' },
      { path: '/fichajes', label: 'Mis fichajes', icon: 'clock' },
    ] },
    { group: 'Agencia', items: [
      { path: '/usuarios', label: 'Personas usuarias', icon: 'users' },
      { path: '/diario', label: 'Cuaderno de campo', icon: 'book' },
      { path: '/empresas', label: 'Prospección de empresas', icon: 'building' },
      { path: '/objetivos', label: 'Objetivos semanales', icon: 'target' },
      { path: '/incidencias', label: 'Incidencias', icon: 'alert' },
    ] },
    { group: 'Entidad', items: [
      { path: '/avisos', label: 'Tablón de comunicados', icon: 'megaphone', badge: 'unread', badgeClass: 'red' },
      { path: '/mas', label: 'Mi perfil', icon: 'user' },
    ] },
  ],
};

const ACH_HINT = { 1: 'No se alcanzó lo previsto', 2: 'Avances parciales', 3: 'Se logró lo previsto', 4: 'Superó lo esperado' };

function groupBy(list, key) {
  const map = new Map();
  list.forEach((x) => {
    if (!map.has(x[key])) map.set(x[key], []);
    map.get(x[key]).push(x);
  });
  return map;
}

// ---------------------------------------------------------------------------
// Inicio y fichaje
// ---------------------------------------------------------------------------

function greeting() {
  const h = new Date().getHours();
  if (h < 14) return 'Buenos días';
  if (h < 21) return 'Buenas tardes';
  return 'Buenas noches';
}

function mountClock(el, initial, ctx, onChange) {
  let data = initial;
  let loadedAt = Date.now();

  const render = () => {
    const s = data.shift;
    const st = s ? s.status : 'offline';
    el.className = `card clock clock-${st}`;
    let actions;
    if (st === 'offline') {
      actions = `<div class="clock-actions"><button type="button" class="btn btn-success" data-act="in">${icon('login')} Fichar entrada</button></div>`;
    } else if (st === 'working') {
      actions = `<div class="clock-actions two"><button type="button" class="btn btn-warning" data-act="pause">${icon('pause')} Pausa</button><button type="button" class="btn btn-danger" data-act="out">${icon('logout')} Fichar salida</button></div>`;
    } else {
      actions = `<div class="clock-actions two"><button type="button" class="btn btn-primary" data-act="resume">${icon('play')} Reanudar</button><button type="button" class="btn btn-danger" data-act="out">${icon('logout')} Fichar salida</button></div>`;
    }
    el.innerHTML = `
      <div class="clock-head">
        ${statusPill(st)}
        <span class="clock-date">${s ? `Entrada a las ${fmt.time(s.clock_in)}` : 'Control de presencia'}</span>
      </div>
      ${s?.stale ? `<div class="notice notice-warning">${icon('alert')}<span>Tienes una jornada abierta desde el ${fmt.date(s.work_date)}. Ficha la salida y avisa a la docente para que corrija la hora real.</span></div>` : ''}
      <div class="clock-time" data-t>00:00:00</div>
      <div class="clock-sub" data-sub></div>
      ${actions}
      <div class="clock-meta">
        <div><span>Hoy</span><strong data-today>—</strong></div>
        <div><span>Semana</span><strong data-week>—</strong></div>
        <div><span>Pausas</span><strong data-pauses>—</strong></div>
      </div>`;
    tick();
  };

  const tick = () => {
    const t = el.querySelector('[data-t]');
    if (!t) return;
    const s = data.shift;
    const st = s ? s.status : 'offline';
    const dt = (Date.now() - loadedAt) / 1000;
    const run = st === 'working' ? dt : 0;
    t.textContent = fmt.clock(s ? s.worked_seconds + run : data.today_seconds);
    let sub;
    if (st === 'working') sub = 'Tiempo efectivo de la jornada en curso';
    else if (st === 'paused') sub = `En pausa desde hace ${fmt.duration(s.current_pause_seconds + dt)}`;
    else sub = data.today_seconds > 0 ? 'Jornada finalizada · tiempo efectivo registrado hoy' : 'Aún no has fichado hoy';
    el.querySelector('[data-sub]').textContent = sub;
    el.querySelector('[data-today]').textContent = fmt.duration(data.today_seconds + run);
    el.querySelector('[data-week]').textContent = fmt.hours(data.week_seconds + run);
    el.querySelector('[data-pauses]').textContent = s ? `${s.pauses_count} · ${fmt.duration(s.paused_seconds + (st === 'paused' ? dt : 0))}` : '—';
  };

  el.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'out') {
      const s = data.shift;
      const worked = s.worked_seconds + (s.status === 'working' ? (Date.now() - loadedAt) / 1000 : 0);
      const ok = await confirmDialog({
        title: 'Fichar salida',
        message: `Vas a finalizar la jornada con ${fmt.duration(worked)} de tiempo efectivo. ¿Confirmas la salida?`,
        confirmLabel: 'Fichar salida',
        danger: true,
      });
      if (!ok) return;
    }
    await busy(btn, async () => {
      data = await post('shifts.action', { action: act });
      loadedAt = Date.now();
      render();
      const messages = {
        in: `Entrada registrada a las ${fmt.time(new Date())}`,
        pause: 'Pausa iniciada. El tiempo de pausa no computa como efectivo.',
        resume: 'Jornada reanudada',
        out: `Salida registrada. Tiempo efectivo hoy: ${fmt.duration(data.today_seconds)}`,
      };
      toast(messages[act], 'success');
      navigator.vibrate?.(40);
      onChange?.();
    });
  });

  render();
  const timer = setInterval(tick, 1000);
  ctx.onCleanup(() => clearInterval(timer));
  return { update(d) { data = d; loadedAt = Date.now(); render(); } };
}

const MATE_ACTIONS = {
  offline: { action: 'in', label: 'Fichar entrada', variant: 'success' },
  working: { action: 'out', label: 'Fichar salida', variant: 'danger' },
  paused: { action: 'resume', label: 'Reanudar', variant: 'primary' },
};

function mateRowHTML(mate, status) {
  const st = status?.shift ? status.shift.status : 'offline';
  const a = MATE_ACTIONS[st] || MATE_ACTIONS.offline;
  return `
    <div class="list-item">
      ${avatar(mate.name, mate.color, 'sm')}
      <div class="list-item-body">
        <div class="list-item-title">${esc(mate.name)}</div>
        <div class="list-item-sub">${statusPill(st)}${status?.shift ? ` · ${fmt.duration(status.shift.worked_seconds)}` : ''}</div>
      </div>
      <button type="button" class="btn btn-${a.variant} btn-sm" data-mate-action="${a.action}" data-mate-id="${mate.id}">${esc(a.label)}</button>
    </div>`;
}

async function home(ctx) {
  const data = await get('worker.home');
  if (!ctx.isActive()) return;
  ctx.setBadge('unread', data.unread);
  const u = ctx.user;
  const first = u.name.split(' ')[0];

  ctx.el.innerHTML = `
    <div class="hello">
      <p class="eyebrow">${fmt.dateLong(new Date())}</p>
      <h2>${greeting()}, ${esc(first)}</h2>
      <p class="muted" data-role></p>
    </div>
    <div class="home-grid">
      <section class="card clock" data-clock aria-live="polite"></section>
      ${u.session_mates?.length ? '<section class="card" data-mates></section>' : ''}
      <div data-nudge hidden></div>
      <div data-announcement hidden></div>
      <section class="card">
        <header class="card-head"><h3>${icon('target')} Objetivos de la semana</h3><a class="link" href="#/objetivos">Ver todos</a></header>
        <div data-objectives></div>
      </section>
      <section>
        <div class="section-head"><h3>Mis usuarios asignados</h3><a class="link" href="#/usuarios">Ver fichas</a></div>
        <div class="client-cards" data-clients></div>
      </section>
      <section class="quick-grid">
        <a class="quick" href="#/diario/nuevo"><span class="q-icon">${icon('edit')}</span>Nuevo registro en el diario</a>
        <button type="button" class="quick q-red" data-incident><span class="q-icon">${icon('alert')}</span>Reportar incidencia</button>
        <a class="quick q-teal" href="#/fichajes"><span class="q-icon">${icon('clock')}</span>Mis fichajes</a>
        <a class="quick q-amber" href="#/avisos"><span class="q-icon">${icon('megaphone')}</span>Tablón de comunicados</a>
      </section>
      <section>
        <div class="section-head"><h3>Mi actividad</h3></div>
        <div class="stats" data-stats></div>
      </section>
    </div>`;

  const $ = (s) => ctx.el.querySelector(s);

  const paint = (d) => {
    $('[data-role]').textContent = [u.position || 'Preparador/a laboral', ...d.teams.map((t) => t.name)].join(' · ');

    const a = d.announcement;
    const annEl = $('[data-announcement]');
    annEl.hidden = !a;
    if (a) {
      const catIcon = { urgente: 'alert', protocolo: 'shield', recordatorio: 'clock' }[a.category] || 'megaphone';
      annEl.innerHTML = `
        <a class="card notice-card cat-${esc(a.category)}" href="#/avisos">
          <span class="nc-icon">${icon(catIcon)}</span>
          <div><span class="eyebrow">Comunicado sin leer${d.unread > 1 ? ` · ${d.unread} pendientes` : ''}</span><strong>${esc(a.title)}</strong><p>${esc(a.body)}</p></div>
          ${icon('right')}
        </a>`;
    }

    const nudge = $('[data-nudge]');
    let msg = '';
    if (!d.teams.length) {
      msg = `<div class="notice notice-warning">${icon('info')}<span>Todavía no tienes binomio asignado. La docente te asignará a una persona usuaria del programa IFC+21 / CFGB.</span></div>`;
    } else if (d.clock.shift?.status === 'working' && d.stats.today_interventions === 0) {
      msg = `<div class="notice notice-info">${icon('book')}<span>Recuerda registrar en el diario las intervenciones de hoy. <a href="#/diario/nuevo">Nuevo registro</a></span></div>`;
    }
    nudge.innerHTML = msg;
    nudge.hidden = !msg;

    const objs = d.objectives.slice(0, 4);
    $('[data-objectives]').innerHTML = objs.length
      ? objs.map((o) => `
          <div class="mini-obj">
            <div class="mini-obj-title">${esc(o.title)}</div>
            <div class="mini-obj-sub">${esc(o.client_name || o.team_name)} · ${esc(AREAS[o.area] || '')}</div>
            ${progressBar(o.progress)}
          </div>`).join('') + (d.objectives.length > 4 ? `<p class="small muted" style="margin-top:8px">Y ${d.objectives.length - 4} más…</p>` : '')
      : emptyState({ icon: 'target', title: 'Sin objetivos esta semana', text: 'La docente aún no ha asignado objetivos a tu binomio.' });

    const withClient = d.teams.filter((t) => t.client_id);
    $('[data-clients]').innerHTML = withClient.length
      ? withClient.map((t) => `
          <a class="card card-link client-card" href="#/usuarios/${t.client_id}">
            ${avatar(t.client_name, '#0B7A6E', 'lg')}
            <div class="client-card-body">
              <strong>${esc(t.client_name)}</strong>
              <span class="sub">${esc([t.client_code, t.name].filter(Boolean).join(' · '))}</span>
              <div class="client-card-flags">
                ${t.has_allergies ? badge('Alergias', 'red', 'alert') : ''}
                ${t.has_medication ? badge('Medicación', 'blue', 'pill') : ''}
                ${avatarStack(t.members)}
              </div>
            </div>
            ${icon('right')}
          </a>`).join('')
      : `<div class="card">${emptyState({ icon: 'users', title: 'Sin personas usuarias asignadas', text: 'Cuando la docente te asigne a un binomio, verás aquí a la persona usuaria.' })}</div>`;

    $('[data-stats]').innerHTML = [
      ['Horas esta semana', fmt.hours(d.clock.week_seconds)],
      ['Registros esta semana', d.stats.week_interventions],
      ['Nota media del diario', d.stats.avg_score != null ? fmt.score(d.stats.avg_score) : '—'],
      ['Incidencias abiertas', d.stats.open_incidents],
    ].map(([l, v]) => `<div class="stat"><span>${esc(l)}</span><strong>${esc(v)}</strong></div>`).join('');
  };

  const mates = u.session_mates || [];
  const paintMates = (statuses) => {
    const el = $('[data-mates]');
    if (!el) return;
    el.innerHTML = `
      <header class="card-head"><h3>${icon('users')} Con quién trabajas ahora</h3></header>
      <div class="list">${mates.map((m, i) => mateRowHTML(m, statuses[i])).join('')}</div>`;
  };
  const refreshMates = async () => {
    if (!mates.length) return;
    const statuses = await Promise.all(mates.map((m) => get('shifts.status', { user_id: m.id }).catch(() => null)));
    if (!ctx.isActive()) return;
    paintMates(statuses);
  };

  let latest = data;
  const refresh = async () => {
    const d = await get('worker.home');
    if (!ctx.isActive()) return;
    latest = d;
    ctx.setBadge('unread', d.unread);
    clock.update(d.clock);
    paint(d);
    refreshMates().catch(() => {});
  };

  const clock = mountClock($('[data-clock]'), data.clock, ctx, () => refresh().catch(() => {}));
  paint(latest);
  refreshMates().catch(() => {});
  $('[data-incident]').addEventListener('click', () => openIncidentForm({ onSaved: () => refresh().catch(() => {}) }));
  $('[data-mates]')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-mate-action]');
    if (!btn) return;
    const mate = mates.find((m) => m.id === Number(btn.dataset.mateId));
    await busy(btn, async () => {
      await post('shifts.action', { action: btn.dataset.mateAction, user_id: mate.id });
      toast(`Fichaje de ${mate.name} actualizado`, 'success');
      refreshMates().catch(() => {});
    });
  });
  ctx.onCleanup(poll(refresh, 60000));
}

// ---------------------------------------------------------------------------
// Personas usuarias asignadas
// ---------------------------------------------------------------------------

async function clientsList(ctx) {
  const list = await get('clients.list');
  if (!ctx.isActive()) return;
  const newBtn = `<button type="button" class="btn btn-primary" data-new-client>${icon('plus')} Dar de alta a una persona usuaria</button>`;
  const bindNew = () => ctx.el.querySelector('[data-new-client]')?.addEventListener('click', () => openClientForm(null, (id) => ctx.navigate(`/usuarios/${id}?tab=ficha`)));
  if (!list.length) {
    ctx.el.innerHTML = `<div class="card">${emptyState({ icon: 'users', title: 'Aún no tienes personas usuarias', text: 'Dala de alta tú con los datos de la entrevista: quedará vinculada a tu binomio. También puede asignártela la docente.', action: newBtn })}</div>`;
    bindNew();
    return;
  }
  ctx.el.innerHTML = `
    <div class="page-actions">
      <div class="notice notice-info" style="flex:1 1 300px">${icon('lock')}<span>Información confidencial (LOPD/RGPD). Consulta los expedientes solo para el desempeño de tus funciones y no compartas sus datos.</span></div>
      ${newBtn}
    </div>
    <div class="client-cards">
      ${list.map((c) => {
        const age = fmt.age(c.birth_date);
        return `
          <a class="card card-link client-card" href="#/usuarios/${c.id}">
            ${avatar(c.name, '#0B7A6E', 'lg')}
            <div class="client-card-body">
              <strong>${esc(c.name)}</strong>
              <span class="sub">${esc([c.code, c.program, WORKSHOPS[c.workshop], age != null ? `${age} años` : ''].filter(Boolean).join(' · '))}</span>
              ${c.support_summary ? `<span class="sub" style="margin-top:4px">${esc(c.support_summary)}</span>` : ''}
              <div class="client-card-flags">
                ${badge(c.interview_status === 'completa' ? 'Entrevista hecha' : 'Entrevista pendiente', c.interview_status === 'completa' ? 'green' : 'gray', 'message')}
                ${badge(`IPI: ${IPI_STATUS[c.ipi_status]?.label || 'sin empezar'}`, IPI_STATUS[c.ipi_status]?.variant || 'gray', 'map')}
                ${c.has_allergies ? badge('Alergias', 'red', 'alert') : ''}
                ${c.has_medication ? badge('Medicación', 'blue', 'pill') : ''}
              </div>
            </div>
            ${icon('right')}
          </a>`;
      }).join('')}
    </div>`;
  bindNew();
}

async function clientDetail(ctx) {
  await renderClientFile(ctx);
}

// ---------------------------------------------------------------------------
// Objetivos
// ---------------------------------------------------------------------------

async function objectives(ctx) {
  const week = /^\d{4}-\d{2}-\d{2}$/.test(ctx.query.semana || '') ? weekStart(ctx.query.semana) : weekStart();
  const data = await get('objectives.list', { week });
  if (!ctx.isActive()) return;
  const items = data.objectives;

  const render = () => {
    const groups = groupBy(items, 'team_id');
    const list = groups.size
      ? [...groups.values()].map((objs) => `
          <section class="team-block">
            <div class="team-title"><span class="swatch" style="background:${esc(objs[0].team_color)}"></span><h3>${esc(objs[0].team_name)}</h3><span>${esc(objs[0].client_name || '')}</span></div>
            ${objs.map((o) => objectiveCard(o)).join('')}
          </section>`).join('')
      : `<div class="card">${emptyState({ icon: 'target', title: 'Sin objetivos esta semana', text: 'Cuando la docente marque los objetivos semanales de tu binomio, aparecerán aquí para que registres el progreso.' })}</div>`;
    ctx.el.innerHTML = `${weekNavHTML(week)}${list}`;
  };
  render();

  ctx.el.addEventListener('click', (e) => {
    const w = e.target.closest('[data-week]');
    if (w) { ctx.navigate(`/objetivos?semana=${w.dataset.week}`); return; }
    const card = e.target.closest('[data-objective]');
    if (!card) return;
    const o = items.find((x) => x.id === Number(card.dataset.objective));
    if (e.target.closest('[data-progress]')) {
      openObjectiveProgress(o, { onSaved: (saved) => { Object.assign(o, saved); render(); } });
    } else if (e.target.closest('[data-logs]')) {
      openObjectiveLogs(o);
    }
  });
}

// ---------------------------------------------------------------------------
// Cuaderno de campo
// ---------------------------------------------------------------------------

async function diary(ctx) {
  let type = TYPES[ctx.query.tipo] ? ctx.query.tipo : '';
  let items = [];
  let cursor = null;

  ctx.el.innerHTML = `
    <div class="page-actions">
      <div class="seg" data-types>
        ${[['', 'Todos'], ...Object.entries(TYPES).map(([k, v]) => [k, v.label])].map(([k, l]) => `<button type="button" data-type="${k}" class="${k === type ? 'active' : ''}">${esc(l)}</button>`).join('')}
      </div>
    </div>
    <div class="entries" data-list>${skeleton([110, 110, 110])}</div>
    <div style="text-align:center;margin-top:14px"><button type="button" class="btn btn-secondary" data-more hidden>Cargar más</button></div>
    <div style="height:70px"></div>
    <a class="fab" href="#/diario/nuevo">${icon('plus')} Nuevo registro</a>`;

  const listEl = ctx.el.querySelector('[data-list]');
  const moreBtn = ctx.el.querySelector('[data-more]');

  const render = () => {
    listEl.innerHTML = items.length
      ? items.map((it) => interventionCard(it)).join('')
      : `<div class="card">${emptyState({
        icon: 'book',
        title: type ? 'No hay registros de este tipo' : 'Tu diario está vacío',
        text: 'Registra cada sesión con tus personas usuarias para que la docente pueda revisarla y evaluarla.',
        action: `<a class="btn btn-primary" href="#/diario/nuevo">${icon('plus')} Crear un registro</a>`,
      })}</div>`;
  };

  const load = async (reset) => {
    if (reset) { items = []; cursor = null; }
    const r = await get('interventions.list', { type, cursor, limit: 20 });
    if (!ctx.isActive()) return;
    items = items.concat(r.items);
    cursor = r.next_cursor;
    moreBtn.hidden = !r.has_more;
    render();
  };

  ctx.el.querySelector('[data-types]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-type]');
    if (!b) return;
    type = b.dataset.type;
    ctx.el.querySelectorAll('[data-type]').forEach((x) => x.classList.toggle('active', x === b));
    listEl.innerHTML = skeleton([110, 110]);
    load(true).catch((err) => toast(err.message, 'error'));
  });
  moreBtn.addEventListener('click', () => busy(moreBtn, () => load(false)));
  bindEntryClicks(listEl, (id) => openInterventionDetail(id, { navigate: ctx.navigate, onChanged: () => load(true) }));
  await load(true);
}

async function diaryForm(ctx) {
  const editId = ctx.params.id ? Number(ctx.params.id) : null;
  const [clients, existing] = await Promise.all([
    get('clients.list'),
    editId ? get('interventions.get', { id: editId }) : Promise.resolve(null),
  ]);
  if (!ctx.isActive()) return;

  if (existing && (existing.user_id !== ctx.user.id || existing.evaluation)) {
    ctx.el.innerHTML = `<div class="card">${emptyState({ icon: 'lock', title: 'Este registro no se puede editar', text: existing.evaluation ? 'Ya ha sido evaluado por la docente.' : 'Solo quien lo redactó puede modificarlo.', action: '<a class="btn btn-secondary" href="#/diario">Volver al cuaderno</a>' })}</div>`;
    return;
  }
  if (!clients.length) {
    ctx.el.innerHTML = `<div class="card">${emptyState({ icon: 'users', title: 'No tienes personas usuarias asignadas', text: 'Necesitas pertenecer a un binomio con una persona usuaria asignada para registrar en el cuaderno.' })}</div>`;
    return;
  }

  const draftKey = `is-draft-${ctx.user.id}`;
  let draft = null;
  if (!existing) {
    try { draft = JSON.parse(localStorage.getItem(draftKey) || 'null'); } catch { draft = null; }
  }
  const indFromDraft = (d) => Object.fromEntries(Object.keys(INDICATORS).map((k) => [k, d?.[`ind_${k}`] || '']));
  const v = existing
    ? {
      client_id: existing.client_id, date: existing.date, type: existing.type, objective_id: existing.objective_id || '',
      duration_min: existing.duration_min || '', description: existing.description, achievement: String(existing.achievement), highlighted: existing.highlighted,
      workshop: existing.workshop || '', autonomy: existing.autonomy ? String(existing.autonomy) : '', supports: existing.supports || [], indicators: existing.indicators || {},
    }
    : {
      client_id: clients.length === 1 ? clients[0].id : '', date: isoDate(), type: 'taller', objective_id: '', duration_min: '', description: '', achievement: '', highlighted: false,
      workshop: '', autonomy: '', supports: [],
      ...(draft || {}),
      indicators: indFromDraft(draft),
      ...(ctx.query.cliente ? { client_id: ctx.query.cliente } : {}),
    };
  if (!v.workshop) v.workshop = clients.find((c) => String(c.id) === String(v.client_id))?.workshop || '';

  ctx.el.innerHTML = `
    <form class="stack-lg" novalidate>
      ${draft ? `<div class="notice notice-info">${icon('history')}<span style="flex:1">Se ha recuperado un borrador que no llegaste a enviar.</span><button type="button" class="btn btn-ghost btn-sm" data-discard>Descartar</button></div>` : ''}
      <section class="card form-grid">
        <div class="field-row">
          <div class="field">
            <label for="f-client">Persona usuaria <span class="req">*</span></label>
            <select id="f-client" name="client_id">${options(clients.map((c) => [c.id, c.name + (c.code ? ` · ${c.code}` : '')]), v.client_id, { empty: 'Selecciona una persona' })}</select>
          </div>
          <div class="field">
            <label for="f-date">Fecha <span class="req">*</span></label>
            <input id="f-date" type="date" name="date" value="${esc(v.date)}" max="${isoDate()}">
          </div>
        </div>
        <div class="field">
          <span class="field-label">Tipo de registro <span class="req">*</span></span>
          <div class="choice-grid">
            ${Object.entries(TYPES).map(([k, t]) => `
              <label class="choice"><input type="radio" name="type" value="${k}" ${v.type === k ? 'checked' : ''}>
                <span class="type-chip type-${k}">${icon(t.icon)}${esc(t.label)}</span><small>${esc(t.hint)}</small>
              </label>`).join('')}
          </div>
        </div>
        <div class="field-row">
          <div class="field">
            <label for="f-obj">Objetivo relacionado</label>
            <select id="f-obj" name="objective_id"><option value="">— Ninguno —</option></select>
            <span class="hint">Objetivos del binomio en la semana de la fecha elegida.</span>
          </div>
          <div class="field">
            <label for="f-dur">Duración (minutos)</label>
            <input id="f-dur" type="number" name="duration_min" min="1" max="720" inputmode="numeric" value="${esc(v.duration_min)}" placeholder="Ej.: 45">
          </div>
        </div>
      </section>

      <section class="card form-grid" data-session>
        <h3 class="fieldset-title">${icon('wrench')} Sesión de taller <span class="small muted" style="font-weight:500">· obligatoria en «Sesión de taller»</span></h3>
        <div class="field">
          <label for="f-ws">Taller</label>
          <select id="f-ws" name="workshop">${options(WORKSHOPS, v.workshop, { empty: '— Sin taller —' })}</select>
        </div>
        <div class="field">
          <span class="field-label">Indicadores operativos</span>
          <div class="ind-grid">
            ${Object.entries(INDICATORS).map(([k, l]) => `
              <div class="ind-row"><span>${esc(l)}</span>
                <div class="seg seg-sm" role="radiogroup" aria-label="${esc(l)}">
                  ${Object.entries(INDICATOR_VALUES).map(([iv, x]) => `<label><input type="radio" name="ind_${k}" value="${iv}" ${v.indicators[k] === iv ? 'checked' : ''}>${esc(x.label)}</label>`).join('')}
                </div>
              </div>`).join('')}
          </div>
        </div>
        <div class="field">
          <span class="field-label">Nivel de autonomía</span>
          <div class="choice-grid">
            ${Object.entries(AUTONOMY).map(([k, a]) => `
              <label class="choice"><input type="radio" name="autonomy" value="${k}" ${String(v.autonomy) === k ? 'checked' : ''}>
                ${badge(`${k} · ${a.label}`, a.variant)}<small>${['Necesita apoyo total', 'Apoyo en momentos concretos', 'Trabaja solo/a con supervisión', 'Trabaja de forma totalmente autónoma'][k - 1]}</small>
              </label>`).join('')}
          </div>
        </div>
        <div class="field">
          <span class="field-label">Registro de apoyos y SAAC</span>
          <div class="check-grid">
            ${Object.entries(SUPPORTS).map(([k, l]) => `<label class="check"><input type="checkbox" name="supports[]" value="${k}" ${(v.supports || []).includes(k) ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}
          </div>
        </div>
      </section>

      <section class="card form-grid">
        <div class="field">
          <label for="f-desc">Desarrollo, incidencias y observaciones <span class="req">*</span></label>
          <details class="guide">
            <summary>${icon('info')} Cómo redactar un buen registro</summary>
            <ul>
              <li><strong>Contexto:</strong> dónde, cuándo y quién participa.</li>
              <li><strong>Actuación:</strong> qué hiciste y qué apoyos utilizaste.</li>
              <li><strong>Respuesta de la persona usuaria:</strong> conductas observables, sin juicios de valor; imprevistos, bloqueos emocionales o logros a felicitar.</li>
              <li><strong>Valoración:</strong> qué ha funcionado y qué propones mejorar.</li>
              <li>Lenguaje profesional y respeto a la confidencialidad (iniciales o código).</li>
            </ul>
            <div style="padding:0 14px 12px"><button type="button" class="btn btn-secondary btn-sm" data-template>${icon('file')} Insertar guion</button></div>
          </details>
          <textarea id="f-desc" name="description" rows="9" maxlength="8000" placeholder="Describe la intervención de forma objetiva…">${esc(v.description)}</textarea>
          <div class="char-count" data-count></div>
        </div>
        <div class="field">
          <span class="field-label">Nivel de logro <span class="req">*</span></span>
          <div class="choice-grid">
            ${Object.entries(ACHIEVEMENT).map(([k, a]) => `
              <label class="choice"><input type="radio" name="achievement" value="${k}" ${String(v.achievement) === k ? 'checked' : ''}>
                ${badge(a.label, a.variant)}<small>${ACH_HINT[k]}</small>
              </label>`).join('')}
          </div>
        </div>
        <label class="switch switch-card">
          <input type="checkbox" name="highlighted" ${v.highlighted ? 'checked' : ''}>
          <span><strong>Incidencia destacada</strong><br><span class="small muted">Márcalo si ocurrió algo relevante que la docente deba revisar con prioridad.</span></span>
        </label>
        <div class="field">
          <span class="field-label">Imagen (opcional)</span>
          <div class="image-picker" data-picker></div>
          <span class="hint">JPG, PNG o WebP. No fotografíes rostros ni datos que identifiquen a nadie.</span>
        </div>
      </section>

      <p class="form-error" hidden></p>
      <div class="row" style="justify-content:flex-end">
        <a class="btn btn-secondary" href="#/diario">Cancelar</a>
        <button type="submit" class="btn btn-primary btn-lg">${icon('check')} ${existing ? 'Guardar cambios' : 'Guardar en el cuaderno'}</button>
      </div>
    </form>`;

  const form = ctx.el.querySelector('form');
  const desc = form.querySelector('#f-desc');
  const countEl = form.querySelector('[data-count]');
  const objSel = form.querySelector('#f-obj');
  const picker = form.querySelector('[data-picker]');
  let imageFile = null;
  let removeImage = false;
  let previewUrl = null;

  const updateCount = () => {
    const n = desc.value.trim().length;
    countEl.textContent = n < 30 ? `${n} / mínimo 30 caracteres` : `${n} caracteres`;
    countEl.classList.toggle('bad', n > 0 && n < 30);
  };

  const renderPicker = () => {
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
    let src = '';
    if (imageFile) src = previewUrl = URL.createObjectURL(imageFile);
    else if (existing?.has_image && !removeImage) src = apiUrl('interventions.image', { id: existing.id, v: existing.updated_at || existing.created_at });
    picker.innerHTML = src
      ? `<div class="image-preview"><img src="${src}" alt="Vista previa de la imagen"><button type="button" class="btn-icon" data-remove aria-label="Quitar imagen">${icon('x')}</button></div>
         <label class="btn btn-secondary btn-sm">${icon('camera')} Cambiar<input type="file" accept="image/*" class="sr-only"></label>`
      : `<label class="btn btn-secondary">${icon('camera')} Añadir foto<input type="file" accept="image/*" class="sr-only"></label>`;
  };
  ctx.onCleanup(() => { if (previewUrl) URL.revokeObjectURL(previewUrl); });

  picker.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast('El archivo debe ser una imagen.', 'warning'); return; }
    imageFile = file;
    renderPicker();
  });
  picker.addEventListener('click', (e) => {
    if (!e.target.closest('[data-remove]')) return;
    if (imageFile) imageFile = null;
    else removeImage = true;
    renderPicker();
  });

  const loadObjectives = async () => {
    const clientId = form.client_id.value;
    const current = objSel.value || String(v.objective_id || '');
    objSel.innerHTML = '<option value="">— Ninguno —</option>';
    if (!clientId) return;
    try {
      const r = await get('objectives.list', { week: form.date.value || isoDate() });
      const list = r.objectives.filter((o) => String(o.client_id) === String(clientId));
      objSel.innerHTML += list.map((o) => `<option value="${o.id}" ${String(o.id) === current ? 'selected' : ''}>${esc(o.title)}</option>`).join('');
    } catch { /* el objetivo es opcional */ }
  };

  const saveDraft = debounce(() => {
    if (existing) return;
    try { localStorage.setItem(draftKey, JSON.stringify(formValues(form))); } catch { /* sin almacenamiento */ }
  }, 600);

  form.addEventListener('input', () => { updateCount(); saveDraft(); });
  form.addEventListener('change', (e) => {
    if (e.target.name === 'client_id' || e.target.name === 'date') loadObjectives();
    if (e.target.name === 'client_id') {
      const ws = clients.find((c) => String(c.id) === e.target.value)?.workshop;
      if (ws) form.workshop.value = ws;
    }
    saveDraft();
  });
  form.querySelector('[data-template]').addEventListener('click', () => {
    if (desc.value.trim()) desc.value = desc.value.trimEnd() + '\n\n';
    desc.value += 'Contexto: \n\nActuación y apoyos: \n\nRespuesta de la persona usuaria: \n\nIncidencias, logros y ajustes requeridos: ';
    desc.focus();
    updateCount();
  });
  form.querySelector('[data-discard]')?.addEventListener('click', () => {
    try { localStorage.removeItem(draftKey); } catch { /* sin almacenamiento */ }
    ctx.reload();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = formValues(form);
    const taller = val.type === 'taller';
    const error = !val.client_id ? 'Selecciona la persona usuaria.'
      : !val.date ? 'Indica la fecha.'
        : !val.type ? 'Selecciona el tipo de registro.'
          : taller && !val.workshop ? 'En una sesión de taller indica el taller.'
            : taller && !val.autonomy ? 'En una sesión de taller indica el nivel de autonomía.'
              : val.description.trim().length < 30 ? 'Las observaciones deben tener al menos 30 caracteres.'
                : !val.achievement ? 'Selecciona el nivel de logro.' : '';
    if (error) { showFormError(form, error); return; }
    showFormError(form, '');

    const indicators = {};
    Object.keys(INDICATORS).forEach((k) => {
      if (val[`ind_${k}`]) indicators[k] = val[`ind_${k}`];
      delete val[`ind_${k}`];
    });
    const supports = val.supports || [];
    delete val.supports;

    const btn = form.querySelector('[type=submit]');
    await busy(btn, async () => {
      const fd = new FormData();
      Object.entries(val).forEach(([k, x]) => fd.append(k, typeof x === 'boolean' ? (x ? '1' : '0') : x));
      fd.append('indicators', JSON.stringify(indicators));
      fd.append('supports', JSON.stringify(supports));
      if (existing) fd.append('id', existing.id);
      if (imageFile) fd.append('image', await compressImage(imageFile));
      if (removeImage) fd.append('remove_image', '1');
      try {
        const saved = await postForm('interventions.save', fd);
        try { localStorage.removeItem(draftKey); } catch { /* sin almacenamiento */ }
        toast(existing ? 'Registro actualizado' : 'Registro guardado en el cuaderno de campo', 'success');
        if (saved.highlighted && !existing) toast('La docente verá el registro marcado como incidencia destacada.', 'warning');
        ctx.navigate('/diario', { replace: true });
      } catch (err) {
        showFormError(form, err.message);
      }
    });
  });

  updateCount();
  renderPicker();
  loadObjectives();
}

// ---------------------------------------------------------------------------
// Comunicados, incidencias, fichajes y perfil
// ---------------------------------------------------------------------------

async function announcements(ctx) {
  const data = await get('announcements.list');
  if (!ctx.isActive()) return;
  ctx.setBadge('unread', data.unread);
  const items = data.items;

  const render = () => {
    ctx.el.innerHTML = items.length
      ? items.map((a) => announcementCard(a)).join('')
      : `<div class="card">${emptyState({ icon: 'megaphone', title: 'No hay comunicados', text: 'Aquí aparecerán las noticias, recordatorios y cambios de protocolo que publique la docente.' })}</div>`;
  };
  render();

  ctx.el.addEventListener('click', async (e) => {
    const card = e.target.closest('[data-ann]');
    if (!card) return;
    const a = items.find((x) => x.id === Number(card.dataset.ann));
    const expand = e.target.closest('[data-expand]');
    if (expand) {
      card.querySelector('.ann-body').classList.remove('clamp');
      expand.remove();
      return;
    }
    const read = e.target.closest('[data-read]');
    if (read) {
      await busy(read, async () => {
        const r = await post('announcements.read', { id: a.id });
        a.read_at = new Date();
        ctx.setBadge('unread', r.unread);
        render();
        toast('Lectura confirmada', 'success', { ms: 2000 });
      });
    }
  });
}

async function incidents(ctx) {
  const list = await get('incidents.list');
  if (!ctx.isActive()) return;
  ctx.el.innerHTML = `
    <div class="page-actions">
      <p class="muted small" style="flex:1 1 220px">Incidencias que has comunicado a la docente y su estado de seguimiento.</p>
      <button type="button" class="btn btn-danger" data-new>${icon('alert')} Reportar incidencia</button>
    </div>
    <div class="entries">
      ${list.length ? list.map((i) => incidentCard(i)).join('') : `<div class="card">${emptyState({ icon: 'shield', title: 'No has reportado incidencias', text: 'Si ocurre algo relevante durante tu jornada, comunícalo aquí para que la docente pueda hacer el seguimiento.' })}</div>`}
    </div>`;
  ctx.el.querySelector('[data-new]').addEventListener('click', () => openIncidentForm({ onSaved: () => ctx.reload() }));
}

async function myShifts(ctx) {
  const range = ['semana', 'mes', '30'].includes(ctx.query.rango) ? ctx.query.rango : 'semana';
  const today = isoDate();
  const from = range === 'semana' ? weekStart() : range === 'mes' ? `${today.slice(0, 8)}01` : addDays(today, -29);
  const data = await get('shifts.mine', { from, to: today });
  if (!ctx.isActive()) return;
  const tot = data.totals[0] || { worked_seconds: 0, shifts: 0, days: 0 };

  ctx.el.innerHTML = `
    <div class="page-actions">
      <div class="seg">
        ${[['semana', 'Esta semana'], ['mes', 'Este mes'], ['30', 'Últimos 30 días']].map(([k, l]) => `<button type="button" data-range="${k}" class="${k === range ? 'active' : ''}">${l}</button>`).join('')}
      </div>
    </div>
    <div class="stats" style="margin-bottom:14px">
      <div class="stat"><span>Horas efectivas</span><strong>${fmt.hours(tot.worked_seconds)}</strong></div>
      <div class="stat"><span>Días trabajados</span><strong>${tot.days}</strong></div>
      <div class="stat"><span>Jornadas</span><strong>${tot.shifts}</strong></div>
      <div class="stat"><span>Media por día</span><strong>${tot.days ? fmt.duration(tot.worked_seconds / tot.days) : '—'}</strong></div>
    </div>
    <section class="card">
      ${data.shifts.length ? `<ul class="list">${data.shifts.map((s) => `
        <li class="list-item">
          <span class="avatar sm" style="--av:${s.status === 'closed' ? '#94a3b8' : '#16a34a'}">${icon('clock')}</span>
          <div class="list-item-body">
            <div class="list-item-title">${fmt.dateWeek(s.work_date)}</div>
            <div class="list-item-sub">${fmt.time(s.clock_in)} – ${s.clock_out ? fmt.time(s.clock_out) : 'en curso'} · ${s.pauses_count} ${s.pauses_count === 1 ? 'pausa' : 'pausas'} (${fmt.duration(s.paused_seconds)})${s.closed_by_admin ? ' · cerrada por la docente' : ''}</div>
          </div>
          <div style="text-align:right;display:grid;gap:4px;justify-items:end">
            <strong class="nowrap">${fmt.duration(s.worked_seconds)}</strong>
            ${s.status !== 'closed' ? statusPill(s.status) : ''}
          </div>
        </li>`).join('')}</ul>`
        : emptyState({ icon: 'clock', title: 'Sin fichajes en este periodo', text: 'Ficha tu entrada desde la pantalla de inicio al comenzar la jornada.' })}
    </section>`;

  ctx.el.querySelectorAll('[data-range]').forEach((b) => b.addEventListener('click', () => ctx.navigate(`/fichajes?rango=${b.dataset.range}`, { replace: true })));
}

async function more(ctx) {
  const u = ctx.user;
  ctx.el.innerHTML = `
    <section class="card profile-head">
      ${avatar(u.name, u.color, 'xl')}
      <div>
        <h2>${esc(u.name)}</h2>
        <p class="sub">${esc(u.position || 'Preparador/a laboral')}</p>
        ${u.employee_code ? `<p class="small muted">Nº ${esc(u.employee_code)}</p>` : ''}
      </div>
    </section>
    <section class="card card-flush" style="margin-top:14px">
      <ul class="menu-list">
        <li><a href="#/fichajes">${icon('clock')} Mis fichajes<span class="chev">${icon('right')}</span></a></li>
        <li><a href="#/avisos">${icon('megaphone')} Tablón de comunicados<span class="chev">${icon('right')}</span></a></li>
        <li><a href="#/incidencias">${icon('alert')} Mis incidencias<span class="chev">${icon('right')}</span></a></li>
      </ul>
    </section>
    <section class="card card-flush" style="margin-top:14px">
      <ul class="menu-list">
        ${themeToggleItem()}
        ${contrastToggleItem()}
        ${canOfferInstall() ? `<li><button type="button" data-install>${icon('phoneApp')} Instalar la aplicación en este dispositivo<span class="chev">${icon('right')}</span></button></li>` : ''}
        <li><button type="button" class="danger" data-logout>${icon('logout')} Cerrar sesión</button></li>
      </ul>
    </section>
    <p class="small muted" style="text-align:center;margin-top:20px">Agencia Simulada ALMA-Talent · CIFP Tony Gallardo<br>La información de esta aplicación es confidencial.</p>`;

  bindThemeToggle(ctx.el);
  ctx.el.querySelector('[data-install]')?.addEventListener('click', installApp);
  ctx.el.querySelector('[data-logout]').addEventListener('click', ctx.logout);
}

export const workerRoutes = [
  { path: '/inicio', title: 'Inicio', render: home },
  { path: '/usuarios', title: 'Personas usuarias', render: clientsList },
  { path: '/usuarios/:id', title: 'Expediente', nav: '/usuarios', back: '/usuarios', render: clientDetail },
  { path: '/objetivos', title: 'Objetivos semanales', render: objectives },
  { path: '/diario', title: 'Cuaderno de campo', subtitle: 'Seguimiento diario en taller', render: diary },
  { path: '/diario/nuevo', title: 'Nuevo registro del cuaderno', nav: '/diario', back: '/diario', render: diaryForm },
  { path: '/diario/editar/:id', title: 'Editar registro', nav: '/diario', back: '/diario', render: diaryForm },
  { path: '/avisos', title: 'Tablón de comunicados', subtitle: 'Avisos de la docente para todo el equipo', render: announcements },
  { path: '/incidencias', title: 'Incidencias', render: incidents },
  { path: '/fichajes', title: 'Mis fichajes', render: myShifts },
  { path: '/mas', title: 'Mi perfil', render: more },
];
