// نظام البنك - بنك دريفت تايم المركزي
const crypto = require('crypto');
const {
  EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle,
  ModalBuilder, TextInputBuilder, TextInputStyle, AttachmentBuilder, SlashCommandBuilder,
  PermissionFlagsBits, ChannelType, MessageFlags,
} = require('discord.js');
const { REVIEW_PING, load, save, banner } = require('./store');

/* ===================== الإعدادات ===================== */
const COLOR = 0x808080; // رصاصي (نفس ألوان باقي الأنظمة)
const BRAND = 'Drift Time Central Bank';
const FOOTER = { text: 'DRF SYSTEM | Drift Time Central Bank' };
const LINE = '━━━━━━━━━━━━━━━━━━━━━━━━';
const EPH = MessageFlags.Ephemeral;

const MAX_TRANSFER = 100000000;  // أقصى مبلغ للتحويل الواحد (ما ينعرض للاعبين)
const PROOF_OVER = 100000;       // أي تحويل فوقه يحتاج إثبات
const PROOF_TO = '1242552175683702845'; // اللي توصله الإثباتات
const CODE_MS = 5 * 60 * 1000;   // صلاحية رمز أبشر
const PROOF_MS = 10 * 60 * 1000; // مهلة إرسال الإثبات
const MAX_LOAN = 1000000;        // أقصى مبلغ قرض
const MAX_ADMIN = 1e9;           // أقصى مبلغ إضافة/إزالة من الإدارة
const MAX_BALANCE = 1e15;        // سقف أمان للرصيد (تحت حد دقة الأرقام 9e15)
const STATEMENT_DAYS = 30;       // مدة كشف الحساب
const TX_KEEP = 1000;            // عدد العمليات المالية المحفوظة لكل حساب
const GIFT = 1000;              // هدية افتتاح حساب واحدة لكل شخصية؛ يمنع تكرار المطالبة بها

const TX_LABEL = {
  transfer_out: 'تحويل صادر', transfer_in: 'تحويل وارد', deposit: 'إيداع', withdraw: 'سحب',
  loan_in: 'إيداع قرض', admin_add: 'إضافة من الإدارة', admin_remove: 'خصم من الإدارة', zero: 'تصفير الحساب',
  gift: 'هدية من الدولة', distribute: 'توزيع مالي من الدولة', trade_buy: 'شراء أسهم', trade_sell: 'بيع أسهم',
  loan_pay: 'تسديد قرض', tax_pay: 'دفع ضرائب الدولة', state_fee: 'رسوم الدولة (مستثمر)', invest_out: 'استثمار', invest_in: 'عائد استثمار', company_income: 'إيراد شركتك (أسهم)', company_rise: 'قسمة ارتفاع سهم شركتك',
  co_res: 'شراء موارد (شركة)', co_sale: 'بيع منتجات (شركة)', crime_buy: 'مشتريات النشاط الإجرامي', company_salary: 'راتب شركة', crime_sell: 'مبيعات النشاط الإجرامي',
};
const SIGN = { transfer_out: '-', transfer_in: '+', deposit: '+', withdraw: '-', loan_in: '+', admin_add: '+', admin_remove: '-', zero: '-', gift: '+', distribute: '+', trade_buy: '-', trade_sell: '+', loan_pay: '-', tax_pay: '-', state_fee: '-', invest_out: '-', invest_in: '+', company_income: '+', company_rise: '+', co_res: '-', co_sale: '+', crime_buy: '-', crime_sell: '+', company_salary: '+' };
const LOAN_LABEL = { pending: 'قيد المراجعة', accepted: 'مقبول', rejected: 'مرفوض', cancelled: 'ملغي' };
const TAX_RATE = 0.25;                       // ضريبة الدولة: 25% من كل ربح
const TAX_GRACE = 24 * 3600 * 1000;          // مهلة دفع الضريبة قبل إيقاف الخدمات
const LOAN_MIN_MS = 10 * 60 * 1000;          // أقل مدة تسليم للقرض
const LOAN_MAX_MS = 60 * 24 * 3600 * 1000;   // أقصى مدة تسليم للقرض (60 يوم)

/* ===================== الأوامر ===================== */
const adminOnly = b => b.setDefaultMemberPermissions(PermissionFlagsBits.Administrator);
const chOpt = o => o.setName('الروم').setDescription('الروم اللي يرسل فيه (اختياري)').addChannelTypes(ChannelType.GuildText);

const commands = [
  adminOnly(new SlashCommandBuilder().setName('بنك-مركزي-دريفت-تايم')
    .setDescription('إرسال بنل البنك المركزي دريفت تايم في الروم').addChannelOption(chOpt)),
  adminOnly(new SlashCommandBuilder().setName('انشاء-حساب-بنكي')
    .setDescription('إرسال بنل إنشاء الحسابات البنكية في الروم').addChannelOption(chOpt)),
  adminOnly(new SlashCommandBuilder().setName('تحديد-روم-طلبات-القروض')
    .setDescription('تحديد الروم اللي تنرسل فيه طلبات القروض')
    .addChannelOption(o => o.setName('الروم').setDescription('روم طلبات القروض').setRequired(true).addChannelTypes(ChannelType.GuildText))),
  adminOnly(new SlashCommandBuilder().setName('ارسال-ايمبيد-تحكم-الماليه')
    .setDescription('إرسال لوحة تحكم المالية للرتبة المحددة')
    .addRoleOption(o => o.setName('الرتبة').setDescription('الرتبة اللي لها صلاحية لوحة المالية').setRequired(true))
    .addChannelOption(chOpt)),
  adminOnly(new SlashCommandBuilder().setName('تحديد-روم-لوق-البنك')
    .setDescription('تحديد روم لوق البنك (كل العمليات تنسجل فيه)')
    .addChannelOption(o => o.setName('الروم').setDescription('روم اللوق').setRequired(true).addChannelTypes(ChannelType.GuildText))),
].map(c => c.toJSON());

/* ===================== أدوات عامة ===================== */
const k = (g, u) => `${g}:${u}`;
const fmt = n => Number(n).toLocaleString('en-US');
const money = n => `${fmt(n)} ريال دريفت تايمي`;
const short = (s, n = 30) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));
const stamp = (iso, f = 'f') => `<t:${Math.floor(new Date(iso).getTime() / 1000)}:${f}>`;
const normDigits = s => String(s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
const normAr = s => String(s).replace(/[\u064B-\u065F\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase().trim();

function bankDb(db) {
  db.bank ||= {};
  db.bank.accounts ||= {}; db.bank.settings ||= {}; db.bank.loans ||= {}; db.bank.seq ||= 0; db.bank.accountClaims ||= {};
  return db.bank;
}

function parseAmount(text, max, maxMsg) {
  const s = normDigits(text).replace(/[,،٬\s]/g, '');
  if (!/^\d{1,13}$/.test(s)) return { error: 'اكتب المبلغ **بالأرقام فقط** (رقم صحيح بدون كسور).' };
  const n = Number(s);
  if (n < 1) return { error: 'المبلغ لازم يكون أكبر من صفر.' };
  if (n > max) return { error: maxMsg || `الحد الأقصى هو **${money(max)}**.` };
  return { value: n };
}

function joinFit(lines, max = 1000) {
  let out = '';
  for (const l of lines) {
    if ((out + '\n' + l).length > max) break;
    out += (out ? '\n' : '') + l;
  }
  return out || 'لا يوجد';
}

/* ===================== واجهات ===================== */
function card(desc, fields) {
  const e = new EmbedBuilder().setColor(COLOR).setAuthor({ name: BRAND }).setDescription(desc).setFooter(FOOTER).setTimestamp();
  if (fields?.length) e.addFields(fields);
  return e;
}
const errEmbed = text => card(`# __Notice__\n## تنبيه\n${LINE}\nعزيزي العميل،\n${text}\n${LINE}`);

function menuRow() {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId('bk_menu').setPlaceholder('اختر الخدمة المصرفية من القائمة')
      .addOptions(
        { label: 'طلب قرض', value: 'loan', description: `قرض حتى ${fmt(MAX_LOAN)} ريال دريفت تايمي` },
        { label: 'رصيدي (حسابي البنكي)', value: 'balance', description: 'عرض رصيدك البنكي ورقم الايبان' },
        { label: 'تحويل', value: 'transfer', description: 'تحويل لحساب آخر' },
        { label: 'رصيدي كاش', value: 'cash', description: 'شوف كم معك كاش وكم سحبت' },
        { label: 'إيداع', value: 'deposit', description: 'إيداع فلوس من الكاش إلى البنك' },
        { label: 'سحب', value: 'withdraw', description: 'سحب فلوس من البنك إلى الكاش' },
        { label: 'كشف حسابي', value: 'statement', description: `آخر ${STATEMENT_DAYS} يوم من عملياتك` },
      ),
  );
}

function panelEmbed(hasBanner) {
  const e = card([
    '# __Central Bank of Drift Time__',
    '## __بنك دريفت تايم المركزي__',
    LINE,
    '### Dear Valued Customer',
    'عزيزي العميل، يسعدنا خدمتكم في **بنك دريفت تايم المركزي**.',
    'اختر الخدمة المناسبة من القائمة بالأسفل.',
    '',
    '> ◆ **رصيدي**: عرض حسابك البنكي ورقم الايبان',
    '> ◆ **تحويل**: إلى أي حساب',
    '> ◆ **رصيدي كاش**: الكاش اللي معك وإجمالي المسحوب',
    '> ◆ **إيداع**: من الكاش إلى حسابك البنكي',
    '> ◆ **سحب**: من حسابك البنكي إلى الكاش',
    '> ◆ **كشف حسابي**: عملياتك خلال آخر 30 يوم',
    `> ◆ **طلب قرض**: حتى ${fmt(MAX_LOAN)} ريال دريفت تايمي`,
    LINE,
    '__الخدمات متاحة لأصحاب الهويات فقط__',
  ].join('\n'));
  if (hasBanner) e.setImage('attachment://banner.png');
  return e;
}

function createPanelEmbed(hasBanner) {
  const e = card([
    '# __Open Your Account__',
    '## __افتح حسابك في بنك دريفت تايم المركزي__',
    LINE,
    'عزيزي العميل، تقدر تفتح حسابك البنكي بضغطة زر.',
    'بياناتك تنأخذ **تلقائياً من هويتك**، وبيصدر لك **رقم ايبان** خاص فيك.',
    '',
    '> ◆ لازم تكون عندك **هوية** مقبولة',
    '> ◆ لا توجد هدية نقدية عند فتح الحساب',
    '> ◆ حساب واحد فقط لكل عميل',
    LINE,
    '__اضغط الزر بالأسفل لإنشاء حسابك__',
  ].join('\n'));
  if (hasBanner) e.setImage('attachment://banner.png');
  return e;
}

function finRow(roleId) {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId(`bk_fin:${roleId}`).setPlaceholder('اختر الإجراء المالي')
      .addOptions(
        { label: 'كشف حساب', value: 'stmt', description: 'كشف حساب عميل (بدون الكاش)' },
        { label: 'إضافة فلوس', value: 'add', description: 'إضافة مبلغ لحساب عميل' },
        { label: 'إزالة فلوس', value: 'rem', description: 'خصم مبلغ من حساب عميل' },
        { label: 'إيقاف خدمات', value: 'freeze', description: 'إيقاف الخدمات البنكية لعميل' },
        { label: 'فتح خدمات', value: 'unfreeze', description: 'إعادة تفعيل خدمات عميل موقوف' },
        { label: 'تصفير حساب', value: 'zero', description: 'تصفير رصيد العميل (بنك + كاش)' },
        { label: 'توزيع فلوس', value: 'distribute', description: 'توزيع مبلغ على كل الحسابات البنكية' },
      ),
  );
}

function finPanelEmbed(roleId, hasBanner) {
  const e = card([
    '# __Financial Control Panel__',
    '## __لوحة تحكم المالية__',
    LINE,
    `الصلاحية: <@&${roleId}>`,
    '',
    'ابحث عن العميل بـ **رقم الايبان** أو **رقم الهوية** أو **الاسم (ثنائي أو ثلاثي)**.',
    '',
    '> ◆ **كشف حساب**: بيانات العميل وعملياته وقروضه',
    '> ◆ **إضافة فلوس** / **إزالة فلوس**',
    '> ◆ **إيقاف خدمات** / **فتح خدمات**',
    '> ◆ **تصفير حساب**',
    '> ◆ **توزيع فلوس**: مبلغ لكل من عنده حساب بنكي',
    '',
    '__قبول ورفض القروض لهذي الرتبة فقط__',
    LINE,
    '__كل إجراء ينسجل في لوق البنك__',
  ].join('\n'));
  if (hasBanner) e.setImage('attachment://banner.png');
  return e;
}

function loanRow(loanId) {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId(`bk_loanrev:${loanId}`).setPlaceholder('اختر القرار')
      .addOptions(
        { label: 'قبول القرض', value: 'accept' },
        { label: 'رفض القرض', value: 'reject' },
        { label: 'إعادة الاختيار', value: 'reset' },
      ),
  );
}

