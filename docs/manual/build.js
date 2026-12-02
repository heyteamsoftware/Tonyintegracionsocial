// Genera manual.html a partir de las capturas (img/*.png) y sus marcas (img/marks.json).
// Uso: node docs/manual/build.js   →   docs/manual/manual.html (se imprime a PDF con Edge).
const fs = require('fs');
const path = require('path');

const DIR = __dirname;
const marks = JSON.parse(fs.readFileSync(path.join(DIR, 'img', 'marks.json'), 'utf8'));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

// Cada figura: captura + pasos. El paso N corresponde al círculo N de la captura.
function figure(name, steps, { tip = '', cls = '' } = {}) {
  const m = marks[name];
  if (!m) throw new Error(`Falta la captura ${name}`);
  const phone = m.ratio < 0.7;
  const rings = m.marks.map((b) => `
      <span class="ring" style="left:${b.x.toFixed(2)}%;top:${b.y.toFixed(2)}%;width:${b.w.toFixed(2)}%;height:${b.h.toFixed(2)}%"></span>
      <span class="num" style="left:${b.x.toFixed(2)}%;top:${b.y.toFixed(2)}%">${b.n}</span>`).join('');
  return `
    <div class="fig ${phone ? 'phone' : 'wide'} ${cls}">
      <div class="shot" style="aspect-ratio:${m.ratio.toFixed(4)}"><img src="img/${name}.png" alt="">${rings}</div>
      <div class="txt"><ol class="steps">${steps.map((s) => `<li>${rich(s)}</li>`).join('')}</ol>
      ${tip ? `<p class="tip">${rich(tip)}</p>` : ''}</div>
    </div>`;
}

const task = (title, intro, figs, cls = '') => `
  <section class="task ${cls}">
    <h3>${esc(title)}</h3>
    ${intro ? `<p class="intro">${rich(intro)}</p>` : ''}
    <div class="figs n${figs.length}">${figs.join('')}</div>
  </section>`;

const part = (role, color, title, lead, tasks) => `
  <section class="part" style="--c:${color}">
    <header class="part-head"><span class="role">${esc(role)}</span><h2>${esc(title)}</h2><p>${rich(lead)}</p></header>
    ${tasks.join('')}
  </section>`;

