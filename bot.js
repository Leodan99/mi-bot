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

        const texto = (msg.message.conversation || msg.message.extendedTextMessage?.text || msg.message.imageMessage?.caption || '').toLowerCase();
        const sender = msg.key.participant;

        // Si esta silenciado, borra su mensaje
        if (silenciados.includes(sender)) {
            await sock.sendMessage(jid, { delete: msg.key });
            return;
        }

        const reply = (t) => sock.sendMessage(jid, { text: t }, { quoted: msg });

        // --- MENU ---
        if (texto === '!menu') {
            return reply(`🤖 *MENU DEL BOT* 🤖\n\n*GRUPO*\n!sticker - Haz sticker\n!mute @alguien - Silencia\n!unmute - Quita mute\n!todos - Etiqueta a todos\n!kick @alguien - Saca a alguien\n\n*BUSQUEDAS*\n!musica [cancion] - Busca musica\n!buscar [algo] - Busca en internet\n!youtube [algo] - Busca videos\n!wiki [algo] - Busca en Wikipedia\n!imagen [algo] - Manda imagen\n!audio [texto] - Manda audio\n\n*DIVERSIÓN ROL*\n!dado - Tira un dado\n!chiste - Cuenta un chiste`);
        }

        // --- STICKER ---
        if (msg.message.imageMessage && texto === '!sticker') {
            try {
                const buffer = await downloadMediaMessage(msg, 'buffer', {});
                const webp = await sharp(buffer).resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp().toBuffer();
                return sock.sendMessage(jid, { sticker: webp }, { quoted: msg });
            } catch { return reply('No pude hacer el sticker papu, intenta con otra foto'); }
        }
        if (texto === '!sticker') {
            return reply('Manda una foto con el texto !sticker en el caption papu');
        }

        // --- MUTE / UNMUTE ---
        if (texto.startsWith('!mute')) {
            const mencionados = msg.message.extendedTextMessage?.contextInfo?.mentionedJid || [];
            if (mencionados.length === 0) return reply('Etiqueta a quien quieres silenciar: !mute @Juan');
            if (!silenciados.includes(mencionados[0])) silenciados.push(mencionados[0]);
            fs.writeFileSync('mute.json', JSON.stringify(silenciados));
            return reply(`🔇 Silenciado, ya no puede hablar`);
        }
        if (texto === '!unmute') {
            silenciados = [];
            fs.writeFileSync('mute.json', '[]');
            return reply('🔊 Ya todos pueden hablar');
        }

        // --- TODOS ---
        if (texto === '!todos') {
            const metadata = await sock.groupMetadata(jid);
            const participantes = metadata.participants.map(p => p.id);
            return sock.sendMessage(jid, { text: '🔔 *LLAMADO A TODOS* 🔔\n\nYa vengan al rol!', mentions: participantes });
        }

        // --- IMAGEN ---
        if (texto.startsWith('!imagen')) {
            const q = texto.replace('!imagen', '').trim() || 'gato';
            return sock.sendMessage(jid, { image: { url: `https://source.unsplash.com/600x600/?${encodeURIComponent(q)}` }, caption: `Aqui tu imagen de ${q} papu` }, { quoted: msg });
        }

        // --- AUDIO ---
        if (texto.startsWith('!audio')) {
            const decir = texto.replace('!audio', '').trim() || 'Hola grupo';
            try {
                const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(decir)}&tl=es&client=tw-ob`;
                const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
                const buf = Buffer.from(await res.arrayBuffer());
                return sock.sendMessage(jid, { audio: buf, mimetype: 'audio/mp4', ptt: true }, { quoted: msg });
            } catch { return reply('No pude hacer el audio papu'); }
        }

        // --- KICK ---
        if (texto.startsWith('!kick')) {
            const mencionados = msg.message.extendedTextMessage?.contextInfo?.mentionedJid || [];
            if (mencionados.length === 0) return reply('Etiqueta a quien quieres sacar: !kick @Juan');
            await sock.groupParticipantsUpdate(jid, mencionados, 'remove');
            return reply('👢 Sacado del grupo');
        }

        // --- MUSICA ---
        if (texto.startsWith('!musica')) {
            const q = texto.replace('!musica', '').trim();
            if (!q) return reply('Escribe: !musica Bad Bunny');
            try {
                const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&limit=1`);
                const data = await res.json();
                if (!data.results || data.results.length === 0) return reply('No encontré esa rola papu');
                const song = data.results[0];
                await sock.sendMessage(jid, { text: `🎵 *${song.trackName}*\n👤 ${song.artistName}\n💿 ${song.collectionName}\n\n▶️ YouTube: https://www.youtube.com/results?search_query=${encodeURIComponent(q)}\n🎧 Escucha preview:` }, { quoted: msg });
                return sock.sendMessage(jid, { audio: { url: song.previewUrl }, mimetype: 'audio/mp4', ptt: false }, { quoted: msg });
            } catch { return reply('No pude buscar la musica ahorita'); }
        }

        // --- BUSCAR EN INTERNET ---
        if (texto.startsWith('!buscar')) {
            const q = texto.replace('!buscar', '').trim();
            if (!q) return reply('Escribe: !buscar quien es Goku');
            try {
                const res = await fetch(`https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1`);
                const data = await res.json();
                let respuesta = data.AbstractText || data.RelatedTopics?.[0]?.Text || 'No encontré mucho, pero aquí tienes el link:';
                return reply(`🔍 *Busqueda: ${q}*\n\n${respuesta}\n\n🔗 Google: https://www.google.com/search?q=${encodeURIComponent(q)}`);
            } catch { return reply(`🔍 Aquí tienes el link papu: https://www.google.com/search?q=${encodeURIComponent(q)}`); }
        }

        // --- YOUTUBE ---
        if (texto.startsWith('!youtube')) {
            const q = texto.replace('!youtube', '').trim() || 'musica';
            return reply(`▶️ *YouTube: ${q}*\n\nhttps://www.youtube.com/results?search_query=${encodeURIComponent(q)}`);
        }

        // --- WIKIPEDIA ---
        if (texto.startsWith('!wiki')) {
            const q = texto.replace('!wiki', '').trim();
            if (!q) return reply('Escribe: !wiki Mexico');
            try {
                const res = await fetch(`https://es.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(q)}`);
                const data = await res.json();
                if (data.extract) return reply(`📖 *${data.title}*\n\n${data.extract.substring(0, 800)}\n\n🔗 ${data.content_urls?.desktop?.page || ''}`);
                return reply('No encontré eso en Wikipedia papu');
            } catch { return reply('No pude buscar en Wikipedia ahorita'); }
        }

        // --- DADO ---
        if (texto === '!dado') {
            const dado = Math.floor(Math.random() * 20) + 1;
            return reply(`🎲 Tiraste un dado de 20 y te salió: *${dado}* ${dado === 20 ? '¡CRITICO! 🔥' : dado === 1 ? '¡FALLO! 💀' : ''}`);
        }

        // --- CHISTE ---
        if (texto === '!chiste') {
            const chistes = ['¿Por qué el libro de mates está triste? Porque tiene muchos problemas 😂', '¿Qué le dice un bit a otro? Nos vemos en el bus 🚌', '¿Por qué los pájaros no usan Facebook? Porque ya tienen Twitter 🐦'];
            return reply(chistes[Math.floor(Math.random() * chistes.length)]);
        }
    });
}
startBot();