function modal(id, title, fields) {
  const m = new ModalBuilder().setCustomId(id).setTitle(title);
  m.addComponents(...fields.map(f => {
    const t = new TextInputBuilder().setCustomId(f.id).setLabel(f.label)
      .setStyle(f.long ? TextInputStyle.Paragraph : TextInputStyle.Short)
      .setRequired(f.required !== false).setMaxLength(f.max || 100);
    if (f.min) t.setMinLength(f.min);
    if (f.placeholder) t.setPlaceholder(f.placeholder);
    return new ActionRowBuilder().addComponents(t);
  }));
  return m;
}

/* ===================== الوصول للبيانات ===================== */
const idOf = (db, g, u) => db.ids[k(g, u)];
const nameOf = (db, g, u) => idOf(db, g, u)?.name || 'بدون هوية';

/* ---- القروض والضرائب: التأخير يوقف الخدمات ---- */
const isActiveLoan = l => l.status === 'accepted' && !l.paidAt;
const loanRemaining = l => Math.max(0, l.amount - (l.paid || 0));
const loanOverdue = (l, now = Date.now()) => isActiveLoan(l) && l.dueAt && new Date(l.dueAt).getTime() < now;
const taxOverdue = (acct, now = Date.now()) => (acct.taxDue || 0) > 0 && !!acct.taxSince && now - new Date(acct.taxSince).getTime() >= TAX_GRACE;

function suspension(b, acct, now = Date.now()) {
  if (!acct) return null;
  const loans = Object.values(b.loans).filter(l => l.guildId === acct.guildId && l.userId === acct.userId && loanOverdue(l, now));
  const tax = taxOverdue(acct, now);
  return loans.length || tax ? { loans, tax } : null;
}

function suspendText(sus) {
  const parts = [];
  if (sus.loans.length) parts.push(`قرض متأخر عن موعد التسليم (${sus.loans.length})`);
  if (sus.tax) parts.push('ضرائب الدولة غير مدفوعة');
  return [
    `خدماتك **موقوفة** بسبب: ${parts.join(' + ')}.`,
    sus.loans.length ? 'سدد قرضك من **نظام أبشر** (تسديد قروضي) أو من زر الرسالة اللي وصلتك بالخاص.' : '',
    sus.tax ? 'ادفع الضرائب من **نظام المستثمرين** (دفع ضرائب الدولة).' : '',
    'وبعد السداد تنفتح خدماتك تلقائياً.',
  ].filter(Boolean).join('\n');
}

function parseDuration(text) {
  const t = normAr(normDigits(String(text))).replace(/\s+/g, ' ');
  const dual = { 'يومين': [2, 'يوم'], 'ساعتين': [2, 'ساع'], 'اسبوعين': [2, 'اسبوع'], 'دقيقتين': [2, 'دق'] };
  let n, unit;
  const m = t.match(/^(\d+(?:[.,]\d+)?)\s*(\D*)$/);
  if (m) { n = parseFloat(m[1].replace(',', '.')); unit = m[2].trim() || 'يوم'; }
  else if (dual[t]) [n, unit] = dual[t];
  else return { error: 'اكتب مدة التسليم بصيغة مثل: `3 أيام` أو `12 ساعة` أو `90 دقيقة`.' };
  const UNITS = [[/^(دق|min|m$)/, 60e3, 'دقيقة'], [/^(ساع|س$|h)/, 3600e3, 'ساعة'], [/^(يوم|ايام|d)/, 86400e3, 'يوم'], [/^(اسبوع|اسابيع|w)/, 604800e3, 'أسبوع']];
  const u = UNITS.find(([re]) => re.test(unit));
  if (!u || !(n > 0)) return { error: 'اكتب مدة التسليم بصيغة مثل: `3 أيام` أو `12 ساعة` أو `90 دقيقة`.' };
  const ms = Math.round(n * u[1]);
  if (ms < LOAN_MIN_MS) return { error: 'أقل مدة تسليم **10 دقايق**.' };
  if (ms > LOAN_MAX_MS) return { error: 'أقصى مدة تسليم **60 يوم**.' };
  return { ms, text: `${Number.isInteger(n) ? n : n.toFixed(1)} ${u[2]}` };
}

// بوابة خفيفة: هوية مقبولة + حساب فقط (للسداد ودفع الضرائب حتى لو الخدمات موقوفة)
function liteGate(db, g, u) {
  const idr = idOf(db, g, u);
  if (!idr || idr.status !== 'accepted') return { error: 'لازم تكون عندك هوية مقبولة.' };
  const b = bankDb(db);
  const acct = b.accounts[k(g, u)];
  if (!acct) return { error: 'ما عندك **حساب بنكي**.' };
  return { b, acct, idr };
}

// بوابة الاستخدام: هوية مقبولة + حساب + غير موقوف
function gate(db, g, u, { needAccount = true } = {}) {
  const idr = idOf(db, g, u);
  if (!idr) return { error: 'الخدمات المصرفية **لأصحاب الهويات فقط**.\nسوّ هوية أول من **نظام أبشر** ثم ارجع لنا.' };
  if (idr.status !== 'accepted') return { error: 'هويتك **قيد المراجعة**. انتظر قبولها لتستخدم الخدمات المصرفية.' };
  const b = bankDb(db);
  const acct = b.accounts[k(g, u)];
  if (needAccount) {
    if (!acct) return { error: 'ما عندك **حساب بنكي** بعد.\nافتح حسابك من لوحة **إنشاء حساب بنكي**.' };
    if (acct.frozen) return { error: `خدماتك المصرفية **موقوفة** حالياً.\n**السبب:** ${acct.frozen.reason}\nللاستفسار تواصل مع إدارة المالية.` };
    const sus = suspension(b, acct);
    if (sus) return { error: suspendText(sus), suspended: sus };
  }
  return { b, acct, idr };
}

function pushTx(acct, tx) {
  acct.tx.push({ ...tx, at: new Date().toISOString(), bal: acct.balance });
  if (acct.tx.length > TX_KEEP) acct.tx.splice(0, acct.tx.length - TX_KEEP);
}

function genIban(b) {
  const used = new Set(Object.values(b.accounts).map(a => a.iban));
  if (used.size >= 9000) throw new Error('انتهت أرقام الايبان المتاحة');
  let n;
  do { n = String(crypto.randomInt(1000, 10000)); } while (used.has(n));
  return n;
}
const genRef = () => String(crypto.randomInt(10000000, 100000000));

// البحث عن حساب: ايبان (4 أرقام) / رقم هوية (6 أرقام) / اسم ثنائي أو ثلاثي / منشن أو ايدي
function findAccounts(db, g, query) {
  const b = bankDb(db);
  const q = normDigits(query).trim();
  if (!q) return [];
  const accts = Object.values(b.accounts).filter(a => a.guildId === g);
  const m = q.match(/^<@!?(\d{17,20})>$/) || q.match(/^(\d{17,20})$/);
  if (m) return accts.filter(a => a.userId === m[1]);
  if (/^\d{4}$/.test(q)) return accts.filter(a => a.iban === q);
  if (/^\d{6}$/.test(q)) {
    const ids = Object.values(db.ids).filter(r => r.guildId === g && String(r.idNumber) === q);
    return accts.filter(a => ids.some(r => r.userId === a.userId));
  }
  const qw = normAr(q).split(/\s+/).filter(Boolean);
  if (qw.length < 2) return [];
  return accts.filter(a => {
    const r = idOf(db, g, a.userId);
    if (!r) return false;
    const nw = normAr(r.name).split(/\s+/);
    return qw.length <= nw.length && qw.every((w, i) => nw[i] === w);
  });
}

function pickOne(db, g, query) {
  const f = findAccounts(db, g, query);
  if (!f.length) return { error: 'ما لقيت حساب بهذي البيانات.\nاكتب **ايبان** (4 أرقام) أو **رقم هوية** (6 أرقام) أو **الاسم ثنائي/ثلاثي**.' };
  if (f.length > 1) {
    const list = f.slice(0, 5).map(a => `> \`${a.iban}\` - ${nameOf(db, g, a.userId)}`).join('\n');
    return { error: `لقيت **${f.length}** حسابات بهذا الاسم، حدد بالايبان أو رقم الهوية:\n${list}` };
  }
  return { acct: f[0], idr: idOf(db, g, f[0].userId) };
}

