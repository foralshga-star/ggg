require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  Client, GatewayIntentBits, Partials, EmbedBuilder, ActionRowBuilder,
  StringSelectMenuBuilder, ButtonBuilder, ButtonStyle, ModalBuilder,
  TextInputBuilder, TextInputStyle, AttachmentBuilder, SlashCommandBuilder,
  PermissionFlagsBits, ChannelType, InteractionType,
} = require('discord.js');

/* ===================== الإعدادات ===================== */
const BRAND = '⟦ 𝐃𝐑𝐅 𝐒𝐘𝐒𝐓𝐄𝐌 ⟧';
const FOOTER = { text: '⟦ 𝐃𝐑𝐅 𝐒𝐘𝐒𝐓𝐄𝐌 ⟧' };
const COLOR = 0x8b0000;
const MIN_AGE = 18;
const BANNED_NAMES = ['دربحه', 'دربحة', 'خاروش', 'كافح']; // زود عليها اللي تبي
const DM_TIMEOUT = 5 * 60 * 1000;

/* ===================== التخزين ===================== */
const DATA_DIR = process.env.DATA_DIR || __dirname; // على ريل واي خله مسار الفوليوم مثل /data
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
const DATA_FILE = path.join(DATA_DIR, 'data.json');
const IMG_DIR = path.join(DATA_DIR, 'images');
if (!fs.existsSync(IMG_DIR)) fs.mkdirSync(IMG_DIR);

function load() {
  try {
    const d = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    d.settings ||= {}; d.chars ||= {};
    return d;
  } catch { return { settings: {}, chars: {} }; }
}
// حفظ آمن: كتابة مؤقتة ثم استبدال (ما يخرب الملف لو انقطع البوت وسط الحفظ)
function save(d) {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(d, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}
const key = (g, u) => `${g}:${u}`;
const imgPath = (g, u) => path.join(IMG_DIR, `${g}_${u}.png`);

/* ===================== الكلاينت ===================== */
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.DirectMessages],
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
    .setName('نسخة-احتياطية')
    .setDescription('إرسال نسخة احتياطية لمالك البوت بالخاص (للمالك فقط)'),

  // ملاحظة: ديسكورد ما يسمح بحرف كبير في اسم الأمر، فصار /j بدل /J
  new SlashCommandBuilder()
    .setName('j')
    .setDescription('بدء إنشاء شخصية مباشرة'),
].map(c => c.toJSON());

/* ===================== واجهات ===================== */
function panelRow() {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('drf_menu')
      .setPlaceholder('✦ اختر من القائمة ✦')
      .addOptions(
        { label: 'إنشاء شخصية', value: 'create', emoji: '🪪', description: 'ابدأ تقديم شخصية جديدة' },
        { label: 'عرض شخصيتي', value: 'view', emoji: '👤', description: 'شوف بيانات شخصيتك' },
        { label: 'حذف شخصيتي', value: 'delete', emoji: '🗑️', description: 'احذف شخصيتك الحالية' },
        { label: 'إعادة الاختيار', value: 'reset', emoji: '🔄', description: 'ارجع القائمة لوضعها الأول' },
      ),
  );
}

function panelEmbed() {
  return new EmbedBuilder()
    .setColor(COLOR)
    .setAuthor({ name: BRAND })
    .setTitle('✦ ──── إنـشـاء شـخـصـيـة دريـفـت تـايـم ──── ✦')
    .setDescription(
      [
        '**━━━━━ 『 📜 الـقـوانـيـن أولاً 』 ━━━━━**',
        '',
        '> 🔞 **الـعـمـر :** `18+`',
        '> 🪪 **الاسـم يـجـب أن يـكـون اسـم واقـعـي**',
        '> 🚫 **يـمـنـع الأسـمـاء الـمـشـهـورة مـثـل :** `دربحه` • `خاروش` • `كافح`',
        '> 📸 **الـتـقـاط صـورة واضـحـة لـلـوجـه**',
        '> ✍️ **كـتـابـة الاسـم الـثـلاثـي**',
        '',
        '**━━━━━━━━━━━━━━━━━━━━━━━━━━**',
        '',
        '🔽 **اخـتـر مـن الـقـائـمـة بـالأسـفـل**',
      ].join('\n'),
    )
    .setFooter(FOOTER)
    .setTimestamp();
}

