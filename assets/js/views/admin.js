// Vistas de Dirección / RRHH (profesorado).
import { get, post, apiUrl, session } from '../api.js?v=2';
import {
  esc, icon, badge, avatar, progressBar, statusPill, emptyState, skeleton, excerpt, options, modal, toast,
  confirmDialog, busy, formValues, showFormError, fmt, isoDate, addDays, weekStart, parseDate, localDateTimeValue,
  poll, downloadUrl, debounce, LOGO,
  TYPES, ACHIEVEMENT, AREAS, OBJ_STATUS, ANN_CATEGORIES, INC_STATUS, INC_SEVERITY, INC_CATEGORY,
} from '../ui.js?v=2';
import {
  interventionCard, bindEntryClicks, openInterventionDetail, openRubric, clientProfileHTML, bindClientProfile, openSOS,
  incidentCard, announcementCard, objectiveCard, openObjectiveProgress, openObjectiveLogs, weekNavHTML,
  canOfferInstall, installApp, themeToggleItem, bindThemeToggle,
} from './shared.js?v=2';

export const adminNav = {
  tabs: [
    { path: '/panel', label: 'Panel', icon: 'grid' },
    { path: '/evaluar', label: 'Evaluar', icon: 'clipboard', badge: 'pending' },
    { path: '/fichajes', label: 'Fichajes', icon: 'clock' },
    { path: '/avisos', label: 'Avisos', icon: 'megaphone' },
    { path: '/mas', label: 'Más', icon: 'menu' },
  ],
  sidebar: [
    { group: 'Supervisión', items: [
      { path: '/panel', label: 'Panel en directo', icon: 'grid' },
      { path: '/evaluar', label: 'Evaluación', icon: 'clipboard', badge: 'pending' },
      { path: '/diario', label: 'Diario de intervenciones', icon: 'book' },
      { path: '/fichajes', label: 'Control de presencia', icon: 'clock' },
      { path: '/incidencias', label: 'Incidencias', icon: 'alert', badge: 'incidents', badgeClass: 'red' },
    ] },
    { group: 'Gestión', items: [
      { path: '/plantilla', label: 'Plantilla', icon: 'briefcase' },
      { path: '/cuadrillas', label: 'Cuadrillas', icon: 'layers' },
      { path: '/usuarios', label: 'Usuarios IFC+21', icon: 'idcard' },
      { path: '/objetivos', label: 'Objetivos semanales', icon: 'target' },
      { path: '/avisos', label: 'Comunicados', icon: 'megaphone' },
    ] },
    { group: 'Informes', items: [
      { path: '/informes', label: 'Informes y exportación', icon: 'chart' },
    ] },
  ],
};

const workersOf = (users) => users.filter((u) => u.role === 'worker');
const TEAM_COLORS = ['#1463B3', '#0E9384', '#7C3AED', '#C2410C', '#0369A1', '#15803D', '#BE185D', '#4338CA'];

// ---------------------------------------------------------------------------
// Panel de supervisión en tiempo real
// ---------------------------------------------------------------------------

function kpi({ label, icon: ic, cls = '', value, sub = '', href = '', valueAttr = '' }) {
  const tag = href ? 'a' : 'div';
  return `<${tag} class="kpi ${cls}" ${href ? `href="${href}"` : ''}>
    <span class="kpi-label">${icon(ic)}${esc(label)}</span>
    <span class="kpi-value" ${valueAttr}>${value}</span>
    <span class="kpi-sub">${esc(sub)}</span>
  </${tag}>`;
}

/** Gráfico de barras sin dependencias: SVG inline, escalado por su propio máximo. */
function trendChartSVG(points) {
  const w = 700;
  const h = 170;
  const padL = 6, padT = 10, padB = 22;
  const innerW = w - padL * 2;
  const innerH = h - padT - padB;
  const maxHours = Math.max(1, ...points.map((p) => p.worked_seconds / 3600));
  const n = points.length || 1;
  const bw = innerW / n;
  const barW = Math.max(4, bw * 0.55);
  const step = Math.max(1, Math.ceil(n / 7));
  let bars = '';
  let labels = '';
  points.forEach((p, i) => {
    const hrs = p.worked_seconds / 3600;
    const barH = Math.max(1, (hrs / maxHours) * innerH);
    const x = padL + i * bw + (bw - barW) / 2;
    const y = padT + innerH - barH;
    const title = `${fmt.dateWeek(p.date)}: ${hrs.toLocaleString('es-ES', { maximumFractionDigits: 1 })} h · ${p.interventions} registro${p.interventions === 1 ? '' : 's'}`;
    bars += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="3" style="fill:var(--brand-500)"><title>${esc(title)}</title></rect>`;
    if (p.interventions > 0) {
      bars += `<circle cx="${(x + barW / 2).toFixed(1)}" cy="${(y - 7).toFixed(1)}" r="3" style="fill:var(--teal-600)"><title>${esc(title)}</title></circle>`;
    }
    if (i % step === 0 || i === n - 1) {
      labels += `<text x="${(x + barW / 2).toFixed(1)}" y="${h - 5}" text-anchor="middle" style="font-size:9px;fill:var(--muted)">${esc(fmt.dateShort(p.date))}</text>`;
    }
  });
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:150px;display:block" role="img" aria-label="Horas trabajadas y registros del diario en los últimos días">${bars}${labels}</svg>`;
}

async function panel(ctx) {
  let data = await get('admin.live');
  if (!ctx.isActive()) return;
  let loadedAt = Date.now();
  let lastOk = Date.now();
  let filter = 'all';
  const seen = new Set(data.feed.map((f) => f.id));

  ctx.el.innerHTML = `
    <div class="live-bar" data-live>
      <span class="live-dot"></span><strong>En directo</strong><span class="muted" data-updated></span>
      <span class="spacer"></span>
      <button type="button" class="btn btn-ghost btn-sm" data-refresh>${icon('refresh')} Actualizar</button>
      <a class="btn btn-secondary btn-sm" href="#/informes">${icon('download')} Exportar</a>
    </div>
    <div class="kpis" data-kpis></div>
    <div class="panel-grid">
      <section class="card">
        <header class="card-head">
          <h3>${icon('users')} Plantilla en tiempo real</h3>
          <div class="seg seg-sm" data-filter>
            <button type="button" data-f="all" class="active">Todas</button>
            <button type="button" data-f="on">En turno</button>
            <button type="button" data-f="off">Fuera</button>
          </div>
        </header>
        <div class="staff-list" data-staff></div>
      </section>
      <section class="card">
        <header class="card-head"><h3>${icon('activity')} Diarios recientes</h3><a class="link" href="#/diario">Ver todo</a></header>
        <div class="feed" data-feed></div>
      </section>
      <section class="card">
        <header class="card-head"><h3>${icon('alert')} Incidencias abiertas</h3><a class="link" href="#/incidencias">Gestionar</a></header>
        <div data-incidents></div>
      </section>
      <section class="card">
        <header class="card-head"><h3>${icon('target')} Objetivos de la semana</h3><a class="link" href="#/objetivos">Ver objetivos</a></header>
        <div data-teams></div>
      </section>
      <section class="card span-2">
        <header class="card-head"><h3>${icon('history')} Últimas actualizaciones de objetivos</h3></header>
        <div data-activity></div>
      </section>
      <section class="card span-2">
        <header class="card-head"><h3>${icon('chart')} Últimos 14 días</h3><span class="small muted"><span class="legend-dot brand"></span> horas trabajadas &nbsp; <span class="legend-dot teal"></span> hubo registros</span></header>
        <div data-trend>${skeleton([150])}</div>
      </section>
    </div>`;

  const $ = (s) => ctx.el.querySelector(s);

  const renderKpis = () => {
    const k = data.kpis;
    $('[data-kpis]').innerHTML = [
      kpi({ label: 'Trabajando ahora', icon: 'activity', cls: 'k-green', value: `${k.working}<small> / ${k.workers_total}</small>`, sub: `${k.paused} en pausa · ${k.online} conectadas` }),
      kpi({ label: 'Horas efectivas hoy', icon: 'clock', cls: 'k-blue', value: '—', valueAttr: 'data-hours', sub: 'Suma de toda la plantilla' }),
      kpi({ label: 'Registros hoy', icon: 'book', cls: 'k-blue', value: k.interventions_today, sub: 'Diarios enviados hoy', href: '#/diario' }),
      kpi({ label: 'Pendientes de evaluar', icon: 'clipboard', cls: `k-amber ${k.pending_evaluation ? 'hot' : ''}`, value: k.pending_evaluation, sub: 'Ir a la evaluación', href: '#/evaluar' }),
      kpi({ label: 'Incidencias abiertas', icon: 'alert', cls: `k-red ${k.open_incidents ? 'hot' : ''}`, value: k.open_incidents, sub: 'Requieren seguimiento', href: '#/incidencias' }),
      kpi({ label: 'Destacadas · 7 días', icon: 'flag', cls: 'k-red', value: k.highlighted_week, sub: 'Registros marcados', href: '#/diario?destacadas=1' }),
    ].join('');
    ctx.setBadge('pending', k.pending_evaluation);
    ctx.setBadge('incidents', k.open_incidents);
  };

  const renderStaff = () => {
    const list = data.staff.filter((s) => (filter === 'all' ? true : filter === 'on' ? s.status !== 'offline' : s.status === 'offline'));
    $('[data-staff]').innerHTML = list.length
      ? list.map((s) => `
          <div class="staff">
            ${avatar(s.name, s.color, '', `<span class="presence ${s.online ? 'on' : ''}"></span>`)}
            <div class="staff-body">
              <strong>${esc(s.name)}</strong>
              <span>${esc(s.teams.join(' · ') || 'Sin cuadrilla')} · ${s.online ? 'conectada' : 'desconectada'}</span>
            </div>
            <div class="staff-right">${statusPill(s.status)}<span class="staff-time" data-staff-time="${s.id}"></span></div>
          </div>`).join('')
      : emptyState({
        icon: 'users',
        title: data.staff.length ? (filter === 'on' ? 'Nadie en turno ahora mismo' : 'Toda la plantilla está en turno') : 'Aún no hay trabajadoras',
        text: data.staff.length ? '' : 'Da de alta a la plantilla desde la sección Plantilla.',
        action: data.staff.length ? '' : '<a class="btn btn-primary" href="#/plantilla">Ir a Plantilla</a>',
      });
  };

  const renderFeed = (newIds = []) => {
    const feed = $('[data-feed]');
    feed.innerHTML = data.feed.length
      ? data.feed.map((it) => interventionCard(it, {
        showAuthor: true,
        showEval: !!it.evaluation,
        extra: it.evaluation ? '' : `<button type="button" class="btn btn-primary btn-sm" data-eval="${it.id}">${icon('clipboard')} Evaluar</button>`,
      })).join('')
      : emptyState({ icon: 'book', title: 'Todavía no hay registros', text: 'Los diarios de intervención aparecerán aquí en cuanto la plantilla los envíe.' });
    newIds.forEach((id) => feed.querySelector(`[data-entry="${id}"]`)?.classList.add('is-new'));
  };

  const renderSide = () => {
    $('[data-incidents]').innerHTML = data.incidents.length
      ? `<ul class="list">${data.incidents.map((i) => `
          <li class="list-item">
            ${badge(INC_SEVERITY[i.severity]?.label || i.severity, INC_SEVERITY[i.severity]?.variant || 'gray')}
            <div class="list-item-body">
              <div class="list-item-title">${esc(i.title)}</div>
              <div class="list-item-sub">${esc(i.user_name)}${i.client_name ? ` · ${esc(i.client_name)}` : ''} · ${fmt.relative(i.created_at)}</div>
            </div>
            ${badge(INC_STATUS[i.status]?.label || i.status, INC_STATUS[i.status]?.variant || 'gray')}
          </li>`).join('')}</ul>`
      : emptyState({ icon: 'check', title: 'Sin incidencias abiertas', text: 'No hay incidencias pendientes de seguimiento.' });

    $('[data-teams]').innerHTML = data.teams.length
      ? data.teams.map((t) => `
          <div class="team-progress">
            <div class="team-progress-head">
              <span class="swatch" style="background:${esc(t.color)}"></span>
              <strong>${esc(t.name)}</strong><span>${esc(t.client_name || 'Sin usuario')}</span>
              <em>${t.achieved}/${t.objectives} conseguidos</em>
            </div>
            ${t.objectives ? progressBar(t.avg_progress) : '<p class="small muted">Sin objetivos esta semana</p>'}
          </div>`).join('')
      : emptyState({ icon: 'layers', title: 'No hay cuadrillas', text: 'Crea cuadrillas para asignar usuarios y objetivos.', action: '<a class="btn btn-primary" href="#/cuadrillas">Crear cuadrillas</a>' });

    $('[data-activity]').innerHTML = data.activity.length
      ? `<ul class="list">${data.activity.map((l) => `
          <li class="list-item">
            ${avatar(l.user_name || '—', null, 'sm')}
            <div class="list-item-body">
              <div class="list-item-title">${esc(l.user_name || '—')} <span class="muted" style="font-weight:400">actualizó</span> ${esc(l.title)}</div>
              <div class="list-item-sub">${esc(l.team_name)} · ${l.progress}% · ${esc(OBJ_STATUS[l.status]?.label || '')} · ${fmt.relative(l.created_at)}${l.note ? ` · «${esc(excerpt(l.note, 90))}»` : ''}</div>
            </div>
          </li>`).join('')}</ul>`
      : emptyState({ icon: 'history', title: 'Sin actualizaciones', text: 'Cuando las cuadrillas registren avances en sus objetivos aparecerán aquí.' });
  };

  const tick = () => {
    const run = (Date.now() - loadedAt) / 1000;
    const hours = ctx.el.querySelector('[data-hours]');
    if (!hours) return;
    hours.textContent = fmt.hours(data.kpis.seconds_today + data.kpis.working * run);
    data.staff.forEach((s) => {
      const el = ctx.el.querySelector(`[data-staff-time="${s.id}"]`);
      if (!el) return;
      if (s.status === 'working') el.textContent = `${fmt.duration(s.today_seconds + run)} · desde ${fmt.time(s.shift.clock_in)}`;
      else if (s.status === 'paused') el.textContent = `Pausa de ${fmt.duration(s.shift.current_pause_seconds + run)}`;
      else if (s.today_seconds) el.textContent = `Hoy: ${fmt.duration(s.today_seconds)}`;
      else el.textContent = s.last_seen_at ? `Visto ${fmt.relative(s.last_seen_at)}` : 'Sin accesos';
    });
    const ago = Math.round((Date.now() - lastOk) / 1000);
    const stale = ago > 40;
    $('[data-live]').classList.toggle('stale', stale);
    $('[data-updated]').textContent = stale ? `Sin respuesta del servidor desde hace ${ago} s · reintentando` : `Actualizado hace ${ago} s`;
  };

  const renderAll = (newIds) => { renderKpis(); renderStaff(); renderFeed(newIds); renderSide(); tick(); };

  const refresh = async () => {
    const d = await get('admin.live');
    if (!ctx.isActive()) return;
    const fresh = d.feed.filter((f) => !seen.has(f.id));
    fresh.forEach((f) => seen.add(f.id));
    data = d;
    loadedAt = Date.now();
    lastOk = Date.now();
    renderAll(fresh.map((f) => f.id));
    const flagged = fresh.filter((f) => f.highlighted);
    if (flagged.length) toast(`Incidencia destacada en el diario de ${flagged[0].user_name}`, 'warning', { ms: 7000 });
    else if (fresh.length) toast(fresh.length === 1 ? `Nuevo registro de ${fresh[0].user_name}` : `${fresh.length} registros nuevos en el diario`, 'info');
  };

  get('admin.trend', { days: 14 }).then((t) => {
    if (!ctx.isActive()) return;
    $('[data-trend]').innerHTML = trendChartSVG(t.points);
  }).catch(() => {
    const el = $('[data-trend]');
    if (el) el.innerHTML = emptyState({ icon: 'chart', title: 'No se ha podido cargar el gráfico' });
  });

  renderAll();
  $('[data-filter]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-f]');
    if (!b) return;
    filter = b.dataset.f;
    ctx.el.querySelectorAll('[data-f]').forEach((x) => x.classList.toggle('active', x === b));
    renderStaff();
    tick();
  });
  $('[data-refresh]').addEventListener('click', (e) => busy(e.currentTarget, refresh));
  const feedEl = $('[data-feed]');
  feedEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-eval]');
    if (!b) return;
    const it = data.feed.find((x) => x.id === Number(b.dataset.eval));
    openRubric(it, { onSaved: () => refresh().catch(() => {}) });
  });
  bindEntryClicks(feedEl, (id) => openInterventionDetail(id, { onChanged: () => refresh().catch(() => {}) }));

  const timer = setInterval(tick, 1000);
  ctx.onCleanup(() => clearInterval(timer));
  ctx.onCleanup(poll(refresh, 10000));
}

