require('./lib/parche-business').aplicar(); // antes de cargar Baileys
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const qrcode = require('qrcode-terminal');
const pino = require('pino');
const fs = require('fs');
const path = require('path');
const U = require('./lib/utils');
const { partesComando, colaPorChat } = require('./lib/ruta-comandos');
const Acceso = require('./lib/acceso');
const Panel = require('./lib/panel');
const Fish = require('./lib/fishaudio');
const Dominio = require('./lib/dominio');
const Administracion = require('./lib/administracion-sitio');
const EncuestaImgSitio = require('./lib/encuestaimg-sitio');
const VideoSitio = require('./lib/videoweb-sitio');
const PlaycallSitio = require('./lib/playcall-sitio');
const Analiticas = require('./lib/panel-analiticas');
const { crearReconexion } = require('./lib/reconexion');
const { crearCacheGrupos } = require('./lib/cachegrupos');

// Baileys escribe las subidas grandes en os.tmpdir(); se usa la carpeta temporal del bot para no llenar /tmp
process.env.TMPDIR = U.TMP_DIR;

// Comprueba si un JID (número o LID) corresponde a la owner. Ante la duda, protege.
async function esOwnerEnGrupo(sock, groupJid, jid) {
  if (U.isBotOwner(jid)) return true;
  try {
    const meta = await sock.groupMetadata(groupJid);
    const p = meta.participants.find(x => x.id === jid || x.lid === jid);
    if (p && U.isBotOwner(p.id, p.lid, p.phoneNumber)) return true;
    if (jid.endsWith('@lid')) {
      const pn = await sock.signalRepository.lidMapping.getPNForLID(jid);
      if (pn && U.isBotOwner(pn)) return true;
    }
    return false;
  } catch (e) {
    console.error('[PROTEGIDO] No pude verificar, no se expulsa:', e.message);
    return true;
  }
}
const AudioSticker = require('./lib/audiosticker');
const Subbot = require('./lib/subbot');
const { instalarMetadatosStickers } = require('./lib/stickermeta');
const Reaccion = require('./lib/reaccion');
const AudioFp = require('./lib/audiofp');
const StickerHash = require('./lib/stickerhash');
const ImageBans = require('./lib/imagebans');
const ImageHash = require('./lib/imagehash');
const AudioBans = require('./lib/audiobans');
const Trivia = require('./lib/trivia');
const Minijuegos = require('./lib/minijuegos');
const Robarsticker = require('./plugins/robarsticker');
const Manga = require('./plugins/buscarmanga');
const StickerCustom = require('./lib/stickercustom');
const StickerRemove = require('./lib/stickerremove');
const Roulette = require('./lib/ruleta');
const Conecta4 = require('./lib/conecta4');
const Buckshot = require('./lib/buckshot');
const Buscaminas = require('./lib/buscaminas');
const Polls = require('./lib/polls');
const Ajedrez = require('./lib/ajedrez');
const Battleship = require('./lib/battleship');
const Akinator = require('./lib/akinator');
const Puertas = require('./lib/puertas');
const Scheduler = require('./lib/scheduler');
const Apertura = require('./lib/apertura');
const Mutes = require('./lib/mutes');
const BMutes = require('./lib/bmutes');
const Only = require('./lib/only');
const AntiLink = require('./lib/antilink');
const Warns = require('./lib/warns');
const WarnLimit = require('./lib/warnlimit');
const Record = require('./lib/record');
const BotBans = require('./lib/botbans');
const BanBot = require('./lib/banbot');
const MensajesDia = require('./lib/mensajesdia');
const AntiSpam = require('./lib/antispam');
const StickerBans = require('./lib/stickerbans');
const AutoRemove = require('./lib/autoremove');
const Recordatorios = require('./lib/recordatorios');
const Greetings = require('./lib/greetings');
const Hitos = require('./lib/hitos');
const Topdf = require('./plugins/topdf');
const LimpiarClaves = require('./lib/limpiar-claves');
const DevJobs = require('./lib/devjobs');
const AlbumCol = require('./lib/album-collector');
const Alertas = require('./lib/alertas');
const AutoReply = require('./lib/autoreply');
const Recientes = require('./lib/recientes');
const Historial = require('./lib/historial');
const Roleplay = require('./lib/roleplay');
const IA = require('./plugins/ia');
const PClub = require('./lib/pclub');
const PClubSitio = require('./lib/pclub-sitio');
const StickerTrack = require('./lib/stickertrack');
const Lienzo = require('./lib/lienzo');
const Nombres = require('./lib/nombres');
const NoViewOnce = require('./lib/noviewonce');
const OnlyViewOnce = require('./lib/onlyviewonce');
const VerUnaVez = require('./lib/verunavez');
const NsfwDetector = require('./lib/nsfwdetector');
const Stellarwa = require('./lib/stellarwa');
const OnlyAdmin = require('./lib/onlyadmin');

