const U = require('./utils');
const E = require('./economy');
const fs = require('fs');
const path = require('path');

// Catálogo global de empresas. Cada grupo lleva su propio precio, que depende de la actividad del grupo.
const ARCHIVO = 'mercado.json';
const CICLO_MS = 30 * 60 * 1000;
const TICK_MS = 60 * 1000;
// Minuto del día (hora de Colombia, UTC-5 sin horario de verano) a partir del cual se hace el cierre
const CIERRE_MINUTO = 23 * 60 + 55;
const COMISION = 0.05;
const VENTA_ESPERA_MS = 5 * 60 * 1000;
const SPLIT_DESDE = 2500;
const RESTRUCTURA_CICLOS = 3;
const MAX_ORDENES = 5;
const MAX_HISTORIAL = 5;
const MAX_PRECIOS = 24;
// Sesgo por actividad: la media móvil de mensajes por ciclo frente a una referencia fija (un grupo normal)
const REF_ACTIVIDAD = 20;
const SENSIBILIDAD_ACTIVIDAD = 2;
const SESGO_MAX = 3;
// Peso del ciclo actual en la media móvil de actividad del grupo
const PESO_MEDIA = 0.3;
// Acciones: cada empresa tiene TOTAL_ACCIONES por grupo. La emisión solo ocurre en ciclos con actividad.
// Un grupo abierto 3 h al día tiene 6 ciclos activos (de 30 min): el 100 % se libera en ~6 meses (180 días).
const TOTAL_ACCIONES = 1000000;
const CICLOS_ACTIVOS_POR_DIA = 6;
const EMISION_POR_CICLO = Math.round(TOTAL_ACCIONES / (180 * CICLOS_ACTIVOS_POR_DIA));
const STOCK_MAX = EMISION_POR_CICLO * CICLOS_ACTIVOS_POR_DIA * 7;

// Catálogo global de empresas (se guarda en data/catalogo.json). Las empresas nuevas se crean con !empresa add <nombre>.
const CATALOGO_ARCHIVO = 'catalogo.json';
const CATALOGO = U.loadJSON(CATALOGO_ARCHIVO, {});

const NO_EMPRESA = 'No existe esa empresa. Mira la lista con *!empresa list*.';

