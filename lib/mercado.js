const U = require('./utils');
const E = require('./economy');

// Cada grupo registrado es una empresa: su precio sube o baja con sus integrantes y su actividad.
// Sus acciones se compran desde cualquier grupo con economía activa; el dinero sale de la cartera de ese grupo.
const ARCHIVO = 'mercado.json';
const CICLO_MS = 30 * 60 * 1000;
const TICK_MS = 60 * 1000;
const COMISION = 0.05;
const VENTA_ESPERA_MS = 5 * 60 * 1000;
const TOTAL_ACCIONES = 1000000;
// Un grupo abierto 3 h al día tiene 6 ciclos activos: el 100 % se libera en ~6 meses (180 días)
const CICLOS_ACTIVOS_POR_DIA = 6;
const EMISION_POR_CICLO = Math.round(TOTAL_ACCIONES / (180 * CICLOS_ACTIVOS_POR_DIA));
const STOCK_MAX = EMISION_POR_CICLO * CICLOS_ACTIVOS_POR_DIA * 7;
const MONEDAS_POR_INTEGRANTE = 500000;
// Sesgo por actividad: la media móvil de mensajes por ciclo frente a una referencia fija (un grupo normal)
const REF_ACTIVIDAD = 20;
const SENSIBILIDAD_ACTIVIDAD = 2;
const SESGO_MAX = 3;
const PESO_MEDIA = 0.3;
const RESTRUCTURA_CICLOS = 3;
const SPLIT_DESDE = 2500;
const MAX_ORDENES = 5;
const MAX_HISTORIAL = 5;
const MAX_PRECIOS = 24;
const NO_EMPRESA = 'No existe esa empresa. Mira la lista con *!empresa list*.';
// Cierre diario (hora de Colombia): se pagan los dividendos
const CIERRE_MINUTO = 23 * 60 + 55;
// Empresas reales: monedas por cada dólar del precio de Yahoo Finance
const FACTOR_REAL = 1;
// Acciones reales que siempre existen en el mercado (se crean al arrancar si faltan)
const REALES_INICIALES = [['Google', 'GOOGL'], ['Amazon', 'AMZN'], ['Microsoft', 'MSFT'], ['Apple', 'AAPL'], ['Tesla', 'TSLA']];
// Empresas ficticias: 'paseo' (precio aleatorio que vuelve a su base) o 'saori' (caída, tramo lateral y boom)
const FICTICIAS_INICIALES = [
  { nombre: 'MisterBeast', base: 300, guion: 'paseo' },
  { nombre: 'SaoriINC', base: 100, guion: 'saori' },
];

const round2 = n => Math.round(n * 100) / 100;
// Dividendo de la empresa: entre 1 % y 3 % del precio por acción al cierre
const dividendoAzar = () => Math.round(1 + Math.random() * 2) / 100;
// Hora de Colombia (UTC-5 sin horario de verano)
function horaBogota(ms = Date.now()) {
  const d = new Date(ms - 5 * 60 * 60 * 1000);
  return { fecha: d.toISOString().slice(0, 10), minutos: d.getUTCHours() * 60 + d.getUTCMinutes() };
}
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const redondear1 = n => Math.round(n * 10) / 10;
const porcentaje = (de, a) => (a - de) / de * 100;
const flecha = pct => (pct > 0 ? `▲ +${pct}%` : pct < 0 ? `▼ ${pct}%` : '• 0%');
const aviso = (groupJid, texto, mentions = []) => ({ groupJid, texto, mentions });
const norm = s => U.normalizeText(s || '').replace(/[^a-z0-9]/g, '');

const nuevoEstado = () => ({ empresas: {}, portafolios: {}, modoTest: {}, cicloUltimo: Date.now(), cierreFecha: null });

let datos = null;
function estado() {
  if (!datos) {
    datos = U.loadJSON(ARCHIVO, null) || nuevoEstado();
    // Versión anterior (mercado por grupo con catálogo fijo): se guarda copia y se empieza de cero
    if (datos.grupos) {
      U.saveJSON('mercado.viejo.json', datos);
      datos = nuevoEstado();
      U.saveJSON(ARCHIVO, datos);
    }
    // Empresas creadas antes de los dividendos
    for (const emp of Object.values(datos.empresas)) emp.dividendo ??= dividendoAzar();
  }
  return datos;
}
const guardar = () => U.saveJSON(ARCHIVO, estado());
const empresas = () => estado().empresas;
const empresaDe = clave => empresas()[clave] || null;

function empresaDeGrupo(grupoJid) {
  const clave = Object.keys(empresas()).find(k => empresas()[k].grupoJid === grupoJid);
  return clave ? empresas()[clave] : null;
}

// Acepta la clave (cyber) o el nombre (CyberCorp), sin importar mayúsculas, espacios ni acentos
function claveDe(texto) {
  const t = norm(texto);
  if (!t) return null;
  return Object.keys(empresas()).find(k => k === t || norm(empresas()[k].nombre) === t) || null;
}

