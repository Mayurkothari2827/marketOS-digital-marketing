// Zero-dependency 1080x1080 PNG generator for Supabase Edge Runtime.
// Produces a valid RGB/RGBA PNG image compressed via Web Streams CompressionStream('deflate')
// so automated festival campaigns always have a public HTTPS PNG for Meta IG/FB publishing.

const WIDTH = 1080;
const HEIGHT = 1080;

// 5x7 uppercase + punctuation bitmap font (each row is 5 bits, MSB on left)
const FONT_5X7: Record<string, number[]> = {
  ' ': [0, 0, 0, 0, 0, 0, 0],
  '!': [4, 4, 4, 4, 4, 0, 4],
  '%': [25, 25, 2, 4, 8, 19, 19],
  '&': [12, 18, 20, 8, 21, 18, 13],
  "'": [4, 4, 8, 0, 0, 0, 0],
  '(': [2, 4, 8, 8, 8, 4, 2],
  ')': [8, 4, 2, 2, 2, 4, 8],
  '+': [0, 4, 4, 31, 4, 4, 0],
  ',': [0, 0, 0, 0, 0, 4, 8],
  '-': [0, 0, 0, 31, 0, 0, 0],
  '.': [0, 0, 0, 0, 0, 0, 4],
  '/': [1, 1, 2, 4, 8, 16, 16],
  '0': [14, 17, 19, 21, 25, 17, 14],
  '1': [4, 12, 4, 4, 4, 4, 14],
  '2': [14, 17, 1, 6, 8, 16, 31],
  '3': [30, 1, 1, 14, 1, 1, 30],
  '4': [2, 6, 10, 18, 31, 2, 2],
  '5': [31, 16, 30, 1, 1, 17, 14],
  '6': [6, 8, 16, 30, 17, 17, 14],
  '7': [31, 1, 2, 4, 8, 8, 8],
  '8': [14, 17, 17, 14, 17, 17, 14],
  '9': [14, 17, 17, 15, 1, 2, 12],
  ':': [0, 4, 0, 0, 0, 4, 0],
  A: [14, 17, 17, 31, 17, 17, 17],
  B: [30, 17, 17, 30, 17, 17, 30],
  C: [14, 17, 16, 16, 16, 17, 14],
  D: [28, 18, 17, 17, 17, 18, 28],
  E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 15],
  H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 2, 18, 12],
  K: [17, 18, 20, 24, 20, 18, 17],
  L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17],
  N: [17, 25, 21, 19, 17, 17, 17],
  O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13],
  R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30],
  T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4],
  W: [17, 17, 17, 21, 21, 27, 17],
  X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4],
  Z: [31, 1, 2, 4, 8, 16, 31],
};

