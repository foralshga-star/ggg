require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  Client, GatewayIntentBits, Partials, EmbedBuilder, ActionRowBuilder,
  StringSelectMenuBuilder, ButtonBuilder, ButtonStyle, ModalBuilder,
  TextInputBuilder, TextInputStyle, AttachmentBuilder, SlashCommandBuilder,
  PermissionFlagsBits, ChannelType, InteractionType, MessageFlags, Events,
} = require('discord.js');

/* ===================== الإعدادات ===================== */
const BRAND = 'DRF SYSTEM';
const FOOTER = { text: 'DRF SYSTEM' };
const COLOR = 0x808080; // رصاصي
const MIN_AGE = 18;
const BANNED_NAMES = ['دربحه', 'دربحة', 'خاروش', 'كافح']; // زود عليها اللي تبي
const DM_TIMEOUT = 5 * 60 * 1000;

/* ===================== التخزين ===================== */
const { DATA_DIR, DATA_FILE, IMG_DIR, REVIEW_PING, PERSISTENT, settingsEvents, isFresh, load, save, banner, sessions: activeSessions } = require('./store');
const identity = require('./identity');
const bank = require('./bank');
const activation = require('./activation');
const trading = require('./trading');
const invest = require('./invest');
const companies = require('./companies');
const rp = require('./rp');
const adminPoints = require('./admin_points');
const crime = require('./crime');
const key = (g, u) => `${g}:${u}`;
const imgPath = (g, u) => path.join(IMG_DIR, `${g}_${u}.png`);

/* ===================== الكلاينت ===================== */
const client = new Client({
  // أوامر السلاش تعمل عبر Guilds، والخاص مطلوب لرسائل التقديم والتنبيهات.
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.DirectMessages, GatewayIntentBits.GuildMessages],
  partials: [Partials.Channel, Partials.Message],
});

/* ===================== الأوامر ===================== */
const commands = [
  new SlashCommandBuilder()
    .setName('panel')
    .setDescription('إرسال بنل إنشاء الشخصيات في الروم')
    .addChannelOption(o => o.setName('الروم').setDescription('الروم اللي يرسل فيه البنل (اختياري)')
      .addChannelTypes(ChannelType.GuildText))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('تحديد-روم-القبول')
    .setDescription('تحديد روم قبول ورفض الشخصيات + الرتب')
    .addChannelOption(o => o.setName('الروم').setDescription('روم التقديمات').setRequired(true)
      .addChannelTypes(ChannelType.GuildText))
    .addRoleOption(o => o.setName('رتبة-المراجعين').setDescription('الرتبة اللي تقدر تقبل وترفض').setRequired(true))
    .addRoleOption(o => o.setName('رتبة-المقبولين').setDescription('الرتبة اللي تنعطى للشخصية المقبولة').setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('تحديد-روم-قبول-حذف-شخصية')
    .setDescription('تحديد روم طلبات حذف الشخصيات (قبول / رفض من الإدارة)')
    .addChannelOption(o => o.setName('الروم').setDescription('روم طلبات الحذف').setRequired(true)
      .addChannelTypes(ChannelType.GuildText))
    .addRoleOption(o => o.setName('رتبة-المراجعين').setDescription('رتبة الإدارة اللي تقبل الحذف (اختياري، الافتراضي رتبة مراجعين الشخصيات)'))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

].concat(identity.commands).map(c => c.toJSON()).concat(bank.commands).concat(activation.commands).concat(trading.commands).concat(invest.commands).concat(companies.commands).concat(rp.commands).concat(adminPoints.commands).concat(crime.commands);

/* ===================== واجهات ===================== */
function panelRow() {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('drf_menu')
      .setPlaceholder('اختر من القائمة')
      .addOptions(
        { label: 'إنشاء شخصية', value: 'create', description: 'ابدأ تقديم شخصية جديدة' },
        { label: 'عرض شخصيتي', value: 'view', description: 'شوف بيانات شخصيتك' },
        { label: 'حذف شخصيتي', value: 'delete', description: 'احذف شخصيتك الحالية' },
        { label: 'إعادة الاختيار', value: 'reset', description: 'ارجع القائمة لوضعها الأول' },
      ),
  );
}

function panelEmbed(hasBanner) {
  const e = new EmbedBuilder()
    .setColor(COLOR)
    .setAuthor({ name: BRAND })
    .setDescription(
      [
        '# __إنشاء شخصية دريفت تايم__',
        '',
        '## القوانين أولاً',
        '',
        '> العمر `18+`',
        '> الاسم يجب أن يكون **اسم واقعي**',
        '> يمنع الأسماء المشهورة مثل: `دربحه` ، `خاروش` ، `كافح`',
        '> التقاط صورة **واضحة للوجه**',
        '> كتابة **الاسم الثلاثي**',
        '',
        '__اختر من القائمة بالأسفل__',
      ].join('\n'),
    )
    .setFooter(FOOTER)
    .setTimestamp();
  if (hasBanner) e.setImage('attachment://banner.png');
  return e;
}

function rulesDmEmbed() {
  return new EmbedBuilder()
    .setColor(COLOR)
    .setAuthor({ name: BRAND })
    .setTitle('تعليمات إنشاء الشخصية')
    .setDescription(
      [
        'راح أسألك كم سؤال، جاوب على كل سؤال برسالة وحدة هنا بالخاص.',
        '',
        '> عندك **5 دقايق** لكل سؤال، بعدها تنلغي العملية.',
        '> اكتب الاسم **ثلاثي** وباسم **واقعي**.',
        '> العمر **18+**، وتاريخ الميلاد لازم يطابق عمرك.',
        '> صورة الشخصية في **روبلوكس** لازم تكون **واضحة** ويبين الوجه.',
        '> اكتب `إلغاء` بأي وقت لإيقاف العملية.',
      ].join('\n'),
    )
    .setFooter(FOOTER);
}

function questionEmbed(step, total, title, body) {
  return new EmbedBuilder()
    .setColor(COLOR)
    .setAuthor({ name: BRAND })
    .setTitle(`${title}`)
    .setDescription(body)
    .setFooter({ text: `DRF SYSTEM | سؤال ${step}/${total}` });
}

function charEmbed(rec, statusText) {
  const e = new EmbedBuilder()
    .setColor(COLOR)
    .setAuthor({ name: BRAND })
    .setTitle('بطاقة شخصية دريفت تايم')
    .addFields(
      { name: 'الاسم الثلاثي', value: rec.name, inline: true },
      { name: 'العمر', value: String(rec.age), inline: true },
      { name: 'تاريخ الميلاد', value: rec.birth, inline: true },
      { name: 'الطموح', value: rec.ambition },
      { name: 'مكان الولادة', value: rec.birthplace, inline: true },
      { name: 'اسم روبلوكس', value: rec.roblox, inline: true },
      { name: 'صاحب الحساب', value: `<@${rec.userId}>`, inline: true },
    )
    .setImage('attachment://character.png')
    .setFooter(FOOTER)
    .setTimestamp();
  if (statusText) e.setDescription(statusText);
  return e;
}

