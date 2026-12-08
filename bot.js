const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, downloadMediaMessage } = require('@whiskeysockets/baileys');
const qrcode = require('qrcode-terminal');
const sharp = require('sharp');
const fs = require('fs');
const pino = require('pino');

let silenciados = [];
if (fs.existsSync('mute.json')) silenciados = JSON.parse(fs.readFileSync('mute.json'));

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('sesion');
    const sock = makeWASocket({
        auth: state,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false,
        browser: ['Mi Bot', 'Chrome', '1.0']
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;
        if (qr) {
            console.log('ESCANEA ESTE QR:');
            qrcode.generate(qr, { small: true });
        }
        if (connection === 'open') console.log('BOT LISTO PAPU 😎 24/7');
        if (connection === 'close') {
            const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
            if (shouldReconnect) startBot();
        }
    });

    sock.ev.on('messages.upsert', async ({ messages }) => {
        const msg = messages[0];
        if (!msg.message || msg.key.fromMe) return;
        const jid = msg.key.remoteJid;
        if (!jid.endsWith('@g.us')) return;

        const texto = (msg.message.conversation || msg.message.extendedTextMessage?.text || '').toLowerCase();
        const sender = msg.key.participant;

        if (silenciados.includes(sender)) {
            await sock.sendMessage(jid, { delete: msg.key });
            return;
        }

        const reply = (t) => sock.sendMessage(jid, { text: t }, { quoted: msg });

        if (texto === '!menu') {
            return reply(`🤖 *MENU DEL BOT* 🤖\n\n!sticker - Manda foto con caption !sticker\n!mute @alguien - Silencia\n!unmute - Quita mute\n!todos - Etiqueta a todos\n!imagen gato - Manda imagen\n!audio hola - Manda audio\n!kick @alguien - Saca a alguien`);
        }

        if (msg.message.imageMessage && msg.message.imageMessage.caption === '!sticker') {
            const buffer = await downloadMediaMessage(msg, 'buffer', {});
            const webp = await sharp(buffer).resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp().toBuffer();
            return sock.sendMessage(jid, { sticker: webp }, { quoted: msg });
        }

        if (texto.startsWith('!mute')) {
            const mencionados = msg.message.extendedTextMessage?.contextInfo?.mentionedJid || [];
            if (mencionados.length === 0) return reply('Etiqueta a quien quieres silenciar: !mute @Juan');
            silenciados.push(mencionados[0]);
            fs.writeFileSync('mute.json', JSON.stringify(silenciados));
            return reply(`🔇 Silenciado`);
        }
        if (texto === '!unmute') {
            silenciados = [];
            fs.writeFileSync('mute.json', '[]');
            return reply('🔊 Ya todos pueden hablar');
        }

        if (texto === '!todos') {
            const metadata = await sock.groupMetadata(jid);
            const participantes = metadata.participants.map(p => p.id);
            return sock.sendMessage(jid, { text: '🔔 *LLAMADO A TODOS* 🔔\n\nYa vengan al rol!', mentions: participantes });
        }

        if (texto.startsWith('!imagen')) {
            const q = texto.replace('!imagen', '').trim() || 'gato';
            return sock.sendMessage(jid, { image: { url: `https://source.unsplash.com/600x600/?${q}` }, caption: `Aqui tu imagen de ${q} papu` }, { quoted: msg });
        }

        if (texto.startsWith('!audio')) {
            const decir = texto.replace('!audio', '').trim() || 'Hola grupo';
            const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(decir)}&tl=es&client=tw-ob`;
            const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
            const buf = Buffer.from(await res.arrayBuffer());
            return sock.sendMessage(jid, { audio: buf, mimetype: 'audio/mp4', ptt: true }, { quoted: msg });
        }

        if (texto.startsWith('!kick')) {
            const mencionados = msg.message.extendedTextMessage?.contextInfo?.mentionedJid || [];
            if (mencionados.length === 0) return reply('Etiqueta a quien quieres sacar: !kick @Juan');
            await sock.groupParticipantsUpdate(jid, mencionados, 'remove');
            return reply('👢 Sacado del grupo');
        }
    });
}
startBot();
