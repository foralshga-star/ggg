// وثيقة إثبات ملكية (عقار / سيارة) - مملكة دريفت تايم - رصاصي وأسود، تنرسل صورة بالخاص
const path = require('path');
const fs = require('fs');

function findFile(dir, name) {
  const a = path.join(__dirname, dir, name);
  if (fs.existsSync(a)) return a;
  const b = path.join(__dirname, name);
  return fs.existsSync(b) ? b : a;
}

const W = 1000, H = 700;
const esc = s => String(s ?? '').replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
const num = v => Number(v || 0).toLocaleString('en-US');

function fmtDate(iso) {
  const d = iso ? new Date(iso) : new Date();
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

// باركود زخرفي ثابت يطلع من رقم الوثيقة نفسه
function barcode(seed, x, y, w, h) {
  let hsh = 2166136261;
  for (const ch of String(seed)) { hsh ^= ch.charCodeAt(0); hsh = Math.imul(hsh, 16777619) >>> 0; }
  let out = '', cx = x;
  while (cx < x + w) {
    hsh = (Math.imul(hsh, 1664525) + 1013904223) >>> 0;
    const bw = 1 + (hsh % 4), gap = 1 + ((hsh >> 8) % 3);
    if (cx + bw > x + w) break;
    out += `<rect x="${cx}" y="${y}" width="${bw}" height="${h}" fill="#b9bbbe"/>`;
    cx += bw + gap;
  }
  return out;
}

const ICON_HOUSE = `
  <g fill="none" stroke="#c2c4c7" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">
    <path d="M-52 4 L0 -44 L52 4"/>
    <path d="M-38 -8 V46 H38 V-8"/>
    <path d="M-12 46 V16 H12 V46"/>
  </g>`;
const ICON_CAR = `
  <g fill="none" stroke="#c2c4c7" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">
    <path d="M-58 20 V2 L-44 -2 L-28 -26 H22 L40 -2 L58 4 V20 Z"/>
    <path d="M-24 -2 L-14 -20 H14 L26 -2 Z"/>
    <circle cx="-34" cy="22" r="11" fill="#1d1d1f"/>
    <circle cx="34" cy="22" r="11" fill="#1d1d1f"/>
  </g>`;

function buildSvg(d) {
  const isCar = d.kind === 'سيارة';
  const title = isCar ? 'وثيقة ملكية مركبة' : 'سند ملكية عقار';
  const sub = isCar ? 'VEHICLE OWNERSHIP CERTIFICATE' : 'PROPERTY DEED OF OWNERSHIP';
  const prefix = isCar ? 'CAR' : 'EST';
  const docNo = `DT-${prefix}-${String(d.assetId || '0000').replace(/[^A-Za-z0-9]/g, '').toUpperCase()}`;

  const rows = [
    [isCar ? 'الطراز / المركبة' : 'اسم العقار', d.name],
    ['المالك', d.owner || '—'],
    ['رقم هوية المالك', d.ownerIdNumber || '—'],
    [d.sourceLabel || 'انتقلت الملكية من', d.seller || 'الدولة / الشركة المصنعة'],
    ['القيمة المسجلة', `${num(d.value)} ريال`],
    ['تاريخ التسجيل', fmtDate(d.issuedAt)],
    ['رقم العملية', d.ref || '—'],
  ];
  const base = 284, step = 47;
  const rowsSvg = rows.map(([label, value], i) => {
    const y = base + i * step;
    const len = String(value).length;
    const size = Math.max(17, Math.min(27, 27 - Math.max(0, len - 18)));
    return `
    <text x="945" y="${y}" text-anchor="end" font-size="19" fill="#a9abae">${esc(label)}</text>
    <text x="730" y="${y}" text-anchor="end" font-size="${size}" font-weight="bold" fill="#f2f2f2">${esc(value)}</text>
    <line x1="345" y1="${y + 15}" x2="945" y2="${y + 15}" stroke="#58595c" stroke-width="1"/>`;
  }).join('');

  const mrzId = String(d.ownerIdNumber || '0').replace(/[^A-Za-z0-9]/g, '');
  const mrz = `DRIFT&lt;TIME&lt;&lt;DEED&lt;${esc(prefix)}&lt;${esc(docNo.slice(-8))}&lt;&lt;${esc(mrzId)}&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="DejaVu Sans">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3b3c3e"/><stop offset=".55" stop-color="#232426"/><stop offset="1" stop-color="#101011"/></linearGradient>
    <linearGradient id="hd" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8e9093"/><stop offset=".5" stop-color="#d0d2d5"/><stop offset="1" stop-color="#8e9093"/></linearGradient>
    <radialGradient id="seal" cx=".5" cy=".4" r=".7"><stop offset="0" stop-color="#d9dbde"/><stop offset="1" stop-color="#7d7f82"/></radialGradient>
  </defs>
  <rect width="${W}" height="${H}" rx="28" fill="url(#bg)"/>
  <rect x="10" y="10" width="${W - 20}" height="${H - 20}" rx="22" fill="none" stroke="#9a9c9f" stroke-width="2"/>
  <rect x="18" y="18" width="${W - 36}" height="${H - 36}" rx="17" fill="none" stroke="#5d5f62" stroke-width="1"/>
  <g fill="none" stroke="#ffffff" opacity="0.05" stroke-width="2">
    <circle cx="190" cy="470" r="70"/><circle cx="190" cy="470" r="110"/><circle cx="190" cy="470" r="150"/><circle cx="190" cy="470" r="190"/><circle cx="190" cy="470" r="230"/>
  </g>
  <rect x="24" y="24" width="${W - 48}" height="116" rx="14" fill="url(#hd)"/>
  <polygon points="468,52 472,26 485,40 500,22 515,40 528,26 532,52" fill="#1d1d1f"/>
  <text x="500" y="92" text-anchor="middle" font-size="40" font-weight="bold" fill="#1d1d1f">مملكة دريفت تايم</text>
  <text x="500" y="124" text-anchor="middle" font-size="16" fill="#2c2c2e" letter-spacing="2">${esc(sub)}</text>

  <text x="500" y="196" text-anchor="middle" font-size="34" font-weight="bold" fill="#f2f2f2">${esc(title)}</text>
  <line x1="330" y1="214" x2="670" y2="214" stroke="#9a9c9f" stroke-width="2"/>
  <polygon points="500,208 506,214 500,220 494,214" fill="#c2c4c7"/>
  <text x="500" y="246" text-anchor="middle" font-size="17" fill="#8e9093" letter-spacing="2">${esc(docNo)}</text>

  <g transform="translate(180 330)">
    <circle r="86" fill="none" stroke="#5d5f62" stroke-width="2"/>
    <circle r="76" fill="#17181a" stroke="#9a9c9f" stroke-width="1"/>
    <g transform="translate(0 -4) scale(0.95)">${isCar ? ICON_CAR : ICON_HOUSE}</g>
  </g>

  ${rowsSvg}

  <g transform="translate(180 586)">
    <circle r="44" fill="url(#seal)" stroke="#e4e5e7" stroke-width="2"/>
    <circle r="36" fill="none" stroke="#3a3b3d" stroke-width="2" stroke-dasharray="3 3"/>
    <text y="-2" text-anchor="middle" font-size="22" font-weight="bold" fill="#1d1d1f" letter-spacing="1">DRF</text>
    <text y="18" text-anchor="middle" font-size="11" fill="#2c2c2e">ختم معتمد</text>
  </g>

  <line x1="60" y1="648" x2="940" y2="648" stroke="#6a6c6f" stroke-width="1"/>
  ${barcode(docNo + (d.ref || ''), 300, 604, 330, 30)}
  <text x="940" y="612" text-anchor="end" font-size="14" fill="#8e9093">توقيع وختم إدارة السجل العقاري والمرور</text>
  <line x1="700" y1="624" x2="940" y2="624" stroke="#6a6c6f" stroke-width="1"/>
  <text x="60" y="674" font-size="16" fill="#8e9093" letter-spacing="2">DRF SYSTEM</text>
  <text x="500" y="688" text-anchor="middle" font-size="12" fill="#707275" letter-spacing="3">${mrz}</text>
</svg>`;
}

async function renderDeed(data) {
  const { Resvg } = require('@resvg/resvg-js');
  const svg = buildSvg(data);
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

module.exports = { renderDeed, buildSvg };