// ---------------------------------------------------------------------------
// Evaluación con rúbrica
// ---------------------------------------------------------------------------

async function evaluate(ctx) {
  const tab = ctx.query.vista === 'evaluadas' ? 'done' : 'pending';
  const workers = workersOf(await get('users.list'));
  if (!ctx.isActive()) return;
  let userId = ctx.query.trabajadora || '';
  let items = [];
  let cursor = null;

  ctx.el.innerHTML = `
    <div class="page-actions">
      <div class="seg">
        <button type="button" data-tab="pending" class="${tab === 'pending' ? 'active' : ''}">Pendientes</button>
        <button type="button" data-tab="done" class="${tab === 'done' ? 'active' : ''}">Evaluadas</button>
      </div>
      <span class="spacer"></span>
      <select class="select" style="max-width:260px" data-user aria-label="Filtrar por trabajadora">${options(workers.map((w) => [w.id, w.name]), userId, { empty: 'Todas las trabajadoras' })}</select>
    </div>
    ${tab === 'pending' ? `<div class="notice notice-info" style="margin-bottom:14px">${icon('info')}<span>Se muestran del más antiguo al más reciente. Usa «Guardar y siguiente» para evaluar en cadena.</span></div>` : ''}
    <div class="entries" data-list>${skeleton([110, 110])}</div>
    <div style="text-align:center;margin-top:14px"><button type="button" class="btn btn-secondary" data-more hidden>Cargar más</button></div>`;

  const listEl = ctx.el.querySelector('[data-list]');
  const moreBtn = ctx.el.querySelector('[data-more]');

  const render = () => {
    listEl.innerHTML = items.length
      ? items.map((it) => interventionCard(it, {
        showAuthor: true,
        showEval: tab === 'done',
        extra: tab === 'pending'
          ? `<button type="button" class="btn btn-primary btn-sm" data-eval="${it.id}">${icon('clipboard')} Evaluar</button>`
          : `<button type="button" class="btn btn-ghost btn-sm" data-eval="${it.id}">${icon('edit')} Revisar</button>`,
      })).join('')
      : `<div class="card">${emptyState(tab === 'pending'
        ? { icon: 'check', title: 'Todo evaluado', text: 'No quedan registros pendientes de evaluación.' }
        : { icon: 'clipboard', title: 'Aún no hay registros evaluados' })}</div>`;
  };

  const load = async (reset) => {
    if (reset) { items = []; cursor = null; }
    const r = await get('interventions.list', { eval: tab, order: tab === 'pending' ? 'asc' : 'desc', user_id: userId, cursor, limit: 30 });
    if (!ctx.isActive()) return;
    items = items.concat(r.items);
    cursor = r.next_cursor;
    moreBtn.hidden = !r.has_more;
    render();
  };

  const openAt = (id) => {
    const idx = items.findIndex((x) => x.id === id);
    if (idx < 0) return;
    openRubric(items[idx], {
      hasNext: tab === 'pending' && idx < items.length - 1,
      onSaved: (updated, { next }) => {
        if (tab === 'pending') items.splice(idx, 1);
        else items[idx] = updated;
        render();
        if (next && items[idx]) openAt(items[idx].id);
      },
    });
  };

  listEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-eval]');
    if (b) openAt(Number(b.dataset.eval));
  });
  bindEntryClicks(listEl, (id) => openInterventionDetail(id, { onChanged: () => load(true) }));
  ctx.el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => ctx.navigate(b.dataset.tab === 'done' ? '/evaluar?vista=evaluadas' : '/evaluar', { replace: true })));
  ctx.el.querySelector('[data-user]').addEventListener('change', (e) => { userId = e.target.value; load(true).catch((err) => toast(err.message, 'error')); });
  moreBtn.addEventListener('click', () => busy(moreBtn, () => load(false)));
  await load(true);
}

// ---------------------------------------------------------------------------
// Diario completo
// ---------------------------------------------------------------------------

