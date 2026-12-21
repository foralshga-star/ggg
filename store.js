const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');

// مكان حفظ البيانات (الرومات والإعدادات والهويات والبنك...). لازم يكون مكان ما ينمسح مع كل تعديل/نشر.
// على ريل واي: ضيف Volume، وغالباً ريل واي يعطي RAILWAY_VOLUME_MOUNT_PATH تلقائياً، أو حط DATA_DIR=/data
const PERSISTENT = !!(process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH);
const DATA_DIR = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || __dirname;
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
const DATA_FILE = path.join(DATA_DIR, 'data.json');
const BAK_FILE = DATA_FILE + '.bak';
const IMG_DIR = path.join(DATA_DIR, 'images');
if (!fs.existsSync(IMG_DIR)) fs.mkdirSync(IMG_DIR, { recursive: true });

const emptyDb = () => ({ settings: {}, chars: {}, ids: {}, idSettings: {}, meta: {} });
const normalize = d => { d.settings ||= {}; d.chars ||= {}; d.ids ||= {}; d.idSettings ||= {}; d.meta ||= {}; return d; };
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));

function load() {
  try {
    return normalize(readJson(DATA_FILE));
  } catch (e) {
    if (e.code === 'ENOENT') return emptyDb(); // أول تشغيل أو الملف انمسح
    // الملف موجود لكنه تالف: ما نصفّر كل شي (لأن أول save بيمسح البيانات)، نرجع لآخر نسخة سليمة
    console.error('[STORE] data.json تالف:', e.message);
    try {
      const d = normalize(readJson(BAK_FILE));
      fs.copyFileSync(BAK_FILE, DATA_FILE);
      console.error('[STORE] تم الرجوع للنسخة المحلية data.json.bak');
      return d;
    } catch {
      try { fs.renameSync(DATA_FILE, `${DATA_FILE}.corrupt-${Date.now()}`); } catch { /* ما فيه شي نسويه */ }
      console.error('[STORE] ما فيه نسخة محلية سليمة، حفظت الملف التالف باسم .corrupt وبدأت من جديد');
      return emptyDb();
    }
  }
}

// هل البيانات فاضية (ما فيه أي رومات/إعدادات/هويات/حسابات)؟ يعني الملف انمسح أو أول تشغيل
function isFresh(d) {
  const filled = o => o && typeof o === 'object' && Object.keys(o).length > 0;
  if (filled(d.settings) || filled(d.idSettings) || filled(d.chars) || filled(d.ids)) return false;
  for (const k of Object.keys(d)) {
    if (k === 'meta') continue;
    if (filled(d[k]?.settings) || filled(d[k]?.accounts)) return false;
  }
  return true;
}

// إشعار لما تتغير إعدادات الرومات والرتب (عشان البوت يرسل نسخة احتياطية فوراً لمالك البوت)
const events = new EventEmitter();
let lastSig = null;
function settingsSig(d) {
  return JSON.stringify(Object.keys(d).filter(k => k !== 'meta').map(k => (k === 'settings' || k === 'idSettings') ? d[k] : d[k]?.settings));
}

// حفظ آمن: كتابة مؤقتة ثم استبدال (ما يخرب الملف لو انقطع البوت وسط الحفظ)
function save(d) {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(d, null, 2));
  try { // نسخة محلية احتياطية تتجدد كل 5 دقايق
    if (fs.existsSync(DATA_FILE) && (!fs.existsSync(BAK_FILE) || Date.now() - fs.statSync(BAK_FILE).mtimeMs > 5 * 60 * 1000)) fs.copyFileSync(DATA_FILE, BAK_FILE);
  } catch { /* النسخة المحلية مو شرط */ }
  fs.renameSync(tmp, DATA_FILE);
  try {
    const sig = settingsSig(d);
    if (lastSig !== null && sig !== lastSig && !isFresh(d)) events.emit('settings-changed');
    lastSig = sig;
  } catch { /* لا يعطل الحفظ */ }
}
try { lastSig = settingsSig(load()); } catch { lastSig = null; }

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

module.exports = { REVIEW_PING, banner, DATA_DIR, DATA_FILE, IMG_DIR, PERSISTENT, load, save, isFresh, settingsEvents: events, sessions };
