const U = require('./utils');
const E = require('./economy');

// Empresas globales. Cada grupo elige cuáles negocia (grupos[groupJid]) y cada persona tiene su portafolio por grupo.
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

const EMPRESAS_BASE = {
  banco: { nombre: 'BancoNorte', volatilidad: 'estable', precio: 1000, dividendo: 0.02, relaciones: {} },
  energia: { nombre: 'EnerGo', volatilidad: 'estable', precio: 800, dividendo: 0.025, relaciones: { mineria: 0.3, cyber: 0.1 } },
  agro: { nombre: 'AgroVida', volatilidad: 'estable', precio: 300, dividendo: 0.03, relaciones: {} },
  cyber: { nombre: 'CyberCorp', volatilidad: 'volatil', precio: 500, dividendo: 0, relaciones: {} },
  mineria: { nombre: 'MineraAzul', volatilidad: 'volatil', precio: 400, dividendo: 0, relaciones: {} },
  cripto: { nombre: 'CryptoPeso', volatilidad: 'volatil', precio: 200, dividendo: 0, relaciones: {} },
};

function horaBogota(ms = Date.now()) {
  const d = new Date(ms - 5 * 60 * 60 * 1000);
  return { fecha: d.toISOString().slice(0, 10), minutos: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

function nuevoEstado() {
  const empresas = {};
  for (const [clave, e] of Object.entries(EMPRESAS_BASE)) {
    empresas[clave] = {
      ...e, base: e.precio, piso: Math.round(e.precio * 0.2), techo: e.precio * 6,
      historial: [e.precio], cambio: 0, cierreAnterior: e.precio, actividad: 0, enPiso: 0,
    };
  }
  return { empresas, grupos: {}, portafolios: {}, cicloUltimo: Date.now(), cierreFecha: horaBogota().fecha };
}

let datos = null;
const estado = () => datos || (datos = U.loadJSON(ARCHIVO, null) || nuevoEstado());
const guardar = () => U.saveJSON(ARCHIVO, estado());

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const redondear1 = n => Math.round(n * 10) / 10;
const porcentaje = (de, a) => (a - de) / de * 100;
const flecha = pct => (pct > 0 ? `▲ +${pct}%` : pct < 0 ? `▼ ${pct}%` : '• 0%');

// Acepta la clave (banco) o el nombre (BancoNorte), sin importar mayúsculas ni espacios
function claveDe(texto) {
  const t = U.normalizeText(texto || '').replace(/\s+/g, '');
  const empresas = estado().empresas;
  return Object.keys(empresas).find(k => k === t || U.normalizeText(empresas[k].nombre).replace(/\s+/g, '') === t) || null;
}

function activas(groupJid) {
  return estado().grupos[groupJid] || [];
}

function activar(groupJid, clave) {
  const lista = activas(groupJid);
  if (lista.includes(clave)) return false;
  estado().grupos[groupJid] = [...lista, clave];
  guardar();
  return true;
}

function desactivar(groupJid, clave) {
  const lista = activas(groupJid);
  if (!lista.includes(clave)) return false;
  estado().grupos[groupJid] = lista.filter(k => k !== clave);
  guardar();
  return true;
}

function portafolio(groupJid, jid) {
  const e = estado();
  const num = U.userNum(jid);
  const grupo = e.portafolios[groupJid] || (e.portafolios[groupJid] = {});
  return grupo[num] || (grupo[num] = { jid, posiciones: {}, historial: [], ordenes: [], siguienteOrden: 1, realizado: 0, gananciaDia: 0 });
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

function comprar(groupJid, jid, entrada, n) {
  const clave = claveDe(entrada);
  if (!clave) return { error: 'No existe esa empresa. Mira la lista con *!empresa list*.' };
  const emp = estado().empresas[clave];
  if (!activas(groupJid).includes(clave)) return { error: `*${emp.nombre}* no está en este grupo. Un admin la añade con *!empresa add ${clave}*.` };
  const total = n * emp.precio;
  const saldo = E.perfil(groupJid, jid).saldo;
  if (saldo < total) return { error: `Necesitas *${total}* monedas en la cartera para comprar ${n}. Tienes ${saldo}.` };
  E.cobrar(groupJid, jid, -total);
  const p = portafolio(groupJid, jid);
  const pos = p.posiciones[clave] || { cantidad: 0, costo: 0, ultimaCompra: 0 };
  pos.costo = (pos.cantidad * pos.costo + total) / (pos.cantidad + n);
  pos.cantidad += n;
  pos.ultimaCompra = Date.now();
  p.posiciones[clave] = pos;
  registrar(p, { tipo: 'compra', clave, n, precio: emp.precio, total });
  emp.actividad += 1;
  guardar();
  return { nombre: emp.nombre, n, precio: emp.precio, total };
}

function vender(groupJid, jid, entrada, n) {
  const clave = claveDe(entrada);
  if (!clave) return { error: 'No existe esa empresa. Mira la lista con *!empresa list*.' };
  const emp = estado().empresas[clave];
  const p = portafolio(groupJid, jid);
  const pos = p.posiciones[clave];
  if (!pos || pos.cantidad < n) return { error: `Solo tienes *${pos?.cantidad || 0}* acciones de ${emp.nombre}.` };
  const espera = VENTA_ESPERA_MS - (Date.now() - pos.ultimaCompra);
  if (espera > 0) return { error: `Acabas de comprar. Puedes vender en ${E.formatoTiempo(espera)}.` };
  const bruto = n * emp.precio;
  const comision = Math.floor(bruto * COMISION);
  const neto = bruto - comision;
  const ganancia = Math.round(neto - n * pos.costo);
  E.cobrar(groupJid, jid, neto);
  pos.cantidad -= n;
  if (pos.cantidad === 0) delete p.posiciones[clave];
  p.realizado += ganancia;
  p.gananciaDia += ganancia;
  registrar(p, { tipo: 'venta', clave, n, precio: emp.precio, total: neto, ganancia });
  emp.actividad -= 1;
  guardar();
  return { nombre: emp.nombre, n, precio: emp.precio, comision, neto, ganancia };
}

function tenencia(groupJid, jid, entrada) {
  const clave = claveDe(entrada);
  return clave ? portafolio(groupJid, jid).posiciones[clave]?.cantidad || 0 : 0;
}

function crearOrden(groupJid, jid, tipo, entrada, n, limite) {
  const clave = claveDe(entrada);
  if (!clave) return { error: 'No existe esa empresa. Mira la lista con *!empresa list*.' };
  if (!activas(groupJid).includes(clave)) return { error: `Esa empresa no está en este grupo.` };
  const p = portafolio(groupJid, jid);
  if (p.ordenes.length >= MAX_ORDENES) return { error: `Solo puedes tener ${MAX_ORDENES} órdenes activas.` };
  if (tipo === 'vender' && (p.posiciones[clave]?.cantidad || 0) < n) return { error: `Solo tienes *${p.posiciones[clave]?.cantidad || 0}* acciones de esa empresa.` };
  const orden = { id: p.siguienteOrden++, tipo, clave, n, limite };
  p.ordenes.push(orden);
  guardar();
  return { ...orden, nombre: estado().empresas[clave].nombre };
}

function cancelarOrden(groupJid, jid, id) {
  const p = portafolio(groupJid, jid);
  const antes = p.ordenes.length;
  p.ordenes = p.ordenes.filter(o => o.id !== id);
  if (p.ordenes.length === antes) return false;
  guardar();
  return true;
}

// Ejecuta las órdenes cuyo límite se cumple. Compra si el precio baja hasta el límite; vende si baja de él (stop-loss).
function ejecutarOrdenes(avisos) {
  for (const [groupJid, grupo] of Object.entries(estado().portafolios)) {
    for (const p of Object.values(grupo)) {
      const restantes = [];
      for (const o of p.ordenes) {
        const emp = estado().empresas[o.clave];
        if (!activas(groupJid).includes(o.clave)) continue;
        if (emp.precio > o.limite) { restantes.push(o); continue; }
        const r = o.tipo === 'comprar' ? comprar(groupJid, p.jid, o.clave, o.n) : vender(groupJid, p.jid, o.clave, o.n);
        if (r.error) continue;
        avisos.ordenes.push({
          groupJid, mentions: [p.jid],
          texto: `📑 Orden #${o.id} ejecutada: @${U.userNum(p.jid)} ${o.tipo === 'comprar' ? 'compró' : 'vendió'} *${o.n}* ${emp.nombre} a *${emp.precio}*.`,
        });
      }
      p.ordenes = restantes;
    }
  }
  guardar();
}

// Pone a la mitad el precio, la base, los límites y el historial; duplica las acciones de cada portafolio
function dividir(clave, emp) {
  const mitad = n => Math.round(n / 2);
  emp.precio = mitad(emp.precio);
  emp.base = mitad(emp.base);
  emp.piso = mitad(emp.piso);
  emp.techo = mitad(emp.techo);
  emp.cierreAnterior = mitad(emp.cierreAnterior);
  emp.historial = emp.historial.map(mitad);
  for (const grupo of Object.values(estado().portafolios)) {
    for (const p of Object.values(grupo)) {
      const pos = p.posiciones[clave];
      if (pos) { pos.cantidad *= 2; pos.costo /= 2; }
    }
  }
}

// Un ciclo: recalcula precios (volatilidad, actividad, efecto dominó), aplica splits y reestructuraciones y ejecuta órdenes
function ciclo() {
  const e = estado();
  const claves = Object.keys(e.empresas);
  const dominio = Object.fromEntries(claves.map(k => [k, 0]));
  for (const origen of claves) {
    for (const [destino, factor] of Object.entries(e.empresas[origen].relaciones)) {
      if (destino in dominio) dominio[destino] += e.empresas[origen].cambio * factor;
    }
  }
  const avisos = { globales: [], ordenes: [] };
  for (const k of claves) {
    const emp = e.empresas[k];
    const antes = emp.precio;
    const sesgo = clamp(emp.actividad * 0.5, -3, 3);
    const pct = variacionAzar(emp.volatilidad) + sesgo + dominio[k];
    emp.precio = clamp(Math.round(antes * (1 + pct / 100)), emp.piso, emp.techo);
    emp.actividad = 0;
    emp.enPiso = emp.precio <= emp.piso ? emp.enPiso + 1 : 0;
    if (emp.enPiso >= RESTRUCTURA_CICLOS) {
      emp.precio = emp.base;
      emp.enPiso = 0;
      avisos.globales.push({ clave: k, texto: `🔄 *${emp.nombre}* entra en reestructuración: su precio vuelve a *${emp.base}*.` });
    }
    emp.cambio = redondear1(porcentaje(antes, emp.precio));
    emp.historial = [...emp.historial, emp.precio].slice(-MAX_PRECIOS);
    if (Math.abs(emp.cambio) >= AVISO_VARIACION) {
      avisos.globales.push({ clave: k, texto: `${emp.cambio > 0 ? '🚀' : '💥'} *${emp.nombre}* ${emp.cambio > 0 ? 'se dispara' : 'se desploma'} ${flecha(emp.cambio).split(' ')[1]} (ahora ${emp.precio}).` });
    }
    if (emp.precio >= SPLIT_DESDE) {
      dividir(k, emp);
      avisos.globales.push({ clave: k, texto: `✂️ *${emp.nombre}* hace split 2x: cada acción pasa a valer *${emp.precio}*.` });
    }
  }
  ejecutarOrdenes(avisos.ordenes);
  guardar();
  return avisos;
}

// Dividendos de cierre: cada acción paga un % de su precio a quien la tenga en el grupo
function pagarDividendos(groupJid, claves) {
  const e = estado();
  let total = 0;
  let inversores = 0;
  for (const p of Object.values(e.portafolios[groupJid] || {})) {
    let pagado = 0;
    for (const k of claves) {
      const pos = p.posiciones[k];
      const emp = e.empresas[k];
      const monto = pos && emp.dividendo > 0 ? Math.floor(pos.cantidad * emp.precio * emp.dividendo) : 0;
      if (monto > 0) { E.cobrar(groupJid, p.jid, monto); pagado += monto; }
    }
    if (pagado > 0) { total += pagado; inversores++; }
  }
  return { total, inversores };
}

// Cierre de jornada: resumen por grupo (subida, caída, mejor ganancia del día) y dividendos
function cierre() {
  const e = estado();
  const avisos = [];
  for (const [groupJid, claves] of Object.entries(e.grupos)) {
    if (!claves.length || !E.activa(groupJid)) continue;
    const cambios = claves.map(k => ({ emp: e.empresas[k], pct: redondear1(porcentaje(e.empresas[k].cierreAnterior, e.empresas[k].precio)) }))
      .sort((a, b) => b.pct - a.pct);
    const div = pagarDividendos(groupJid, claves);
    const portafolios = Object.values(e.portafolios[groupJid] || {});
    const mejor = portafolios.filter(p => p.gananciaDia > 0).sort((a, b) => b.gananciaDia - a.gananciaDia)[0];
    for (const p of portafolios) p.gananciaDia = 0;

    const lineas = [`🔔 *Cierre de jornada*`, `📈 Mayor subida: *${cambios[0].emp.nombre}* (${flecha(cambios[0].pct)})`, `📉 Mayor caída: *${cambios.at(-1).emp.nombre}* (${flecha(cambios.at(-1).pct)})`];
    const mentions = [];
    if (mejor) { lineas.push(`🏆 Mejor ganancia del día: @${U.userNum(mejor.jid)} (+${mejor.gananciaDia} monedas)`); mentions.push(mejor.jid); }
    if (div.total > 0) lineas.push(`💵 Dividendos: ${div.total} monedas para ${div.inversores} inversor(es)`);
    avisos.push({ groupJid, texto: lineas.join('\n'), mentions });
  }
  for (const emp of Object.values(e.empresas)) emp.cierreAnterior = emp.precio;
  guardar();
  return avisos;
}

async function difundir(sock, globales) {
  if (!globales.length) return;
  for (const [groupJid, claves] of Object.entries(estado().grupos)) {
    if (!E.activa(groupJid)) continue;
    const texto = globales.filter(a => claves.includes(a.clave)).map(a => a.texto);
    if (!texto.length) continue;
    await sock.sendMessage(groupJid, { text: `📊 *Mercado*\n${texto.join('\n')}` }).catch(e => console.error('[MERCADO]', e.message));
  }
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
    const r = ciclo();
    await difundir(sock, r.globales);
    await enviar(sock, r.ordenes);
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

function listaGlobal() {
  const lineas = Object.entries(estado().empresas).map(([k, emp]) => {
    const icono = emp.volatilidad === 'volatil' ? '⚡' : '🛡️';
    return `${icono} *${emp.nombre}* (\`${k}\`) · ${emp.precio} · ${flecha(redondear1(porcentaje(emp.cierreAnterior, emp.precio)))}`;
  });
  return `🏢 *Empresas disponibles*\n${lineas.join('\n')}\n\nUn admin las añade al grupo con *!empresa add <clave>*.`;
}

function resumenGrupo(groupJid) {
  const e = estado();
  const claves = activas(groupJid);
  if (!claves.length) return 'ℹ️ Este grupo no negocia ninguna empresa. Un admin usa *!empresa add <clave>*.';
  const lineas = claves.map(k => {
    const emp = e.empresas[k];
    return `${emp.volatilidad === 'volatil' ? '⚡' : '🛡️'} *${emp.nombre}* · ${emp.precio} · ${flecha(redondear1(porcentaje(emp.cierreAnterior, emp.precio)))}`;
  });
  return `📊 *Mercado*\n${lineas.join('\n')}`;
}

function resumenCartera(groupJid, jid) {
  const e = estado();
  const p = portafolio(groupJid, jid);
  const claves = Object.keys(p.posiciones);
  const saldo = E.perfil(groupJid, jid).saldo;
  if (!claves.length) return `💼 Sin acciones. Cartera: ${saldo} monedas.`;
  let valorTotal = 0;
  const lineas = claves.map(k => {
    const pos = p.posiciones[k];
    const emp = e.empresas[k];
    const valor = pos.cantidad * emp.precio;
    const pnl = Math.round(valor - pos.cantidad * pos.costo);
    valorTotal += valor;
    return `• *${emp.nombre}* ×${pos.cantidad} · valor ${valor} · ${pnl >= 0 ? '+' : ''}${pnl}`;
  });
  const ordenes = p.ordenes.length ? `\n📑 Órdenes activas: ${p.ordenes.length}` : '';
  return `💼 *Cartera*\n${lineas.join('\n')}\n\nAcciones: ${valorTotal} · Efectivo: ${saldo}\nGanancia realizada: ${p.realizado >= 0 ? '+' : ''}${p.realizado}${ordenes}`;
}

function historialCartera(groupJid, jid) {
  const p = portafolio(groupJid, jid);
  if (!p.historial.length) return '📜 Aún no has operado en el mercado.';
  const lineas = p.historial.map(h => {
    const nombre = estado().empresas[h.clave].nombre;
    const extra = h.tipo === 'venta' ? ` · ${h.ganancia >= 0 ? '+' : ''}${h.ganancia}` : '';
    return `• ${h.tipo === 'compra' ? '🛒 Compra' : '💰 Venta'} ${h.n} ${nombre} a ${h.precio} (${h.total})${extra}`;
  });
  return `📜 *Últimas operaciones*\n${lineas.join('\n')}`;
}

function listarOrdenes(groupJid, jid) {
  const p = portafolio(groupJid, jid);
  if (!p.ordenes.length) return '📑 No tienes órdenes activas.';
  const lineas = p.ordenes.map(o => `#${o.id} · ${o.tipo === 'comprar' ? 'Comprar' : 'Vender'} ${o.n} ${estado().empresas[o.clave].nombre} ${o.tipo === 'comprar' ? 'si baja a' : 'si baja de'} ${o.limite}`);
  return `📑 *Órdenes activas*\n${lineas.join('\n')}`;
}

module.exports = {
  claveDe, activar, desactivar, activas, comprar, vender, tenencia, crearOrden, cancelarOrden,
  listaGlobal, resumenGrupo, resumenCartera, historialCartera, listarOrdenes,
  attach, detach, tick, ciclo, cierre, VENTA_ESPERA_MS, COMISION,
};