async function diaryAdmin(ctx) {
  const [users, clients] = await Promise.all([get('users.list'), get('clients.list')]);
  if (!ctx.isActive()) return;
  let items = [];
  let cursor = null;

  ctx.el.innerHTML = `
    <form class="card toolbar" data-filters style="padding:14px">
      <div class="field"><label for="df-user">Trabajadora</label><select id="df-user" name="user_id">${options(workersOf(users).map((w) => [w.id, w.name]), ctx.query.trabajadora || '', { empty: 'Todas' })}</select></div>
      <div class="field"><label for="df-client">Usuario IFC+21</label><select id="df-client" name="client_id">${options(clients.map((c) => [c.id, c.name]), ctx.query.usuario || '', { empty: 'Todos' })}</select></div>
      <div class="field"><label for="df-type">Tipo</label><select id="df-type" name="type">${options(TYPES, '', { empty: 'Todos' })}</select></div>
      <div class="field"><label for="df-eval">Evaluación</label><select id="df-eval" name="eval">${options([['pending', 'Pendientes'], ['done', 'Evaluadas']], '', { empty: 'Todas' })}</select></div>
      <div class="field"><label for="df-from">Desde</label><input id="df-from" type="date" name="from"></div>
      <div class="field"><label for="df-to">Hasta</label><input id="df-to" type="date" name="to"></div>
      <label class="check" style="flex:0 0 auto;align-self:center;margin-top:18px"><input type="checkbox" name="highlighted" ${ctx.query.destacadas === '1' ? 'checked' : ''}> Solo destacadas</label>
      <div class="toolbar-actions"><button type="button" class="btn btn-secondary" data-csv>${icon('download')} Exportar CSV</button></div>
    </form>
    <div class="entries" data-list>${skeleton([110, 110])}</div>
    <div style="text-align:center;margin-top:14px"><button type="button" class="btn btn-secondary" data-more hidden>Cargar más</button></div>`;

  const form = ctx.el.querySelector('[data-filters]');
  const listEl = ctx.el.querySelector('[data-list]');
  const moreBtn = ctx.el.querySelector('[data-more]');

  const load = async (reset) => {
    if (reset) { items = []; cursor = null; }
    const f = formValues(form);
    const r = await get('interventions.list', { ...f, cursor, limit: 30 });
    if (!ctx.isActive()) return;
    items = items.concat(r.items);
    cursor = r.next_cursor;
    moreBtn.hidden = !r.has_more;
    listEl.innerHTML = items.length
      ? items.map((it) => interventionCard(it, { showAuthor: true })).join('')
      : `<div class="card">${emptyState({ icon: 'search', title: 'Sin resultados', text: 'No hay registros que coincidan con los filtros.' })}</div>`;
  };

  const reload = debounce(() => load(true).catch((e) => toast(e.message, 'error')), 250);
  form.addEventListener('change', reload);
  form.addEventListener('submit', (e) => e.preventDefault());
  form.querySelector('[data-csv]').addEventListener('click', () => {
    const f = formValues(form);
    downloadUrl(apiUrl('admin.export', { type: 'interventions', from: f.from || '2000-01-01', to: f.to || isoDate(), user_id: f.user_id }));
  });
  moreBtn.addEventListener('click', () => busy(moreBtn, () => load(false)));
  bindEntryClicks(listEl, (id) => openInterventionDetail(id, { onChanged: () => load(true) }));
  await load(true);
}

// ---------------------------------------------------------------------------
// Control de presencia
// ---------------------------------------------------------------------------

async function shiftsAdmin(ctx) {
  const today = isoDate();
  const workers = workersOf(await get('users.list'));
  if (!ctx.isActive()) return;

  ctx.el.innerHTML = `
    <form class="card toolbar" style="padding:14px" data-filters>
      <div class="field"><label for="sf-from">Desde</label><input id="sf-from" type="date" name="from" value="${esc(ctx.query.desde || today)}" max="${today}"></div>
      <div class="field"><label for="sf-to">Hasta</label><input id="sf-to" type="date" name="to" value="${esc(ctx.query.hasta || today)}" max="${today}"></div>
      <div class="field"><label for="sf-user">Trabajadora</label><select id="sf-user" name="user_id">${options(workers.map((w) => [w.id, w.name]), ctx.query.trabajadora || '', { empty: 'Toda la plantilla' })}</select></div>
      <div class="toolbar-actions">
        <div class="seg seg-sm">${[['hoy', 'Hoy'], ['semana', 'Semana'], ['mes', 'Mes']].map(([k, l]) => `<button type="button" data-quick="${k}">${l}</button>`).join('')}</div>
        <button type="button" class="btn btn-secondary" data-csv>${icon('download')} CSV</button>
      </div>
    </form>
    <div data-body>${skeleton([140, 220])}</div>`;

  const form = ctx.el.querySelector('[data-filters]');
  const body = ctx.el.querySelector('[data-body]');
  let current = null;

  const load = async () => {
    const f = formValues(form);
    const d = await get('shifts.list', f);
    if (!ctx.isActive()) return;
    current = d;
    const total = d.totals.reduce((s, t) => s + t.worked_seconds, 0);
    body.innerHTML = `
      <section class="card" style="margin-bottom:14px">
        <header class="card-head"><h3>${icon('users')} Resumen por trabajadora</h3><span class="small muted">${fmt.date(d.from)} – ${fmt.date(d.to)}</span></header>
        ${d.totals.length ? `
          <div class="table-wrap"><table class="table">
            <thead><tr><th>Trabajadora</th><th class="num">Días</th><th class="num">Jornadas</th><th class="num">Pausas</th><th class="num">Horas efectivas</th><th>Estado</th></tr></thead>
            <tbody>${d.totals.map((t) => `
              <tr>
                <td><div class="person">${avatar(t.user_name, t.user_color, 'sm')}<strong>${esc(t.user_name)}</strong></div></td>
                <td class="num">${t.days}</td><td class="num">${t.shifts}</td>
                <td class="num">${fmt.duration(t.paused_seconds)}</td>
                <td class="num"><strong>${fmt.duration(t.worked_seconds)}</strong></td>
                <td>${t.open ? badge('Jornada abierta', 'green') : badge('Cerrado', 'gray')}</td>
              </tr>`).join('')}
            </tbody>
            <tfoot><tr><td><strong>Total</strong></td><td></td><td class="num"><strong>${d.shifts.length}</strong></td><td></td><td class="num"><strong>${fmt.duration(total)}</strong></td><td></td></tr></tfoot>
          </table></div>`
          : emptyState({ icon: 'clock', title: 'Sin fichajes en este periodo' })}
      </section>
      ${d.shifts.length ? `
        <section class="card">
          <header class="card-head"><h3>${icon('clock')} Registro de jornadas</h3><span class="small muted">${d.shifts.length} jornadas</span></header>
          <div class="table-wrap"><table class="table">
            <thead><tr><th>Fecha</th><th>Trabajadora</th><th class="num">Entrada</th><th class="num">Salida</th><th class="num">Pausas</th><th class="num">Efectivo</th><th>Estado</th><th></th></tr></thead>
            <tbody>${d.shifts.map((s) => `
              <tr>
                <td class="nowrap">${fmt.dateWeek(s.work_date)}</td>
                <td><div class="person">${avatar(s.user_name, s.user_color, 'xs')}<strong>${esc(s.user_name)}</strong></div></td>
                <td class="num">${fmt.time(s.clock_in)}</td>
                <td class="num">${s.clock_out ? fmt.time(s.clock_out) : '—'}</td>
                <td class="num">${s.pauses_count} · ${fmt.duration(s.paused_seconds)}</td>
                <td class="num"><strong>${fmt.duration(s.worked_seconds)}</strong></td>
                <td class="nowrap">${s.status === 'closed' ? (s.closed_by_admin ? badge('Cerrada por Dirección', 'violet') : badge('Cerrada', 'gray')) : statusPill(s.status)}${s.stale ? ` ${badge('Sin salida', 'red')}` : ''}</td>
                <td>${s.status !== 'closed' ? `<button type="button" class="btn btn-secondary btn-sm" data-close="${s.id}">Cerrar</button>` : ''}</td>
              </tr>`).join('')}
            </tbody>
          </table></div>
        </section>` : ''}`;
  };

  const openClose = (s) => {
    const inDate = parseDate(s.clock_in);
    let out = new Date();
    if (s.stale) {
      out = new Date(inDate.getFullYear(), inDate.getMonth(), inDate.getDate(), 15, 0);
      if (out <= inDate) out = new Date(inDate.getTime() + 3600000);
    }
    modal({
      title: 'Cerrar jornada',
      size: 'sm',
      backdrop: false,
      body: `
        <form class="form-grid" novalidate>
          <p><strong>${esc(s.user_name)}</strong><br><span class="muted">Entrada: ${fmt.dateTime(s.clock_in)}</span></p>
          <div class="field"><label for="cs-out">Hora real de salida</label><input id="cs-out" type="datetime-local" name="clock_out" value="${localDateTimeValue(out)}" min="${localDateTimeValue(inDate)}" max="${localDateTimeValue()}"></div>
          <div class="field"><label for="cs-note">Observación</label><input id="cs-note" name="note" maxlength="255" value="Cierre por Dirección: salida no fichada"></div>
          <p class="form-error" hidden></p>
        </form>`,
      actions: [
        { label: 'Cancelar' },
        {
          label: 'Cerrar jornada', variant: 'primary',
          onClick: async ({ close, body: b }) => {
            const f = b.querySelector('form');
            try {
              await post('shifts.close', { id: s.id, ...formValues(f) });
              toast('Jornada cerrada', 'success');
              close();
              load();
            } catch (e) {
              showFormError(f, e.message);
            }
          },
        },
      ],
    });
  };

  form.addEventListener('change', () => load().catch((e) => toast(e.message, 'error')));
  form.addEventListener('submit', (e) => e.preventDefault());
  form.querySelectorAll('[data-quick]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.quick;
    form.from.value = k === 'hoy' ? today : k === 'semana' ? weekStart() : `${today.slice(0, 8)}01`;
    form.to.value = today;
    load().catch((e) => toast(e.message, 'error'));
  }));
  form.querySelector('[data-csv]').addEventListener('click', () => downloadUrl(apiUrl('admin.export', { type: 'shifts', ...formValues(form) })));
  body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-close]');
    if (b) openClose(current.shifts.find((s) => s.id === Number(b.dataset.close)));
  });

  await load();
  ctx.onCleanup(poll(() => (form.to.value >= today ? load() : null), 30000));
}

// ---------------------------------------------------------------------------
// Plantilla
// ---------------------------------------------------------------------------

function openUserForm(u, onSaved) {
  const body = `
    <form class="form-grid" novalidate>
      <div class="field-row">
        <div class="field"><label for="uf-name">Nombre y apellidos <span class="req">*</span></label><input id="uf-name" name="name" maxlength="120" value="${esc(u?.name || '')}"></div>
        <div class="field"><label for="uf-role">Rol</label><select id="uf-role" name="role">${options([['worker', 'Trabajadora (alumnado)'], ['admin', 'Dirección / RRHH (profesorado)']], u?.role || 'worker')}</select></div>
      </div>
      <div class="field-row">
        <div class="field"><label for="uf-pos">Puesto</label><input id="uf-pos" name="position" maxlength="120" value="${esc(u?.position || '')}" placeholder="Técnica en Integración Social"></div>
        <div class="field"><label for="uf-code">Nº de empleada / código</label><input id="uf-code" name="employee_code" maxlength="30" value="${esc(u?.employee_code || '')}"></div>
      </div>
      <p class="form-error" hidden></p>
    </form>`;
  modal({
    title: u ? 'Editar cuenta' : 'Nueva cuenta',
    backdrop: false,
    body,
    actions: [
      { label: 'Cancelar' },
      {
        label: u ? 'Guardar cambios' : 'Crear cuenta', variant: 'primary', icon: 'check',
        onClick: async ({ close, body: b }) => {
          const form = b.querySelector('form');
          const v = formValues(form);
          if (!v.name.trim()) return showFormError(form, 'El nombre es obligatorio.');
          try {
            await post('users.save', { id: u?.id, ...v });
            toast(u ? 'Cuenta actualizada' : 'Cuenta creada', 'success');
            close();
            onSaved?.();
          } catch (e) {
            showFormError(form, e.message);
          }
          return undefined;
        },
      },
    ],
  });
}

