// نظام أبشر (الهويات) - مملكة دريفت تايم
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle,
  AttachmentBuilder, SlashCommandBuilder, PermissionFlagsBits, ChannelType, MessageFlags,
} = require('discord.js');
const { REVIEW_PING, load, save, IMG_DIR, banner, sessions } = require('./store');
const { renderIdCard } = require('./card');
const bank = require('./bank');

const COLOR = 0x808080; // رصاصي
const BRAND = 'DRF SYSTEM';
const FOOTER = { text: 'DRF SYSTEM' };
const MIN_AGE = 18; // غيّره لو تبي حد أدنى ثاني
const DM_TIMEOUT = 5 * 60 * 1000;
const BLOODS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const k = (g, u) => `${g}:${u}`;
const facePath = (g, u) => path.join(IMG_DIR, `id_face_${g}_${u}.png`);
const cardPath = (g, u) => path.join(IMG_DIR, `id_card_${g}_${u}.png`);

/* ===================== الأوامر ===================== */
const commands = [
  new SlashCommandBuilder()
    .setName('نظام-ابشر')
    .setDescription('إرسال بنل نظام أبشر في الروم')
    .addChannelOption(o => o.setName('الروم').setDescription('الروم اللي يرسل فيه البنل (اختياري)')
      .addChannelTypes(ChannelType.GuildText))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('تحديد-رتبة-قبول-الهويات')
    .setDescription('تحديد الرتبة اللي تقدر تقبل وترفض الهويات')
    .addRoleOption(o => o.setName('الرتبة').setDescription('رتبة المراجعين').setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('تحديد-رتبة-المقبولين-هويات')
    .setDescription('تحديد الرتبة اللي تنعطى للعضو بعد قبول هويته')
    .addRoleOption(o => o.setName('الرتبة').setDescription('رتبة أصحاب الهويات').setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  new SlashCommandBuilder()
    .setName('تحديد-روم-الهويات')
    .setDescription('تحديد الروم اللي تنرسل فيه تقديمات الهويات')
    .addChannelOption(o => o.setName('الروم').setDescription('روم التقديمات').setRequired(true)
      .addChannelTypes(ChannelType.GuildText))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
];

/* ===================== واجهات ===================== */
function panelRow() {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('id_menu')
      .setPlaceholder('اختر من القائمة')
      .addOptions(
        { label: 'إنشاء هوية', value: 'create', description: 'قدّم على هوية مملكة دريفت تايم' },
        { label: 'عرض هويتي', value: 'view', description: 'شوف بطاقة هويتك' },
        { label: 'قروضي', value: 'loans', description: 'شوف قروضك والمتبقي وموعد التسليم' },
        { label: 'تسديد قروضي', value: 'repay', description: 'سدد قرضك من رصيدك البنكي' },
        { label: 'خدماتي', value: 'services', description: 'حالة هويتك وحسابك وخدماتك' },
        { label: 'حذف هويتي', value: 'delete', description: 'احذف هويتك الحالية' },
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
        '# __مملكة دريفت تايم__',
        '## نظام أبشر | ABSHER',
        '',
        '> **إنشاء هوية**: قدّم على هويتك الرسمية',
        '> **عرض هويتي**: شوف بطاقتك',
        '> **قروضي**: شوف قروضك والمتبقي وموعد التسليم',
        '> **تسديد قروضي**: سدد قرضك من رصيدك البنكي',
        '> **خدماتي**: حالة هويتك وحسابك وخدماتك',
        '> **حذف هويتي**: احذف هويتك الحالية',
        '> **إعادة الاختيار**: رجّع القائمة',
        '',
        '__اختر من القائمة بالأسفل__',
      ].join('\n'),
    )
    .setFooter(FOOTER)
    .setTimestamp();
  if (hasBanner) e.setImage('attachment://banner.png');
  return e;
}

function reviewRow(userId) {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`id_review:${userId}`)
      .setPlaceholder('اختر القرار')
      .addOptions(
        { label: 'قبول', value: 'accept' },
        { label: 'رفض', value: 'reject' },
        { label: 'إعادة الاختيار', value: 'reset' },
      ),
  );
}

function appEmbed(rec, statusText) {
  const e = new EmbedBuilder()
    .setColor(COLOR)
    .setAuthor({ name: BRAND })
    .setTitle('تقديم هوية جديد')
    .addFields(
      { name: 'الاسم الثلاثي', value: rec.name, inline: true },
      { name: 'العمر', value: String(rec.age), inline: true },
      { name: 'تاريخ الميلاد', value: rec.birth, inline: true },
      { name: 'مكان الميلاد', value: rec.birthplace, inline: true },
      { name: 'فصيلة الدم', value: rec.blood, inline: true },
      { name: 'المتقدم', value: `<@${rec.userId}>`, inline: true },
    )
    .setImage('attachment://face.png')
    .setFooter(FOOTER)
    .setTimestamp();
  if (statusText) e.setDescription(statusText);
  return e;
}

function cardEmbed(title, text) {
  return new EmbedBuilder()
    .setColor(COLOR)
    .setAuthor({ name: BRAND })
    .setTitle(title)
    .setDescription(text)
    .setImage('attachment://id.png')
    .setFooter(FOOTER);
}