function parseHexRgb(hex: string | undefined, fallback: [number, number, number]): [number, number, number] {
  if (!hex) return fallback;
  const clean = hex.trim().replace('#', '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return fallback;
}

function setPixel(
  buf: Uint8Array,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  alpha = 1
) {
  if (x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT) return;
  const idx = y * (1 + WIDTH * 3) + 1 + x * 3;
  if (alpha >= 1) {
    buf[idx] = r;
    buf[idx + 1] = g;
    buf[idx + 2] = b;
  } else {
    const inv = 1 - alpha;
    buf[idx] = Math.round(buf[idx] * inv + r * alpha);
    buf[idx + 1] = Math.round(buf[idx + 1] * inv + g * alpha);
    buf[idx + 2] = Math.round(buf[idx + 2] * inv + b * alpha);
  }
}

function fillRect(
  buf: Uint8Array,
  x0: number,
  y0: number,
  w: number,
  h: number,
  color: [number, number, number],
  alpha = 1
) {
  const xEnd = Math.min(WIDTH, Math.round(x0 + w));
  const yEnd = Math.min(HEIGHT, Math.round(y0 + h));
  const xStart = Math.max(0, Math.round(x0));
  const yStart = Math.max(0, Math.round(y0));
  for (let y = yStart; y < yEnd; y++) {
    for (let x = xStart; x < xEnd; x++) {
      setPixel(buf, x, y, color[0], color[1], color[2], alpha);
    }
  }
}

function fillCircle(
  buf: Uint8Array,
  cx: number,
  cy: number,
  radius: number,
  color: [number, number, number],
  alpha = 1
) {
  const r2 = radius * radius;
  const yStart = Math.max(0, Math.floor(cy - radius));
  const yEnd = Math.min(HEIGHT - 1, Math.ceil(cy + radius));
  const xStart = Math.max(0, Math.floor(cx - radius));
  const xEnd = Math.min(WIDTH - 1, Math.ceil(cx + radius));
  for (let y = yStart; y <= yEnd; y++) {
    const dy = y - cy;
    for (let x = xStart; x <= xEnd; x++) {
      const dx = x - cx;
      if (dx * dx + dy * dy <= r2) {
        setPixel(buf, x, y, color[0], color[1], color[2], alpha);
      }
    }
  }
}

function drawText(
  buf: Uint8Array,
  text: string,
  xStart: number,
  yStart: number,
  scale: number,
  color: [number, number, number]
) {
  const upper = text
    .toUpperCase()
    .replace(/₹/g, 'RS ')
    .replace(/[^A-Z0-9 !%&'()+,\-./:]/g, ' ');
  let cursorX = xStart;
  for (const ch of upper) {
    const glyph = FONT_5X7[ch] || FONT_5X7[' '];
    for (let row = 0; row < 7; row++) {
      const bits = glyph[row];
      for (let col = 0; col < 5; col++) {
        if ((bits >> (4 - col)) & 1) {
          fillRect(
            buf,
            cursorX + col * scale,
            yStart + row * scale,
            scale,
            scale,
            color,
            1
          );
        }
      }
    }
    cursorX += 6 * scale;
    if (cursorX > WIDTH - 60) break;
  }
}

function wrapLines(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w.slice(0, maxChars);
    } else if ((current + ' ' + w).length <= maxChars) {
      current += ' ' + w;
    } else {
      lines.push(current);
      current = w.slice(0, maxChars);
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return chunk;
}

async function deflateZlib(raw: Uint8Array): Promise<Uint8Array> {
  const compressedStream = new Blob([raw as unknown as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream('deflate'));
  const compressedBuffer = await new Response(compressedStream).arrayBuffer();
  return new Uint8Array(compressedBuffer);
}

export async function generateFestivalCreativePng(params: {
  businessName: string;
  city: string;
  festivalName: string;
  headline: string;
  subheadline: string;
  offerBadge: string;
  ctaText: string;
  primaryColor?: string;
  accentColor?: string;
}): Promise<Uint8Array> {
  const primary = parseHexRgb(params.primaryColor, [41, 71, 179]); // #2947b3
  const accent = parseHexRgb(params.accentColor, [237, 184, 62]); // #edb83e
  const coral: [number, number, number] = [219, 88, 59]; // #db583b
  const darkBase: [number, number, number] = [
    Math.max(12, Math.round(primary[0] * 0.25)),
    Math.max(14, Math.round(primary[1] * 0.25)),
    Math.max(20, Math.round(primary[2] * 0.28)),
  ];
  const cream: [number, number, number] = [255, 252, 245];

  // Raw PNG scanlines: 1 filter byte (0) + WIDTH * 3 RGB bytes per row
  const raw = new Uint8Array(HEIGHT * (1 + WIDTH * 3));

  // Gradient background
  for (let y = 0; y < HEIGHT; y++) {
    const t = y / HEIGHT;
    const rowOffset = y * (1 + WIDTH * 3);
    raw[rowOffset] = 0; // filter type None
    const r = Math.round(darkBase[0] * (1 - t) + primary[0] * 0.55 * t);
    const g = Math.round(darkBase[1] * (1 - t) + primary[1] * 0.55 * t);
    const b = Math.round(darkBase[2] * (1 - t) + primary[2] * 0.55 * t);
    for (let x = 0; x < WIDTH; x++) {
      const idx = rowOffset + 1 + x * 3;
      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
    }
  }

  // Cubist Atelier decorative geometry
  fillCircle(raw, 880, 210, 170, accent, 0.25);
  fillCircle(raw, 910, 180, 105, accent, 0.85);
  fillRect(raw, 0, 0, WIDTH, 20, accent, 1);
  fillRect(raw, 72, 72, WIDTH - 144, HEIGHT - 144, cream, 0.06);
  fillRect(raw, 72, 72, 12, HEIGHT - 144, coral, 0.9);
  fillRect(raw, 760, 740, 240, 240, coral, 0.22);

  // Top Pill: Business Name + City
  fillRect(raw, 120, 128, 620, 62, cream, 0.14);
  drawText(raw, `${params.businessName} - ${params.city}`, 144, 146, 4, accent);

  // Main Headline
  const headlineLines = wrapLines(params.headline || params.festivalName, 16, 3);
  headlineLines.forEach((line, i) => {
    drawText(raw, line, 120, 260 + i * 94, 10, cream);
  });

  // Subheadline
  const subLines = wrapLines(params.subheadline, 28, 2);
  subLines.forEach((line, i) => {
    drawText(raw, line, 120, 580 + i * 48, 5, [226, 228, 222]);
  });

  // Offer Banner Box
  fillRect(raw, 120, 710, 840, 128, accent, 1);
  const offerLines = wrapLines(params.offerBadge, 24, 2);
  offerLines.forEach((line, i) => {
    drawText(raw, line, 152, 736 + i * 44, 5, [25, 28, 22]);
  });

  // Bottom CTA Bar
  fillRect(raw, 120, 880, 840, 76, cream, 1);
  drawText(raw, params.ctaText, 152, 902, 5, primary);

  // Encode PNG
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrData = new Uint8Array(13);
  const ihdrView = new DataView(ihdrData.buffer);
  ihdrView.setUint32(0, WIDTH, false);
  ihdrView.setUint32(4, HEIGHT, false);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 2; // color type RGB
  ihdrData[10] = 0; // compression
  ihdrData[11] = 0; // filter
  ihdrData[12] = 0; // interlace

  const ihdr = makeChunk('IHDR', ihdrData);
  const compressed = await deflateZlib(raw);
  const idat = makeChunk('IDAT', compressed);
  const iend = makeChunk('IEND', new Uint8Array(0));

  const png = new Uint8Array(
    signature.length + ihdr.length + idat.length + iend.length
  );
  let offset = 0;
  png.set(signature, offset);
  offset += signature.length;
  png.set(ihdr, offset);
  offset += ihdr.length;
  png.set(idat, offset);
  offset += idat.length;
  png.set(iend, offset);
  return png;
}