/* ===================== العمليات (متزامنة = ما يضيع شي بالتزامن) ===================== */
function opCreate(g, u) {
  const db = load();
  const gt = gate(db, g, u, { needAccount: false });
  if (gt.error) return gt;
  if (gt.acct) return { error: `عندك حساب بنكي بالفعل، رقم الايبان: \`${gt.acct.iban}\`.` };
  const claimKey = k(g, u);
  const initialGift = gt.b.accountClaims[claimKey] ? 0 : GIFT;
  gt.b.accountClaims[claimKey] = true;
  const acct = {
    userId: u, guildId: g, iban: genIban(gt.b), balance: initialGift, cash: 0,
    totalWithdrawn: 0, totalDeposited: 0, createdAt: new Date().toISOString(), tx: [],
  };
  gt.b.accounts[k(g, u)] = acct;
  if (initialGift > 0) pushTx(acct, { type: 'gift', amount: initialGift, ref: genRef(), note: 'هدية من الدولة' });
  save(db);
  return { acct, idr: gt.idr };
}

function opTransfer(g, u, iban, amount, dry = false) { // dry: فحص فقط بدون خصم
  const db = load();
  const gt = gate(db, g, u);
  if (gt.error) return gt;
  if (!/^\d{4}$/.test(iban)) return { error: 'رقم الايبان لازم يكون **4 أرقام**.' };
  const from = gt.acct;
  const to = Object.values(gt.b.accounts).find(a => a.guildId === g && a.iban === iban);
  if (!to) return { error: 'ما لقيت حساب بهذا الايبان. تأكد من الرقم.' };
  if (to.userId === u) return { error: 'ما تقدر تحول لحسابك نفسه.' };
  const toId = idOf(db, g, to.userId);
  if (!toId || toId.status !== 'accepted') return { error: 'حساب المستلم **غير متاح** حالياً.' };
  if (to.frozen) return { error: 'حساب المستلم **موقوف** حالياً، ما نقدر نكمل التحويل.' };
  if (from.balance < amount) return { error: `رصيدك **غير كافي**.\nرصيدك الحالي: **${money(from.balance)}**.\nملاحظة: الكاش ما ينحول، أودعه بحسابك أول.` };
  if (to.balance + amount > MAX_BALANCE) return { error: 'ما نقدر نكمل التحويل لهذا الحساب.' };
  if (dry) return { amount, to, toId };
  const ref = genRef();
  from.balance -= amount; to.balance += amount;
  pushTx(from, { type: 'transfer_out', amount, ref, peer: { iban: to.iban, name: toId.name } });
  pushTx(to, { type: 'transfer_in', amount, ref, peer: { iban: from.iban, name: gt.idr.name } });
  save(db);
  return { ref, amount, from, to, fromId: gt.idr, toId };
}

function opCash(g, u, kind, amount) {
  const db = load();
  const gt = gate(db, g, u);
  if (gt.error) return gt;
  const a = gt.acct;
  if (kind === 'deposit') {
    if (a.cash < amount) return { error: `الكاش اللي معك **ما يكفي**.\nكاشك الحالي: **${money(a.cash)}**.` };
    if (a.balance + amount > MAX_BALANCE) return { error: 'ما نقدر نكمل الإيداع.' };
    a.cash -= amount; a.balance += amount; a.totalDeposited = (a.totalDeposited || 0) + amount;
    pushTx(a, { type: 'deposit', amount, ref: genRef() });
  } else {
    if (a.balance < amount) return { error: `رصيدك البنكي **غير كافي**.\nرصيدك الحالي: **${money(a.balance)}**.` };
    if (a.cash + amount > MAX_BALANCE) return { error: 'ما نقدر نكمل السحب.' };
    a.balance -= amount; a.cash += amount; a.totalWithdrawn = (a.totalWithdrawn || 0) + amount;
    pushTx(a, { type: 'withdraw', amount, ref: genRef() });
  }
  save(db);
  return { acct: a, idr: gt.idr, ref: a.tx[a.tx.length - 1].ref };
}

function opLoanRequest(g, u, data) {
  const db = load();
  const gt = gate(db, g, u);
  if (gt.error) return gt;
  const st = gt.b.settings[g];
  if (!st?.loanChannel) return { error: 'لسه ما انحدد روم طلبات القروض. كلم الإدارة.' };
  const existing = Object.values(gt.b.loans).find(l => l.guildId === g && l.userId === u && (l.status === 'pending' || (l.status === 'accepted' && !l.paidAt && loanRemaining(l) > 0)));
  if (existing) return { error: existing.status === 'pending' ? `عندك طلب قرض **قيد المراجعة** (رقم ${existing.id}). انتظر رد الإدارة.` : `عندك قرض قائم رقم **${existing.id}**. سدده بالكامل قبل طلب قرض جديد.` };
  const id = String(++gt.b.seq);
  const loan = { id, guildId: g, userId: u, name: gt.idr.name, amount: data.amount, reason: data.reason, job: data.job, duration: data.duration, durationText: data.durationText, status: 'pending', at: new Date().toISOString() };
  gt.b.loans[id] = loan;
  save(db);
  return { loan, acct: gt.acct, idr: gt.idr, channelId: st.loanChannel };
}

function opLoanDecide(g, loanId, accept, reviewerId) {
  const db = load();
  const b = bankDb(db);
  const loan = b.loans[loanId];
  if (!loan || loan.guildId !== g || loan.status !== 'pending') return { ended: true };
  const acct = b.accounts[k(g, loan.userId)];
  if (accept) {
    const idr = idOf(db, g, loan.userId);
    if (!acct) return { error: 'العميل ما عنده حساب بنكي، ما تقدر تقبل القرض. ارفضه.' };
    if (!idr || idr.status !== 'accepted') return { error: 'العميل ما عنده هوية صالحة حالياً. ارفض الطلب.' };
    if (acct.frozen) return { error: 'حساب العميل **موقوف** حالياً. افتح خدماته أول أو ارفض الطلب.' };
    if (suspension(b, acct)) return { error: 'خدمات العميل **موقوفة** (قرض متأخر أو ضرائب). ارفض الطلب أو انتظر سداده.' };
    const existing = Object.values(b.loans).find(l => l.guildId === g && l.userId === loan.userId && l.id !== loan.id && (l.status === 'pending' || (l.status === 'accepted' && !l.paidAt && loanRemaining(l) > 0)));
    if (existing) return { error: 'لا يمكن قبول قرض جديد قبل إغلاق الطلب أو القرض السابق.' };
    if (acct.balance + loan.amount > MAX_BALANCE) return { error: 'ما نقدر نودع هذا المبلغ.' };
    acct.balance += loan.amount;
    pushTx(acct, { type: 'loan_in', amount: loan.amount, ref: `L${loan.id}` });
    loan.status = 'accepted';
    loan.acceptedAt = new Date().toISOString();
    if (loan.duration) loan.dueAt = new Date(Date.now() + loan.duration).toISOString();
  } else {
    loan.status = 'rejected';
  }
  loan.decidedBy = reviewerId; loan.decidedAt = new Date().toISOString();
  save(db);
  return { loan, acct };
}

function opRepayLoan(g, u, loanId) {
  const db = load();
  const gt = liteGate(db, g, u);
  if (gt.error) return gt;
  if (gt.acct.frozen) return { error: `حسابك موقوف من الإدارة حالياً (${gt.acct.frozen.reason}). تواصل مع إدارة المالية.` };
  const loan = gt.b.loans[loanId];
  if (!loan || loan.guildId !== g || loan.userId !== u || !isActiveLoan(loan)) return { error: 'هذا القرض غير موجود أو مسدد بالفعل.' };
  const remaining = loanRemaining(loan);
  const pay = Math.min(remaining, gt.acct.balance);
  if (pay < 1) return { error: `رصيدك البنكي **غير كافي** للتسديد.\nالمتبقي من القرض: **${money(remaining)}**\nرصيدك الحالي: **${money(gt.acct.balance)}**.` };
  const wasSus = !!suspension(gt.b, gt.acct);
  gt.acct.balance -= pay;
  loan.paid = (loan.paid || 0) + pay;
  pushTx(gt.acct, { type: 'loan_pay', amount: pay, ref: `L${loan.id}` });
  if (loanRemaining(loan) <= 0) loan.paidAt = new Date().toISOString();
  const reopened = wasSus && !suspension(gt.b, gt.acct);
  save(db);
  return { loan, acct: gt.acct, idr: gt.idr, pay, remaining: loanRemaining(loan), reopened };
}

// تسجيل ضريبة على ربح (25%) - تنحسب على الحساب وتنتظر الدفع خلال 24 ساعة
function addTax(acct, profit) {
  const tax = Math.round(profit * TAX_RATE);
  if (tax < 1) return 0;
  acct.taxDue = (acct.taxDue || 0) + tax;
  if (!acct.taxSince) acct.taxSince = new Date().toISOString();
  return tax;
}

// ضريبة مبلغ ثابت (مثل ضرائب الشركات الكبيرة) تنضاف للضرائب المستحقة وتنطبق عليها مهلة اليوم
function addTaxFlat(acct, amount) {
  acct.taxDue = (acct.taxDue || 0) + amount;
  if (!acct.taxSince) acct.taxSince = new Date().toISOString();
}

function opPayTax(g, u) {
  const db = load();
  const gt = liteGate(db, g, u);
  if (gt.error) return gt;
  if (gt.acct.frozen) return { error: `حسابك موقوف من الإدارة حالياً (${gt.acct.frozen.reason}). تواصل مع إدارة المالية.` };
  const due = gt.acct.taxDue || 0;
  if (due < 1) return { error: 'ما عليك ضرائب مستحقة.' };
  const pay = Math.min(due, gt.acct.balance);
  if (pay < 1) return { error: `رصيدك البنكي **غير كافي**.\nالضرائب المستحقة: **${money(due)}**\nرصيدك الحالي: **${money(gt.acct.balance)}**.` };
  const wasSus = !!suspension(gt.b, gt.acct);
  gt.acct.balance -= pay;
  gt.acct.taxDue = due - pay;
  pushTx(gt.acct, { type: 'tax_pay', amount: pay, ref: genRef() });
  if (gt.acct.taxDue <= 0) { gt.acct.taxDue = 0; gt.acct.taxSince = null; gt.acct.taxNotified = false; }
  gt.b.treasury = (gt.b.treasury || 0) + pay;
  const reopened = wasSus && !suspension(gt.b, gt.acct);
  save(db);
  return { acct: gt.acct, idr: gt.idr, pay, remaining: gt.acct.taxDue, reopened };
}

const loansOf = (db, g, u) => Object.values(bankDb(db).loans)
  .filter(l => l.guildId === g && l.userId === u && ['accepted', 'pending'].includes(l.status))
  .sort((a, b) => new Date(b.at) - new Date(a.at));

// يستخدمه نظام حذف الشخصية: يقفل الحساب البنكي ويلغي القروض المعلقة
function closeAccountSync(db, guildId, userId) {
  const b = bankDb(db);
  for (const l of Object.values(b.loans)) {
    if (l.guildId === guildId && l.userId === userId && l.status === 'pending') l.status = 'cancelled';
  }
  const acct = b.accounts[k(guildId, userId)];
  if (!acct) return null;
  delete b.accounts[k(guildId, userId)];
  return acct;
}