function qEmbed(step, total, title, body) {
  return new EmbedBuilder()
    .setColor(COLOR)
    .setAuthor({ name: BRAND })
    .setTitle(`${title}`)
    .setDescription(body)
    .setFooter({ text: `DRF SYSTEM | سؤال ${step}/${total}` });
}

/* ===================== أدوات ===================== */
const normalizeDigits = s => s.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
function parseBirth(input) {
  const m = normalizeDigits(input.trim()).match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d || dt > new Date()) return null;
  return { d, mo, y, text: `${d}/${mo}/${y}` };
}
function calcAge({ d, mo, y }) {
  const n = new Date();
  let a = n.getFullYear() - y;
  if (n.getMonth() + 1 < mo || (n.getMonth() + 1 === mo && n.getDate() < d)) a--;
  return a;
}
// رقم الهوية: 6 أرقام فقط (100000 - 999999) وما يتكرر أبداً
function genIdNumber(db) {
  const used = new Set(Object.values(db.ids).map(r => r.idNumber).filter(Boolean));
  if (used.size >= 900000) throw new Error('انتهت أرقام الهويات المتاحة');
  let n;
  do { n = String(crypto.randomInt(100000, 1000000)); } while (used.has(n));
  return n;
}

// يحول أي رقم هوية قديم (مو 6 أرقام) لرقم جديد من 6 أرقام عند تشغيل البوت
function migrateIdNumbers() {
  const db = load();
  let changed = 0;
  for (const r of Object.values(db.ids)) {
    if (r.status === 'accepted' && !/^\d{6}$/.test(String(r.idNumber || ''))) {
      r.idNumber = genIdNumber(db);
      changed++;
    }
  }
  if (changed) { save(db); console.log(`تم تحويل ${changed} رقم هوية قديم إلى 6 أرقام`); }
}

// التحقق: بيانات الهوية لازم تطابق الشخصية المقبولة لنفس الشخص
function characterProblem(db, guildId, userId) {
  const c = db.chars[k(guildId, userId)];
  if (!c) return 'ما عندك **شخصية**. لازم تسوي شخصية وتنقبل أول قبل الهوية.';
  if (c.status !== 'accepted') return 'شخصيتك **قيد المراجعة**. انتظر قبولها أول.';
  if (c.deletion?.status === 'pending') return 'عندك **طلب حذف شخصية** قيد المراجعة، ما تقدر تسوي هوية الحين.';
  return null;
}
function matchesCharacter(rec, c) {
  return !!c && c.status === 'accepted' && c.userId === rec.userId
    && c.name === rec.name && c.age === rec.age && c.birth === rec.birth && c.birthplace === rec.birthplace;
}

function removeFiles(guildId, userId) {
  fs.rmSync(facePath(guildId, userId), { force: true });
  fs.rmSync(cardPath(guildId, userId), { force: true });
}

function isReviewer(member, st) {
  return member.permissions.has(PermissionFlagsBits.Administrator)
    || (st?.reviewerRole && member.roles.cache.has(st.reviewerRole));
}
async function cardFile(rec) {
  // نولد البطاقة من جديد كل مرة عشان تطلع دايماً بآخر تصميم
  const fp = facePath(rec.guildId, rec.userId);
  const face = fs.existsSync(fp) ? fs.readFileSync(fp) : null;
  const p = cardPath(rec.guildId, rec.userId);
  fs.writeFileSync(p, await renderIdCard(rec, face));
  return new AttachmentBuilder(p, { name: 'id.png' });
}

/* ===================== جلسة الخاص ===================== */
async function startCreation(user, guild) {
  const db = load();
  const st = db.idSettings[guild.id];
  if (!st?.reviewChannel) return { ok: false, msg: 'لسه ما انحدد روم الهويات. كلم الإدارة.' };
  const problem = characterProblem(db, guild.id, user.id);
  if (problem) return { ok: false, msg: problem };
  if (db.ids[k(guild.id, user.id)]) return { ok: false, msg: 'عندك هوية موجودة (أو قيد المراجعة). احذفها أول إذا تبي تسوي جديدة.' };
  if (sessions.has(user.id)) return { ok: false, msg: 'عندك عملية إنشاء شغالة بالخاص، كملها أول.' };

  const char = db.chars[k(guild.id, user.id)];
  let dm;
  try {
    dm = await user.createDM();
    await dm.send({
      embeds: [new EmbedBuilder().setColor(COLOR).setAuthor({ name: BRAND })
        .setTitle('إنشاء هوية')
        .setDescription([
          'بيانات هويتك تنأخذ **تلقائياً من شخصيتك المقبولة** عشان تكون مطابقة 100%:',
          '',
          `> الاسم: **${char.name}**`,
          `> العمر: **${char.age}**`,
          `> تاريخ الميلاد: **${char.birth}**`,
          `> مكان الميلاد: **${char.birthplace}**`,
          '',
          'باقي عليك سؤالين فقط: **صورة الوجه** و**فصيلة الدم**.',
          '> عندك **5 دقايق** لكل سؤال.',
          '> صورة **الوجه** لازم تكون **واضحة**.',
          '> اكتب `إلغاء` بأي وقت لإيقاف العملية.',
        ].join('\n'))
        .setFooter(FOOTER)],
    });
  } catch {
    return { ok: false, msg: 'ما قدرت أرسل لك بالخاص. افتح الرسائل الخاصة من إعدادات الخصوصية وجرب مرة ثانية.' };
  }

  sessions.add(user.id);
  runQuestions(user, guild, dm)
    .catch(async e => {
      console.error('خطأ في إنشاء الهوية:', e);
      await dm.send('صار خطأ أثناء إرسال تقديمك لروم الهويات (غالباً البوت ما عنده صلاحية بالروم). كلم الإدارة.').catch(() => {});
    })
    .finally(() => sessions.delete(user.id));
  return { ok: true, msg: 'تم إرسال الأسئلة لك بالخاص، شيك على رسائلك.' };
}