function openBulkUsers(onSaved) {
  modal({
    title: 'Alta múltiple de trabajadoras',
    size: 'lg',
    backdrop: false,
    body: `
      <form class="form-grid" novalidate>
        <p class="muted">Escribe un nombre y apellidos por línea. No hace falta contraseña: entrarán eligiendo su nombre y confirmando «¿Eres…?».</p>
        <div class="field"><label for="bulk-lines">Listado</label><textarea id="bulk-lines" name="lines" rows="10" placeholder="Lucía Fernández Ruiz&#10;Marta Gil Soto"></textarea></div>
        <p class="form-error" hidden></p>
      </form>`,
    actions: [
      { label: 'Cancelar' },
      {
        label: 'Crear cuentas', variant: 'primary', icon: 'users',
        onClick: async ({ close, body: b }) => {
          const form = b.querySelector('form');
          try {
            const r = await post('users.bulk', formValues(form));
            close();
            onSaved?.();
            if (r.errors.length) toast(`${r.errors.length} línea(s) con errores: ${r.errors[0]}`, 'warning', { ms: 9000 });
            if (r.created.length) toast(`${r.created.length} cuenta(s) creada(s)`, 'success');
          } catch (e) {
            showFormError(form, e.message);
          }
        },
      },
    ],
  });
}

async function staff(ctx) {
  let users = await get('users.list');
  if (!ctx.isActive()) return;
  let q = (ctx.query.q || '').trim().toLowerCase();

  ctx.el.innerHTML = `
    <div class="page-actions">
      <input class="input" style="flex:1 1 240px" type="search" placeholder="Buscar por nombre…" data-q value="${esc(ctx.query.q || '')}" aria-label="Buscar en la plantilla">
      <button type="button" class="btn btn-secondary" data-archive-year>${icon('history')} Archivar curso actual</button>
      <button type="button" class="btn btn-secondary" data-bulk>${icon('users')} Alta múltiple</button>
      <button type="button" class="btn btn-primary" data-new>${icon('plus')} Nueva cuenta</button>
    </div>
    <div data-list></div>`;
  const listEl = ctx.el.querySelector('[data-list]');

  const table = (list) => `
    <div class="table-wrap"><table class="table">
      <thead><tr><th>Persona</th><th>Puesto</th><th>Curso</th><th>Cuadrillas</th><th>Última conexión</th><th>Estado</th><th></th></tr></thead>
      <tbody>${list.map((u) => `
        <tr data-user="${u.id}">
          <td><div class="person">${avatar(u.name, u.color, 'sm')}<div><strong>${esc(u.name)}</strong>${u.employee_code ? `<span>Nº ${esc(u.employee_code)}</span>` : ''}</div></div></td>
          <td>${esc(u.position)}</td>
          <td class="small nowrap">${esc(u.academic_year || '—')}</td>
          <td>${u.teams.map((t) => badge(t.name, 'gray')).join(' ') || '<span class="small muted">—</span>'}</td>
          <td class="small nowrap">${u.last_seen_at ? fmt.relative(u.last_seen_at) : 'Nunca'}</td>
          <td>${u.active ? badge('Activa', 'green') : badge('Desactivada', 'gray')}</td>
          <td class="nowrap">
            <button type="button" class="btn-icon" data-edit title="Editar" aria-label="Editar">${icon('edit')}</button>
            ${u.id !== ctx.user.id ? `<button type="button" class="btn-icon" data-toggle title="${u.active ? 'Desactivar' : 'Reactivar'}" aria-label="${u.active ? 'Desactivar' : 'Reactivar'}">${icon(u.active ? 'x' : 'check')}</button>` : ''}
          </td>
        </tr>`).join('')}
      </tbody>
    </table></div>`;

  const render = () => {
    const f = users.filter((u) => !q || u.name.toLowerCase().includes(q));
    const section = (title, list, emptyText) => `
      <section class="card" style="margin-bottom:14px">
        <header class="card-head"><h3>${title}</h3><span class="badge badge-gray">${list.length}</span></header>
        ${list.length ? table(list) : emptyState({ icon: 'users', title: emptyText })}
      </section>`;
    listEl.innerHTML = section(`${icon('users')} Trabajadoras`, f.filter((u) => u.role === 'worker'), q ? 'Sin resultados' : 'Aún no hay trabajadoras dadas de alta')
      + section(`${icon('briefcase')} Dirección / RRHH`, f.filter((u) => u.role === 'admin'), 'Sin resultados');
  };

  const reload = async () => { users = await get('users.list'); if (ctx.isActive()) render(); };
  render();

  ctx.el.querySelector('[data-q]').addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); render(); });
  ctx.el.querySelector('[data-new]').addEventListener('click', () => openUserForm(null, reload));
  ctx.el.querySelector('[data-bulk]').addEventListener('click', () => openBulkUsers(reload));
  ctx.el.querySelector('[data-archive-year]').addEventListener('click', async (e) => {
    const activeWorkers = users.filter((u) => u.role === 'worker' && u.active).length;
    if (!activeWorkers) { toast('No hay alumnado activo que archivar.', 'info'); return; }
    const ok = await confirmDialog({
      title: 'Archivar el curso actual',
      message: `Se desactivarán de golpe las ${activeWorkers} cuentas de alumnado activas. Su historial (fichajes, diario, objetivos) se conserva intacto y sigue disponible en Informes filtrando por curso. Después podrás dar de alta al alumnado del nuevo curso con «Alta múltiple».`,
      confirmLabel: 'Archivar curso',
      danger: true,
    });
    if (!ok) return;
    await busy(e.currentTarget, async () => {
      const r = await post('users.archive_year');
      toast(`${r.archived} cuenta(s) archivada(s). Curso siguiente: ${r.next_year}.`, 'success', { ms: 7000 });
      reload();
    });
  });
  listEl.addEventListener('click', async (e) => {
    const row = e.target.closest('[data-user]');
    if (!row) return;
    const u = users.find((x) => x.id === Number(row.dataset.user));
    if (e.target.closest('[data-edit]')) openUserForm(u, reload);
    if (e.target.closest('[data-toggle]')) {
      if (u.active) {
        const ok = await confirmDialog({ title: 'Desactivar cuenta', message: `${u.name} no podrá acceder a la aplicación. Su historial se conserva.`, confirmLabel: 'Desactivar', danger: true });
        if (!ok) return;
      }
      await busy(e.target.closest('button'), async () => {
        await post('users.toggle', { id: u.id });
        toast(u.active ? 'Cuenta desactivada' : 'Cuenta reactivada', 'success');
        reload();
      });
    }
  });
}

// ---------------------------------------------------------------------------
// Cuadrillas
// ---------------------------------------------------------------------------

function openTeamForm(t, { workers, clients, teamCount, onSaved }) {
  const selected = new Set((t?.members || []).map((m) => m.id));
  const color = t?.color || TEAM_COLORS[teamCount % TEAM_COLORS.length];
  const body = `
    <form class="form-grid" novalidate>
      <div class="field-row">
        <div class="field"><label for="tf-name">Nombre de la cuadrilla <span class="req">*</span></label><input id="tf-name" name="name" maxlength="80" value="${esc(t?.name || '')}" placeholder="Ej.: Cuadrilla Azul"></div>
        <div class="field"><label for="tf-client">Usuario IFC+21 asignado</label><select id="tf-client" name="client_id">${options(clients.filter((c) => c.active || c.id === t?.client_id).map((c) => [c.id, c.name + (c.code ? ` · ${c.code}` : '')]), t?.client_id || '', { empty: '— Sin asignar —' })}</select></div>
      </div>
      <div class="field"><span class="field-label">Color identificativo</span>
        <div class="swatches">${TEAM_COLORS.map((c) => `<label style="--sw:${c}" title="Color ${c}"><input type="radio" name="color" value="${c}" ${c === color ? 'checked' : ''}></label>`).join('')}</div>
      </div>
      <div class="field">
        <span class="field-label">Integrantes <span class="req">*</span> <span class="muted" data-count></span></span>
        <input class="input" type="search" placeholder="Buscar trabajadora…" data-search aria-label="Buscar trabajadora">
        <div class="pick-list">
          ${workers.map((w) => `
            <label class="pick" data-name="${esc(w.name.toLowerCase())}">
              <input type="checkbox" name="member_ids[]" value="${w.id}" ${selected.has(w.id) ? 'checked' : ''}>
              ${avatar(w.name, w.color, 'sm')}
              <span class="pick-body"><strong>${esc(w.name)}</strong><span>${esc(w.teams.filter((x) => x.id !== t?.id).map((x) => x.name).join(', ') || 'Sin otras cuadrillas')}</span></span>
            </label>`).join('') || '<p class="small muted">No hay trabajadoras activas. Dalas de alta en Plantilla.</p>'}
        </div>
        <span class="hint" data-hint>Recomendado: pareja o trío (2–3 integrantes).</span>
      </div>
      <p class="form-error" hidden></p>
    </form>`;
  const m = modal({
    title: t ? 'Editar cuadrilla' : 'Nueva cuadrilla',
    size: 'lg',
    backdrop: false,
    body,
    actions: [
      { label: 'Cancelar' },
      {
        label: 'Guardar cuadrilla', variant: 'primary', icon: 'check',
        onClick: async ({ close, body: b }) => {
          const form = b.querySelector('form');
          const v = formValues(form);
          if (!v.name.trim()) return showFormError(form, 'Indica un nombre para la cuadrilla.');
          if (!v.member_ids.length) return showFormError(form, 'Selecciona al menos una integrante.');
          try {
            await post('teams.save', { id: t?.id, ...v });
            toast('Cuadrilla guardada', 'success');
            close();
            onSaved?.();
          } catch (e) {
            showFormError(form, e.message);
          }
          return undefined;
        },
      },
    ],
  });
  const form = m.body.querySelector('form');
  const count = () => {
    const n = form.querySelectorAll('[name="member_ids[]"]:checked').length;
    form.querySelector('[data-count]').textContent = `(${n} seleccionada${n === 1 ? '' : 's'})`;
    form.querySelector('[data-hint]').style.color = n > 3 ? 'var(--amber-700)' : '';
  };
  form.addEventListener('change', count);
  form.querySelector('[data-search]').addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    form.querySelectorAll('.pick').forEach((p) => { p.hidden = q && !p.dataset.name.includes(q); });
  });
  count();
}

