const fs = require('fs');
const path = require('path');
const U = require('../lib/utils');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const AUDIO_PATH = path.join(__dirname, '..', 'data', 'oruga.mp3');

// ---------- Helpers random ----------
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const pick = (arr) => arr[randInt(0, arr.length - 1)];

// IP pública válida (evita 0.x, 10.x, 127.x, 169.254.x, 172.16-31.x, 192.168.x, 224+)
function randPublicIP() {
  while (true) {
    const a = randInt(1, 223);
    const b = randInt(0, 255);
    const c = randInt(0, 255);
    const d = randInt(1, 254);
    if (a === 0 || a === 10 || a === 127) continue;
    if (a === 169 && b === 254) continue;
    if (a === 172 && b >= 16 && b <= 31) continue;
    if (a === 192 && b === 168) continue;
    if (a >= 224) continue;
    return `${a}.${b}.${c}.${d}`;
  }
}

// IP privada (para DMZ / WAN)
function randPrivateIP() {
  const r = Math.random();
  if (r < 0.5) return `192.168.${randInt(0, 255)}.${randInt(1, 254)}`;
  if (r < 0.8) return `10.${randInt(0, 255)}.${randInt(0, 255)}.${randInt(1, 254)}`;
  return `172.${randInt(16, 31)}.${randInt(0, 255)}.${randInt(1, 254)}`;
}

// Conversión exacta IP → número decimal de 32 bits
function ipToDecimal(ip) {
  return ip.split('.').reduce((acc, o) => acc * 256 + parseInt(o, 10), 0);
}

// MAC válida: 6 pares hexadecimales
function randMac() {
  const h = () => randInt(0, 255).toString(16).padStart(2, '0');
  return Array.from({ length: 6 }, h).join(':');
}

// IPv6 link-local válida con zone ID (ej. fe80::a1b2:c3d4:e5f6:7890%12)
function randIPv6() {
  const g = () => randInt(0, 65535).toString(16).padStart(4, '0');
  return `fe80::${g()}:${g()}:${g()}:${g()}%${randInt(1, 20)}`;
}

// SSN de 9 dígitos, evitando rangos inválidos (000, 666, 900-999)
function randSSN() {
  let area;
  do { area = randInt(1, 899); } while (area === 666);
  const group = randInt(1, 99);
  const serial = randInt(1, 9999);
  return `${String(area).padStart(3, '0')}${String(group).padStart(2, '0')}${String(serial).padStart(4, '0')}`;
}

// Latitud / Longitud en rangos reales con 4 decimales
function randLat() {
  const dir = pick(['N', 'S']);
  const deg = (Math.random() * 90).toFixed(4);
  return `${dir}: ${deg}`;
}
function randLon() {
  const dir = pick(['E', 'W']);
  const deg = (Math.random() * 180).toFixed(4);
  return `${dir}: ${deg}`;
}

// ---------- Listas para elegir ----------
const ISPS = ['Shaw', 'Comcast', 'AT&T', 'Verizon', 'Spectrum', 'Cox', 'T-Mobile', 'Claro', 'Movistar', 'ETB', 'Vodafone', 'BT', 'Orange', 'Telstra'];
const CONN_TYPES = ['ethernet', 'wifi', 'fiber', 'cable', 'dsl'];
const WAN_TYPES = ['private nat', 'public', 'cgnat', 'dhcp'];
const TYPES = ['broadband', 'fiber', 'cable', 'dsl', 'cellular'];
const ASSIGNED = ['static IP', 'dynamic IP'];
const DNS_SUFFIX = ['dlink', 'home', 'local', 'lan', 'gateway', 'router'];
const UPNP_OPTS = ['enabled', 'disabled'];
const BROWSER_VERSIONS = ['83.0.4254.70', '120.0.6099.109', '121.0.6167.85', '122.0.6261.94', '123.0.6312.58', '124.0.6367.60', '125.0.6422.76'];
const DNS_SERVERS = ['8.8.8.8', '8.8.4.4', '1.1.1.1', '1.0.0.1', '9.9.9.9', '208.67.222.222', '208.67.220.220'];
const ALT_DNS = ['1.1.1.8.1', '8.8.8.8.8', '1.0.0.1.0', '9.9.9.9.9'];
const FINAL_HOPS = ['Sof0s64-in-f14.1e100.net', 'Sof0s32-in-f10.1e100.net', 'Sof0s56-in-f8.1e100.net'];
const GATEWAYS = ['192.168.0.1', '192.168.1.1', '192.168.2.1', '10.0.0.1', '10.0.1.1'];
const SUBNETS = ['255.255.255.0', '255.255.0.0', '255.255.252.0'];
const HOST_SUFFIXES = ['as13285.net', 'bb.net', 'isp.net', 'broadband.net'];