async function ask(dm, user, step, total, title, body, validate, wantsMsg = false, timeoutMsg = 'انتهى الوقت وانلغت العملية. ارجع اختر **إنشاء هوية** من القائمة.') {
  while (true) {
    await dm.send({ embeds: [qEmbed(step, total, title, body)] });
    let collected;
    try {
      collected = await dm.awaitMessages({ filter: m => m.author.id === user.id, max: 1, time: DM_TIMEOUT, errors: ['time'] });
    } catch {
      await dm.send(timeoutMsg);
      return null;
    }
    const msg = collected.first();
    if (msg.content.trim() === 'إلغاء' || msg.content.trim().toLowerCase() === 'cancel') {
      await dm.send('تم إلغاء العملية.');
      return null;
    }
    const r = wantsMsg ? validate(msg) : validate(msg.content.trim());
    if (r.error) { await dm.send(`${r.error}`); continue; }
    return r.value;
  }
}

async function runQuestions(user, guild, dm) {
  const T = 2;

  // البيانات تنسحب من الشخصية المقبولة (ما أحد يقدر يكتب بيانات مختلفة)
  const pre = load();
  const problem = characterProblem(pre, guild.id, user.id);
  if (problem) { await dm.send(problem); return; }
  const char = pre.chars[k(guild.id, user.id)];

  const imageUrl = await ask(dm, user, 1, T, 'صورة الوجه', 'أرسل **صورة لوجهك** واضحة كمرفق.', m => {
    const a = m.attachments.find(x => x.contentType?.startsWith('image/'));
    return a ? { value: a.url } : { error: 'لازم ترسل **صورة** كمرفق.' };
  }, true);
  if (!imageUrl) return;

  // فصيلة الدم (سلكت مينو)
  const bloodMsg = await dm.send({
    embeds: [qEmbed(2, T, 'فصيلة الدم', 'اختر **فصيلة دمك** من القائمة.')],
    components: [new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder().setCustomId('id_blood').setPlaceholder('اختر فصيلة الدم')
        .addOptions(BLOODS.map(b => ({ label: b, value: b }))),
    )],
  });
  let sel;
  try {
    sel = await bloodMsg.awaitMessageComponent({ filter: i => i.user.id === user.id, time: DM_TIMEOUT });
  } catch {
    await bloodMsg.edit({ components: [] }).catch(() => {});
    await dm.send('انتهى الوقت وانلغت العملية.');
    return;
  }
  const blood = sel.values[0];
  await sel.update({ components: [] });

  // حفظ الصورة محلياً (روابط ديسكورد تنتهي)
  const res = await fetch(imageUrl);
  if (!res.ok) throw new Error('فشل تنزيل الصورة');
  const faceBuf = Buffer.from(await res.arrayBuffer());

  const db = load();
  // تحقق أخير: الشخصية للحين موجودة ومقبولة وما انطلب حذفها وما عنده هوية
  const p2 = characterProblem(db, guild.id, user.id);
  if (p2) { await dm.send(p2); return; }
  if (db.ids[k(guild.id, user.id)]) { await dm.send('عندك هوية موجودة (أو قيد المراجعة).'); return; }
  const c = db.chars[k(guild.id, user.id)];
  const st = db.idSettings[guild.id];
  if (!st?.reviewChannel) { await dm.send('روم الهويات انحذف أو ما انحدد. كلم الإدارة.'); return; }

  fs.writeFileSync(facePath(guild.id, user.id), faceBuf);
  const channel = await guild.channels.fetch(st.reviewChannel);

  const rec = { userId: user.id, guildId: guild.id, name: c.name, age: c.age, birth: c.birth, birthplace: c.birthplace, blood, status: 'pending' };
  await channel.send({
    ...REVIEW_PING, // منشن للإدارة
    embeds: [appEmbed(rec, '**تم التحقق:** البيانات مطابقة للشخصية المقبولة.')],
    files: [new AttachmentBuilder(facePath(guild.id, user.id), { name: 'face.png' })],
    components: [reviewRow(user.id)],
  });

  const fresh = load(); // نقرأ من جديد عشان ما نكتب فوق تغييرات ثانية
  fresh.ids[k(guild.id, user.id)] = rec;
  save(fresh);

  await dm.send({
    embeds: [new EmbedBuilder().setColor(COLOR).setAuthor({ name: BRAND })
      .setDescription('# __تم إرسال تقديمك__\nانتظر قبول **المسؤولين**.')
      .setFooter(FOOTER)],
  });
}

