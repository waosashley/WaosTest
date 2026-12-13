const U = require('./utils');
const E = require('./economy');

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
const AVISO_VARIACION = 20;
// Sesgo por actividad: la media móvil de mensajes por ciclo frente a una referencia fija (un grupo normal)
const REF_ACTIVIDAD = 20;
const SENSIBILIDAD_ACTIVIDAD = 2;
const SESGO_MAX = 3;
// Peso del ciclo actual en la media móvil de actividad del grupo
const PESO_MEDIA = 0.3;

const CATALOGO = {
  banco: { nombre: 'BancoNorte', volatilidad: 'estable', precio: 1000, dividendo: 0.02, relaciones: {} },
  energia: { nombre: 'EnerGo', volatilidad: 'estable', precio: 800, dividendo: 0.025, relaciones: { mineria: 0.3, cyber: 0.1 } },
  agro: { nombre: 'AgroVida', volatilidad: 'estable', precio: 300, dividendo: 0.03, relaciones: {} },
  cyber: { nombre: 'CyberCorp', volatilidad: 'volatil', precio: 500, dividendo: 0, relaciones: {} },
  mineria: { nombre: 'MineraAzul', volatilidad: 'volatil', precio: 400, dividendo: 0, relaciones: {} },
  cripto: { nombre: 'CryptoPeso', volatilidad: 'volatil', precio: 200, dividendo: 0, relaciones: {} },
};

const NO_EMPRESA = 'No existe esa empresa. Mira la lista con *!empresa list*.';