const baseDe = miembros => round2(miembros * MONEDAS_POR_INTEGRANTE / TOTAL_ACCIONES);

function nuevaEmpresa(grupoJid, nombre, miembros) {
  const base = baseDe(miembros);
  const inicial = EMISION_POR_CICLO * CICLOS_ACTIVOS_POR_DIA;
  return {
    grupoJid, nombre, activa: true, miembros, base, baseMiembros: miembros, dividendo: dividendoAzar(),
    precio: base, piso: round2(base * 0.2), techo: round2(base * 6), historial: [base],
    cambio: 0, cierreAnterior: base, enPiso: 0, actividad: { acumulada: 0, media: 0 },
    emitidas: inicial, stock: inicial, completa: false,
  };
}

// Registra el grupo como empresa. Funciona aunque la economía esté apagada.
// Registra el grupo como empresa con una clave corta (ej: PClub). Funciona aunque la economía esté apagada.
async function registrar(sock, grupoJid, nombreCorto) {
  const previa = Object.keys(empresas()).find(k => empresas()[k].grupoJid === grupoJid);
  const existente = previa ? empresas()[previa] : null;
  if (existente) {
    if (existente.activa) return { clave: previa, nombre: existente.nombre, yaRegistrado: true };
    existente.activa = true;
    guardar();
    return { clave: previa, nombre: existente.nombre, reactivada: true };
  }
  const nombre = String(nombreCorto || '').trim().slice(0, 20);
  const clave = norm(nombre);
  if (!clave) return { error: 'Elige una clave corta para el grupo. Ej: *!empresa add PClub*' };
  if (empresas()[clave]) return { error: `La clave *${clave}* ya es de otra empresa. Elige otra.` };
  const meta = await sock.groupMetadata(grupoJid).catch(() => null);
  if (!meta?.participants) return { error: 'No pude leer los datos del grupo. Inténtalo de nuevo.' };
  empresas()[clave] = nuevaEmpresa(grupoJid, nombre, meta.participants.length);
  guardar();
  return { clave, nombre, nueva: true };
}

// Deja de cotizar el grupo como empresa. Sus acciones siguen siendo vendibles.
function desregistrar(grupoJid) {
  const emp = empresaDeGrupo(grupoJid);
  if (!emp?.activa) return null;
  emp.activa = false;
  guardar();
  return emp.nombre;
}

// Integrantes del grupo: el valor base sube o baja con ellos
async function refrescarMiembros(sock, grupoJid) {
  const emp = empresaDeGrupo(grupoJid);
  if (!emp) return;
  const meta = await sock.groupMetadata(grupoJid).catch(() => null);
  if (meta?.participants) emp.miembros = meta.participants.length;
}

// Cada mensaje del grupo cuenta como actividad de su empresa, con la economía encendida o apagada
function registrarActividad(grupoJid) {
  const emp = empresaDeGrupo(grupoJid);
  if (emp?.activa) emp.actividad.acumulada += 1;
}

function portafolio(jid) {
  const num = U.userNum(jid);
  const todos = estado().portafolios;
  return todos[num] || (todos[num] = { jid, posiciones: {}, historial: [], ordenes: [], siguienteOrden: 1, realizado: 0 });
}

function anotar(p, entrada) {
  p.historial.unshift({ ...entrada, fecha: Date.now() });
  p.historial.splice(MAX_HISTORIAL);
}

const modoTest = jid => !!estado().modoTest[U.userNum(jid)];

function setModoTest(jid, on) {
  const num = U.userNum(jid);
  if (on) estado().modoTest[num] = true;
  else delete estado().modoTest[num];
  guardar();
}

// Variación de un ciclo: ±2–8 %
function variacionAzar() {
  const signo = Math.random() < 0.5 ? -1 : 1;
  return signo * (2 + Math.random() * 6);
}

// Sesgo del ciclo según la media móvil de actividad frente a la referencia: los grupos activos suben, los apagados bajan
function calcularSesgo(actividad) {
  const { acumulada, media } = actividad;
  actividad.media = media === 0 ? acumulada : media * (1 - PESO_MEDIA) + acumulada * PESO_MEDIA;
  actividad.acumulada = 0;
  return clamp((actividad.media / REF_ACTIVIDAD - 1) * SENSIBILIDAD_ACTIVIDAD, -SESGO_MAX, SESGO_MAX);
}

function nivelActividad({ media }) {
  const r = media / REF_ACTIVIDAD;
  const nivel = r >= 1.2 ? '🔥 alta' : r <= 0.8 ? '💤 baja' : '• normal';
  return `${nivel} (~${Math.round(media)} mensajes por ciclo)`;
}

