const fs = require('fs');
const path = require('path');
const pino = require('pino');
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const Topdf = require('../plugins/topdf');
const U = require('./utils');
const Only = require('./only');
const VerUnaVez = require('./verunavez');
const NOMBRES = require('./nombres');
const SU = require('./subusuarios');
const Reaccion = require('./reaccion');
const { instalarMetadatosStickers } = require('./stickermeta');
const { partesComando, colaPorChat } = require('./ruta-comandos');
const BotBans = require('./botbans');
const Acceso = require('./acceso');
const BanBot = require('./banbot');
const BMutes = require('./bmutes');
const { crearReconexion } = require('./reconexion');
const { crearCacheGrupos } = require('./cachegrupos');

const CARPETA = path.join(__dirname, '..', 'auth_subbot');
// En el subbot, todos los comandos (privado y grupo) son silenciosos: no envían texto, error ni imagen informativa, solo el resultado multimedia
// Comandos cuyo resultado es texto que sí debe enviarse
const RESPUESTA_TEXTO = new Set(['chatgpt', 'test', 'bmute', 'pin', 'pinvideo', 'autoencuesta', 'playcall', 'topdf', 'view']);
// Comandos cuyo resultado es un documento que sí debe enviarse (el texto de confirmación sigue silenciado)
const RESPUESTA_DOCUMENTO = new Set(['this']);
// Comandos cuyo resultado puede ser cualquier multimedia (imagen, video, audio o documento) que sí debe enviarse
const RESPUESTA_MEDIA = new Set(['download']);
// Comandos en los que a la dueña y los owners también les llega el texto (avisos, listas y errores)
const TEXTO_A_OWNERS = new Set(['pclub', 'jam', 'jam2']);
const esError = texto => /^(❌|⚠️|Uso)/.test(texto);
const esSalidaMedia = content => !!content && ('sticker' in content || 'video' in content || 'audio' in content);
const esMediaCompleta = content => !!content && ('image' in content || 'document' in content);

let plugins = null;
let sock = null;
let turnoConexion = 0; // cambia con cada conexión nueva o apagado: invalida las que sigan a medias
const reconexion = crearReconexion({ conectar: () => conectar(), etiqueta: '[SUBBOT]' });
let getSockPrincipal = () => null;
// Subbot apagado a mano con !subapagar. Se guarda en disco para que sobreviva a reinicios.
const APAGADO_ARCHIVO = 'subbotApagado.json';
const estaApagado = () => !!U.loadJSON(APAGADO_ARCHIVO, { apagado: false }).apagado;
const marcarApagado = valor => U.saveJSON(APAGADO_ARCHIVO, { apagado: valor });

const sleep = ms => new Promise(r => setTimeout(r, ms));

function sesionRegistrada() {
  try { return !!JSON.parse(fs.readFileSync(path.join(CARPETA, 'creds.json'), 'utf8')).registered; }
  catch { return false; }
}

// Envoltorio del socket: los mensajes de solo texto (progreso) se callan; los errores van al privado del número.
function silenciar(s, selfJid, silencioso = false, respuestaTexto = false, respuestaDocumento = false, respuestaMedia = false) {
  return new Proxy(s, {
    get(obj, prop) {
      if (prop !== 'sendMessage') {
        const valor = obj[prop];
        return typeof valor === 'function' ? valor.bind(obj) : valor;
      }
      return async (jid, content, opts) => {
        if (respuestaTexto) return obj.sendMessage(jid, content, opts);
        if (silencioso) return (esSalidaMedia(content) || (respuestaDocumento && content?.document) || (respuestaMedia && esMediaCompleta(content))) ? obj.sendMessage(jid, content, opts) : { key: {} };
        const soloTexto = content && typeof content.text === 'string' && Object.keys(content).every(k => k === 'text' || k === 'edit');
        if (!soloTexto) return obj.sendMessage(jid, content, opts);
        if (esError(content.text)) return obj.sendMessage(selfJid, { text: content.text });
        return { key: {} };
      };
    },
  });
}

// Si el bot principal está en el chat, solo responde él (el subbot se calla)
async function principalEnChat(chat) {
  const principal = getSockPrincipal();
  if (!principal?.user) return false;
  const numeros = new Set([U.userNum(principal.user.id), U.userNum(principal.user.lid)].filter(Boolean));
  if (!chat.endsWith('@g.us')) return numeros.has(U.userNum(chat));
  try {
    const meta = await principal.groupMetadata(chat);
    return meta.participants.some(p => [p.id, p.lid, p.phoneNumber].some(jid => numeros.has(U.userNum(jid))));
  } catch {
    return false;
  }
}

