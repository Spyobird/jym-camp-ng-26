import { crc32, deflateSync } from 'node:zlib';
import qrcode from 'qrcode-generator';

const SCALE = 10; // pixels per module
const MARGIN = 4; // the quiet zone QR readers need, in modules

function chunk(type: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

// A black-on-white PNG (8-bit greyscale) of a QR code of text, medium error correction, made in memory.
export function qrPng(text: string): Buffer {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const size = (n + 2 * MARGIN) * SCALE;
  const rows = Buffer.alloc((size + 1) * size, 255);
  for (let y = 0; y < size; y++) {
    rows[y * (size + 1)] = 0; // filter type: none
    for (let x = 0; x < size; x++) {
      const r = Math.floor(y / SCALE) - MARGIN;
      const c = Math.floor(x / SCALE) - MARGIN;
      if (r >= 0 && c >= 0 && r < n && c < n && qr.isDark(r, c)) rows[y * (size + 1) + 1 + x] = 0;
    }
  }
  const header = Buffer.alloc(13); // width, height, bit depth 8, colour type 0 (greyscale), then defaults
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