function comprar(g, jid, entrada, n) {
  const clave = claveDe(entrada);
  if (!clave) return { error: NO_EMPRESA };
  const emp = empresaDe(clave);
  if (!emp.activa) return { error: `*${emp.nombre}* no cotiza ahora mismo.` };
  if (n > emp.stock) return { error: `Solo quedan *${emp.stock}* acciones de ${emp.nombre} en el mercado.` };
  const total = Math.ceil(n * emp.precio);
  const saldo = E.perfil(g, jid).saldo;
  if (saldo < total) return { error: `Necesitas *${total}* monedas en la cartera para comprar ${n}. Tienes ${saldo}.` };
  E.cobrar(g, jid, -total);
  const p = portafolio(jid);
  const pos = p.posiciones[clave] || { cantidad: 0, costo: 0, ultimaCompra: 0 };
  pos.costo = (pos.cantidad * pos.costo + total) / (pos.cantidad + n);
  pos.cantidad += n;
  pos.ultimaCompra = Date.now();
  p.posiciones[clave] = pos;
  emp.stock -= n;
  emp.actividad.acumulada += 1;
  anotar(p, { tipo: 'compra', clave, n, precio: emp.precio, total });
  guardar();
  return { nombre: emp.nombre, n, precio: emp.precio, total };
}

// Compra por dinero: calcula cuántas acciones alcanzan con ese monto al precio actual
function comprarPorMonto(g, jid, entrada, monto) {
  const clave = claveDe(entrada);
  if (!clave) return { error: NO_EMPRESA };
  const emp = empresaDe(clave);
  const saldo = E.perfil(g, jid).saldo;
  const dinero = monto === 'all' ? saldo : Number(monto);
  if (!Number.isFinite(dinero) || dinero <= 0) return { error: 'Cantidad de dinero inválida.' };
  const n = Math.floor(dinero / emp.precio);
  if (n < 1) return { error: `Con ${dinero} monedas no alcanzas ni una acción (cada una vale ${emp.precio}).` };
  return comprar(g, jid, entrada, n);
}

function vender(g, jid, entrada, n) {
  const clave = claveDe(entrada);
  if (!clave) return { error: NO_EMPRESA };
  const emp = empresaDe(clave);
  const p = portafolio(jid);
  const pos = p.posiciones[clave];
  if (!pos || pos.cantidad < n) return { error: `Solo tienes *${pos?.cantidad || 0}* acciones de ${emp.nombre}.` };
  const espera = modoTest(jid) ? 0 : VENTA_ESPERA_MS - (Date.now() - pos.ultimaCompra);
  if (espera > 0) return { error: `Acabas de comprar. Puedes vender en ${E.formatoTiempo(espera)}.`, reintentar: true };
  const bruto = Math.floor(n * emp.precio);
  const comision = Math.floor(bruto * COMISION);
  const neto = bruto - comision;
  const ganancia = Math.round(neto - n * pos.costo);
  E.cobrar(g, jid, neto);
  pos.cantidad -= n;
  if (pos.cantidad === 0) delete p.posiciones[clave];
  emp.stock += n;
  emp.actividad.acumulada += 1;
  p.realizado += ganancia;
  anotar(p, { tipo: 'venta', clave, n, precio: emp.precio, total: neto, ganancia });
  guardar();
  return { nombre: emp.nombre, n, precio: emp.precio, comision, neto, ganancia };
}

function tenencia(g, jid, entrada) {
  const clave = claveDe(entrada);
  return clave ? portafolio(jid).posiciones[clave]?.cantidad || 0 : 0;
}

// Acepta un número de acciones (20) o un porcentaje del total de la empresa (0.002%)
function cantidadAcciones(texto) {
  const t = String(texto || '').trim().toLowerCase();
  if (t.endsWith('%')) {
    const pct = Number(t.slice(0, -1));
    const n = Math.round(TOTAL_ACCIONES * pct / 100);
    return Number.isFinite(pct) && n > 0 ? n : null;
  }
  const n = Number(t);
  return Number.isInteger(n) && n > 0 ? n : null;
}

const porcentajeDeTotal = n => Number((n / TOTAL_ACCIONES * 100).toFixed(4));

function transferir(g, jid, destinoJid, entrada, n) {
  const clave = claveDe(entrada);
  if (!clave) return { error: NO_EMPRESA };
  const emp = empresaDe(clave);
  const origen = portafolio(jid);
  const pos = origen.posiciones[clave];
  if (!pos || pos.cantidad < n) return { error: `Solo tienes *${pos?.cantidad || 0}* acciones de ${emp.nombre}.` };
  const espera = modoTest(jid) ? 0 : VENTA_ESPERA_MS - (Date.now() - pos.ultimaCompra);
  if (espera > 0) return { error: `Acabas de comprar. Puedes transferir en ${E.formatoTiempo(espera)}.` };
  const destino = portafolio(destinoJid);
  const dpos = destino.posiciones[clave] || { cantidad: 0, costo: 0, ultimaCompra: 0 };
  // El coste medio viaja con las acciones
  dpos.costo = (dpos.cantidad * dpos.costo + n * pos.costo) / (dpos.cantidad + n);
  dpos.cantidad += n;
  dpos.ultimaCompra = Date.now();
  destino.posiciones[clave] = dpos;
  pos.cantidad -= n;
  if (pos.cantidad === 0) delete origen.posiciones[clave];
  anotar(origen, { tipo: 'transferencia enviada', clave, n, precio: 0, total: 0 });
  anotar(destino, { tipo: 'transferencia recibida', clave, n, precio: 0, total: 0 });
  guardar();
  return { nombre: emp.nombre, n, porcentaje: porcentajeDeTotal(n) };
}

