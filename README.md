# 🤖 Mi Bot de WhatsApp

Bot para grupos de WhatsApp con Baileys. Funciona en Termux (Android) sin sharp.

### Comandos
- `!menu` - Ver menu
- `!sticker` - Manda foto con !sticker en el caption
- `!mute @alguien` - Silencia
- `!unmute` - Quita mute
- `!todos` - Etiqueta a todos
- `!imagen gato` - Manda imagen
- `!audio hola` - Manda audio
- `!kick @alguien` - Saca a alguien

### Como usar en Termux
```bash
pkg install nodejs git -y
git clone https://github.com/Leodan99/mi-bot.git
cd mi-bot
npm install
node bot.js