const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Manual ALMA-Talent</title>
<link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;800&display=swap" rel="stylesheet">
<style>
:root{--ink:#10231a;--soft:#4b5d53;--line:#dfe7e2;--green:#15803d;--deep:#14532d;--call:#ea580c}
*{box-sizing:border-box;min-width:0}
@page{size:A4;margin:11mm 12mm}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;background:#fff;color:var(--ink);font:10.5pt/1.5 Figtree,system-ui,sans-serif}
.page{max-width:186mm;margin:0 auto}
h1,h2,h3{font-weight:800;line-height:1.1;letter-spacing:-.015em;margin:0}
b{font-weight:800}
/* Portada */
.cover{break-after:page;display:grid;gap:7mm}
.cover-top{background:var(--deep);color:#fff;border-radius:6mm;padding:10mm 11mm}
.brand{display:flex;align-items:center;gap:10px;color:#bfe3cb;font-weight:600;margin-bottom:9mm}
.brand svg{width:34px;height:34px}
.cover h1{font-size:34pt;max-width:15ch}
.cover-top p{font-size:13pt;color:#d5eadc;margin:5mm 0 0;max-width:46ch}
.phones{display:flex;justify-content:center;align-items:flex-end;gap:7mm;padding-top:4mm}
.phones .shot{width:41mm;border:2.2mm solid #0f1a14;border-radius:7mm;overflow:hidden;box-shadow:0 4mm 8mm #0002}
.phones .shot:nth-child(2){width:47mm}
.phones img{display:block;width:100%}
.index{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3mm 8mm}
.index div{border-left:2mm solid var(--c);padding:1.5mm 0 1.5mm 4mm}
.index b{display:block;font-size:12pt}
.index span{color:var(--soft);font-size:10pt}
/* Partes y tareas */
.part{break-before:page}
.part-head{background:var(--c);color:#fff;border-radius:5mm;padding:5mm 8mm;margin-bottom:5mm}
.part-head .role{font-size:10pt;font-weight:600;opacity:.9}
.part-head h2{font-size:22pt;margin:1mm 0 2mm}
.part-head p{margin:0;font-size:11pt;max-width:70ch}
.task{break-inside:avoid;margin:0 0 5mm}
.task h3{font-size:15pt;color:var(--c,var(--green));margin-bottom:1.5mm}
.task .intro{margin:0 0 4mm;color:var(--soft);font-size:10.5pt}
.figs{display:grid;gap:6mm}
.figs.n1 .fig.phone{display:grid;grid-template-columns:58mm minmax(0,1fr);gap:7mm;align-items:start}
.figs.n1 .fig.phone.small{grid-template-columns:44mm minmax(0,1fr)}
.figs.n2{grid-template-columns:repeat(2,minmax(0,1fr))}
.figs.n3{grid-template-columns:repeat(3,minmax(0,1fr))}
.figs.n2 .fig.phone .shot{width:58mm;margin:0 auto}
.figs.n3 .fig.phone .shot{width:45mm;margin:0 auto}
.shot{position:relative;background:#fff}
.fig.phone .shot{border:1.8mm solid #0f1a14;border-radius:6mm;overflow:hidden}
.fig.wide .shot{border:1px solid var(--line);border-radius:3mm;overflow:hidden;box-shadow:0 1mm 3mm #0001}
.shot img{display:block;width:100%;height:100%}
.ring{position:absolute;border:2.4px solid var(--call);border-radius:6px;box-shadow:0 0 0 2px #fff}
.num{position:absolute;transform:translate(-45%,-45%);width:22px;height:22px;border-radius:50%;background:var(--call);color:#fff;font:800 11pt/22px Figtree,sans-serif;text-align:center;box-shadow:0 0 0 2px #fff}
.steps{list-style:none;counter-reset:s;margin:3mm 0 0;padding:0}
.figs.n1 .fig.phone .steps{margin-top:2mm}
.steps li{counter-increment:s;position:relative;padding-left:30px;margin-bottom:2.2mm;font-size:10.5pt}
.steps li::before{content:counter(s);position:absolute;left:0;top:0;width:21px;height:21px;border-radius:50%;background:var(--call);color:#fff;font:800 10pt/21px Figtree,sans-serif;text-align:center}
.figs.n3 .steps li,.figs.n2 .steps li{font-size:10pt}
.fig.wide .steps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2mm 6mm}
.tip{margin:2mm 0 0;padding:2.5mm 3.5mm;background:#f1f7f3;border-radius:3mm;font-size:10pt}
.figs.n1 .fig.phone .tip{margin-top:4mm}
.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7mm}
.pair .task{margin:0}
.pair .figs.n1 .fig.phone{display:block}
.pair .figs.n1 .fig.phone .shot{width:62mm;margin:0 auto}
.pair .fig.wide .steps{display:block}
.trio{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6mm}
.trio .task{margin:0}
.trio .figs.n1 .fig.phone,.trio .figs.n1 .fig.phone.small{display:block}
.trio .fig.phone .shot{width:47mm;margin:0 auto}
.trio .steps li{font-size:10pt}
.trio .task h3{font-size:13.5pt}
.scale{width:100%;border-collapse:collapse;font-size:10.5pt}
.scale td,.scale th{border-bottom:1px solid var(--line);padding:2.4mm 3mm;text-align:left}
.scale th{color:var(--soft);font-weight:600;font-size:9.5pt}
.stars{color:#f59e0b;font-size:14pt;letter-spacing:1px;white-space:nowrap}
.stars i{color:#d6dfda;font-style:normal}
.faq{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4mm 8mm;margin-top:3mm}
.faq b{display:block;margin-bottom:1mm}
.faq p{margin:0}
.foot{margin:0;padding-top:3mm;border-top:1px solid var(--line);color:var(--soft);font-size:9pt}
@media screen{body{background:#e9efeb;padding:20px 12px}.page{background:#fff;padding:16px 18px;border-radius:12px}}
</style>
</head>
<body>
<div class="page">

<section class="cover">
  <div class="cover-top">
    <div class="brand"><svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="13" fill="#16A34A"/><path d="M0 34 C14 28 30 40 48 30 V35 A13 13 0 0 1 35 48 H13 A13 13 0 0 1 0 35 Z" fill="#86EFAC"/><circle cx="18" cy="16" r="5.2" fill="#fff"/><circle cx="31" cy="18.5" r="4.4" fill="#DCFCE7"/><path d="M8.5 34.5c0-6.4 4.3-10.6 9.5-10.6s9.5 4.2 9.5 10.6" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/><path d="M23.5 35c.6-5.2 3.8-8.4 7.5-8.4 4.1 0 7.5 3.4 7.5 8.4" fill="none" stroke="#DCFCE7" stroke-width="3" stroke-linecap="round"/></svg>Agencia Simulada ALMA-Talent · CIFP Tony Gallardo</div>
    <h1>Manual de uso de la app</h1>
    <p>Cada página enseña una pantalla de verdad. Los <b style="color:#fdba74">círculos naranjas</b> marcan dónde tocar, y los pasos de al lado llevan el mismo número.</p>
  </div>
  <div class="phones">
    <div class="shot"><img src="img/acc-roles.png" alt=""></div>
    <div class="shot"><img src="img/w-expediente.png" alt=""></div>
    <div class="shot"><img src="img/p-plan.png" alt=""></div>
  </div>
  <div class="index">
    <div style="--c:#15803d"><b>1. Entrar en la app</b><span>Para todo el mundo, y qué hacer si algo no sale</span></div>
    <div style="--c:#15803d"><b>2. Preparador/a laboral</b><span>Alta, fichar, expediente, entrevista, plan de acción, IPI, cuaderno y empresas</span></div>
    <div style="--c:#1d4ed8"><b>3. Docente</b><span>Cuadro de mando, altas, binomios, validar y evaluar</span></div>
    <div style="--c:#b45309"><b>4. Taller y persona usuaria</b><span>Sus vistas y la escala de autonomía</span></div>
  </div>
  <p class="foot">CFGS Integración Social · CIFP Tony Gallardo. Las capturas usan datos de ejemplo. Noviembre de 2026.</p>
</section>

${part('Para todo el mundo', '#15803d', 'Entrar en la app', 'Dirección: **cifptonygallardo.sargo-kanyu.ts.net/Tony_Integracion**. Funciona en el móvil, la tablet y el ordenador. Cada persona tiene su **código secreto de 4 cifras**. Te lo da la docente: no se lo digas a nadie.', [
  task('Entrar en cuatro pasos', '', [
    figure('acc-gate', ['Escribe la contraseña de la app. Te la da la docente.', 'Pulsa **Entrar**. En ese aparato no te la vuelve a pedir en unas dos semanas.']),
    figure('acc-roles', ['**Preparador/a**: alumnado de 1.º, cada uno en su móvil.', '**Binomios**: si compartís una tablet.', '**Persona usuaria**: alumnado IFC+21 o CFGB.', '**Taller**: profesorado de taller.', '**Docente**: la profesora.']),
    figure('acc-confirm', ['Mira que sea tu nombre.', 'Los puntos se rellenan al escribir.', 'Escribe tu **código de 4 cifras**. Entra solo al poner la cuarta cifra.', 'Si no eres tú, pulsa **Salir** y elige otro nombre.']),
  ]),
  `<section class="task"><h3>Si algo no sale</h3><div class="faq">
    <div><b>No veo a ninguna persona usuaria</b><p>Aún no estás en un binomio. Pídeselo a la docente.</p></div>
    <div><b>No puedo cambiar el plan</b><p>Está enviado o validado. La docente puede devolverlo.</p></div>
    <div><b>No me acuerdo de mi código</b><p>Pídele a la docente uno nuevo. Si fallas 5 veces, la cuenta se bloquea 15 minutos.</p></div>
    <div><b>Me vuelve a pedir la contraseña</b><p>Pasa en un aparato nuevo o al cabo de unas dos semanas.</p></div>
    <div><b>No guarda nada</b><p>Mira si sale el aviso amarillo de «Sin conexión».</p></div>
  </div></section>`,
])}

${part('Si eres preparador o preparadora laboral', '#15803d', 'Tu día a día en la agencia', 'Trabajas en **binomio** (pareja) con una persona usuaria. Solo ves su expediente. Todo lo que guardas queda firmado con tu nombre.', [
  `<div class="pair">${task('Fichar al llegar y al irte', '', [figure('w-inicio', ['Aquí ves si estás en turno y cuánto llevas.', 'Al llegar, **Fichar entrada**. Al irte, **Fichar salida**.', 'Abajo está el menú. En **Personas** está tu persona usuaria.'])])}
   ${task('Dar de alta a tu persona usuaria', 'Menú **Personas**. Con los datos que saquéis de la entrevista.', [figure('w-alta', ['**Dar de alta a una persona usuaria**: se abre su ficha completa (los 7 bloques). Rellénala y pulsa **Guardar ficha**.', 'Ya aparece aquí, y también a tu compañera de binomio.'])])}</div>`,
  `<div class="trio">${task('Abrir el expediente de tu persona', '', [figure('w-expediente', ['Siete pestañas: Ficha, Entrevista, Plan de acción, IPI y pacto, Derivaciones, Cuaderno y Binomio.', '**Editar ficha** para completar o corregir sus datos.', 'Botón rojo en una emergencia: dice qué hacer y a quién llamar.'])])}
   ${task('Hacer la entrevista diagnóstica', 'En las dos primeras sesiones. Pestaña **Entrevista** → **Empezar entrevista**.', [
    figure('w-entrevista', ['Puntúa cada competencia: 1 es baja y 4 es alta.', 'Explica en una frase por qué.'], { tip: 'Al final: **Guardar borrador** si seguís otro día, o **Marcar como completa**.' }),
  ])}
   ${task('Derivar a un servicio externo', 'Pestaña **Derivaciones** del expediente, para el seguimiento formal de cada derivación.', [
    figure('w-derivacion', ['**Nueva derivación** si necesita Servicios Sociales, Salud Mental, Servicio Canario de Empleo, ADEPSI…', 'Cada derivación con su centro, motivo y fecha de revisión. Ese día la docente recibe un aviso.'], { cls: 'small' }),
  ])}</div>`,
  task('Hacer el plan de acción del curso', 'Pestaña **Plan de acción** → **Empezar el plan**. Se va guardando como borrador en el aparato mientras escribís; al acabar, **Guardar plan**.', [
    figure('w-plan-1', ['Grado de empleabilidad: bajo, medio-bajo, medio-alto o alto.', 'Fortalezas, dificultades y por qué ese grado.', 'Debajo, los objetivos para el curso (O1, O2…) y cómo sabréis que se ha logrado. **Añadir objetivo** para poner todos los que pactéis.']),
    figure('w-plan-2', ['Nombre de la actividad.', 'Marca qué objetivos cubre.', 'Desarrollo paso a paso. Después: espacio, recursos, temporalización y resultados esperados.']),
    figure('w-plan-3', ['**Actividad del preparador/a**: la hacéis vosotros.', '**Derivación a entidad externa**: con su entidad y persona de contacto.', '**Guardar plan**. Podéis añadir todas las actividades que queráis.']),
  ]),
  task('Firmar el pacto (IPI) y enviarlo', 'Pestaña **IPI y pacto** → **Crear plan**. Rellena la fecha de inicio y la próxima cita, y revisa las 5 fases (ya vienen escritas de ejemplo).', [
    figure('w-ipi-firma', ['La persona usuaria firma aquí con el dedo.', 'Tú firmas aquí.', 'Si sale mal, **Borrar** y repetir.'], { tip: 'Después pulsa **Guardar plan**, al final.' }),
    figure('w-ipi-enviar', ['Mientras sea borrador puedes cambiarlo.', 'Cuando esté firmado, **Enviar a validar**. Lo revisa la docente.', '**Descargar PDF** para imprimirlo.']),
  ]),
  task('Apuntar una sesión del taller (cuaderno de campo)', 'Cada jueves. Menú **Cuaderno** → **Nuevo registro**.', [
    figure('w-cuaderno-1', ['Elige **Sesión de taller**.', 'El taller ya sale puesto.', 'Marca cada indicador: **Sí**, **A medias** o **No**.']),
    figure('w-cuaderno-2', ['Su autonomía de hoy, del 1 al 4. La escala está en la última página.', 'Los apoyos que usaste.']),
    figure('w-cuaderno-3', ['Cuenta qué hizo, qué apoyo le diste y cómo respondió.', 'Pulsa **Guardar en el cuaderno**.']),
  ]),
  task('Buscar empresas y apuntar cada contacto', 'Menú **Empresas**.', [
    figure('w-empresas', ['**Nueva empresa** para apuntar una empresa.', 'Filtra por estado: en espera, contactada, colabora…', 'Toca una empresa para ver su ficha.']),
    figure('w-bitacora', ['En **Puesto**, **Tareas** y **Ambiente** describes el puesto de trabajo.', 'En **Bitácora**, resume cada visita o llamada.', 'Fecha para volver a llamar: la docente verá el aviso.', 'Pulsa **Añadir a la bitácora**.']),
  ]),
])}

${part('Si eres la docente', '#1d4ed8', 'Organizar, revisar y evaluar', 'Desde el ordenador o la tablet. En el menú de la izquierda tienes todo; en el móvil, en **Más**.', [
  task('Ver cómo va todo: el cuadro de mando', '', [
    figure('a-panel', ['Cifras clave: planes validados, planes por revisar y empresas.', 'Avisos pendientes. Toca uno para ir directo.', 'Cómo va el plan de cada persona usuaria.']),
  ]),
  task('Validar un plan (IPI)', 'Cuando un binomio envía un plan, aparece en los avisos. Ábrelo en la pestaña **IPI y pacto**.', [
    figure('a-ipi', ['Si está bien, **Validar**.', 'Si hay que cambiar algo, **Devolver** y escribe qué.', '**Descargar PDF** para el expediente.']),
  ]),
  task('Dar de alta a una persona usuaria', 'Menú **Personas usuarias** → **Alta de persona usuaria**.', [
    figure('a-alta', ['Nombre de uso (por ejemplo, nombre e inicial).', 'Programa: IFC+21 o CFGB.', 'Su taller.'], { tip: 'Abajo, **Guardar ficha**. El resto de la ficha lo completa el binomio.' }),
  ]),
  `<div class="pair">${task('Formar un binomio', 'Menú **Binomios** → **Nuevo binomio**.', [figure('a-binomio', ['Nombre del binomio.', 'La persona usuaria.', 'Marca a las dos preparadoras.', '**Guardar binomio**.'])])}
   ${task('Crear cuentas de taller o de persona usuaria', 'Menú **Cuentas y roles** → **Nueva cuenta**.', [figure('a-cuenta', ['Rol: **Apoyo natural / Docente de taller** o **Persona usuaria**.', 'Su taller (o, si es persona usuaria, su ficha).', '**Crear cuenta**.'])])}</div>`,
  task('Evaluar el cuaderno de campo', 'Menú **Evaluación del cuaderno** → **Evaluar** en cada registro.', [
    figure('a-rubrica', ['Elige un nivel en cada uno de los cuatro criterios.', 'La nota sale sola.', '**Guardar evaluación**, o **Guardar y siguiente** para seguir.']),
  ]),
])}

${part('Si eres profesorado de taller o persona usuaria', '#b45309', 'Las vistas más sencillas', 'El profesorado de taller ve solo a las personas usuarias de su taller. La persona usuaria ve su plan en Lectura Fácil.', [
  task('Profesorado de taller (apoyo natural)', 'Entra por **Taller · Apoyo natural** y toca a la persona.', [
    figure('s-persona', ['Lo que necesita para trabajar en tu taller.', 'Botón de emergencia.']),
    figure('s-feedback', ['Elige la sesión (o deja «Valoración general»).', 'Escribe tu valoración técnica.', '**Enviar feedback**. Lo ven el binomio y la docente.']),
  ]),
  `<section class="task"><h3>Escala de autonomía del cuaderno</h3>
    <table class="scale"><thead><tr><th>Nivel</th><th>Qué significa</th><th>Lo que ve la persona usuaria</th></tr></thead><tbody>
      <tr><td class="stars">★<i>★★★</i></td><td><b>1</b> · En desarrollo: necesita apoyo total</td><td>Necesito ayuda</td></tr>
      <tr><td class="stars">★★<i>★★</i></td><td><b>2</b> · Apoyo puntual</td><td>Necesito un poco de ayuda</td></tr>
      <tr><td class="stars">★★★<i>★</i></td><td><b>3</b> · Autónomo/a con supervisión</td><td>Lo hago casi solo/a</td></tr>
      <tr><td class="stars">★★★★</td><td><b>4</b> · Plenamente autónomo/a</td><td>¡Lo hago solo/a!</td></tr>
    </tbody></table></section>`,
  task('Persona usuaria (Lectura Fácil)', 'Entra por **Persona usuaria**. Letra grande y frases cortas.', [
    figure('p-plan', ['Quién le ayuda.', 'Su próxima cita.', 'Sus objetivos y cómo van.']),
    figure('p-logros', ['Sus logros en el taller, con estrellas.', 'En **Ajustes**: alto contraste y Salir.']),
  ]),

])}

</div>
</body>
</html>`;

fs.writeFileSync(path.join(DIR, 'manual.html'), html);
console.log('manual.html generado');