function misAcciones(g, jid) {
  const p = portafolio(jid);
  const claves = Object.keys(p.posiciones);
  if (!claves.length) return '💼 No tienes acciones. Mira las empresas con *!empresa list*.';
  let valorTotal = 0;
  const bloques = claves.map(k => {
    const pos = p.posiciones[k];
    const emp = empresaDe(k);
    const valor = Math.round(pos.cantidad * emp.precio);
    const pnl = Math.round(valor - pos.cantidad * pos.costo);
    valorTotal += valor;
    return [
      `🏷️ *${emp.nombre}* · ${pos.cantidad} acciones (${porcentajeDeTotal(pos.cantidad)}% del total)${emp.activa ? '' : ' · no cotiza ahora'}`,
      `   Precio ${emp.precio} ${flecha(redondear1(porcentaje(emp.cierreAnterior, emp.precio)))} · Costo medio ${Math.round(pos.costo)}`,
      `   Valor ${valor} · ${pnl >= 0 ? '+' : ''}${pnl} desde la compra`,
      `   💵 Dividendo estimado al cierre: ${Math.floor(pos.cantidad * emp.precio * emp.dividendo)}`,
    ].join('\n');
  });
  const pie = [`Valor total de acciones: *${valorTotal}* monedas`, `Ganancia realizada: ${p.realizado >= 0 ? '+' : ''}${p.realizado}`];
  return `📊 *Mis acciones*\n\n${bloques.join('\n\n')}\n\n${pie.join('\n')}`;
}

function valorEmpresa(g, entrada) {
  const clave = claveDe(entrada);
  if (!clave) return { error: NO_EMPRESA };
  const emp = empresaDe(clave);
  const enCirculacion = emp.emitidas - emp.stock;
  const dueños = Object.values(estado().portafolios)
    .filter(p => p.posiciones[clave])
    .sort((a, b) => b.posiciones[clave].cantidad - a.posiciones[clave].cantidad);
  const texto = [
    `🏢 *${emp.nombre}* · ${emp.activa ? 'cotiza' : 'no cotiza ahora'}`,
    emp.grupoJid ? `Integrantes: ${emp.miembros} · Actividad: ${nivelActividad(emp.actividad)}` : `Acción real (${emp.simbolo}) · precio de Yahoo Finance`,
    `Dividendo al cierre: ${round2(emp.dividendo * 100)}% del precio por acción`,
    `Valor de la empresa: *${round2(emp.precio * TOTAL_ACCIONES)}* monedas`,
    `Precio por acción: *${emp.precio}* (base ${emp.base}) · Hoy ${flecha(redondear1(porcentaje(emp.cierreAnterior, emp.precio)))}`,
    `Acciones: ${TOTAL_ACCIONES} en total · ${enCirculacion} repartidas (${porcentajeDeTotal(enCirculacion)}%) · ${emp.stock} en el mercado`,
  ];
  if (dueños.length) {
    texto.push('', '👥 *Dueños de acciones*');
    for (const p of dueños) {
      const c = p.posiciones[clave].cantidad;
      texto.push(`• @${U.userNum(p.jid)}: ${c} acciones (${porcentajeDeTotal(c)}%)`);
    }
  }
  return { texto: texto.join('\n'), mentions: dueños.map(p => p.jid), grupoJid: emp.grupoJid };
}

function crearOrden(g, jid, tipo, entrada, n, limite) {
  const clave = claveDe(entrada);
  if (!clave) return { error: NO_EMPRESA };
  const emp = empresaDe(clave);
  if (!emp.activa) return { error: `*${emp.nombre}* no cotiza ahora mismo.` };
  const p = portafolio(jid);
  if (p.ordenes.length >= MAX_ORDENES) return { error: `Solo puedes tener ${MAX_ORDENES} órdenes activas.` };
  if (tipo === 'vender' && (p.posiciones[clave]?.cantidad || 0) < n) return { error: `Solo tienes *${p.posiciones[clave]?.cantidad || 0}* acciones de esa empresa.` };
  const orden = { id: p.siguienteOrden++, tipo, clave, n, limite, grupoJid: g };
  p.ordenes.push(orden);
  guardar();
  return { ...orden, nombre: emp.nombre };
}

function cancelarOrden(g, jid, id) {
  const p = portafolio(jid);
  const antes = p.ordenes.length;
  p.ordenes = p.ordenes.filter(o => o.id !== id);
  if (p.ordenes.length === antes) return false;
  guardar();
  return true;
}

