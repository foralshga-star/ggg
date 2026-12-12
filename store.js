const fs = require('fs');
const path = require('path');

// على ريل واي خله مسار الفوليوم مثل /data
const DATA_DIR = process.env.DATA_DIR || __dirname;
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
const DATA_FILE = path.join(DATA_DIR, 'data.json');
const IMG_DIR = path.join(DATA_DIR, 'images');
if (!fs.existsSync(IMG_DIR)) fs.mkdirSync(IMG_DIR, { recursive: true });

function load() {
  try {
    const d = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    d.settings ||= {}; d.chars ||= {}; d.ids ||= {}; d.idSettings ||= {}; d.meta ||= {};
    return d;
  } catch { return { settings: {}, chars: {}, ids: {}, idSettings: {}, meta: {} }; }
}

// حفظ آمن: كتابة مؤقتة ثم استبدال (ما يخرب الملف لو انقطع البوت وسط الحفظ)
function save(d) {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(d, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}

// جلسات الخاص الشغالة (مشتركة بين النظامين عشان ما تتداخل الأسئلة)
const sessions = new Set();

// صور البنرات داخل مجلد assets (استبدل الملفات بصورك بنفس الاسم)
function banner(file) {
  const p = path.join(__dirname, 'assets', file);
  if (fs.existsSync(p)) return p;
  const r = path.join(__dirname, file); // لو انرفعت الصورة بجذر المشروع
  return fs.existsSync(r) ? r : null;
}

// منشن للإدارة مع كل تقديم جديد في رومات المراجعة (البوت يحتاج صلاحية Mention Everyone)
const REVIEW_PING = { content: '@everyone', allowedMentions: { parse: ['everyone'] } };

module.exports = { REVIEW_PING, banner, DATA_DIR, DATA_FILE, IMG_DIR, load, save, sessions };
