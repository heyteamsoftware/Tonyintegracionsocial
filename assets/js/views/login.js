// Pantalla de acceso: Administración / Grupos (tablet compartida) / Individual.
// Todo el acceso es por selección de nombre (sin escribir nada, salvo el PIN
// y la búsqueda en modo Individual) + PIN numérico de 4 dígitos.
import { get, post } from '../api.js?v=2';
import { esc, icon, avatar, LOGO, toast } from '../ui.js?v=2';

const LAST_GROUP_KEY = 'is-last-group';

export function renderLogin(root, { onLogin }) {
  let roster = null;
  let step = 'home'; // home | admin-list | group-list | group-members | individual-list | group-join | pin
  const stack = [];
  let group = null;
  let target = null;
  let pin = '';
  let busy = false;
  let flow = 'single'; // 'single' | 'group' (primera persona del grupo) | 'group-add' (se suma)
  let groupUsers = []; // {id,name,color} ya autenticados en un login por Grupos
  let groupLoginData = null; // última respuesta de auth.pinlogin del grupo (siempre trae a quien está activa, con las compañeras al día)

  root.innerHTML = `
    <div class="login">
      <section class="login-hero">
        <div class="login-hero-inner">
          ${LOGO}
          <h1>Integración Social</h1>
          <p class="login-tagline">Aplicación de trabajo · Servicio de apoyo al alumnado IFC+21</p>
          <ul class="login-points">
            <li>${icon('clock')} Control de presencia y turnos</li>
            <li>${icon('idcard')} Fichas de usuarios y protocolos de actuación</li>
            <li>${icon('book')} Diario de intervenciones y objetivos</li>
            <li>${icon('megaphone')} Comunicados de Dirección</li>
          </ul>
        </div>
      </section>
      <section class="login-panel">
        <div class="login-card" data-panel>
          <div class="view-loading">
            <div class="skeleton" style="height:74px"></div>
            <div class="skeleton" style="height:74px"></div>
            <div class="skeleton" style="height:74px"></div>
          </div>
        </div>
        <p class="login-legal">Simulación de entorno laboral · CFGS Integración Social</p>
      </section>
    </div>`;

  const panel = root.querySelector('[data-panel]');

  function goto(next) {
    stack.push(step);
    step = next;
    render();
  }

  function back() {
    step = stack.pop() || 'home';
    pin = '';
    render();
  }

  function backButton(label = 'Cambiar de acceso') {
    return `<button type="button" class="btn btn-ghost" data-back>${icon('left')} ${esc(label)}</button>`;
  }

  function selectTarget(u, nextFlow = 'single') {
    target = u;
    pin = '';
    flow = nextFlow;
    goto('pin');
  }

  function render() {
    document.removeEventListener('keydown', onKeydownPin);
    if (step === 'home') renderHome();
    else if (step === 'admin-list') {
      renderPeople(roster.admins, { title: 'Dirección / RRHH', subtitle: 'Selecciona tu nombre', onPick: (u) => selectTarget(u, 'single') });
    } else if (step === 'group-list') renderGroups();
    else if (step === 'group-members') {
      renderPeople(group.members, {
        title: group.name,
        subtitle: 'Selecciona tu nombre',
        accent: group.color,
        onPick: (u) => selectTarget(u, 'group'),
        extraLink: { label: 'Cambiar de grupo', onClick: () => goto('group-list') },
      });
    } else if (step === 'individual-list') {
      renderPeople(roster.workers, { title: 'Acceso individual', subtitle: 'Busca y selecciona tu nombre', searchable: true, onPick: (u) => selectTarget(u, 'single') });
    } else if (step === 'group-join') renderGroupJoin();
    else if (step === 'pin') renderPin();
  }

  function renderHome() {
    const cards = [
      { key: 'admin', label: 'Administración', desc: 'Acceso de Dirección / RRHH', icon: 'briefcase' },
      { key: 'group', label: 'Grupos', desc: 'Tablet compartida por grupo', icon: 'layers' },
      { key: 'individual', label: 'Individual', desc: 'Entrar con tu usuario', icon: 'user' },
    ];
    panel.innerHTML = `
      <h2>Acceso del personal</h2>
      <p class="muted">Selecciona cómo quieres entrar.</p>
      <div class="role-grid">
        ${cards.map((c) => `
          <button type="button" class="role-card" data-role="${c.key}">
            <span class="role-icon">${icon(c.icon)}</span>
            <span class="role-body"><strong>${esc(c.label)}</strong><span>${esc(c.desc)}</span></span>
            ${icon('right')}
          </button>`).join('')}
      </div>
      <p class="login-foot">${icon('lock')} Información confidencial · Uso exclusivo del personal de la entidad</p>`;

    panel.querySelectorAll('[data-role]').forEach((b) => b.addEventListener('click', () => {
      const key = b.dataset.role;
      if (key === 'admin') {
        if (roster.admins.length === 1) selectTarget(roster.admins[0]);
        else goto('admin-list');
      } else if (key === 'group') {
        const remembered = localStorage.getItem(LAST_GROUP_KEY);
        const g = remembered && roster.groups.find((x) => String(x.id) === remembered);
        if (g) { group = g; goto('group-members'); } else goto('group-list');
      } else {
        goto('individual-list');
      }
    }));
  }

  function renderGroups() {
    panel.innerHTML = `
      ${backButton()}
      <h2>Grupos</h2>
      <p class="muted">Toca el grupo de esta tablet.</p>
      ${roster.groups.length
        ? `<div class="group-grid">${roster.groups.map((g) => `
            <button type="button" class="group-card" data-group="${g.id}" style="--gc:${esc(g.color)}">
              <span class="group-swatch">${icon('layers')}</span>
              <strong>${esc(g.name)}</strong>
              <span>${g.members.length} integrante${g.members.length === 1 ? '' : 's'}</span>
            </button>`).join('')}</div>`
        : `<p class="muted">No hay grupos con integrantes activos todavía.</p>`}`;

    panel.querySelector('[data-back]').addEventListener('click', back);
    panel.querySelectorAll('[data-group]').forEach((b) => b.addEventListener('click', () => {
      group = roster.groups.find((g) => g.id === Number(b.dataset.group));
      localStorage.setItem(LAST_GROUP_KEY, String(group.id));
      goto('group-members');
    }));
  }

  function renderPeople(list, { title, subtitle, searchable = false, accent = null, extraLink = null, onPick }) {
    const grid = (items) => (items.length
      ? `<div class="person-grid">${items.map((u) => `
          <button type="button" class="person-card" data-user="${u.id}" style="${accent ? `--gc:${esc(accent)}` : ''}">
            ${avatar(u.name, u.color, 'lg')}
            <strong>${esc(u.name)}</strong>
            ${u.position ? `<span>${esc(u.position)}</span>` : ''}
          </button>`).join('')}</div>`
      : `<p class="muted">Sin resultados.</p>`);

    panel.innerHTML = `
      ${backButton()}
      <h2>${esc(title)}</h2>
      <div class="row" style="justify-content:space-between">
        ${subtitle ? `<p class="muted">${esc(subtitle)}</p>` : '<span></span>'}
        ${extraLink ? `<button type="button" class="link" data-extra style="background:none;border:0;cursor:pointer;color:var(--brand-600)">${esc(extraLink.label)}</button>` : ''}
      </div>
      ${searchable ? `<input class="input" type="search" placeholder="Escribe tu nombre…" data-search aria-label="Buscar tu nombre">` : ''}
      <div data-grid>${grid(list)}</div>`;

    panel.querySelector('[data-back]').addEventListener('click', back);
    panel.querySelector('[data-extra]')?.addEventListener('click', extraLink?.onClick);

    const bindGrid = () => panel.querySelectorAll('[data-user]').forEach((b) => b.addEventListener('click', () => {
      onPick(list.find((u) => u.id === Number(b.dataset.user)));
    }));
    bindGrid();

    if (searchable) {
      const search = panel.querySelector('[data-search]');
      search.addEventListener('input', (e) => {
        const q = e.target.value.trim().toLowerCase();
        const filtered = list.filter((u) => u.name.toLowerCase().includes(q));
        panel.querySelector('[data-grid]').innerHTML = grid(filtered);
        bindGrid();
      });
      setTimeout(() => search.focus(), 50);
    }
  }

  function renderGroupJoin() {
    const remaining = group.members.filter((m) => !groupUsers.some((s) => s.id === m.id));
    panel.innerHTML = `
      <button type="button" class="btn btn-ghost" data-cancel>${icon('left')} Cancelar y empezar de nuevo</button>
      <h2>${esc(group.name)}</h2>
      <p class="muted">${groupUsers.length > 1 ? 'Habéis entrado:' : 'Has entrado como:'}</p>
      <div class="person-grid">
        ${groupUsers.map((u) => `
          <div class="person-card person-card-done">
            ${avatar(u.name, u.color, 'lg')}
            <strong>${esc(u.name)}</strong>
            ${icon('check')}
          </div>`).join('')}
      </div>
      ${remaining.length ? `
        <p class="muted" style="margin-top:18px">¿Entra alguien más de la cuadrilla?</p>
        <div class="person-grid">
          ${remaining.map((u) => `
            <button type="button" class="person-card" data-add="${u.id}">
              ${avatar(u.name, u.color, 'lg')}
              <strong>${esc(u.name)}</strong>
              <span>Añadir</span>
            </button>`).join('')}
        </div>` : ''}
      <button type="button" class="btn btn-primary btn-lg btn-block" style="margin-top:20px" data-finish>
        ${icon('check')} Entrar${groupUsers.length > 1 ? ` (${groupUsers.length} personas)` : ''}
      </button>`;

    panel.querySelector('[data-cancel]').addEventListener('click', cancelGroupLogin);
    panel.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => {
      selectTarget(remaining.find((u) => u.id === Number(b.dataset.add)), 'group-add');
    }));
    panel.querySelector('[data-finish]').addEventListener('click', () => onLogin(groupLoginData));
  }

  async function cancelGroupLogin() {
    try { await post('auth.logout'); } catch { /* la sesión se descarta igualmente */ }
    groupUsers = [];
    groupLoginData = null;
    stack.length = 0;
    step = 'home';
    render();
  }

  function renderPin() {
    busy = false;
    panel.innerHTML = `
      ${backButton('Cambiar de usuario')}
      <div class="pin-user">${avatar(target.name, target.color, 'lg')}<div><strong>${esc(target.name)}</strong><span>Introduce tu PIN de 4 dígitos</span></div></div>
      <div class="pin-dots" data-dots></div>
      <p class="form-error" data-pin-error hidden></p>
      <div class="pinpad" data-pad>
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-digit="${n}">${n}</button>`).join('')}
        <button type="button" data-clear aria-label="Borrar todo">${icon('x')}</button>
        <button type="button" data-digit="0">0</button>
        <button type="button" data-back-digit aria-label="Borrar último dígito">⌫</button>
      </div>`;

    panel.querySelector('[data-back]').addEventListener('click', back);
    paintDots();
    panel.querySelectorAll('[data-digit]').forEach((b) => b.addEventListener('click', () => addDigit(b.dataset.digit)));
    panel.querySelector('[data-clear]').addEventListener('click', () => { pin = ''; paintDots(); });
    panel.querySelector('[data-back-digit]').addEventListener('click', () => { pin = pin.slice(0, -1); paintDots(); });
    document.addEventListener('keydown', onKeydownPin);
  }

  function onKeydownPin(e) {
    if (step !== 'pin' || busy) return;
    if (/^[0-9]$/.test(e.key)) addDigit(e.key);
    else if (e.key === 'Backspace') { pin = pin.slice(0, -1); paintDots(); }
  }

  function paintDots() {
    const dots = panel.querySelector('[data-dots]');
    if (!dots) return;
    dots.innerHTML = Array.from({ length: 4 }, (_, i) => `<span class="pin-dot ${i < pin.length ? 'filled' : ''}"></span>`).join('');
  }

  function addDigit(d) {
    if (busy || pin.length >= 4) return;
    pin += d;
    paintDots();
    if (pin.length === 4) attemptLogin();
  }

  async function attemptLogin() {
    busy = true;
    panel.querySelector('[data-pad]')?.classList.add('is-busy');
    const errEl = panel.querySelector('[data-pin-error]');
    if (errEl) errEl.hidden = true;
    try {
      const data = await post('auth.pinlogin', { user_id: target.id, pin, mode: flow === 'group-add' ? 'join' : '' });
      if (flow === 'group') {
        groupLoginData = data;
        groupUsers = [{ id: target.id, name: target.name, color: target.color }];
        goto('group-join');
      } else if (flow === 'group-add') {
        // La respuesta trae a quien ya estaba activa, pero con la lista de
        // compañeras ya actualizada: es la que hay que usar al entrar.
        groupLoginData = data;
        groupUsers = [...groupUsers, { id: target.id, name: target.name, color: target.color }];
        goto('group-join');
      } else {
        document.removeEventListener('keydown', onKeydownPin);
        onLogin(data);
      }
    } catch (e) {
      busy = false;
      pin = '';
      paintDots();
      panel.querySelector('[data-pad]')?.classList.remove('is-busy');
      const dots = panel.querySelector('[data-dots]');
      dots?.classList.add('shake');
      setTimeout(() => dots?.classList.remove('shake'), 400);
      if (errEl) { errEl.textContent = e.message; errEl.hidden = false; }
      else toast(e.message, 'error');
    }
  }

  get('auth.roster').then((r) => {
    roster = r;
    render();
  }).catch((e) => {
    panel.innerHTML = `<div class="notice notice-danger">${icon('alert')}<span>${esc(e.message)}</span></div>
      <button type="button" class="btn btn-secondary btn-block" style="margin-top:14px" data-retry>${icon('refresh')} Reintentar</button>`;
    panel.querySelector('[data-retry]').addEventListener('click', () => location.reload());
  });
}