// Compra si el precio baja hasta el límite; vende si baja de él (stop-loss). Solo ejecuta en grupos con economía activa.
function ejecutarOrdenes(avisos) {
  for (const p of Object.values(estado().portafolios)) {
    const restantes = [];
    for (const o of p.ordenes) {
      const emp = empresaDe(o.clave);
      if (!emp?.activa || !E.activa(o.grupoJid) || emp.precio > o.limite) { restantes.push(o); continue; }
      const r = o.tipo === 'comprar' ? comprar(o.grupoJid, p.jid, o.clave, o.n) : vender(o.grupoJid, p.jid, o.clave, o.n);
      if (r.error) {
        if (r.reintentar) restantes.push(o);
        else avisos.push(aviso(o.grupoJid, `⚠️ Orden #${o.id} cancelada: ${r.error}`, [p.jid]));
        continue;
      }
      avisos.push(aviso(o.grupoJid, `📑 Orden #${o.id} ejecutada: @${U.userNum(p.jid)} ${o.tipo === 'comprar' ? 'compró' : 'vendió'} *${o.n}* ${r.nombre} a *${emp.precio}*.`, [p.jid]));
    }
    p.ordenes = restantes;
  }
}

function listarOrdenes(g, jid) {
  const p = portafolio(jid);
  if (!p.ordenes.length) return '📑 No tienes órdenes activas.';
  const lineas = p.ordenes.map(o => `#${o.id} · ${o.tipo === 'comprar' ? 'Comprar' : 'Vender'} ${o.n} ${empresaDe(o.clave).nombre} ${o.tipo === 'comprar' ? 'si baja a' : 'si baja de'} ${o.limite}`);
  return `📑 *Órdenes activas*\n${lineas.join('\n')}`;
}

// Ciclo: emisión (solo con actividad), precio por actividad y volatilidad, ajuste silencioso a los integrantes, reestructuración y splits
function emitir(emp, activo) {
  if (activo && emp.emitidas < TOTAL_ACCIONES) {
    const n = Math.min(EMISION_POR_CICLO, TOTAL_ACCIONES - emp.emitidas, Math.max(0, STOCK_MAX - emp.stock));
    emp.stock += n;
    emp.emitidas += n;
  }
  if (emp.emitidas >= TOTAL_ACCIONES && emp.stock === 0) emp.completa = true;
}

function reajustarBase(emp) {
  if (!emp.miembros || emp.baseMiembros === emp.miembros) return;
  const nueva = baseDe(emp.miembros);
  const f = nueva / emp.base;
  emp.precio = round2(emp.precio * f);
  emp.cierreAnterior = round2(emp.cierreAnterior * f);
  emp.piso = round2(emp.piso * f);
  emp.techo = round2(emp.techo * f);
  emp.base = nueva;
  emp.baseMiembros = emp.miembros;
}

function dividir(emp) {
  const mitad = n => round2(n / 2);
  emp.precio = mitad(emp.precio);
  emp.base = mitad(emp.base);
  emp.piso = mitad(emp.piso);
  emp.techo = mitad(emp.techo);
  emp.cierreAnterior = mitad(emp.cierreAnterior);
  emp.historial = emp.historial.map(mitad);
  for (const p of Object.values(estado().portafolios)) {
    for (const k of Object.keys(p.posiciones)) {
      if (empresaDe(k) === emp) { p.posiciones[k].cantidad *= 2; p.posiciones[k].costo /= 2; }
    }
  }
}

function ciclo() {
  const avisos = [];
  for (const emp of Object.values(empresas())) {
    if (!emp.activa || !emp.grupoJid) continue;
    const activo = emp.actividad.acumulada > 0;
    const sesgo = calcularSesgo(emp.actividad);
    emitir(emp, activo);
    reajustarBase(emp);
    const antes = emp.precio;
    emp.precio = clamp(round2(antes * (1 + (variacionAzar() + sesgo) / 100)), emp.piso, emp.techo);
    emp.enPiso = emp.precio <= emp.piso ? emp.enPiso + 1 : 0;
    if (emp.enPiso >= RESTRUCTURA_CICLOS) {
      emp.precio = emp.base;
      emp.enPiso = 0;
    }
    emp.cambio = redondear1(porcentaje(antes, emp.precio));
    emp.historial = [...emp.historial, emp.precio].slice(-MAX_PRECIOS);
    if (emp.precio >= SPLIT_DESDE) dividir(emp);
  }
  ejecutarOrdenes(avisos);
  guardar();
  return avisos;
}

// Borrado forzado (solo dueña principal): devuelve el valor de sus acciones a cada persona en la cartera del grupo de la empresa y la elimina
function forzarBorrado(entrada) {
  const clave = claveDe(entrada);
  if (!clave) return { error: NO_EMPRESA };
  const emp = empresaDe(clave);
  let personas = 0;
  let devueltas = 0;
  for (const p of Object.values(estado().portafolios)) {
    const pos = p.posiciones[clave];
    if (pos) {
      const valor = Math.round(pos.cantidad * emp.precio);
      E.cobrar(emp.grupoJid, p.jid, valor);
      devueltas += valor;
      personas++;
      delete p.posiciones[clave];
    }
    p.ordenes = p.ordenes.filter(o => o.clave !== clave);
  }
  delete empresas()[clave];
  guardar();
  return { nombre: emp.nombre, personas, devueltas };
}