/* ===================== التفاعلات ===================== */
/* ===================== قروضي / تسديد قروضي / خدماتي ===================== */
function absherCard(desc, fields) {
  const e = new EmbedBuilder().setColor(COLOR).setAuthor({ name: BRAND }).setDescription(desc).setFooter(FOOTER).setTimestamp();
  if (fields?.length) e.addFields(fields);
  return e;
}

function loanLine(l) {
  const base = `> \`#${l.id}\` | ${bank.api.money(l.amount)} | ${bank.api.loanLabel(l)}`;
  if (!bank.api.isActiveLoan(l)) return base;
  return `${base} | المتبقي ${bank.api.money(bank.api.loanRemaining(l))}${l.dueAt ? ` | آخر موعد ${bank.api.stamp(l.dueAt, 'R')}` : ''}`;
}

function loansEmbed(db, g, u, idr) {
  const list = bank.api.loansOf(db, g, u).slice(0, 10);
  return absherCard([
    '# __My Loans__', '## __قروضي__', LINE_A,
    `عزيزي المواطن **${idr.name}**،`,
    list.length ? 'هذي قروضك:' : 'ما عندك أي قروض.',
    ...list.map(loanLine),
    LINE_A,
  ].join('\n'));
}

const LINE_A = '━━━━━━━━━━━━━━━━━━━━━━━━';

function servicesEmbed(db, g, u) {
  const idr = db.ids[k(g, u)];
  const b = bank.api.bankDb(db);
  const acct = b.accounts[k(g, u)];
  const sus = acct ? bank.api.suspension(b, acct) : null;
  const loans = acct ? bank.api.loansOf(db, g, u).filter(bank.api.isActiveLoan) : [];
  const overdue = loans.filter(l => bank.api.loanOverdue(l)).length;
  const money = bank.api.money;
  const acctState = !acct ? 'لا يوجد' : acct.frozen ? `موقوف من الإدارة (${acct.frozen.reason})` : sus ? 'موقوف' : 'نشط';
  const act = db.act?.recs?.[k(g, u)];
  return absherCard([
    '# __My Services__', '## __خدماتي__', LINE_A,
    sus ? bank.api.suspendText(sus) : 'كل خدماتك تعمل بشكل طبيعي.',
    LINE_A,
  ].join('\n'), [
    { name: 'الهوية', value: !idr ? 'لا يوجد' : idr.status === 'accepted' ? `مقبولة | \`${idr.idNumber}\`` : 'قيد المراجعة', inline: true },
    { name: 'الحساب البنكي', value: acctState, inline: true },
    { name: 'الرصيد البنكي', value: acct ? money(acct.balance) : '-', inline: true },
    { name: 'القروض النشطة', value: loans.length ? `${loans.length} (المتبقي ${money(loans.reduce((n, l) => n + bank.api.loanRemaining(l), 0))})${overdue ? `\nمتأخر: ${overdue}` : ''}` : 'لا يوجد', inline: true },
    { name: 'ضرائب الدولة', value: acct?.taxDue > 0 ? money(acct.taxDue) : 'لا يوجد', inline: true },
    { name: 'محفظة التداول', value: db.trade?.portfolios?.[k(g, u)] ? 'موجودة' : 'لا يوجد', inline: true },
    { name: 'مستثمر', value: db.invest?.investors?.[k(g, u)] ? 'نعم' : 'لا', inline: true },
    { name: 'تفعيل الروبلوكس', value: act?.status === 'accepted' ? 'مفعل' : act?.status === 'pending' ? 'قيد المراجعة' : 'غير مفعل', inline: true },
  ]);
}

async function handleAbsherExtras(interaction, choice, resetMenu) {
  const g = interaction.guild, u = interaction.user;
  const db = load();
  const idr = db.ids[k(g.id, u.id)];
  await resetMenu();
  if (!idr || idr.status !== 'accepted') {
    await interaction.reply({ content: 'لازم تكون عندك **هوية مقبولة** أول.', flags: MessageFlags.Ephemeral });
    return;
  }
  if (choice === 'loans') return interaction.reply({ embeds: [loansEmbed(db, g.id, u.id, idr)], flags: MessageFlags.Ephemeral });
  if (choice === 'services') return interaction.reply({ embeds: [servicesEmbed(db, g.id, u.id)], flags: MessageFlags.Ephemeral });

  // تسديد قروضي
  const active = bank.api.loansOf(db, g.id, u.id).filter(bank.api.isActiveLoan).slice(0, 25);
  if (!active.length) return interaction.reply({ content: 'ما عندك قروض نشطة تحتاج تسديد.', flags: MessageFlags.Ephemeral });
  const row = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId('id_repay').setPlaceholder('اختر القرض اللي تبي تسدده')
      .addOptions(active.map(l => ({
        label: `قرض #${l.id} | المتبقي ${bank.api.fmt(bank.api.loanRemaining(l))}`.slice(0, 100),
        value: l.id,
        description: (l.dueAt ? `آخر موعد: ${new Date(l.dueAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Riyadh' })}` : 'بدون موعد محدد').slice(0, 100),
      }))),
  );
  return interaction.reply({
    embeds: [absherCard(['# __Pay My Loans__', '## __تسديد قروضي__', LINE_A, 'اختر القرض من القائمة. يتم الدفع من رصيدك البنكي (إذا رصيدك أقل من المتبقي تنسدد دفعة جزئية).', ...active.map(loanLine), LINE_A].join('\n'))],
    components: [row],
    flags: MessageFlags.Ephemeral,
  });
}