function rulesDmEmbed() {
  return new EmbedBuilder()
    .setColor(COLOR)
    .setAuthor({ name: BRAND })
    .setTitle('✦ تـعـلـيـمـات إنـشـاء الـشـخـصـيـة ✦')
    .setDescription(
      [
        'راح أسألك كم سؤال، جاوب على كل سؤال برسالة وحدة هنا بالخاص.',
        '',
        '> ⏳ عندك **5 دقايق** لكل سؤال، بعدها تنلغي العملية.',
        '> ✍️ اكتب الاسم **ثلاثي** وباسم **واقعي**.',
        '> 🔞 العمر **18+**، وتاريخ الميلاد لازم يطابق عمرك.',
        '> 📸 صورة الشخصية في **روبلوكس** لازم تكون **واضحة** ويبين الوجه.',
        '> ❌ اكتب `إلغاء` بأي وقت لإيقاف العملية.',
      ].join('\n'),
    )
    .setFooter(FOOTER);
}

function questionEmbed(step, total, title, body) {
  return new EmbedBuilder()
    .setColor(COLOR)
    .setAuthor({ name: BRAND })
    .setTitle(`✦ ${title} ✦`)
    .setDescription(body)
    .setFooter({ text: `⟦ 𝐃𝐑𝐅 𝐒𝐘𝐒𝐓𝐄𝐌 ⟧ • سؤال ${step}/${total}` });
}