/* ===================== اللوق ===================== */
function logEmbed(title, fields) {
  return new EmbedBuilder().setColor(COLOR).setAuthor({ name: `${BRAND} | Log` })
    .setTitle(title).addFields(fields).setFooter(FOOTER).setTimestamp();
}
async function blog(guild, title, fields) {
  try {
    const st = bankDb(load()).settings[guild.id];
    if (!st?.logChannel) return;
    const ch = await guild.channels.fetch(st.logChannel).catch(() => null);
    if (ch) await ch.send({ embeds: [logEmbed(title, fields)] });
  } catch (e) { console.error('فشل لوق البنك:', e.message); }
}
const who = (db, g, u) => ({ name: 'العميل', value: `<@${u}>\n${nameOf(db, g, u)}`, inline: true });
const ibanF = a => ({ name: 'الايبان', value: `\`${a.iban}\``, inline: true });

async function dmUser(client, userId, embed) {
  try { const u = await client.users.fetch(userId); await u.send({ embeds: [embed] }); } catch { /* الخاص مقفل */ }
}

async function respond(i, embed) {
  const p = { embeds: [embed] };
  if (i.deferred || i.replied) return i.editReply(p);
  return i.reply({ ...p, flags: EPH });
}

/* ===================== رسائل العميل ===================== */
function createdEmbed(acct, idr) {
  return card([
    '# __Account Opened__',
    '## __تم إنشاء حسابك البنكي__',
    LINE,
    `عزيزي العميل **${idr.name}**،`,
    'تم إنشاء حسابك البنكي في **بنك دريفت تايم المركزي** بنجاح، ونرحب بكم بين عملائنا الكرام.',
    '',
    `رقم الايبان الخاص بكم: \`${acct.iban}\``,
    'تم إنشاء حسابكم البنكي بنجاح دون رصيد افتتاحي مجاني.',
    LINE,
    'نتشرف بخدمتكم دائماً.',
    '__إدارة بنك دريفت تايم المركزي__',
  ].join('\n'), [
    { name: 'الاسم', value: idr.name, inline: true },
    { name: 'رقم الهوية', value: `\`${idr.idNumber}\``, inline: true },
    { name: 'الايبان', value: `\`${acct.iban}\``, inline: true },
    { name: 'الرصيد الافتتاحي', value: money(acct.balance) },
  ]);
}

function balanceEmbed(acct, idr) {
  return card([
    '# __Account Balance__',
    '## __رصيد حسابك البنكي__',
    LINE,
    `عزيزي العميل **${idr.name}**،`,
    `رصيدك البنكي الحالي هو **${money(acct.balance)}**.`,
    LINE,
    'نشكركم على ثقتكم ببنك دريفت تايم المركزي.',
  ].join('\n'), [
    { name: 'رقم الايبان', value: `\`${acct.iban}\``, inline: true },
    { name: 'رقم الهوية', value: `\`${idr.idNumber}\``, inline: true },
    { name: 'حالة الحساب', value: 'نشط', inline: true },
    { name: 'تاريخ فتح الحساب', value: stamp(acct.createdAt) },
  ]);
}

function cashEmbed(acct, idr) {
  const lastW = [...acct.tx].reverse().find(t => t.type === 'withdraw');
  return card([
    '# __Cash Wallet__',
    '## __رصيدك الكاش__',
    LINE,
    `عزيزي العميل **${idr.name}**،`,
    `الكاش اللي معك الحين هو **${money(acct.cash)}**.`,
    'تنبيه: الكاش **ما ينحول** مباشرة، أودعه بحسابك البنكي أول.',
    LINE,
  ].join('\n'), [
    { name: 'الكاش الحالي', value: money(acct.cash), inline: true },
    { name: 'إجمالي ما تم سحبه', value: money(acct.totalWithdrawn || 0), inline: true },
    { name: 'إجمالي ما تم إيداعه', value: money(acct.totalDeposited || 0), inline: true },
    { name: 'آخر سحب', value: lastW ? `${money(lastW.amount)} | ${stamp(lastW.at)}` : 'لا يوجد' },
  ]);
}

function txLine(t) {
  const peer = t.peer ? ` | ${short(t.peer.name, 18)} (${t.peer.iban})` : '';
  return `${SIGN[t.type] || ''}${fmt(t.amount)} | ${TX_LABEL[t.type] || t.type}${peer} | ${stamp(t.at)}`;
}

function loanLabel(l) {
  if (l.status === 'accepted') return l.paidAt ? 'مسدد' : loanOverdue(l) ? 'متأخر' : 'نشط';
  return LOAN_LABEL[l.status];
}

function userLoans(db, acct) {
  return Object.values(bankDb(db).loans)
    .filter(l => l.guildId === acct.guildId && l.userId === acct.userId)
    .sort((a, b) => new Date(b.at) - new Date(a.at));
}

function customerStatement(db, acct, idr) {
  const now = Date.now();
  const from = now - STATEMENT_DAYS * 864e5;
  const inP = acct.tx.filter(t => new Date(t.at).getTime() >= from);
  let inn = 0, out = 0;
  for (const t of inP) (SIGN[t.type] === '+' ? (inn += t.amount) : (out += t.amount));
  const last = type => [...acct.tx].reverse().find(t => t.type === type);
  const one = t => (t ? txLine(t) : 'لا يوجد');
  const loan = userLoans(db, acct)[0];
  return card([
    '# __Account Statement__',
    '## __كشف حسابك البنكي__',
    LINE,
    `عزيزي العميل **${idr.name}**، هذا كشف حسابك للفترة من <t:${Math.floor(from / 1000)}:d> إلى <t:${Math.floor(now / 1000)}:d>.`,
    LINE,
  ].join('\n'), [
    { name: 'الايبان', value: `\`${acct.iban}\``, inline: true },
    { name: 'الرصيد الحالي', value: money(acct.balance), inline: true },
    { name: 'عدد العمليات بالفترة', value: String(inP.length), inline: true },
    { name: 'إجمالي الوارد', value: money(inn), inline: true },
    { name: 'إجمالي الصادر', value: money(out), inline: true },
    { name: '\u200b', value: '\u200b', inline: true },
    { name: 'آخر تحويل صادر', value: one(last('transfer_out')) },
    { name: 'آخر تحويل وارد', value: one(last('transfer_in')) },
    { name: 'آخر إيداع', value: one(last('deposit')) },
    { name: 'آخر سحب', value: one(last('withdraw')) },
    { name: 'آخر قرض', value: loan ? `${money(loan.amount)} | ${loanLabel(loan)} | ${stamp(loan.at)}` : 'لا يوجد' },
    { name: `آخر العمليات (آخر ${STATEMENT_DAYS} يوم)`, value: joinFit(inP.slice(-8).reverse().map(txLine)) },
  ]);
}

// كشف الإدارة: بدون الكاش
function staffStatement(db, acct, idr) {
  const loans = userLoans(db, acct);
  const total = loans.filter(l => l.status === 'accepted').reduce((s, l) => s + l.amount, 0);
  return card([
    '# __Customer Statement__',
    '## __كشف حساب عميل__',
    LINE,
  ].join('\n'), [
    { name: 'العميل', value: `<@${acct.userId}>`, inline: true },
    { name: 'الاسم', value: idr?.name || 'بدون هوية', inline: true },
    { name: 'رقم الهوية', value: idr ? `\`${idr.idNumber}\`` : '-', inline: true },
    { name: 'الايبان', value: `\`${acct.iban}\``, inline: true },
    { name: 'الرصيد البنكي', value: money(acct.balance), inline: true },
    { name: 'حالة الحساب', value: acct.frozen ? `موقوف: ${short(acct.frozen.reason, 80)}` : 'نشط', inline: true },
    { name: 'تاريخ فتح الحساب', value: stamp(acct.createdAt) },
    { name: `القروض (${loans.length}) | المقبول: ${money(total)}`, value: joinFit(loans.slice(0, 6).map(l => `#${l.id} | ${money(l.amount)} | ${LOAN_LABEL[l.status]} | ${short(l.job, 20)} | ${stamp(l.at, 'd')}`)) },
    { name: 'آخر العمليات', value: joinFit([...acct.tx].reverse().slice(0, 8).map(txLine)) },
  ]);
}

function loanEmbed(loan, idr, acct, statusText) {
  const e = new EmbedBuilder().setColor(COLOR).setAuthor({ name: BRAND })
    .setTitle(`طلب قرض رقم ${loan.id}`)
    .addFields(
      { name: 'العميل', value: `<@${loan.userId}>`, inline: true },
      { name: 'الاسم', value: loan.name, inline: true },
      { name: 'رقم الهوية', value: idr ? `\`${idr.idNumber}\`` : '-', inline: true },
      { name: 'الايبان', value: acct ? `\`${acct.iban}\`` : '-', inline: true },
      { name: 'المبلغ المطلوب', value: money(loan.amount), inline: true },
      { name: 'الوظيفة', value: loan.job, inline: true },
      { name: 'مدة التسليم', value: loan.durationText || 'غير محددة', inline: true },
      ...(loan.dueAt ? [{ name: 'آخر موعد للسداد', value: stamp(loan.dueAt), inline: true }] : []),
      { name: 'سبب القرض', value: loan.reason },
    ).setFooter(FOOTER).setTimestamp();
  if (statusText) e.setDescription(statusText);
  return e;
}

/* ===================== التفاعلات ===================== */
const canFin = (member, roleId) => member.permissions.has(PermissionFlagsBits.Administrator) || member.roles.cache.has(roleId);
// القروض: ما أحد يقبلها أو يرفضها إلا رتبة المالية (اللي انحددت بلوحة تحكم المالية)، حتى الأدمن
const canLoan = (member, st) => !!st?.financeRole && member.roles.cache.has(st.financeRole);

async function sendPanel(i, build, components) {
  const ch = i.options.getChannel('الروم') || i.channel;
  const bn = banner('banner-bank.png');
  try {
    await ch.send({ embeds: [build(!!bn)], components, files: bn ? [new AttachmentBuilder(bn, { name: 'banner.png' })] : [] });
  } catch (e) {
    console.error('فشل إرسال البنل:', e.message);
    return i.reply({ content: 'ما قدرت أرسل في هذا الروم (تأكد من صلاحيات البوت).', flags: EPH });
  }
  return i.reply({ content: `تم إرسال البنل في ${ch}`, flags: EPH });
}