async function manejarMensaje(s, msg) {
  if (BMutes.ignorarMensaje(msg)) return;
  VerUnaVez.registrar(msg, { yo: [s.user?.id, s.user?.lid] });
  const propio = !!msg.key?.fromMe;
  const chatGrupo = msg.key?.remoteJid;
  if (!propio && chatGrupo?.endsWith('@g.us') && Only.hayEspejo(chatGrupo) && !(await principalEnChat(chatGrupo))) {
    try { await Only.reenviarGrupo(getSockPrincipal(), msg, chatGrupo); }
    catch (e) { console.error('[SUSURRO-ESPEJO-SUBBOT]', e.message); }
  }
  // Las personas añadidas con !sub también pueden usar comandos (sin privilegios de dueña)
  const chat = msg.key.remoteJid;
  if (!chat || chat === 'status@broadcast') return;
  const esGrupo = chat.endsWith('@g.us');
  const escrito = msg.message.conversation || msg.message.extendedTextMessage?.text || '';
  const text = Topdf.pieDeFoto(msg) || U.normalizarComando(escrito);
  const partes = partesComando(text, U.getPrefix());
  if (!partes) {
    // Números y «listo» de quien tiene abierto un !topdf multi
    const persona = propio ? `${U.userNum(s.user.id)}@s.whatsapp.net` : U.getSenderJid(msg);
    if (escrito && Topdf.abierta(chat, persona) && !(await principalEnChat(chat))) await Topdf.checkAnswer(s, chat, persona, msg, escrito);
    return;
  }
  const { command, args } = partes;
  const plugin = plugins?.get(command);
  if (!plugin) return;
  const gestionUsuarios = command === 'subbot' && SU.esAccionUsuarios(args[0]);
  const identificadores = esGrupo ? [msg.key.participant, msg.key.participantAlt] : [chat, msg.key.remoteJidAlt];
  const selfJid = `${U.userNum(s.user.id)}@s.whatsapp.net`;
  const senderJid = propio ? selfJid : U.getSenderJid(msg);
  const senderPn = propio ? null : esGrupo ? msg.key.participantAlt : msg.key.remoteJidAlt;
  const isOwner = propio || U.isBotOwner(senderJid, senderPn);
  // !pclub, !jam, !jam2 y las voces: la dueña y los owners no necesitan estar en la lista
  const siempre = !!plugin.ownersSiempre && (propio || U.esDuenaPrincipal(senderJid, senderPn));
  // Cualquiera puede rechazar las llamadas del subbot, aunque no esté en su lista
  const noLlamar = plugin.name === 'playcall' && args.length === 1 && /^(on|off|stop)$/i.test(args[0]);
  if (gestionUsuarios ? !isOwner : !propio && !siempre && !noLlamar && !SU.autorizado(identificadores)) return;
  if (await principalEnChat(chat)) return;

  if (esGrupo && !isOwner) {
    const comunidad = await U.comunidadDe(s, chat).catch(() => null);
    if (BotBans.bloqueado(chat, senderJid, senderPn) || BanBot.buscar(chat, comunidad, senderJid) || U.blockedCmds[chat]?.includes(plugin.name)) return;
  }
  const isAdmin = isOwner || (esGrupo && await U.isSenderAdmin(s, chat, senderJid).catch(() => false));
  const { permite, abierto } = Acceso.mirar(plugin, { ids: [senderJid, senderPn], args, isOwner, isAdmin, subbot: true });
  if (!permite) return;
  // En privado, la otra persona del chat (si la escribe el dueño, es el chat; si no, el propio subbot)
  const chatPartner = esGrupo ? null : (propio ? (msg.key.remoteJidAlt || chat) : selfJid);
  const respuestaTexto = gestionUsuarios || (siempre && TEXTO_A_OWNERS.has(plugin.name)) || RESPUESTA_TEXTO.has(plugin.name);
  const silencioso = !respuestaTexto;
  const envuelto = silenciar(s, selfJid, silencioso, respuestaTexto, RESPUESTA_DOCUMENTO.has(plugin.name), RESPUESTA_MEDIA.has(plugin.name));
  const seg = Reaccion.seguimiento(s, chat, msg.key);
  const reply = (content, opts = {}) => { seg.marcarFallo(content?.text); return envuelto.sendMessage(chat, content, { quoted: msg, ...opts }); };
  const ejecutar = async () => {
    let huboError = false;
    try {
      await plugin.run({
        sock: envuelto, msg, groupJid: chat, senderJid, senderPn, isAdmin: isAdmin || abierto, isOwner, abierto, subbot: true,
        args, commandText: text, command, reply, getTarget: () => U.getMentionedJid(msg) || msg.message.extendedTextMessage?.contextInfo?.participant || null, plugins,
        chatPartner, pushName: msg.pushName || null,
        sockPrincipal: getSockPrincipal(),
        destinoPrivado: selfJid,
      });
    } catch (e) {
      huboError = true;
      console.error('[SUBBOT]', command, e.message);
      if (!silencioso) await s.sendMessage(selfJid, { text: '❌ Error: ' + String(e.message || e).slice(0, 150) }).catch(() => {});
    }
    await seg.terminar(huboError);
  };
  if (plugin.segundoPlano) ejecutar().catch(e => console.error('[SUBBOT]', command, e.message));
  else await ejecutar();
}

