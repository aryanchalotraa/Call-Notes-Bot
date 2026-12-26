// Generates the extension's PNG icons (an orange rounded square with a white
// speech bubble) with no image libraries. Run: node scripts/make-icons.mjs
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

function icon(size) {
  const rows = [];
  const r = size * 0.22;
  for (let y = 0; y < size; y++) {
    const row = [0];
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size, v = (y + 0.5) / size;
      // rounded square mask
      const dx = Math.max(r - (x + 0.5), 0, x + 0.5 - (size - r));
      const dy = Math.max(r - (y + 0.5), 0, y + 0.5 - (size - r));
      const inside = dx * dx + dy * dy <= r * r;
      // speech bubble: ellipse + tail
      const ell = ((u - 0.5) / 0.32) ** 2 + ((v - 0.45) / 0.24) ** 2 <= 1;
      const tail = v > 0.6 && v < 0.82 && u > 0.3 && u < 0.45 && u - 0.3 < (0.82 - v) * 0.8;
      const lines = ell && Math.abs(u - 0.5) < 0.18 && [0.38, 0.47, 0.56].some((l) => Math.abs(v - l) < 0.025) && size >= 32;
      let px = [0, 0, 0, 0];
      if (inside) px = [194, 65, 12, 255];
      if (inside && (ell || tail)) px = [255, 255, 255, 255];
      if (lines) px = [194, 65, 12, 255];
      row.push(...px);
    }
    rows.push(Buffer.from(row));
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

for (const s of [16, 48, 128]) writeFileSync(`extension/icons/icon${s}.png`, icon(s));
console.log("icons written");
