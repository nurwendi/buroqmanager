// RouterOS 7.18+ mengirim balasan "!empty" untuk perintah print yang hasilnya kosong.
// node-routeros 1.6.x belum mengenalnya dan melempar UNKNOWNREPLY (bahkan bisa membuat proses crash).
// Patch ini menganggap "!empty" sebagai hasil kosong; RouterOS tetap mengirim "!done" sesudahnya.
import * as ChannelModule from 'node-routeros/dist/Channel.js';

if (!globalThis.__routerosEmptyPatched) {
    globalThis.__routerosEmptyPatched = true;
    try {
        const Channel = ChannelModule.Channel || ChannelModule.default?.Channel;
        const original = Channel.prototype.processPacket;
        Channel.prototype.processPacket = function (packet) {
            if (Array.isArray(packet) && packet[0] === '!empty') return;
            return original.call(this, packet);
        };
    } catch (e) {
        console.warn('[routeros-patch] gagal memasang patch !empty:', e.message);
    }
}