// Dividendos de cierre: se acumulan por persona (por grupo de la empresa) hasta que los cobre con !cobrar
function pagarDividendos() {
  for (const [clave, emp] of Object.entries(empresas())) {
    if (!emp.activa || !E.activa(emp.grupoJid)) continue;
    for (const p of Object.values(estado().portafolios)) {
      const pos = p.posiciones[clave];
      const monto = pos ? Math.floor(pos.cantidad * emp.precio * emp.dividendo) : 0;
      if (monto > 0) {
        p.dividendos ??= {};
        p.dividendos[emp.grupoJid] = (p.dividendos[emp.grupoJid] || 0) + monto;
      }
    }
  }
}

function dividendosPendientes(jid) {
  const pendientes = portafolio(jid).dividendos || {};
  return Object.values(pendientes).reduce((suma, n) => suma + n, 0);
}

// Cobra los dividendos acumulados en la cartera de este grupo
function cobrarDividendos(g, jid) {
  const total = dividendosPendientes(jid);
  if (!total) return { error: 'No tienes dividendos pendientes.' };
  E.cobrar(g, jid, total);
  portafolio(jid).dividendos = {};
  guardar();
  return { total };
}

function tutorial() {
  const activas = Object.entries(empresas()).filter(([, e]) => e.activa).slice(0, 2);
  const [a, b] = activas.length ? activas.map(([k, e]) => `*${k}* (${e.nombre})`) : ['*pclub*', '*otra*'];
  const ej = activas[0] ? activas[0][0] : 'pclub';
  return [
    '📚 *Tutorial del mercado*',
    '',
    '1️⃣ *Registra tu grupo como empresa* (admin): *!empresa add <clave>*',
    '   Ej: entras a The Colorido Mundo del PClub y escribes *!empresa add PClub*. La clave es corta y la usas en los comandos.',
    '',
    '2️⃣ *Consigue monedas*: *!w*, *!crime*, *!diario*, *!cf*, *!rt*',
    '',
    '3️⃣ *Mira las empresas*: *!empresa list* · *!empresa info <clave>*',
    `   Empresas ahora: ${a}${b ? ` y ${b}` : ''}`,
    '',
    '4️⃣ *Compra acciones*',
    `   Por cantidad: *!comprar ${ej} 5*`,
    `   Por dinero: *!acciones comprar ${ej} 1000* (o *all*)`,
    '',
    '5️⃣ *Vende*: *!acciones vender <clave> <cantidad|%|all>*',
    '   Hay una espera de 5 min tras comprar y se cobra 5 % de comisión.',
    '',
    '6️⃣ *Dividendos*: se acumulan al cierre (23:55). Cóbralos con *!cobrar*.',
    '',
    '7️⃣ *Órdenes*: *!orden comprar <clave> <cantidad> <precio>* compra si baja a ese precio. *!orden vender ...* vende si baja de ese precio.',
    '',
    '8️⃣ *Tu información*: *!cartera* (dinero, acciones y dividendos) · *!misacciones* · *!historial*',
    '',
    '💡 Los precios suben o bajan con los integrantes y la actividad de cada grupo.',
  ].join('\n');
}

// Precio actual de una acción en Yahoo Finance (endpoint público, sin clave)
async function precioYahoo(simbolo) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(simbolo)}?interval=1d&range=1d`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Yahoo respondió ${res.status}`);
  const json = await res.json();
  const precio = json?.chart?.result?.[0]?.meta?.regularMarketPrice;
  return Number.isFinite(precio) ? precio : null;
}

// Registra una empresa real (acción de bolsa) en la lista global. Solo la dueña principal.
async function registrarReal(clave, simbolo) {
  const k = norm(clave);
  if (!k) return { error: 'Falta el nombre de la acción.' };
  if (empresas()[k]) return { error: `La clave *${k}* ya es de otra empresa.` };
  const sym = String(simbolo || '').trim().toUpperCase();
  if (!sym) return { error: 'Falta el símbolo de la acción. Ej: GOOGL' };
  const usd = await precioYahoo(sym).catch(() => null);
  if (usd === null) return { error: `No encontré cotización para ${sym} en Yahoo Finance.` };
  const precio = round2(usd * FACTOR_REAL);
  const nombre = String(clave).trim().slice(0, 20);
  empresas()[k] = {
    grupoJid: null, simbolo: sym, nombre, activa: true, miembros: 0, dividendo: 0,
    base: precio, baseMiembros: 0, precio, piso: 0, techo: round2(precio * 100),
    historial: [precio], cambio: 0, cierreAnterior: precio, enPiso: 0,
    actividad: { acumulada: 0, media: 0 }, emitidas: TOTAL_ACCIONES, stock: TOTAL_ACCIONES, completa: true,
  };
  guardar();
  return { clave: k, nombre, simbolo: sym, precio };
}