function horaBogota(ms = Date.now()) {
  const d = new Date(ms - 5 * 60 * 60 * 1000);
  return { fecha: d.toISOString().slice(0, 10), minutos: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

// Valor base por acción: integrantes del grupo × monedas por integrante de la empresa, repartido entre todas las acciones
const baseDe = (clave, miembros) => Math.round(miembros * CATALOGO[clave].monedasPorIntegrante / TOTAL_ACCIONES * 100) / 100;

function nuevaEmpresa(clave, miembros) {
  const base = baseDe(clave, miembros);
  const inicial = EMISION_POR_CICLO * CICLOS_ACTIVOS_POR_DIA;
  return {
    activa: true, precio: base, base, piso: Math.round(base * 0.2 * 100) / 100, techo: Math.round(base * 6 * 100) / 100,
    historial: [base], cambio: 0, cierreAnterior: base, enPiso: 0, baseMiembros: miembros,
    emitidas: inicial, stock: inicial, completa: false,
  };
}

const nuevoGrupo = () => ({ empresas: {}, actividad: { acumulada: 0, media: 0 }, miembros: 0 });

function nuevoEstado() {
  return { grupos: {}, portafolios: {}, cicloUltimo: Date.now(), cierreFecha: horaBogota().fecha, modoTest: {} };
}

let datos = null;
function estado() {
  if (!datos) {
    datos = U.loadJSON(ARCHIVO, null) || nuevoEstado();
    datos.modoTest ??= {};
    // Versión anterior: el grupo guardaba solo la lista de claves y los precios eran globales
    for (const [g, v] of Object.entries(datos.grupos)) {
      if (Array.isArray(v)) datos.grupos[g] = { ...nuevoGrupo(), empresas: Object.fromEntries(v.map(k => [k, nuevaEmpresa(k)])) };
    }
    // Versión anterior sin stock de acciones: empieza sin emisión hasta el siguiente ciclo
    for (const gs of Object.values(datos.grupos)) {
      gs.miembros ??= 0;
      for (const emp of Object.values(gs.empresas)) {
        emp.emitidas ??= 0;
        emp.stock ??= 0;
        emp.completa ??= false;
      }
    }
  }
  return datos;
}
const guardar = () => U.saveJSON(ARCHIVO, estado());

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const redondear1 = n => Math.round(n * 10) / 10;
const porcentaje = (de, a) => (a - de) / de * 100;
const flecha = pct => (pct > 0 ? `▲ +${pct}%` : pct < 0 ? `▼ ${pct}%` : '• 0%');

const grupo = g => estado().grupos[g] || null;
const empresa = (g, k) => grupo(g)?.empresas[k] || null;
// Empresas de la lista global que cotizan en el grupo. Cada una se crea con el precio base de los integrantes del grupo la primera vez.
const activas = g => {
  const gs = grupo(g);
  if (!gs?.miembros) return [];
  return Object.keys(CATALOGO).filter(k => {
    gs.empresas[k] ??= nuevaEmpresa(k, gs.miembros);
    return gs.empresas[k].activa;
  });
};
const estaActiva = (g, k) => activas(g).includes(k);

// Acepta la clave (banco) o el nombre (BancoNorte), sin importar mayúsculas ni espacios
function claveDe(texto) {
  const t = U.normalizeText(texto || '').replace(/\s+/g, '');
  return Object.keys(CATALOGO).find(k => k === t || U.normalizeText(CATALOGO[k].nombre).replace(/\s+/g, '') === t) || null;
}

// Crea una empresa nueva en el catálogo global con parámetros aleatorios y la guarda en disco
function crearEmpresa(nombre) {
  const limpio = String(nombre || '').trim().slice(0, 30);
  if (!limpio) return { error: 'Escribe el nombre de la empresa. Ej: *!empresa add PClub*' };
  const clave = U.normalizeText(limpio).replace(/[^a-z0-9]/g, '');
  if (!clave) return { error: 'El nombre necesita letras o números.' };
  if (CATALOGO[clave]) return { error: `Ya existe una empresa con la clave \`${clave}\`.` };
  const estable = Math.random() < 0.5;
  CATALOGO[clave] = {
    nombre: limpio,
    volatilidad: estable ? 'estable' : 'volatil',
    monedasPorIntegrante: Math.round((200000 + Math.random() * 800000) / 1000) * 1000,
    dividendo: estable ? Math.round(1 + Math.random() * 2) / 100 : 0,
    relaciones: {},
  };
  U.saveJSON(CATALOGO_ARCHIVO, CATALOGO);
  return { clave, empresa: CATALOGO[clave] };
}

// Recibe los integrantes actuales del grupo: el valor base se calcula con ellos
function activar(g, k, miembros) {
  const gs = estado().grupos[g] || (estado().grupos[g] = nuevoGrupo());
  if (miembros > 0) gs.miembros = miembros;
  if (!gs.miembros) return false;
  const emp = gs.empresas[k];
  if (emp?.activa) return false;
  gs.empresas[k] = emp ? { ...emp, activa: true } : nuevaEmpresa(k, gs.miembros);
  guardar();
  return true;
}

// La empresa deja de cotizar y de admitir compras; sus acciones siguen vendibles a su último precio
function desactivar(g, k) {
  const emp = empresa(g, k);
  if (!emp?.activa) return false;
  emp.activa = false;
  guardar();
  return true;
}

// Cada mensaje del grupo cuenta como actividad (también comandos y operaciones)
function registrarActividad(g) {
  const gs = grupo(g);
  if (gs) gs.actividad.acumulada += 1;
}

function portafolio(g, jid) {
  const e = estado();
  const num = U.userNum(jid);
  const grupos = e.portafolios[g] || (e.portafolios[g] = {});
  return grupos[num] || (grupos[num] = { jid, posiciones: {}, historial: [], ordenes: [], siguienteOrden: 1, realizado: 0, gananciaDia: 0 });
}

function registrar(p, entrada) {
  p.historial.unshift({ ...entrada, fecha: Date.now() });
  p.historial.splice(MAX_HISTORIAL);
}

// Variación de un ciclo según la volatilidad: estable ±2–8 %; volátil ±5–15 % y 15 % de probabilidad de ±35 %
function variacionAzar(volatilidad) {
  const signo = Math.random() < 0.5 ? -1 : 1;
  if (volatilidad === 'volatil') return Math.random() < 0.15 ? signo * 35 : signo * (5 + Math.random() * 10);
  return signo * (2 + Math.random() * 6);
}

// Sesgo del ciclo según la media móvil de actividad del grupo frente a la referencia: los grupos muy activos suben, los apagados bajan
function calcularSesgo(actividad) {
  const { acumulada, media } = actividad;
  actividad.media = media === 0 ? acumulada : media * (1 - PESO_MEDIA) + acumulada * PESO_MEDIA;
  actividad.acumulada = 0;
  return clamp((actividad.media / REF_ACTIVIDAD - 1) * SENSIBILIDAD_ACTIVIDAD, -SESGO_MAX, SESGO_MAX);
}

// Modo test por owner (como !gacha test): sin espera de venta ni de transferencia mientras esté activo
function modoTest(jid) {
  return !!estado().modoTest[U.userNum(jid)];
}

function setModoTest(jid, on) {
  const num = U.userNum(jid);
  if (on) estado().modoTest[num] = true;
  else delete estado().modoTest[num];
  guardar();
}

function comprar(g, jid, entrada, n) {
  const clave = claveDe(entrada);
  if (!clave) return { error: NO_EMPRESA };
  const nombre = CATALOGO[clave].nombre;
  if (!estaActiva(g, clave)) return { error: `*${nombre}* no cotiza en este grupo. Un admin la vuelve a añadir con *!empresa add ${clave}*.` };
  const emp = empresa(g, clave);
  if (n > emp.stock) return { error: `Solo quedan *${emp.stock}* acciones de ${nombre} en el mercado de este grupo.` };
  const p = portafolio(g, jid);
  const pos = p.posiciones[clave] || { cantidad: 0, costo: 0, ultimaCompra: 0 };
  const total = Math.ceil(n * emp.precio);
  const saldo = E.perfil(g, jid).saldo;
  if (saldo < total) return { error: `Necesitas *${total}* monedas en la cartera para comprar ${n}. Tienes ${saldo}.` };
  E.cobrar(g, jid, -total);
  pos.costo = (pos.cantidad * pos.costo + total) / (pos.cantidad + n);
  pos.cantidad += n;
  pos.ultimaCompra = Date.now();
  p.posiciones[clave] = pos;
  emp.stock -= n;
  registrar(p, { tipo: 'compra', clave, n, precio: emp.precio, total });
  grupo(g).actividad.acumulada += 1;
  guardar();
  return { nombre, n, precio: emp.precio, total };
}

// Compra por dinero: calcula cuántas acciones alcanzan con ese monto al precio actual
function comprarPorMonto(g, jid, entrada, monto) {
  const clave = claveDe(entrada);
  if (!clave) return { error: NO_EMPRESA };
  const emp = empresa(g, clave);
  if (!emp) return { error: 'Esa empresa no está en este grupo.' };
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
  const nombre = CATALOGO[clave].nombre;
  const p = portafolio(g, jid);
  const pos = p.posiciones[clave];
  if (!pos || pos.cantidad < n) return { error: `Solo tienes *${pos?.cantidad || 0}* acciones de ${nombre}.` };
  const espera = modoTest(jid) ? 0 : VENTA_ESPERA_MS - (Date.now() - pos.ultimaCompra);
  if (espera > 0) return { error: `Acabas de comprar. Puedes vender en ${E.formatoTiempo(espera)}.`, reintentar: true };
  const emp = empresa(g, clave);
  const bruto = Math.floor(n * emp.precio);
  const comision = Math.floor(bruto * COMISION);
  const neto = bruto - comision;
  const ganancia = Math.round(neto - n * pos.costo);
  E.cobrar(g, jid, neto);
  pos.cantidad -= n;
  if (pos.cantidad === 0) delete p.posiciones[clave];
  emp.stock += n;
  p.realizado += ganancia;
  p.gananciaDia += ganancia;
  registrar(p, { tipo: 'venta', clave, n, precio: emp.precio, total: neto, ganancia });
  grupo(g).actividad.acumulada += 1;
  guardar();
  return { nombre, n, precio: emp.precio, comision, neto, ganancia };
}

function tenencia(g, jid, entrada) {
  const clave = claveDe(entrada);
  return clave ? portafolio(g, jid).posiciones[clave]?.cantidad || 0 : 0;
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

function transferir(g, jid, destinoJid, entrada, n) {
  const clave = claveDe(entrada);
  if (!clave) return { error: NO_EMPRESA };
  const nombre = CATALOGO[clave].nombre;
  const origen = portafolio(g, jid);
  const pos = origen.posiciones[clave];
  if (!pos || pos.cantidad < n) return { error: `Solo tienes *${pos?.cantidad || 0}* acciones de ${nombre}.` };
  const espera = modoTest(jid) ? 0 : VENTA_ESPERA_MS - (Date.now() - pos.ultimaCompra);
  if (espera > 0) return { error: `Acabas de comprar. Puedes transferir en ${E.formatoTiempo(espera)}.` };
  const destino = portafolio(g, destinoJid);
  const dpos = destino.posiciones[clave] || { cantidad: 0, costo: 0, ultimaCompra: 0 };
  // El coste medio viaja con las acciones: el receptor conserva el precio de compra promedio
  dpos.costo = (dpos.cantidad * dpos.costo + n * pos.costo) / (dpos.cantidad + n);
  dpos.cantidad += n;
  dpos.ultimaCompra = Date.now();
  destino.posiciones[clave] = dpos;
  pos.cantidad -= n;
  if (pos.cantidad === 0) delete origen.posiciones[clave];
  registrar(origen, { tipo: 'transferencia enviada', clave, n, precio: 0, total: 0 });
  registrar(destino, { tipo: 'transferencia recibida', clave, n, precio: 0, total: 0 });
  guardar();
  return { nombre, n, porcentaje: porcentajeDeTotal(n) };
}

const porcentajeDeTotal = n => Number((n / TOTAL_ACCIONES * 100).toFixed(4));

function misAcciones(g, jid) {
  const gs = grupo(g);
  const p = portafolio(g, jid);
  const claves = Object.keys(p.posiciones);
  if (!claves.length) return '💼 No tienes acciones en este grupo. Mira el *!mercado*.';
  let valorTotal = 0;
  let dividendoTotal = 0;
  const bloques = claves.map(k => {
    const pos = p.posiciones[k];
    const emp = gs?.empresas[k];
    const precio = emp?.precio ?? 0;
    const valor = Math.round(pos.cantidad * precio);
    const pnl = Math.round(valor - pos.cantidad * pos.costo);
    const div = Math.floor(pos.cantidad * precio * CATALOGO[k].dividendo);
    valorTotal += valor;
    dividendoTotal += div;
    const dia = emp ? flecha(redondear1(porcentaje(emp.cierreAnterior, emp.precio))) : '';
    return [
      `🏷️ *${CATALOGO[k].nombre}* · ${pos.cantidad} acciones (${porcentajeDeTotal(pos.cantidad)}% del total)`,
      `   Precio ${precio} ${dia} · Costo medio ${Math.round(pos.costo)}`,
      `   Valor ${valor} · ${pnl >= 0 ? '+' : ''}${pnl} desde la compra`,
      CATALOGO[k].dividendo > 0 ? `   💵 Dividendo estimado al cierre: ${div}` : '   Sin dividendo',
    ].join('\n');
  });
  const pie = [
    `Valor total de acciones: *${valorTotal}* monedas`,
    `Ganancia realizada: ${p.realizado >= 0 ? '+' : ''}${p.realizado}`,
    dividendoTotal > 0 ? `Dividendos estimados al cierre: ${dividendoTotal}` : null,
  ].filter(Boolean);
  return `📊 *Mis acciones*\n\n${bloques.join('\n\n')}\n\n${pie.join('\n')}`;
}

function crearOrden(g, jid, tipo, entrada, n, limite) {
  const clave = claveDe(entrada);
  if (!clave) return { error: NO_EMPRESA };
  if (!estaActiva(g, clave)) return { error: 'Esa empresa no está en este grupo.' };
  const p = portafolio(g, jid);
  if (p.ordenes.length >= MAX_ORDENES) return { error: `Solo puedes tener ${MAX_ORDENES} órdenes activas.` };
  if (tipo === 'vender' && (p.posiciones[clave]?.cantidad || 0) < n) return { error: `Solo tienes *${p.posiciones[clave]?.cantidad || 0}* acciones de esa empresa.` };
  const orden = { id: p.siguienteOrden++, tipo, clave, n, limite };
  p.ordenes.push(orden);
  guardar();
  return { ...orden, nombre: CATALOGO[clave].nombre };
}

function cancelarOrden(g, jid, id) {
  const p = portafolio(g, jid);
  const antes = p.ordenes.length;
  p.ordenes = p.ordenes.filter(o => o.id !== id);
  if (p.ordenes.length === antes) return false;
  guardar();
  return true;
}

// Compra si el precio baja hasta el límite; vende si baja de él (stop-loss)
function ejecutarOrdenes(g, avisos) {
  for (const p of Object.values(estado().portafolios[g] || {})) {
    const restantes = [];
    for (const o of p.ordenes) {
      if (!estaActiva(g, o.clave)) continue;
      const emp = empresa(g, o.clave);
      if (emp.precio > o.limite) { restantes.push(o); continue; }
      const r = o.tipo === 'comprar' ? comprar(g, p.jid, o.clave, o.n) : vender(g, p.jid, o.clave, o.n);
      if (r.error) {
        if (r.reintentar) restantes.push(o);
        else avisos.push(aviso(g, `⚠️ Orden #${o.id} cancelada: ${r.error}`, [p.jid]));
        continue;
      }
      avisos.push(aviso(g, `📑 Orden #${o.id} ejecutada: @${U.userNum(p.jid)} ${o.tipo === 'comprar' ? 'compró' : 'vendió'} *${o.n}* ${r.nombre} a *${emp.precio}*.`, [p.jid]));
    }
    p.ordenes = restantes;
  }
}

// Pone a la mitad el precio de la empresa en el grupo y duplica las acciones de cada portafolio
function dividir(g, k) {
  const emp = empresa(g, k);
  const mitad = n => round2(n / 2);
  emp.precio = mitad(emp.precio);
  emp.base = mitad(emp.base);
  emp.piso = mitad(emp.piso);
  emp.techo = mitad(emp.techo);
  emp.cierreAnterior = mitad(emp.cierreAnterior);
  emp.historial = emp.historial.map(mitad);
  for (const p of Object.values(estado().portafolios[g] || {})) {
    const pos = p.posiciones[k];
    if (pos) { pos.cantidad *= 2; pos.costo /= 2; }
  }
}

const aviso = (groupJid, texto, mentions = []) => ({ groupJid, texto, mentions });

// Libera acciones solo en ciclos con actividad del grupo. Si no las compran, el stock se acumula hasta STOCK_MAX.
function emitir(emp, g, k, avisos, activo) {
  if (activo && emp.emitidas < TOTAL_ACCIONES) {
    const hueco = Math.max(0, STOCK_MAX - emp.stock);
    const n = Math.min(EMISION_POR_CICLO, TOTAL_ACCIONES - emp.emitidas, hueco);
    emp.stock += n;
    emp.emitidas += n;
  }
  if (!emp.completa && emp.emitidas >= TOTAL_ACCIONES && emp.stock === 0) {
    emp.completa = true;
    avisos.push(aviso(g, `🏁 *${CATALOGO[k].nombre}* llegó al 100%: todas sus acciones ya están en manos del grupo.`));
  }
}

const round2 = n => Math.round(n * 100) / 100;

// Si entran o salen integrantes, el valor base cambia y el precio se reajusta en silencio (sin avisos)
function reajustarBase(emp, clave, miembros) {
  if (!miembros || emp.baseMiembros === miembros) return;
  const nueva = baseDe(clave, miembros);
  const f = nueva / emp.base;
  emp.precio = round2(emp.precio * f);
  emp.cierreAnterior = round2(emp.cierreAnterior * f);
  emp.piso = round2(emp.piso * f);
  emp.techo = round2(emp.techo * f);
  emp.base = nueva;
  emp.baseMiembros = miembros;
}

// Un ciclo por grupo: precio por actividad, volatilidad y efecto dominó, con el valor base según integrantes; los cambios son silenciosos
function ciclo() {
  const avisos = [];
  for (const [g, gs] of Object.entries(estado().grupos)) {
    const activo = gs.actividad.acumulada > 0;
    const sesgo = calcularSesgo(gs.actividad);
    if (!E.activa(g)) continue;
    const claves = activas(g);
    const dominio = Object.fromEntries(claves.map(k => [k, 0]));
    for (const origen of claves) {
      for (const [destino, factor] of Object.entries(CATALOGO[origen].relaciones)) {
        if (destino in dominio) dominio[destino] += gs.empresas[origen].cambio * factor;
      }
    }
    for (const k of claves) {
      const emp = gs.empresas[k];
      emitir(emp, g, k, avisos, activo);
      reajustarBase(emp, k, gs.miembros);
      const antes = emp.precio;
      const pct = variacionAzar(CATALOGO[k].volatilidad) + sesgo + dominio[k];
      emp.precio = clamp(round2(antes * (1 + pct / 100)), emp.piso, emp.techo);
      emp.enPiso = emp.precio <= emp.piso ? emp.enPiso + 1 : 0;
      if (emp.enPiso >= RESTRUCTURA_CICLOS) {
        emp.precio = emp.base;
        emp.enPiso = 0;
      }
      emp.cambio = redondear1(porcentaje(antes, emp.precio));
      emp.historial = [...emp.historial, emp.precio].slice(-MAX_PRECIOS);
      if (emp.precio >= SPLIT_DESDE) dividir(g, k);
    }
    ejecutarOrdenes(g, avisos);
  }
  guardar();
  return avisos;
}

// Dividendos de cierre: cada acción activa paga un % de su precio a quien la tenga en el grupo
function pagarDividendos(g) {
  const gs = grupo(g);
  let total = 0;
  let inversores = 0;
  for (const p of Object.values(estado().portafolios[g] || {})) {
    let pagado = 0;
    for (const k of activas(g)) {
      const pos = p.posiciones[k];
      const div = CATALOGO[k].dividendo;
      const monto = pos && div > 0 ? Math.floor(pos.cantidad * gs.empresas[k].precio * div) : 0;
      if (monto > 0) { E.cobrar(g, p.jid, monto); pagado += monto; }
    }
    if (pagado > 0) { total += pagado; inversores++; }
  }
  return { total, inversores };
}

// Cierre de jornada por grupo: subida, caída, mejor ganancia del día y dividendos
function cierre() {
  const avisos = [];
  for (const [g, gs] of Object.entries(estado().grupos)) {
    if (!E.activa(g) || !activas(g).length) continue;
    const cambios = activas(g).map(k => ({
      nombre: CATALOGO[k].nombre,
      pct: redondear1(porcentaje(gs.empresas[k].cierreAnterior, gs.empresas[k].precio)),
    })).sort((a, b) => b.pct - a.pct);
    const div = pagarDividendos(g);
    const portafolios = Object.values(estado().portafolios[g] || {});
    const mejor = portafolios.filter(p => p.gananciaDia > 0).sort((a, b) => b.gananciaDia - a.gananciaDia)[0];
    for (const p of portafolios) p.gananciaDia = 0;

    const lineas = [
      '🔔 *Cierre de jornada*',
      `📈 Mayor subida: *${cambios[0].nombre}* (${flecha(cambios[0].pct)})`,
      `📉 Mayor caída: *${cambios.at(-1).nombre}* (${flecha(cambios.at(-1).pct)})`,
    ];
    const mentions = [];
    if (mejor) { lineas.push(`🏆 Mejor ganancia del día: @${U.userNum(mejor.jid)} (+${mejor.gananciaDia} monedas)`); mentions.push(mejor.jid); }
    if (div.total > 0) lineas.push(`💵 Dividendos: ${div.total} monedas para ${div.inversores} inversor(es)`);
    avisos.push(aviso(g, lineas.join('\n'), mentions));
  }
  for (const gs of Object.values(estado().grupos)) {
    for (const emp of Object.values(gs.empresas)) emp.cierreAnterior = emp.precio;
  }
  guardar();
  return avisos;
}

async function enviar(sock, avisos) {
  for (const a of avisos) {
    await sock.sendMessage(a.groupJid, { text: a.texto, mentions: a.mentions }).catch(e => console.error('[MERCADO]', e.message));
  }
}

// Integrantes de cada grupo con empresas: el valor base sube o baja con ellos
// Integrantes de cada grupo: el valor base sube o baja con ellos. Crea el estado del grupo si hace falta.
async function refrescarMiembros(sock, g) {
  if (!E.activa(g)) return;
  const meta = await sock.groupMetadata(g).catch(() => null);
  if (!meta?.participants) return;
  const gs = estado().grupos[g] || (estado().grupos[g] = nuevoGrupo());
  gs.miembros = meta.participants.length;
  guardar();
}

async function actualizarMiembros(sock) {
  for (const g of Object.keys(estado().grupos)) await refrescarMiembros(sock, g);
}

async function tick(sock) {
  const e = estado();
  if (Date.now() - e.cicloUltimo >= CICLO_MS) {
    e.cicloUltimo = Date.now();
    await actualizarMiembros(sock);
    await enviar(sock, ciclo());
  }
  const hora = horaBogota();
  if (hora.minutos >= CIERRE_MINUTO && e.cierreFecha !== hora.fecha) {
    e.cierreFecha = hora.fecha;
    await enviar(sock, cierre());
  }
}

let sockActual = null;
let timer = null;

function attach(sock) {
  sockActual = sock;
  if (!timer) timer = setInterval(() => {
    if (sockActual) tick(sockActual).catch(e => console.error('[MERCADO]', e));
  }, TICK_MS);
}

function detach() {
  clearInterval(timer);
  timer = null;
  sockActual = null;
}

function nivelActividad({ media }) {
  const r = media / REF_ACTIVIDAD;
  const nivel = r >= 1.2 ? '🔥 alta' : r <= 0.8 ? '💤 baja' : '• normal';
  return `${nivel} (~${Math.round(media)} mensajes por ciclo)`;
}

function listaGlobal() {
  if (!Object.keys(CATALOGO).length) return '🏢 Aún no hay empresas registradas.';
  const lineas = Object.entries(CATALOGO).map(([k, e]) => {
    const icono = e.volatilidad === 'volatil' ? '⚡' : '🛡️';
    const div = e.dividendo > 0 ? `${e.dividendo * 100}% al cierre` : 'sin dividendo';
    return `${icono} *${e.nombre}* (\`${k}\`) · ${e.monedasPorIntegrante} monedas por integrante · ${div}`;
  });
  return `🏢 *Empresas disponibles*\n${lineas.join('\n')}\n\nCada grupo tiene su propio precio, según sus integrantes y su actividad. Un admin añade empresas con *!empresa add <nombre>*.`;
}

// Foto de perfil de la empresa: data/empresas/<clave>.(jpg|jpeg|png|webp). Si no existe, se muestra solo el texto.
function imagenEmpresa(clave) {
  const dir = path.join(__dirname, '..', 'data', 'empresas');
  for (const ext of ['jpg', 'jpeg', 'png', 'webp']) {
    const archivo = path.join(dir, `${clave}.${ext}`);
    if (fs.existsSync(archivo)) return fs.readFileSync(archivo);
  }
  return null;
}

// Valor de la empresa en el grupo y de sus acciones (solo se muestra cuando alguien lo pide)
function valorEmpresa(g, entrada) {
  const clave = claveDe(entrada);
  if (!clave) return { error: NO_EMPRESA };
  activas(g);
  const gs = grupo(g);
  const emp = gs?.empresas[clave];
  if (!emp?.activa) return { error: `*${CATALOGO[clave].nombre}* no está en este grupo.` };
  const enCirculacion = emp.emitidas - emp.stock;
  const texto = [
    `🏢 *${CATALOGO[clave].nombre}* · ${CATALOGO[clave].volatilidad === 'volatil' ? 'volátil ⚡' : 'estable 🛡️'}`,
    `Dividendo al cierre: ${CATALOGO[clave].dividendo > 0 ? `${CATALOGO[clave].dividendo * 100}%` : 'ninguno'}`,
    `Integrantes del grupo: ${gs.miembros} · Actividad: ${nivelActividad(gs.actividad)}`,
    `Valor de la empresa: *${round2(emp.precio * TOTAL_ACCIONES)}* monedas`,
    `Precio por acción: *${emp.precio}* (base ${emp.base}) · Hoy ${flecha(redondear1(porcentaje(emp.cierreAnterior, emp.precio)))}`,
    `Acciones: ${TOTAL_ACCIONES} en total · ${enCirculacion} repartidas (${porcentajeDeTotal(enCirculacion)}%) · ${emp.stock} en el mercado`,
  ];
  const dueños = Object.values(estado().portafolios[g] || {})
    .filter(p => p.posiciones[clave])
    .sort((a, b) => b.posiciones[clave].cantidad - a.posiciones[clave].cantidad);
  if (dueños.length) {
    texto.push('', '👥 *Dueños de acciones*');
    for (const p of dueños) {
      const c = p.posiciones[clave].cantidad;
      texto.push(`• @${U.userNum(p.jid)}: ${c} acciones (${porcentajeDeTotal(c)}%)`);
    }
  }
  return { texto: texto.join('\n'), mentions: dueños.map(p => p.jid), imagen: imagenEmpresa(clave) };
}

function resumenGrupo(g) {
  const claves = activas(g);
  if (!claves.length) return 'ℹ️ Este grupo no negocia ninguna empresa. Un admin usa *!empresa add <clave>*.';
  const gs = grupo(g);
  const lineas = claves.map(k => {
    const emp = gs.empresas[k];
    const icono = CATALOGO[k].volatilidad === 'volatil' ? '⚡' : '🛡️';
    const repartido = porcentajeDeTotal(emp.emitidas - emp.stock);
    return `${icono} *${CATALOGO[k].nombre}* · ${emp.precio} · ${flecha(redondear1(porcentaje(emp.cierreAnterior, emp.precio)))} · ${repartido}% repartido`;
  });
  return `📊 *Mercado*\n${lineas.join('\n')}\n\nActividad del grupo: ${nivelActividad(gs.actividad)}`;
}

function resumenCartera(g, jid) {
  const p = portafolio(g, jid);
  const claves = Object.keys(p.posiciones);
  const saldo = E.perfil(g, jid).saldo;
  if (!claves.length) return `💼 Sin acciones. Cartera: ${saldo} monedas.`;
  let valorTotal = 0;
  const lineas = claves.map(k => {
    const pos = p.posiciones[k];
    const precio = empresa(g, k)?.precio ?? 0;
    const valor = pos.cantidad * precio;
    const pnl = Math.round(valor - pos.cantidad * pos.costo);
    valorTotal += valor;
    return `• *${CATALOGO[k].nombre}* ×${pos.cantidad} · valor ${valor} · ${pnl >= 0 ? '+' : ''}${pnl}`;
  });
  const ordenes = p.ordenes.length ? `\n📑 Órdenes activas: ${p.ordenes.length}` : '';
  return `💼 *Cartera*\n${lineas.join('\n')}\n\nAcciones: ${valorTotal} · Efectivo: ${saldo}\nGanancia realizada: ${p.realizado >= 0 ? '+' : ''}${p.realizado}${ordenes}`;
}

function historialCartera(g, jid) {
  const p = portafolio(g, jid);
  if (!p.historial.length) return '📜 Aún no has operado en el mercado.';
  const lineas = p.historial.map(h => {
    if (h.tipo.startsWith('transferencia')) return `• 🔁 ${h.tipo === 'transferencia enviada' ? 'Enviaste' : 'Recibiste'} ${h.n} ${CATALOGO[h.clave].nombre}`;
    const extra = h.tipo === 'venta' ? ` · ${h.ganancia >= 0 ? '+' : ''}${h.ganancia}` : '';
    return `• ${h.tipo === 'compra' ? '🛒 Compra' : '💰 Venta'} ${h.n} ${CATALOGO[h.clave].nombre} a ${h.precio} (${h.total})${extra}`;
  });
  return `📜 *Últimas operaciones*\n${lineas.join('\n')}`;
}

function listarOrdenes(g, jid) {
  const p = portafolio(g, jid);
  if (!p.ordenes.length) return '📑 No tienes órdenes activas.';
  const lineas = p.ordenes.map(o => `#${o.id} · ${o.tipo === 'comprar' ? 'Comprar' : 'Vender'} ${o.n} ${CATALOGO[o.clave].nombre} ${o.tipo === 'comprar' ? 'si baja a' : 'si baja de'} ${o.limite}`);
  return `📑 *Órdenes activas*\n${lineas.join('\n')}`;
}

module.exports = {
  claveDe, crearEmpresa, activar, desactivar, activas, refrescarMiembros, registrarActividad, comprar, comprarPorMonto, vender, tenencia, transferir, cantidadAcciones, misAcciones, valorEmpresa,
  modoTest, setModoTest,
  crearOrden, cancelarOrden,
  listaGlobal, resumenGrupo, resumenCartera, historialCartera, listarOrdenes,
  attach, detach, tick, ciclo, cierre, VENTA_ESPERA_MS, COMISION,
};