async function handleRepaySelect(interaction) {
  const r = bank.api.opRepayLoan(interaction.guild.id, interaction.user.id, interaction.values[0]);
  if (r.error) return interaction.update({ embeds: [bank.api.errEmbed(r.error)], components: [] });
  await interaction.update({ embeds: [bank.api.repaidEmbed(r)], components: [] });
  return bank.api.blog(interaction.guild, 'تسديد قرض', [
    bank.api.who(load(), interaction.guild.id, interaction.user.id),
    { name: 'المدفوع', value: bank.api.money(r.pay), inline: true },
    { name: 'المتبقي', value: bank.api.money(r.remaining), inline: true },
    { name: 'رقم القرض', value: `\`${r.loan.id}\``, inline: true },
  ]);
}

async function handle(interaction, client) {
  /* ---- أوامر ---- */
  if (interaction.isChatInputCommand()) {
    const cmd = interaction.commandName;

    if (cmd === 'نظام-ابشر') {
      const ch = interaction.options.getChannel('الروم') || interaction.channel;
      const bn = banner('banner-identity.png');
      await ch.send({
        embeds: [panelEmbed(!!bn)],
        components: [panelRow()],
        files: bn ? [new AttachmentBuilder(bn, { name: 'banner.png' })] : [],
      });
      await interaction.reply({ content: `تم إرسال البنل في ${ch}`, flags: MessageFlags.Ephemeral });
      return true;
    }
    if (cmd === 'تحديد-رتبة-قبول-الهويات') {
      const role = interaction.options.getRole('الرتبة');
      const db = load();
      db.idSettings[interaction.guild.id] = { ...db.idSettings[interaction.guild.id], reviewerRole: role.id };
      save(db);
      await interaction.reply({ content: `تم تحديد ${role} كرتبة قبول ورفض الهويات.`, flags: MessageFlags.Ephemeral });
      return true;
    }
    if (cmd === 'تحديد-رتبة-المقبولين-هويات') {
      const role = interaction.options.getRole('الرتبة');
      const db = load();
      db.idSettings[interaction.guild.id] = { ...db.idSettings[interaction.guild.id], acceptedRole: role.id };
      save(db);
      await interaction.reply({ content: `تم تحديد ${role} كرتبة تنعطى للعضو بعد قبول هويته.`, flags: MessageFlags.Ephemeral });
      return true;
    }
    if (cmd === 'تحديد-روم-الهويات') {
      const ch = interaction.options.getChannel('الروم');
      const db = load();
      db.idSettings[interaction.guild.id] = { ...db.idSettings[interaction.guild.id], reviewChannel: ch.id };
      save(db);
      await interaction.reply({ content: `تم تحديد ${ch} كروم تقديمات الهويات.`, flags: MessageFlags.Ephemeral });
      return true;
    }
    return false;
  }

  /* ---- قائمة البنل ---- */
  if (interaction.isStringSelectMenu() && interaction.customId === 'id_menu') {
    const choice = interaction.values[0];
    const g = interaction.guild;
    const rec = load().ids[k(g.id, interaction.user.id)];
    const resetMenu = () => interaction.message.edit({ components: [panelRow()] }).catch(() => {});

    if (choice === 'reset') {
      await interaction.reply({ content: 'تم إعادة الاختيار.', flags: MessageFlags.Ephemeral });
      await resetMenu();
      return true;
    }
    if (choice === 'create') {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const r = await startCreation(interaction.user, g);
      await interaction.editReply(r.msg);
      await resetMenu();
      return true;
    }
    if (choice === 'view') {
      await resetMenu();
      if (!rec) { await interaction.reply({ content: 'ما عندك هوية. اختر **إنشاء هوية**.', flags: MessageFlags.Ephemeral }); return true; }
      if (rec.status === 'pending') { await interaction.reply({ content: 'هويتك **قيد المراجعة**، انتظر رد الإدارة.', flags: MessageFlags.Ephemeral }); return true; }
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      if (!matchesCharacter(rec, load().chars[k(g.id, interaction.user.id)])) {
        await interaction.editReply('هويتك ما تطابق شخصيتك (أو شخصيتك انحذفت). كلم الإدارة.');
        return true;
      }
      await interaction.editReply({ embeds: [cardEmbed('هويتك', '**بطاقة هويتك في مملكة دريفت تايم**')], files: [await cardFile(rec)] });
      return true;
    }
    if (choice === 'loans' || choice === 'repay' || choice === 'services') { await handleAbsherExtras(interaction, choice, resetMenu); return true; }
    if (choice === 'delete') {
      await resetMenu();
      if (!rec) { await interaction.reply({ content: 'ما عندك هوية عشان تنحذف.', flags: MessageFlags.Ephemeral }); return true; }
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('id_del_yes').setLabel('تأكيد الحذف').setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId('id_del_no').setLabel('إلغاء').setStyle(ButtonStyle.Secondary),
      );
      await interaction.reply({ content: '**متأكد تبي تحذف هويتك؟** ما تقدر ترجعها.', components: [row], flags: MessageFlags.Ephemeral });
      return true;
    }
    return true;
  }

  if (interaction.isStringSelectMenu() && interaction.customId === 'id_repay') { await handleRepaySelect(interaction); return true; }

  /* ---- تأكيد الحذف ---- */
  if (interaction.isButton() && (interaction.customId === 'id_del_yes' || interaction.customId === 'id_del_no')) {
    if (interaction.customId === 'id_del_no') { await interaction.update({ content: 'تم الإلغاء.', components: [] }); return true; }
    await interaction.deferUpdate();
    const g = interaction.guild;
    const db = load();
    const kk = k(g.id, interaction.user.id);
    if (!db.ids[kk]) { await interaction.editReply({ content: 'ما عندك هوية.', components: [] }); return true; }
    delete db.ids[kk];
    save(db);
    {
      const st = db.idSettings[g.id];
      if (st?.acceptedRole) {
        const m = await g.members.fetch(interaction.user.id).catch(() => null);
        await m?.roles.remove(st.acceptedRole).catch(() => {});
      }
    }
    removeFiles(g.id, interaction.user.id);
    await interaction.editReply({ content: 'تم حذف هويتك.', components: [] });
    return true;
  }

  /* ---- قائمة المراجعة ---- */
  if (interaction.isStringSelectMenu() && interaction.customId.startsWith('id_review:')) {
    const userId = interaction.customId.split(':')[1];
    const g = interaction.guild;
    const db = load();
    const st = db.idSettings[g.id];

    if (!isReviewer(interaction.member, st)) {
      await interaction.reply({ content: 'ما عندك صلاحية المراجعة.', flags: MessageFlags.Ephemeral });
      return true;
    }
    const choice = interaction.values[0];
    if (choice === 'reset') { await interaction.update({ components: [reviewRow(userId)] }); return true; }

    const kk = k(g.id, userId);
    const rec = db.ids[kk];
    if (!rec || rec.status !== 'pending') {
      await interaction.update({ components: [] });
      await interaction.followUp({ content: 'هذا التقديم انتهى أو انحذف.', flags: MessageFlags.Ephemeral });
      return true;
    }

    await interaction.deferUpdate();
    const user = await client.users.fetch(userId).catch(() => null);

    if (choice === 'accept') {
      // تحقق: لازم صاحب الهوية عنده شخصية مقبولة وبياناتها مطابقة
      if (!matchesCharacter(rec, db.chars[kk])) {
        delete db.ids[kk];
        save(db);
        removeFiles(g.id, userId);
        await interaction.editReply({ content: '', embeds: [appEmbed(rec, '**تم إلغاء التقديم تلقائياً:** صاحب الهوية ما عنده شخصية مقبولة مطابقة.')], components: [] });
        await user?.send('تم إلغاء تقديم هويتك لأن شخصيتك غير موجودة أو غير مطابقة. سو شخصية أول ثم قدّم على الهوية.').catch(() => {});
        return true;
      }

      // نحفظ أول (بدون أي await بين القراءة والحفظ) عشان ما يضيع شي لو صار تعديل بنفس الوقت
      rec.status = 'accepted';
      rec.idNumber = genIdNumber(db);
      rec.issuedAt = new Date().toISOString();
      rec.verifiedAt = rec.issuedAt;
      save(db);

      if (st?.acceptedRole) {
        const m = await g.members.fetch(userId).catch(() => null);
        await m?.roles.add(st.acceptedRole).catch(e => console.error('فشل إعطاء رتبة الهوية:', e.message));
      }

      await user?.send({
        embeds: [cardEmbed('تم قبول هويتك', '**تم قبول هويتك في مملكة دريفت تايم.**')],
        files: [await cardFile(rec)],
      }).catch(() => {});

      await interaction.editReply({ content: '', embeds: [appEmbed(rec, `**تم القبول** بواسطة ${interaction.user}\nرقم الهوية: \`${rec.idNumber}\``)], components: [] });
      return true;
    }

    if (choice === 'reject') {
      delete db.ids[kk]; // يقدر يقدم من جديد
      save(db);
      removeFiles(g.id, userId);
      await user?.send({
        embeds: [new EmbedBuilder().setColor(COLOR).setAuthor({ name: BRAND })
          .setTitle('تم رفضك')
          .setDescription('**تم رفضك.**')
          .setFooter(FOOTER)],
      }).catch(() => {});
      await interaction.editReply({ content: '', embeds: [appEmbed(rec, `**تم الرفض** بواسطة ${interaction.user}`)], components: [] });
      return true;
    }
  }

  return false;
}