// Precio de las empresas reales según Yahoo Finance; si falla una consulta, se conserva el último precio
async function actualizarPreciosReales() {
  for (const emp of Object.values(empresas())) {
    if (!emp.simbolo || !emp.activa) continue;
    const usd = await precioYahoo(emp.simbolo).catch(e => {
      console.error('[MERCADO-YAHOO]', emp.simbolo, e.message);
      return null;
    });
    if (usd === null) continue;
    const antes = emp.precio;
    emp.precio = round2(usd * FACTOR_REAL);
    emp.cambio = redondear1(porcentaje(antes, emp.precio));
    emp.historial = [...emp.historial, emp.precio].slice(-MAX_PRECIOS);
  }
  guardar();
}

// Precio ficticio: paseo aleatorio suave que vuelve poco a poco a su valor base, o la curva de SaoriINC
function actualizarFicticias() {
  for (const emp of Object.values(empresas())) {
    if (!emp.ficticia || !emp.activa) continue;
    const cambio = emp.guion === 'saori' ? cambioSaori(emp) : cambioPaseo(emp);
    const antes = emp.precio;
    emp.precio = clamp(round2(antes * (1 + cambio / 100)), emp.piso, emp.techo);
    emp.cambio = redondear1(porcentaje(antes, emp.precio));
    emp.historial = [...emp.historial, emp.precio].slice(-MAX_PRECIOS);
  }
  guardar();
}

function cambioPaseo(emp) {
  return (Math.random() * 2 - 1) * 1.5 + (emp.base - emp.precio) / emp.base * 4;
}

// SaoriINC: caída con falsas esperanzas, un tramo lateral y al final el boom (duraciones aleatorias)
function cambioSaori(emp) {
  emp.ciclosVida = (emp.ciclosVida || 0) + 1;
  const n = emp.ciclosVida;
  if (n < emp.fases.caida) {
    const rebote = Math.random() < 0.1 ? 6 : 0;
    return -1.5 + (Math.random() * 2 - 1) * 3 + rebote;
  }
  if (n < emp.fases.lateral) return (Math.random() * 2 - 1) * 2;
  return 2.5 + (Math.random() * 2 - 1) * 4;
}

function crearFicticia(nombre, base, guion) {
  const saori = guion === 'saori';
  const caida = 300 + Math.round(Math.random() * 100);
  empresas()[norm(nombre)] = {
    grupoJid: null, ficticia: true, guion, nombre, activa: true, miembros: 0, dividendo: 0,
    base, baseMiembros: 0, precio: base,
    piso: round2(base * (saori ? 0.05 : 0.4)), techo: round2(base * (saori ? 100 : 2.5)),
    historial: [base], cambio: 0, cierreAnterior: base, enPiso: 0,
    ciclosVida: 0, fases: { caida, lateral: caida + 80 + Math.round(Math.random() * 60) },
    actividad: { acumulada: 0, media: 0 }, emitidas: TOTAL_ACCIONES, stock: TOTAL_ACCIONES, completa: true,
  };
  guardar();
}

async function enviar(sock, avisos) {
  for (const a of avisos) {
    if (!E.activa(a.groupJid)) continue;
    await sock.sendMessage(a.groupJid, { text: a.texto, mentions: a.mentions }).catch(e => console.error('[MERCADO]', e.message));
  }
}

async function tick(sock) {
  const e = estado();
  for (const [nombre, simbolo] of REALES_INICIALES) {
    if (!empresas()[norm(nombre)]) {
      const r = await registrarReal(nombre, simbolo);
      if (r.error) console.error('[MERCADO-REAL]', nombre, r.error);
    }
  }
  sembrarFicticias();
  if (Date.now() - e.cicloUltimo >= CICLO_MS) {
    e.cicloUltimo = Date.now();
    for (const emp of Object.values(empresas())) {
      if (emp.activa && emp.grupoJid) await refrescarMiembros(sock, emp.grupoJid);
    }
    await actualizarPreciosReales();
    actualizarFicticias();
    await enviar(sock, ciclo());
  }
  const hora = horaBogota();
  if (hora.minutos >= CIERRE_MINUTO && e.cierreFecha !== hora.fecha) {
    e.cierreFecha = hora.fecha;
    pagarDividendos();
    for (const emp of Object.values(empresas())) emp.cierreAnterior = emp.precio;
    guardar();
  }
}

let sockActual = null;
let timer = null;

// Empresas ficticias: no dependen de la red, así que se crean al conectarse
function sembrarFicticias() {
  for (const f of FICTICIAS_INICIALES) {
    if (!empresas()[norm(f.nombre)]) crearFicticia(f.nombre, f.base, f.guion);
  }
}

function attach(sock) {
  sockActual = sock;
  sembrarFicticias();
  if (!timer) timer = setInterval(() => {
    if (sockActual) tick(sockActual).catch(e => console.error('[MERCADO]', e));
  }, TICK_MS);
}