function reviewRow(userId) {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`drf_review:${userId}`)
      .setPlaceholder('اختر القرار')
      .addOptions(
        { label: 'قبول الشخصية', value: 'accept' },
        { label: 'رفض الشخصية', value: 'reject' },
        { label: 'إعادة الاختيار', value: 'reset' },
      ),
  );
}

function delReviewRow(userId) {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`drf_delreview:${userId}`)
      .setPlaceholder('اختر القرار')
      .addOptions(
        { label: 'قبول الحذف', value: 'accept' },
        { label: 'رفض الحذف', value: 'reject' },
        { label: 'إعادة الاختيار', value: 'reset' },
      ),
  );
}

function delEmbed(rec, statusText) {
  const e = new EmbedBuilder()
    .setColor(COLOR)
    .setAuthor({ name: BRAND })
    .setTitle('طلب حذف شخصية')
    .addFields(
      { name: 'الاسم الثلاثي', value: rec.name, inline: true },
      { name: 'اسم روبلوكس', value: rec.roblox, inline: true },
      { name: 'صاحب الحساب', value: `<@${rec.userId}>`, inline: true },
      { name: 'سبب الحذف', value: String(rec.deletion?.reason || '-').slice(0, 1000) },
    )
    .setFooter(FOOTER)
    .setTimestamp();
  if (statusText) e.setDescription(statusText);
  return e;
}

/* ===================== أدوات مساعدة ===================== */
function normalizeDigits(s) {
  return s.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
}
function normalizeAr(s) {
  return s.replace(/[\u064B-\u065F\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase();
}
function parseBirth(input) {
  const m = normalizeDigits(input.trim()).match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  if (dt > new Date()) return null;
  return { d, mo, y, text: `${d}/${mo}/${y}` };
}
function calcAge({ d, mo, y }) {
  const n = new Date();
  let a = n.getFullYear() - y;
  if (n.getMonth() + 1 < mo || (n.getMonth() + 1 === mo && n.getDate() < d)) a--;
  return a;
}
function isReviewer(member, settings) {
  return member.permissions.has(PermissionFlagsBits.Administrator)
    || (settings?.reviewerRole && member.roles.cache.has(settings.reviewerRole));
}
function isDelReviewer(member, settings) {
  const role = settings?.deleteReviewerRole || settings?.reviewerRole;
  return member.permissions.has(PermissionFlagsBits.Administrator) || (role && member.roles.cache.has(role));
}

/* ===================== النسخ الاحتياطي (يوصل مالك البوت بالخاص) ===================== */

async function getOwner() {
  await client.application.fetch();
  const o = client.application.owner;
  if (!o) return null;
  return o.ownerId ? client.users.fetch(o.ownerId) : o; // لو البوت تابع لتيم يرسل لمالك التيم
}

async function sendBackup(user, reason) {
  if (!fs.existsSync(DATA_FILE)) return false;
  // بطاقات الهوية تتولد من جديد، ما نحتاجها بالنسخة (توفر الحجم)
  const list = [{ p: DATA_FILE, n: 'data.json' }]
    .concat(fs.readdirSync(IMG_DIR).filter(f => f.endsWith('.png') && !f.startsWith('id_card_')).map(f => ({ p: path.join(IMG_DIR, f), n: f })));
  const dm = await user.createDM();
  // نقسم الملفات دفعات (حد 10 ملفات و ~8MB للرسالة)
  const batches = []; let cur = []; let size = 0;
  for (const f of list) {
    const sz = fs.statSync(f.p).size;
    if (cur.length && (cur.length >= 10 || size + sz > 8 * 1024 * 1024)) { batches.push(cur); cur = []; size = 0; }
    cur.push(f); size += sz;
  }
  if (cur.length) batches.push(cur);
  for (let i = 0; i < batches.length; i++) {
    await dm.send({
      content: i === 0 ? `**نسخة احتياطية DRF SYSTEM** (${reason}) — ${list.length - 1} صورة` : undefined,
      files: batches[i].map(f => new AttachmentBuilder(f.p, { name: f.n })),
    });
  }
  return true;
}

// نسخة احتياطية يومية لمالك البوت بالخاص (بدون أمر سلاش)
async function autoBackup() {
  try {
    if (!fs.existsSync(DATA_FILE)) return;
    const db = load();
    const last = db.meta?.lastBackup ? new Date(db.meta.lastBackup).getTime() : 0;
    if (Date.now() - last < 24 * 60 * 60 * 1000) return;
    const owner = await getOwner();
    if (!owner) return;
    if (await sendBackup(owner, 'يومية')) {
      const fresh = load();
      fresh.meta = { ...fresh.meta, lastBackup: new Date().toISOString() };
      save(fresh);
    }
  } catch (e) { console.error('فشل النسخ الاحتياطي', e); }
}


/* ===================== حفظ الإعدادات واسترجاعها تلقائياً ===================== */
// المشكلة: لو الاستضافة تمسح data.json مع كل تعديل/نشر، تضيع الرومات وتطلع "كلم الإدارة".
// الحل: (1) نسخة احتياطية فورية لمالك البوت كل ما تتغير الرومات/الرتب،
//       (2) نسخة قبل إيقاف البوت، (3) عند التشغيل لو البيانات فاضية يرجّعها من آخر نسخة بخاص المالك.
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function sendDataBackup(user, reason) { // data.json فقط (سريع وصغير)
  if (!fs.existsSync(DATA_FILE) || isFresh(load())) return false; // ما نرسل نسخة فاضية تغطي على النسخة السليمة
  const dm = await user.createDM();
  await dm.send({ content: `**نسخة احتياطية DRF SYSTEM** (${reason})`, files: [new AttachmentBuilder(DATA_FILE, { name: 'data.json' })] });
  return true;
}

let settingsTimer = null, lastSettingsBackup = 0;
settingsEvents.on('settings-changed', () => {
  clearTimeout(settingsTimer);
  const wait = Math.max(20 * 1000, lastSettingsBackup + 2 * 60 * 1000 - Date.now()); // تجميع التغييرات + حد أدنى دقيقتين
  settingsTimer = setTimeout(async () => {
    try {
      if (!client.isReady()) return;
      const owner = await getOwner();
      if (owner && await sendDataBackup(owner, 'تغيير إعدادات الرومات')) lastSettingsBackup = Date.now();
    } catch (e) { console.error('نسخة الإعدادات:', e.message); }
  }, wait);
});

async function restoreIfFresh() {
  try {
    if (!isFresh(load())) return false;
    console.warn(`[RESTORE] البيانات فاضية (الملف انمسح أو أول تشغيل)${PERSISTENT ? '' : ' — ما فيه Volume/DATA_DIR، البيانات تنمسح مع كل نشر'}. أدور على نسخة بخاص المالك...`);
    const owner = await getOwner(); if (!owner) return false;
    const dm = await owner.createDM();
    const msgs = [...(await dm.messages.fetch({ limit: 100 })).values()]
      .filter(m => m.author.id === client.user.id).sort((a, b) => b.createdTimestamp - a.createdTimestamp);
    let restored = null;
    for (const m of msgs) { // من الأحدث للأقدم: أول data.json سليم وغير فاضي
      const att = m.attachments.find(a => a.name === 'data.json'); if (!att) continue;
      try {
        const r = await fetch(att.url); if (!r.ok) continue;
        const text = await r.text(); const d = JSON.parse(text);
        if (isFresh(d)) continue;
        fs.writeFileSync(DATA_FILE, text); restored = m; break;
      } catch { /* نجرب اللي قبلها */ }
    }
    if (!restored) { console.warn('[RESTORE] ما لقيت نسخة احتياطية صالحة بخاص المالك.'); return false; }
    let imgs = 0;
    for (const m of msgs) { // صور الشخصيات من النسخ الكاملة
      for (const a of m.attachments.values()) {
        if (!/^\d+_\d+\.png$/.test(a.name || '')) continue;
        const dest = path.join(IMG_DIR, a.name);
        if (fs.existsSync(dest)) continue;
        try { const r = await fetch(a.url); if (r.ok) { fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer())); imgs++; } } catch { /* تجاهل */ }
      }
    }
    console.log(`[RESTORE] تم استرجاع البيانات من نسخة ${restored.createdAt.toISOString()} + ${imgs} صورة.`);
    return true;
  } catch (e) { console.error('[RESTORE] فشل الاسترجاع:', e?.message || e); return false; }
}