function charEmbed(rec, statusText) {
  const e = new EmbedBuilder()
    .setColor(COLOR)
    .setAuthor({ name: BRAND })
    .setTitle('✦ بـطـاقـة شـخـصـيـة دريـفـت تـايـم ✦')
    .addFields(
      { name: '🪪 الاسم الثلاثي', value: rec.name, inline: true },
      { name: '🔞 العمر', value: String(rec.age), inline: true },
      { name: '🎂 تاريخ الميلاد', value: rec.birth, inline: true },
      { name: '🎯 الطموح', value: rec.ambition },
      { name: '📍 مكان الولادة', value: rec.birthplace, inline: true },
      { name: '🎮 اسم روبلوكس', value: rec.roblox, inline: true },
      { name: '👤 صاحب الحساب', value: `<@${rec.userId}>`, inline: true },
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
      .setPlaceholder('✦ اختر القرار ✦')
      .addOptions(
        { label: 'قبول الشخصية', value: 'accept', emoji: '✅' },
        { label: 'رفض الشخصية', value: 'reject', emoji: '❌' },
        { label: 'إعادة الاختيار', value: 'reset', emoji: '🔄' },
      ),
  );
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

/* ===================== النسخ الاحتياطي (يوصل مالك البوت بالخاص) ===================== */
let lastBackupHash = '';

async function getOwner() {
  await client.application.fetch();
  const o = client.application.owner;
  if (!o) return null;
  return o.ownerId ? client.users.fetch(o.ownerId) : o; // لو البوت تابع لتيم يرسل لمالك التيم
}

async function sendBackup(user, reason) {
  if (!fs.existsSync(DATA_FILE)) return false;
  const files = [new AttachmentBuilder(DATA_FILE, { name: 'data.json' })];
  fs.readdirSync(IMG_DIR).filter(f => f.endsWith('.png'))
    .forEach(f => files.push(new AttachmentBuilder(path.join(IMG_DIR, f), { name: f })));
  const dm = await user.createDM();
  for (let i = 0; i < files.length; i += 10) {
    await dm.send({
      content: i === 0 ? `📦 **نسخة احتياطية DRF SYSTEM** (${reason}) — ${files.length - 1} صورة` : undefined,
      files: files.slice(i, i + 10),
    });
  }
  return true;
}

// نسخة تلقائية كل 6 ساعات، وترسل فقط إذا صار تغيير
async function autoBackup() {
  try {
    if (!fs.existsSync(DATA_FILE)) return;
    const hash = crypto.createHash('md5').update(fs.readFileSync(DATA_FILE)).digest('hex');
    if (hash === lastBackupHash) return;
    const owner = await getOwner();
    if (!owner) return;
    if (await sendBackup(owner, 'تلقائية')) lastBackupHash = hash;
  } catch (e) { console.error('فشل النسخ الاحتياطي', e); }
}

const activeSessions = new Set();

/* ===================== جلسة الخاص ===================== */
async function startCreation(user, guild) {
  const db = load();
  const settings = db.settings[guild.id];
  if (!settings?.reviewChannel) return { ok: false, msg: '⚠️ لسه ما انحدد روم القبول والرفض. كلم الإدارة.' };
  if (db.chars[key(guild.id, user.id)]) return { ok: false, msg: '⚠️ عندك شخصية موجودة (أو قيد المراجعة). احذفها أول إذا تبي تسوي جديدة.' };
  if (activeSessions.has(user.id)) return { ok: false, msg: '⚠️ عندك عملية إنشاء شغالة بالخاص، كملها أول.' };

  let dm;
  try {
    dm = await user.createDM();
    await dm.send({ embeds: [rulesDmEmbed()] });
  } catch {
    return { ok: false, msg: '❌ ما قدرت أرسل لك بالخاص. افتح الرسائل الخاصة من إعدادات الخصوصية وجرب مرة ثانية.' };
  }

  activeSessions.add(user.id);
  runQuestions(user, guild, dm).finally(() => activeSessions.delete(user.id));
  return { ok: true, msg: '✅ تم إرسال الأسئلة لك بالخاص، شيك على رسائلك.' };
}

async function ask(dm, user, step, total, title, body, validate, wantsImage = false) {
  while (true) {
    await dm.send({ embeds: [questionEmbed(step, total, title, body)] });
    let collected;
    try {
      collected = await dm.awaitMessages({ filter: m => m.author.id === user.id, max: 1, time: DM_TIMEOUT, errors: ['time'] });
    } catch {
      await dm.send('⏰ انتهى الوقت وانلغت العملية. ارجع اختر **إنشاء شخصية** من القائمة.');
      return null;
    }
    const msg = collected.first();
    if (msg.content.trim() === 'إلغاء' || msg.content.trim().toLowerCase() === 'cancel') {
      await dm.send('❌ تم إلغاء العملية.');
      return null;
    }
    const result = wantsImage ? validate(msg) : validate(msg.content.trim());
    if (result.error) { await dm.send(`⚠️ ${result.error}`); continue; }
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

  // التعهد
  const pledgeRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('pledge_yes').setLabel('أتعهد').setEmoji('✅').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('pledge_no').setLabel('لا').setEmoji('❌').setStyle(ButtonStyle.Danger),
  );
  const pledgeMsg = await dm.send({
    embeds: [questionEmbed(8, T, 'التعهد', '🤲 **هل تتعهد بالله بعدم تخريب السلكت مينو؟**')],
    components: [pledgeRow],
  });
  let btn;
  try {
    btn = await pledgeMsg.awaitMessageComponent({ filter: i => i.user.id === user.id, time: DM_TIMEOUT });
  } catch {
    await pledgeMsg.edit({ components: [] }).catch(() => {});
    await dm.send('⏰ انتهى الوقت وانلغت العملية.');
    return;
  }
  if (btn.customId === 'pledge_no') {
    await btn.update({ components: [] });
    await dm.send('❌ ما تعهدت، انلغت العملية.');
    return;
  }
  await btn.update({ components: [] });

  // تنزيل الصورة وحفظها محلياً (روابط ديسكورد تنتهي)
  try {
    const res = await fetch(imageUrl);
    fs.writeFileSync(imgPath(guild.id, user.id), Buffer.from(await res.arrayBuffer()));
  } catch {
    await dm.send('❌ صار خطأ بحفظ الصورة، جرب مرة ثانية.');
    return;
  }

  const db = load();
  const settings = db.settings[guild.id];
  const channel = await guild.channels.fetch(settings.reviewChannel).catch(() => null);
  if (!channel) {
    await dm.send('❌ روم المراجعة غير موجود، كلم الإدارة.');
    return;
  }

  const rec = { userId: user.id, guildId: guild.id, name, age, birth, ambition, birthplace, roblox, status: 'pending', reviewMessageId: null };
  const file = new AttachmentBuilder(imgPath(guild.id, user.id), { name: 'character.png' });
  const sent = await channel.send({
    content: settings.reviewerRole ? `<@&${settings.reviewerRole}>` : undefined,
    embeds: [charEmbed(rec, '📥 **تقديم جديد بانتظار المراجعة**')],
    files: [file],
    components: [reviewRow(user.id)],
    allowedMentions: { roles: settings.reviewerRole ? [settings.reviewerRole] : [] },
  });
  rec.reviewMessageId = sent.id;
  db.chars[key(guild.id, user.id)] = rec;
  save(db);

  await dm.send({
    embeds: [new EmbedBuilder().setColor(0x2ecc71).setAuthor({ name: BRAND })
      .setTitle('✦ تـم إرسـال تـقـديـمـك ✦')
      .setDescription('✅ تقديمك وصل للإدارة وراح يوصلك رد بالخاص عند القبول أو الرفض.')
      .setFooter(FOOTER)],
  });
}

/* ===================== التفاعلات ===================== */
client.on('interactionCreate', async interaction => {
  try {
    /* ---- أوامر سلاش ---- */
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === 'panel') {
        const ch = interaction.options.getChannel('الروم') || interaction.channel;
        await ch.send({ embeds: [panelEmbed()], components: [panelRow()] });
        return interaction.reply({ content: `✅ تم إرسال البنل في ${ch}`, ephemeral: true });
      }

      if (interaction.commandName === 'تحديد-روم-القبول') {
        const ch = interaction.options.getChannel('الروم');
        const reviewerRole = interaction.options.getRole('رتبة-المراجعين');
        const acceptedRole = interaction.options.getRole('رتبة-المقبولين');
        const db = load();
        db.settings[interaction.guild.id] = { reviewChannel: ch.id, reviewerRole: reviewerRole.id, acceptedRole: acceptedRole.id };
        save(db);
        return interaction.reply({
          embeds: [new EmbedBuilder().setColor(COLOR).setAuthor({ name: BRAND })
            .setTitle('✦ تـم الـحـفـظ ✦')
            .setDescription(`📥 روم التقديمات: ${ch}\n🛡️ رتبة المراجعين: ${reviewerRole}\n🏅 رتبة المقبولين: ${acceptedRole}`)
            .setFooter(FOOTER)],
          ephemeral: true,
        });
      }

      if (interaction.commandName === 'نسخة-احتياطية') {
        await interaction.deferReply({ ephemeral: true });
        const owner = await getOwner().catch(() => null);
        if (!owner || interaction.user.id !== owner.id)
          return interaction.editReply('⛔ هذا الأمر لمالك البوت فقط.');
        try {
          const ok = await sendBackup(owner, 'يدوية');
          return interaction.editReply(ok ? '✅ تم إرسال النسخة الاحتياطية لك بالخاص.' : '⚠️ ما فيه بيانات محفوظة للحين.');
        } catch {
          return interaction.editReply('❌ ما قدرت أرسل لك بالخاص، افتح رسائلك الخاصة وجرب مرة ثانية.');
        }
      }

      if (interaction.commandName === 'j') {
        await interaction.deferReply({ ephemeral: true });
        const r = await startCreation(interaction.user, interaction.guild);
        return interaction.editReply(r.msg);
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
        await interaction.reply({ content: '🔄 تم إعادة الاختيار.', ephemeral: true });
        return resetMenu();
      }

      if (choice === 'create') {
        await interaction.deferReply({ ephemeral: true });
        const r = await startCreation(interaction.user, g);
        await interaction.editReply(r.msg);
        return resetMenu();
      }

      if (choice === 'view') {
        await resetMenu();
        if (!rec) return interaction.reply({ content: '⚠️ ما عندك شخصية. اختر **إنشاء شخصية**.', ephemeral: true });
        if (rec.status === 'pending') return interaction.reply({ content: '⏳ شخصيتك **قيد المراجعة**، انتظر رد الإدارة.', ephemeral: true });
        const file = new AttachmentBuilder(imgPath(g.id, interaction.user.id), { name: 'character.png' });
        return interaction.reply({ embeds: [charEmbed(rec, '✅ **شخصية مقبولة**')], files: [file], ephemeral: true });
      }

      if (choice === 'delete') {
        await resetMenu();
        if (!rec) return interaction.reply({ content: '⚠️ ما عندك شخصية عشان تنحذف.', ephemeral: true });
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('drf_del_yes').setLabel('تأكيد الحذف').setEmoji('🗑️').setStyle(ButtonStyle.Danger),
          new ButtonBuilder().setCustomId('drf_del_no').setLabel('إلغاء').setEmoji('↩️').setStyle(ButtonStyle.Secondary),
        );
        return interaction.reply({ content: '⚠️ **متأكد تبي تحذف شخصيتك؟** ما تقدر ترجعها.', components: [row], ephemeral: true });
      }
    }

    /* ---- تأكيد الحذف ---- */
    if (interaction.isButton() && (interaction.customId === 'drf_del_yes' || interaction.customId === 'drf_del_no')) {
      if (interaction.customId === 'drf_del_no') return interaction.update({ content: '↩️ تم الإلغاء.', components: [] });
      const g = interaction.guild;
      const db = load();
      const k = key(g.id, interaction.user.id);
      const rec = db.chars[k];
      if (!rec) return interaction.update({ content: '⚠️ ما عندك شخصية.', components: [] });
      const settings = db.settings[g.id];
      delete db.chars[k];
      save(db);
      fs.rmSync(imgPath(g.id, interaction.user.id), { force: true });
      if (settings?.acceptedRole) {
        const m = await g.members.fetch(interaction.user.id).catch(() => null);
        await m?.roles.remove(settings.acceptedRole).catch(() => {});
      }
      return interaction.update({ content: '🗑️ تم حذف شخصيتك.', components: [] });
    }

    /* ---- قائمة المراجعة (قبول / رفض) ---- */
    if (interaction.isStringSelectMenu() && interaction.customId.startsWith('drf_review:')) {
      const userId = interaction.customId.split(':')[1];
      const g = interaction.guild;
      const db = load();
      const settings = db.settings[g.id];

      if (!isReviewer(interaction.member, settings))
        return interaction.reply({ content: '⛔ ما عندك صلاحية المراجعة.', ephemeral: true });

      const choice = interaction.values[0];
      if (choice === 'reset') return interaction.update({ components: [reviewRow(userId)] });

      const rec = db.chars[key(g.id, userId)];
      if (!rec || rec.status !== 'pending')
        return interaction.update({ content: '⚠️ هذا التقديم انتهى أو انحذف.', components: [] });

      if (choice === 'accept') {
        rec.status = 'accepted';
        save(db);
        const member = await g.members.fetch(userId).catch(() => null);
        if (member && settings.acceptedRole) await member.roles.add(settings.acceptedRole).catch(() => {});
        const user = await client.users.fetch(userId).catch(() => null);
        await user?.send({
          embeds: [new EmbedBuilder().setColor(0x2ecc71).setAuthor({ name: BRAND })
            .setTitle('✦ تـم قـبـول شـخـصـيـتـك ✦')
            .setDescription('✅ **تم قبول شخصيتك!**\nتقدر تشوف تقديمك من خيار **عرض شخصيتي** في القائمة.')
            .setFooter(FOOTER)],
        }).catch(() => {});
        return interaction.update({
          content: '',
          embeds: [charEmbed(rec, `✅ **تم القبول** بواسطة ${interaction.user}`).setColor(0x2ecc71)],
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
        return interaction.reply({ content: '⛔ ما عندك صلاحية المراجعة.', ephemeral: true });

      const reason = interaction.fields.getTextInputValue('reason');
      const k = key(g.id, userId);
      const rec = db.chars[k];
      if (!rec || rec.status !== 'pending')
        return interaction.reply({ content: '⚠️ هذا التقديم انتهى أو انحذف.', ephemeral: true });

      delete db.chars[k]; // يقدر يقدم من جديد
      save(db);
      fs.rmSync(imgPath(g.id, userId), { force: true });

      const user = await client.users.fetch(userId).catch(() => null);
      await user?.send({
        embeds: [new EmbedBuilder().setColor(0xe74c3c).setAuthor({ name: BRAND })
          .setTitle('✦ تـم رفـض شـخـصـيـتـك ✦')
          .setDescription(`❌ **تم رفض شخصيتك.**\n\n📝 **السبب:**\n> ${reason}\n\nتقدر تقدم من جديد من خيار **إنشاء شخصية**.`)
          .setFooter(FOOTER)],
      }).catch(() => {});

      const embed = EmbedBuilder.from(interaction.message.embeds[0])
        .setColor(0xe74c3c)
        .setDescription(`❌ **تم الرفض** بواسطة ${interaction.user}\n📝 **السبب:** ${reason}`);
      return interaction.update({ embeds: [embed], components: [] });
    }
  } catch (err) {
    console.error(err);
    const payload = { content: '❌ صار خطأ غير متوقع.', ephemeral: true };
    if (interaction.deferred || interaction.replied) interaction.followUp(payload).catch(() => {});
    else interaction.reply(payload).catch(() => {});
  }
});

/* ===================== التشغيل ===================== */
client.once('ready', async () => {
  console.log(`✅ ${client.user.tag} شغال`);
  client.user.setActivity('DRF SYSTEM');
  setTimeout(autoBackup, 30 * 1000);
  setInterval(autoBackup, 6 * 60 * 60 * 1000); // كل 6 ساعات
  try {
    if (process.env.GUILD_ID) {
      const guild = await client.guilds.fetch(process.env.GUILD_ID);
      await guild.commands.set(commands);
      console.log('تم تسجيل الأوامر في السيرفر');
    } else {
      await client.application.commands.set(commands);
      console.log('تم تسجيل الأوامر عامة (ممكن تتأخر شوي)');
    }
  } catch (e) { console.error('فشل تسجيل الأوامر', e); }
});

client.login(process.env.TOKEN);