async function handleCommand(i) {
  const g = i.guild;
  switch (i.commandName) {
    case 'بنك-مركزي-دريفت-تايم':
      await sendPanel(i, panelEmbed, [menuRow()]); return true;
    case 'انشاء-حساب-بنكي':
      await sendPanel(i, createPanelEmbed, [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('bk_create').setLabel('إنشاء حساب بنكي').setStyle(ButtonStyle.Secondary))]);
      return true;
    case 'ارسال-ايمبيد-تحكم-الماليه': {
      const role = i.options.getRole('الرتبة');
      const db = load(); const b = bankDb(db);
      b.settings[g.id] = { ...b.settings[g.id], financeRole: role.id }; save(db); // رتبة المالية = الوحيدة اللي تتحكم بالقروض
      await sendPanel(i, hb => finPanelEmbed(role.id, hb), [finRow(role.id)]); return true;
    }
    case 'تحديد-روم-طلبات-القروض': {
      const ch = i.options.getChannel('الروم');
      const db = load(); const b = bankDb(db);
      b.settings[g.id] = { ...b.settings[g.id], loanChannel: ch.id }; save(db);
      await i.reply({ content: `تم تحديد ${ch} كروم طلبات القروض.`, flags: EPH }); return true;
    }
    case 'تحديد-روم-لوق-البنك': {
      const ch = i.options.getChannel('الروم');
      const db = load(); const b = bankDb(db);
      b.settings[g.id] = { ...b.settings[g.id], logChannel: ch.id }; save(db);
      await i.reply({ content: `تم تحديد ${ch} كروم لوق البنك.`, flags: EPH }); return true;
    }
    default: return false;
  }
}

/* ---- زر إنشاء الحساب ---- */
async function handleCreate(i, client) {
  await i.deferReply({ flags: EPH });
  const g = i.guild, u = i.user;
  const r = opCreate(g.id, u.id);
  if (r.error) { await respond(i, errEmbed(r.error)); return; }
  const e = createdEmbed(r.acct, r.idr);
  await i.editReply({ embeds: [e] });
  await dmUser(client, u.id, e);
  await blog(g, 'إنشاء حساب بنكي', [who(load(), g.id, u.id), ibanF(r.acct), { name: 'رقم الهوية', value: `\`${r.idr.idNumber}\``, inline: true }]);
}

/* ---- قائمة العميل ---- */
async function handleMenu(i, client) {
  const g = i.guild, u = i.user, choice = i.values[0];
  const resetMenu = () => i.message.edit({ components: [menuRow()] }).catch(() => {});
  const db = load();
  const gt = gate(db, g.id, u.id);
  if (gt.error) { resetMenu(); await i.reply({ embeds: [errEmbed(gt.error)], flags: EPH }); return; }

  if (choice === 'transfer') {
    resetMenu();
    return i.showModal(modal('bk_tr', 'تحويل بنكي', [
      { id: 'iban', label: 'رقم ايبان المستلم', min: 4, max: 10, placeholder: 'مثال: 1234' },
      { id: 'amount', label: 'المبلغ', max: 15, placeholder: 'مثال: 5000' },
    ]));
  }
  if (choice === 'deposit') {
    resetMenu();
    return i.showModal(modal('bk_dep', 'إيداع من الكاش للبنك', [
      { id: 'amount', label: 'المبلغ المراد إيداعه', max: 15, placeholder: `كاشك الحالي: ${fmt(gt.acct.cash)}` },
    ]));
  }
  if (choice === 'withdraw') {
    resetMenu();
    return i.showModal(modal('bk_wd', 'سحب من البنك إلى الكاش', [
      { id: 'amount', label: 'المبلغ المراد سحبه', max: 15, placeholder: `رصيدك الحالي: ${fmt(gt.acct.balance)}` },
    ]));
  }
  if (choice === 'loan') {
    const st = gt.b.settings[g.id];
    const pending = Object.values(gt.b.loans).find(l => l.guildId === g.id && l.userId === u.id && l.status === 'pending');
    if (!st?.loanChannel) { resetMenu(); return i.reply({ embeds: [errEmbed('لسه ما انحدد روم طلبات القروض. كلم الإدارة.')], flags: EPH }); }
    if (pending) { resetMenu(); return i.reply({ embeds: [errEmbed(`عندك طلب قرض **قيد المراجعة** (رقم ${pending.id}). انتظر رد الإدارة.`)], flags: EPH }); }
    resetMenu();
    return i.showModal(modal('bk_loan', 'طلب قرض', [
      { id: 'amount', label: `المبلغ المطلوب (الحد الأقصى ${fmt(MAX_LOAN)})`, max: 15 },
      { id: 'reason', label: 'سبب طلب القرض', long: true, min: 5, max: 400 },
      { id: 'job', label: 'وش تشتغل؟', max: 60 },
      { id: 'duration', label: 'مدة التسليم (مثال: 3 أيام / 12 ساعة)', max: 30, placeholder: '3 أيام' },
    ]));
  }

  // الخيارات اللي بدون مودل
  await i.deferReply({ flags: EPH });
  resetMenu();
  if (choice === 'balance') {
    const e = balanceEmbed(gt.acct, gt.idr);
    await i.editReply({ embeds: [e] });
    await dmUser(client, u.id, e);
    await blog(g, 'عرض الحساب البنكي', [who(db, g.id, u.id), ibanF(gt.acct), { name: 'الرصيد', value: money(gt.acct.balance), inline: true }]);
  } else if (choice === 'cash') {
    await i.editReply({ embeds: [cashEmbed(gt.acct, gt.idr)] });
    // عرض الكاش خاص بصاحبه: ما ينسجل في اللوق
  } else if (choice === 'statement') {
    await i.editReply({ embeds: [customerStatement(db, gt.acct, gt.idr)] });
    await blog(g, 'عرض كشف الحساب', [who(db, g.id, u.id), ibanF(gt.acct)]);
  }
}

/* ===================== تحقق أبشر وإثبات التحويل ===================== */
const pendingTr = new Map(); // userId -> التحويل المعلّق (يروح لو أعيد تشغيل البوت، وما ينخصم شي)

async function sendCode(i, data) {
  const code = String(crypto.randomInt(100000, 1000000));
  try {
    await (await i.client.users.fetch(i.user.id)).send({ embeds: [card(['# __Absher__', '## __رمز التحقق من أبشر__', LINE,
      `رمزك: **${code}**`, `لتحويل **${money(data.amount)}** إلى **${data.name}**.`, 'صالح 5 دقائق. لا تعطيه أحد.', LINE].join('\n'))] });
  } catch { return respond(i, errEmbed('ما قدرنا نرسل لك الرمز. **افتح الخاص** وحاول مرة ثانية.')); }
  pendingTr.set(i.user.id, { ...data, code, tries: 0, step: 'code', expires: Date.now() + CODE_MS });
  return i.editReply({
    embeds: [card(['# __Absher__', '## __وصلك رمز من أبشر__', LINE, 'وصلك رمز من **أبشر** بالخاص. اضغط الزر وحطه.', LINE].join('\n'))],
    components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('bk_trcode').setLabel('إدخال الرمز').setStyle(ButtonStyle.Secondary))],
  });
}

async function handleCode(i, client) {
  const u = i.user.id; const p = pendingTr.get(u);
  if (!p || p.step !== 'code' || Date.now() > p.expires) { pendingTr.delete(u); return respond(i, errEmbed('الرمز منتهي. ابدأ التحويل من جديد.')); }
  if (normDigits(i.fields.getTextInputValue('code')).replace(/\s/g, '') !== p.code) {
    if (++p.tries >= 3) { pendingTr.delete(u); return respond(i, errEmbed('الرمز غلط 3 مرات، انلغى التحويل.')); }
    return respond(i, errEmbed(`الرمز **غلط**. باقي لك ${3 - p.tries} محاولات.`));
  }
  if (p.amount <= PROOF_OVER) {
    pendingTr.delete(u);
    const r = opTransfer(p.g, u, p.iban, p.amount);
    if (r.error) return respond(i, errEmbed(r.error));
    const sender = await finishTransfer(client, client.guilds.cache.get(p.g), u, r);
    return respond(i, sender);
  }
  const ask = card(['# __Proof Required__', '## __يرجى إرسال إثبات__', LINE,
    `تحويلك **${money(p.amount)}** يحتاج إثبات.`, 'أرسل الإثبات هنا برسالة وحدة (صورة أو كتابة) خلال 10 دقائق.', 'اكتب **الغاء** لإلغاء التحويل.', LINE].join('\n'));
  try { await (await client.users.fetch(u)).send({ embeds: [ask] }); }
  catch { pendingTr.delete(u); return respond(i, errEmbed('ما قدرنا نراسلك بالخاص. افتحه وابدأ من جديد.')); }
  p.step = 'proof'; p.expires = Date.now() + PROOF_MS;
  return respond(i, card(['# __Proof Required__', '## __يرجى إرسال إثبات__', LINE, 'تم التحقق. روح **الخاص** وأرسل الإثبات عشان يكتمل التحويل.', LINE].join('\n')));
}

async function onProof(message, client) {
  if (message.author.bot || message.guild) return;
  const u = message.author.id; const p = pendingTr.get(u);
  if (!p || p.step !== 'proof' || p.busy) return;
  const text = String(message.content || '').trim();
  if (text.startsWith('-')) return; // أوامر البوت ما تنحسب إثبات
  const reply = e => message.channel.send({ embeds: [e] }).catch(() => {});
  if (Date.now() > p.expires) { pendingTr.delete(u); return reply(errEmbed('انتهت مهلة الإثبات. ابدأ التحويل من جديد.')); }
  if (/^[إا]لغاء$/.test(text)) { pendingTr.delete(u); return reply(errEmbed('تم إلغاء التحويل وما انخصم شي.')); }
  const files = [...message.attachments.values()].map(a => ({ attachment: a.url, name: a.name }));
  if (!text && !files.length) return;
  p.busy = true;
  const check = opTransfer(p.g, u, p.iban, p.amount, true);
  if (check.error) { pendingTr.delete(u); return reply(errEmbed(check.error)); }
  try {
    await (await client.users.fetch(PROOF_TO)).send({ embeds: [card(['# __Transfer Proof__', '## __إثبات تحويل__', LINE,
      `**المرسل:** <@${u}>`, `**المستلم:** ${check.toId.name} (ايبان \`${p.iban}\`)`, `**المبلغ:** ${money(p.amount)}`, `**الإثبات:** ${text.slice(0, 1500) || 'مرفق'}`, LINE].join('\n'))], files });
  } catch (e) {
    console.error('إثبات التحويل:', e.message); p.busy = false;
    return reply(errEmbed('ما قدرنا نرسل الإثبات، وما انخصم شي. جرب ترسله مرة ثانية.'));
  }
  pendingTr.delete(u);
  const r = opTransfer(p.g, u, p.iban, p.amount);
  if (r.error) return reply(errEmbed(r.error));
  await finishTransfer(client, client.guilds.cache.get(p.g), u, r); // يرسل الإيصال للمرسل والمستلم
}

