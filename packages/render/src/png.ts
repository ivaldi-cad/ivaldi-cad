// Reads an 8-bit, non-interlaced RGB or RGBA PNG (what Blender writes) into
// raw pixels, with Node's own zlib: enough to check a render without a library.
import zlib from "node:zlib";

export interface Image { width: number; height: number; channels: 3 | 4; data: Uint8Array }

export function readPng(buf: Uint8Array): Image {
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  if (b.readUInt32BE(0) !== 0x89504e47 || b.readUInt32BE(4) !== 0x0d0a1a0a) throw new Error("not a PNG file");
  let o = 8, width = 0, height = 0, channels: 3 | 4 = 4;
  const idat: Buffer[] = [];
  while (o < b.length) {
    const len = b.readUInt32BE(o), type = b.toString("latin1", o + 4, o + 8), d = b.subarray(o + 8, o + 8 + len);
    if (type === "IHDR") {
      width = d.readUInt32BE(0); height = d.readUInt32BE(4);
      const depth = d[8], colour = d[9], interlace = d[12];
      if (depth !== 8 || (colour !== 2 && colour !== 6) || interlace !== 0) {
        throw new Error(`PNG is bit depth ${depth}, colour type ${colour}, interlace ${interlace}: only 8-bit RGB or RGBA, not interlaced, is read`);
      }
      channels = colour === 6 ? 4 : 3;
    } else if (type === "IDAT") idat.push(d);
    else if (type === "IEND") break;
    o += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels, out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const ft = raw[y * (stride + 1)]!, src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? out[y * stride + x - channels]! : 0;
      const up = y > 0 ? out[(y - 1) * stride + x]! : 0;
      const c = x >= channels && y > 0 ? out[(y - 1) * stride + x - channels]! : 0;
      let p: number;
      switch (ft) {
        case 0: p = 0; break;
        case 1: p = a; break;
        case 2: p = up; break;
        case 3: p = (a + up) >> 1; break;
        case 4: {
          const e = a + up - c, pa = Math.abs(e - a), pb = Math.abs(e - up), pc = Math.abs(e - c);
          p = pa <= pb && pa <= pc ? a : pb <= pc ? up : c; break;
        }
        default: throw new Error(`PNG row ${y} has an unknown filter ${ft}`);
      }
      out[y * stride + x] = (src[x]! + p) & 255;
    }
  }
  return { width, height, channels, data: out };
}