let shuttingDown = false;
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, async () => {
    if (shuttingDown) return; shuttingDown = true;
    try {
      if (client.isReady()) {
        const owner = await Promise.race([getOwner(), sleep(3000)]);
        if (owner) await Promise.race([sendDataBackup(owner, 'قبل إيقاف/إعادة تشغيل البوت'), sleep(6000)]);
      }
    } catch { /* نكمل الإيقاف */ }
    process.exit(0);
  });
}


/* ===================== جلسة الخاص ===================== */
async function startCreation(user, guild) {
  const db = load();
  const settings = db.settings[guild.id];
  if (!settings?.reviewChannel) return { ok: false, msg: 'لسه ما انحدد روم القبول والرفض. كلم الإدارة.' };
  if (db.chars[key(guild.id, user.id)]) return { ok: false, msg: 'عندك شخصية موجودة (أو قيد المراجعة). احذفها أول إذا تبي تسوي جديدة.' };
  if (activeSessions.has(user.id)) return { ok: false, msg: 'عندك عملية إنشاء شغالة بالخاص، كملها أول.' };

  // افحص روم المراجعة وصلاحيات البوت قبل بدء الأسئلة حتى لا يضيع وقت العضو.
  let reviewChannel;
  try {
    reviewChannel = await guild.channels.fetch(settings.reviewChannel);
  } catch (e) {
    console.error(`[CHARACTER] تعذر جلب روم المراجعة ${settings.reviewChannel}:`, e?.stack || e);
    return { ok: false, msg: 'ما قدرت أوصل لروم المراجعة المحفوظ. الإدارة تتأكد أن الروم موجود وأن البوت يقدر يشوفه، ثم تعيد إعداد روم القبول والرفض.' };
  }
  if (!reviewChannel || !reviewChannel.isTextBased?.() || typeof reviewChannel.send !== 'function') {
    return { ok: false, msg: 'روم المراجعة المحفوظ غير موجود أو ليس رومًا نصيًا. خلي الإدارة تعيد إعداد روم القبول والرفض.' };
  }
  let botMember;
  try { botMember = guild.members.me || await guild.members.fetch(client.user.id); }
  catch (e) {
    console.error('[CHARACTER] تعذر جلب عضوية البوت في السيرفر:', e?.stack || e);
    return { ok: false, msg: 'تعذر التحقق من صلاحيات البوت في السيرفر. كلم الإدارة.' };
  }
  const channelPerms = reviewChannel.permissionsFor(botMember);
  const requiredPerms = [
    [PermissionFlagsBits.ViewChannel, 'View Channel (عرض القناة)'],
    [PermissionFlagsBits.SendMessages, 'Send Messages (إرسال الرسائل)'],
    [PermissionFlagsBits.EmbedLinks, 'Embed Links (إرفاق التضمينات)'],
    [PermissionFlagsBits.AttachFiles, 'Attach Files (إرفاق الصور)'],
  ];
  const missingPerms = !channelPerms
    ? requiredPerms.map(([, label]) => label)
    : requiredPerms.filter(([flag]) => !channelPerms.has(flag)).map(([, label]) => label);
  if (missingPerms.length) {
    console.warn(`[CHARACTER] صلاحيات ناقصة في روم ${reviewChannel.id}: ${missingPerms.join(', ')}`);
    return { ok: false, msg: `ما أقدر أبدأ طلبك لأن البوت تنقصه صلاحيات في روم المراجعة ${reviewChannel}.
الصلاحيات المطلوبة: ${missingPerms.join('، ')}.
أرسل هذه الرسالة للإدارة لتعديل صلاحيات البوت في الروم.` };
  }

  let dm;
  try {
    dm = await user.createDM();
    await dm.send({ embeds: [rulesDmEmbed()] });
  } catch {
    return { ok: false, msg: 'ما قدرت أرسل لك بالخاص. افتح الرسائل الخاصة من إعدادات الخصوصية وجرب مرة ثانية.' };
  }

  activeSessions.add(user.id);
  runQuestions(user, guild, dm)
    .catch(async e => {
      console.error('[CHARACTER] خطأ في إنشاء الشخصية:', e?.stack || e);
      const detail = String(e?.message || 'UNKNOWN_ERROR').slice(0, 1200);
      await dm.send(`تعذر إرسال طلبك.
**التفاصيل:** ${detail}
أرسل هذه الرسالة للإدارة مع وقت المحاولة.`).catch(() => {});
    })
    .finally(() => activeSessions.delete(user.id));
  return { ok: true, msg: 'تم إرسال الأسئلة لك بالخاص، شيك على رسائلك.' };
}

