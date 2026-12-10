const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, downloadContentFromMessage } = require('@whiskeysockets/baileys');
const pino = require('pino');
const fs = require('fs');
const { exec } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);
const yts = require('yt-search');
let silenciados = new Set();
function crearExif() {
  const json = {
    'sticker-pack-id': 'aurora-bot',
    'sticker-pack-name': 'Bot-Aurora',
    'sticker-pack-publisher': 'Hecho por Aurora - Starr',
    'emojis': ['😎']
  };
  const jsonBuf = Buffer.from(JSON.stringify(json), 'utf-8');
  const header = Buffer.from([
    0x49,0x49,0x2A,0x00,0x08,0x00,0x00,0x00,0x01,0x00,0x41,0x57,
    0x07,0x00,0x00,0x00,0x00,0x00,0x16,0x00,0x00,0x00
  ]);
  header.writeUIntLE(jsonBuf.length, 14, 4);
  return Buffer.concat([header, jsonBuf]);
}
process.on('uncaughtException', (e) => { console.log('Error pero no me apago:', e.message); });
process.on('unhandledRejection', (e) => { console.log('Error pero sigo viva:', e?.message); });
async function buscarPinterest(query) {
  try {
    const res = await fetch('https://www.pinterest.com/search/pins/?q=' + encodeURIComponent(query), { headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 Chrome/120 Safari/537.36' } });
    const html = await res.text();
    const matches = [...html.matchAll(/https:\/\/i\.pinimg\.com\/originals\/[a-z0-9\/._-]+\.(?:jpg|jpeg|png|webp)/gi)].map(m => m[0]);
    const uniques = [...new Set(matches)];
    if (uniques.length === 0) return null;
    return uniques[Math.floor(Math.random()*Math.min(uniques.length, 10))];
  } catch(e) { return null; }
}
async function start() {
  const { version } = await fetchLatestBaileysVersion();
  const { state, saveCreds } = await useMultiFileAuthState('sesion');
  const sock = makeWASocket({ version, auth: state, logger: pino({ level: 'silent' }), printQRInTerminal: false, browser: ['Chrome', 'Chrome', '1.0'] });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect } = update;
    if (connection === 'close') {
      const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
      if (shouldReconnect) start();
    } else if (connection === 'open') {
      console.log('BOT LISTO PAPU 😎 - SOY AURORA ✨');
    }
  });
  sock.ev.on('messages.upsert', async (m) => {
    try {
      const msg = m.messages[0];
      // Bienvenida / despedida por stub
      if (msg.messageStubType === 27 || msg.messageStubType === 29 || msg.messageStubType === 31) {
        try {
          const nuevos = msg.messageStubParameters || [];
          for (let pnRaw of nuevos) {
            let texto = String(pnRaw);
            if (pnRaw && typeof pnRaw === 'object') texto = String(pnRaw.id || pnRaw.jid || '');
            let num = (texto.match(/\d{10,}/) || [])[0] || '';
            if (!num) continue;
            let jid = num + '@s.whatsapp.net';
            try {
              const meta = await sock.groupMetadata(msg.key.remoteJid);
              const encontrado = meta.participants.find(x => (x.lid && x.lid.includes(num)) || (x.id && x.id.includes(num)));
              if (encontrado) { jid = encontrado.id; num = jid.split('@')[0]; }
            } catch(e) {}
            await sock.sendMessage(msg.key.remoteJid, { text: 'Bienvenid@ al grupo papu 😎✨ @' + num + '\nEscribe !menu para ver los comandos\n- Aurora', mentions: [jid] });
          }
        } catch(e) {}
        return;
      }
      if (msg.messageStubType === 28 || msg.messageStubType === 30 || msg.messageStubType === 32) {
        try { await sock.sendMessage(msg.key.remoteJid, { text: 'Se fue un papu 👋\nQue te vaya bien\n- Aurora\n\n> Nunca importó' }); } catch(e) {}
        return;
      }

      if (msg.messageStubType === 28 || msg.messageStubType === 30 || msg.messageStubType === 32) {
        try { await sock.sendMessage(msg.key.remoteJid, { text: 'Se fue un papu 👋\nQue te vaya bien\n- Aurora\n\n> Nunca importó' }); } catch(e) {}
        return;
      }

      if (!msg.message || msg.key.fromMe) return;
      const texto = msg.message.conversation || msg.message.extendedTextMessage?.text || msg.message.imageMessage?.caption || msg.message.videoMessage?.caption || '';
      const from = msg.key.remoteJid;
      const isGroup = from.endsWith('@g.us');
      const sender = msg.key.participant || from;
      const senderPn = msg.key.participantPn || msg.key.participantAlt || sender;
      const cmd = texto.toLowerCase().trim();
      const args = texto.trim().split(' ').slice(1).join(' ');
      if (isGroup) {
        let estaSilenciado = false;
        for (let s of silenciados) {
          if (s.startsWith(sender + '|') || s.startsWith(senderPn + '|')) estaSilenciado = true;
          const baseSender = sender.split('@')[0];
          const basePn = senderPn.split('@')[0];
          if (s.includes(baseSender) || s.includes(basePn)) estaSilenciado = true;
        }
        if (estaSilenciado) {
          try { await sock.sendMessage(from, { delete: msg.key }); } catch(e) {}
          return;
        }
      }
      if (cmd === '!menu') {
        await sock.sendMessage(from, { text: 'Hola papu 😎\n\n!menu - ver esto\n!hola - saludar\n!ping - ver si estoy vivo\n!info - info del grupo\n!tagall - mencionar a todos\n!chiste - chiste random\n!dado - tirar dado\n!moneda - volado\n!sticker - manda foto + !sticker\n!imagen <lo que quieras> - buscar imagen\n!meme - meme random\n!play <cancion> - buscar musica\n!kick @alguien - sacar del grupo\n!silenciar @alguien - borrarle mensajes\n!desilenciar @alguien - perdonarlo\n!id - ver tu id' });
      }
      if (cmd === '!hola') { await sock.sendMessage(from, { text: 'Que onda papu 😎 Soy Aurora ✨' }); }
      if (cmd === '!ping') { await sock.sendMessage(from, { text: 'Pong! Estoy viva papu 🟢 Soy Aurora ✨' }); }
      if (cmd === '!id') { await sock.sendMessage(from, { text: 'Tu id es: ' + sender }); }
      if (cmd === '!chiste') {
        const chistes = ['¿Por qué el libro de matemáticas lloraba? Porque tenía muchos problemas','¿Qué le dice un bit a otro? Nos vemos en el bus','¿Por qué los programadores confunden Halloween con Navidad? Porque OCT 31 == DEC 25'];
        await sock.sendMessage(from, { text: chistes[Math.floor(Math.random()*chistes.length)] });
      }
      if (cmd === '!dado') { await sock.sendMessage(from, { text: 'Te salio: ' + (Math.floor(Math.random()*6)+1) }); }
      if (cmd === '!moneda') { await sock.sendMessage(from, { text: 'Salio: ' + (Math.random()>0.5?'Cara':'Cruz') }); }
      if (cmd === '!meme') {
        try {
          let data = null;
          for (let i=0; i<5; i++) {
            const res = await fetch('https://meme-api.com/gimme/wholesomememes');
            const j = await res.json();
            if (!j.nsfw && !j.spoiler) { data = j; break; }
          }
          if (!data) { await sock.sendMessage(from, { text: 'No encontré meme papu' }); return; }
          await sock.sendMessage(from, { image: { url: data.url }, caption: data.title + '\n\nMeme por Aurora' });
        } catch(e) { await sock.sendMessage(from, { text: 'No pude traer meme papu' }); }
      }
      if (cmd.startsWith('!imagen')) {
        if (!args) { await sock.sendMessage(from, { text: 'Pon !imagen + lo que quieras papu' }); return; }
        try {
          await sock.sendMessage(from, { text: 'Buscando imagen de ' + args + '...' });
          let url = await buscarPinterest(args);
          let origen = 'Pinterest';
          if (!url) {
            const res = await fetch('https://api.openverse.org/v1/images/?q=' + encodeURIComponent(args) + '&page_size=5');
            const data = await res.json();
            if (!data.results || data.results.length === 0) { await sock.sendMessage(from, { text: 'No encontré nada de ' + args }); return; }
            url = data.results[Math.floor(Math.random()*data.results.length)].url;
            origen = 'Openverse';
          }
          await sock.sendMessage(from, { image: { url }, caption: 'Imagen de ' + args + ' por Aurora\nDe: ' + origen });
        } catch(e) { await sock.sendMessage(from, { text: 'No pude traer imagen' }); }
      }
      if (cmd.startsWith('!play')) {
        if (!args) { await sock.sendMessage(from, { text: 'Pon !play + la canción papu' }); return; }
        try {
          await sock.sendMessage(from, { text: 'Buscando tu música papu...' });
          const r = await yts(args);
          const v = r.videos[0];
          if (!v) { await sock.sendMessage(from, { text: 'No la encontré papu' }); return; }
          await sock.sendMessage(from, { text: '🎵 ' + v.title + '\n' + v.url + '\n\nDescargando audio...' });
          try {
            await execAsync('yt-dlp -x --audio-format mp3 -o musica.mp3 "' + v.url + '" --no-playlist -q');
            if (!fs.existsSync('musica.mp3')) { await sock.sendMessage(from, { text: 'No pude descargar' }); return; }
            await sock.sendMessage(from, { audio: fs.readFileSync('musica.mp3'), mimetype: 'audio/mpeg', fileName: v.title + '.mp3' });
            try { fs.unlinkSync('musica.mp3'); } catch(e) {}
          } catch(e) { await sock.sendMessage(from, { text: 'No pude descargar' }); }
        } catch(e) { await sock.sendMessage(from, { text: 'No pude descargar' }); }
      }
      if (cmd === '!info') {
        if (!isGroup) { await sock.sendMessage(from, { text: 'Esto solo jala en grupos papu' }); return; }
        try {
          const meta = await sock.groupMetadata(from);
          await sock.sendMessage(from, { text: 'Info del grupo\nNombre: ' + meta.subject + '\nParticipantes: ' + meta.participants.length });
        } catch(e) { await sock.sendMessage(from, { text: 'No pude sacar la info' }); }
      }
      if (cmd === '!tagall') {
        if (!isGroup) { await sock.sendMessage(from, { text: 'Solo en grupos papu' }); return; }
        try {
          const meta = await sock.groupMetadata(from);
          const mentions = meta.participants.map(p=>p.id);
          let txt='INVOCANDO AL GRUPO 🗣️🔥\n\n';
          meta.participants.forEach(p=>{ txt += '@' + p.id.split('@')[0] + ' '; });
          await sock.sendMessage(from, { text: txt, mentions });
        } catch(e) { await sock.sendMessage(from, { text: 'No pude taggear' }); }
      }
      if (cmd.startsWith('!kick')) {
        if (!isGroup) { await sock.sendMessage(from, { text: 'Solo en grupos papu' }); return; }
        const mentioned = msg.message.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
        if (!mentioned) { await sock.sendMessage(from, { text: 'Menciona a quien quieres sacar' }); return; }
        try { await sock.groupParticipantsUpdate(from, [mentioned], 'remove'); await sock.sendMessage(from, { text: 'Adiós papu 👋 Lo sacó Aurora ✨' }); } catch(e) { await sock.sendMessage(from, { text: 'No pude sacarlo, ¿Soy admin?' }); }
      }
      if (cmd.startsWith('!silenciar')) {
        if (!isGroup) { await sock.sendMessage(from, { text: 'Solo en grupos papu' }); return; }
        const mentioned = msg.message.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
        if (!mentioned) { await sock.sendMessage(from, { text: 'Menciona a quien quieres silenciar' }); return; }
        silenciados.add(mentioned + '|' + from);
        await sock.sendMessage(from, { text: 'Silenciado papu' });
      }
      if (cmd.startsWith('!desilenciar')) {
        const mentioned = msg.message.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
        if (!mentioned) { await sock.sendMessage(from, { text: 'Menciona a quien quieres perdonar' }); return; }
        for (let s of [...silenciados]) { if (s.includes(mentioned.split('@')[0])) silenciados.delete(s); }
        silenciados.delete(mentioned + '|' + from);
        await sock.sendMessage(from, { text: 'Ya lo perdoné papu' });
      }
      if (cmd === '!sticker') {
        try {
          const quoted = msg.message.extendedTextMessage?.contextInfo?.quotedMessage;
          let imgMsg = msg.message.imageMessage || quoted?.imageMessage;
          if (!imgMsg) { await sock.sendMessage(from, { text: 'Manda una foto con !sticker o responde a una foto con !sticker papu' }); return; }
          await sock.sendMessage(from, { text: 'Haciendo tu sticker papu... ⏳✨' });
          let buffer = Buffer.from([]);
          const stream = await downloadContentFromMessage(imgMsg, 'image');
          for await (const chunk of stream) { buffer = Buffer.concat([buffer, chunk]); }
          fs.writeFileSync('temp.jpg', buffer);
          await execAsync('ffmpeg -y -i temp.jpg -vf "scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000" -frames:v 1 -c:v libwebp temp.webp');
          let finalFile = 'temp.webp';
          try {
            fs.writeFileSync('exif.exif', crearExif());
            await execAsync('webpmux -set exif exif.exif temp.webp -o temp2.webp');
            if (fs.existsSync('temp2.webp') && fs.statSync('temp2.webp').size > 100) {
              finalFile = 'temp2.webp';
              console.log('Sticker con leyenda listo ✨');
            }
          } catch(e2) {
            console.log('webpmux fallo, mando sin leyenda');
          }
          const webp = fs.readFileSync(finalFile);
          await sock.sendMessage(from, { sticker: webp });
          try { if (fs.existsSync('temp.jpg')) fs.unlinkSync('temp.jpg'); if (fs.existsSync('temp.webp')) fs.unlinkSync('temp.webp'); if (fs.existsSync('temp2.webp')) fs.unlinkSync('temp2.webp'); if (fs.existsSync('exif.exif')) fs.unlinkSync('exif.exif'); } catch(e) {}
        } catch(e) {
          console.log(e);
          await sock.sendMessage(from, { text: 'No pude hacer el sticker papu' });
        }
      }
    } catch(e) {
      console.log('Error en mensaje pero sigo viva:', e.message);
    }
  });
}
start();
