// Capturas del manual: recorre la app de pruebas (dev/server.mjs) con Edge y
// guarda PNG + posiciones (en %) de los elementos que el manual numera.
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const BASE = 'http://localhost:5173/';
const OUT = process.argv[2];
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PHONE = { width: 400, height: 940, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESK = { width: 1280, height: 900, deviceScaleFactor: 2 };
fs.mkdirSync(OUT, { recursive: true });
const meta = {};
const RELEASE_ID = /const RELEASE = \{\s*id: '([^']+)'/.exec(fs.readFileSync(path.join(__dirname, '../../assets/js/app.js'), 'utf8'))[1];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function role(page, r, vp, hash) {
  await page.setViewport(vp);
  await page.goto(`${BASE}?as=${r}`, { waitUntil: 'networkidle0' });
  await page.evaluate((rel) => {
    try { for (const id of [1, 2, 20, 21]) localStorage.setItem(`is-release-seen-${id}`, rel); } catch {}
  }, RELEASE_ID);
  await page.goto(`${BASE}#${hash}`, { waitUntil: 'networkidle0' });
  await page.reload({ waitUntil: 'networkidle0' });
  await wait(700);
}

async function go(page, hash) {
  await page.evaluate((h) => { location.hash = h; }, hash);
  await wait(900);
}

// Busca el elemento (selector + texto opcional), lo centra si hace falta y devuelve su caja.
async function mark(page, sel, text) {
  return page.evaluate((s, t) => {
    const all = [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length && (!t || e.textContent.includes(t)));
    const el = all[0];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }, sel, text || '');
}

async function scrollTo(page, sel, block = 'start', text = '') {
  await page.evaluate((s, b, t) => {
    const el = [...document.querySelectorAll(s)].find((e) => !t || e.textContent.includes(t));
    document.documentElement.style.scrollBehavior = 'auto';
    if (el) el.scrollIntoView({ block: b, behavior: 'instant' });
    window.scrollBy({ top: b === 'start' ? -80 : 0, behavior: 'instant' });
  }, sel, block, text);
  await wait(400);
}

async function shot(page, name, marks, clipSel) {
  const vp = page.viewport();
  let clip = { x: 0, y: 0, width: vp.width, height: vp.height };
  if (clipSel) {
    const c = await mark(page, clipSel);
    if (c) {
      const pad = 10;
      const x = Math.max(0, c.x - pad), y = Math.max(0, c.y - pad);
      clip = { x, y, width: Math.min(vp.width - x, c.w + pad * 2), height: Math.min(vp.height - y, c.h + pad * 2) };
    }
  }
  const [sx, sy] = await page.evaluate(() => [window.scrollX, window.scrollY]);
  const boxes = [];
  for (const [i, m] of marks.entries()) {
    const b = await mark(page, m[0], m[1]);
    if (!b) { console.log(`  ! ${name}: no encuentro ${m[0]} ${m[1] || ''}`); continue; }
    boxes.push({ n: i + 1, x: ((b.x - clip.x) / clip.width) * 100, y: ((b.y - clip.y) / clip.height) * 100, w: (b.w / clip.width) * 100, h: (b.h / clip.height) * 100 });
  }
  await page.addStyleTag({ content: '#toasts{display:none!important}' });
  await wait(150);
  if (clipSel) await page.screenshot({ path: path.join(OUT, `${name}.png`), clip: { ...clip, x: clip.x + sx, y: clip.y + sy } });
  else await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  meta[name] = { ratio: clip.width / clip.height, marks: boxes };
  console.log(`ok ${name} (${boxes.length} marcas)`);
}

async function draw(page, sel) {
  const b = await mark(page, sel);
  if (!b) return;
  await page.mouse.move(b.x + 30, b.y + b.h * 0.6);
  await page.mouse.down();
  for (let i = 1; i <= 24; i++) await page.mouse.move(b.x + 30 + i * (b.w - 60) / 24, b.y + b.h * 0.6 - Math.sin(i / 3.2) * b.h * 0.25);
  await page.mouse.up();
}