async function finishTransfer(client, guild, userId, r) {
    const sender = card([
      '# __Transfer Completed__',
      '## __تمت عملية التحويل بنجاح__',
      LINE,
      `عزيزي العميل **${r.fromId.name}**،`,
      `تم خصم مبلغ **${money(r.amount)}** من حسابكم وتحويله إلى الحساب \`${r.to.iban}\` باسم **${r.toId.name}**.`,
      LINE,
      'نشكركم على استخدام بنك دريفت تايم المركزي.',
    ].join('\n'), [
      { name: 'رقم العملية', value: `\`${r.ref}\``, inline: true },
      { name: 'المبلغ', value: money(r.amount), inline: true },
      { name: 'رصيدك بعد العملية', value: money(r.from.balance), inline: true },
    ]);
    const receiver = card([
      '# __Incoming Transfer__',
      '## __وصلك تحويل بنكي__',
      LINE,
      `عزيزي العميل **${r.toId.name}**،`,
      `قام **${r.fromId.name}** (الايبان \`${r.from.iban}\`) بتحويل مبلغ **${money(r.amount)}** إلى حسابكم.`,
      LINE,
      'نتمنى لكم دوام التوفيق.',
    ].join('\n'), [
      { name: 'رقم العملية', value: `\`${r.ref}\``, inline: true },
      { name: 'المبلغ', value: money(r.amount), inline: true },
      { name: 'رصيدك الحالي', value: money(r.to.balance), inline: true },
    ]);
    await dmUser(client, userId, sender);
    await dmUser(client, r.to.userId, receiver);
    if (guild) await blog(guild, 'تحويل بنكي', [
      { name: 'المرسل', value: `<@${userId}>\n${r.fromId.name}\nالايبان: \`${r.from.iban}\``, inline: true },
      { name: 'المستلم', value: `<@${r.to.userId}>\n${r.toId.name}\nالايبان: \`${r.to.iban}\``, inline: true },
      { name: 'المبلغ', value: money(r.amount), inline: true },
      { name: 'رقم العملية', value: `\`${r.ref}\``, inline: true },
    ]);
    return sender;
}

/* ---- مودالات العميل ---- */
async function handleCustomerModal(i, client) {
  const g = i.guild, u = i.user, id = i.customId;
  await i.deferReply({ flags: EPH });

  if (id === 'bk_tr') {
    const iban = normDigits(i.fields.getTextInputValue('iban')).replace(/\s/g, '');
    const am = parseAmount(i.fields.getTextInputValue('amount'), MAX_TRANSFER, 'المبلغ **أكبر من المسموح** للعملية الواحدة.');
    if (am.error) return respond(i, errEmbed(am.error));
    const check = opTransfer(g.id, u.id, iban, am.value, true);
    if (check.error) return respond(i, errEmbed(check.error));
    return sendCode(i, { g: g.id, iban, amount: am.value, name: check.toId.name });
  }

  if (id === 'bk_trcodeq') return handleCode(i, client);

  if (id === 'bk_dep' || id === 'bk_wd') {
    const kind = id === 'bk_dep' ? 'deposit' : 'withdraw';
    const am = parseAmount(i.fields.getTextInputValue('amount'), MAX_BALANCE);
    if (am.error) return respond(i, errEmbed(am.error));
    const r = opCash(g.id, u.id, kind, am.value);
    if (r.error) return respond(i, errEmbed(r.error));
    const dep = kind === 'deposit';
    const e = card([
      dep ? '# __Deposit Completed__' : '# __Withdrawal Completed__',
      dep ? '## __تم الإيداع بنجاح__' : '## __تم السحب بنجاح__',
      LINE,
      `عزيزي العميل **${r.idr.name}**،`,
      dep ? `تم إيداع مبلغ **${money(am.value)}** من الكاش إلى حسابكم البنكي.`
        : `تم سحب مبلغ **${money(am.value)}** من حسابكم البنكي وإضافته إلى الكاش.`,
      LINE,
    ].join('\n'), [
      { name: 'رقم العملية', value: `\`${r.ref}\``, inline: true },
      { name: 'رصيدك البنكي', value: money(r.acct.balance), inline: true },
      { name: 'الكاش', value: money(r.acct.cash), inline: true },
    ]);
    await i.editReply({ embeds: [e] });
    await dmUser(client, u.id, e);
    if (dep) await blog(g, 'إيداع (كاش إلى بنك)', [
      who(load(), g.id, u.id), ibanF(r.acct), { name: 'المبلغ', value: money(am.value), inline: true },
      { name: 'رقم العملية', value: `\`${r.ref}\``, inline: true },
    ]);
    return;
  }

  if (id === 'bk_loan') {
    const am = parseAmount(i.fields.getTextInputValue('amount'), MAX_LOAN, `أقصى مبلغ للقرض هو **${money(MAX_LOAN)}**.`);
    if (am.error) return respond(i, errEmbed(am.error));
    const reason = i.fields.getTextInputValue('reason').trim();
    const job = i.fields.getTextInputValue('job').trim();
    const du = parseDuration(i.fields.getTextInputValue('duration'));
    if (du.error) return respond(i, errEmbed(du.error));
    const r = opLoanRequest(g.id, u.id, { amount: am.value, reason, job, duration: du.ms, durationText: du.text });
    if (r.error) return respond(i, errEmbed(r.error));
    try {
      const ch = await g.channels.fetch(r.channelId);
      const sent = await ch.send({ ...REVIEW_PING, embeds: [loanEmbed(r.loan, r.idr, r.acct)], components: [loanRow(r.loan.id)] });
      const db = load(); const l = bankDb(db).loans[r.loan.id];
      if (l) { l.messageId = sent.id; save(db); }
    } catch (e) {
      console.error('فشل إرسال طلب القرض:', e.message);
      const db = load(); delete bankDb(db).loans[r.loan.id]; save(db);
      return respond(i, errEmbed('ما قدرت أرسل طلبك لروم القروض (غالباً البوت ما عنده صلاحية). كلم الإدارة.'));
    }
    const e = card([
      '# __Loan Request Submitted__',
      '## __تم إرسال طلب القرض__',
      LINE,
      `عزيزي العميل **${r.idr.name}**،`,
      `تم استلام طلب قرضكم بمبلغ **${money(am.value)}** ومدة التسليم **${du.text}**، وهو الحين **قيد المراجعة** لدى الإدارة.`,
      'بيصلكم رد على الخاص فور البت في الطلب.',
      LINE,
    ].join('\n'), [{ name: 'رقم الطلب', value: `\`${r.loan.id}\``, inline: true }]);
    await i.editReply({ embeds: [e] });
    await dmUser(client, u.id, e);
    await blog(g, 'طلب قرض جديد', [
      who(load(), g.id, u.id), ibanF(r.acct), { name: 'المبلغ', value: money(am.value), inline: true },
      { name: 'رقم الطلب', value: `\`${r.loan.id}\``, inline: true }, { name: 'الوظيفة', value: job, inline: true },
    ]);
  }
}

/* ---- مراجعة القروض ---- */
async function handleLoanReview(i, client) {
  const g = i.guild;
  const loanId = i.customId.split(':')[1];
  const st = bankDb(load()).settings[g.id];
  if (!canLoan(i.member, st)) {
    return i.reply({ embeds: [errEmbed(st?.financeRole
      ? 'قبول القروض ورفضها **لرتبة المالية فقط**.'
      : 'لسه ما انحدد رتبة المالية. أرسل لوحة المالية بالأمر `/ارسال-ايمبيد-تحكم-الماليه` أول.')], flags: EPH });
  }
  const choice = i.values[0];
  if (choice === 'reset') return i.update({ components: [loanRow(loanId)] });

  await i.deferUpdate();
  const r = opLoanDecide(g.id, loanId, choice === 'accept', i.user.id);
  if (r.ended) {
    await i.editReply({ components: [] });
    return i.followUp({ embeds: [errEmbed('هذا الطلب انتهى أو انلغى.')], flags: EPH });
  }
  if (r.error) return i.followUp({ embeds: [errEmbed(r.error)], flags: EPH });

  const db = load();
  const idr = idOf(db, g.id, r.loan.userId);
  const name = r.loan.name;
  if (choice === 'accept') {
    const dm = card([
      '# __Loan Approved__',
      '## __تم قبول قرضك__',
      LINE,
      `عزيزي العميل **${name}**،`,
      `يسرنا إبلاغكم بأنه تم **قبول قرضكم** بمبلغ **${money(r.loan.amount)}** وتم **إيداع المبلغ في حسابكم البنكي**.`,
      r.loan.dueAt ? `آخر موعد للسداد: ${stamp(r.loan.dueAt)} (مدة التسليم ${r.loan.durationText}).` : '',
      '**تنبيه:** إذا تأخرت عن السداد تتوقف كل خدماتك لين تسدد القرض. تسدد من **نظام أبشر** (تسديد قروضي).',
      LINE,
      'نتمنى لكم التوفيق، ونشكركم على ثقتكم ببنك دريفت تايم المركزي.',
    ].filter(Boolean).join('\n'), [
      { name: 'رقم الطلب', value: `\`${r.loan.id}\``, inline: true },
      { name: 'رصيدك الحالي', value: money(r.acct.balance), inline: true },
    ]);
    await dmUser(client, r.loan.userId, dm);
    await i.editReply({ content: '', embeds: [loanEmbed(r.loan, idr, r.acct, `**تم القبول** بواسطة ${i.user}\nتم إيداع المبلغ في حساب العميل.`)], components: [] });
    await blog(g, 'قبول قرض', [
      { name: 'العميل', value: `<@${r.loan.userId}>\n${name}`, inline: true }, { name: 'المبلغ', value: money(r.loan.amount), inline: true },
      { name: 'بواسطة', value: `${i.user}`, inline: true }, { name: 'رقم الطلب', value: `\`${r.loan.id}\``, inline: true },
    ]);
  } else {
    const dm = card([
      '# __Loan Declined__',
      '## __تم رفض طلب القرض__',
      LINE,
      `عزيزي العميل **${name}**،`,
      `نأسف لإبلاغكم بأنه تم **رفض طلب قرضكم** بمبلغ **${money(r.loan.amount)}**.`,
      'يمكنكم تقديم طلب جديد في أي وقت.',
      LINE,
    ].join('\n'), [{ name: 'رقم الطلب', value: `\`${r.loan.id}\``, inline: true }]);
    await dmUser(client, r.loan.userId, dm);
    await i.editReply({ content: '', embeds: [loanEmbed(r.loan, idr, r.acct, `**تم الرفض** بواسطة ${i.user}`)], components: [] });
    await blog(g, 'رفض قرض', [
      { name: 'العميل', value: `<@${r.loan.userId}>\n${name}`, inline: true }, { name: 'المبلغ', value: money(r.loan.amount), inline: true },
      { name: 'بواسطة', value: `${i.user}`, inline: true }, { name: 'رقم الطلب', value: `\`${r.loan.id}\``, inline: true },
    ]);
  }
}

