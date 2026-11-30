// Apoyo natural / docente de taller: necesidades de apoyo de la alumnada de su
// taller, protocolo SOS y feedback técnico cualitativo sobre las sesiones.
import { get, post } from '../api.js?v=3';
import {
  esc, nl2br, icon, badge, avatar, emptyState, modal, toast, busy, showFormError, fmt, options,
  WORKSHOPS, AUTONOMY, TYPES, ROLE_LABELS,
} from '../ui.js?v=3';
import {
  openSOS, textBlock, hasText, autonomyBadge, indicatorsHTML, supportsText, feedbackListHTML,
  themeToggleItem, contrastToggleItem, bindThemeToggle, canOfferInstall, installApp,
} from './shared.js?v=3';

export const supportNav = {
  tabs: [
    { path: '/taller', label: 'Mi taller', icon: 'wrench' },
    { path: '/mas', label: 'Más', icon: 'menu' },
  ],
  sidebar: [
    { group: 'Taller', items: [{ path: '/taller', label: 'Personas de mi taller', icon: 'wrench' }] },
    { group: 'Cuenta', items: [{ path: '/mas', label: 'Mi perfil', icon: 'user' }] },
  ],
};

async function workshop(ctx) {
  const list = await get('support.clients');
  if (!ctx.isActive()) return;
  ctx.setTitle('Mi taller', WORKSHOPS[ctx.user.workshop] || '');
  ctx.el.innerHTML = `
    <div class="notice notice-info" style="margin-bottom:14px">${icon('lock')}<span>Ves solo lo necesario para apoyar en el taller: necesidades de apoyo, comunicación y protocolo de emergencia. Información confidencial.</span></div>
    ${list.length ? `<div class="client-cards">${list.map((c) => `
      <a class="card card-link client-card" href="#/taller/${c.id}">
        ${avatar(c.name, '#0B7A6E', 'lg')}
        <div class="client-card-body">
          <strong>${esc(c.name)}</strong>
          <span class="sub">${esc([c.code, c.program].filter(Boolean).join(' · '))}</span>
          ${c.support_needs ? `<span class="sub" style="margin-top:4px">${esc(c.support_needs.slice(0, 140))}</span>` : ''}
          <div class="client-card-flags">
            ${c.last_autonomy ? badge(`Autonomía ${c.last_autonomy}/4`, AUTONOMY[c.last_autonomy]?.variant, 'star') : ''}
            ${hasText(c.allergies) ? badge('Alergias', 'red', 'alert') : ''}
            ${c.preparers.length ? badge(c.preparers.join(', '), 'gray', 'users') : ''}
          </div>
        </div>
        ${icon('right')}
      </a>`).join('')}</div>`
    : `<div class="card">${emptyState({ icon: 'wrench', title: 'No hay personas usuarias en tu taller', text: 'Cuando la docente asigne personas usuarias a tu taller aparecerán aquí.' })}</div>`}`;
}

function entryHTML(it) {
  return `
    <article class="card entry" data-entry="${it.id}" tabindex="0" role="button">
      <div class="entry-top">
        <span class="type-chip type-${esc(it.type)}">${icon(TYPES[it.type]?.icon || 'book')}${esc(TYPES[it.type]?.label || it.type)}</span>
        <span class="entry-date">${fmt.dateWeek(it.date)}</span>
      </div>
      <h3 class="entry-title">${esc(it.user_name)}</h3>
      <div class="entry-foot">${it.autonomy ? autonomyBadge(it.autonomy) : ''}<span class="spacer"></span>${it.feedback_count ? badge(`${it.feedback_count} feedback`, 'teal', 'message') : ''}</div>
    </article>`;
}

