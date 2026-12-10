// Bot-Aurora: WhatsApp (Baileys) en Termux
// Instalar antes:
//   pkg install nodejs ffmpeg libwebp
//   npm install @whiskeysockets/baileys pino qrcode-terminal

const baileys = require('@whiskeysockets/baileys');
const makeWASocket = baileys.default;
const {
  useMultiFileAuthState,
  DisconnectReason,
  downloadContentFromMessage,
  fetchLatestBaileysVersion,
} = baileys;

const pino = require('pino');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const execAsync = require('util').promisify(exec);

let qrcode = null;
try { qrcode = require('qrcode-terminal'); } catch (_) {}

// ---------- Que el bot no se caiga por errores sueltos ----------
process.on('uncaughtException', (e) => console.log('Error:', e));
process.on('unhandledRejection', (e) => console.log('Rechazo:', e));

// ---------- Carpeta temporal ----------
const TMP = path.join(__dirname, 'tmp');
if (!fs.existsSync(TMP)) fs.mkdirSync(TMP, { recursive: true });

function borrar(...archivos) {
  for (const f of archivos) {
    try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch (_) {}
  }
}

// ---------- EXIF con nombre y autor del paquete ----------
function crearExif() {
  const json = {
    'sticker-pack-id': 'aurora-bot',
    'sticker-pack-name': 'Bot-Aurora',
    'sticker-pack-publisher': 'Hecho por Aurora - Starr',
    'emojis': ['😎'],
  };
  const jsonBuf = Buffer.from(JSON.stringify(json), 'utf-8');
  const header = Buffer.from([
    0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57,
    0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
  ]);
  header.writeUInt32LE(jsonBuf.length, 14);
  return Buffer.concat([header, jsonBuf]);
}

// ---------- Utilidades de mensajes ----------
function desenvolver(message) {
  if (!message) return {};
  return (
    message.ephemeralMessage?.message ||
    message.viewOnceMessage?.message ||
    message.viewOnceMessageV2?.message?.viewOnceMessage?.message ||
    message.documentWithCaptionMessage?.message ||
    message
  );
}

function sacarTexto(m) {
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    ''
  ).trim();
}

async function descargar(mediaMsg, tipo) {
  const stream = await downloadContentFromMessage(mediaMsg, tipo);
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

// ---------- Crear sticker ----------
async function crearSticker(bufferImagen) {
  const id = Date.now() + '_' + Math.floor(Math.random() * 1000);
  const entrada = path.join(TMP, `in_${id}.jpg`);
  const salida = path.join(TMP, `out_${id}.webp`);
  const final = path.join(TMP, `final_${id}.webp`);
  const exifFile = path.join(TMP, `exif_${id}.exif`);

  try {
    fs.writeFileSync(entrada, bufferImagen);

    // Bajamos la calidad hasta que pese menos de 100 KB (limite de WhatsApp)
    let listo = false;
    for (const calidad of [70, 50, 30, 15]) {
      await execAsync(
        `ffmpeg -y -i "${entrada}" -vf "scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000" -frames:v 1 -c:v libwebp -quality ${calidad} -compression_level 6 "${salida}"`
      );
      if (fs.existsSync(salida) && fs.statSync(salida).size <= 100 * 1024) {
        listo = true;
        break;
      }
    }
    if (!fs.existsSync(salida)) throw new Error('ffmpeg no genero el webp');
    if (!listo) console.log('Aviso: el sticker pesa mas de 100 KB');

    // Ponemos la leyenda (Pack Name / Publisher)
    let archivoFinal = salida;
    try {
      fs.writeFileSync(exifFile, crearExif());
      await execAsync(`webpmux -set exif "${exifFile}" "${salida}" -o "${final}"`);
      if (fs.existsSync(final) && fs.statSync(final).size > 100) {
        archivoFinal = final;
        console.log('Sticker con leyenda listo ✨');
      }
    } catch (e) {
      console.log('webpmux fallo, se manda sin leyenda:', e.message);
    }

    return fs.readFileSync(archivoFinal);
  } finally {
    borrar(entrada, salida, final, exifFile);
  }
}

// ---------- Bot ----------
async function iniciar() {
  const { state, saveCreds } = await useMultiFileAuthState('sesion');
  let version;
  try { version = (await fetchLatestBaileysVersion()).version; } catch (_) {}

  const sock = makeWASocket({
    auth: state,
    logger: pino({ level: 'silent' }),
    ...(version ? { version } : {}),
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      console.log('Escanea este QR con WhatsApp:');
      if (qrcode) qrcode.generate(qr, { small: true });
      else console.log('Instala qrcode-terminal: npm install qrcode-terminal');
    }
    if (connection === 'open') console.log('Bot conectado ✅');
    if (connection === 'close') {
      const codigo = lastDisconnect?.error?.output?.statusCode;
      if (codigo === DisconnectReason.loggedOut) {
        console.log('Sesion cerrada. Borra la carpeta "sesion" y vuelve a escanear el QR.');
      } else {
        console.log('Reconectando...');
        setTimeout(iniciar, 3000);
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    const msg = messages[0];
    if (!msg || !msg.message) return;
    const from = msg.key.remoteJid;
    if (from === 'status@broadcast') return;

    const m = desenvolver(msg.message);
    const texto = sacarTexto(m);
    const cmd = texto.split(/\s+/)[0].toLowerCase();

    // ----- !sticker -----
    if (cmd === '!sticker') {
      try {
        const citado = desenvolver(m.extendedTextMessage?.contextInfo?.quotedMessage);
        const imgMsg = m.imageMessage || citado?.imageMessage;

        if (!imgMsg) {
          await sock.sendMessage(
            from,
            { text: 'Manda una foto con !sticker o responde a una foto con !sticker papu' },
            { quoted: msg }
          );
          return;
        }

        await sock.sendMessage(from, { text: 'Haciendo tu sticker papu... ⏳' }, { quoted: msg });

        const bufferImg = await descargar(imgMsg, 'image');
        const webp = await crearSticker(bufferImg);
        await sock.sendMessage(from, { sticker: webp }, { quoted: msg });
      } catch (e) {
        console.log('Error en !sticker:', e);
        await sock.sendMessage(from, { text: 'No pude hacer el sticker papu' }, { quoted: msg });
      }
    }
  });
}

iniciar();