// إصدار هوية من مالك البوت (لوحة -drft): تنحفظ مقبولة مباشرة وتوصل صاحبها بطاقته
async function issueIdentity(client, guild, userId, info) {
  const name = String(info.name || '').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 50) return { error: 'الاسم لازم يكون من حرفين إلى 50 حرف.' };
  const birth = parseBirth(String(info.birth || ''));
  if (!birth) return { error: 'تاريخ الميلاد غلط. استخدم `يوم/شهر/سنة` مثال `15/3/2000`.' };
  const age = calcAge(birth);
  if (age < 1 || age > 120) return { error: 'تاريخ ميلاد غير منطقي.' };
  const birthplace = String(info.birthplace || '').trim();
  if (birthplace.length < 2 || birthplace.length > 100) return { error: 'مكان الولادة لازم يكون من حرفين إلى 100 حرف.' };
  const blood = String(info.blood || '').trim().toUpperCase().replace(/\s+/g, '').replace(/＋/g, '+').replace(/[−–]/g, '-');
  if (!BLOODS.includes(blood)) return { error: `فصيلة الدم غلط. الفصائل المتاحة: ${BLOODS.join(' ، ')}` };

  const db = load(); const kk = k(guild.id, userId);
  const old = db.ids[kk];
  if (old?.status === 'accepted') return { error: `عنده هوية مقبولة بالفعل (\`${old.idNumber}\` باسم **${old.name}**). احذفها أول (تصفير شامل) لو تبي تعطيه جديدة.` };
  const now = new Date().toISOString();
  const rec = { userId, guildId: guild.id, name, age, birth: birth.text, birthplace, blood, status: 'accepted', idNumber: genIdNumber(db), issuedAt: now, verifiedAt: now, issuedBy: 'owner' };
  db.ids[kk] = rec; // لو كان عنده تقديم قيد المراجعة ينستبدل

  let warn = '';
  const c = db.chars[kk];
  if (!c) db.chars[kk] = { userId, guildId: guild.id, name, age, birth: birth.text, ambition: 'صدرت من الإدارة', birthplace, roblox: '-', status: 'accepted', reviewMessageId: null, issuedBy: 'owner' };
  else if (c.status !== 'accepted') c.status = 'accepted';
  else if (!matchesCharacter(rec, c)) warn = `ملاحظة: شخصيته المسجلة (**${c.name}**) تختلف عن بيانات الهوية.`;
  save(db);

  const st = db.idSettings[guild.id];
  if (st?.acceptedRole) {
    const m = await guild.members.fetch(userId).catch(() => null);
    await m?.roles.add(st.acceptedRole).catch(e => console.error('فشل إعطاء رتبة الهوية:', e.message));
  }
  let notified = false;
  const user = await client.users.fetch(userId).catch(() => null);
  if (user) {
    try {
      await user.send({ embeds: [cardEmbed('تم إصدار هويتك', '**تم إصدار هويتك في مملكة دريفت تايم من الإدارة.**')], files: [await cardFile(rec)] });
      notified = true;
    } catch { /* خاصه مقفول أو فشل رسم البطاقة */ }
  }
  return { rec, notified, warn };
}

