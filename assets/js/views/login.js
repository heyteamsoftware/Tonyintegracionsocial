// Pantalla de acceso (tras la contraseña general de la app): Docente, Binomios
// (tablet compartida), Preparador/a, Persona usuaria y Taller. Cada cuenta se
// elige por su nombre y se confirma con su código personal de 4 cifras.
import { get, post } from '../api.js?v=3';
import { esc, icon, avatar, LOGO, toast, WORKSHOPS } from '../ui.js?v=3';

const LAST_GROUP_KEY = 'is-last-group';

export function renderLogin(root, { onLogin }) {
  let roster = null;
  let step = 'home'; // home | admin-list | group-list | group-members | individual-list | group-join | confirm
  const stack = [];
  let group = null;
  let target = null;
  let busy = false;
  let flow = 'single'; // 'single' | 'group' (primera persona del grupo) | 'group-add' (se suma)
  let groupUsers = []; // {id,name,color} ya confirmados en un acceso por Grupos
  let groupLoginData = null; // última respuesta de auth.enter del grupo (siempre trae a quien está activa, con las compañeras al día)

  root.innerHTML = `
    <div class="login">
      <section class="login-hero">
        <div class="login-hero-inner">
          ${LOGO}
          <h1>ALMA-Talent</h1>
          <p class="login-tagline">Agencia Simulada de acompañamiento laboral · CIFP Tony Gallardo</p>
          <ul class="login-points">
            <li>${icon('idcard')} Perfilado y entrevista diagnóstica</li>
            <li>${icon('map')} Plan de Acción e Itinerario (IPI)</li>
            <li>${icon('building')} Prospección de empresas en La Isleta</li>
            <li>${icon('book')} Cuaderno de campo del taller</li>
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
        <p class="login-legal">Agencia Simulada ALMA-Talent · CFGS Integración Social</p>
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
    render();
  }

  function backButton(label = 'Cambiar de acceso') {
    return `<button type="button" class="btn btn-ghost" data-back>${icon('left')} ${esc(label)}</button>`;
  }

  function selectTarget(u, nextFlow = 'single') {
    target = u;
    flow = nextFlow;
    goto('confirm');
  }

  function render() {
    if (step === 'home') renderHome();
    else if (step === 'admin-list') {
      renderPeople(roster.admins, { title: 'Docente / Administración', subtitle: 'Selecciona tu nombre', onPick: (u) => selectTarget(u, 'single') });
    } else if (step === 'support-list') {
      renderPeople(roster.supports.map((u) => ({ ...u, position: WORKSHOPS[u.workshop] || '' })), { title: 'Taller · Apoyo natural', subtitle: 'Selecciona tu nombre', onPick: (u) => selectTarget(u, 'single') });
    } else if (step === 'person-list') {
      renderPeople(roster.persons, { title: 'Persona usuaria', subtitle: 'Toca tu nombre', searchable: roster.persons.length > 8, onPick: (u) => selectTarget(u, 'single') });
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
      renderPeople(roster.workers, { title: 'Preparador/a laboral', subtitle: 'Busca y selecciona tu nombre', searchable: true, onPick: (u) => selectTarget(u, 'single') });
    } else if (step === 'group-join') renderGroupJoin();
    else if (step === 'confirm') renderConfirm();
  }

  function renderHome() {
    const cards = [
      { key: 'individual', label: 'Preparador/a laboral', desc: 'Alumnado de 1.º GS Integración Social', icon: 'user' },
      { key: 'group', label: 'Binomios', desc: 'Tablet compartida por el binomio', icon: 'layers' },
      { key: 'person', label: 'Persona usuaria', desc: 'Alumnado IFC+21 / CFGB', icon: 'star', hide: !roster.persons?.length },
      { key: 'support', label: 'Taller · Apoyo natural', desc: 'Profesorado de Almacén, Hostelería, Madera…', icon: 'wrench', hide: !roster.supports?.length },
      { key: 'admin', label: 'Docente / Administración', desc: 'Profesorado IBR', icon: 'briefcase' },
    ].filter((c) => !c.hide);
    panel.innerHTML = `
      <h2>Acceso</h2>
      <p class="muted">Selecciona cómo quieres entrar.</p>
      <div class="role-grid">
        ${cards.map((c) => `
          <button type="button" class="role-card" data-role="${c.key}">
            <span class="role-icon">${icon(c.icon)}</span>
            <span class="role-body"><strong>${esc(c.label)}</strong><span>${esc(c.desc)}</span></span>
            ${icon('right')}
          </button>`).join('')}
      </div>
      <p class="login-foot">${icon('lock')} Información confidencial · Uso exclusivo de la Agencia ALMA-Talent</p>`;

    panel.querySelectorAll('[data-role]').forEach((b) => b.addEventListener('click', () => {
      const key = b.dataset.role;
      if (key === 'admin') {
        if (roster.admins.length === 1) selectTarget(roster.admins[0]);
        else goto('admin-list');
      } else if (key === 'group') {
        const remembered = localStorage.getItem(LAST_GROUP_KEY);
        const g = remembered && roster.groups.find((x) => String(x.id) === remembered);
        if (g) { group = g; goto('group-members'); } else goto('group-list');
      } else if (key === 'support') {
        goto('support-list');
      } else if (key === 'person') {
        goto('person-list');
      } else {
        goto('individual-list');
      }
    }));
  }

  function renderGroups() {
    panel.innerHTML = `
      ${backButton()}
      <h2>Binomios</h2>
      <p class="muted">Toca el binomio de esta tablet.</p>
      ${roster.groups.length
        ? `<div class="group-grid">${roster.groups.map((g) => `
            <button type="button" class="group-card" data-group="${g.id}" style="--gc:${esc(g.color)}">
              <span class="group-swatch">${icon('layers')}</span>
              <strong>${esc(g.name)}</strong>
              <span>${g.members.length} integrante${g.members.length === 1 ? '' : 's'}</span>
            </button>`).join('')}</div>`
        : `<p class="muted">No hay binomios con integrantes activos todavía.</p>`}`;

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
        <p class="muted" style="margin-top:18px">¿Entra alguien más del binomio?</p>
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

  let pin = '';
  let pinKeys = null;

  function stopPinKeys() {
    if (pinKeys) document.removeEventListener('keydown', pinKeys);
    pinKeys = null;
  }

  function renderConfirm() {
    busy = false;
    pin = '';
    panel.innerHTML = `
      ${backButton(flow === 'group-add' ? 'Cambiar de usuario' : 'Elegir otro nombre')}
      <div class="confirm-person">
        ${avatar(target.name, target.color, 'xl')}
        <h2>¿Eres ${esc(target.name)}?</h2>
        <p class="muted">Escribe tu código de 4 cifras</p>
      </div>
      <div class="pin-dots" data-dots aria-live="polite">${'<span></span>'.repeat(4)}</div>
      <p class="form-error" data-confirm-error hidden></p>
      <div class="pin-pad" data-pad>
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-d="${n}">${n}</button>`).join('')}
        <button type="button" class="pin-aux" data-no aria-label="Salir: no soy yo">${icon('x')}<span>Salir</span></button>
        <button type="button" data-d="0">0</button>
        <button type="button" class="pin-aux" data-del aria-label="Borrar">${icon('left')}<span>Borrar</span></button>
      </div>
      <p class="small muted" style="text-align:center;margin-top:12px">¿No tienes código o lo has olvidado? Pídeselo a la docente.</p>`;

    const dots = panel.querySelector('[data-dots]');
    const paint = () => [...dots.children].forEach((d, i) => d.classList.toggle('on', i < pin.length));
    const press = (d) => {
      if (busy || pin.length >= 4) return;
      pin += d;
      paint();
      if (pin.length === 4) confirmEnter();
    };
    const del = () => { if (!busy) { pin = pin.slice(0, -1); paint(); } };
    const leave = () => { stopPinKeys(); back(); };
    panel.querySelector('[data-back]').addEventListener('click', leave);
    panel.querySelector('[data-no]').addEventListener('click', leave);
    panel.querySelector('[data-del]').addEventListener('click', del);
    panel.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => press(b.dataset.d)));
    stopPinKeys();
    pinKeys = (e) => {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') del();
    };
    document.addEventListener('keydown', pinKeys);
  }

  async function confirmEnter() {
    if (busy) return;
    busy = true;
    const pad = panel.querySelector('[data-pad]');
    pad?.classList.add('is-busy');
    const errEl = panel.querySelector('[data-confirm-error]');
    if (errEl) errEl.hidden = true;
    try {
      const data = await post('auth.enter', { user_id: target.id, pin, mode: flow === 'group-add' ? 'join' : '' });
      stopPinKeys();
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
        onLogin(data);
      }
    } catch (e) {
      busy = false;
      pin = '';
      pad?.classList.remove('is-busy');
      const dots = panel.querySelector('[data-dots]');
      if (dots) {
        [...dots.children].forEach((d) => d.classList.remove('on'));
        dots.classList.remove('shake');
        void dots.offsetWidth;
        dots.classList.add('shake');
      }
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
