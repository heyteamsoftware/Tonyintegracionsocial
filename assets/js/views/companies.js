// Módulo 4: prospección empresarial (CRM sencillo) para preparadoras y docente.
import { get, post, session } from '../api.js?v=3';
import {
  esc, nl2br, icon, badge, emptyState, options, modal, toast, confirmDialog, busy, formValues, showFormError, fmt, isoDate,
  COMPANY_STATUS, ENTITY_TYPES, CONTACT_KINDS,
} from '../ui.js?v=3';
import { reportHeader, REPORT_FOOT, printDocument } from './shared.js?v=3';
import { sectionHTML, sectionView, readSections, bindSections } from './agency.js?v=3';

const LEVEL3 = (a, b, c) => [['baja', a], ['media', b], ['alta', c]];
const SCALE04 = [['0', '0'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']];

const JOB_SECTION = {
  k: 'job', title: 'Análisis técnico del puesto de trabajo', icon: 'clipboard',
  fields: [
    { k: 'position', label: 'Puesto analizado', ph: 'Ej.: Auxiliar de almacén' },
    { k: 'schedule', label: 'Jornada laboral', ph: 'Ej.: L-V, 8:00-14:00' },
    { k: 'transport', label: 'Transporte disponible', type: 'select', options: [['a_pie', 'Accesible a pie'], ['publico', 'Transporte público cercano'], ['empresa', 'Transporte de empresa'], ['vehiculo', 'Necesita vehículo propio']] },
    { k: 'physical', label: 'Exigencia física (carga)', type: 'radio', options: [['0-2', '0 – 2 kg'], ['2-4', '2 – 4 kg'], ['4+', 'Más de 4 kg']] },
    { k: 'endurance', label: 'Resistencia en horas', type: 'radio', options: [['<2', 'Menos de 2 h'], ['2-4', '2 – 4 h'], ['4+', 'Más de 4 h']] },
    { k: 'space', label: 'Espacio de trabajo', type: 'radio', options: [['interior', 'Interior'], ['exterior', 'Exterior'], ['mixto', 'Mixto']] },
    { k: 'mobility', label: 'Movilidad requerida', type: 'select', options: [['fijo', 'Puesto fijo'], ['cortos', 'Desplazamientos cortos'], ['constantes', 'Desplazamientos constantes']] },
    { k: 'pace', label: 'Ritmo de trabajo', type: 'radio', options: LEVEL3('Bajo', 'Medio', 'Alto') },
    { k: 'image', label: 'Imagen personal necesaria', type: 'radio', options: LEVEL3('Poco relevante', 'Cuidada', 'Muy cuidada') },
    { k: 'interaction', label: 'Grado de interacción social', type: 'radio', options: LEVEL3('Baja', 'Media', 'Alta (público)') },
    { k: 'supervision', label: 'Nivel de supervisión exigido', type: 'radio', options: LEVEL3('Bajo (trabajo autónomo)', 'Medio (periódica)', 'Alto (continua)') },
    { k: 'notes', label: 'Observaciones y adaptaciones posibles', type: 'textarea' },
  ],
};

const TASKS_SECTION = {
  k: 'tasks', title: 'Registro de análisis de tareas', icon: 'list', hint: 'Secuencia paso a paso de un día laboral típico.',
  fields: [
    { k: 'central', label: 'Tareas centrales (cronología)', type: 'rows', add: 'Añadir paso', cols: [{ k: 'time', label: 'Hora', type: 'time' }, { k: 'task', label: 'Tarea / paso' }, { k: 'support', label: 'Apoyo previsto' }] },
    { k: 'eventual', label: 'Tareas eventuales', type: 'textarea' },
    { k: 'related', label: 'Tareas relacionadas', type: 'textarea' },
  ],
};

const ENV_SECTION = {
  k: 'env', title: 'Condiciones del ambiente de trabajo', icon: 'sun', hint: 'Valoración cualitativa de 0 (muy bajo) a 4 (muy alto).',
  fields: [
    ['noise', 'Ruido'], ['light', 'Iluminación'], ['ventilation', 'Ventilación'], ['temperature', 'Temperatura'],
    ['humidity', 'Humedad'], ['dust', 'Polvo'], ['vibration', 'Vibraciones'],
  ].map(([k, label]) => ({ k, label, type: 'radio', options: SCALE04 })).concat([{ k: 'notes', label: 'Observaciones', type: 'textarea', rows: 2 }]),
};

const ANALYSIS = [JOB_SECTION, TASKS_SECTION, ENV_SECTION];
const DIRECTORY_KEYS = ['trade_name', 'legal_name', 'cif', 'address', 'postal_code', 'phone', 'email', 'web', 'sector', 'entity_type', 'employees', 'manager', 'status', 'status_note', 'prospector_id'];
const statusBadge = (s) => badge(COMPANY_STATUS[s]?.label || s, COMPANY_STATUS[s]?.variant || 'gray');

function companyPayload(c, overrides = {}) {
  const out = {};
  DIRECTORY_KEYS.forEach((k) => { out[k] = c[k] ?? ''; });
  return { id: c.id, ...out, job: c.job || {}, tasks: c.tasks || {}, env: c.env || {}, ...overrides };
}

function openCompanyForm(c, { staff = [], onSaved }) {
  const v = c || { entity_type: 'ordinaria', status: 'en_espera', prospector_id: session.user.id };
  const people = [...staff];
  if (v.prospector_id && !people.some((p) => p.id === v.prospector_id)) people.push({ id: v.prospector_id, name: v.prospector_name || 'Prospector/a actual' });
  const body = `
    <form class="form-grid form-cols" novalidate>
      <h4 class="fieldset-title field-full">${icon('building')} Ficha directorio de empresa</h4>
      <div class="field"><label for="co-tn">Nombre comercial <span class="req">*</span></label><input id="co-tn" class="input" name="trade_name" maxlength="160" value="${esc(v.trade_name || '')}"></div>
      <div class="field"><label for="co-ln">Razón social</label><input id="co-ln" class="input" name="legal_name" maxlength="160" value="${esc(v.legal_name || '')}"></div>
      <div class="field"><label for="co-cif">CIF</label><input id="co-cif" class="input" name="cif" maxlength="15" value="${esc(v.cif || '')}"></div>
      <div class="field"><label for="co-sec">Sector de actividad</label><input id="co-sec" class="input" name="sector" maxlength="120" value="${esc(v.sector || '')}" placeholder="Ej.: Hostelería"></div>
      <div class="field field-full"><label for="co-ad">Dirección física</label><input id="co-ad" class="input" name="address" maxlength="200" value="${esc(v.address || '')}" placeholder="Calle, número · La Isleta"></div>
      <div class="field"><label for="co-cp">Código postal</label><input id="co-cp" class="input" name="postal_code" maxlength="10" inputmode="numeric" value="${esc(v.postal_code || '')}"></div>
      <div class="field"><label for="co-ph">Teléfono</label><input id="co-ph" class="input" type="tel" name="phone" maxlength="40" value="${esc(v.phone || '')}"></div>
      <div class="field"><label for="co-em">Email</label><input id="co-em" class="input" type="email" name="email" maxlength="160" value="${esc(v.email || '')}"></div>
      <div class="field"><label for="co-web">Web</label><input id="co-web" class="input" name="web" maxlength="200" value="${esc(v.web || '')}"></div>
      <div class="field"><label for="co-et">Tipo de entidad</label><select id="co-et" name="entity_type">${options(ENTITY_TYPES, v.entity_type)}</select></div>
      <div class="field"><label for="co-emp">N.º de empleados</label><input id="co-emp" class="input" type="number" min="0" name="employees" value="${esc(v.employees ?? '')}"></div>
      <div class="field"><label for="co-mg">Gerente / responsable</label><input id="co-mg" class="input" name="manager" maxlength="120" value="${esc(v.manager || '')}"></div>
      <div class="field"><label for="co-pr">Prospector/a laboral (TSIS)</label><select id="co-pr" name="prospector_id">${options(people.map((u) => [u.id, u.name]), v.prospector_id || '', { empty: '—' })}</select></div>
      <h4 class="fieldset-title field-full">${icon('handshake')} Estado de la colaboración</h4>
      <div class="field"><label for="co-st">Estado</label><select id="co-st" name="status">${options(COMPANY_STATUS, v.status)}</select></div>
      <div class="field"><label for="co-sn">Observación / causa</label><input id="co-sn" class="input" name="status_note" maxlength="255" value="${esc(v.status_note || '')}" placeholder="Obligatoria si no colabora · Ej.: Prácticas FEOE"></div>
      <p class="form-error field-full" hidden></p>
    </form>`;
  modal({
    title: c ? `Editar · ${c.trade_name}` : 'Nueva empresa',
    size: 'lg',
    backdrop: false,
    body,
    actions: [
      { label: 'Cancelar' },
      {
        label: 'Guardar', variant: 'primary', icon: 'check',
        onClick: async ({ close, body: b }) => {
          const form = b.querySelector('form');
          const val = formValues(form);
          if (!val.trade_name.trim()) return showFormError(form, 'El nombre comercial es obligatorio.');
          try {
            const saved = await post('companies.save', c ? companyPayload(c, val) : val);
            toast('Empresa guardada', 'success');
            close();
            onSaved?.(saved);
          } catch (e) {
            showFormError(form, e.message);
          }
          return undefined;
        },
      },
    ],
  });
}

async function staffList() {
  if (session.user.role !== 'admin') return [{ id: session.user.id, name: session.user.name }];
  try {
    return (await get('users.list')).filter((u) => (u.role === 'worker' || u.role === 'admin') && u.active);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------

async function companiesList(ctx) {
  const list = await get('companies.list');
  if (!ctx.isActive()) return;
  let filter = ctx.query.estado && COMPANY_STATUS[ctx.query.estado] ? ctx.query.estado : '';
  let q = '';
  const today = isoDate();
  const count = (s) => list.filter((c) => c.status === s).length;

  ctx.el.innerHTML = `
    <div class="kpis kpis-sm">
      <div class="kpi k-blue"><span class="kpi-label">${icon('building')}Empresas</span><span class="kpi-value">${list.length}</span><span class="kpi-sub">En el directorio</span></div>
      <div class="kpi k-amber"><span class="kpi-label">${icon('phone')}Contactadas</span><span class="kpi-value">${list.length - count('en_espera')}</span><span class="kpi-sub">Con alguna gestión</span></div>
      <div class="kpi k-green"><span class="kpi-label">${icon('handshake')}Colaboran</span><span class="kpi-value">${count('colabora')}</span><span class="kpi-sub">Prácticas FEOE / FP Dual</span></div>
      <div class="kpi k-red"><span class="kpi-label">${icon('calendar')}Seguimientos</span><span class="kpi-value">${list.filter((c) => c.follow_up_date && c.follow_up_date <= today).length}</span><span class="kpi-sub">Pendientes a hoy</span></div>
    </div>
    <div class="page-actions">
      <input class="input" type="search" placeholder="Buscar empresa o sector…" data-q aria-label="Buscar empresa" style="flex:1 1 220px">
      <button type="button" class="btn btn-primary" data-new>${icon('plus')} Nueva empresa</button>
    </div>
    <div class="seg seg-wrap" data-filter style="margin-bottom:14px">
      <button type="button" data-f="" class="${filter ? '' : 'active'}">Todas</button>
      ${Object.entries(COMPANY_STATUS).map(([k, s]) => `<button type="button" data-f="${k}" class="${filter === k ? 'active' : ''}">${esc(s.label)} (${count(k)})</button>`).join('')}
    </div>
    <div class="cards-grid" data-list></div>`;

  const render = () => {
    const n = q.toLowerCase();
    const items = list.filter((c) => (!filter || c.status === filter) && (!n || `${c.trade_name} ${c.sector}`.toLowerCase().includes(n)));
    ctx.el.querySelector('[data-list]').innerHTML = items.length
      ? items.map((c) => `
        <a class="card card-link company-card" href="#/empresas/${c.id}">
          <div class="row" style="justify-content:space-between;gap:8px"><strong>${esc(c.trade_name)}</strong>${statusBadge(c.status)}</div>
          <span class="small muted">${esc([c.sector, ENTITY_TYPES[c.entity_type]].filter(Boolean).join(' · '))}</span>
          <span class="small">${icon('history')} ${c.last_contact ? `Último contacto: ${fmt.date(c.last_contact)} · ${c.contacts_count} en bitácora` : 'Sin contactos registrados'}</span>
          ${c.follow_up_date ? `<span class="small ${c.follow_up_date <= today ? 'text-danger' : ''}">${icon('calendar')} Seguimiento: ${fmt.date(c.follow_up_date)}</span>` : ''}
          ${c.prospector_name ? `<span class="small muted">${icon('user')} ${esc(c.prospector_name)}</span>` : ''}
        </a>`).join('')
      : `<div class="card">${emptyState({ icon: 'building', title: list.length ? 'Sin resultados' : 'Aún no hay empresas', text: list.length ? 'Cambia el filtro o la búsqueda.' : 'Registra las empresas de La Isleta y Gran Canaria que visitéis en la prospección.' })}</div>`;
  };
  render();

  ctx.el.querySelector('[data-q]').addEventListener('input', (e) => { q = e.target.value.trim(); render(); });
  ctx.el.querySelector('[data-filter]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-f]');
    if (!b) return;
    filter = b.dataset.f;
    ctx.el.querySelectorAll('[data-f]').forEach((x) => x.classList.toggle('active', x === b));
    render();
  });
  ctx.el.querySelector('[data-new]').addEventListener('click', async (e) => {
    const staff = await busy(e.currentTarget, staffList);
    openCompanyForm(null, { staff: staff || [], onSaved: (c) => ctx.navigate(`/empresas/${c.id}`) });
  });
}

const TABS = [['datos', 'Datos', 'building'], ['puesto', 'Puesto', 'clipboard'], ['tareas', 'Tareas', 'list'], ['ambiente', 'Ambiente', 'sun'], ['bitacora', 'Bitácora', 'history']];

async function companyDetail(ctx) {
  let c = await get('companies.get', { id: ctx.params.id });
  if (!ctx.isActive()) return;
  let tab = TABS.some(([k]) => k === ctx.query.tab) ? ctx.query.tab : 'datos';
  const isAdmin = session.user.role === 'admin';

  const render = () => {
    ctx.setTitle(c.trade_name, 'Ficha de empresa');
    ctx.el.innerHTML = `
      <div class="stack">
        <section class="card profile-head">
          <span class="avatar xl" style="--av:#4338CA">${icon('building')}</span>
          <div style="flex:1;min-width:0">
            <h2>${esc(c.trade_name)}</h2>
            <p class="sub">${esc([c.sector, ENTITY_TYPES[c.entity_type], c.postal_code].filter(Boolean).join(' · ')) || '&nbsp;'}</p>
            <div class="row" style="gap:6px;margin-top:6px">${statusBadge(c.status)}${c.status_note ? `<span class="small muted">${esc(c.status_note)}</span>` : ''}</div>
          </div>
          <div class="profile-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-edit>${icon('edit')} Editar</button>
            <button type="button" class="btn btn-secondary btn-sm" data-print>${icon('download')} PDF</button>
            ${isAdmin ? `<button type="button" class="btn btn-danger-outline btn-sm" data-delete>${icon('trash')}</button>` : ''}
          </div>
        </section>
        <div class="seg file-tabs" role="tablist">${TABS.map(([k, l, ic]) => `<button type="button" role="tab" data-tab="${k}" class="${k === tab ? 'active' : ''}">${icon(ic)}${esc(l)}</button>`).join('')}</div>
        <div data-panel></div>
      </div>`;
    ctx.el.querySelector('[data-edit]').addEventListener('click', async (e) => {
      const staff = await busy(e.currentTarget, staffList);
      openCompanyForm(c, { staff: staff || [], onSaved: (saved) => { c = saved; render(); } });
    });
    ctx.el.querySelector('[data-print]').addEventListener('click', () => printCompany(c));
    ctx.el.querySelector('[data-delete]')?.addEventListener('click', async (e) => {
      if (!(await confirmDialog({ title: 'Eliminar empresa', message: `Se eliminará ${c.trade_name} con su análisis de puesto y su bitácora. No se puede deshacer.`, confirmLabel: 'Eliminar', danger: true }))) return;
      await busy(e.currentTarget, async () => {
        await post('companies.delete', { id: c.id });
        toast('Empresa eliminada', 'success');
        ctx.navigate('/empresas', { replace: true });
      });
    });
    ctx.el.querySelector('.file-tabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (!b) return;
      tab = b.dataset.tab;
      history.replaceState(null, '', `#/empresas/${c.id}?tab=${tab}`);
      render();
    });
    renderPanel(ctx.el.querySelector('[data-panel]'));
  };

  const renderPanel = (panel) => {
    if (tab === 'datos') {
      const row = (l, v) => `<div><dt>${esc(l)}</dt><dd>${v || '—'}</dd></div>`;
      panel.innerHTML = `<section class="card"><dl class="kv kv-wide">
        ${row('Nombre comercial', esc(c.trade_name))}${row('Razón social', esc(c.legal_name))}${row('CIF', esc(c.cif))}
        ${row('Dirección', esc([c.address, c.postal_code].filter(Boolean).join(' · ')))}
        ${row('Teléfono', c.phone ? `<a href="tel:${esc(c.phone.replace(/\s+/g, ''))}">${esc(c.phone)}</a>` : '')}
        ${row('Email', c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : '')}
        ${row('Web', c.web ? esc(c.web) : '')}${row('Sector', esc(c.sector))}${row('Tipo de entidad', esc(ENTITY_TYPES[c.entity_type]))}
        ${row('N.º de empleados', c.employees ?? '')}${row('Gerente / responsable', esc(c.manager))}${row('Prospector/a laboral', esc(c.prospector_name))}
      </dl></section>`;
      return;
    }
    if (tab === 'bitacora') { renderLog(panel); return; }
    const section = { puesto: JOB_SECTION, tareas: TASKS_SECTION, ambiente: ENV_SECTION }[tab];
    const view = () => {
      panel.innerHTML = `<section class="card">
        <div class="row" style="margin-bottom:8px"><span class="spacer"></span><button type="button" class="btn btn-primary btn-sm" data-ed>${icon('edit')} Editar</button></div>
        ${sectionView(section, c)}
      </section>`;
      panel.querySelector('[data-ed]').addEventListener('click', edit);
    };
    const edit = () => {
      panel.innerHTML = `<form class="card stack-lg" novalidate>${sectionHTML(section, c)}<p class="form-error" hidden></p>
        <div class="row form-actions"><button type="button" class="btn btn-secondary" data-cancel>Cancelar</button><span class="spacer"></span><button type="submit" class="btn btn-primary">${icon('check')} Guardar</button></div></form>`;
      const form = panel.querySelector('form');
      bindSections(form, ANALYSIS);
      form.querySelector('[data-cancel]').addEventListener('click', view);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        busy(form.querySelector('[type=submit]'), async () => {
          try {
            c = await post('companies.save', companyPayload(c, { [section.k]: readSections(form)[section.k] || {} }));
            toast('Guardado', 'success');
            view();
          } catch (err) {
            showFormError(form, err.message);
          }
        });
      });
    };
    view();
  };

  const renderLog = (panel) => {
    panel.innerHTML = `
      <section class="card">
        <h3 class="fieldset-title">${icon('plus')} Registrar contacto</h3>
        <form class="form-grid form-cols" novalidate data-contact>
          <div class="field"><label for="cc-d">Fecha</label><input id="cc-d" class="input" type="date" name="contact_date" value="${isoDate()}" max="${isoDate()}"></div>
          <div class="field"><label for="cc-k">Tipo</label><select id="cc-k" name="kind">${options(CONTACT_KINDS, 'visita')}</select></div>
          <div class="field field-full"><label for="cc-s">Resumen <span class="req">*</span></label><textarea id="cc-s" name="summary" rows="3" maxlength="4000" placeholder="Con quién se habló y qué se trató"></textarea></div>
          <div class="field field-full"><label for="cc-a">Acuerdos alcanzados</label><textarea id="cc-a" name="agreements" rows="2" maxlength="4000"></textarea></div>
          <div class="field"><label for="cc-f">Fecha de seguimiento</label><input id="cc-f" class="input" type="date" name="follow_up_date"></div>
          <div class="field" style="align-self:end"><button type="submit" class="btn btn-primary btn-block">${icon('check')} Añadir a la bitácora</button></div>
          <p class="form-error field-full" hidden></p>
        </form>
      </section>
      <section class="card">
        <h3 class="fieldset-title">${icon('history')} Bitácora de contactos y seguimiento</h3>
        ${c.contacts.length ? `<div class="timeline">${c.contacts.map((x) => `
          <div class="timeline-item" data-contact-id="${x.id}">
            <div class="row" style="gap:6px">${badge(CONTACT_KINDS[x.kind] || x.kind, 'blue')}<strong>${fmt.date(x.contact_date)}</strong><span class="small muted">· ${esc(x.author_name || '—')}</span><span class="spacer"></span>
              ${isAdmin || x.author_id === session.user.id ? `<button type="button" class="btn-icon" data-del aria-label="Eliminar contacto">${icon('trash')}</button>` : ''}</div>
            <p style="margin-top:4px">${nl2br(x.summary)}</p>
            ${x.agreements ? `<p class="small"><strong>Acuerdos:</strong> ${nl2br(x.agreements)}</p>` : ''}
            ${x.follow_up_date ? `<p class="small muted">${icon('calendar')} Seguimiento: ${fmt.date(x.follow_up_date)}</p>` : ''}
          </div>`).join('')}</div>`
        : emptyState({ icon: 'history', title: 'Sin contactos', text: 'Registra visitas, llamadas, correos y acuerdos con la empresa.' })}
      </section>`;
    const form = panel.querySelector('[data-contact]');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      busy(form.querySelector('[type=submit]'), async () => {
        try {
          c = await post('companies.contact', { ...formValues(form), company_id: c.id });
          toast('Contacto registrado', 'success');
          render();
        } catch (err) {
          showFormError(form, err.message);
        }
      });
    });
    panel.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      if (!(await confirmDialog({ title: 'Eliminar contacto', message: 'Se quitará este contacto de la bitácora.', confirmLabel: 'Eliminar', danger: true }))) return;
      await busy(b, async () => {
        c = await post('companies.contact_delete', { id: Number(b.closest('[data-contact-id]').dataset.contactId) });
        render();
      });
    }));
  };

  render();
}