// ---------- Plugins ----------
AudioSticker.parchearProto();
const plugins = new Map();
const pluginsDir = path.join(__dirname, 'plugins');
for (const file of fs.readdirSync(pluginsDir)) {
  if (!file.endsWith('.js')) continue;
  try {
    // Un archivo puede exportar un plugin o un array de plugins
    const exportado = require(path.join(pluginsDir, file));
    for (const plugin of Array.isArray(exportado) ? exportado : [exportado]) {
      if (!plugin.name || typeof plugin.run !== 'function') {
        console.warn(`[PLUGIN] ${file} sin name/run, ignorado`);
        continue;
      }
      const names = [plugin.name, ...(plugin.aliases || [])].map(n => n.toLowerCase());
      const repetidos = names.filter(n => plugins.has(n));
      if (repetidos.length) {
        console.warn(`[PLUGIN] ${file}: ${repetidos.join(', ')} ya existe(n), ignorado`);
        continue;
      }
      for (const n of names) plugins.set(n, plugin);
      console.log(`[PLUGIN] ${file} → ${names.join(', ')}`);
    }
  } catch (e) {
    console.error(`[PLUGIN] Error cargando ${file}:`, e.message);
  }
}

// Los clientes sin soporte de menús interactivos muestran "mensaje no compatible" con la respuesta del usuario (lista o botón).
// Si el bot es admin, esa respuesta se borra después de ejecutar el comando.
async function borrarRespuestaInteractiva(sock, msg, groupJid) {
  try {
    const meta = await sock.groupMetadata(groupJid);
    const yo = [sock.user?.id, sock.user?.lid].map(U.userNum).filter(Boolean);
    const botEsAdmin = meta.participants.some(p => (p.admin === 'admin' || p.admin === 'superadmin')
      && (yo.includes(U.userNum(p.id)) || yo.includes(U.userNum(p.lid))));
    if (botEsAdmin) await sock.sendMessage(groupJid, { delete: msg.key });
  } catch (e) {
    console.error('[RESPUESTA-INTERACTIVA]', e.message);
  }
}

const passiveHandlers = [
  Topdf.checkAnswer,
  Robarsticker.checkAnswer,
  Trivia.checkAnswer,
  Minijuegos.checkAnswer,
  Roulette.handleBang,
  Roulette.handleApproval,
  Conecta4.handleMove,
  Buckshot.handleTurn,
  Buscaminas.handleMove,
  Ajedrez.handleMove,
  Battleship.handleShot,
  Akinator.handleAnswer,
  Puertas.handleChoice,
  Manga[2].checkAnswer,
];

// Stickers baneados antes de guardar su audio: al volver a llegar, se guarda el audio que traen
async function respaldarAudioBaneado(descargarSticker, mensaje, groupJid) {
  const audio = AudioSticker.obtenerAudioSticker(mensaje);
  if (!audio) return;
  const hash = U.sha256Hex(await descargarSticker());
  if (StickerBans.entradaEn(groupJid, hash) && !AudioSticker.leerAudioSticker(hash)) await AudioSticker.guardarAudioSticker(hash, audio);
}

// Baneado en algún grupo, comunidad o en todos: no pasa al chat del lienzo
async function stickerVetado(sticker, mensaje, buffer, visual = false) {
  const audio = AudioSticker.obtenerAudioSticker(mensaje);
  const hashes = [U.hashToHex(sticker.fileSha256), U.sha256Hex(buffer), audio?.fileSha256 && U.hashToHex(audio.fileSha256)].filter(Boolean);
  if (visual) hashes.push(...await StickerHash.esBaneadoVisual(buffer));
  const { global, comunidades, grupos } = StickerBans.alcance(hashes);
  return global || comunidades.length > 0 || grupos.length > 0;
}

// Borra un sticker baneado (de cualquiera) y, si está configurado, avisa con #warn. La dueña y los admins quedan exentos del aviso.
async function eliminarStickerBaneado(sock, msg, groupJid, senderJid, entrada, plantilla = U.STICKER_WARN_TEMPLATE) {
  if (Alertas.MODO_BORRADO === 'alerta' && plantilla === U.STICKER_WARN_TEMPLATE) {
    // El botón solo aparece si el grupo permite #warn; al pulsarlo, !dwarn envía el #warn en el grupo de origen
    const avisoPermitido = plantilla && entrada?.nowarn !== true && !U.stickerWarnsOff[groupJid];
    const boton = avisoPermitido ? { display_text: '⚠️ Dar Warn', id: `${U.getPrefix()}dwarn ${groupJid} ${senderJid}` } : null;
    return Alertas.borrarConAlerta(sock, msg, groupJid, senderJid, 'ha enviado este sticker y se borró porque está baneado', boton);
  }
  try { await sock.sendMessage(groupJid, { delete: msg.key }); } catch (e) { console.error('[STICKER-DELETE]', e.message); }
  const sinAviso = entrada?.nowarn === true || U.stickerWarnsOff[groupJid];
  if (sinAviso || !plantilla) return;
  const exentoDeAviso = U.isBotOwner(senderJid, msg.key.participantAlt) || await U.isSenderAdmin(sock, groupJid, senderJid).catch(() => false);
  if (exentoDeAviso && !U.estaSinProteccion(senderJid, msg.key.participantAlt)) return;
  await sock.sendMessage(groupJid, {
    text: plantilla.replaceAll('{user}', U.userNum(senderJid)),
    mentions: [senderJid],
  }).catch(e => console.error('[STICKER-WARN]', e.message));
}

// Número del bot (solo dígitos, con código de país) para vincular por código
// de emparejamiento en vez de QR. Si no está definido, se usa el QR.
const numeroEmparejamiento = (process.env.PAIRING_NUMBER || '').replace(/[^0-9]/g, '');
let emparejamientoPedido = false;
let socketPrincipal = null;
const reconexion = crearReconexion({ conectar: () => startBot(), etiqueta: '[CONEXIÓN]' });