async function teams(ctx) {
  const archived = ctx.query.archivadas === '1';
  const [list, users, clients] = await Promise.all([get('teams.list', { archived }), get('users.list'), get('clients.list')]);
  if (!ctx.isActive()) return;
  const workers = workersOf(users).filter((u) => u.active);
  const unassigned = workers.filter((w) => !w.teams.length);

  ctx.el.innerHTML = `
    <div class="page-actions">
      <p class="muted small" style="flex:1 1 260px">Cada cuadrilla (pareja o trío) atiende a un usuario IFC+21 y comparte sus objetivos semanales.</p>
      <label class="check" style="align-items:center"><input type="checkbox" data-archived ${archived ? 'checked' : ''}> Ver archivadas</label>
      <button type="button" class="btn btn-primary" data-new>${icon('plus')} Nueva cuadrilla</button>
    </div>
    ${unassigned.length ? `<div class="notice notice-warning" style="margin-bottom:14px">${icon('alert')}<span><strong>Sin cuadrilla:</strong> ${unassigned.map((w) => esc(w.name)).join(', ')}</span></div>` : ''}
    <div class="cards-grid">
      ${list.length ? list.map((t) => `
        <article class="card team-card" style="--team:${esc(t.color)}" data-team="${t.id}">
          <div class="row"><h3>${esc(t.name)}</h3><span class="spacer"></span>${t.active ? '' : badge('Archivada', 'gray')}</div>
          <p class="meta" style="margin-top:6px">${icon('idcard')}${t.client_name ? esc(t.client_name + (t.client_code ? ` · ${t.client_code}` : '')) : 'Sin usuario asignado'}</p>
          <div class="team-members">${t.members.map((mb) => `<span class="member-chip">${avatar(mb.name, mb.color, 'xs')}${esc(mb.name)}</span>`).join('') || '<span class="small muted">Sin integrantes</span>'}</div>
          ${t.active && (t.members.length < 2 || t.members.length > 3) ? `<p class="small" style="color:var(--amber-700);margin-top:8px">Recomendado: 2 o 3 integrantes</p>` : ''}
          <div style="margin-top:12px">
            <p class="small muted" style="margin-bottom:4px">Objetivos de esta semana: ${t.objectives_count}</p>
            ${t.objectives_count ? progressBar(t.avg_progress) : ''}
          </div>
          <div class="card-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-edit>${icon('edit')} Editar</button>
            <a class="btn btn-ghost btn-sm" href="#/objetivos">${icon('target')} Objetivos</a>
            <span class="spacer"></span>
            <button type="button" class="btn btn-ghost btn-sm" data-archive>${t.active ? 'Archivar' : 'Reactivar'}</button>
          </div>
        </article>`).join('')
        : `<div class="card">${emptyState({ icon: 'layers', title: 'Aún no hay cuadrillas', text: 'Agrupa a las trabajadoras en parejas o tríos y asígnales un usuario IFC+21.' })}</div>`}
    </div>`;

  const formOpts = { workers, clients, teamCount: list.length, onSaved: () => ctx.reload() };
  ctx.el.querySelector('[data-new]').addEventListener('click', () => openTeamForm(null, formOpts));
  ctx.el.querySelector('[data-archived]').addEventListener('change', (e) => ctx.navigate(e.target.checked ? '/cuadrillas?archivadas=1' : '/cuadrillas', { replace: true }));
  ctx.el.addEventListener('click', async (e) => {
    const card = e.target.closest('[data-team]');
    if (!card) return;
    const t = list.find((x) => x.id === Number(card.dataset.team));
    if (e.target.closest('[data-edit]')) openTeamForm(t, formOpts);
    if (e.target.closest('[data-archive]')) {
      if (t.active && !(await confirmDialog({ title: 'Archivar cuadrilla', message: `«${t.name}» dejará de aparecer a sus integrantes. Sus registros y objetivos se conservan.`, confirmLabel: 'Archivar' }))) return;
      await busy(e.target.closest('button'), async () => {
        await post('teams.toggle', { id: t.id });
        toast(t.active ? 'Cuadrilla archivada' : 'Cuadrilla reactivada', 'success');
        ctx.reload();
      });
    }
  });
}

// ---------------------------------------------------------------------------
// Usuarios IFC+21
// ---------------------------------------------------------------------------

const DEFAULT_PROTOCOL_TEXT = [
  'Mantener la calma y hablarle con voz tranquila y frases cortas.',
  'Retirarle a un espacio con menos estímulos.',
  'Ofrecerle su objeto o actividad de regulación.',
  'No sujetar ni forzar el contacto físico salvo peligro inminente.',
  'Avisar al profesorado responsable.',
  'Si hay riesgo para su salud, llamar al 112.',
].join('\n');

