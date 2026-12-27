// A local STUN Binding fixture. It never allocates or relays traffic.
const dgram = require('node:dgram');
const fs = require('node:fs');
const ip = process.env.BETA_STUN_IP;
const peer = process.env.BETA_STUN_PEER;
if (!ip || !peer || ip === peer) process.exit(1);
const counts = { sender: 0, receiver: 0, receivedSender: 0, receivedReceiver: 0,
  other: 0, malformed: 0, unsupported: 0, fingerprint: 0 };
const cookie = 0x2112a442;
/** @param {Buffer} bytes */
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const value of bytes) {
    crc ^= value;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function save() { fs.writeFileSync('/tmp/rg-stun-counts.json', JSON.stringify(counts)); }
save();
const socket = dgram.createSocket('udp4');
socket.on('message', (message, source) => {
  if (source.address !== ip && source.address !== peer) { counts.other++; save(); return; }
  counts[source.address === ip ? 'receivedSender' : 'receivedReceiver']++;
  /** @param {'malformed' | 'unsupported' | 'fingerprint'} category */
  const reject = (category) => { counts[category]++; save(); };
  if (message.length < 20 || message.readUInt16BE(0) !== 1 ||
      message.readUInt32BE(4) !== cookie || message.readUInt16BE(2) !== message.length - 20 ||
      (message.length - 20) % 4) { reject('malformed'); return; }
  let fingerprint = false;
  for (let offset = 20; offset < message.length;) {
    if (offset + 4 > message.length) { reject('malformed'); return; }
    const type = message.readUInt16BE(offset), length = message.readUInt16BE(offset + 2);
    const next = offset + 4 + ((length + 3) & ~3);
    if (next > message.length) { reject('malformed'); return; }
    if (type === 0x8028) {
      if (length !== 4 || next !== message.length ||
          message.readUInt32BE(offset + 4) !== ((crc32(message.subarray(0, offset)) ^ 0x5354554e) >>> 0)) {
        reject('fingerprint'); return;
      }
      fingerprint = true;
    } else if (type < 0x8000) { reject('unsupported'); return; } // No authentication or TURN attributes.
    offset = next;
  }
  const reply = Buffer.alloc(fingerprint ? 40 : 32);
  reply.writeUInt16BE(0x0101, 0);
  reply.writeUInt16BE(reply.length - 20, 2);
  reply.writeUInt32BE(cookie, 4);
  message.copy(reply, 8, 8, 20);
  reply.writeUInt16BE(0x0020, 20);
  reply.writeUInt16BE(8, 22);
  reply[25] = 1;
  reply.writeUInt16BE(source.port ^ (cookie >>> 16), 26);
  const octets = source.address.split('.').map(Number);
  const address = (((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) ^ cookie) >>> 0;
  reply.writeUInt32BE(address, 28);
  if (fingerprint) {
    reply.writeUInt16BE(0x8028, 32);
    reply.writeUInt16BE(4, 34);
    reply.writeUInt32BE((crc32(reply.subarray(0, 32)) ^ 0x5354554e) >>> 0, 36);
  }
  socket.send(reply, source.port, source.address, (error) => {
    if (!error) { counts[source.address === ip ? 'sender' : 'receiver']++; save(); }
  });
});
socket.bind(3478, ip);
