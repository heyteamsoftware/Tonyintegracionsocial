// Vista de la persona usuaria (IFC+21 / CFGB) en Lectura Fácil y DUA:
// botones grandes, iconos claros, frases cortas y opción de alto contraste.
import { get } from '../api.js?v=3';
import { esc, icon, avatar, emptyState, fmt, WORKSHOPS, AUTONOMY } from '../ui.js?v=3';
import { contrastToggleItem, themeToggleItem, bindThemeToggle } from './shared.js?v=3';

export const personNav = {
  tabs: [
    { path: '/hoy', label: 'Mi plan', icon: 'star' },
    { path: '/mas', label: 'Ajustes', icon: 'menu' },
  ],
  sidebar: [
    { group: 'Mi espacio', items: [{ path: '/hoy', label: 'Mi plan', icon: 'star' }, { path: '/mas', label: 'Ajustes', icon: 'menu' }] },
  ],
};

const STEP_TEXT = {
  conseguido: { text: '¡Conseguido!', icon: 'check', cls: 'ok' },
  en_curso: { text: 'Estoy en ello', icon: 'activity', cls: 'doing' },
  pendiente: { text: 'Lo haremos pronto', icon: 'clock', cls: 'todo' },
};

const stars = (n) => `<span class="stars" aria-label="${n} de 4">${[1, 2, 3, 4].map((i) => icon('star', i <= n ? 'on' : '')).join('')}</span>`;

async function myPlan(ctx) {
  const d = await get('me.summary');
  if (!ctx.isActive()) return;
  ctx.setTitle('Mi plan', 'Agencia ALMA-Talent');
  if (!d.linked) {
    ctx.el.innerHTML = `<div class="card easy">${emptyState({ icon: 'info', title: `Hola, ${d.name}`, text: 'Todavía no está preparada tu ficha. Habla con tu preparador o preparadora.' })}</div>`;
    return;
  }
  const first = d.name.split(' ')[0];
  ctx.el.innerHTML = `
    <div class="easy stack-lg">
      <section class="card easy-hello">
        ${avatar(d.name, '#0B7A6E', 'xl')}
        <div><h2>Hola, ${esc(first)}</h2><p>${esc([d.program, WORKSHOPS[d.workshop] ? `Taller de ${WORKSHOPS[d.workshop]}` : ''].filter(Boolean).join(' · '))}</p></div>
      </section>

      <section class="card easy-card">
        <h3>${icon('users')} Me ayuda</h3>
        ${d.preparers.length
          ? `<div class="easy-people">${d.preparers.map((p) => `<div class="easy-person">${avatar(p.name, p.color, 'lg')}<strong>${esc(p.name)}</strong></div>`).join('')}</div>`
          : '<p>Pronto conocerás a tu preparador o preparadora.</p>'}
      </section>

      <section class="card easy-card">
        <h3>${icon('calendar')} Mi próxima cita</h3>
        <p class="easy-big">${d.next_appointment ? esc(fmt.dateLong(d.next_appointment)) : 'Todavía no hay cita'}</p>
      </section>

      <section class="card easy-card">
        <h3>${icon('target')} Mis objetivos</h3>
        ${d.objectives.length
          ? `<ol class="easy-steps">${d.objectives.map((o) => {
            const s = STEP_TEXT[o.status] || STEP_TEXT.pendiente;
            return `<li class="${s.cls}"><span class="easy-step-icon">${icon(s.icon)}</span><div><p>${esc(o.objective)}</p><strong>${s.text}</strong></div></li>`;
          }).join('')}</ol>`
          : '<p>Pronto haremos juntos tu plan.</p>'}
      </section>

      <section class="card easy-card">
        <h3>${icon('star')} Mis logros en el taller</h3>
        ${d.sessions.length
          ? `<ul class="easy-sessions">${d.sessions.map((s) => `<li><span>${esc(fmt.dateShort(s.date))}</span>${stars(s.autonomy)}<strong>${esc(AUTONOMY[s.autonomy]?.easy || '')}</strong></li>`).join('')}</ul>`
          : '<p>Aquí verás cómo te va en el taller.</p>'}
      </section>
    </div>`;
}

async function settings(ctx) {
  ctx.el.innerHTML = `
    <div class="easy stack-lg">
      <section class="card card-flush"><ul class="menu-list easy-menu">
        ${contrastToggleItem()}
        ${themeToggleItem()}
      </ul></section>
      <button type="button" class="btn btn-secondary btn-lg btn-block easy-exit" data-logout>${icon('logout')} Salir</button>
    </div>`;
  bindThemeToggle(ctx.el);
  ctx.el.querySelector('[data-logout]').addEventListener('click', ctx.logout);
}

export const personRoutes = [
  { path: '/hoy', title: 'Mi plan', render: myPlan },
  { path: '/mas', title: 'Ajustes', render: settings },
];
