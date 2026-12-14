#!/usr/bin/env node
/**
 * Memindahkan gambar chat lama dari public/uploads/chat (bisa dibuka publik)
 * ke storage/chat (privat). Pesan lama tetap tampil: server otomatis mengubah URL-nya.
 *   node scripts/move-chat-uploads.js
 */
const fs = require('fs');
const path = require('path');

const from = path.join(process.cwd(), 'public', 'uploads', 'chat');
const to = path.join(process.cwd(), 'storage', 'chat');

if (!fs.existsSync(from)) {
    console.log('Tidak ada folder public/uploads/chat — tidak ada yang perlu dipindah.');
    process.exit(0);
}
fs.mkdirSync(to, { recursive: true });
let moved = 0;
for (const name of fs.readdirSync(from)) {
    const src = path.join(from, name);
    if (!fs.statSync(src).isFile()) continue;
    const dst = path.join(to, name);
    if (!fs.existsSync(dst)) fs.copyFileSync(src, dst);
    fs.unlinkSync(src);
    moved++;
}
console.log(`Selesai: ${moved} gambar dipindah ke storage/chat.`);