function horaBogota(ms = Date.now()) {
  const d = new Date(ms - 5 * 60 * 60 * 1000);
  return { fecha: d.toISOString().slice(0, 10), minutos: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

function nuevaEmpresa(clave) {
  const precio = CATALOGO[clave].precio;
  return {
    activa: true, precio, base: precio, piso: Math.round(precio * 0.2), techo: precio * 6,
    historial: [precio], cambio: 0, cierreAnterior: precio, enPiso: 0,
  };
}

const nuevoGrupo = () => ({ empresas: {}, actividad: { acumulada: 0, media: 0 } });

function nuevoEstado() {
  return { grupos: {}, portafolios: {}, cicloUltimo: Date.now(), cierreFecha: horaBogota().fecha };
}

let datos = null;
function estado() {
  if (!datos) {
    datos = U.loadJSON(ARCHIVO, null) || nuevoEstado();
    // Versión anterior: el grupo guardaba solo la lista de claves y los precios eran globales
    for (const [g, v] of Object.entries(datos.grupos)) {
      if (Array.isArray(v)) datos.grupos[g] = { ...nuevoGrupo(), empresas: Object.fromEntries(v.map(k => [k, nuevaEmpresa(k)])) };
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
const activas = g => {
  const gs = grupo(g);
  return gs ? Object.keys(gs.empresas).filter(k => gs.empresas[k].activa) : [];
};
const estaActiva = (g, k) => activas(g).includes(k);

// Acepta la clave (banco) o el nombre (BancoNorte), sin importar mayúsculas ni espacios
function claveDe(texto) {
  const t = U.normalizeText(texto || '').replace(/\s+/g, '');
  return Object.keys(CATALOGO).find(k => k === t || U.normalizeText(CATALOGO[k].nombre).replace(/\s+/g, '') === t) || null;
}

function activar(g, k) {
  const gs = estado().grupos[g] || (estado().grupos[g] = nuevoGrupo());
  const emp = gs.empresas[k];
  if (emp?.activa) return false;
  gs.empresas[k] = emp ? { ...emp, activa: true } : nuevaEmpresa(k);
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

function comprar(g, jid, entrada, n) {
  const clave = claveDe(entrada);
  if (!clave) return { error: NO_EMPRESA };
  const nombre = CATALOGO[clave].nombre;
  if (!estaActiva(g, clave)) return { error: `*${nombre}* no está en este grupo. Un admin la añade con *!empresa add ${clave}*.` };
  const emp = empresa(g, clave);
  const total = n * emp.precio;
  const saldo = E.perfil(g, jid).saldo;
  if (saldo < total) return { error: `Necesitas *${total}* monedas en la cartera para comprar ${n}. Tienes ${saldo}.` };
  E.cobrar(g, jid, -total);
  const p = portafolio(g, jid);
  const pos = p.posiciones[clave] || { cantidad: 0, costo: 0, ultimaCompra: 0 };
  pos.costo = (pos.cantidad * pos.costo + total) / (pos.cantidad + n);
  pos.cantidad += n;
  pos.ultimaCompra = Date.now();
  p.posiciones[clave] = pos;
  registrar(p, { tipo: 'compra', clave, n, precio: emp.precio, total });
  grupo(g).actividad.acumulada += 1;
  guardar();
  return { nombre, n, precio: emp.precio, total };
}

function vender(g, jid, entrada, n) {
  const clave = claveDe(entrada);
  if (!clave) return { error: NO_EMPRESA };
  const nombre = CATALOGO[clave].nombre;
  const p = portafolio(g, jid);
  const pos = p.posiciones[clave];
  if (!pos || pos.cantidad < n) return { error: `Solo tienes *${pos?.cantidad || 0}* acciones de ${nombre}.` };
  const espera = VENTA_ESPERA_MS - (Date.now() - pos.ultimaCompra);
  if (espera > 0) return { error: `Acabas de comprar. Puedes vender en ${E.formatoTiempo(espera)}.`, reintentar: true };
  const emp = empresa(g, clave);
  const bruto = n * emp.precio;
  const comision = Math.floor(bruto * COMISION);
  const neto = bruto - comision;
  const ganancia = Math.round(neto - n * pos.costo);
  E.cobrar(g, jid, neto);
  pos.cantidad -= n;
  if (pos.cantidad === 0) delete p.posiciones[clave];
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
  const mitad = n => Math.round(n / 2);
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

// Un ciclo por grupo: precios según volatilidad, actividad del grupo y efecto dominó; luego splits, reestructuraciones y órdenes
function ciclo() {
  const avisos = [];
  for (const [g, gs] of Object.entries(estado().grupos)) {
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
      const nombre = CATALOGO[k].nombre;
      const antes = emp.precio;
      const pct = variacionAzar(CATALOGO[k].volatilidad) + sesgo + dominio[k];
      emp.precio = clamp(Math.round(antes * (1 + pct / 100)), emp.piso, emp.techo);
      emp.enPiso = emp.precio <= emp.piso ? emp.enPiso + 1 : 0;
      if (emp.enPiso >= RESTRUCTURA_CICLOS) {
        emp.precio = emp.base;
        emp.enPiso = 0;
        avisos.push(aviso(g, `🔄 *${nombre}* entra en reestructuración: su precio vuelve a *${emp.base}*.`));
      }
      emp.cambio = redondear1(porcentaje(antes, emp.precio));
      emp.historial = [...emp.historial, emp.precio].slice(-MAX_PRECIOS);
      if (Math.abs(emp.cambio) >= AVISO_VARIACION) {
        const subio = emp.cambio > 0;
        avisos.push(aviso(g, `${subio ? '🚀' : '💥'} *${nombre}* ${subio ? 'se dispara' : 'se desploma'} ${subio ? '+' : ''}${emp.cambio}% (ahora ${emp.precio}).`));
      }
      if (emp.precio >= SPLIT_DESDE) {
        dividir(g, k);
        avisos.push(aviso(g, `✂️ *${nombre}* hace split 2x: cada acción pasa a valer *${emp.precio}*.`));
      }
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

async function tick(sock) {
  const e = estado();
  if (Date.now() - e.cicloUltimo >= CICLO_MS) {
    e.cicloUltimo = Date.now();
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
  const lineas = Object.entries(CATALOGO).map(([k, e]) => {
    const icono = e.volatilidad === 'volatil' ? '⚡' : '🛡️';
    const div = e.dividendo > 0 ? `${e.dividendo * 100}% al cierre` : 'sin dividendo';
    return `${icono} *${e.nombre}* (\`${k}\`) · inicia en ${e.precio} · ${div}`;
  });
  return `🏢 *Empresas disponibles*\n${lineas.join('\n')}\n\nCada grupo tiene su propio precio, que depende de su actividad. Un admin las añade con *!empresa add <clave>*.`;
}

function resumenGrupo(g) {
  const claves = activas(g);
  if (!claves.length) return 'ℹ️ Este grupo no negocia ninguna empresa. Un admin usa *!empresa add <clave>*.';
  const gs = grupo(g);
  const lineas = claves.map(k => {
    const emp = gs.empresas[k];
    const icono = CATALOGO[k].volatilidad === 'volatil' ? '⚡' : '🛡️';
    return `${icono} *${CATALOGO[k].nombre}* · ${emp.precio} · ${flecha(redondear1(porcentaje(emp.cierreAnterior, emp.precio)))}`;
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
    const precio = empresa(g, k)?.precio ?? CATALOGO[k].precio;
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
  claveDe, activar, desactivar, activas, registrarActividad, comprar, vender, tenencia, crearOrden, cancelarOrden,
  listaGlobal, resumenGrupo, resumenCartera, historialCartera, listarOrdenes,
  attach, detach, tick, ciclo, cierre, VENTA_ESPERA_MS, COMISION,
};