// Palabras baneadas (de usuario y de grupo) y antilink. Devuelve true si borró el mensaje.
// keyBorrar: clave del mensaje a borrar (en ediciones, el original y no el evento de edición).
async function moderarTexto(sock, msg, groupJid, senderJid, text, keyBorrar = msg.key) {
  if (!text) return false;
  const userBanned = U.bannedWords[`${groupJid}:${senderJid}`] || [];
  if (userBanned.length > 0) {
    const nt = U.normalizeText(text);
    if (userBanned.some(w => nt.includes(U.normalizeText(w)))) {
      try { await sock.sendMessage(groupJid, { delete: keyBorrar }); } catch (e) {}
      return true;
    }
  }

  // Palabras baneadas del grupo: se borran sin aviso, excepto para la dueña (el bot no llega aquí).
  const groupBanned = U.groupBannedWords[groupJid] || [];
  if (groupBanned.length > 0 && !U.isBotOwner(senderJid, msg.key.participantAlt)) {
    if (groupBanned.some(w => U.contieneBaneada(text, w))) {
      try { await sock.sendMessage(groupJid, { delete: keyBorrar }); } catch (e) {}
      if (!(await U.isSenderAdmin(sock, groupJid, senderJid)) && Mutes.registrarEvasion(groupJid, senderJid)) {
        await sock.sendMessage(groupJid, {
          text: `🔇 @${senderJid.split('@')[0]} fue silenciado 1 día por intentar evadir palabras baneadas.`,
          mentions: [senderJid],
        }).catch(() => {});
      }
      return true;
    }
  }

  // Antilink: borra enlaces de quien no esté exento (owners, VIP, admins y usuarios permitidos)
  if (AntiLink.estado(groupJid).enabled && AntiLink.tieneLink(text)) {
    const exento = U.isBotOwner(senderJid, msg.key.participantAlt)
      || AntiLink.estaPermitido(groupJid, senderJid, msg.key.participantAlt)
      || await U.isSenderAdmin(sock, groupJid, senderJid).catch(() => false);
    if (!exento) {
      try { await sock.sendMessage(groupJid, { delete: keyBorrar }); } catch (e) { console.error('[ANTILINK]', e.message); }
      const { total } = await Warns.advertir(sock, groupJid, senderJid);
      await sock.sendMessage(groupJid, {
        text: `⚠️ @${senderJid.split('@')[0]} enlace no autorizado (advertencia ${total}/${Warns.LIMITE}).\n🤖 Moderación automática`,
        mentions: [senderJid],
      }).catch(() => {});
      return true;
    }
  }
  return false;
}