function detach() {
  clearInterval(timer);
  timer = null;
  sockActual = null;
}

function listaGlobal() {
  const claves = Object.keys(empresas());
  if (!claves.length) return '🏢 Aún no hay empresas. Un admin registra su grupo con *!empresa add*.';
  const lineas = claves.map(k => {
    const emp = empresas()[k];
    return `${emp.activa ? '🟢' : '⚪'} *${emp.nombre}* (\`${k}\`) · ${emp.precio} por acción · ${nivelActividad(emp.actividad)}`;
  });
  return `🏢 *Empresas*\n${lineas.join('\n')}\n\nCada empresa es un grupo: su precio sube o baja con sus integrantes y su actividad.`;
}

function resumenGrupo() {
  const claves = Object.keys(empresas()).filter(k => empresas()[k].activa);
  if (!claves.length) return 'ℹ️ Aún no cotiza ninguna empresa. Un admin registra su grupo con *!empresa add*.';
  const lineas = claves.map(k => {
    const emp = empresas()[k];
    const repartido = porcentajeDeTotal(emp.emitidas - emp.stock);
    return `*${emp.nombre}* · ${emp.precio} · ${flecha(redondear1(porcentaje(emp.cierreAnterior, emp.precio)))} · ${repartido}% repartido`;
  });
  return `📊 *Mercado*\n${lineas.join('\n')}`;
}

function resumenCartera(g, jid) {
  const p = portafolio(jid);
  const claves = Object.keys(p.posiciones);
  const bloques = [];

  const dineros = E.saldosDe(jid);
  const efectivo = dineros.reduce((suma, d) => suma + d.saldo, 0);
  const lineasDinero = dineros.map(d => {
    const nombre = empresaDeGrupo(d.groupJid)?.nombre || 'Otro grupo';
    return `• ${nombre}${d.groupJid === g ? ' (aquí)' : ''}: ${d.saldo}`;
  });
  bloques.push(`💰 *Dinero*\n${lineasDinero.length ? lineasDinero.join('\n') : '• Sin monedas todavía'}`);

  let valorAcciones = 0;
  if (claves.length) {
    const lineas = claves.map(k => {
      const pos = p.posiciones[k];
      const emp = empresaDe(k);
      const valor = Math.round(pos.cantidad * emp.precio);
      const pnl = Math.round(valor - pos.cantidad * pos.costo);
      valorAcciones += valor;
      return `• *${emp.nombre}* ×${pos.cantidad} · valor ${valor} · ${pnl >= 0 ? '+' : ''}${pnl}`;
    });
    bloques.push(`📈 *Acciones*\n${lineas.join('\n')}`);
  } else {
    bloques.push('📈 *Acciones*\n• Sin acciones. Mira el *!mercado*.');
  }

  const pendientes = dividendosPendientes(jid);
  if (pendientes) {
    bloques.push(`🎁 *Dividendos sin reclamar*: ${pendientes} monedas\nCóbralos con *!cobrar* en un grupo con economía activa.`);
  }

  const resumen = [
    `🏦 Patrimonio: *${efectivo + valorAcciones}* monedas (efectivo ${efectivo} · acciones ${valorAcciones})`,
    `Ganancia realizada: ${p.realizado >= 0 ? '+' : ''}${p.realizado}`,
  ];
  if (p.ordenes.length) resumen.push(`📑 Órdenes activas: ${p.ordenes.length} (*!orden ver*)`);
  return `💼 *Cartera*\n\n${bloques.join('\n\n')}\n\n${resumen.join('\n')}`;
}

function historialCartera(g, jid) {
  const p = portafolio(jid);
  if (!p.historial.length) return '📜 Aún no has operado en el mercado.';
  const lineas = p.historial.map(h => {
    if (h.tipo.startsWith('transferencia')) return `• 🔁 ${h.tipo === 'transferencia enviada' ? 'Enviaste' : 'Recibiste'} ${h.n} ${empresaDe(h.clave).nombre}`;
    const extra = h.tipo === 'venta' ? ` · ${h.ganancia >= 0 ? '+' : ''}${h.ganancia}` : '';
    return `• ${h.tipo === 'compra' ? '🛒 Compra' : '💰 Venta'} ${h.n} ${empresaDe(h.clave).nombre} a ${h.precio} (${h.total})${extra}`;
  });
  return `📜 *Últimas operaciones*\n${lineas.join('\n')}`;
}

module.exports = {
  claveDe, registrar, desregistrar, refrescarMiembros, registrarActividad,
  comprar, comprarPorMonto, vender, tenencia, transferir, cantidadAcciones, misAcciones, valorEmpresa,
  crearOrden, cancelarOrden, listarOrdenes, listaGlobal, resumenGrupo, resumenCartera, historialCartera,
  modoTest, setModoTest, cobrarDividendos, tutorial, forzarBorrado, actualizarFicticias, attach, detach, tick, ciclo, VENTA_ESPERA_MS, COMISION,
};