function printCompany(c) {
  const row = (l, v) => `<tr><th>${esc(l)}</th><td>${esc(v ?? '') || '—'}</td></tr>`;
  printDocument(`
    <div class="report">
      ${reportHeader('Ficha de empresa', `${c.trade_name} · ${COMPANY_STATUS[c.status]?.label || ''}`)}
      <h2>Ficha directorio</h2>
      <table><tbody>
        ${row('Nombre comercial', c.trade_name)}${row('Razón social', c.legal_name)}${row('CIF', c.cif)}
        ${row('Dirección', [c.address, c.postal_code].filter(Boolean).join(' · '))}${row('Teléfono', c.phone)}${row('Email', c.email)}${row('Web', c.web)}
        ${row('Sector', c.sector)}${row('Tipo de entidad', ENTITY_TYPES[c.entity_type])}${row('N.º de empleados', c.employees)}
        ${row('Gerente / responsable', c.manager)}${row('Prospector/a laboral', c.prospector_name)}
        ${row('Estado de la colaboración', `${COMPANY_STATUS[c.status]?.label || ''}${c.status_note ? ` · ${c.status_note}` : ''}`)}
      </tbody></table>
      ${ANALYSIS.map((s) => `<div class="report-section">${sectionView(s, c, { compact: true })}</div>`).join('')}
      <h2>Bitácora de contactos</h2>
      ${c.contacts.length ? `<table><thead><tr><th>Fecha</th><th>Tipo</th><th>Resumen</th><th>Acuerdos</th><th>Seguimiento</th><th>Prospector/a</th></tr></thead>
        <tbody>${c.contacts.map((x) => `<tr><td>${fmt.date(x.contact_date)}</td><td>${esc(CONTACT_KINDS[x.kind] || x.kind)}</td><td>${nl2br(x.summary)}</td><td>${nl2br(x.agreements || '')}</td><td>${x.follow_up_date ? fmt.date(x.follow_up_date) : ''}</td><td>${esc(x.author_name || '')}</td></tr>`).join('')}</tbody></table>` : '<p>Sin contactos registrados.</p>'}
      ${REPORT_FOOT}
    </div>`);
}

export const companyRoutes = [
  { path: '/empresas', title: 'Prospección de empresas', subtitle: 'Directorio y seguimiento · La Isleta y Gran Canaria', wide: true, render: companiesList },
  { path: '/empresas/:id', title: 'Ficha de empresa', nav: '/empresas', back: '/empresas', render: companyDetail },
];