async function clientSupport(ctx) {
  const [c, feedback] = await Promise.all([
    get('support.client', { id: ctx.params.id }),
    get('feedback.list', { client_id: ctx.params.id }),
  ]);
  if (!ctx.isActive()) return;
  let fb = feedback;
  ctx.setTitle(c.name, 'Necesidades de apoyo en el taller');

  const render = () => {
    const entries = c.entries.map((e) => ({ ...e, feedback_count: fb.filter((f) => f.intervention_id === e.id).length }));
    ctx.el.innerHTML = `
      <div class="has-sos stack">
        <section class="card profile-head">
          ${avatar(c.name, '#0B7A6E', 'xl')}
          <div><h2>${esc(c.name)}</h2><p class="sub">${esc([c.code, c.program, WORKSHOPS[c.workshop]].filter(Boolean).join(' · '))}</p>
          ${c.preparers.length ? `<p class="small muted" style="margin-top:4px">${icon('users')} Preparadoras: ${esc(c.preparers.join(', '))}</p>` : ''}</div>
        </section>
        <section class="card">
          <div class="info-block"><h4>${icon('heart')} Necesidades de apoyo</h4>${textBlock(c.support_needs)}</div>
          <div class="info-block"><h4>${icon('message')} Comunicación</h4>${textBlock(c.communication)}</div>
          <div class="info-block"><h4>${icon('briefcase')} Impacto sobre el puesto de trabajo</h4>${textBlock(c.job_impact)}</div>
          <div class="info-block"><h4>${icon('wrench')} Ayudas técnicas</h4>${textBlock(c.technical_aids)}</div>
          <div class="info-block"><h4>${icon('sparkles')} Apoyos de comunicación (SAAC)</h4>${textBlock(c.saac)}</div>
        </section>
        <section class="card">
          <h3 class="fieldset-title">${icon('message')} Feedback técnico del taller</h3>
          <form class="form-grid" novalidate data-fb>
            <div class="field"><label for="fb-e">Sobre la sesión (opcional)</label><select id="fb-e" name="intervention_id">${options(c.entries.map((e) => [e.id, `${fmt.date(e.date)} · ${e.user_name}`]), '', { empty: 'Valoración general' })}</select></div>
            <div class="field"><label for="fb-b">Tu valoración</label><textarea id="fb-b" name="body" rows="3" maxlength="3000" placeholder="Qué ha ido bien, qué apoyo necesita, qué ajustarías en el puesto…"></textarea></div>
            <p class="form-error" hidden></p>
            <div class="row"><span class="spacer"></span><button type="submit" class="btn btn-primary">${icon('check')} Enviar feedback</button></div>
          </form>
          ${fb.length ? `<div style="margin-top:14px">${feedbackListHTML(fb)}</div>` : ''}
        </section>
        <section>
          <h3 class="section-title">${icon('book')} Sesiones registradas en el cuaderno de campo</h3>
          <div class="entries" data-list>${entries.length ? entries.map(entryHTML).join('') : `<div class="card">${emptyState({ icon: 'book', title: 'Sin sesiones registradas' })}</div>`}</div>
        </section>
      </div>
      <button type="button" class="sos-fab" data-sos>${icon('siren')} Protocolo de emergencia (SOS)</button>`;

    ctx.el.querySelector('[data-sos]').addEventListener('click', () => openSOS(c));
    const form = ctx.el.querySelector('[data-fb]');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      busy(form.querySelector('[type=submit]'), async () => {
        try {
          fb = await post('feedback.add', { client_id: c.id, intervention_id: form.intervention_id.value, body: form.body.value });
          toast('Feedback enviado a las preparadoras y a la docente', 'success');
          render();
        } catch (err) {
          showFormError(form, err.message);
        }
      });
    });
    ctx.el.querySelector('[data-list]').addEventListener('click', (e) => {
      const card = e.target.closest('[data-entry]');
      if (card) openEntry(c.entries.find((x) => x.id === Number(card.dataset.entry)));
    });
  };

  const openEntry = (it) => {
    const own = fb.filter((f) => f.intervention_id === it.id);
    modal({
      title: `Sesión del ${fmt.date(it.date)}`,
      size: 'lg',
      body: `<div class="stack-lg">
        <dl class="kv">
          <div><dt>Preparador/a</dt><dd>${esc(it.user_name)}</dd></div>
          <div><dt>Taller</dt><dd>${esc(WORKSHOPS[it.workshop] || '—')}</dd></div>
          <div><dt>Nivel de autonomía</dt><dd>${it.autonomy ? autonomyBadge(it.autonomy) : '—'}</dd></div>
          <div><dt>Apoyos / SAAC</dt><dd>${esc(supportsText(it.supports)) || '—'}</dd></div>
        </dl>
        <section><h4 class="field-label">Indicadores operativos</h4>${indicatorsHTML(it.indicators)}</section>
        <section><h4 class="field-label">Observaciones</h4><div class="prose">${nl2br(it.description)}</div></section>
        ${own.length ? `<section><h4 class="field-label">Feedback del taller</h4>${feedbackListHTML(own)}</section>` : ''}
      </div>`,
      actions: [{ label: 'Cerrar' }],
    });
  };
  render();
}

async function more(ctx) {
  const u = ctx.user;
  ctx.el.innerHTML = `
    <section class="card profile-head">
      ${avatar(u.name, u.color, 'xl')}
      <div><h2>${esc(u.name)}</h2><p class="sub">${esc(ROLE_LABELS.support)} · ${esc(WORKSHOPS[u.workshop] || 'sin taller')}</p></div>
    </section>
    <p class="eyebrow" style="margin:20px 4px 8px">Cuenta</p>
    <section class="card card-flush"><ul class="menu-list">
      ${themeToggleItem()}
      ${contrastToggleItem()}
      ${canOfferInstall() ? `<li><button type="button" data-install>${icon('phoneApp')} Instalar la aplicación<span class="chev">${icon('right')}</span></button></li>` : ''}
      <li><button type="button" class="danger" data-logout>${icon('logout')} Cerrar sesión</button></li>
    </ul></section>`;
  bindThemeToggle(ctx.el);
  ctx.el.querySelector('[data-install]')?.addEventListener('click', installApp);
  ctx.el.querySelector('[data-logout]').addEventListener('click', ctx.logout);
}

export const supportRoutes = [
  { path: '/taller', title: 'Mi taller', render: workshop },
  { path: '/taller/:id', title: 'Persona usuaria', nav: '/taller', back: '/taller', render: clientSupport },
  { path: '/mas', title: 'Mi perfil', render: more },
];