/* ---- لوحة المالية ---- */
const Q = { id: 'q', label: 'ايبان / رقم هوية / الاسم (ثنائي أو ثلاثي)', max: 60 };
const FIN_MODALS = {
  stmt: ['كشف حساب عميل', [Q]],
  add: ['إضافة فلوس', [Q, { id: 'amount', label: 'المبلغ المراد إضافته', max: 15 }, { id: 'reason', label: 'السبب (اختياري)', required: false, max: 200 }]],
  rem: ['إزالة فلوس', [Q, { id: 'amount', label: 'المبلغ المراد إزالته', max: 15 }, { id: 'reason', label: 'السبب (اختياري)', required: false, max: 200 }]],
  freeze: ['إيقاف خدمات عميل', [Q, { id: 'reason', label: 'سبب الإيقاف', long: true, min: 3, max: 300 }]],
  unfreeze: ['فتح خدمات عميل', [Q]],
  zero: ['تصفير حساب عميل', [Q, { id: 'confirm', label: 'اكتب كلمة: تأكيد', max: 10 }]],
  distribute: ['توزيع فلوس على كل الحسابات', [{ id: 'amount', label: 'المبلغ لكل حساب بنكي', max: 15 }, { id: 'reason', label: 'السبب (اختياري)', required: false, max: 200 }]],
};

async function handleFinMenu(i) {
  const roleId = i.customId.split(':')[1];
  const resetMenu = () => i.message.edit({ components: [finRow(roleId)] }).catch(() => {});
  if (!canFin(i.member, roleId)) {
    resetMenu();
    return i.reply({ embeds: [errEmbed('ما عندك صلاحية استخدام لوحة المالية.')], flags: EPH });
  }
  const def = FIN_MODALS[i.values[0]];
  resetMenu();
  if (!def) return i.reply({ content: 'خيار غير معروف.', flags: EPH });
  return i.showModal(modal(`bk_fm:${i.values[0]}:${roleId}`, def[0], def[1]));
}

/* ---- توزيع فلوس على كل الحسابات (مع تأكيد) ---- */
const pendingDist = new Map(); // token -> { g, amount, reason, by, roleId, exp }

function opDistribute(g, amount, reason) {
  const db = load();
  const b = bankDb(db);
  let n = 0, skipped = 0;
  for (const a of Object.values(b.accounts)) {
    if (a.guildId !== g) continue;
    if (a.balance + amount > MAX_BALANCE) { skipped++; continue; }
    a.balance += amount;
    pushTx(a, { type: 'distribute', amount, ref: genRef(), note: reason });
    n++;
  }
  save(db);
  return { n, skipped, total: n * amount };
}

async function handleDistribute(i, roleId) {
  await i.deferReply({ flags: EPH });
  const get = id => { try { return i.fields.getTextInputValue(id).trim(); } catch { return ''; } };
  const am = parseAmount(get('amount'), MAX_ADMIN);
  if (am.error) return respond(i, errEmbed(am.error));
  const reason = get('reason') || 'توزيع من الدولة';
  const count = Object.values(bankDb(load()).accounts).filter(a => a.guildId === i.guild.id).length;
  if (!count) return respond(i, errEmbed('ما فيه أي حساب بنكي للتوزيع عليه.'));
  for (const [t, p] of pendingDist) if (p.exp < Date.now()) pendingDist.delete(t);
  const token = crypto.randomBytes(6).toString('hex');
  pendingDist.set(token, { g: i.guild.id, amount: am.value, reason, by: i.user.id, roleId, exp: Date.now() + 5 * 60 * 1000 });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`bk_dist:ok:${token}`).setLabel('تأكيد التوزيع').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`bk_dist:no:${token}`).setLabel('إلغاء').setStyle(ButtonStyle.Secondary),
  );
  return i.editReply({
    embeds: [card([
      '# __Confirm Distribution__', '## __تأكيد توزيع الفلوس__', LINE,
      `راح ينضاف **${money(am.value)}** لكل حساب بنكي في السيرفر.`,
      `**عدد الحسابات:** ${fmt(count)}`,
      `**الإجمالي:** ${money(am.value * count)}`,
      `**السبب:** ${reason}`, LINE,
      '__الطلب صالح 5 دقايق__',
    ].join('\n'))],
    components: [row],
  });
}

async function handleDistButton(i) {
  const [, act, token] = i.customId.split(':');
  const p = pendingDist.get(token);
  if (!p || p.exp < Date.now()) { pendingDist.delete(token); return i.update({ embeds: [errEmbed('انتهت صلاحية الطلب. افتح التوزيع من جديد.')], components: [] }); }
  if (i.user.id !== p.by || !canFin(i.member, p.roleId)) return i.reply({ embeds: [errEmbed('هذا الطلب مو لك.')], flags: EPH });
  pendingDist.delete(token);
  if (act === 'no') return i.update({ embeds: [card('# __Cancelled__\n## __تم إلغاء التوزيع__')], components: [] });
  const r = opDistribute(p.g, p.amount, p.reason);
  await i.update({
    embeds: [card([
      '# __Done__', '## __تم توزيع الفلوس__', LINE,
      `تم إضافة **${money(p.amount)}** لـ **${fmt(r.n)}** حساب بنكي.`,
      `**الإجمالي الموزّع:** ${money(r.total)}`,
      r.skipped ? `**تم تخطي ${r.skipped} حساب** (وصل للحد الأعلى للرصيد).` : '',
      LINE,
    ].filter(Boolean).join('\n'))],
    components: [],
  });
  return blog(i.guild, 'تحكم المالية | توزيع فلوس', [
    { name: 'المسؤول', value: `${i.user}`, inline: true },
    { name: 'المبلغ لكل حساب', value: money(p.amount), inline: true },
    { name: 'عدد المستفيدين', value: fmt(r.n), inline: true },
    { name: 'الإجمالي', value: money(r.total), inline: true },
    { name: 'السبب', value: p.reason },
  ]);
}

async function handleFinModal(i, client) {
  const [, action, roleId] = i.customId.split(':');
  const g = i.guild;
  if (!canFin(i.member, roleId)) return i.reply({ embeds: [errEmbed('ما عندك صلاحية استخدام لوحة المالية.')], flags: EPH });
  if (action === 'distribute') return handleDistribute(i, roleId);
  await i.deferReply({ flags: EPH });

  const q = i.fields.getTextInputValue('q');
  const staff = { name: 'المسؤول', value: `${i.user}`, inline: true };
  const get = id => { try { return i.fields.getTextInputValue(id).trim(); } catch { return ''; } };

  // كل عملية: قراءة + تعديل + حفظ بدون أي await بينها
  const db = load();
  const p = pickOne(db, g.id, q);
  if (p.error) return respond(i, errEmbed(p.error));
  const { acct, idr } = p;
  const name = idr?.name || 'بدون هوية';
  const target = { name: 'العميل', value: `<@${acct.userId}>\n${name}\nالايبان: \`${acct.iban}\``, inline: true };

  if (action === 'stmt') {
    await i.editReply({ embeds: [staffStatement(db, acct, idr)] });
    return blog(g, 'تحكم المالية | كشف حساب', [staff, target]);
  }

  if (action === 'add' || action === 'rem') {
    const am = parseAmount(get('amount'), MAX_ADMIN);
    if (am.error) return respond(i, errEmbed(am.error));
    const reason = get('reason') || 'بدون سبب';
    if (action === 'add') {
      if (acct.balance + am.value > MAX_BALANCE) return respond(i, errEmbed('المبلغ كبير جداً على هذا الحساب.'));
      acct.balance += am.value;
      pushTx(acct, { type: 'admin_add', amount: am.value, ref: genRef(), note: reason });
    } else {
      if (acct.balance < am.value) return respond(i, errEmbed(`رصيد العميل **${money(acct.balance)}** وهو أقل من المبلغ المطلوب إزالته.`));
      acct.balance -= am.value;
      pushTx(acct, { type: 'admin_remove', amount: am.value, ref: genRef(), note: reason });
    }
    save(db);
    const add = action === 'add';
    await i.editReply({ embeds: [card(`# __Done__\n## __${add ? 'تمت الإضافة' : 'تمت الإزالة'}__\n${LINE}\n${add ? 'تمت إضافة' : 'تمت إزالة'} **${money(am.value)}** ${add ? 'إلى' : 'من'} حساب **${name}**.\nالرصيد الجديد: **${money(acct.balance)}**`)] });
    await dmUser(client, acct.userId, card([
      add ? '# __Funds Added__' : '# __Funds Deducted__',
      add ? '## __تم إيداع مبلغ في حسابك__' : '## __تم خصم مبلغ من حسابك__',
      LINE,
      `عزيزي العميل **${name}**،`,
      add ? `تم إيداع مبلغ **${money(am.value)}** في حسابكم من قبل **إدارة المالية**.`
        : `تم خصم مبلغ **${money(am.value)}** من حسابكم من قبل **إدارة المالية**.`,
      `**السبب:** ${reason}`,
      LINE,
    ].join('\n'), [{ name: 'رصيدك الحالي', value: money(acct.balance) }]));
    return blog(g, add ? 'تحكم المالية | إضافة فلوس' : 'تحكم المالية | إزالة فلوس', [staff, target,
      { name: 'المبلغ', value: money(am.value), inline: true }, { name: 'الرصيد بعد العملية', value: money(acct.balance), inline: true },
      { name: 'السبب', value: reason }]);
  }

  if (action === 'freeze') {
    if (acct.frozen) return respond(i, errEmbed('خدمات هذا العميل **موقوفة** مسبقاً.'));
    const reason = get('reason');
    acct.frozen = { reason, by: i.user.id, at: new Date().toISOString() };
    save(db);
    await i.editReply({ embeds: [card(`# __Done__\n## __تم إيقاف الخدمات__\n${LINE}\nتم إيقاف الخدمات المصرفية لـ **${name}**.`)] });
    await dmUser(client, acct.userId, card([
      '# __Services Suspended__', '## __تم إيقاف خدماتك المصرفية__', LINE,
      `عزيزي العميل **${name}**،`,
      'نفيدكم بأنه تم **إيقاف خدماتكم المصرفية** مؤقتاً.',
      `**السبب:** ${reason}`,
      'للاستفسار يرجى التواصل مع إدارة المالية.', LINE,
    ].join('\n')));
    return blog(g, 'تحكم المالية | إيقاف خدمات', [staff, target, { name: 'السبب', value: reason }]);
  }

  if (action === 'unfreeze') {
    if (!acct.frozen) return respond(i, errEmbed('خدمات هذا العميل **غير موقوفة**.'));
    delete acct.frozen;
    save(db);
    await i.editReply({ embeds: [card(`# __Done__\n## __تم فتح الخدمات__\n${LINE}\nتم إعادة تفعيل الخدمات المصرفية لـ **${name}**.`)] });
    await dmUser(client, acct.userId, card([
      '# __Services Restored__', '## __تم فتح خدماتك المصرفية__', LINE,
      `عزيزي العميل **${name}**،`,
      'يسرنا إبلاغكم بأنه تم **إعادة تفعيل خدماتكم المصرفية**. نعتذر عن أي إزعاج.', LINE,
    ].join('\n')));
    return blog(g, 'تحكم المالية | فتح خدمات', [staff, target]);
  }

  if (action === 'zero') {
    if (normAr(get('confirm')) !== normAr('تأكيد')) return respond(i, errEmbed('لازم تكتب كلمة **تأكيد** عشان تكمل التصفير.'));
    const prevBank = acct.balance, prevCash = acct.cash;
    acct.balance = 0; acct.cash = 0; acct.totalWithdrawn = 0; acct.totalDeposited = 0;
    pushTx(acct, { type: 'zero', amount: prevBank, ref: genRef(), note: 'تصفير من الإدارة' });
    save(db);
    await i.editReply({ embeds: [card(`# __Done__\n## __تم تصفير الحساب__\n${LINE}\nتم تصفير حساب **${name}**.\nالرصيد السابق: **${money(prevBank)}** | الكاش السابق: **${money(prevCash)}**`)] });
    await dmUser(client, acct.userId, card([
      '# __Account Reset__', '## __تم تصفير حسابك__', LINE,
      `عزيزي العميل **${name}**،`,
      'نفيدكم بأنه تم **تصفير حسابكم** من قبل إدارة المالية.', LINE,
    ].join('\n')));
    return blog(g, 'تحكم المالية | تصفير حساب', [staff, target,
      { name: 'الرصيد السابق', value: money(prevBank), inline: true }, { name: 'الكاش السابق', value: money(prevCash), inline: true }]);
  }
}