async function ask(dm, user, step, total, title, body, validate, wantsImage = false) {
  while (true) {
    await dm.send({ embeds: [questionEmbed(step, total, title, body)] });
    let collected;
    try {
      collected = await dm.awaitMessages({ filter: m => m.author.id === user.id, max: 1, time: DM_TIMEOUT, errors: ['time'] });
    } catch {
      await dm.send('انتهى الوقت وانلغت العملية. ارجع اختر **إنشاء شخصية** من القائمة.');
      return null;
    }
    const msg = collected.first();
    if (msg.content.trim() === 'إلغاء' || msg.content.trim().toLowerCase() === 'cancel') {
      await dm.send('تم إلغاء العملية.');
      return null;
    }
    const result = wantsImage ? validate(msg) : validate(msg.content.trim());
    if (result.error) { await dm.send(`${result.error}`); continue; }
    return result.value;
  }
}

async function runQuestions(user, guild, dm) {
  const T = 8;

  const name = await ask(dm, user, 1, T, 'الاسم الثلاثي', 'اكتب **اسمك الثلاثي** (اسم واقعي، يمنع أسماء المشاهير).', t => {
    const parts = t.split(/\s+/).filter(Boolean);
    if (parts.length < 3) return { error: 'لازم الاسم يكون **ثلاثي** (ثلاث كلمات).' };
    if (!parts.every(p => /^[\p{L}'-]{2,}$/u.test(p))) return { error: 'الاسم لازم يكون حروف فقط بدون أرقام أو رموز.' };
    const norm = parts.map(normalizeAr);
    if (BANNED_NAMES.some(b => norm.includes(normalizeAr(b)))) return { error: 'هذا الاسم ممنوع (اسم مشهور). اختر اسم واقعي.' };
    return { value: parts.join(' ') };
  });
  if (!name) return;

  const age = await ask(dm, user, 2, T, 'العمر', `اكتب **عمرك** (بالأرقام). الحد الأدنى **${MIN_AGE}**.`, t => {
    const n = Number(normalizeDigits(t));
    if (!Number.isInteger(n)) return { error: 'اكتب العمر بالأرقام فقط.' };
    if (n < MIN_AGE) return { error: `العمر لازم يكون ${MIN_AGE} أو أكثر.` };
    if (n > 80) return { error: 'اكتب عمر منطقي.' };
    return { value: n };
  });
  if (!age) return;

  const birth = await ask(dm, user, 3, T, 'تاريخ الميلاد', 'اكتب **تاريخ ميلادك** بصيغة `يوم/شهر/سنة` مثال: `15/3/2000`\nلازم يكون **متوافق مع عمرك**.', t => {
    const b = parseBirth(t);
    if (!b) return { error: 'صيغة التاريخ غلط. استخدم `يوم/شهر/سنة` مثال `15/3/2000`.' };
    if (calcAge(b) !== age) return { error: `تاريخ الميلاد ما يطابق عمرك (${age}). تأكد وكتبه مرة ثانية.` };
    return { value: b.text };
  });
  if (!birth) return;

  const ambition = await ask(dm, user, 4, T, 'طموح الشخصية', 'اكتب **طموح شخصيتك**.', t =>
    t.length < 3 ? { error: 'اكتب طموح أوضح.' } : t.length > 200 ? { error: 'الحد الأقصى 200 حرف.' } : { value: t });
  if (!ambition) return;

  const birthplace = await ask(dm, user, 5, T, 'مكان الولادة', 'اكتب **مكان ولادة شخصيتك**.', t =>
    t.length < 2 ? { error: 'اكتب مكان صحيح.' } : t.length > 100 ? { error: 'الحد الأقصى 100 حرف.' } : { value: t });
  if (!birthplace) return;

  const roblox = await ask(dm, user, 6, T, 'اسمك في روبلوكس', 'اكتب **اسمك في روبلوكس**.', t =>
    t.length < 3 || t.length > 40 ? { error: 'اكتب اسم روبلوكس صحيح.' } : { value: t });
  if (!roblox) return;

  const imageUrl = await ask(dm, user, 7, T, 'صورة الشخصية', 'أرسل **صورة شخصيتك في روبلوكس** (صورة واضحة يبين فيها الوجه) كمرفق.', m => {
    const a = m.attachments.find(x => x.contentType?.startsWith('image/'));
    return a ? { value: a.url } : { error: 'لازم ترسل **صورة** كمرفق.' };
  }, true);
  if (!imageUrl) return;

  // التعهد (سلكت مينو)
  const pledgeMsg = await dm.send({
    embeds: [questionEmbed(8, T, 'التعهد', '**هل تتعهد بعدم تخريب؟**')],
    components: [new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId('pledge')
        .setPlaceholder('اختر')
        .addOptions(
          { label: 'نعم، أتعهد', value: 'yes' },
          { label: 'لا', value: 'no' },
        ),
    )],
  });
  let sel;
  try {
    sel = await pledgeMsg.awaitMessageComponent({ filter: i => i.user.id === user.id, time: DM_TIMEOUT });
  } catch {
    await pledgeMsg.edit({ components: [] }).catch(() => {});
    await dm.send('انتهى الوقت وانلغت العملية.');
    return;
  }
  await sel.update({ components: [] });
  if (sel.values[0] === 'no') {
    await dm.send('ما تعهدت، انلغت العملية.');
    return;
  }

  // حفظ الصورة محلياً (روابط ديسكورد تنتهي)
  const res = await fetch(imageUrl);
  if (!res.ok) throw new Error('فشل تنزيل الصورة');
  fs.writeFileSync(imgPath(guild.id, user.id), Buffer.from(await res.arrayBuffer()));

  const db = load();
  const settings = db.settings[guild.id];
  const channel = await guild.channels.fetch(settings.reviewChannel);
  if (!channel || !channel.isTextBased?.() || typeof channel.send !== 'function') {
    throw new Error('روم المراجعة لم يعد متاحًا أو ليس رومًا نصيًا.');
  }

  // التقديم: إمبيد + سلكت مينو (قبول / رفض / إعادة اختيار) وبس
  const rec = { userId: user.id, guildId: guild.id, name, age, birth, ambition, birthplace, roblox, status: 'pending', reviewMessageId: null };
  let sent;
  try {
    sent = await channel.send({
      ...REVIEW_PING, // منشن للإدارة
      embeds: [charEmbed(rec)],
      files: [new AttachmentBuilder(imgPath(guild.id, user.id), { name: 'character.png' })],
      components: [reviewRow(user.id)],
    });
  } catch (e) {
    const missing = e?.code === 50013 || /missing permissions|missing access/i.test(e?.message || '');
    throw new Error(missing
      ? `Discord رفض إرسال الطلب في روم ${channel.id}: Missing Permissions (50013). راجع صلاحيات View Channel وSend Messages وEmbed Links وAttach Files.`
      : `فشل إرسال الطلب في روم ${channel.id}: ${e?.message || e}`);
  }
  rec.reviewMessageId = sent.id;
  const fresh = load();
  fresh.chars[key(guild.id, user.id)] = rec;
  save(fresh);

  await dm.send({
    embeds: [new EmbedBuilder().setColor(COLOR).setAuthor({ name: BRAND })
      .setDescription('# __تم إرسال تقديمك__\nانتظر قبول **المسؤولين**.')
      .setFooter(FOOTER)],
  });
}

/* ===================== التفاعلات ===================== */
const mainHandler = async interaction => {
  try {
    if (await identity.handle(interaction, client)) return;
    if (await bank.handle(interaction, client)) return;
    if (await trading.handle(interaction, client)) return;
    if (await invest.handle(interaction, client)) return;
    if (await companies.handle(interaction, client)) return;
    if (await rp.handle(interaction, client)) return;
    if (await adminPoints.handle(interaction, client)) return;
    if (await activation.handle(interaction, client)) return;
    if (await crime.handle(interaction, client)) return;

    /* ---- أوامر سلاش ---- */
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === 'panel') {
        const ch = interaction.options.getChannel('الروم') || interaction.channel;
        const bn = banner('banner-character.png');
        await ch.send({
          embeds: [panelEmbed(!!bn)],
          components: [panelRow()],
          files: bn ? [new AttachmentBuilder(bn, { name: 'banner.png' })] : [],
        });
        return interaction.reply({ content: `تم إرسال البنل في ${ch}`, flags: MessageFlags.Ephemeral });
      }

      if (interaction.commandName === 'تحديد-روم-القبول') {
        const ch = interaction.options.getChannel('الروم');
        const reviewerRole = interaction.options.getRole('رتبة-المراجعين');
        const acceptedRole = interaction.options.getRole('رتبة-المقبولين');
        const db = load();
        db.settings[interaction.guild.id] = { ...db.settings[interaction.guild.id], reviewChannel: ch.id, reviewerRole: reviewerRole.id, acceptedRole: acceptedRole.id };
        save(db);
        return interaction.reply({
          embeds: [new EmbedBuilder().setColor(COLOR).setAuthor({ name: BRAND })
            .setTitle('تم الحفظ')
            .setDescription(`روم التقديمات: ${ch}\nرتبة المراجعين: ${reviewerRole}\nرتبة المقبولين: ${acceptedRole}`)
            .setFooter(FOOTER)],
          flags: MessageFlags.Ephemeral,
        });
      }

      if (interaction.commandName === 'تحديد-روم-قبول-حذف-شخصية') {
        const ch = interaction.options.getChannel('الروم');
        const role = interaction.options.getRole('رتبة-المراجعين');
        const db = load();
        const cur = db.settings[interaction.guild.id] || {};
        db.settings[interaction.guild.id] = { ...cur, deleteChannel: ch.id, ...(role ? { deleteReviewerRole: role.id } : {}) };
        save(db);
        return interaction.reply({
          embeds: [new EmbedBuilder().setColor(COLOR).setAuthor({ name: BRAND })
            .setTitle('تم الحفظ')
            .setDescription(`روم طلبات حذف الشخصيات: ${ch}\nرتبة المراجعين: ${role ? role : (cur.reviewerRole ? `<@&${cur.reviewerRole}> (رتبة مراجعين الشخصيات)` : 'الأدمن فقط')}`)
            .setFooter(FOOTER)],
          flags: MessageFlags.Ephemeral,
        });
      }

    }

    /* ---- قائمة البنل ---- */
    if (interaction.isStringSelectMenu() && interaction.customId === 'drf_menu') {
      const choice = interaction.values[0];
      const g = interaction.guild;
      const db = load();
      const rec = db.chars[key(g.id, interaction.user.id)];

      // يرجع القائمة لوضعها الأول بعد كل اختيار
      const resetMenu = () => interaction.message.edit({ components: [panelRow()] }).catch(() => {});

      if (choice === 'reset') {
        await interaction.reply({ content: 'تم إعادة الاختيار.', flags: MessageFlags.Ephemeral });
        return resetMenu();
      }

      if (choice === 'create') {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const r = await startCreation(interaction.user, g);
        await interaction.editReply(r.msg);
        return resetMenu();
      }

      if (choice === 'view') {
        await resetMenu();
        if (!rec) return interaction.reply({ content: 'ما عندك شخصية. اختر **إنشاء شخصية**.', flags: MessageFlags.Ephemeral });
        if (rec.status === 'pending') return interaction.reply({ content: 'شخصيتك **قيد المراجعة**، انتظر رد الإدارة.', flags: MessageFlags.Ephemeral });
        if (!fs.existsSync(imgPath(g.id, interaction.user.id))) return interaction.reply({ content: 'صورة شخصيتك ما لقيتها. كلم الإدارة.', flags: MessageFlags.Ephemeral });
        const file = new AttachmentBuilder(imgPath(g.id, interaction.user.id), { name: 'character.png' });
        return interaction.reply({ embeds: [charEmbed(rec, '**شخصية مقبولة**')], files: [file], flags: MessageFlags.Ephemeral });
      }

      if (choice === 'delete') {
        resetMenu();
        if (!rec) return interaction.reply({ content: 'ما عندك شخصية عشان تنحذف.', flags: MessageFlags.Ephemeral });
        if (rec.deletion?.status === 'pending') return interaction.reply({ content: 'عندك **طلب حذف** قيد المراجعة، انتظر رد الإدارة.', flags: MessageFlags.Ephemeral });
        const st = db.settings[g.id];
        if (!st?.deleteChannel) return interaction.reply({ content: 'لسه ما انحدد روم طلبات الحذف. كلم الإدارة.', flags: MessageFlags.Ephemeral });
        const modal = new ModalBuilder()
          .setCustomId('drf_delreq')
          .setTitle('طلب حذف الشخصية')
          .addComponents(new ActionRowBuilder().addComponents(
            new TextInputBuilder().setCustomId('reason').setLabel('سبب حذف الشخصية')
              .setStyle(TextInputStyle.Paragraph).setRequired(true).setMinLength(3).setMaxLength(500),
          ));
        return interaction.showModal(modal);
      }
    }

    /* ---- مودال طلب الحذف (يرسل للروم) ---- */
    if (interaction.type === InteractionType.ModalSubmit && interaction.customId === 'drf_delreq') {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const g = interaction.guild;
      const reason = interaction.fields.getTextInputValue('reason').trim();
      const k = key(g.id, interaction.user.id);
      const db = load();
      const rec = db.chars[k];
      const st = db.settings[g.id];
      if (!rec) return interaction.editReply('ما عندك شخصية عشان تنحذف.');
      if (rec.deletion?.status === 'pending') return interaction.editReply('عندك **طلب حذف** قيد المراجعة.');
      if (!st?.deleteChannel) return interaction.editReply('لسه ما انحدد روم طلبات الحذف. كلم الإدارة.');
      const ch = await g.channels.fetch(st.deleteChannel).catch(() => null);
      if (!ch) return interaction.editReply('روم طلبات الحذف ما انلقى. كلم الإدارة.');

      rec.deletion = { status: 'pending', reason, at: new Date().toISOString() };
      save(db); // نحفظ أول عشان ما ينرسل طلبين
      const files = fs.existsSync(imgPath(g.id, interaction.user.id))
        ? [new AttachmentBuilder(imgPath(g.id, interaction.user.id), { name: 'character.png' })] : [];
      const embed = delEmbed(rec);
      if (files.length) embed.setImage('attachment://character.png');
      try {
        await ch.send({ ...REVIEW_PING, embeds: [embed], files, components: [delReviewRow(interaction.user.id)] });
      } catch (e) {
        console.error('فشل إرسال طلب الحذف:', e);
        const f = load();
        if (f.chars[k]) { delete f.chars[k].deletion; save(f); }
        return interaction.editReply('ما قدرت أرسل الطلب للروم (البوت ما عنده صلاحية). كلم الإدارة.');
      }
      return interaction.editReply('تم إرسال **طلب حذف شخصيتك** للإدارة. بيجيك رد بالخاص.');
    }

    /* ---- قائمة مراجعة طلبات الحذف ---- */
    if (interaction.isStringSelectMenu() && interaction.customId.startsWith('drf_delreview:')) {
      const userId = interaction.customId.split(':')[1];
      const g = interaction.guild;
      const db0 = load();
      if (!isDelReviewer(interaction.member, db0.settings[g.id]))
        return interaction.reply({ content: 'ما عندك صلاحية مراجعة طلبات الحذف.', flags: MessageFlags.Ephemeral });
      const choice = interaction.values[0];
      if (choice === 'reset') return interaction.update({ components: [delReviewRow(userId)] });

      await interaction.deferUpdate();
      const k = key(g.id, userId);
      const db = load();
      const rec = db.chars[k];
      if (!rec || rec.deletion?.status !== 'pending') {
        await interaction.editReply({ components: [] });
        return interaction.followUp({ content: 'هذا الطلب انتهى أو انحذف.', flags: MessageFlags.Ephemeral });
      }
      const st = db.settings[g.id];
      const user = await client.users.fetch(userId).catch(() => null);

      if (choice === 'accept') {
        const hadId = !!db.ids[k];
        const idRole = db.idSettings[g.id]?.acceptedRole;
        delete db.chars[k];
        delete db.ids[k]; // الهوية مربوطة بالشخصية، تنحذف معها
        const closedAcct = bank.closeAccountSync(db, g.id, userId); // والحساب البنكي كذلك
        trading.closePortfolioSync(db, g.id, userId); // ومحفظة الأسهم
        invest.closeSync(db, g.id, userId); // والمستثمر واستثماراته
        companies.closeSync(db, g.id, userId); // وشركاته (إنتاج)
        save(db);
        fs.rmSync(imgPath(g.id, userId), { force: true });
        identity.removeFiles(g.id, userId);
        const m = await g.members.fetch(userId).catch(() => null);
        if (m) {
          if (st?.acceptedRole) await m.roles.remove(st.acceptedRole).catch(() => {});
          if (hadId && idRole) await m.roles.remove(idRole).catch(() => {});
        }
        if (closedAcct) await bank.logAccountClosed(g, closedAcct, rec.name, interaction.user);
        await user?.send({
          embeds: [new EmbedBuilder().setColor(COLOR).setAuthor({ name: BRAND })
            .setTitle('تم قبول طلب حذف شخصيتك')
            .setDescription(`**تم حذف شخصيتك.**${hadId ? '\nوتم حذف **هويتك** معها لأنها مربوطة بالشخصية.' : ''}${closedAcct ? '\nوتم إغلاق **حسابك البنكي** لأنه مربوط بهويتك.' : ''}\n\nتقدر تسوي شخصية جديدة من **إنشاء شخصية**.`)
            .setFooter(FOOTER)],
        }).catch(() => {});
        return interaction.editReply({ content: '', embeds: [delEmbed(rec, `**تم قبول الحذف** بواسطة ${interaction.user}`)], components: [] });
      }

      if (choice === 'reject') {
        const reason = rec.deletion.reason;
        delete rec.deletion; // يقدر يطلب من جديد
        save(db);
        await user?.send({
          embeds: [new EmbedBuilder().setColor(COLOR).setAuthor({ name: BRAND })
            .setTitle('تم رفض طلب حذف شخصيتك')
            .setDescription('**رفضت الإدارة طلب حذف شخصيتك.** شخصيتك باقية.')
            .setFooter(FOOTER)],
        }).catch(() => {});
        const shown = { ...rec, deletion: { reason } };
        return interaction.editReply({ content: '', embeds: [delEmbed(shown, `**تم رفض الحذف** بواسطة ${interaction.user}`)], components: [] });
      }
    }

    /* ---- قائمة المراجعة (قبول / رفض) ---- */
    if (interaction.isStringSelectMenu() && interaction.customId.startsWith('drf_review:')) {
      const userId = interaction.customId.split(':')[1];
      const g = interaction.guild;
      const db = load();
      const settings = db.settings[g.id];

      if (!isReviewer(interaction.member, settings))
        return interaction.reply({ content: 'ما عندك صلاحية المراجعة.', flags: MessageFlags.Ephemeral });

      const choice = interaction.values[0];
      if (choice === 'reset') return interaction.update({ components: [reviewRow(userId)] });

      const rec = db.chars[key(g.id, userId)];
      if (!rec || rec.status !== 'pending')
        return interaction.update({ content: 'هذا التقديم انتهى أو انحذف.', components: [] });

      if (choice === 'accept') {
        await interaction.deferUpdate(); // عشان ما تنتهي مهلة التفاعل (3 ثواني) وتخرب العملية
        rec.status = 'accepted';
        save(db);
        const member = await g.members.fetch(userId).catch(() => null);
        if (member && settings.acceptedRole) await member.roles.add(settings.acceptedRole).catch(() => {});
        const user = await client.users.fetch(userId).catch(() => null);
        await user?.send({
          embeds: [new EmbedBuilder().setColor(COLOR).setAuthor({ name: BRAND })
            .setTitle('تم قبول شخصيتك')
            .setDescription('**تم قبول شخصيتك!**\nتقدر تشوف تقديمك من خيار **عرض شخصيتي** في القائمة.\nوالحين تقدر تسوي **هوية** من **نظام أبشر**.')
            .setFooter(FOOTER)],
        }).catch(() => {});
        return interaction.editReply({
          content: '',
          embeds: [charEmbed(rec, `**تم القبول** بواسطة ${interaction.user}`).setColor(COLOR)],
          components: [],
        });
      }

      if (choice === 'reject') {
        const modal = new ModalBuilder()
          .setCustomId(`drf_reject:${userId}`)
          .setTitle('سبب الرفض')
          .addComponents(new ActionRowBuilder().addComponents(
            new TextInputBuilder().setCustomId('reason').setLabel('اكتب سبب الرفض')
              .setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(500),
          ));
        return interaction.showModal(modal);
      }
    }

    /* ---- مودال الرفض ---- */
    if (interaction.type === InteractionType.ModalSubmit && interaction.customId.startsWith('drf_reject:')) {
      const userId = interaction.customId.split(':')[1];
      const g = interaction.guild;
      const db = load();
      const settings = db.settings[g.id];
      if (!isReviewer(interaction.member, settings))
        return interaction.reply({ content: 'ما عندك صلاحية المراجعة.', flags: MessageFlags.Ephemeral });

      const reason = interaction.fields.getTextInputValue('reason');
      const k = key(g.id, userId);
      const rec = db.chars[k];
      if (!rec || rec.status !== 'pending')
        return interaction.reply({ content: 'هذا التقديم انتهى أو انحذف.', flags: MessageFlags.Ephemeral });

      await interaction.deferUpdate();
      delete db.chars[k]; // يقدر يقدم من جديد
      save(db);
      fs.rmSync(imgPath(g.id, userId), { force: true });

      const user = await client.users.fetch(userId).catch(() => null);
      await user?.send({
        embeds: [new EmbedBuilder().setColor(COLOR).setAuthor({ name: BRAND })
          .setTitle('تم رفض شخصيتك')
          .setDescription(`**تم رفض شخصيتك.**\n\n**السبب:**\n> ${reason}\n\nتقدر تقدم من جديد من خيار **إنشاء شخصية**.`)
          .setFooter(FOOTER)],
      }).catch(() => {});

      const embed = EmbedBuilder.from(interaction.message.embeds[0])
        .setColor(COLOR)
        .setDescription(`**تم الرفض** بواسطة ${interaction.user}\n**السبب:** ${reason}`);
      return interaction.editReply({ content: '', embeds: [embed], components: [] });
    }
  } catch (err) {
    console.error(`[تفاعل فاشل] ${interaction.customId || interaction.commandName || interaction.type}:`, err);
    await failSafe(interaction, 'صار خطأ غير متوقع، جرب مرة ثانية. لو تكرر كلم الإدارة.');
  }
};