async function startBot() {
  // sesion.json { android: true }: auth_session está vinculada como teléfono Android (hay que vincularla de nuevo para cambiarlo)
  const { android } = U.loadJSON('sesion.json', { android: false });
  const { state, saveCreds } = await useMultiFileAuthState('auth_session');
  const navegador = android ? ['Android', 'Android', '14'] : state.creds.registered ? ['BotAdmin', 'Chrome', '1.0.0'] : ['Ubuntu', 'Chrome', '1.0.0'];
  const { version } = await fetchLatestBaileysVersion();
  const cacheGrupos = crearCacheGrupos();
  const sock = makeWASocket({
    version, auth: state, printQRInTerminal: false,
    logger: pino({ level: 'silent' }),
    // Con navegador Ubuntu/Chrome WhatsApp acepta el código de emparejamiento;
    // el nombre personalizado (BotAdmin) hace que no funcione.
    browser: navegador,
    cachedGroupMetadata: cacheGrupos.cachedGroupMetadata,
  });
  socketPrincipal = sock;
  cacheGrupos.instalar(sock);
  instalarMetadatosStickers(sock);

  // Ningún comando puede expulsar a la owner: se filtra antes de llegar a WhatsApp
  const expulsarOriginal = sock.groupParticipantsUpdate.bind(sock);
  sock.groupParticipantsUpdate = async (groupJid, participants, action) => {
    if (action !== 'remove') return expulsarOriginal(groupJid, participants, action);
    const permitidos = [];
    for (const jid of participants) {
      if (await esOwnerEnGrupo(sock, groupJid, jid)) {
        console.warn('[PROTEGIDO] Intento de expulsar a la owner bloqueado:', jid);
      } else {
        permitidos.push(jid);
      }
    }
    if (!permitidos.length) return [];
    return expulsarOriginal(groupJid, permitidos, action);
  };

  sock.ev.on('connection.update', (u) => {
    const { connection, lastDisconnect, qr } = u;
    if (qr) { console.log('\n📲 Escanea este QR:\n'); qrcode.generate(qr, { small: true }); }
    if (connection === 'open') {
      console.log('✅ Conectado como', sock.user?.id);
      reconexion.alAbrir();
      Scheduler.attach(sock);
      Apertura.attach(sock);
      Recordatorios.arrancar(sock);
      Stellarwa.arrancarReporteDiario(sock);
      PlaycallSitio.alConectar('bot');
    }
    if (connection === 'close' && socketPrincipal === sock) {
      Scheduler.detach();
      Apertura.detach();
      const codigo = lastDisconnect?.error?.output?.statusCode;
      console.error('[CONEXIÓN] cerrada, statusCode:', codigo, lastDisconnect?.error?.message);
      if (codigo === DisconnectReason.loggedOut) {
        reconexion.cancelar();
        console.log('❌ Sesión cerrada.');
      } else reconexion.alCerrar(codigo);
    }
  });

  sock.ev.on('creds.update', saveCreds);

  if (!state.creds.registered && numeroEmparejamiento && !emparejamientoPedido) {
    emparejamientoPedido = true;
    setTimeout(async () => {
      try {
        // El registro ya salió con su plataforma; el código solo lo dan con el nombre de un navegador conocido
        navegador.splice(0, 2, 'Ubuntu', 'Chrome');
        const codigo = await sock.requestPairingCode(numeroEmparejamiento);
        console.log('🔑 Código de emparejamiento:', codigo.match(/.{1,4}/g)?.join('-') || codigo);
      } catch (e) {
        emparejamientoPedido = false;
        console.error('[EMPAREJAMIENTO]', e.message);
      }
    }, 3000);
  }

  sock.ev.on('group-participants.update', (ev) => {
    if (BMutes.silenciado(ev.author, ev.authorPn)) return;
    const participants = (ev.participants || []).filter(p => !BMutes.silenciado(
      typeof p === 'string' ? p : p?.id, p?.lid, p?.phoneNumber,
    ));
    if (!participants.length) return;
    Greetings.manejarEvento(sock, { ...ev, participants }).catch(e => console.error('[GREETINGS]', e.message));
    Hitos.manejarEvento(sock, ev).catch(e => console.error('[HITOS]', e.message));
  });

  // Cambios del grupo (promover, degradar, ajustes...) llegan como stubs; !alerts avisa quién los hizo
  // Los stubs de grupo llegan como 'append' (no 'notify'); se ignoran los antiguos para no repetir historial
  sock.ev.on('messages.upsert', ({ messages, type }) => {
    if (type !== 'notify' && type !== 'append') return;
    const ahora = Date.now() / 1000;
    for (const m of messages || []) {
      if (BMutes.ignorarMensaje(m)) continue;
      if (ahora - Number(m.messageTimestamp || 0) > 120) continue;
      Alertas.procesar(sock, m).catch(e => console.error('[ALERTAS]', e.message));
    }
  });

  sock.ev.on('messages.upsert', colaPorChat(async msg => {
    if (BMutes.ignorarMensaje(msg)) return;
    const groupJid = msg.key.remoteJid;
    const text = msg.message.conversation || msg.message.extendedTextMessage?.text || '';
    if (groupJid?.endsWith('@g.us') && text && !Roleplay.excluirDeHistorial(groupJid, msg, text)) {
      try { Historial.registrar(groupJid, msg.key.fromMe ? 'Bot' : msg.pushName, text); }
      catch (e) { console.error('[HISTORIAL]', e.message); }
    }
    if (msg.key.fromMe) {
      if (groupJid?.endsWith('@g.us')) {
        try { Record.registrar(msg, groupJid, text, sock.user?.id); }
        catch (e) { console.error('[RECORD]', e.message); }
      }
      return;
    }
    VerUnaVez.registrar(msg);
    DevJobs.verMensaje(msg, groupJid);
    AlbumCol.ver(msg, groupJid, async media => {
      const stream = await require('@whiskeysockets/baileys').downloadContentFromMessage(media, 'image');
      const partes = [];
      for await (const p of stream) partes.push(p);
      return Buffer.concat(partes);
    });
    if (groupJid?.endsWith('@g.us')) Recientes.registrar(groupJid, U.getSenderJid(msg), msg.key);
    if (groupJid?.endsWith('@g.us')) MensajesDia.registrar(groupJid);
    if (groupJid?.endsWith('@g.us') && Only.hayEspejo(groupJid)) {
      try { await Only.reenviarGrupo(sock, msg, groupJid); }
      catch (e) { console.error('[SUSURRO-ESPEJO]', e.message); }
    }
    const esGrupo = groupJid?.endsWith('@g.us');
    Nombres.registrar([msg.key.participant, msg.key.participantAlt, !esGrupo && groupJid, msg.key.remoteJidAlt], msg.pushName);
    if (groupJid?.endsWith('@g.us')) {
      try { if (await NoViewOnce.procesar(sock, msg, groupJid, text)) return; }
      catch (e) { console.error('[NOVIEWONCE]', e.message); }
      try { if (await OnlyViewOnce.procesar(sock, msg, groupJid)) return; }
      catch (e) { console.error('[ONLYVIEWONCE-DELETE]', e.message); }
      try { if (await NsfwDetector.procesar(sock, msg, groupJid, U.getSenderJid(msg))) return; }
      catch (e) { console.error('[NSFWDETECTOR]', e.message); }
      try { await WarnLimit.procesar(sock, msg, groupJid, text); }
      catch (e) { console.error('[WARNLIMIT]', e.message); }
      try { Record.registrar(msg, groupJid, text); }
      catch (e) { console.error('[RECORD]', e.message); }
    }

    // Chat privado: envío solo-para-una-persona (!only) y colocación de barcos de la batalla naval
    if (!groupJid?.endsWith('@g.us')) {
      if (text) {
        const phrase = process.env.OWNER_PHRASE;
        if (phrase && text.trim().toLowerCase() === phrase.toLowerCase()) {
          // Solo sirve mientras no haya dueña principal; después se ignora en silencio
          if (!U.activarDuenaPrincipal(msg.key.remoteJid, msg.key.remoteJidAlt)) return;
          try { await sock.sendMessage(groupJid, { text: '👑 Eres la dueña principal del bot.' }, { quoted: msg }); }
          catch (e) { console.error('[OWNER]', e); }
          return;
        }
      }
      // Sticker con sonido enviado por privado: se guarda igual que en grupos para que !tomp3 lo encuentre
      const stickerDm = AudioSticker.obtenerStickerMessage(msg.message);
      if (stickerDm?.fileSha256) {
        let bajado; const bajar = () => bajado ??= U.downloadStickerBuffer(stickerDm);
        Lienzo.anotarSticker([U.getSenderJid(msg), msg.key.remoteJidAlt], sock, msg.message, bajar, async () => !U.isBotOwner(U.getSenderJid(msg), msg.key.remoteJidAlt) && stickerVetado(stickerDm, msg.message, await bajar(), true));
      }
      if (stickerDm?.fileSha256 && U.isBotOwner(U.getSenderJid(msg), msg.key.remoteJidAlt)) {
        const fileShaDm = U.hashToHex(stickerDm.fileSha256);
        const audioDm = AudioSticker.obtenerAudioSticker(msg.message);
        if (audioDm && !AudioSticker.leerAudioSha(fileShaDm)) {
          AudioSticker.guardarAudioSticker(fileShaDm, audioDm).catch(e => console.error('[STICKER-AUDIO-PRIVADO]', e.message));
        }
      }
      // Solo la owner puede enviar comandos por privado. Battleship sigue aceptando sus palabras sin prefijo.
      const pie = Topdf.pieDeFoto(msg);
      if ((pie || U.esComando(text)) && !U.isBotOwner(U.getSenderJid(msg), msg.key.remoteJidAlt)) return;
      try { if (text && await Topdf.checkAnswer(sock, groupJid, U.getSenderJid(msg), msg, text)) return; }
      catch (e) { console.error('[TOPDF]', e.message); }
      try {
        if (await Only.handlePrivate(sock, msg, text)) return;
      } catch (e) { console.error('[ONLY-PRIVATE]', e); }
      if (text) {
        try { await Battleship.handlePrivate(sock, msg, text); }
        catch (e) { console.error('[PRIVATE]', e); }
      }
      // Comandos marcados con privado: true también se ejecutan desde el chat privado (solo owner llega aquí)
      const textoComando = pie || U.normalizarComando(text);
      const partes = partesComando(textoComando, U.getPrefix());
      if (partes) {
        const { command, args } = partes;
        const plugin = plugins.get(command);
        const ids = [U.getSenderJid(msg), msg.key.remoteJidAlt];
        const { permite, abierto } = plugin ? Acceso.mirar(plugin, { ids, args, isOwner: U.isBotOwner(...ids), isAdmin: true, privadoPrincipal: true }) : {};
        if (permite) {
          const seg = Reaccion.seguimiento(sock, groupJid, msg.key, plugin.silencioso, msg);
          const reply = (content, opts = {}) => { seg.marcarFallo(content?.text); return sock.sendMessage(groupJid, content, { quoted: msg, ...opts }); };
          let huboError = false;
          try {
            await plugin.run({ sock, msg, groupJid, senderJid: U.getSenderJid(msg), senderPn: msg.key.remoteJidAlt || null, isAdmin: true, isOwner: true, abierto, args, commandText: textoComando, command, reply, plugins });
          } catch (e) { huboError = true; Analiticas.anotarFallo(command, e); console.error(`[PLUGIN PRIVADO ${command}]`, e); await seg.avisar(command); }
          await seg.terminar(huboError);
        }
      }
      return;
    }

    const senderJid = U.getSenderJid(msg);
    Only.recordParticipant(groupJid, msg);

    const comunidad = await U.comunidadDe(sock, groupJid).catch(() => null);
    if (Mutes.estaMuteado(groupJid, senderJid, Date.now(), comunidad)) {
      try { await sock.sendMessage(groupJid, { delete: msg.key }); } catch (e) {}
      return;
    }

    const baneoBot = U.isBotOwner(senderJid, msg.key.participantAlt) ? null : BanBot.buscar(groupJid, comunidad, senderJid);
    if (baneoBot && BanBot.esComandoAjeno(text)) {
      await BanBot.sancionar(sock, msg, groupJid, comunidad, senderJid, baneoBot);
      return;
    }

    // Edición de un mensaje: se revisa el texto nuevo (palabras baneadas y antilink) y se borra el original
    const edicion = msg.message.protocolMessage?.editedMessage;
    if (edicion) {
      const textoEditado = edicion.conversation || edicion.extendedTextMessage?.text || '';
      const original = { ...msg.message.protocolMessage.key, remoteJid: groupJid, fromMe: false, participant: senderJid };
      await moderarTexto(sock, msg, groupJid, senderJid, textoEditado, original);
      return;
    }

    let commandText = null;
    let mentionOverride = null;

    const stickerMsg = AudioSticker.obtenerStickerMessage(msg.message);
    const emisorEsOwner = U.isBotOwner(senderJid, msg.key.participantAlt) && !U.estaSinProteccion(senderJid, msg.key.participantAlt);
    if (stickerMsg?.fileSha256) {
      let descarga;
      const descargarSticker = () => descarga ??= U.downloadStickerBuffer(stickerMsg);
      const fileSha = U.hashToHex(stickerMsg.fileSha256);
      // Sticker con sonido que llega directo: se guarda su audio indexado por fileSha256 (así !tomp3 lo recupera al citarlo)
      const audioDirecto = AudioSticker.obtenerAudioSticker(msg.message);
      if (audioDirecto && !AudioSticker.leerAudioSha(fileSha)) {
        AudioSticker.guardarAudioSticker(fileSha, audioDirecto).catch(e => console.error('[STICKER-AUDIO]', e.message));
      }
      const ctx = stickerMsg.contextInfo;
      // Baneo de audio: cualquier sticker con el mismo archivo de sonido se borra, aunque la imagen sea distinta
      const audioSha = audioDirecto?.fileSha256 ? U.hashToHex(audioDirecto.fileSha256) : null;
      StickerTrack.registrar(groupJid, msg.key, fileSha, audioSha);
      const baneoAudio = emisorEsOwner || !audioSha ? null : StickerBans.entradaEn(groupJid, audioSha);
      if (baneoAudio) {
        await eliminarStickerBaneado(sock, msg, groupJid, senderJid, baneoAudio);
        return;
      }
      // Baneo por huella de sonido: el audio puede estar recodificado, se compara por picos
      if (audioDirecto && !emisorEsOwner) {
        const fps = StickerBans.listarEn(groupJid).filter(h => h.startsWith('fp:'));
        if (fps.length) {
          let baneoFp = null;
          try {
            const huella = await AudioFp.huellaDeMedia(audioDirecto);
            for (const id of fps) {
              const ref = AudioFp.leerHuella(id.slice(3));
              const r = ref ? AudioFp.coincide(ref, huella) : null;
              if (r?.match) { baneoFp = StickerBans.entradaEn(groupJid, id); break; }
            }
          } catch (e) { console.error('[STICKER-HUELLA]', e.message); }
          if (baneoFp) {
            await eliminarStickerBaneado(sock, msg, groupJid, senderJid, baneoFp);
            return;
          }
        }
      }
      const baneoSha = emisorEsOwner ? null : StickerBans.entradaEn(groupJid, fileSha);
      if (baneoSha) {
        await respaldarAudioBaneado(descargarSticker, msg.message, groupJid).catch(e => console.error('[STICKER-AUDIO]', e.message));
        await eliminarStickerBaneado(sock, msg, groupJid, senderJid, baneoSha);
        return;
      }
      try {
        const hashesVisuales = emisorEsOwner ? [] : await StickerHash.esBaneadoVisual(await descargarSticker());
        const baneoVisual = hashesVisuales.map(h => StickerBans.entradaEn(groupJid, h)).find(Boolean);
        if (baneoVisual) {
          await eliminarStickerBaneado(sock, msg, groupJid, senderJid, baneoVisual);
          return;
        }
      } catch (e) { console.error('[STICKER-VISUAL]', e.message); }
      try {
        if (await AutoRemove.procesar(sock, msg, groupJid, descargarSticker)) return;
      } catch (e) { console.error('[AUTOREMOVE]', e.message); }
      let entry = U.stickerCommands[fileSha] || null;
      // El mismo sticker reenviado cambia fileSha; el hash del contenido lo reconoce con o sin cita
      let contentHash = null;
      try { contentHash = U.sha256Hex(await descargarSticker()); }
      catch (e) { console.error('[STICKER-CONTENIDO]', e.message); }
      if (contentHash) {
        if (!entry && U.stickerCommands[contentHash]) entry = U.stickerCommands[contentHash];
        const baneoContenido = emisorEsOwner ? null : StickerBans.entradaEn(groupJid, contentHash);
        if (baneoContenido) {
          await eliminarStickerBaneado(sock, msg, groupJid, senderJid, baneoContenido);
          return;
        }
      }
      // !sremove: cualquier miembro que envíe un sticker de borrado registrado en este grupo (si está activado)
      if (StickerRemove.activo(groupJid) && StickerRemove.entradaEn(groupJid, [fileSha, contentHash])) {
        if (ctx?.stanzaId) {
          const esBot = U.userNum(ctx.participant) === U.userNum(sock.user?.id);
          await sock.sendMessage(groupJid, {
            delete: { remoteJid: groupJid, fromMe: esBot, id: ctx.stanzaId, participant: ctx.participant },
          }).catch(e => console.error('[SREMOVE-CITADO]', e.message));
        }
        await sock.sendMessage(groupJid, { delete: msg.key }).catch(e => console.error('[SREMOVE-SELF]', e.message));
        return;
      }
      if (contentHash) Lienzo.anotarSticker([senderJid, msg.key.participantAlt], sock, msg.message, descargarSticker, async () => !emisorEsOwner && stickerVetado(stickerMsg, msg.message, await descargarSticker()));
      if (entry) {
        commandText = U.getPrefix() + entry.cmd.replace(/^./u, '');
        if (ctx?.participant) mentionOverride = ctx.participant;
      }
    }

    // Audio baneado (!banaudio): se borra el mensaje de audio, sin #warn
    const audioMsg = msg.message.audioMessage;
    if (audioMsg && !emisorEsOwner) {
      try {
        if (await AudioBans.baneoDeAudio(groupJid, audioMsg)) {
          if (Alertas.MODO_BORRADO === 'alerta') {
            await Alertas.borrarConAlerta(sock, msg, groupJid, senderJid, 'ha enviado este audio y se borró porque está baneado');
            return;
          }
          await sock.sendMessage(groupJid, { delete: msg.key }).catch(e => console.error('[AUDIO-DELETE]', e.message));
          return;
        }
      } catch (e) { console.error('[AUDIO-BANEADO]', e.message); }
    }

    const imagenMsg = msg.message.imageMessage;
    if (imagenMsg && !emisorEsOwner && ImageBans.hayBaneos()) {
      try {
        const buffer = await U.downloadImageBuffer(imagenMsg);
        const hashes = [U.sha256Hex(buffer), ...(await ImageHash.esBaneadoVisual(buffer))];
        const baneo = hashes.map(h => ImageBans.entradaEn(groupJid, h)).find(Boolean);
        if (baneo) { await eliminarStickerBaneado(sock, msg, groupJid, senderJid, baneo, U.IMAGE_WARN_TEMPLATE); return; }
      } catch (e) { console.error('[IMAGEN-BANEADA]', e.message); }
    }

    if (await moderarTexto(sock, msg, groupJid, senderJid, text)) return;

    // Antispam: cualquier tipo de mensaje (texto, stickers, imágenes, audios, enlaces…) que se repita o se intercale
    try { await AntiSpam.procesar(sock, msg, groupJid, senderJid); }
    catch (e) { console.error('[ANTISPAM]', e.message); }

    // Modo solo admins: se ignora a quien no es admin ni la dueña principal (la moderación ya se ejecutó)
    if (await OnlyAdmin.debeIgnorar(sock, msg, groupJid, senderJid)) return;

    // Texto de un perfil !ia add/extend en curso: se guarda y no se procesa como mensaje normal
    if (text && await IA.capturarPrompt({ groupJid, senderJid, text, reply: content => sock.sendMessage(groupJid, content) })) return;

    // Respuestas automáticas por palabra (solo mensajes que no son comandos)
    if (text && !U.esComando(text)) {
      try { await AutoReply.responder(sock, msg, groupJid, text); }
      catch (e) { console.error('[AUTORESPUESTA]', e.message); }
    }

    // ---------- Handlers pasivos (trivia, bang, columna) ----------
    if (text) {
      for (const handler of passiveHandlers) {
        try {
          if (await handler(sock, groupJid, senderJid, msg, text)) return;
        } catch (e) { console.error('[PASSIVE]', e); }
      }
    }

    // Roleplay: los mensajes de sus participantes solo van a su roleplay y la IA contesta a cada uno (no a comandos)
    if (text && !baneoBot && !BotBans.bloqueado(groupJid, senderJid, msg.key.participantAlt)) {
      try {
        const consumido = await Roleplay.procesar({ sock, msg, groupJid, senderJid, text, botJids: [sock.user?.id, sock.user?.lid], reply: content => sock.sendMessage(groupJid, content, { quoted: msg }) });
        if (consumido) return;
      } catch (e) { console.error('[ROLEPLAY]', e.message); }
    }

    // Voto en una encuesta del menú: se ejecuta el comando de la opción elegida
    if (!commandText && msg.message.pollUpdateMessage) commandText = Polls.getVotedCommand(msg);
    if (!commandText && msg.message.listResponseMessage) commandText = msg.message.listResponseMessage.singleSelectReply?.selectedRowId || null;
    if (!commandText && msg.message.templateButtonReplyMessage) commandText = msg.message.templateButtonReplyMessage.selectedId || null;
    if (!commandText && msg.message.interactiveResponseMessage) {
      try { commandText = JSON.parse(msg.message.interactiveResponseMessage.nativeFlowResponseMessage?.paramsJson || '{}').id || null; } catch { commandText = null; }
    }

    const esRespuestaMenu = !!commandText;
    if (!commandText && U.esComando(text)) commandText = U.normalizarComando(text);
    // Pie de foto: solo lo entienden !pclub y !topdf
    const pie = !commandText && U.normalizarComando(msg.message.imageMessage?.caption || msg.message.ephemeralMessage?.message?.imageMessage?.caption);
    if (pie && ['pclub', 'topdf'].includes(partesComando(pie, U.getPrefix())?.command)) commandText = pie;
    if (!commandText) {
      const citada = msg.message?.extendedTextMessage?.contextInfo?.stanzaId;
      // Contestar a la IA o al club citando su mensaje cuenta como usar su comando
      const puedeCitar = async nombre => {
        const plugin = plugins.get(nombre), ids = [senderJid, msg.key.participantAlt], isOwner = U.isBotOwner(...ids);
        return !plugin || Acceso.mirar(plugin, { ids, isOwner, isAdmin: isOwner || (groupJid.endsWith('@g.us') && await U.isSenderAdmin(sock, groupJid, senderJid)) }).permite;
      };
      if (groupJid?.endsWith('@g.us') && IA.esRespuestaIA(citada) && !baneoBot && !BotBans.bloqueado(groupJid, senderJid, msg.key.participantAlt) && await puedeCitar('ia')) {
        const reply = (content, opts = {}) => sock.sendMessage(groupJid, content, { quoted: msg, ...opts });
        try { await IA.responderCita({ sock, groupJid, senderJid, texto: text, reply, citada }); }
        catch (e) { console.error('[IA-CITA]', e.message); }
      } else if (PClub.esRespuesta(citada) && !baneoBot && !BotBans.bloqueado(groupJid, senderJid, msg.key.participantAlt) && (!U.blockedCmds[groupJid]?.includes('pclub') || U.isBotOwner(senderJid, msg.key.participantAlt)) && await puedeCitar('pclub')) {
        const reply = (content, opts = {}) => sock.sendMessage(groupJid, content, { quoted: msg, ...opts });
        PClub.responderCita({ sock, msg, groupJid, senderJid, senderPn: msg.key.participantAlt, texto: text, reply }).catch(e => console.error('[PCLUB-CITA]', e.message));
      } else if (text && PClub.Escenario.vivo(groupJid) && !baneoBot && !BotBans.bloqueado(groupJid, senderJid, msg.key.participantAlt) && !U.blockedCmds[groupJid]?.includes('pclub') && await puedeCitar('pclub')) {
        // Escenario de !pclub web: el elenco se entera de lo que se habla
        const reply = (content, opts = {}) => sock.sendMessage(groupJid, content, { quoted: msg, ...opts });
        PClub.oirChat({ sock, msg, groupJid, senderJid, senderPn: msg.key.participantAlt, texto: text, reply }).catch(e => console.error('[PCLUB-ESCENARIO]', e.message));
      }
      return;
    }

    const partes = partesComando(commandText, U.getPrefix()) || (esRespuestaMenu && partesComando(commandText, '!'));
    if (!partes) return;
    const { command, args } = partes;
    const plugin = plugins.get(command) || StickerCustom.buscar(command);
    if (!plugin) return;

    const isOwner = U.isBotOwner(senderJid, msg.key.participantAlt);
    if (!isOwner && (baneoBot || BotBans.bloqueado(groupJid, senderJid, msg.key.participantAlt))) return;
    if (U.blockedCmds[groupJid]?.includes(plugin.name) && !isOwner) {
      const blockedMsg = U.blockedCmdMsgs[groupJid]?.[plugin.name];
      if (blockedMsg) {
        try { await sock.sendMessage(groupJid, { text: blockedMsg }, { quoted: msg }); }
        catch (e) { console.error('[BLOCKED]', e); }
      }
      return;
    }

    const isAdmin = isOwner || await U.isSenderAdmin(sock, groupJid, senderJid);
    const { permite, abierto } = Acceso.mirar(plugin, { ids: [senderJid, msg.key.participantAlt], args, isOwner, isAdmin });
    if (!permite) return;

    const seg = Reaccion.seguimiento(sock, groupJid, msg.key, plugin.silencioso, msg);
    const reply = (content, opts = {}) => { seg.marcarFallo(content?.text); return sock.sendMessage(groupJid, content, { quoted: msg, ...opts }); };

    const ctx = {
      sock, msg, groupJid, senderJid, senderPn: msg.key.participantAlt || null, isAdmin: isAdmin || abierto, isOwner, abierto, args, commandText, command, reply, plugins,
      getTarget: () => {
        if (mentionOverride) return mentionOverride;
        const mentioned = U.getMentionedJid(msg);
        if (mentioned) return mentioned;
        const c = msg.message?.extendedTextMessage?.contextInfo || msg.message?.stickerMessage?.contextInfo;
        return c?.participant || null;
      },
    };

    const ejecutar = async () => {
      let huboError = false;
      try { await plugin.run(ctx); }
      catch (e) { huboError = true; Analiticas.anotarFallo(command, e); console.error(`[PLUGIN ${command}]`, e); await seg.avisar(command); }
      await seg.terminar(huboError);
      if (msg.message.listResponseMessage || msg.message.interactiveResponseMessage || msg.message.templateButtonReplyMessage) {
        await borrarRespuestaInteractiva(sock, msg, groupJid);
      }
    };
    if (plugin.segundoPlano) ejecutar().catch(e => console.error(`[PLUGIN ${command}]`, e.message));
    else await ejecutar();
  }, e => console.error('[MENSAJE]', e.message)));
}

startBot().catch(e => console.error('Error fatal:', e));
Subbot.iniciar(plugins, () => socketPrincipal).catch(e => console.error('[SUBBOT]', e.message));
StickerHash.sincronizar().catch(e => console.error('[STICKER-VISUAL]', e.message));
Panel.preparar(plugins, () => socketPrincipal);
Fish.preparar(() => socketPrincipal);
Manga.preparar(() => socketPrincipal);
LimpiarClaves.empezar();
DevJobs.preparar(() => socketPrincipal);
plugins.get('miembrosfb')?.empezar(() => socketPrincipal);
Promise.resolve(Dominio.iniciar()).then(() => { Lienzo.preparar(() => socketPrincipal); return Lienzo.iniciar(); }).catch(e => console.error('[DOMINIO]', e.message));
Administracion.preparar(plugins, () => socketPrincipal);
EncuestaImgSitio.preparar(() => socketPrincipal);
PlaycallSitio.preparar(() => socketPrincipal, Subbot.getSock);
PClubSitio.preparar(() => socketPrincipal);
VideoSitio.preparar(() => socketPrincipal, Subbot.getSock);
ImageHash.sincronizar().catch(e => console.error('[IMAGEN-VISUAL]', e.message));