function randHops() {
  const count = randInt(4, 8);
  const hops = [];
  for (let i = 0; i < count; i++) {
    if (i === count - 1) {
      hops.push(pick(FINAL_HOPS));
    } else if (Math.random() < 0.35) {
      const provider = pick(['shaw.com', 'comcast.net', 'att.net', 'verizon.net', 'bt.net']);
      hops.push(`Host-${randInt(1, 254)}.${randInt(0, 254)}.${randInt(0, 254)}.${randInt(1, 254)}.${provider}`);
    } else {
      hops.push(randPublicIP());
    }
  }
  return hops;
}

function genDox() {
  const publicIp = randPublicIP();
  const hops = randHops();
  const isp = pick(ISPS);
  const asn = randInt(1000, 65000);
  const asProvider = `${isp} ${pick(['Communications Inc.', 'Broadband', 'Networks', 'Holdings', 'Corp.'])}`;
  const hostname = `Host${publicIp.replace(/\./g, '-')}.${pick(HOST_SUFFIXES)}`;
  const decimal = ipToDecimal(publicIp);

  return [
    `Ip: ${publicIp}`,
    `${randLat()}`,
    `${randLon()}`,
    `Ss number: ${randSSN()}`,
    `Ipv6: ${randIPv6()}`,
    `Upnp: ${pick(UPNP_OPTS)}`,
    `Dmz: ${randPrivateIP()}`,
    `Mac: ${randMac()}`,
    `Isp: ${isp}`,
    `Dnd: ${pick(DNS_SERVERS)}`,
    `Alt dns ${pick(ALT_DNS)}`,
    `Dns suffix: ${pick(DNS_SUFFIX)}`,
    `Wan: ${randPrivateIP()}`,
    `Wan tipe: ${pick(WAN_TYPES)}`,
    `Gateway: ${pick(GATEWAYS)}`,
    `Subnet mask: ${pick(SUBNETS)}`,
    `Conection type: ${pick(CONN_TYPES)}`,
    `Icmp hops: ${hops[0]}`,
    ...hops.slice(1),
    `Total hops: ${hops.length}`,
    `Decimal: ${decimal}`,
    `Hostname:`,
    `${hostname}`,
    `Asn : ${asn}`,
    `Type: ${pick(TYPES)}`,
    `Assignet:${pick(ASSIGNED)}`,
    `Autonomus sistem:`,
    `As${asn} ${asProvider}`,
    `Browser.version: ${pick(BROWSER_VERSIONS)}`,
  ];
}

module.exports = {
  name: 'dox',
  aliases: ['doxxear', 'doxxeo', 'doxear'],
  run: async ({ sock, msg, groupJid, senderJids, isOwner, getTarget, reply, abierto }) => {
    const isRealOwner =
      isOwner ||
      (U.isOwner && U.isOwner(senderJids)) ||
      (U.isFounder && U.isFounder(senderJids)) ||
      (U.OWNERS && senderJids.some(j => U.OWNERS.includes(U.userNum(j))));

    if (!isRealOwner && !abierto) return;

    const target = getTarget();
    if (!target) return reply({ text: 'Uso: *!dox @usuario*' });

    // La dueña principal no puede ser doxeada: se ignora en silencio
    let targetEsPrincipal = U.esPrincipalVerdadera(target);
    if (!targetEsPrincipal && target.endsWith('@lid')) {
      const pn = await sock.signalRepository?.lidMapping?.getPNForLID(target).catch(() => null);
      targetEsPrincipal = !!pn && U.esPrincipalVerdadera(pn);
    }
    if (targetEsPrincipal) return;

    const mentionTag = '@' + target.split('@')[0];
    const lines = genDox();

    // Header
    const sent = await sock.sendMessage(groupJid, {
      text: `🔍 Escaneando a ${mentionTag}...`,
      mentions: [target],
    }, { quoted: msg });

    // Audio (después del header, antes de las ediciones)
    if (fs.existsSync(AUDIO_PATH)) {
      try {
        await sock.sendMessage(groupJid, {
          audio: fs.readFileSync(AUDIO_PATH),
          mimetype: 'audio/mpeg',
          ptt: false,
        });
      } catch (e) {
        console.error('[DOX AUDIO]', e.message);
      }
    } else {
      console.warn('[DOX] falta data/oruga.mp3');
    }

    // Delay dinámico para que el total sea ~10s (independiente de las líneas)
    const totalMs = 9000;
    const perLine = Math.max(150, Math.floor(totalMs / lines.length));

    let currentText = `🔍 Escaneando a ${mentionTag}...`;
    for (const line of lines) {
      await sleep(perLine);
      currentText += '\n' + line;
      try {
        await sock.sendMessage(groupJid, {
          text: currentText,
          edit: sent.key,
          mentions: [target],
        });
      } catch (e) {
        console.error('[DOX EDIT]', e.message);
        break;
      }
    }

    await sleep(500);
    currentText += '\n🐛🚬';
    try {
      await sock.sendMessage(groupJid, {
        text: currentText,
        edit: sent.key,
        mentions: [target],
      });
    } catch (e) {}
  },
};