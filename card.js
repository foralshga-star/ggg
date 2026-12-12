// توليد صورة الهوية (مملكة دريفت تايم) من SVG
const path = require('path');
const fs = require('fs');

// يدور على الملف داخل المجلد، وإذا ما لقاه يدور عليه بجذر المشروع (لو انرفع بدون مجلدات)
function findFile(dir, name) {
  const a = path.join(__dirname, dir, name);
  if (fs.existsSync(a)) return a;
  const b = path.join(__dirname, name);
  return fs.existsSync(b) ? b : a;
}

const W = 1000, H = 640;
const esc = s => String(s).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));

function mimeOf(b) {
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b.slice(0, 4).toString() === 'RIFF') return 'image/webp';
  if (b.slice(0, 3).toString() === 'GIF') return 'image/gif';
  return 'image/png';
}

function fmtDate(iso) {
  const d = iso ? new Date(iso) : new Date();
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

function buildSvg(rec, faceBuf) {
  const rows = [
    ['الاسم الثلاثي', rec.name],
    ['العمر', String(rec.age)],
    ['تاريخ الميلاد', rec.birth],
    ['مكان الميلاد', rec.birthplace],
    ['فصيلة الدم', '\u200E' + rec.blood + '\u200E'],
    ['رقم الهوية', rec.idNumber],
  ];
  const base = 222, step = 58;
  const rowsSvg = rows.map(([label, value], i) => {
    const y = base + i * step;
    const len = String(value).length;
    const size = Math.max(20, Math.min(30, 30 - Math.max(0, len - 16)));
    return `
    <text x="945" y="${y}" text-anchor="end" font-size="20" fill="#a9abae">${esc(label)}</text>
    <text x="760" y="${y}" text-anchor="end" font-size="${size}" font-weight="bold" fill="#f2f2f2">${esc(value)}</text>
    <line x1="360" y1="${y + 16}" x2="945" y2="${y + 16}" stroke="#58595c" stroke-width="1"/>`;
  }).join('');

  const face = faceBuf
    ? `<image x="60" y="185" width="270" height="340" preserveAspectRatio="none"
         xlink:href="data:${mimeOf(faceBuf)};base64,${faceBuf.toString('base64')}"/>`
    : `<rect x="60" y="185" width="270" height="340" rx="18" fill="#4a4b4e"/>`;

  const mrz = `DRIFT&lt;TIME&lt;&lt;ID&lt;${esc(rec.idNumber)}&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;`;

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="DejaVu Sans">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3b3c3e"/><stop offset="1" stop-color="#1e1f21"/></linearGradient>
    <linearGradient id="hd" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8e9093"/><stop offset=".5" stop-color="#c2c4c7"/><stop offset="1" stop-color="#8e9093"/></linearGradient>
  </defs>
  <rect width="${W}" height="${H}" rx="28" fill="url(#bg)"/>
  <rect x="10" y="10" width="${W - 20}" height="${H - 20}" rx="22" fill="none" stroke="#9a9c9f" stroke-width="2"/>
  <rect x="18" y="18" width="${W - 36}" height="${H - 36}" rx="17" fill="none" stroke="#5d5f62" stroke-width="1"/>
  <g fill="none" stroke="#ffffff" opacity="0.06" stroke-width="2">
    <circle cx="640" cy="390" r="60"/><circle cx="640" cy="390" r="100"/><circle cx="640" cy="390" r="140"/><circle cx="640" cy="390" r="180"/>
  </g>
  <rect x="24" y="24" width="${W - 48}" height="126" rx="14" fill="url(#hd)"/>
  <polygon points="468,66 472,38 485,52 500,34 515,52 528,38 532,66" fill="#1d1d1f"/>
  <text x="500" y="106" text-anchor="middle" font-size="42" font-weight="bold" fill="#1d1d1f">مملكة دريفت تايم</text>
  <text x="500" y="136" text-anchor="middle" font-size="17" fill="#2c2c2e">بطاقة هوية شخصية  •  PERSONAL IDENTITY CARD</text>
  ${face}
  <rect x="60" y="185" width="270" height="340" rx="18" fill="none" stroke="#d3d5d8" stroke-width="3"/>
  ${rowsSvg}
  <line x1="60" y1="548" x2="940" y2="548" stroke="#6a6c6f" stroke-width="1"/>
  <text x="60" y="578" font-size="18" fill="#8e9093" letter-spacing="2">DRF SYSTEM</text>
  <text x="940" y="578" text-anchor="end" font-size="18" fill="#8e9093">تاريخ الإصدار ${fmtDate(rec.issuedAt)}</text>
  <text x="500" y="612" text-anchor="middle" font-size="15" fill="#707275" letter-spacing="3">${mrz}</text>
</svg>`;
}

// تجهيز صورة الوجه: تحويل لـ PNG + قص بنفس مقاس الإطار + زوايا مدورة (يدعم jpg/png/webp وغيرها)
async function prepareFace(buf) {
  try {
    const sharp = require('sharp');
    const mask = Buffer.from('<svg width="540" height="680"><rect width="540" height="680" rx="36" ry="36"/></svg>');
    return await sharp(buf)
      .rotate()
      .resize(540, 680, { fit: 'cover', position: 'attention' })
      .ensureAlpha()
      .composite([{ input: mask, blend: 'dest-in' }])
      .png()
      .toBuffer();
  } catch (e) {
    console.error('فشل تجهيز صورة الوجه:', e.message);
    return null;
  }
}

async function renderIdCard(rec, faceBuf) {
  const { Resvg } = require('@resvg/resvg-js');
  const face = faceBuf ? await prepareFace(faceBuf) : null;
  const svg = buildSvg(rec, face);
  const resvg = new Resvg(svg, {
    font: {
      fontFiles: [findFile('fonts', 'DejaVuSans.ttf'), findFile('fonts', 'DejaVuSans-Bold.ttf')],
      loadSystemFonts: false,
      defaultFontFamily: 'DejaVu Sans',
    },
    fitTo: { mode: 'width', value: 1000 },
  });
  return resvg.render().asPng();
}

module.exports = { buildSvg, renderIdCard, prepareFace };
