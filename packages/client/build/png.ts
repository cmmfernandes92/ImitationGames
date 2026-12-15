import { deflateSync } from "node:zlib";

/**
 * 8-bit RGBA pixels as a PNG file, each row with whichever filter leaves it smallest. Written in Node rather than
 * by a browser canvas, which would lose the colour under clear pixels.
 */

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc(bytes: Uint8Array): number {
  let c = -1;
  for (const b of bytes) c = (CRC[(c ^ b) & 255] as number) ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  const name = Buffer.from(type, "latin1");
  out.writeUInt32BE(data.length, 0);
  name.copy(out, 4);
  data.copy(out, 8);
  out.writeUInt32BE(crc(Buffer.concat([name, data])), 8 + data.length);
  return out;
}

/** Paeth's predictor, as PNG defines it. */
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

export function encodePng(width: number, height: number, rgba: Uint8Array): Buffer {
  if (rgba.length !== width * height * 4) throw new Error(`expected ${width * height * 4} bytes, got ${rgba.length}`);
  const row = width * 4;
  const raw = Buffer.alloc((row + 1) * height);
  const trial = Buffer.alloc(row);
  for (let y = 0; y < height; y++) {
    const cur = rgba.subarray(y * row, (y + 1) * row);
    const up = y ? rgba.subarray((y - 1) * row, y * row) : null;
    let best = 0;
    let bestSum = Infinity;
    let bestRow = Buffer.alloc(row);
    for (let f = 0; f < 5; f++) {
      let sum = 0;
      for (let i = 0; i < row; i++) {
        const a = i >= 4 ? (cur[i - 4] as number) : 0;
        const b = up ? (up[i] as number) : 0;
        const c = up && i >= 4 ? (up[i - 4] as number) : 0;
        const x = cur[i] as number;
        const p = f === 0 ? x : f === 1 ? x - a : f === 2 ? x - b : f === 3 ? x - ((a + b) >> 1) : x - paeth(a, b, c);
        const v = p & 255;
        trial[i] = v;
        sum += v < 128 ? v : 256 - v;
      }
      if (sum < bestSum) {
        bestSum = sum;
        best = f;
        bestRow = Buffer.from(trial);
      }
    }
    raw[y * (row + 1)] = best;
    bestRow.copy(raw, y * (row + 1) + 1);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8; // bit depth
  head[9] = 6; // RGBA
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}