// Devuelve null si mientras se preparaba se apagó el subbot o empezó otra conexión
async function conectar() {
  const turno = ++turnoConexion;
  let auth, version;
  try {
    auth = await useMultiFileAuthState(CARPETA);
    ({ version } = await fetchLatestBaileysVersion());
  } catch (e) {
    if (turno !== turnoConexion) return null;
    throw e;
  }
  if (turno !== turnoConexion) return null;
  const { state, saveCreds } = auth;
  const cacheGrupos = crearCacheGrupos();
  // sesion.json subbotAndroid: 'business' (teléfono Android con WhatsApp Business), true (Android normal) o ausente (Chrome)
  const modo = U.loadJSON('sesion.json', {}).subbotAndroid;
  const navegador = modo === 'business' ? ['Android', 'Android Business', '14'] : modo ? ['Android', 'Android', '14'] : state.creds.registered ? ['BotAdmin', 'Chrome', '1.0.0'] : ['Ubuntu', 'Chrome', '1.0.0'];
  const s = makeWASocket({
    version, auth: state, printQRInTerminal: false,
    logger: pino({ level: 'silent' }),
    browser: navegador,
    cachedGroupMetadata: cacheGrupos.cachedGroupMetadata,
  });
  sock = s;
  s.navegador = navegador;
  cacheGrupos.instalar(s);
  instalarMetadatosStickers(s);
  s.ev.on('creds.update', saveCreds);
  s.ev.on('messages.upsert', colaPorChat(msg => manejarMensaje(s, msg), e => console.error('[SUBBOT]', e.message)));
  // Los nombres que llegan al subbot también se guardan, para que !scustom los encuentre
  s.ev.on('messages.upsert', ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const m of messages || []) {
      if (!m.key || m.key.fromMe || BMutes.ignorarMensaje(m)) continue;
      const esGrupo = m.key.remoteJid?.endsWith('@g.us');
      NOMBRES.registrar([m.key.participant, m.key.participantAlt, !esGrupo && m.key.remoteJid, m.key.remoteJidAlt], m.pushName);
    }
  });
  s.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    if (sock !== s) return;
    if (connection === 'open') {
      console.log('✅ Subbot conectado como', s.user?.id);
      reconexion.alAbrir();
      require('./playcall-sitio').alConectar('subbot');
    }
    if (connection !== 'close') return;
    sock = null;
    const codigo = lastDisconnect?.error?.output?.statusCode;
    if (codigo === DisconnectReason.loggedOut) {
      reconexion.cancelar();
      fs.rmSync(CARPETA, { recursive: true, force: true });
      console.log('❌ Sesión del subbot cerrada.');
    } else if (sesionRegistrada() && !estaApagado()) {
      console.error('[SUBBOT] desconectado, statusCode:', codigo);
      reconexion.alCerrar(codigo);
    }
  });
  return s;
}

// Inicia el subbot al arrancar si ya hay una sesión vinculada y no está apagado.
async function iniciar(pluginsMap, obtenerSockPrincipal) {
  plugins = pluginsMap;
  if (obtenerSockPrincipal) getSockPrincipal = obtenerSockPrincipal;
  if (sesionRegistrada() && !estaApagado()) await conectar();
}

// Descarta la reconexión pendiente y cualquier conexión a medias
function cancelarConexion() {
  turnoConexion++;
  reconexion.cancelar();
}

// Desconecta el subbot sin borrar la sesión. Devuelve false si ya estaba apagado.
function apagar() {
  cancelarConexion();
  if (estaApagado()) return false;
  marcarApagado(true);
  if (sock) { const actual = sock; sock = null; actual.end(undefined); }
  return true;
}

// Vuelve a conectar el subbot con la sesión guardada. Devuelve false si no hay sesión vinculada.
async function encender() {
  if (!sesionRegistrada()) return false;
  marcarApagado(false);
  if (!sock) {
    cancelarConexion();
    try { await conectar(); }
    catch (e) { reconexion.programar(); throw e; }
  }
  return true;
}

// Cierra la sesión actual, empieza una vinculación nueva y devuelve el código para el número indicado.
// modo: false (navegador) o 'business'. Se guarda, porque cada reconexión debe presentarse igual que al vincular.
async function vincular(numero, modo = false) {
  cancelarConexion();
  U.saveJSON('sesion.json', { ...U.loadJSON('sesion.json', {}), subbotAndroid: modo });
  marcarApagado(false);
  if (sock) { const anterior = sock; sock = null; anterior.end(undefined); }
  fs.rmSync(CARPETA, { recursive: true, force: true });
  const s = await conectar();
  if (!s) throw new Error('Vinculación cancelada.');
  await sleep(3000);
  s.navegador.splice(0, 2, 'Ubuntu', 'Chrome'); // el código solo lo dan con el nombre de un navegador conocido
  const codigo = await s.requestPairingCode(numero);
  return codigo.match(/.{1,4}/g)?.join('-') || codigo;
}

// Estado del subbot: si hay sesión vinculada y si está apagado a mano.
function estado() {
  return { vinculado: sesionRegistrada(), apagado: estaApagado() };
}

function getSock() {
  return sock;
}

module.exports = { iniciar, vincular, silenciar, apagar, encender, estado, getSock };