// إصدار هوية من المالك بأسئلة بالخاص (الاسم، الميلاد، مكان الولادة، الفصيلة، الصورة) — يبدأ من لوحة -drft بمودل الآيدي بس
async function startOwnerIssue(client, guild, owner, userId) {
  const old = load().ids[k(guild.id, userId)];
  if (old?.status === 'accepted') return { error: `عنده هوية مقبولة بالفعل (\`${old.idNumber}\` باسم **${old.name}**). احذفها أول (تصفير شامل) لو تبي تعطيه جديدة.` };
  if (sessions.has(owner.id)) return { error: 'عندك عملية إصدار شغالة بالخاص، كملها أول (أو اكتب `إلغاء`).' };
  let dm;
  try { dm = await owner.createDM(); } catch { return { error: 'ما قدرت أرسل لك بالخاص.' }; }
  sessions.add(owner.id);
  runOwnerIssue(client, guild, owner, userId, dm)
    .catch(async e => { console.error('خطأ في إصدار هوية المالك:', e); await dm.send('صار خطأ أثناء إصدار الهوية.').catch(() => {}); })
    .finally(() => sessions.delete(owner.id));
  return { ok: true };
}

async function runOwnerIssue(client, guild, owner, userId, dm) {
  const T = 5, endMsg = 'انتهى الوقت وانلغت العملية. ارجع اختر **إعطاء هوية** من لوحة المالك.';
  await dm.send({ embeds: [new EmbedBuilder().setColor(COLOR).setAuthor({ name: BRAND }).setTitle('إصدار هوية من الإدارة')
    .setDescription(['الشخص: <@' + userId + '> (`' + userId + '`)', '', 'جاوب على الأسئلة، وبعدها تنصدر الهوية **مقبولة** مباشرة.',
      '> عندك **5 دقايق** لكل سؤال.', '> اكتب `إلغاء` بأي وقت لإيقاف العملية.'].join('\n')).setFooter(FOOTER)] });

  const name = await ask(dm, owner, 1, T, 'الاسم', 'اكتب **الاسم** اللي بيظهر في الهوية.',
    t => (t.length < 2 || t.length > 50) ? { error: 'الاسم لازم يكون من حرفين إلى 50 حرف.' } : { value: t.replace(/\s+/g, ' ') }, false, endMsg);
  if (!name) return;
  const birth = await ask(dm, owner, 2, T, 'تاريخ الميلاد', 'اكتب **تاريخ الميلاد** بصيغة `يوم/شهر/سنة` مثال: `15/3/2000`',
    t => { const b = parseBirth(t); if (!b) return { error: 'صيغة التاريخ غلط. استخدم `يوم/شهر/سنة` مثال `15/3/2000`.' }; const a = calcAge(b); return (a < 1 || a > 120) ? { error: 'تاريخ ميلاد غير منطقي.' } : { value: b.text }; }, false, endMsg);
  if (!birth) return;
  const birthplace = await ask(dm, owner, 3, T, 'مكان الولادة', 'اكتب **مكان الولادة**.',
    t => (t.length < 2 || t.length > 100) ? { error: 'اكتب مكان صحيح (من حرفين إلى 100 حرف).' } : { value: t }, false, endMsg);
  if (!birthplace) return;

  const bloodMsg = await dm.send({
    embeds: [qEmbed(4, T, 'فصيلة الدم', 'اختر **فصيلة الدم** من القائمة.')],
    components: [new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('id_ownerblood').setPlaceholder('اختر فصيلة الدم').addOptions(BLOODS.map(b => ({ label: b, value: b }))))],
  });
  let sel;
  try { sel = await bloodMsg.awaitMessageComponent({ filter: i => i.user.id === owner.id, time: DM_TIMEOUT }); }
  catch { await bloodMsg.edit({ components: [] }).catch(() => {}); await dm.send(endMsg); return; }
  const blood = sel.values[0];
  await sel.update({ components: [] });

  const photo = await ask(dm, owner, 5, T, 'صورة الوجه', 'أرسل **صورة الوجه** كمرفق، أو اكتب `تخطي` لإصدار الهوية بدون صورة.', m => {
    if (m.content.trim() === 'تخطي') return { value: 'SKIP' };
    const a = m.attachments.find(x => x.contentType?.startsWith('image/'));
    return a ? { value: a.url } : { error: 'أرسل **صورة** كمرفق، أو اكتب `تخطي`.' };
  }, true, endMsg);
  if (!photo) return;

  let faceSaved = false;
  if (photo === 'SKIP' && !load().ids[k(guild.id, userId)]) fs.rmSync(facePath(guild.id, userId), { force: true }); // ما نستخدم صورة قديمة متبقية
  if (photo !== 'SKIP') { // نحفظ الصورة محلياً (روابط ديسكورد تنتهي)
    const r = await fetch(photo);
    if (!r.ok) throw new Error('فشل تنزيل الصورة');
    fs.writeFileSync(facePath(guild.id, userId), Buffer.from(await r.arrayBuffer()));
    faceSaved = true;
  }
  const res = await issueIdentity(client, guild, userId, { name, birth, birthplace, blood });
  if (res.error) { if (faceSaved) fs.rmSync(facePath(guild.id, userId), { force: true }); await dm.send(res.error); return; }

  const r = res.rec;
  await dm.send({
    embeds: [cardEmbed('تم إصدار الهوية', [`الشخص: <@${userId}> (\`${userId}\`)`, `**رقم الهوية:** \`${r.idNumber}\``, `**العمر:** ${r.age} | **الفصيلة:** ${r.blood}`,
      res.notified ? '> وصلته البطاقة بالخاص.' : '> (تعذر إرسال البطاقة له: خاصه مقفول، لكن الهوية انحفظت)', res.warn].filter(Boolean).join('\n'))],
    files: [await cardFile(r)],
  });
}