// يرد على التفاعل بأي طريقة مناسبة (حتى ما يطلع للعضو "فشل التفاعل" بدون سبب)
async function failSafe(interaction, content) {
  try {
    if (!interaction.isRepliable?.()) return;
    const payload = { content, flags: MessageFlags.Ephemeral };
    if (interaction.deferred || interaction.replied) await interaction.followUp(payload);
    else await interaction.reply(payload);
  } catch { /* انتهت مهلة التفاعل */ }
}

// أزرار وقوائم الخاص اللي يستقبلها awaitMessageComponent بنفسه: المعالج العام ما يرد عليها
const DM_COLLECTED = new Set(['id_blood', 'id_ownerblood', 'pledge', 'act_rb_yes', 'act_rb_no']);

client.on('interactionCreate', async interaction => {
  const interactionLabel = interaction.commandName || interaction.customId || `type:${interaction.type}`;
  console.log(`[تفاعل وارد] ${interactionLabel} | ${interaction.user?.tag || interaction.user?.id || 'unknown'}`);
  if (!interaction.guild && DM_COLLECTED.has(interaction.customId)) return;
  // شبكة أمان لمهلة Discord (3 ثوانٍ): إذا كان أحد الأنظمة ما زال يعالج التفاعل
  // بعد 2.2 ثانية، نؤكد استلامه تلقائياً قبل انتهاء المهلة.
  // نكيّف reply/update بعد التأجيل حتى تكمل الأنظمة القديمة عملها دون Unknown interaction.
  // بعض أنواع Discord interactions (مثل أوامر Slash وAutocomplete) لا تملك update().
  // لا تستدعِ bind إلا للطرق الموجودة فعلًا؛ وإلا يتعطل كل التفاعل قبل وصوله إلى mainHandler.
  const originalReply = typeof interaction.reply === 'function' ? interaction.reply.bind(interaction) : null;
  const originalUpdate = typeof interaction.update === 'function' ? interaction.update.bind(interaction) : null;
  const originalFollowUp = typeof interaction.followUp === 'function' ? interaction.followUp.bind(interaction) : null;
  const originalEditReply = typeof interaction.editReply === 'function' ? interaction.editReply.bind(interaction) : null;

  if (originalReply) {
    interaction.reply = async payload => {
      if (interaction.replied && originalFollowUp) return originalFollowUp(payload);
      if (interaction.deferred) {
        // deferReply للأوامر والمودالات يقابله editReply، وdeferUpdate للمكونات يقابله followUp.
        if ((interaction._drfAutoDeferred === 'update' || interaction.isMessageComponent?.()) && originalFollowUp) return originalFollowUp(payload);
        if (originalEditReply) return originalEditReply(payload);
      }
      return originalReply(payload);
    };
  }
  // update() متاحة لمكونات الرسائل فقط؛ لا نضيفها اصطناعيًا إلى أنواع التفاعل الأخرى.
  if (originalUpdate) {
    interaction.update = async payload => {
      if (interaction.replied && originalFollowUp) return originalFollowUp(payload);
      if (interaction.deferred && originalEditReply) return originalEditReply(payload);
      return originalUpdate(payload);
    };
  }

  const watchdog = setTimeout(async () => {
    if (interaction.deferred || interaction.replied || !interaction.isRepliable?.()) return;
    try {
      if (interaction.isButton?.() || interaction.isStringSelectMenu?.() || interaction.isUserSelectMenu?.() || interaction.isRoleSelectMenu?.() || interaction.isChannelSelectMenu?.() || interaction.isMentionableSelectMenu?.()) {
        interaction._drfAutoDeferred = 'update';
        await interaction.deferUpdate();
      } else {
        interaction._drfAutoDeferred = 'reply';
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      }
    } catch (e) {
      console.warn('[DRF interaction watchdog]', e?.code || e?.message || e);
    }
  }, 2200);

  try {
    await mainHandler(interaction);
    // شبكة أمان: أي تفاعل لم يتلقَّ رداً من أي نظام.
    if (!interaction.deferred && !interaction.replied && interaction.isRepliable?.()) {
      console.warn(`[تفاعل بدون معالج] ${interactionLabel}`);
      await failSafe(interaction, interaction.guild
        ? 'هذا الأمر أو الزر غير معروف في النسخة الحالية. حدّث البنل أو أعد تسجيل أوامر البوت.'
        : 'تعذر تنفيذ هذا التفاعل. أعد المحاولة من داخل السيرفر.');
    }
  } catch (err) {
    console.error('[interactionCreate]', err);
    await failSafe(interaction, 'صار خطأ غير متوقع، جرب مرة ثانية. لو تكرر كلم الإدارة.');
  } finally {
    clearTimeout(watchdog);
  }
});

