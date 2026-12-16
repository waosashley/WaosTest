const fs = require('fs');
const path = require('path');
const U = require('../lib/utils');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const TEMPLATE = [
  'Ip: 92.28.211.234',
  'N: 43.7462',
  'W: 12.4893',
  'Ss number: 837204739',
  'Ipv6: fr80::5dcsd::ef69::fb22::d9888%12',
  'Upnp: enabled',
  'Dmz: 10.112.42.15',
  'Mac: 5a:78:3e:7e',
  'Isp:Shaw',
  'Dnd: 8.8.8.8',
  'Alt dns 1.1.1.8.1',
  'Dns suffix: dlink',
  'Wan:100.23.10.15',
  'Wan tipe: private nat',
  'Gateway: 192.168.0.1',
  'Subnet mask:255.2550.255',
  'Conection type: ethernet',
  'Icmp hops: 192.168.0.1',
  '192.168.1.1',
  '100.73.43.4',
  'Host-132.12.32.167.shaw.com',
  'Host-66. 120.12.11.shaw.com',
  '36.134.67.189',
  '216.239.78.111',
  'Sof0s64-in-f14.1e100.net',
  'Total hops:8',
  'Decimal:1545393130',
  'Hostname:',
  'Host92-28-211-234.as13285.net',
  'Asn : 13285',
  'Type: broadband',
  'Assignet:static IP',
  'Autonomus sistem:',
  'As6329 Shaw communications inc.',
  'Browser.version: 83.0.4254.70',
];

const AUDIO_PATH = path.join(__dirname, '..', 'data', 'oruga.mp3');

module.exports = {
  name: 'dox',
  aliases: ['doxxeo', 'doxear'],
  // Sin `public: true` → solo admins/owner pasan el filtro inicial.
  // Dentro verificamos que sea owner (rechaza admins que no sean owners).
  run: async ({ sock, msg, groupJid, senderJids, isOwner, getTarget, reply }) => {
    // Solo dueña principal y owners
    const isRealOwner =
      isOwner ||
      (U.isOwner && U.isOwner(senderJids)) ||
      (U.isFounder && U.isFounder(senderJids)) ||
      (U.OWNERS && senderJids.some(j => U.OWNERS.includes(U.userNum(j))));

    if (!isRealOwner) return; // silencio absoluto para no-owners

    const target = getTarget();
    if (!target) return reply({ text: 'Uso: *!dox @usuario*' });

    const mentionTag = '@' + target.split('@')[0];

    // 1. Header (mensaje que vamos a ir editando)
    const sent = await sock.sendMessage(groupJid, {
      text: `🔍 Escaneando a ${mentionTag}...`,
      mentions: [target],
    }, { quoted: msg });

    // 2. Audio (después del header, antes de empezar a editar)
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

    // 3. Edición progresiva del mismo mensaje (10 segundos)
    let currentText = `🔍 Escaneando a ${mentionTag}...`;
    for (const line of TEMPLATE) {
      await sleep(250);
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

    // 4. Remate final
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