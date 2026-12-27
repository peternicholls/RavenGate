// X11 input for the isolated Xvfb display used by the native folder test.
// No connection is made outside the disposable Linux test container.
import { connect, type Socket } from 'node:net';
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class NativeDisplay {
  private data: Buffer;
  private sequence: number;
  private pending: Map<number, { resolve: (reply: Buffer) => void; reject: (error: Error) => void }>;
  private keys: Map<number, { code: number; shift: boolean }>;
  private socket!: Socket;
  private setup: ((reply: Buffer) => void) | null = null;
  private root = 0;
  private xtest = 0;
  constructor() {
    this.data = Buffer.alloc(0);
    this.sequence = 0;
    this.pending = new Map();
    this.keys = new Map();
  }
  async open() {
    if (process.platform !== 'linux' || process.env.DISPLAY !== ':99' || process.env.BETA_NATIVE_FOLDER !== '1')
      throw new Error('Native interaction is restricted to the isolated test display.');
    this.socket = connect('/tmp/.X11-unix/X99');
    await new Promise((resolve, reject) => {
      this.socket.once('connect', resolve);
      this.socket.once('error', reject);
    });
    this.socket.on('data', (chunk) => { this.data = Buffer.concat([this.data, typeof chunk === 'string' ? Buffer.from(chunk) : chunk]); this.consume(); });
    const setup = new Promise<Buffer>((resolve) => { this.setup = resolve; });
    const hello = Buffer.alloc(12);
    hello[0] = 0x6c;
    hello.writeUInt16LE(11, 2);
    this.socket.write(hello);
    const reply = await setup;
    if (reply[0] !== 1) throw new Error('The isolated X display refused the connection.');
    this.root = reply.readUInt32LE(40 + ((reply.readUInt16LE(24) + 3) & ~3) + reply[29] * 8);
    const extension = await this.request(98, 16, (b) => { b.writeUInt16LE(5, 4); b.write('XTEST', 8); });
    if (!extension[8]) throw new Error('XTEST is unavailable on the test display.');
    this.xtest = extension[9];
    const mapping = await this.request(101, 8, (b) => { b[4] = 8; b[5] = 248; });
    const perCode = mapping[1];
    for (let code = 8; code < 256; code++) {
      for (let slot = 0; slot < perCode; slot++) {
        const sym = mapping.readUInt32LE(32 + ((code - 8) * perCode + slot) * 4);
        if (sym && !this.keys.has(sym)) this.keys.set(sym, { code, shift: slot % 2 === 1 });
      }
    }
    return this;
  }
  consume() {
    if (this.setup) {
      if (this.data.length < 8) return;
      const size = 8 + this.data.readUInt16LE(6) * 4;
      if (this.data.length < size) return;
      const reply = this.data.subarray(0, size);
      this.data = this.data.subarray(size);
      const resolve = this.setup;
      this.setup = null;
      resolve(reply);
    }
    while (this.data.length >= 32) {
      const type = this.data[0] & 127;
      const size = type === 1 || type === 35 ? 32 + this.data.readUInt32LE(4) * 4 : 32;
      if (this.data.length < size) return;
      const reply = this.data.subarray(0, size);
      this.data = this.data.subarray(size);
      const seq = reply.readUInt16LE(2);
      const entry = this.pending.get(seq);
      if (entry && (type === 0 || type === 1)) {
        this.pending.delete(seq);
        if (type === 0) entry.reject(new Error('X11 request failed: ' + reply[1]));
        else entry.resolve(reply);
      }
    }
  }
  send(opcode: number, size: number, fill?: (b: Buffer) => void, minor = 0) {
    const packet = Buffer.alloc(size);
    packet[0] = opcode;
    packet[1] = minor;
    packet.writeUInt16LE(size / 4, 2);
    fill?.(packet);
    this.sequence = (this.sequence + 1) & 65535;
    this.socket.write(packet);
  }
  request(opcode: number, size: number, fill?: (b: Buffer) => void) {
    const seq = (this.sequence + 1) & 65535;
    const result = new Promise<Buffer>((resolve, reject) => this.pending.set(seq, { resolve, reject }));
    this.send(opcode, size, fill);
    return result;
  }
  key(sym: number, down: boolean) {
    const key = this.keys.get(sym);
    if (!key) throw new Error('The test keyboard does not support this character.');
    this.send(this.xtest, 36, (b) => { b[4] = down ? 2 : 3; b[5] = key.code; }, 2);
  }
  async tap(sym: number, modifiers: number[] = []) {
    for (const mod of modifiers) this.key(mod, true);
    const shift = this.keys.get(sym)?.shift;
    if (shift) this.key(0xffe1, true);
    this.key(sym, true);
    this.key(sym, false);
    if (shift) this.key(0xffe1, false);
    for (const mod of [...modifiers].reverse()) this.key(mod, false);
    await this.request(43, 4);
  }
  async chooser() {
    const search = async (parent: number, depth: number): Promise<number | null> => {
      try {
        const tree = await this.request(15, 8, (b) => b.writeUInt32LE(parent, 4));
        for (let i = 0; i < tree.readUInt16LE(16); i++) {
          const id = tree.readUInt32LE(32 + i * 4);
          try {
            const property = await this.request(20, 24, (b) => {
              b.writeUInt32LE(id, 4);
              b.writeUInt32LE(39, 8); // WM_NAME
              b.writeUInt32LE(1024, 20);
            });
            if (property[1]) {
              const title = property.subarray(32, 32 + property.readUInt32LE(16)).toString();
              if (title.startsWith('Select a folder') || title === 'Select where this site can save changes') return id;
            }
            if (depth < 5) {
              const found = await search(id, depth + 1);
              if (found) return found;
            }
          } catch { /* A native window may have closed during inspection. */ }
        }
      } catch { /* A native window may have closed during inspection. */ }
      return null;
    };
    return search(this.root, 0);
  }
  async selectTestFolder() {
    let id = null;
    for (let i = 0; i < 100 && !id; i++) {
      id = await this.chooser();
      if (!id) await delay(100);
    }
    if (!id) throw new Error('Chromium did not open its native folder chooser.');
    this.send(42, 12, (b) => { b[1] = 2; b.writeUInt32LE(id, 4); });
    await this.request(43, 4);
    await this.tap(0x6c, [0xffe3]); // Ctrl+L
    await delay(300);
    for (const character of '/tmp/ravengate-native-test') await this.tap(character.charCodeAt(0));
    await this.tap(0xff0d); // Enter selects the existing folder
    for (let i = 0; i < 100 && await this.chooser(); i++) await delay(100);
    if (await this.chooser()) throw new Error('The native folder chooser did not close.');
    await delay(500);
    // The Allow button on the pinned Chromium build at 1280×900. This is
    // ordinary pointer input to the visible permission prompt.
    this.send(41, 24, (b) => {
      b.writeUInt32LE(this.root, 8);
      b.writeInt16LE(808, 20);
      b.writeInt16LE(202, 22);
    });
    await this.request(43, 4);
    const button = (type: number) => this.send(this.xtest, 36, (b) => { b[4] = type; b[5] = 1; }, 2);
    button(4);
    await delay(150);
    button(5);
    await this.request(43, 4);
  }
  close() { this.socket?.end(); }
}