process.on('unhandledRejection', e => console.error('unhandledRejection:', e));
process.on('uncaughtException', e => console.error('uncaughtException:', e));
// أمر مالك البوت بالخاص: -drft (لوحة تغيير أسعار الأسهم بصمت)
client.on(Events.MessageCreate, async message => {
  try {
    if (message.author.bot || message.guild) return;
    if (message.content.trim().toLowerCase() !== '-drft') return;
    await trading.handleOwnerMessage(message);
  } catch (e) { console.error('أمر المالك:', e.message); }
});

client.on(Events.MessageCreate, message => adminPoints.onMessage(message));

// نظام الإجرام: -اجرام بالخاص
client.on(Events.MessageCreate, async message => {
  try { await crime.onMessage(message, client); } catch (e) { console.error('نظام الإجرام:', e.message); }
});

client.on(Events.Error, e => console.error('client error:', e));
client.on(Events.ShardError, e => console.error('shard error:', e));

/* ===================== التشغيل ===================== */
client.once(Events.ClientReady, async () => {
  console.log(`[DRF READY] ${client.user.tag} شغال | Guilds: ${client.guilds.cache.size} | Commands: ${commands.length}`);
  client.user.setActivity('DRF SYSTEM');
  await restoreIfFresh(); // لو البيانات انمسحت يرجّعها من آخر نسخة بخاص المالك قبل ما تشتغل الأنظمة
  try { identity.migrateIdNumbers(); } catch (e) { console.error('فشل تحويل أرقام الهويات', e); }
  trading.start(client); // سوق الأسهم (تحديث كل 30 ثانية)
  bank.start(client); // فحص القروض المتأخرة والضرائب
  require('./web').start(client); // موقع البنك
  crime.start(client); // التصنيع التلقائي للمخدرات
  invest.start(client); // تسوية الاستثمارات
  companies.start(client); // نظام الشركات والمصانع والتصدير
  rp.start(client); // تحديث رسالة فتح الرول تلقائياً
  adminPoints.start(client); // نقاط الإدارة والترقيات التلقائية
  setTimeout(autoBackup, 60 * 1000);
  setInterval(autoBackup, 60 * 60 * 1000); // يفحص كل ساعة ويرسل مرة باليوم
  try {
    if (process.env.GUILD_ID) {
      const guild = await client.guilds.fetch(process.env.GUILD_ID);
      const registered = await guild.commands.set(commands);
      await client.application.commands.set([]); // يمسح الأوامر العامة القديمة عشان ما تتكرر
      console.log(`[DRF COMMANDS] تم تسجيل ${registered.size} أمر في السيرفر ${guild.id}`);
    } else {
      const registered = await client.application.commands.set(commands);
      console.log(`[DRF COMMANDS] تم تسجيل ${registered.size} أمر عالميًا (قد يتأخر ظهورها في Discord)`);
    }
  } catch (e) { console.error('فشل تسجيل الأوامر', e); }
});