(async () => {
  const browser = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ['--no-first-run', '--lang=es-ES'] });
  const page = await browser.newPage();
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }]);
  page.on('dialog', (d) => d.accept());

  // --- Entrar ---------------------------------------------------------------
  await role(page, 'gate', PHONE, '/');
  await page.type('[data-gate] input', 'contraseña');
  await shot(page, 'acc-gate', [['[data-gate] input'], ['[data-gate-submit]']]);

  await role(page, 'guest', PHONE, '/');
  await scrollTo(page, '.login-card', 'start');
  await shot(page, 'acc-roles', [['.role-card', 'Preparador'], ['.role-card', 'Binomios'], ['.role-card', 'Persona usuaria'], ['.role-card', 'Taller'], ['.role-card', 'Docente']]);
  await page.evaluate(() => [...document.querySelectorAll('.role-card')].find((b) => b.textContent.includes('Preparador')).click());
  await wait(500);
  await page.evaluate(() => document.querySelector('[data-user]').click());
  await wait(500);
  await scrollTo(page, '.login-card', 'start');
  await page.evaluate(() => { const k = (d) => [...document.querySelectorAll('[data-pad] button')].find((x) => x.textContent.trim() === d).click(); k('2'); k('7'); });
  await wait(300);
  await shot(page, 'acc-confirm', [['.confirm-person'], ['[data-dots]'], ['[data-pad]'], ['[data-no]']]);

  // --- Docente (antes que la preparadora: el IPI de ejemplo está «enviado») --
  await role(page, 'admin', DESK, '/panel');
  await shot(page, 'a-panel', [['[data-agency] .kpis'], ['.alert-row'], ['.team-progress']], '[data-agency]');

  await go(page, '/usuarios/1?tab=ipi');
  await shot(page, 'a-ipi', [['[data-review="validar"]'], ['[data-review="devolver"]'], ['[data-panel] [data-print]']], '[data-panel] .card');

  await go(page, '/usuarios');
  await page.click('[data-new]');
  await wait(600);
  await page.type('.modal [name=name]', 'Nerea C.');
  await page.select('.modal [name=workshop]', 'restaurante');
  await shot(page, 'a-alta', [['.modal [name=name]'], ['.modal [name=program]'], ['.modal [name=workshop]']], '.modal fieldset');
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.querySelectorAll('.modal-backdrop [data-close]').forEach((b) => b.click()));
  await wait(400);

  await go(page, '/cuadrillas');
  await page.click('[data-new]');
  await wait(600);
  await page.type('.modal [name=name]', 'Binomio Naranja');
  await page.evaluate(() => { const s = document.querySelector('.modal [name=client_id]'); s.value = s.options[2]?.value || s.options[1].value; [...document.querySelectorAll('.modal .pick input')].slice(0, 2).forEach((i) => { i.checked = true; }); });
  await shot(page, 'a-binomio', [['.modal [name=name]'], ['.modal [name=client_id]'], ['.modal .pick-list'], ['.modal-foot .btn-primary']], '.modal');
  await page.evaluate(() => document.querySelectorAll('.modal-backdrop [data-close]').forEach((b) => b.click()));
  await wait(400);

  await go(page, '/plantilla');
  await page.click('[data-new]');
  await wait(600);
  await page.type('.modal [name=name]', 'Pepe Almacén');
  await page.select('.modal [name=role]', 'support');
  await page.select('.modal [name=workshop]', 'almacen');
  await shot(page, 'a-cuenta', [['.modal [name=role]'], ['.modal [name=workshop]'], ['.modal-foot .btn-primary']], '.modal');
  await page.evaluate(() => document.querySelectorAll('.modal-backdrop [data-close]').forEach((b) => b.click()));
  await wait(400);

  await go(page, '/evaluar');
  await page.evaluate(() => document.querySelector('[data-eval]')?.click());
  await wait(800);
  await page.evaluate(() => { const f = document.querySelector('form.rubric'); ['objectivity', 'relevance', 'language', 'completeness'].forEach((k, i) => { const r = f.querySelector(`[name=${k}][value="${[4, 3, 3, 2][i]}"]`); if (r) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); } }); });
  await scrollTo(page, 'form.rubric .criterion', 'start');
  await shot(page, 'a-rubrica', [['form.rubric .criterion .levels'], ['form.rubric .rubric-score'], ['.modal-foot .btn-primary']], '.modal');
  await page.evaluate(() => document.querySelectorAll('.modal-backdrop [data-close]').forEach((b) => b.click()));
  await wait(400);
  // La docente devuelve el plan: así la preparadora puede editarlo y firmarlo.
  await page.evaluate(() => fetch('api/index.php?r=ipi.review', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: 1, decision: 'devolver', note: 'Concreta la fase 3' }) }));

  // --- Preparador/a ------------------------------------------------------------
  await role(page, 'worker', PHONE, '/inicio');
  await shot(page, 'w-inicio', [['[data-clock]'], ['[data-act="out"]'], ['.tabbar a', 'Personas']]);

  await go(page, '/usuarios/1?tab=ficha');
  await shot(page, 'w-expediente', [['.file-tabs'], ['[data-edit]'], ['[data-sos]']]);

  await go(page, '/usuarios');
  await shot(page, 'w-alta', [['[data-new-client]'], ['.client-card']]);

  await go(page, '/usuarios/1?tab=plan');
  await page.evaluate(() => document.querySelector('[data-panel] [data-edit]').click());
  await wait(500);
  await page.addStyleTag({ content: '.plan-save{visibility:hidden}' });
  await scrollTo(page, '[data-form] .seg', 'start');
  await shot(page, 'w-plan-1', [['[data-form] .seg'], ['[data-emp="strengths"]'], ['section:has([data-objs]) .fieldset-title']]);
  await scrollTo(page, '[data-act]', 'start');
  await shot(page, 'w-plan-2', [['[data-act] [data-k="name"]'], ['[data-act] [data-objchecks]'], ['[data-act] [data-k="steps"]']]);
  await page.addStyleTag({ content: '.plan-save{visibility:visible!important}' });
  await scrollTo(page, '[data-act-add="prep"]', 'center');
  await shot(page, 'w-plan-3', [['[data-act-add="prep"]'], ['[data-act-add="ext"]'], ['.plan-save [type=submit]']]);
  await page.evaluate(() => { try { localStorage.removeItem('is-plan-draft-1'); } catch {} });

  await go(page, '/usuarios/1?tab=entrevista');
  await page.evaluate(() => document.querySelector('[data-panel] [data-edit]').click());
  await wait(400);
  await scrollTo(page, '.likert', 'start');
  await shot(page, 'w-entrevista', [['.likert .seg'], ['.likert textarea']]);

  await go(page, '/usuarios/1?tab=derivaciones');
  await shot(page, 'w-derivacion', [['[data-panel] [data-new]'], ['[data-ref]']]);

  await go(page, '/usuarios/1?tab=ipi');
  await page.evaluate(() => document.querySelector('[data-panel] [data-edit]').click());
  await wait(500);
  await scrollTo(page, '[data-sig="user"]', 'start');
  await draw(page, '[data-sig="user"] canvas');
  await draw(page, '[data-sig="prep"] canvas');
  await scrollTo(page, '[data-sig="user"]', 'start');
  await shot(page, 'w-ipi-firma', [['[data-sig="user"] canvas'], ['[data-sig="prep"] canvas'], ['[data-sig="user"] [data-clear]']]);
  await page.evaluate(() => document.querySelector('[data-form] [type=submit]').click());
  await wait(900);
  await page.evaluate(() => window.scrollTo(0, 0));
  await scrollTo(page, '[data-panel] .card', 'start');
  await shot(page, 'w-ipi-enviar', [['[data-panel] [data-edit]'], ['[data-panel] [data-submit]'], ['[data-panel] [data-print]']]);

  await go(page, '/diario/nuevo?cliente=1');
  await page.evaluate(() => {
    const f = document.querySelector('form');
    f.querySelector('[name=ind_puntualidad][value="si"]').checked = true;
    f.querySelector('[name=ind_asistencia][value="si"]').checked = true;
    f.querySelector('[name=ind_uniforme_epis][value="parcial"]').checked = true;
    f.querySelector('[name=ind_herramientas_orden][value="si"]').checked = true;
    f.querySelector('[name=autonomy][value="3"]').checked = true;
    f.querySelector('[name="supports[]"][value="modelado"]').checked = true;
    f.querySelector('[name="supports[]"][value="pictogramas_qr"]').checked = true;
    f.querySelector('[name=achievement][value="3"]').checked = true;
    f.querySelector('[name=description]').value = 'Contexto: almacén, etiquetado de cajas.\n\nActuación y apoyos: modelado y pictogramas QR.\n\nRespuesta de la persona usuaria: etiqueta 12 cajas, pide ayuda una vez.';
  });
  await scrollTo(page, '[name=type]', 'start');
  await shot(page, 'w-cuaderno-1', [['.choice', 'Sesión de taller'], ['#f-ws'], ['.ind-grid']]);
  await scrollTo(page, '[name=autonomy]', 'start');
  await shot(page, 'w-cuaderno-2', [['.field:has([name=autonomy]) .choice-grid'], ['.check-grid']]);
  await scrollTo(page, 'form [type=submit]', 'center');
  await shot(page, 'w-cuaderno-3', [['#f-desc'], ['[type=submit]']]);

  await go(page, '/empresas');
  await shot(page, 'w-empresas', [['[data-new]'], ['[data-filter]'], ['.company-card']]);
  await go(page, '/empresas/1?tab=bitacora');
  await page.evaluate(() => { const f = document.querySelector('[data-contact]'); f.summary.value = 'Llamada a la jefa de cocina: le interesa una persona para prácticas FEOE.'; });
  await scrollTo(page, '[data-contact] [type=submit]', 'end');
  await page.evaluate(() => window.scrollBy({ top: 90, behavior: 'instant' }));
  await new Promise((r) => setTimeout(r, 300));
  await shot(page, 'w-bitacora', [['.file-tabs'], ['[data-contact] [name=summary]'], ['[data-contact] [name=follow_up_date]'], ['[data-contact] [type=submit]']]);

  // --- Taller y persona usuaria --------------------------------------------------
  await role(page, 'support', PHONE, '/taller/1');
  await shot(page, 's-persona', [['.info-block', 'Necesidades'], ['[data-sos]']]);
  await scrollTo(page, '[data-fb]', 'start');
  await page.evaluate(() => { document.querySelector('[data-fb] [name=body]').value = 'Hoy ha usado bien los EPIs. Conviene reforzar el orden del puesto.'; });
  await shot(page, 's-feedback', [['[data-fb] [name=intervention_id]'], ['[data-fb] [name=body]'], ['[data-fb] [type=submit]']]);

  await role(page, 'user', { ...PHONE, height: 1000 }, '/hoy');
  await shot(page, 'p-plan', [['.easy-people'], ['.easy-big'], ['.easy-steps']]);
  await scrollTo(page, '.easy-sessions', 'center');
  await shot(page, 'p-logros', [['.easy-sessions'], ['.tabbar a', 'Ajustes']]);

  fs.writeFileSync(path.join(OUT, 'marks.json'), JSON.stringify(meta, null, 1));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
