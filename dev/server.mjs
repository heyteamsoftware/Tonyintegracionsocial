// Servidor de desarrollo SIN PHP ni MySQL: sirve la web y simula la API con datos de ejemplo.
// Uso: node dev/server.mjs  →  http://localhost:5173/?as=worker  |  ?as=admin  |  ?as=guest
// Solo para revisar la interfaz; no se sube al hosting.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.env.PORT || 5173);
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json',
};

const pad = (n) => String(n).padStart(2, '0');
const day = (offset = 0) => { const x = new Date(); x.setDate(x.getDate() + offset); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
const stamp = (minutesAgo = 0) => { const x = new Date(Date.now() - minutesAgo * 60000); return `${day(0).slice(0, 0)}${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())} ${pad(x.getHours())}:${pad(x.getMinutes())}:${pad(x.getSeconds())}`; };
const weekStart = () => { const x = new Date(); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };

const admin = { id: 1, role: 'admin', name: 'Ana Martín', position: 'Profesorado IBR', employee_code: '', color: '#15803D' };
const workers = [
  { id: 2, name: 'Lucía Fernández', color: '#0E9384' }, { id: 3, name: 'Marta Ruiz', color: '#7C3AED' },
  { id: 4, name: 'Sara Gómez', color: '#C2410C' }, { id: 5, name: 'Paula Navarro', color: '#0369A1' },
  { id: 6, name: 'Irene Molina', color: '#15803D' }, { id: 7, name: 'Carmen Ortega', color: '#BE185D' },
];
const me = { id: 2, role: 'worker', name: 'Lucía Fernández', position: 'Preparador/a laboral', employee_code: 'IS-001', color: '#0E9384' };
const member = (id) => { const w = workers.find((x) => x.id === id); return { id: w.id, name: w.name, color: w.color }; };

const teams = [
  { id: 1, name: 'Binomio Azul', color: '#1463B3', client_id: 1, client_name: 'Álex R.', client_code: 'IFC-01', members: [member(2), member(3)], active: true, objectives_count: 2, avg_progress: 45 },
  { id: 2, name: 'Binomio Verde', color: '#0E9384', client_id: 2, client_name: 'Nerea C.', client_code: 'IFC-02', members: [member(4), member(5), member(6)], active: true, objectives_count: 2, avg_progress: 70 },
  { id: 3, name: 'Binomio Violeta', color: '#7C3AED', client_id: 3, client_name: 'Hugo B.', client_code: 'IFC-03', members: [member(7)], active: true, objectives_count: 0, avg_progress: null },
];
const clients = [
  {
    id: 1, code: 'IFC-01', name: 'Álex R.', birth_date: '2004-03-15', group_name: 'IFC+21 · 1.º', active: true,
    general_info: 'Joven de 22 años. Le gusta seguir una rutina estable y anticipar los cambios con antelación.\nParticipa con agrado en actividades de grupo pequeño.',
    communication: 'Lenguaje oral funcional con frases cortas. Comprende mejor las instrucciones con apoyo visual.', interests: 'Música, fútbol y el transporte.',
    support_needs: 'Apoyo intermitente en el uso del dinero y en desplazamientos por zonas nuevas.\nNecesita anticipación ante cambios de horario.',
    allergies: 'Frutos secos (reacción moderada).', medication: '', health_notes: '',
    emergency_contact: 'Familia (madre): 600 000 001\nTutor del grupo: 900 000 000',
    crisis_signs: 'Se tapa los oídos\nRepite preguntas sobre el horario', crisis_triggers: 'Ruidos fuertes\nCambios de planes sin avisar',
    crisis_protocol: 'Hablarle con calma y frases cortas\nAcompañarle a un espacio tranquilo\nOfrecerle sus auriculares\nAvisar al profesorado responsable',
    crisis_avoid: 'Gritar o hablarle varias personas a la vez\nTocarle sin avisar',
  },
  { id: 2, code: 'IFC-02', name: 'Nerea C.', birth_date: '2003-11-02', group_name: 'IFC+21 · 1.º', active: true, support_needs: 'Apoyo en habilidades sociales.', allergies: '', medication: 'Antiepiléptico por la mañana.' },
  { id: 3, code: 'IFC-03', name: 'Hugo B.', birth_date: '2005-06-21', group_name: 'IFC+21 · 2.º', active: true, support_needs: 'Apoyo extenso para iniciar interacciones.', allergies: '', medication: '' },
];
const ws = weekStart();
const objectives = [
  { id: 1, team_id: 1, area: 'autonomia', title: 'Trabajar el uso del dinero en compras sencillas', description: 'Paga en la cafetería con monedas y comprueba el cambio con ayuda.', week_start: ws, progress: 60, status: 'en_curso', updated_at: stamp(90), updated_by_name: 'Marta Ruiz' },
  { id: 2, team_id: 1, area: 'comunicacion', title: 'Fomentar el contacto visual durante la conversación', description: '', week_start: ws, progress: 30, status: 'en_curso', updated_at: stamp(1500), updated_by_name: 'Lucía Fernández' },
  { id: 3, team_id: 2, area: 'social', title: 'Respetar el turno de palabra en grupo', description: '', week_start: ws, progress: 100, status: 'conseguido', updated_at: stamp(300), updated_by_name: 'Sara Gómez' },
  { id: 4, team_id: 2, area: 'autonomia', title: 'Preparar una receta sencilla siguiendo pasos', description: '', week_start: ws, progress: 40, status: 'en_curso', updated_at: null, updated_by_name: null },
].map((o) => { const t = teams.find((x) => x.id === o.team_id); return { ...o, team_name: t.name, team_color: t.color, client_id: t.client_id, client_name: t.client_name }; });

const ev = (o, r, l, c, fb) => ({ objectivity: o, relevance: r, language: l, completeness: c, score: ((o + r + l + c) / 16) * 10, feedback: fb, evaluator_name: 'Ana Martín', evaluated_at: stamp(200) });
const mk = (id, uid, cid, date, type, ach, hl, desc, evaluation = null, minutes = 30) => {
  const w = workers.find((x) => x.id === uid); const c = clients.find((x) => x.id === cid); const t = teams.find((x) => x.client_id === cid);
  const TYPE_MAP = { conductual: 'acogida', autonomia: 'taller', ocio: 'taller', academico: 'bae' };
  const t2 = TYPE_MAP[type] || type;
  return {
    id, user_id: uid, user_name: w.name, user_color: w.color, client_id: cid, client_name: c.name, client_code: c.code, team_id: t.id, team_name: t.name, objective_id: cid === 1 ? 1 : null, objective_title: cid === 1 ? objectives[0].title : null, date, type: t2, duration_min: 45, description: desc, achievement: ach, highlighted: hl, has_image: false, created_at: stamp(minutes), updated_at: null, evaluation,
    workshop: t2 === 'taller' ? 'almacen' : '', autonomy: t2 === 'taller' ? Math.min(4, ach) : null,
    indicators: t2 === 'taller' ? { puntualidad: 'si', asistencia: 'si', uniforme_epis: ach > 2 ? 'si' : 'parcial', herramientas_orden: 'parcial' } : {},
    supports: t2 === 'taller' ? ['modelado', 'pictogramas_qr'] : [], feedback: id === 7 ? [{ id: 1, body: 'Muy bien con los EPIs; reforzar el orden del puesto.', author_name: 'Pepe Almacén', author_workshop: 'almacen', created_at: stamp(30) }] : [],
  };
};
const interventions = [
  mk(8, 4, 2, day(0), 'conductual', 2, true, 'Contexto: asamblea de la mañana. Nerea interrumpe varias veces y levanta la voz cuando se le pide esperar. Actuación: se utiliza la tarjeta visual de turno y se le ofrece un rol de ayudante. Respuesta: se calma tras dos minutos y participa. Propuesta: anticipar la dinámica antes de empezar.', null, 6),
  mk(7, 2, 1, day(0), 'autonomia', 3, false, 'Contexto: cafetería del centro a las 11:00. Actuación: apoyo verbal para que Álex seleccione las monedas necesarias para pagar un zumo (1,20 €). Respuesta: cuenta las monedas con ayuda de una plantilla visual y comprueba el cambio. Valoración: mejora respecto a la semana pasada.', null, 25),
  mk(6, 3, 1, day(-1), 'ocio', 4, false, 'Contexto: patio durante el recreo. Actuación: se propone un juego de pases con balón en pareja. Respuesta: Álex mantiene la actividad 15 minutos, respeta turnos y mira a su compañero al pasar.', ev(4, 4, 3, 3, 'Muy buena descripción de conductas observables. Añade una propuesta de mejora.'), 1500),
  mk(5, 5, 2, day(-1), 'academico', 3, false, 'Contexto: aula. Actuación: apoyo en la lectura de una receta con pictogramas. Respuesta: identifica 4 de 5 ingredientes.', ev(3, 3, 4, 2, 'Falta la valoración final.'), 1600),
  mk(4, 7, 3, day(-2), 'autonomia', 1, false, 'Contexto: salida al supermercado. Hugo no quiere entrar por la cantidad de gente. Se decide volver otro día a una hora con menos afluencia.', ev(2, 3, 2, 2, 'Describe con más detalle la actuación y la respuesta del usuario.'), 3000),
];
const incidents = [
  { id: 2, user_id: 4, user_name: 'Sara Gómez', user_color: '#C2410C', client_id: 2, client_name: 'Nerea C.', severity: 'alta', category: 'conducta', title: 'Episodio de desregulación en el pasillo', description: 'Nerea grita y golpea la pared tras un cambio de aula no anticipado. Se aplica el protocolo y se calma a los 5 minutos.', actions_taken: 'Espacio tranquilo, acompañamiento y aviso a la tutora.', occurred_at: stamp(40), status: 'abierta', resolution: null, created_at: stamp(35) },
  { id: 1, user_id: 2, user_name: 'Lucía Fernández', user_color: '#0E9384', client_id: 1, client_name: 'Álex R.', severity: 'baja', category: 'material', title: 'Auriculares de Álex rotos', description: 'Los auriculares que usa para regularse se han roto durante el recreo.', actions_taken: '', occurred_at: stamp(3000), status: 'cerrada', resolution: 'La familia traerá unos nuevos el lunes.', created_at: stamp(2990) },
];
const announcements = [
  { id: 3, title: 'Cambio en el protocolo de salidas', body: 'A partir del lunes, todas las salidas fuera del centro deberán comunicarse con 24 horas de antelación mediante una incidencia de tipo «Otra» indicando destino y horario.\n\nEl binomio deberá llevar siempre el teléfono de contacto del usuario.', category: 'protocolo', pinned: 1, created_at: stamp(120), updated_at: null, author_name: 'Ana Martín', read_at: null, read_count: 3 },
  { id: 2, title: 'Recordatorio: registro diario', body: 'Recordad registrar las intervenciones el mismo día.', category: 'recordatorio', pinned: 0, created_at: stamp(3000), updated_at: null, author_name: 'Ana Martín', read_at: stamp(2000), read_count: 6 },
];

let shift = { id: 50, user_id: 2, status: 'working', work_date: day(0), clock_in: stamp(150), clock_out: null, pauses_count: 1, paused_seconds: 900, current_pause_seconds: 0, worked_seconds: 150 * 60 - 900, note: '', closed_by_admin: false, stale: false };

function clock() {
  return { shift, today_seconds: shift ? shift.worked_seconds : 8 * 3600, week_seconds: 14 * 3600 + (shift ? shift.worked_seconds : 0), server_ts: Math.floor(Date.now() / 1000) };
}

const staff = workers.map((w, i) => {
  const status = ['working', 'working', 'paused', 'working', 'offline', 'offline'][i];
  const sh = status === 'offline' ? null : { ...shift, user_id: w.id, status, clock_in: stamp(100 + i * 20), worked_seconds: (100 + i * 20) * 60 - 600, current_pause_seconds: status === 'paused' ? 240 : 0 };
  return { id: w.id, name: w.name, color: w.color, teams: teams.filter((t) => t.members.some((m) => m.id === w.id)).map((t) => t.name), status, shift: sh, today_seconds: sh ? sh.worked_seconds : (i === 4 ? 3 * 3600 : 0), online: status !== 'offline', last_seen_at: status === 'offline' ? stamp(600 * i) : stamp(1) };
});

const routes = {
  'auth.me': (role) => ({ user: role === 'admin' ? admin : role === 'worker' ? me : null, csrf: 'x'.repeat(40), server_ts: 0 }),
  'auth.roster': () => ({
    admins: [{ id: admin.id, name: admin.name, color: admin.color }],
    groups: teams.map((t) => ({ id: t.id, name: t.name, color: t.color, members: t.members })),
    workers: workers.map((w, i) => ({ id: w.id, name: w.name, color: w.color, position: 'Preparador/a laboral' })),
  }),
  'auth.enter': (_, q, b) => ({ user: Number(b.user_id) === 1 ? admin : me, csrf: 'x'.repeat(40) }),
  'auth.logout': () => ({ user: null }),
  'auth.switch': (role) => ({ user: role === 'admin' ? admin : me }),
  'auth.leave': () => ({ user: null }),
  'visits.ping': () => ({ count: 42 }),
  'worker.home': () => ({ clock: clock(), teams: [{ ...teams[0], has_allergies: true, has_medication: false, group_name: 'IFC+21 · 1.º' }], objectives: objectives.filter((o) => o.team_id === 1), announcement: announcements[0], unread: 1, stats: { today_interventions: 1, week_interventions: 4, evaluated: 3, avg_score: 7.81, open_incidents: 0 }, week_start: ws }),
  'shifts.status': () => clock(),
  'shifts.action': (_, q, b) => {
    const now = stamp(0);
    if (b.action === 'in') shift = { id: 51, user_id: 2, status: 'working', work_date: day(0), clock_in: now, clock_out: null, pauses_count: 0, paused_seconds: 0, current_pause_seconds: 0, worked_seconds: 0, stale: false };
    if (b.action === 'pause') shift = { ...shift, status: 'paused', pauses_count: shift.pauses_count + 1 };
    if (b.action === 'resume') shift = { ...shift, status: 'working' };
    if (b.action === 'out') shift = null;
    return clock();
  },
  'shifts.mine': () => ({ shifts: [{ ...shift }, { ...shift, id: 49, status: 'closed', work_date: day(-1), clock_in: `${day(-1)} 08:31:00`, clock_out: `${day(-1)} 14:02:00`, worked_seconds: 5 * 3600 + 1200 }], totals: [{ user_id: 2, worked_seconds: 9 * 3600, shifts: 2, days: 2, paused_seconds: 1800 }] }),
  'shifts.list': () => ({ from: day(0), to: day(0), shifts: staff.filter((s) => s.shift).map((s) => ({ ...s.shift, id: s.id + 100, user_name: s.name, user_color: s.color })), totals: staff.filter((s) => s.shift).map((s) => ({ user_id: s.id, user_name: s.name, user_color: s.color, shifts: 1, days: 1, worked_seconds: s.shift.worked_seconds, paused_seconds: 600, open: 1 })) }),
  'clients.list': (role) => clients.filter((c) => role === 'admin' || c.id === 1).map((c) => ({ id: c.id, code: c.code, name: c.name, birth_date: c.birth_date, group_name: c.group_name, active: true, has_allergies: !!c.allergies, has_medication: !!c.medication, support_summary: c.support_needs, teams: teams.filter((t) => t.client_id === c.id) })),
  'clients.get': (_, q) => { const c = clients.find((x) => x.id === Number(q.id)) || clients[0]; return { ...c, teams: teams.filter((t) => t.client_id === c.id), objectives: objectives.filter((o) => o.client_id === c.id), recent: interventions.filter((i) => i.client_id === c.id).map((i) => ({ ...i, excerpt: i.description })) }; },
  'teams.list': () => teams,
  'users.list': () => [{ ...admin, active: true, teams: [], last_seen_at: stamp(0) }, ...workers.map((w, i) => ({ ...w, role: 'worker', position: 'Preparador/a laboral', employee_code: `IS-00${i + 1}`, active: true, last_seen_at: i === 5 ? null : stamp(i * 50), teams: teams.filter((t) => t.members.some((m) => m.id === w.id)) }))],
  'objectives.list': (role) => ({ week_start: ws, objectives: role === 'admin' ? objectives : objectives.filter((o) => o.team_id === 1) }),
  'objectives.logs': () => [{ id: 1, progress: 60, status: 'en_curso', note: 'Ya reconoce las monedas de 1 y 2 euros.', created_at: stamp(90), user_name: 'Marta Ruiz', user_color: '#7C3AED' }],
  'objectives.progress': (_, q, b) => ({ ...objectives.find((o) => o.id === Number(b.id)), progress: Number(b.progress) }),
  'announcements.list': (role) => ({ items: announcements, unread: role === 'admin' ? 0 : 1, workers_total: 6 }),
  'announcements.read': () => ({ unread: 0 }),
  'announcements.readers': () => workers.map((w, i) => ({ ...w, read_at: i < 3 ? stamp(i * 10) : null })),
  'interventions.list': (role, q) => {
    let items = role === 'admin' ? interventions : interventions.filter((i) => i.user_id === 2 || i.client_id === 1);
    if (q.eval === 'pending') items = items.filter((i) => !i.evaluation);
    if (q.eval === 'done') items = items.filter((i) => i.evaluation);
    if (q.type) items = items.filter((i) => i.type === q.type);
    return { items, has_more: false, next_cursor: null };
  },
  'interventions.get': (_, q) => interventions.find((i) => i.id === Number(q.id)) || interventions[0],
  'incidents.list': () => incidents,
  'admin.live': () => ({
    server_ts: 0,
    kpis: { workers_total: 6, working: 3, paused: 1, online: 4, seconds_today: staff.reduce((s, x) => s + x.today_seconds, 0), interventions_today: 2, pending_evaluation: 2, open_incidents: 1, highlighted_week: 1 },
    staff, feed: interventions, incidents: incidents.filter((i) => i.status !== 'cerrada'),
    teams: teams.map((t) => ({ id: t.id, name: t.name, color: t.color, client_name: t.client_name, objectives: t.objectives_count, avg_progress: t.avg_progress || 0, achieved: t.id === 2 ? 1 : 0 })),
    activity: [{ id: 1, progress: 60, status: 'en_curso', note: 'Ya reconoce las monedas.', created_at: stamp(90), user_name: 'Marta Ruiz', title: objectives[0].title, team_name: 'Binomio Azul' }],
  }),
  'admin.report': () => ({ from: day(-11), to: day(0), generated_at: stamp(0), summary: workers.map((w, i) => ({ id: w.id, name: w.name, employee_code: `IS-00${i + 1}`, worked_seconds: 30 * 3600 - i * 3000, shifts: 8, days: 8, interventions: 10 - i, highlighted: i % 2, avg_achievement: 2.8, evaluated: 6 - i, avg_score: 7.4 - i * 0.3, incidents: i % 3, objective_updates: 5, by_type: { ocio: 2, autonomia: 4, academico: 2, conductual: 1 } })), detail: null }),
};

// --- Agencia ALMA-Talent ----------------------------------------------------
clients.forEach((c, i) => Object.assign(c, { program: i === 2 ? 'CFGB' : 'IFC+21', workshop: ['almacen', 'restaurante', 'carpinteria'][i] }));
clients[0].profile = {
  personal: { full_name: 'Álex Rodríguez Pérez', nif: '00000000T', phone: '600 000 002', civil_status: 'soltero', dependents: 'Ninguna' },
  emergency: { contact_name: 'Rosa Pérez', contact_relation: 'Madre', contact_phone: '600 000 001' },
  health: { certificate: 'si', degree: '45', types: ['intelectual'], job_impact: 'Necesita instrucciones de un paso y anticipación de cambios.', saac: 'Pictogramas ARASAAC en el puesto.' },
  benefits: { items: [{ type: 'Pensión no contributiva', amount: '520', frequency: 'mensual' }] },
  education: { basic: ['fpb'], complementary: ['manipulador'] },
  work: { items: [{ company: 'Supermercado del barrio', tasks: 'Reposición', start: '2024-03-01', end: '2024-06-30', reason: 'Fin de contrato' }] },
  hobbies: { hobbies: 'Fútbol, música y autobuses.' },
};
const ipis = {
  1: {
    exists: true, status: 'enviado', review_note: null, client_name: 'Álex R.',
    pact: { start_date: day(-20), next_appointment: day(3), preparer: 'Lucía Fernández, Marta Ruiz', candidate: 'Álex R.', eca: 'si', more_info: 'no', consent: ['educativos'] },
    phases: [{ status: 'conseguido' }, { status: 'conseguido' }, { status: 'en_curso', due_date: day(20) }, {}, {}],
    signature_user: '', signature_prep: '', signed_at: null, phases_done: 2, next_appointment: day(3), submitted_at: stamp(300), validated_at: null, validated_by_name: null, preparers: ['Lucía Fernández', 'Marta Ruiz'],
  },
};
const interviews = { 1: { status: 'completa', data: { availability: { schedule: ['intensiva_m'], start: 'inmediata', geo: 'municipio' }, competencies: { bae: { score: 2, note: 'Necesita apoyo para enviar CV.' }, coping: { score: 3, note: '' } }, bae: { means: { cv: { used: 'si', result: '1 entrevista' }, sepe: { used: 'no' } }, time: '4 meses' } }, updated_at: stamp(500), updated_by_name: 'Lucía Fernández' } };
const plans = {
  1: {
    client_id: 1, exists: true, updated_at: stamp(300), updated_by_name: 'Lucía Fernández',
    data: {
      employability: { level: 'medio_bajo', strengths: 'Puntual, constante y con buena disposición en el taller de almacén.', difficulties: 'Le cuestan los cambios de rutina y desplazarse solo a zonas nuevas.', justification: 'Tiene hábitos laborales básicos, pero necesita apoyo para la búsqueda de empleo y la movilidad.' },
      objectives: [
        { id: 'o1', text: 'Elaborar su currículum adaptado con apoyo visual antes de febrero.', indicator: 'CV impreso y en el correo' },
        { id: 'o2', text: 'Ir solo en guagua del centro a La Isleta.', indicator: 'Tres trayectos sin ayuda' },
        { id: 'o3', text: 'Hacer prácticas FEOE en una empresa de logística.', indicator: 'Convenio firmado' },
      ],
      activities: [
        { id: 'a1', type: 'prep', name: 'Taller de currículum con pictogramas', objectives: ['o1'], steps: '1. Repasar con Álex su experiencia y aficiones.\n2. Elegir una plantilla con pictogramas.\n3. Redactar cada apartado juntos.\n4. Revisarlo con su familia.', place: 'Aula de informática', resources: 'Binomio, ordenador, impresora y plantilla de CV adaptado.', timing: 'Jueves de enero, 1 h', results: 'Álex tiene un CV que entiende y sabe explicar.' },
        { id: 'a2', type: 'ext', entity: 'Servicio Canario de Empleo', contact: 'Orientadora de la oficina de La Isleta', name: 'Inscripción como demandante de empleo', objectives: ['o3'], steps: '1. Pedir cita previa.\n2. Acompañarle a la oficina.\n3. Recoger el documento de inscripción.', place: 'Oficina del SCE de La Isleta', resources: 'Binomio, DNI y CV impreso.', timing: 'Febrero', results: 'Inscrito y con una orientadora de referencia.' },
      ],
    },
  },
};
let referrals = [{ id: 1, client_id: 1, origin_center: 'Agencia Simulada ALMA-Talent', technician: 'Lucía Fernández', target_center: 'Servicio Canario de Empleo', contact: 'Oficina Isleta', reason: 'Inscripción como demandante y orientación.', review_date: day(-1), status: 'abierta', author_name: 'Lucía Fernández', created_at: stamp(4000) }];
const companies = [
  { id: 1, trade_name: 'Hotel Puerto Isleta', legal_name: 'Puerto Isleta SL', cif: 'B00000000', address: 'C/ La Naval 1', postal_code: '35008', phone: '928 000 000', email: 'rrhh@example.com', web: '', sector: 'Hostelería', entity_type: 'ordinaria', employees: 40, manager: 'Carmen D.', status: 'propuesta', status_note: '', prospector_id: 2, prospector_name: 'Lucía Fernández', job: { position: 'Ayudante de cocina', physical: '2-4', pace: 'alta', interaction: 'media' }, tasks: { central: [{ time: '08:00', task: 'Recepción de mercancía', support: 'Pictogramas' }] }, env: { noise: '3', light: '1' }, contacts: [{ id: 1, contact_date: day(-5), kind: 'visita', summary: 'Presentación de la agencia a la jefa de cocina.', agreements: 'Enviar dossier.', follow_up_date: day(-1), author_id: 2, author_name: 'Lucía Fernández', created_at: stamp(7000) }], contacts_count: 1, last_contact: day(-5), follow_up_date: day(-1) },
  { id: 2, trade_name: 'Carpintería Atlántico', legal_name: '', cif: '', address: '', postal_code: '35009', phone: '', email: '', web: '', sector: 'Madera', entity_type: 'cee', employees: 12, manager: '', status: 'colabora', status_note: 'Prácticas FEOE', prospector_id: 3, prospector_name: 'Marta Ruiz', job: {}, tasks: {}, env: {}, contacts: [], contacts_count: 0, last_contact: null, follow_up_date: null },
];
const supportUser = { id: 20, role: 'support', name: 'Pepe Almacén', position: 'Docente de taller', employee_code: '', color: '#A16207', workshop: 'almacen' };
const personUser = { id: 21, role: 'user', name: 'Álex R.', position: 'Persona usuaria', employee_code: '', color: '#0B7A6E', client_id: 1 };
const whoAmI = (role) => ({ admin, worker: me, support: supportUser, user: personUser }[role] || null);

Object.assign(routes, {
  'auth.me': (role) => ({ user: whoAmI(role), csrf: 'x'.repeat(40), gate: role === 'gate', server_ts: 0 }),
  'auth.roster': () => ({
    admins: [{ id: admin.id, name: admin.name, color: admin.color }],
    groups: teams.map((t) => ({ id: t.id, name: t.name, color: t.color, members: t.members })),
    workers: workers.map((w) => ({ id: w.id, name: w.name, color: w.color, position: 'Preparador/a laboral' })),
    supports: [{ id: supportUser.id, name: supportUser.name, color: supportUser.color, workshop: 'almacen' }],
    persons: [{ id: personUser.id, name: personUser.name, color: personUser.color }],
  }),
  'clients.list': (role) => clients.filter((c) => role === 'admin' || c.id === 1).map((c) => ({ id: c.id, code: c.code, name: c.name, birth_date: c.birth_date, group_name: c.group_name, program: c.program, workshop: c.workshop, active: true, has_allergies: !!c.allergies, has_medication: !!c.medication, support_summary: c.support_needs, ipi_status: ipis[c.id]?.status || null, phases_done: ipis[c.id]?.phases_done || 0, interview_status: interviews[c.id]?.status || null, teams: teams.filter((t) => t.client_id === c.id) })),
  'clients.get': (_, q) => { const c = clients.find((x) => x.id === Number(q.id)) || clients[0]; return { ...c, profile: c.profile || {}, ipi_status: ipis[c.id]?.status || null, interview_status: interviews[c.id]?.status || null, teams: teams.filter((t) => t.client_id === c.id), objectives: objectives.filter((o) => o.client_id === c.id), recent: interventions.filter((i) => i.client_id === c.id).map((i) => ({ ...i, excerpt: i.description })) }; },
  'interviews.get': (_, q) => ({ client_id: Number(q.client_id), status: null, data: {}, ...(interviews[q.client_id] || {}) }),
  'interviews.save': (_, q, b) => { interviews[b.client_id] = { status: b.status, data: b.data, updated_at: stamp(0), updated_by_name: me.name }; return { client_id: b.client_id, ...interviews[b.client_id] }; },
  'ipi.get': (_, q) => ipis[q.client_id] || { client_id: Number(q.client_id), exists: false, status: 'borrador', pact: {}, phases: [], signature_user: '', signature_prep: '', preparers: ['Lucía Fernández'] },
  'ipi.save': (_, q, b) => { const prev = ipis[b.client_id] || { preparers: ['Lucía Fernández'] }; ipis[b.client_id] = { ...prev, exists: true, status: prev.status === 'devuelto' ? 'borrador' : (prev.status || 'borrador'), pact: b.pact, phases: b.phases, signature_user: b.signature_user, signature_prep: b.signature_prep, signed_at: b.signature_user && b.signature_prep ? stamp(0) : null, phases_done: b.phases.filter((p) => p.status === 'conseguido').length }; return ipis[b.client_id]; },
  'ipi.submit': (_, q, b) => Object.assign(ipis[b.client_id], { status: 'enviado', submitted_at: stamp(0) }),
  'ipi.review': (_, q, b) => Object.assign(ipis[b.client_id], { status: b.decision === 'validar' ? 'validado' : 'devuelto', review_note: b.note, validated_at: stamp(0), validated_by_name: admin.name }),
  'plan.get': (_, q) => plans[q.client_id] || { client_id: Number(q.client_id), exists: false, data: {} },
  'plan.save': (_, q, b) => { plans[b.client_id] = { client_id: b.client_id, exists: true, data: b.data, updated_at: stamp(0), updated_by_name: me.name }; return plans[b.client_id]; },
  'referrals.list': () => referrals,
  'referrals.save': (_, q, b) => { if (b.id) referrals = referrals.map((r) => (r.id === b.id ? { ...r, ...b } : r)); else referrals = [{ ...b, id: Date.now(), author_name: me.name, created_at: stamp(0) }, ...referrals]; return referrals; },
  'referrals.delete': (_, q, b) => { referrals = referrals.filter((r) => r.id !== b.id); return referrals; },
  'feedback.list': () => [{ id: 1, intervention_id: 7, body: 'Muy bien con los EPIs; reforzar el orden del puesto.', author_name: 'Pepe Almacén', author_workshop: 'almacen', created_at: stamp(30) }, { id: 2, intervention_id: null, body: 'Se integra bien con el equipo del almacén.', author_name: 'Pepe Almacén', author_workshop: 'almacen', created_at: stamp(3000) }],
  'feedback.add': () => routes['feedback.list'](),
  'companies.list': () => companies,
  'companies.get': (_, q) => companies.find((c) => c.id === Number(q.id)) || companies[0],
  'companies.save': (_, q, b) => { const c = companies.find((x) => x.id === b.id); if (c) { Object.assign(c, b); return c; } const n = { ...b, id: companies.length + 1, contacts: [], job: {}, tasks: {}, env: {} }; companies.push(n); return n; },
  'companies.contact': (_, q, b) => { const c = companies.find((x) => x.id === b.company_id); c.contacts.unshift({ ...b, id: Date.now(), author_id: me.id, author_name: me.name }); return c; },
  'admin.agency': () => ({
    kpis: { clients: 3, ipi_validated: 1, ipi_pct: 33, ipi_pending: 1, companies: 2, companies_contacted: 2, companies_collab: 1 },
    clients: clients.map((c) => ({ id: c.id, name: c.name, code: c.code, program: c.program, workshop: c.workshop, ipi_status: ipis[c.id]?.status || null, phases_done: ipis[c.id]?.phases_done || 0 })),
    alerts: [
      { kind: 'company', level: 'red', text: 'Seguimiento pendiente con Hotel Puerto Isleta', href: '#/empresas/1' },
      { kind: 'referral', level: 'red', text: 'Revisar la derivación de Álex R. a Servicio Canario de Empleo', href: '#/usuarios/1?tab=derivaciones' },
      { kind: 'ipi', level: 'amber', text: 'Plan de acción de Álex R. pendiente de validar', href: '#/usuarios/1?tab=ipi' },
      { kind: 'interview', level: 'gray', text: 'Falta completar la entrevista diagnóstica de Nerea C.', href: '#/usuarios/2?tab=entrevista' },
    ],
  }),
  'support.clients': () => [{ ...clients[0], job_impact: clients[0].profile.health.job_impact, technical_aids: '', saac: clients[0].profile.health.saac, preparers: ['Lucía Fernández', 'Marta Ruiz'], last_autonomy: 3 }],
  'support.client': () => ({ ...clients[0], job_impact: clients[0].profile.health.job_impact, technical_aids: '', saac: clients[0].profile.health.saac, preparers: ['Lucía Fernández', 'Marta Ruiz'], last_autonomy: 3, entries: interventions.filter((i) => i.client_id === 1).map((i) => ({ ...i, evaluation: null })) }),
  'me.summary': () => ({
    linked: true, name: 'Álex R.', program: 'IFC+21', workshop: 'almacen', hobbies: 'Fútbol',
    preparers: [{ id: 2, name: 'Lucía Fernández', color: '#0E9384' }, { id: 3, name: 'Marta Ruiz', color: '#7C3AED' }],
    next_appointment: day(3), plan_status: 'enviado',
    objectives: [{ n: 1, objective: 'Conocer a mi preparadora y firmar mi plan.', status: 'conseguido' }, { n: 2, objective: 'Saber qué se me da bien en el taller.', status: 'conseguido' }, { n: 3, objective: 'Hacer mi currículum.', status: 'en_curso' }, { n: 4, objective: 'Visitar una empresa.', status: 'pendiente' }],
    sessions: [{ date: day(0), workshop: 'almacen', autonomy: 3 }, { date: day(-7), workshop: 'almacen', autonomy: 2 }],
  }),
});
routes['users.list'] = () => [{ ...admin, active: true, teams: [], last_seen_at: stamp(0) }, ...workers.map((w, i) => ({ ...w, role: 'worker', position: 'Preparador/a laboral', employee_code: `IS-00${i + 1}`, active: true, last_seen_at: i === 5 ? null : stamp(i * 50), teams: teams.filter((t) => t.members.some((m) => m.id === w.id)) })), { ...supportUser, active: true, teams: [] }, { ...personUser, client_name: 'Álex R.', active: true, teams: [] }];
{ const base = routes['users.list']; routes['users.list'] = () => base().map((u, i) => ({ ...u, has_pin: i !== 4, locked: i === 3 })); }
const fakePin = () => String(1000 + Math.floor(Math.random() * 9000));
routes['users.pin'] = (_, q, b) => { const u = routes['users.list']().find((x) => x.id === Number(b.id)) || admin; return { id: u.id, name: u.name, role: u.role, pin: fakePin() }; };
routes['users.pins'] = (_, q, b) => routes['users.list']().filter((u) => b.scope === 'all' ? u.id !== admin.id : !u.has_pin).map((u) => ({ id: u.id, name: u.name, role: u.role, pin: fakePin() }));
routes['users.access_log'] = () => workers.slice(0, 6).flatMap((w, i) => [{ id: i * 2 + 1, user_id: w.id, name: w.name, role: 'worker', ok: 1, ip: `10.0.0.${20 + i}`, note: '', created_at: stamp(i * 30) }, ...(i === 2 ? [{ id: 99, user_id: admin.id, name: admin.name, role: 'admin', ok: 0, ip: '10.0.0.77', note: 'Código incorrecto', created_at: stamp(i * 30 + 5) }] : [])]);
{ const enter = routes['auth.enter']; routes['auth.enter'] = (r, q, b) => { if (String(b.pin) === '1111') { const e = new Error('Código incorrecto. Te quedan 4 intentos.'); e.status = 403; throw e; } return enter(r, q, b); }; }

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const cookieRole = /mockrole=(\w+)/.exec(req.headers.cookie || '')?.[1] || 'worker';
  if (url.pathname.endsWith('/api/index.php')) {
    let body = '';
    for await (const chunk of req) body += chunk;
    let parsed = {};
    try { parsed = JSON.parse(body || '{}'); } catch { parsed = {}; }
    const route = url.searchParams.get('r');
    const handler = routes[route];
    let data;
    try { data = handler ? handler(cookieRole, Object.fromEntries(url.searchParams), parsed) : (req.method === 'POST' ? { id: 1, ids: [1], copied: 0 } : []); } catch (e) {
      res.writeHead(e.status || 500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: e.message }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, data }));
    return;
  }
  const headers = {};
  if (url.searchParams.has('as')) headers['Set-Cookie'] = `mockrole=${url.searchParams.get('as')}; Path=/`;
  const path = normalize(join(ROOT, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)));
  if (!path.startsWith(normalize(ROOT))) { res.writeHead(403); res.end(); return; }
  try {
    const file = await readFile(path);
    res.writeHead(200, { ...headers, 'Content-Type': MIME[extname(path)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(file);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
}).listen(PORT, () => console.log(`Mock en http://localhost:${PORT}/?as=worker (o ?as=admin, ?as=support, ?as=user, ?as=guest)`));