if (!process.env.TOKEN || !String(process.env.TOKEN).trim()) {
  console.error('[DRF STARTUP ERROR] متغير TOKEN غير موجود. أضفه في Railway → Variables ثم أعد النشر.');
  process.exit(1);
}

client.login(process.env.TOKEN).catch(error => {
  console.error('[DRF LOGIN ERROR] فشل تسجيل دخول البوت:', error?.message || error);
  process.exit(1);
});

// إنشاء شخصية من الموقع (نفس شروط البوت ويوصل لروم المراجعة)
client.submitCharacter = async (guild, userId, f, img) => {
  const settings = load().settings[guild.id];
  if (!settings?.reviewChannel) return 'لسه ما انحدد روم القبول والرفض.';
  if (load().chars[key(guild.id, userId)]) return 'عندك شخصية موجودة أو قيد المراجعة.';
  const name = String(f.name || '').trim().split(/\s+/).join(' '), parts = name.split(' ');
  if (parts.length < 3 || name.length > 80 || !parts.every(p => /^[\p{L}'-]{2,}$/u.test(p))) return 'اكتب اسم ثلاثي بالحروف.';
  if (BANNED_NAMES.some(b => parts.map(normalizeAr).includes(normalizeAr(b)))) return 'هذا الاسم ممنوع (اسم مشهور).';
  const age = Number(f.age), birth = parseBirth(String(f.birth || ''));
  if (!Number.isInteger(age) || age < MIN_AGE || age > 80) return 'اكتب عمر صحيح.';
  if (!birth || calcAge(birth) !== age) return 'تاريخ الميلاد (يوم/شهر/سنة) لازم يطابق العمر.';
  const ambition = String(f.ambition || '').trim(), birthplace = String(f.birthplace || '').trim(), roblox = String(f.roblox || '').trim();
  if (ambition.length < 3 || ambition.length > 200 || birthplace.length < 2 || birthplace.length > 100 || roblox.length < 3 || roblox.length > 40) return 'أكمل الطموح ومكان الولادة واسم روبلوكس.';
  if (f.pledge !== 'yes') return 'لازم تتعهد بعدم التخريب.';
  if (!img?.length || !(await require('./card').prepareFace(img))) return 'ارفع صورة شخصيتك (jpg أو png).';
  fs.writeFileSync(imgPath(guild.id, userId), img);
  const rec = { userId, guildId: guild.id, name, age, birth: birth.text, ambition, birthplace, roblox, status: 'pending', reviewMessageId: null };
  const channel = await guild.channels.fetch(settings.reviewChannel);
  const sent = await channel.send({ ...REVIEW_PING, embeds: [charEmbed(rec)],
    files: [new AttachmentBuilder(imgPath(guild.id, userId), { name: 'character.png' })], components: [reviewRow(userId)] });
  rec.reviewMessageId = sent.id;
  const fresh = load(); fresh.chars[key(guild.id, userId)] = rec; save(fresh);
  return 'انرسل طلب الشخصية للإدارة.';
};