async function logAccountClosed(guild, acct, name, by) {
  return blog(guild, 'إغلاق حساب بنكي (حذف الشخصية)', [
    { name: 'العميل', value: `<@${acct.userId}>\n${name}`, inline: true }, ibanF(acct),
    { name: 'الرصيد وقت الإغلاق', value: money(acct.balance), inline: true },
    { name: 'الكاش وقت الإغلاق', value: money(acct.cash), inline: true },
    { name: 'بواسطة', value: by ? `${by}` : '-', inline: true },
  ]);
}

/* ===================== القروض المتأخرة والضرائب ===================== */
const repaidEmbed = r => card([
  '# __Loan Payment__', '## __تم تسديد القرض__', LINE,
  `عزيزي العميل **${r.idr.name}**،`,
  r.remaining > 0
    ? `تم دفع **${money(r.pay)}** من قرضك رقم **${r.loan.id}**. المتبقي: **${money(r.remaining)}**.`
    : `تم **سداد قرضك رقم ${r.loan.id}** بالكامل. شكراً لالتزامكم.`,
  r.reopened ? '**تم فتح جميع خدماتك من جديد.**' : '',
  LINE,
].filter(Boolean).join('\n'), [{ name: 'رصيدك الحالي', value: money(r.acct.balance), inline: true }]);

const taxPaidEmbed = r => card([
  '# __Tax Payment__', '## __تم دفع ضرائب الدولة__', LINE,
  `عزيزي العميل **${r.idr.name}**،`,
  r.remaining > 0 ? `تم دفع **${money(r.pay)}**. المتبقي من الضرائب: **${money(r.remaining)}**.` : `تم **سداد الضرائب** بالكامل. شكراً لالتزامكم.`,
  r.reopened ? '**تم فتح جميع خدماتك من جديد.**' : '',
  LINE,
].filter(Boolean).join('\n'), [{ name: 'رصيدك الحالي', value: money(r.acct.balance), inline: true }]);

async function dmWithButton(client, userId, embed, customId, label) {
  try {
    const u = await client.users.fetch(userId);
    await u.send({
      embeds: [embed],
      components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(ButtonStyle.Secondary))],
    });
  } catch { /* الخاص مقفل */ }
}

// كل دقيقة: أي قرض فات موعده أو ضريبة فات يومها = رسالة خاص (مرة وحدة) بزر السداد
async function checkOverdue(client) {
  const db = load();
  const b = bankDb(db);
  const now = Date.now();
  const sends = [];
  for (const loan of Object.values(b.loans)) {
    if (loanOverdue(loan, now) && !loan.overdueNotified) { loan.overdueNotified = true; sends.push({ kind: 'loan', loan }); }
  }
  for (const acct of Object.values(b.accounts)) {
    if (taxOverdue(acct, now) && !acct.taxNotified) { acct.taxNotified = true; sends.push({ kind: 'tax', acct }); }
  }
  if (!sends.length) return;
  save(db);
  for (const s of sends) {
    if (s.kind === 'loan') {
      const l = s.loan;
      await dmWithButton(client, l.userId, card([
        '# __Services Suspended__', '## __تم إيقاف خدماتك__', LINE,
        `عزيزي العميل **${l.name}**،`,
        `تأخرت عن سداد القرض رقم **${l.id}** (المتبقي **${money(loanRemaining(l))}**، وموعد التسليم كان ${stamp(l.dueAt)}).`,
        '**تم إيقاف خدماتك كلها** (البنك والتداول والاستثمار) لين تسدد القرض.',
        'اضغط الزر بالأسفل لتسديد القرض.',
        LINE,
      ].join('\n')), `bk_dmrepay:${l.id}`, 'اضغط هنا لتسديد القرض');
    } else {
      const a = s.acct;
      await dmWithButton(client, a.userId, card([
        '# __Services Suspended__', '## __تم إيقاف خدماتك__', LINE,
        `مرّ أكثر من يوم على الضرائب المستحقة عليك (**${money(a.taxDue)}**).`,
        '**تم إيقاف خدماتك وتجميد حسابك** لين تدفع ضرائب الدولة.',
        'اضغط الزر بالأسفل لدفع الضرائب.',
        LINE,
      ].join('\n')), `bk_dmtax:${a.guildId}`, 'اضغط هنا لدفع الضرائب');
    }
    await new Promise(r => setTimeout(r, 300));
  }
}

async function handleDmButton(i, client) {
  const [kind, id] = i.customId.split(':');
  const note = async (title, fields) => {
    const gid = kind === 'bk_dmrepay' ? bankDb(load()).loans[id]?.guildId : id;
    const guild = gid ? await client.guilds.fetch(gid).catch(() => null) : null;
    if (guild) await blog(guild, title, fields);
  };
  if (kind === 'bk_dmrepay') {
    const loan = bankDb(load()).loans[id];
    if (!loan || loan.userId !== i.user.id) return i.reply({ embeds: [errEmbed('هذا القرض مو لك أو غير موجود.')] });
    const r = opRepayLoan(loan.guildId, i.user.id, id);
    if (r.error) return i.reply({ embeds: [errEmbed(r.error)] });
    await i.update({ embeds: [repaidEmbed(r)], components: [] });
    return note('تسديد قرض', [{ name: 'العميل', value: `<@${i.user.id}>\n${r.idr.name}`, inline: true }, { name: 'المدفوع', value: money(r.pay), inline: true }, { name: 'المتبقي', value: money(r.remaining), inline: true }, { name: 'رقم القرض', value: `\`${r.loan.id}\``, inline: true }]);
  }
  const r = opPayTax(id, i.user.id);
  if (r.error) return i.reply({ embeds: [errEmbed(r.error)] });
  await i.update({ embeds: [taxPaidEmbed(r)], components: [] });
  return note('دفع ضرائب الدولة', [{ name: 'العميل', value: `<@${i.user.id}>\n${r.idr.name}`, inline: true }, { name: 'المدفوع', value: money(r.pay), inline: true }, { name: 'المتبقي', value: money(r.remaining), inline: true }]);
}

function start(client) {
  client.on('messageCreate', m => onProof(m, client).catch(e => console.error('إثبات التحويل:', e.message)));
  setTimeout(() => checkOverdue(client).catch(e => console.error('فحص القروض والضرائب:', e)), 20 * 1000);
  setInterval(() => checkOverdue(client).catch(e => console.error('فحص القروض والضرائب:', e)), 60 * 1000);
  console.log('فحص القروض والضرائب شغال (كل دقيقة)');
}

/* ===================== الموزّع ===================== */
async function handle(i, client) {
  if (i.isChatInputCommand()) return handleCommand(i);

  if (i.isButton() && i.customId === 'bk_trcode') {
    await i.showModal(modal('bk_trcodeq', 'رمز أبشر', [{ id: 'code', label: 'رمز التحقق', min: 6, max: 6 }]));
    return true;
  }
  if (i.isButton() && i.customId === 'bk_create') { await handleCreate(i, client); return true; }
  if (i.isButton() && (i.customId.startsWith('bk_dmrepay:') || i.customId.startsWith('bk_dmtax:'))) { await handleDmButton(i, client); return true; }
  if (i.isButton() && i.customId.startsWith('bk_dist:')) { await handleDistButton(i); return true; }

  if (i.isStringSelectMenu()) {
    if (i.customId === 'bk_menu') { await handleMenu(i, client); return true; }
    if (i.customId.startsWith('bk_fin:')) { await handleFinMenu(i); return true; }
    if (i.customId.startsWith('bk_loanrev:')) { await handleLoanReview(i, client); return true; }
    return false;
  }

  if (i.isModalSubmit() && i.customId.startsWith('bk_')) {
    if (i.customId.startsWith('bk_fm:')) await handleFinModal(i, client);
    else await handleCustomerModal(i, client);
    return true;
  }
  return false;
}

module.exports = { commands, handle, start, closeAccountSync, logAccountClosed,
  api: { bankDb, gate, liteGate, pushTx, genRef, blog, card, errEmbed, money, fmt, LINE, normAr, normDigits, parseAmount, MAX_BALANCE,
    suspension, suspendText, isActiveLoan, loanRemaining, loanOverdue, loanLabel, loansOf, opRepayLoan, opPayTax, addTax, addTaxFlat, repaidEmbed, taxPaidEmbed, stamp, who, TAX_RATE, TAX_GRACE }, _t: { checkOverdue, opRepayLoan, opPayTax, addTax, parseDuration, suspension, opDistribute, findAccounts, opCreate, opTransfer, opCash, opLoanRequest, opLoanDecide, genIban } };

// طلب قرض من الموقع: نفس شروط البوت ويوصل لروم القروض
module.exports.loanFromWeb = async (guild, userId, f) => {
  const am = parseAmount(f.amount || '', MAX_LOAN); if (am.error) return am;
  const du = parseDuration(f.duration || ''); if (du.error) return du;
  const reason = String(f.reason || '').trim().slice(0, 300), job = String(f.job || '').trim().slice(0, 100);
  if (!reason || !job) return { error: 'اكتب سبب القرض ووظيفتك.' };
  const r = opLoanRequest(guild.id, userId, { amount: am.value, reason, job, duration: du.ms, durationText: du.text });
  if (r.error) return r;
  try {
    const ch = await guild.channels.fetch(r.channelId);
    const sent = await ch.send({ ...REVIEW_PING, embeds: [loanEmbed(r.loan, r.idr, r.acct)], components: [loanRow(r.loan.id)] });
    const db = load(); const l = bankDb(db).loans[r.loan.id]; if (l) { l.messageId = sent.id; save(db); }
  } catch (e) {
    console.error('[WEB] قرض', e.message);
    const db = load(); delete bankDb(db).loans[r.loan.id]; save(db);
    return { error: 'ما قدرت أرسل الطلب لروم القروض.' };
  }
  return {};
};