function openClientForm(c, onSaved) {
  const ta = (name, label, { rows = 3, hint = '', placeholder = '' } = {}) => `
    <div class="field">
      <label for="cf-${name}">${label}</label>
      <textarea id="cf-${name}" name="${name}" rows="${rows}" placeholder="${esc(placeholder)}">${esc(c?.[name] || '')}</textarea>
      ${hint ? `<span class="hint">${esc(hint)}</span>` : ''}
    </div>`;
  const body = `
    <form class="stack-lg" novalidate>
      <div class="notice notice-info">${icon('lock')}<span>Registra solo la información imprescindible para la atención. Recomendado: nombre de pila o iniciales y un código interno.</span></div>
      <fieldset class="form-grid">
        <legend class="fieldset-title">${icon('info')} Datos generales</legend>
        <div class="field-row">
          <div class="field"><label for="cf-name">Nombre <span class="req">*</span></label><input id="cf-name" name="name" maxlength="120" value="${esc(c?.name || '')}" placeholder="Ej.: Álex R."></div>
          <div class="field"><label for="cf-code">Código interno</label><input id="cf-code" name="code" maxlength="20" value="${esc(c?.code || '')}" placeholder="Ej.: IFC-01"></div>
        </div>
        <div class="field-row">
          <div class="field"><label for="cf-birth">Fecha de nacimiento</label><input id="cf-birth" type="date" name="birth_date" value="${esc(c?.birth_date || '')}"></div>
          <div class="field"><label for="cf-group">Grupo</label><input id="cf-group" name="group_name" maxlength="80" value="${esc(c?.group_name || '')}" placeholder="Ej.: IFC+21 · 1.º"></div>
        </div>
        ${ta('general_info', 'Información general', { placeholder: 'Rutinas, preferencias, aspectos relevantes para la convivencia…' })}
        ${ta('communication', 'Comunicación', { placeholder: 'Cómo se comunica, apoyos visuales, cómo darle instrucciones…' })}
        ${ta('interests', 'Intereses y motivadores')}
      </fieldset>
      <fieldset class="form-grid">
        <legend class="fieldset-title">${icon('heart')} Necesidades de apoyo</legend>
        ${ta('support_needs', 'Necesidades de apoyo', { rows: 4, placeholder: 'Autonomía, desplazamientos, uso del dinero, habilidades sociales…' })}
      </fieldset>
      <fieldset class="form-grid">
        <legend class="fieldset-title">${icon('pill')} Salud</legend>
        <div class="field-row">${ta('allergies', 'Alergias', { rows: 2 })}${ta('medication', 'Medicación', { rows: 2, placeholder: 'Nombre, pauta y quién la administra' })}</div>
        ${ta('health_notes', 'Otras observaciones de salud', { rows: 2 })}
      </fieldset>
      <fieldset class="form-grid">
        <legend class="fieldset-title">${icon('siren')} Protocolo de emergencia (botón SOS)</legend>
        ${ta('emergency_contact', 'Contacto de emergencia', { rows: 2, placeholder: 'Madre: 600 000 000\nTutor del centro: 900 000 000', hint: 'Los teléfonos se convierten en botones de llamada.' })}
        <div class="field-row">${ta('crisis_signs', 'Señales de alerta', { hint: 'Una por línea.' })}${ta('crisis_triggers', 'Posibles desencadenantes', { hint: 'Uno por línea.' })}</div>
        ${ta('crisis_protocol', 'Pasos de actuación ante una crisis', { rows: 6, hint: 'Un paso por línea; se muestran numerados en la pantalla SOS.' })}
        <div><button type="button" class="btn btn-ghost btn-sm" data-template>${icon('file')} Usar plantilla de pasos</button></div>
        ${ta('crisis_avoid', 'Qué NO hacer', { hint: 'Una pauta por línea.' })}
      </fieldset>
      <p class="form-error" hidden></p>
    </form>`;
  const m = modal({
    title: c ? `Editar ficha · ${c.name}` : 'Nueva ficha de usuario',
    size: 'lg',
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
            const r = await post('clients.save', { id: c?.id, ...v });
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
  m.body.querySelector('[data-template]').addEventListener('click', () => {
    const t = m.body.querySelector('[name=crisis_protocol]');
    if (t.value.trim() && !window.confirm('¿Sustituir los pasos actuales por la plantilla?')) return;
    t.value = DEFAULT_PROTOCOL_TEXT;
  });
}

async function clientsAdmin(ctx) {
  const list = await get('clients.list');
  if (!ctx.isActive()) return;
  ctx.el.innerHTML = `
    <div class="page-actions">
      <div class="notice notice-info" style="flex:1 1 320px">${icon('lock')}<span>Datos de categoría especial (salud). Las trabajadoras solo ven las fichas de los usuarios de su cuadrilla, en modo lectura.</span></div>
      <button type="button" class="btn btn-primary" data-new>${icon('plus')} Nueva ficha</button>
    </div>
    <div class="cards-grid">
      ${list.length ? list.map((c) => {
        const age = fmt.age(c.birth_date);
        return `
          <article class="card" data-client="${c.id}">
            <div class="client-card">
              ${avatar(c.name, c.active ? '#0B7A6E' : '#94a3b8', 'lg')}
              <div class="client-card-body">
                <strong>${esc(c.name)}</strong>
                <span class="sub">${esc([c.code, c.group_name, age != null ? `${age} años` : ''].filter(Boolean).join(' · ')) || '&nbsp;'}</span>
                <div class="client-card-flags">
                  ${c.active ? '' : badge('Desactivada', 'gray')}
                  ${c.has_allergies ? badge('Alergias', 'red', 'alert') : ''}
                  ${c.has_medication ? badge('Medicación', 'blue', 'pill') : ''}
                </div>
              </div>
            </div>
            ${c.support_summary ? `<p class="small muted" style="margin-top:10px">${esc(c.support_summary)}</p>` : ''}
            <div class="team-members">${c.teams.map((t) => `<span class="member-chip"><span class="avatar xs" style="--av:${esc(t.color)}"></span>${esc(t.name)}</span>`).join('') || '<span class="small muted">Sin cuadrilla asignada</span>'}</div>
            <div class="card-actions">
              <a class="btn btn-secondary btn-sm" href="#/usuarios/${c.id}">${icon('eye')} Ver ficha</a>
              <button type="button" class="btn btn-ghost btn-sm" data-edit>${icon('edit')} Editar</button>
              <span class="spacer"></span>
              <button type="button" class="btn btn-ghost btn-sm" data-toggle>${c.active ? 'Desactivar' : 'Reactivar'}</button>
            </div>
          </article>`;
      }).join('') : `<div class="card">${emptyState({ icon: 'idcard', title: 'Aún no hay fichas', text: 'Crea las fichas de los usuarios del programa IFC+21 para asignarlos a las cuadrillas.' })}</div>`}
    </div>`;

  ctx.el.querySelector('[data-new]').addEventListener('click', () => openClientForm(null, () => ctx.reload()));
  ctx.el.addEventListener('click', async (e) => {
    const card = e.target.closest('[data-client]');
    if (!card) return;
    const id = Number(card.dataset.client);
    const c = list.find((x) => x.id === id);
    const edit = e.target.closest('[data-edit]');
    if (edit) {
      await busy(edit, async () => openClientForm(await get('clients.get', { id }), () => ctx.reload()));
    }
    const toggle = e.target.closest('[data-toggle]');
    if (toggle) {
      if (c.active && !(await confirmDialog({ title: 'Desactivar ficha', message: `La ficha de ${c.name} dejará de ser visible para las trabajadoras. Su historial se conserva.`, confirmLabel: 'Desactivar', danger: true }))) return;
      await busy(toggle, async () => {
        await post('clients.toggle', { id });
        toast(c.active ? 'Ficha desactivada' : 'Ficha reactivada', 'success');
        ctx.reload();
      });
    }
  });
}

async function clientView(ctx) {
  const c = await get('clients.get', { id: ctx.params.id });
  if (!ctx.isActive()) return;
  ctx.setTitle(c.name, 'Ficha de usuario IFC+21');
  ctx.el.innerHTML = `
    <div class="page-actions">
      <span class="spacer"></span>
      <button type="button" class="btn btn-secondary" data-edit>${icon('edit')} Editar ficha</button>
      <button type="button" class="btn btn-danger" data-sos>${icon('siren')} Ver pantalla SOS</button>
    </div>
    ${clientProfileHTML(c, { admin: true })}`;
  bindClientProfile(ctx.el, { navigate: ctx.navigate });
  ctx.el.querySelector('[data-edit]').addEventListener('click', () => openClientForm(c, () => ctx.reload()));
  ctx.el.querySelector('[data-sos]').addEventListener('click', () => openSOS(c));
}

// ---------------------------------------------------------------------------
// Objetivos semanales
// ---------------------------------------------------------------------------

const OBJECTIVE_SUGGESTIONS = [
  'Trabajar el uso del dinero en compras sencillas',
  'Fomentar el contacto visual durante la conversación',
  'Utilizar el transporte público con apoyo',
  'Iniciar y mantener una conversación breve',
  'Respetar el turno de palabra en grupo',
  'Gestionar la frustración ante cambios de rutina',
  'Planificar una actividad de ocio en la agenda',
  'Seguir instrucciones de dos pasos',
  'Pedir ayuda de forma adecuada',
];

function openObjectiveForm(o, { teamsList, week, preselect = [], onSaved }) {
  const body = `
    <form class="form-grid" novalidate>
      ${o ? `<p class="muted">Cuadrilla: <strong>${esc(o.team_name)}</strong>${o.client_name ? ` · ${esc(o.client_name)}` : ''}</p>` : `
        <div class="field">
          <span class="field-label">Cuadrillas <span class="req">*</span></span>
          <div class="pick-list">
            ${teamsList.map((t) => `
              <label class="pick">
                <input type="checkbox" name="team_ids[]" value="${t.id}" ${preselect.includes(t.id) ? 'checked' : ''}>
                <span class="avatar sm" style="--av:${esc(t.color)}">${icon('users')}</span>
                <span class="pick-body"><strong>${esc(t.name)}</strong><span>${esc(t.client_name || 'Sin usuario')}</span></span>
              </label>`).join('') || '<p class="small muted">Primero crea alguna cuadrilla.</p>'}
          </div>
          <span class="hint">Puedes asignar el mismo objetivo a varias cuadrillas a la vez.</span>
        </div>`}
      <div class="field">
        <label for="of-title">Objetivo <span class="req">*</span></label>
        <input id="of-title" name="title" maxlength="200" value="${esc(o?.title || '')}" placeholder="Ej.: Trabajar el uso del dinero">
        <div class="chips" style="margin-top:6px">${OBJECTIVE_SUGGESTIONS.map((s) => `<button type="button" class="chip-btn" data-sug="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      </div>
      <div class="field-row">
        <div class="field"><label for="of-area">Área</label><select id="of-area" name="area">${options(AREAS, o?.area || 'autonomia')}</select></div>
        <div class="field"><label for="of-week">Semana</label><input id="of-week" type="date" name="week" value="${esc(o?.week_start || week)}"><span class="hint">Se ajusta automáticamente al lunes de esa semana.</span></div>
      </div>
      <div class="field"><label for="of-desc">Descripción e indicadores de logro</label><textarea id="of-desc" name="description" rows="4" placeholder="¿Qué se espera observar? Ej.: paga con monedas en la cafetería y comprueba el cambio con ayuda.">${esc(o?.description || '')}</textarea></div>
      <p class="form-error" hidden></p>
    </form>`;
  const m = modal({
    title: o ? 'Editar objetivo' : 'Nuevo objetivo semanal',
    size: 'lg',
    backdrop: false,
    body,
    actions: [
      { label: 'Cancelar' },
      {
        label: 'Guardar objetivo', variant: 'primary', icon: 'check',
        onClick: async ({ close, body: b }) => {
          const form = b.querySelector('form');
          const v = formValues(form);
          if (!o && !v.team_ids.length) return showFormError(form, 'Selecciona al menos una cuadrilla.');
          if (!v.title.trim()) return showFormError(form, 'Escribe el objetivo.');
          try {
            const r = await post('objectives.save', { id: o?.id, ...v });
            toast(r.ids.length > 1 ? `Objetivo asignado a ${r.ids.length} cuadrillas` : 'Objetivo guardado', 'success');
            close();
            onSaved?.();
          } catch (e) {
            showFormError(form, e.message);
          }
          return undefined;
        },
      },
    ],
  });
  m.body.querySelectorAll('[data-sug]').forEach((b) => b.addEventListener('click', () => {
    m.body.querySelector('[name=title]').value = b.dataset.sug;
  }));
}

async function objectivesAdmin(ctx) {
  const week = /^\d{4}-\d{2}-\d{2}$/.test(ctx.query.semana || '') ? weekStart(ctx.query.semana) : weekStart();
  const [data, teamsList] = await Promise.all([get('objectives.list', { week }), get('teams.list')]);
  if (!ctx.isActive()) return;
  const items = data.objectives;

  const render = () => {
    const known = new Set(teamsList.map((t) => t.id));
    const orphan = items.filter((o) => !known.has(o.team_id));
    ctx.el.innerHTML = `
      ${weekNavHTML(week)}
      <div class="page-actions">
        <span class="small muted" style="flex:1 1 200px">${items.length} objetivos esta semana</span>
        <button type="button" class="btn btn-secondary" data-carry>${icon('history')} Traer pendientes de la semana anterior</button>
        <button type="button" class="btn btn-primary" data-new>${icon('plus')} Nuevo objetivo</button>
      </div>
      ${teamsList.length ? teamsList.map((t) => {
        const list = items.filter((o) => o.team_id === t.id);
        return `
          <section class="team-block">
            <div class="team-title">
              <span class="swatch" style="background:${esc(t.color)}"></span><h3>${esc(t.name)}</h3><span>${esc(t.client_name || 'Sin usuario')}</span>
              <span class="spacer"></span>
              <button type="button" class="btn btn-ghost btn-sm" data-new-team="${t.id}">${icon('plus')} Añadir</button>
            </div>
            ${list.length ? `<div class="cards-grid">${list.map((o) => objectiveCard(o, { admin: true })).join('')}</div>` : '<div class="card"><p class="small muted">Sin objetivos para esta semana.</p></div>'}
          </section>`;
      }).join('') : `<div class="card">${emptyState({ icon: 'layers', title: 'Primero crea las cuadrillas', text: 'Los objetivos se asignan a cuadrillas.', action: '<a class="btn btn-primary" href="#/cuadrillas">Ir a Cuadrillas</a>' })}</div>`}
      ${orphan.length ? `<section class="team-block"><div class="team-title"><h3>Cuadrillas archivadas</h3></div><div class="cards-grid">${orphan.map((o) => objectiveCard(o, { admin: true })).join('')}</div></section>` : ''}`;
  };
  render();

  ctx.el.addEventListener('click', async (e) => {
    const w = e.target.closest('[data-week]');
    if (w) { ctx.navigate(`/objetivos?semana=${w.dataset.week}`, { replace: true }); return; }
    if (e.target.closest('[data-new]')) { openObjectiveForm(null, { teamsList, week, onSaved: () => ctx.reload() }); return; }
    const nt = e.target.closest('[data-new-team]');
    if (nt) { openObjectiveForm(null, { teamsList, week, preselect: [Number(nt.dataset.newTeam)], onSaved: () => ctx.reload() }); return; }
    const carry = e.target.closest('[data-carry]');
    if (carry) {
      if (!(await confirmDialog({ title: 'Traer objetivos pendientes', message: 'Se copiarán a esta semana los objetivos no conseguidos de la semana anterior, manteniendo su progreso.', confirmLabel: 'Copiar objetivos' }))) return;
      await busy(carry, async () => {
        const r = await post('objectives.carry', { week });
        toast(r.copied ? `${r.copied} objetivos copiados` : 'No había objetivos pendientes que copiar', r.copied ? 'success' : 'info');
        if (r.copied) ctx.reload();
      });
      return;
    }
    const card = e.target.closest('[data-objective]');
    if (!card) return;
    const o = items.find((x) => x.id === Number(card.dataset.objective));
    if (e.target.closest('[data-progress]')) openObjectiveProgress(o, { onSaved: (saved) => { Object.assign(o, saved); render(); } });
    else if (e.target.closest('[data-logs]')) openObjectiveLogs(o);
    else if (e.target.closest('[data-edit]')) openObjectiveForm(o, { teamsList, week, onSaved: () => ctx.reload() });
    else if (e.target.closest('[data-delete]')) {
      if (!(await confirmDialog({ title: 'Eliminar objetivo', message: `Se eliminará «${o.title}» y su historial de progreso.`, confirmLabel: 'Eliminar', danger: true }))) return;
      await busy(e.target.closest('button'), async () => {
        await post('objectives.delete', { id: o.id });
        toast('Objetivo eliminado', 'success');
        ctx.reload();
      });
    }
  });
}

// ---------------------------------------------------------------------------
// Comunicados
// ---------------------------------------------------------------------------

function openAnnouncementForm(a, onSaved) {
  const body = `
    <form class="form-grid" novalidate>
      <div class="field"><label for="af-title">Título <span class="req">*</span></label><input id="af-title" name="title" maxlength="160" value="${esc(a?.title || '')}"></div>
      <div class="field"><span class="field-label">Tipo de comunicado</span>
        <div class="seg seg-block">${Object.entries(ANN_CATEGORIES).map(([k, c]) => `<label><input type="radio" name="category" value="${k}" ${(a?.category || 'noticia') === k ? 'checked' : ''}>${esc(c.label)}</label>`).join('')}</div>
      </div>
      <div class="field"><label for="af-body">Contenido <span class="req">*</span></label><textarea id="af-body" name="body" rows="9">${esc(a?.body || '')}</textarea></div>
      <label class="check"><input type="checkbox" name="pinned" ${Number(a?.pinned) ? 'checked' : ''}> Fijar en la parte superior del tablón</label>
      ${a ? '<label class="check"><input type="checkbox" name="reset_reads"> Volver a pedir confirmación de lectura a toda la plantilla</label>' : ''}
      <p class="form-error" hidden></p>
    </form>`;
  modal({
    title: a ? 'Editar comunicado' : 'Nuevo comunicado',
    size: 'lg',
    backdrop: false,
    body,
    actions: [
      { label: 'Cancelar' },
      {
        label: a ? 'Guardar cambios' : 'Publicar', variant: 'primary', icon: 'megaphone',
        onClick: async ({ close, body: b }) => {
          const form = b.querySelector('form');
          const v = formValues(form);
          if (!v.title.trim() || !v.body.trim()) return showFormError(form, 'El título y el contenido son obligatorios.');
          try {
            await post('announcements.save', { id: a?.id, ...v });
            toast(a ? 'Comunicado actualizado' : 'Comunicado publicado para toda la plantilla', 'success');
            close();
            onSaved?.();
          } catch (e) {
            showFormError(form, e.message);
          }
          return undefined;
        },
      },
    ],
  });
}

async function openReaders(a) {
  const m = modal({ title: 'Confirmaciones de lectura', body: skeleton([40, 40, 40]) });
  try {
    const list = await get('announcements.readers', { id: a.id });
    const read = list.filter((r) => r.read_at);
    const pending = list.filter((r) => !r.read_at);
    const rows = (arr, withDate) => (arr.length ? `<ul class="list">${arr.map((r) => `
      <li class="list-item">${avatar(r.name, r.color, 'sm')}<div class="list-item-body"><div class="list-item-title">${esc(r.name)}</div>${withDate ? `<div class="list-item-sub">${fmt.dateTime(r.read_at)}</div>` : ''}</div></li>`).join('')}</ul>` : '<p class="small muted">Nadie.</p>');
    m.body.innerHTML = `
      <p style="font-weight:600;margin-bottom:12px">${esc(a.title)}</p>
      <div class="stats" style="grid-template-columns:1fr 1fr;margin-bottom:16px">
        <div class="stat"><span>Leído</span><strong>${read.length}</strong></div>
        <div class="stat"><span>Pendiente</span><strong>${pending.length}</strong></div>
      </div>
      <h4 class="field-label" style="margin-bottom:6px">Pendientes de leer</h4>${rows(pending, false)}
      <h4 class="field-label" style="margin:16px 0 6px">Lectura confirmada</h4>${rows(read, true)}`;
  } catch (e) {
    m.body.innerHTML = `<p class="form-error">${esc(e.message)}</p>`;
  }
}

async function announcementsAdmin(ctx) {
  const data = await get('announcements.list');
  if (!ctx.isActive()) return;
  const items = data.items;
  ctx.el.innerHTML = `
    <div class="page-actions">
      <p class="muted small" style="flex:1 1 240px">Noticias, recordatorios y cambios de protocolo para toda la plantilla. Cada trabajadora confirma su lectura.</p>
      <button type="button" class="btn btn-primary" data-new>${icon('plus')} Nuevo comunicado</button>
    </div>
    <div data-list>
      ${items.length ? items.map((a) => announcementCard(a, { admin: true, total: data.workers_total })).join('') : `<div class="card">${emptyState({ icon: 'megaphone', title: 'Aún no hay comunicados', text: 'Publica el primer aviso para la plantilla.' })}</div>`}
    </div>`;

  ctx.el.querySelector('[data-new]').addEventListener('click', () => openAnnouncementForm(null, () => ctx.reload()));
  ctx.el.querySelector('[data-list]').addEventListener('click', async (e) => {
    const card = e.target.closest('[data-ann]');
    if (!card) return;
    const a = items.find((x) => x.id === Number(card.dataset.ann));
    const expand = e.target.closest('[data-expand]');
    if (expand) { card.querySelector('.ann-body').classList.remove('clamp'); expand.remove(); }
    if (e.target.closest('[data-readers]')) openReaders(a);
    if (e.target.closest('[data-edit]')) openAnnouncementForm(a, () => ctx.reload());
    if (e.target.closest('[data-delete]')) {
      if (!(await confirmDialog({ title: 'Eliminar comunicado', message: `Se eliminará «${a.title}» y sus confirmaciones de lectura.`, confirmLabel: 'Eliminar', danger: true }))) return;
      await busy(e.target.closest('button'), async () => {
        await post('announcements.delete', { id: a.id });
        toast('Comunicado eliminado', 'success');
        ctx.reload();
      });
    }
  });
}

// ---------------------------------------------------------------------------
// Incidencias
// ---------------------------------------------------------------------------

function openIncidentManage(inc, onSaved) {
  const sev = INC_SEVERITY[inc.severity] || {};
  const body = `
    <form class="stack-lg" novalidate>
      <div class="row">${badge(INC_STATUS[inc.status]?.label, INC_STATUS[inc.status]?.variant)}${badge(`Gravedad ${(sev.label || '').toLowerCase()}`, sev.variant)}${badge(INC_CATEGORY[inc.category] || inc.category, 'gray')}</div>
      <h3 style="font-size:18px">${esc(inc.title)}</h3>
      <dl class="kv">
        <div><dt>Comunicada por</dt><dd>${esc(inc.user_name)}</dd></div>
        <div><dt>Usuario implicado</dt><dd>${esc(inc.client_name || '—')}</dd></div>
        <div><dt>Fecha y hora</dt><dd>${fmt.dateTime(inc.occurred_at)}</dd></div>
        <div><dt>Registrada</dt><dd>${fmt.dateTime(inc.created_at)}</dd></div>
      </dl>
      <section><h4 class="field-label" style="margin-bottom:6px">Qué ocurrió</h4><div class="prose">${esc(inc.description).replace(/\n/g, '<br>')}</div></section>
      ${inc.actions_taken ? `<section><h4 class="field-label" style="margin-bottom:6px">Actuación realizada</h4><div class="prose">${esc(inc.actions_taken).replace(/\n/g, '<br>')}</div></section>` : ''}
      <section class="card form-grid" style="background:var(--surface-2)">
        <div class="field"><span class="field-label">Estado del seguimiento</span>
          <div class="seg seg-block">${Object.entries(INC_STATUS).map(([k, s]) => `<label><input type="radio" name="status" value="${k}" ${inc.status === k ? 'checked' : ''}>${esc(s.label)}</label>`).join('')}</div>
        </div>
        <div class="field"><label for="im-res">Respuesta / medidas adoptadas</label><textarea id="im-res" name="resolution" rows="4" placeholder="La trabajadora verá esta respuesta en su listado de incidencias.">${esc(inc.resolution || '')}</textarea></div>
      </section>
      ${inc.resolved_at ? `<p class="small muted">Cerrada por ${esc(inc.resolved_by_name || 'Dirección')} · ${fmt.dateTime(inc.resolved_at)}</p>` : ''}
    </form>`;
  modal({
    title: 'Seguimiento de incidencia',
    size: 'lg',
    backdrop: false,
    body,
    actions: [
      { label: 'Cancelar' },
      {
        label: 'Guardar', variant: 'primary', icon: 'check',
        onClick: async ({ close, body: b }) => {
          await post('incidents.update', { id: inc.id, ...formValues(b.querySelector('form')) });
          toast('Incidencia actualizada', 'success');
          close();
          onSaved?.();
        },
      },
    ],
  });
}

async function incidentsAdmin(ctx) {
  const status = ['open', 'en_revision', 'cerrada', 'todas'].includes(ctx.query.estado) ? ctx.query.estado : 'open';
  const list = await get('incidents.list', { status: status === 'todas' ? '' : status });
  if (!ctx.isActive()) return;
  ctx.el.innerHTML = `
    <div class="page-actions">
      <div class="seg">${[['open', 'Abiertas'], ['en_revision', 'En revisión'], ['cerrada', 'Cerradas'], ['todas', 'Todas']].map(([k, l]) => `<button type="button" data-st="${k}" class="${k === status ? 'active' : ''}">${l}</button>`).join('')}</div>
      <span class="spacer"></span>
      <button type="button" class="btn btn-secondary" data-csv>${icon('download')} CSV</button>
    </div>
    <div class="entries" data-list>
      ${list.length ? list.map((i) => incidentCard(i, { admin: true })).join('') : `<div class="card">${emptyState({ icon: 'check', title: 'Sin incidencias', text: status === 'open' ? 'No hay incidencias pendientes de seguimiento.' : 'No hay incidencias en este estado.' })}</div>`}
    </div>`;

  ctx.el.querySelectorAll('[data-st]').forEach((b) => b.addEventListener('click', () => ctx.navigate(`/incidencias?estado=${b.dataset.st}`, { replace: true })));
  ctx.el.querySelector('[data-csv]').addEventListener('click', () => downloadUrl(apiUrl('admin.export', { type: 'incidents', from: '2000-01-01', to: isoDate() })));
  const listEl = ctx.el.querySelector('[data-list]');
  const open = (e) => {
    const card = e.target.closest('[data-incident]');
    if (card) openIncidentManage(list.find((x) => x.id === Number(card.dataset.incident)), () => ctx.reload());
  };
  listEl.addEventListener('click', open);
  listEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(e); });
}

// ---------------------------------------------------------------------------
// Informes
// ---------------------------------------------------------------------------

function reportHTML(r) {
  const s = r.summary;
  const detail = r.detail;
  const hours = (sec) => fmt.hours(sec);
  const typesTxt = (bt) => Object.entries(bt).filter(([, n]) => n).map(([k, n]) => `${TYPES[k]?.label || k}: ${n}`).join(', ') || '—';

  const summaryTable = s.length ? `
    <table>
      <thead><tr><th>Trabajadora</th><th class="num">Días</th><th class="num">Horas efectivas</th><th class="num">Registros</th><th>Por tipo</th><th class="num">Logro medio</th><th class="num">Destacadas</th><th class="num">Evaluados</th><th class="num">Nota media</th><th class="num">Incidencias</th><th class="num">Act. objetivos</th></tr></thead>
      <tbody>${s.map((w) => `
        <tr>
          <td>${esc(w.name)}${w.employee_code ? `<br><small>Nº ${esc(w.employee_code)}</small>` : ''}</td>
          <td class="num">${w.days}</td><td class="num">${hours(w.worked_seconds)}</td><td class="num">${w.interventions}</td>
          <td>${esc(typesTxt(w.by_type))}</td>
          <td class="num">${w.avg_achievement != null ? `${fmt.score(w.avg_achievement)}/4` : '—'}</td>
          <td class="num">${w.highlighted}</td><td class="num">${w.evaluated}</td>
          <td class="num">${w.avg_score != null ? `${fmt.score(w.avg_score)}/10` : '—'}</td>
          <td class="num">${w.incidents}</td><td class="num">${w.objective_updates}</td>
        </tr>`).join('')}
      </tbody>
    </table>` : '<p>No hay trabajadoras activas en el alcance seleccionado.</p>';

  const detailHTML = detail ? `
    <h2>Detalle de intervenciones (${detail.interventions.length})</h2>
    ${detail.interventions.length ? detail.interventions.map((it) => `
      <div class="report-entry">
        <h3>${fmt.date(it.date)} · ${esc(TYPES[it.type]?.label || it.type)} · ${esc(it.client_name)} · Logro: ${esc(ACHIEVEMENT[it.achievement]?.label || '')}${it.highlighted ? ' · INCIDENCIA DESTACADA' : ''}</h3>
        <p>${esc(it.description)}</p>
        <p class="fb">${it.evaluation
          ? `<strong>Nota: ${fmt.score(it.evaluation.score)}/10</strong> (Objetividad ${it.evaluation.objectivity}/4 · Adecuación ${it.evaluation.relevance}/4 · Lenguaje ${it.evaluation.language}/4 · Registro ${it.evaluation.completeness}/4)${it.evaluation.feedback ? ` — ${esc(it.evaluation.feedback)}` : ''}`
          : 'Pendiente de evaluación'}</p>
      </div>`).join('') : '<p>Sin intervenciones en el periodo.</p>'}
    <h2>Registro de jornadas (${detail.shifts.length})</h2>
    ${detail.shifts.length ? `<table>
      <thead><tr><th>Fecha</th><th>Entrada</th><th>Salida</th><th class="num">Pausas</th><th class="num">Tiempo efectivo</th><th>Observaciones</th></tr></thead>
      <tbody>${detail.shifts.map((sh) => `<tr><td>${fmt.date(sh.work_date)}</td><td>${fmt.time(sh.clock_in)}</td><td>${sh.clock_out ? fmt.time(sh.clock_out) : 'Abierta'}</td><td class="num">${sh.pauses_count} (${fmt.duration(sh.paused_seconds)})</td><td class="num">${fmt.duration(sh.worked_seconds)}</td><td>${esc(sh.note || '')}</td></tr>`).join('')}</tbody>
    </table>` : '<p>Sin jornadas registradas en el periodo.</p>'}
    <div class="report-sign"><div>Dirección / RRHH</div><div>Trabajadora: ${esc(s[0]?.name || '')}</div></div>` : '';

  return `
    <div class="report">
      <header class="report-head">
        ${LOGO}
        <div><h1>Informe de actividad${detail ? ' individual' : ''}</h1><p>Integración Social · Aplicación de trabajo</p></div>
        <div class="report-meta">Periodo: ${fmt.date(r.from)} – ${fmt.date(r.to)}<br>Generado: ${fmt.dateTime(r.generated_at)}<br>Responsable: ${esc(session.user.name)}</div>
      </header>
      <h2>Resumen de desempeño por trabajadora</h2>
      ${summaryTable}
      ${detailHTML}
      <p class="report-foot">Documento generado automáticamente por la aplicación de trabajo. Contiene información confidencial sobre usuarios del programa IFC+21: no lo difundas fuera del ámbito educativo.</p>
    </div>`;
}

function printHTML(html) {
  const area = document.getElementById('print-area');
  area.innerHTML = html;
  document.body.classList.add('printing');
  const done = () => {
    document.body.classList.remove('printing');
    area.innerHTML = '';
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  window.print();
}

async function reports(ctx) {
  const [users, years] = await Promise.all([get('users.list'), get('users.years')]);
  const workers = workersOf(users);
  if (!ctx.isActive()) return;
  const today = isoDate();

  ctx.el.innerHTML = `
    <section class="card" style="margin-bottom:14px">
      <header class="card-head"><h3>${icon('calendar')} Periodo y alcance</h3></header>
      <form class="toolbar" data-filters style="margin:0">
        <div class="field"><label for="rp-from">Desde</label><input id="rp-from" type="date" name="from" value="${today.slice(0, 8)}01" max="${today}"></div>
        <div class="field"><label for="rp-to">Hasta</label><input id="rp-to" type="date" name="to" value="${today}" max="${today}"></div>
        <div class="field"><label for="rp-user">Trabajadora</label><select id="rp-user" name="user_id">${options(workers.map((w) => [w.id, w.name]), '', { empty: 'Toda la plantilla' })}</select></div>
        ${years.length > 1 ? `<div class="field"><label for="rp-year">Curso académico</label><select id="rp-year" name="year">${options(years.map((y) => [y, y]), '', { empty: 'Alumnado activo' })}</select><span class="hint">Para consultar una promoción ya archivada.</span></div>` : ''}
      </form>
    </section>
    <div class="cards-grid" style="margin-bottom:14px">
      <section class="card">
        <header class="card-head"><h3>${icon('download')} Exportar a CSV</h3></header>
        <p class="small muted" style="margin-bottom:12px">Se abre directamente en Excel u hojas de cálculo (separador «;», UTF-8).</p>
        <div class="stack">
          ${[['interventions', 'Diario de intervenciones y evaluaciones', 'book'], ['shifts', 'Fichajes y horas efectivas', 'clock'], ['incidents', 'Incidencias', 'alert'], ['objectives', 'Objetivos semanales', 'target']]
            .map(([k, l, ic]) => `<button type="button" class="btn btn-secondary btn-block" style="justify-content:flex-start" data-export="${k}">${icon(ic)} ${l}</button>`).join('')}
        </div>
      </section>
      <section class="card">
        <header class="card-head"><h3>${icon('printer')} Informe en PDF</h3></header>
        <p class="small muted" style="margin-bottom:12px">Informe de desempeño listo para imprimir o «Guardar como PDF». Si eliges una trabajadora incluye el detalle de sus intervenciones, evaluaciones y jornadas, con espacio para firmas.</p>
        <button type="button" class="btn btn-primary btn-block" data-report>${icon('file')} Generar informe</button>
      </section>
      <section class="card">
        <header class="card-head"><h3>${icon('shield')} Copia de seguridad</h3></header>
        <p class="small muted" style="margin-bottom:12px">Un único ZIP con los cuatro CSV (diario, fichajes, incidencias y objetivos) de todo el histórico. Para guardarla aparte del hosting.</p>
        <button type="button" class="btn btn-secondary btn-block" data-backup>${icon('download')} Descargar copia completa (.zip)</button>
      </section>
    </div>
    <div data-preview></div>`;

  const form = ctx.el.querySelector('[data-filters]');
  const preview = ctx.el.querySelector('[data-preview]');
  ctx.el.querySelectorAll('[data-export]').forEach((b) => b.addEventListener('click', () => {
    downloadUrl(apiUrl('admin.export', { type: b.dataset.export, ...formValues(form) }));
  }));
  ctx.el.querySelector('[data-backup]').addEventListener('click', () => downloadUrl(apiUrl('admin.backup')));
  ctx.el.querySelector('[data-report]').addEventListener('click', (e) => busy(e.currentTarget, async () => {
    const r = await get('admin.report', formValues(form));
    const html = reportHTML(r);
    preview.innerHTML = `
      <section class="card">
        <header class="card-head"><h3>${icon('eye')} Vista previa</h3><button type="button" class="btn btn-primary" data-print>${icon('printer')} Imprimir / Guardar PDF</button></header>
        <div class="table-wrap" style="padding:18px">${html}</div>
      </section>`;
    preview.querySelector('[data-print]').addEventListener('click', () => printHTML(html));
    preview.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
}

// ---------------------------------------------------------------------------
// Menú y cuenta
// ---------------------------------------------------------------------------

async function moreAdmin(ctx) {
  const u = ctx.user;
  ctx.el.innerHTML = `
    <section class="card profile-head">
      ${avatar(u.name, u.color, 'xl')}
      <div><h2>${esc(u.name)}</h2><p class="sub">Dirección / RRHH</p></div>
    </section>
    ${adminNav.sidebar.map((g) => `
      <p class="eyebrow" style="margin:20px 4px 8px">${esc(g.group)}</p>
      <section class="card card-flush"><ul class="menu-list">
        ${g.items.map((i) => `<li><a href="#${i.path}">${icon(i.icon)} ${esc(i.label)}<span class="chev">${icon('right')}</span></a></li>`).join('')}
      </ul></section>`).join('')}
    <p class="eyebrow" style="margin:20px 4px 8px">Cuenta</p>
    <section class="card card-flush"><ul class="menu-list">
      ${themeToggleItem()}
      ${canOfferInstall() ? `<li><button type="button" data-install>${icon('phoneApp')} Instalar la aplicación<span class="chev">${icon('right')}</span></button></li>` : ''}
      <li><button type="button" class="danger" data-logout>${icon('logout')} Cerrar sesión</button></li>
    </ul></section>`;
  bindThemeToggle(ctx.el);
  ctx.el.querySelector('[data-install]')?.addEventListener('click', installApp);
  ctx.el.querySelector('[data-logout]').addEventListener('click', ctx.logout);
}

export const adminRoutes = [
  { path: '/panel', title: 'Panel de supervisión', subtitle: 'Actividad de la plantilla en tiempo real', wide: true, render: panel },
  { path: '/evaluar', title: 'Evaluación de intervenciones', subtitle: 'Rúbrica de calidad del diario', render: evaluate },
  { path: '/diario', title: 'Diario de intervenciones', wide: true, render: diaryAdmin },
  { path: '/fichajes', title: 'Control de presencia', subtitle: 'Fichajes y horas efectivas', wide: true, render: shiftsAdmin },
  { path: '/incidencias', title: 'Incidencias', render: incidentsAdmin },
  { path: '/plantilla', title: 'Plantilla', subtitle: 'Cuentas de acceso del personal', wide: true, render: staff },
  { path: '/cuadrillas', title: 'Cuadrillas', subtitle: 'Parejas y tríos de trabajo', wide: true, render: teams },
  { path: '/usuarios', title: 'Usuarios IFC+21', subtitle: 'Fichas y protocolos', wide: true, render: clientsAdmin },
  { path: '/usuarios/:id', title: 'Ficha de usuario', nav: '/usuarios', back: '/usuarios', render: clientView },
  { path: '/objetivos', title: 'Objetivos semanales', wide: true, render: objectivesAdmin },
  { path: '/avisos', title: 'Tablón de comunicados', render: announcementsAdmin },
  { path: '/informes', title: 'Informes y exportación', render: reports },
  { path: '/mas', title: 'Menú', render: moreAdmin },
];