module.exports = { commands, handle, migrateIdNumbers, removeFiles, issueIdentity, startOwnerIssue };

// تقديم الهوية من الموقع (الاسم والعمر من الشخصية المقبولة)
module.exports.submitFromWeb = async (guild, userId, blood, faceBuf) => {
  const id = k(guild.id, userId), db = load(), st = db.idSettings[guild.id];
  if (!st?.reviewChannel) return 'لسه ما انحدد روم الهويات.';
  const problem = characterProblem(db, guild.id, userId);
  if (problem) return problem.replace(/\*\*|`/g, '');
  if (db.ids[id]) return 'عندك هوية موجودة أو قيد المراجعة.';
  if (!BLOODS.includes(blood)) return 'اختر فصيلة الدم.';
  if (!faceBuf?.length || !(await require('./card').prepareFace(faceBuf))) return 'ارفع صورة وجه واضحة (jpg أو png).';
  const c = db.chars[id];
  const rec = { userId, guildId: guild.id, name: c.name, age: c.age, birth: c.birth, birthplace: c.birthplace, blood, status: 'pending' };
  fs.writeFileSync(facePath(guild.id, userId), faceBuf);
  const channel = await guild.channels.fetch(st.reviewChannel);
  await channel.send({ ...REVIEW_PING, embeds: [appEmbed(rec, '**تقديم من الموقع:** البيانات مطابقة للشخصية المقبولة.')],
    files: [new AttachmentBuilder(facePath(guild.id, userId), { name: 'face.png' })], components: [reviewRow(userId)] });
  const fresh = load(); fresh.ids[id] = rec; save(fresh);
  return 'انرسل تقديم الهوية للإدارة.';
};
