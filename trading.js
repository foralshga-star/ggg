// نظام التداول - بورصة دريفت تايم
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const {
  EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle,
  ModalBuilder, TextInputBuilder, TextInputStyle, AttachmentBuilder, SlashCommandBuilder,
  PermissionFlagsBits, ChannelType, MessageFlags,
} = require('discord.js');
const { load, save, banner } = require('./store');
const bank = require('./bank');
const { gate, pushTx, genRef, blog, errEmbed, money, fmt, LINE, normAr, normDigits, MAX_BALANCE } = bank.api;

/* ===================== الإعدادات ===================== */
// يدور على الملف داخل المجلد، وإذا ما لقاه يدور عليه بجذر المشروع (لو انرفع بدون مجلدات)
function findFile(dir, name) {
  const a = path.join(__dirname, dir, name);
  if (fs.existsSync(a)) return a;
  const b = path.join(__dirname, name);
  return fs.existsSync(b) ? b : a;
}

const COLOR = 0x808080; // رصاصي
const BRAND = 'Drift Time Exchange';
const FOOTER = { text: 'DRF SYSTEM | Drift Time Exchange' };
const EPH = MessageFlags.Ephemeral;

const START_PRICE = 100;      // سعر البداية لكل سهم
const MIN_PRICE = 10;         // أقل سعر للسهم
const MAX_PRICE = 100000;     // أعلى سعر للسهم
const TICK_MS = 30 * 1000;    // كل كم ثانية يتغير سهم
const HISTORY = 60;           // عدد نقاط الرسم البياني المحفوظة
const MAX_QTY = 1000000;      // أقصى كمية للأمر الواحد
const TRADE_LOG = 30;         // عدد العمليات المحفوظة لكل محفظة
const SHOCK_CHANCE = 0.06;    // احتمال حدث قوي (قفزة أو انهيار 12% إلى 30%)
const REGIME_DRIFT = 0.22;    // قوة التوقع: كل ما زادت زاد الصعود/الهبوط المستمر
const REGIME_MIN = 5;         // أقل مدة للتوقع (بعدد تحركات السهم)
const REGIME_MAX = 20;        // أعلى مدة للتوقع
const MAX_ALERTS = 4;         // أقصى عدد شركات لإشعارات الشخص الواحد (= كل الشركات)

const COMPANIES = [
  { sym: 'ARM', ar: 'أرامكو', en: 'Aramco', alias: ['aramco', 'arm', 'ارامكو', 'ارمكو'] },
  { sym: 'DRD', ar: 'دريفت تايم للمواصلات', en: 'Drift Time Transport', alias: ['drd', 'المواصلات', 'مواصلات', 'transport'] },
  { sym: 'DRT', ar: 'دريفت تايم للاتصالات', en: 'Drift Time Telecom', alias: ['drt', 'الاتصالات', 'اتصالات', 'telecom'] },
  { sym: 'AAPL', ar: 'آبل', en: 'Apple', alias: ['apple', 'aapl', 'ابل', 'apl'] },
];

const NEWS_UP = [
  'أعلنت {n} عن أرباح قياسية هذا الربع',
  'توقيع صفقة ضخمة لصالح {n}',
  'توسع جديد لـ {n} وارتفاع ثقة المستثمرين',
  'محللون يرفعون توصياتهم لسهم {n}',
];
const NEWS_DOWN = [
  '{n} تتراجع بعد نتائج أضعف من المتوقع',
  'غرامة تنظيمية على {n} تضغط على السهم',
  'موجة بيع قوية على سهم {n}',
  'مخاوف المستثمرين من خطط {n} الجديدة',
];

const OUTLOOK_UP = [
  'توقعات المحللين: {n} مقبلة على موجة صعود قوية',
  'تفاؤل كبير في السوق بسهم {n} وتوقعات بارتفاع حاد',
  'مؤشرات فنية إيجابية تدعم صعود {n} الفترة الجاية',
];
const OUTLOOK_DOWN = [
  'توقعات المحللين: {n} مقبلة على موجة هبوط قوية',
  'تشاؤم في السوق وتوقعات بتراجع حاد لسهم {n}',
  'مؤشرات فنية سلبية تنذر بهبوط {n} الفترة الجاية',
];

/* ===================== الأوامر ===================== */
const adminOnly = b => b.setDefaultMemberPermissions(PermissionFlagsBits.Administrator);
const commands = [
  adminOnly(new SlashCommandBuilder().setName('التداول')
    .setDescription('إرسال بنل نظام تداول دريفت تايم في الروم')
    .addChannelOption(o => o.setName('الروم').setDescription('الروم اللي يرسل فيه (اختياري)').addChannelTypes(ChannelType.GuildText))),
  adminOnly(new SlashCommandBuilder().setName('تحديد-روم-الاسهم')
    .setDescription('تحديد روم لوحة الأسعار المباشرة (تتحدث كل 30 ثانية)')
    .addChannelOption(o => o.setName('الروم').setDescription('روم لوحة الأسعار').setRequired(true).addChannelTypes(ChannelType.GuildText))),
  adminOnly(new SlashCommandBuilder().setName('تغيير-سعر-سهم')
    .setDescription('تغيير سعر سهم شركة يدوياً (للإدارة)')
    .addStringOption(o => o.setName('الشركة').setDescription('الشركة اللي تبي تغير سعرها').setRequired(true)
      .addChoices(...COMPANIES.map(c => ({ name: `${c.sym} | ${c.ar}`, value: c.sym }))))
    .addIntegerOption(o => o.setName('السعر').setDescription(`السعر الجديد (من ${MIN_PRICE} إلى ${MAX_PRICE})`).setRequired(true)
      .setMinValue(MIN_PRICE).setMaxValue(MAX_PRICE))
    .addStringOption(o => o.setName('الخبر').setDescription('خبر يظهر مع التغيير في اللوحة والإشعارات (اختياري)').setMaxLength(100))),
].map(c => c.toJSON());

/* ===================== بيانات السوق ===================== */
const k = (g, u) => `${g}:${u}`;
const dayKey = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10); // توقيت السعودية
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const norm = s => normAr(normDigits(String(s))).replace(/\s+/g, ' ');
const signed = n => (n > 0 ? `+${fmt(n)}` : n < 0 ? `-${fmt(-n)}` : '0');
const pctText = (a, b) => (b ? `${a >= 0 ? '+' : '-'}${Math.abs((a / b) * 100).toFixed(2)}%` : '0.00%');

function tdb(db) {
  db.trade ||= {};
  const t = db.trade;
  t.market ||= {}; t.portfolios ||= {}; t.settings ||= {}; t.news ||= []; t.alerts ||= {};
  for (const c of COMPANIES) {
    if (!t.market[c.sym]) {
      t.market[c.sym] = {
        price: START_PRICE, prev: START_PRICE, open: START_PRICE, high: START_PRICE, low: START_PRICE,
        trend: 0, regime: 'flat', regimeLeft: 0, history: [START_PRICE], dayKey: dayKey(), updatedAt: new Date().toISOString(),
      };
    }
    const m = t.market[c.sym];
    if (!m.regime) m.regime = 'flat';
    if (typeof m.regimeLeft !== 'number') m.regimeLeft = 0;
  }
  return t;
}

function findCompany(input) {
  const q = norm(input);
  const list = COMPANIES.map(c => `**${c.sym}** | ${c.ar}`).join('\n');
  if (!q) return { error: `اكتب اسم الشركة أو رمزها.\n${list}` };
  const keys = c => [c.sym, c.ar, c.en, ...c.alias].map(norm);
  let hit = COMPANIES.filter(c => keys(c).includes(q));
  if (!hit.length && q.length >= 3) hit = COMPANIES.filter(c => keys(c).some(x => x.includes(q) || (x.length >= 3 && q.includes(x))));
  if (hit.length === 1) return { co: hit[0] };
  return { error: hit.length > 1 ? `اسم الشركة **غير محدد**، اكتب الرمز بدقة:\n${list}` : `ما لقيت شركة بهذا الاسم. الشركات المتاحة:\n${list}` };
}

/* ===================== حركة الأسعار (كل 30 ثانية) ===================== */
// كل سهم يعيش في «توقع» لفترة: صاعد (يرتفع كثير) أو هابط (ينزل كثير) أو عرضي، وبعدها ينقلب لتوقع جديد.
// الصعود والهبوط متساويين بالقوة، وعند الأسعار العالية جداً أو الواطية جداً يميل السهم للرجوع.
function pickRegime(m) {
  const r = Math.random();
  let kind = r < 0.38 ? 'bull' : r < 0.76 ? 'bear' : 'flat';
  if (m.price > MAX_PRICE * 0.5 && kind === 'bull') kind = 'bear'; // قريب من السقف
  if (m.price < 25 && kind === 'bear') kind = 'bull';              // قريب من القاع
  return { kind, left: REGIME_MIN + crypto.randomInt(REGIME_MAX - REGIME_MIN + 1) };
}

function tick() {
  const db = load();
  const t = tdb(db);
  const co = COMPANIES[crypto.randomInt(COMPANIES.length)];
  const m = t.market[co.sym];

  const dk = dayKey();
  if (m.dayKey !== dk) { m.dayKey = dk; m.open = m.price; m.high = m.price; m.low = m.price; }

  // التوقع الحالي للسهم
  let outlook = null;
  if (m.regimeLeft <= 0) {
    const r = pickRegime(m);
    if (r.kind !== m.regime && r.kind !== 'flat') outlook = r.kind;
    m.regime = r.kind; m.regimeLeft = r.left;
  }
  m.regimeLeft--;
  const drift = m.regime === 'bull' ? REGIME_DRIFT : m.regime === 'bear' ? -REGIME_DRIFT : 0;

  // بعد عن سعر البداية (بالمقياس اللوغاريتمي): موجب لو السهم غالي، سالب لو رخيص
  const z = clamp(Math.log(m.price / START_PRICE) / Math.log(MAX_PRICE / START_PRICE), -0.5, 1);

  // اتجاه قصير يتغير بسرعة (ضوضاء السوق)
  m.trend = clamp(m.trend * 0.85 + (Math.random() - 0.5) * 0.6, -1, 1);
  const pUp = clamp(0.5 + drift + 0.12 * m.trend - 0.22 * z, 0.08, 0.92);
  let up = Math.random() < pUp;

  // حجم الحركة: غالباً 1-3% وأحياناً لين 8%، وإذا كانت مع التوقع تتكبر
  const rnd = Math.random();
  let pct = 0.01 + rnd * rnd * 0.07;
  if ((m.regime === 'bull' && up) || (m.regime === 'bear' && !up)) pct *= 1.4;

  // حدث قوي: قفزة أو انهيار
  let isNews = false;
  if (Math.random() < SHOCK_CHANCE) {
    isNews = true;
    pct = 0.12 + Math.random() * 0.18;
    up = Math.random() < clamp(0.5 + drift * 1.2 - 0.2 * z, 0.15, 0.85);
  }

  let np = Math.round(m.price * (1 + (up ? pct : -pct)));
  if (np === m.price) np += up ? 1 : -1;
  np = clamp(np, MIN_PRICE, MAX_PRICE);

  let newsText = null;
  if (isNews && np !== m.price) {
    const pool = np > m.price ? NEWS_UP : NEWS_DOWN;
    newsText = pool[crypto.randomInt(pool.length)].replace('{n}', co.ar);
    t.news.unshift({ sym: co.sym, up: np > m.price, text: newsText, at: new Date().toISOString() });
  } else if (outlook) {
    const pool = outlook === 'bull' ? OUTLOOK_UP : OUTLOOK_DOWN;
    newsText = pool[crypto.randomInt(pool.length)].replace('{n}', co.ar);
    t.news.unshift({ sym: co.sym, up: outlook === 'bull', text: newsText, at: new Date().toISOString() });
  }
  if (newsText) t.news.length = Math.min(t.news.length, 10);

  const before = m.price;
  m.prev = m.price; m.price = np;
  m.high = Math.max(m.high, np); m.low = Math.min(m.low, np);
  m.history.push(np);
  if (m.history.length > HISTORY) m.history.splice(0, m.history.length - HISTORY);
  m.updatedAt = new Date().toISOString();
  save(db);
  return { co, before, price: np, open: m.open, high: m.high, low: m.low, news: newsText };
}

// تغيير السعر يدوياً من الإدارة
function opSetPrice(sym, price, newsText) {
  const db = load();
  const t = tdb(db);
  const co = COMPANIES.find(c => c.sym === sym);
  if (!co) return { error: 'الشركة غير موجودة.' };
  const m = t.market[sym];
  const np = clamp(Math.round(Number(price)), MIN_PRICE, MAX_PRICE);
  if (!Number.isFinite(np)) return { error: 'السعر غير صالح.' };
  const before = m.price;
  if (np === before) return { error: `سعر **${co.ar}** الحالي هو **${fmt(before)}** أصلاً.` };

  const dk = dayKey();
  if (m.dayKey !== dk) { m.dayKey = dk; m.open = before; m.high = before; m.low = before; }
  m.prev = before; m.price = np;
  m.high = Math.max(m.high, np); m.low = Math.min(m.low, np);
  m.history.push(np);
  if (m.history.length > HISTORY) m.history.splice(0, m.history.length - HISTORY);
  m.regimeLeft = 0; // بعد التغيير اليدوي السهم ياخذ توقع جديد
  m.updatedAt = new Date().toISOString();

  const news = (newsText || '').trim() || null;
  if (news) {
    t.news.unshift({ sym, up: np > before, text: news, at: new Date().toISOString() });
    t.news.length = Math.min(t.news.length, 10);
  }
  save(db);
  return { co, before, price: np, news, open: m.open, high: m.high, low: m.low };
}

/* ===================== العمليات (متزامنة) ===================== */
function parseQty(text, allowAll, max) {
  const s = normDigits(text).replace(/[,،٬\s]/g, '');
  if (allowAll && ['الكل', 'كل', 'all'].includes(s.toLowerCase())) return { all: true };
  if (!/^\d{1,9}$/.test(s)) return { error: 'اكتب الكمية **بالأرقام فقط** (رقم صحيح).' };
  const n = Number(s);
  if (n < 1) return { error: 'الكمية لازم تكون سهم واحد على الأقل.' };
  if (n > max) return { error: `الحد الأقصى للأمر الواحد **${fmt(max)}** سهم.` };
  return { value: n };
}

function opCreatePortfolio(g, u) {
  const db = load();
  const gt = gate(db, g, u);
  if (gt.error) return gt;
  const t = tdb(db);
  if (t.portfolios[k(g, u)]) return { error: 'عندك محفظة بالفعل.' };
  const pf = { userId: u, guildId: g, createdAt: new Date().toISOString(), holdings: {}, realized: 0, log: [] };
  t.portfolios[k(g, u)] = pf;
  save(db);
  return { db, t, gt, pf };
}

function opBuy(g, u, input, qtyText) {
  const db = load();
  const gt = gate(db, g, u);
  if (gt.error) return gt;
  const t = tdb(db);
  const pf = t.portfolios[k(g, u)];
  if (!pf) return { error: 'ما عندك **محفظة** بعد.\nاختر **عرض محفظتي** من القائمة وأنشئ محفظتك.' };
  const f = findCompany(input);
  if (f.error) return f;
  const q = parseQty(qtyText, false, MAX_QTY);
  if (q.error) return q;

  const m = t.market[f.co.sym];
  const price = m.price, qty = q.value, total = price * qty;
  if (gt.acct.balance < total) {
    return { error: `رصيدك البنكي **غير كافي**.\nالإجمالي المطلوب: **${money(total)}** (${fmt(qty)} × ${fmt(price)})\nرصيدك الحالي: **${money(gt.acct.balance)}**.` };
  }
  gt.acct.balance -= total;
  const ref = genRef();
  pushTx(gt.acct, { type: 'trade_buy', amount: total, ref, note: `${fmt(qty)} × ${f.co.sym} @ ${fmt(price)}` });
  const h = (pf.holdings[f.co.sym] ||= { shares: 0, cost: 0 });
  h.shares += qty; h.cost += total;
  pf.log.unshift({ type: 'buy', sym: f.co.sym, qty, price, total, at: new Date().toISOString() });
  pf.log.length = Math.min(pf.log.length, TRADE_LOG);
  save(db);
  return { co: f.co, qty, price, total, balance: gt.acct.balance, ref, idr: gt.idr, acct: gt.acct, held: h.shares };
}

function opSell(g, u, input, qtyText) {
  const db = load();
  const gt = gate(db, g, u);
  if (gt.error) return gt;
  const t = tdb(db);
  const pf = t.portfolios[k(g, u)];
  if (!pf) return { error: 'ما عندك **محفظة** بعد.\nاختر **عرض محفظتي** من القائمة وأنشئ محفظتك.' };
  const f = findCompany(input);
  if (f.error) return f;
  const h = pf.holdings[f.co.sym];
  if (!h || h.shares < 1) return { error: `ما عندك أسهم في **${f.co.ar}**.` };
  const q = parseQty(qtyText, true, MAX_QTY);
  if (q.error) return q;
  const qty = q.all ? h.shares : q.value;
  if (qty > h.shares) return { error: `عندك **${fmt(h.shares)}** سهم فقط في **${f.co.ar}**.` };

  const m = t.market[f.co.sym];
  const price = m.price, total = price * qty;
  if (gt.acct.balance + total > MAX_BALANCE) return { error: 'ما نقدر نكمل البيع على هذا الحساب.' };
  const costPart = h.cost * (qty / h.shares);
  const pl = Math.round(total - costPart);
  h.shares -= qty; h.cost -= costPart;
  if (h.shares <= 0) delete pf.holdings[f.co.sym];
  pf.realized = (pf.realized || 0) + pl;
  gt.acct.balance += total;
  const ref = genRef();
  pushTx(gt.acct, { type: 'trade_sell', amount: total, ref, note: `${fmt(qty)} × ${f.co.sym} @ ${fmt(price)}` });
  pf.log.unshift({ type: 'sell', sym: f.co.sym, qty, price, total, pl, at: new Date().toISOString() });
  pf.log.length = Math.min(pf.log.length, TRADE_LOG);
  save(db);
  return { co: f.co, qty, price, total, pl, balance: gt.acct.balance, ref, idr: gt.idr, left: h.shares || 0 };
}

// تشغيل/إيقاف إشعار شركة (نفس الاسم مرة ثانية = إيقاف، و"الكل" = إيقاف كل الإشعارات)
function opToggleAlert(g, u, input) {
  const db = load();
  const gt = gate(db, g, u);
  if (gt.error) return gt;
  const t = tdb(db);
  const key = k(g, u);
  const q = norm(input);
  if (['الكل', 'كل', 'all'].includes(q)) {
    const had = t.alerts[key]?.syms?.length || 0;
    delete t.alerts[key];
    save(db);
    return { stopAll: true, had, syms: [], idr: gt.idr };
  }
  const f = findCompany(input);
  if (f.error) return f;
  const cur = t.alerts[key] || { userId: u, guildId: g, syms: [], fails: 0 };
  const on = !cur.syms.includes(f.co.sym);
  cur.syms = on ? [...cur.syms, f.co.sym] : cur.syms.filter(s => s !== f.co.sym);
  cur.fails = 0;
  if (cur.syms.length) t.alerts[key] = cur; else delete t.alerts[key];
  save(db);
  return { co: f.co, on, syms: cur.syms, price: t.market[f.co.sym].price, m: t.market[f.co.sym], idr: gt.idr };
}

// يستخدمه نظام حذف الشخصية: المحفظة تنحذف مع الحساب البنكي
function closePortfolioSync(db, guildId, userId) {
  const t = tdb(db);
  delete t.alerts[k(guildId, userId)]; // وإشعارات الأسهم
  const pf = t.portfolios[k(guildId, userId)];
  if (!pf) return null;
  delete t.portfolios[k(guildId, userId)];
  return pf;
}

/* ===================== الواجهات ===================== */
function tcard(desc, fields) {
  const e = new EmbedBuilder().setColor(COLOR).setAuthor({ name: BRAND }).setDescription(desc).setFooter(FOOTER).setTimestamp();
  if (fields?.length) e.addFields(fields);
  return e;
}

function menuRow() {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId('td_menu').setPlaceholder('اختر من قائمة التداول')
      .addOptions(
        { label: 'شراء أسهم', value: 'buy', description: 'اشترِ أسهم شركة بسعر السوق الحالي' },
        { label: 'بيع أسهم', value: 'sell', description: 'بع أسهمك بسعر السوق الحالي' },
        { label: 'عرض أسعار الشركات', value: 'prices', description: 'لوحة الأسعار الحالية مع الرسم البياني' },
        { label: 'عرض محفظتي', value: 'portfolio', description: 'أسهمك وأرباحك وخسائرك' },
        { label: 'تشغيل إشعار تداول', value: 'alert', description: 'يوصلك سعر سهم الشركة على الخاص (اكتبها مرة ثانية لإيقافها)' },
        { label: 'إعادة الاختيار', value: 'reset', description: 'ارجع القائمة لوضعها الأول' },
      ),
  );
}

function panelEmbed(hasBanner) {
  const e = tcard([
    '# __Drift Time Trading__',
    '## __نظام تداول دريفت تايم__',
    LINE,
    'أهلاً بك في **بورصة دريفت تايم**. تداول أسهم الشركات من حسابك البنكي.',
    '',
    '> ◆ **شراء أسهم**: اكتب اسم الشركة والكمية',
    '> ◆ **بيع أسهم**: اكتب اسم الشركة والكمية (أو `الكل`)',
    '> ◆ **عرض أسعار الشركات**: لوحة الأسعار والرسم البياني',
    '> ◆ **عرض محفظتي**: أسهمك والربح والخسارة',
    '> ◆ **تشغيل إشعار تداول**: سعر السهم يوصلك على الخاص، وتقدر تختار أكثر من شركة',
    '',
    '**الشركات المدرجة:**',
    ...COMPANIES.map(c => `> ${c.sym} | ${c.ar}`),
    LINE,
    `__الأسعار تبدأ من ${fmt(START_PRICE)} ريال دريفت تايمي وتصل حتى ${fmt(MAX_PRICE)} للسهم، وتتغير كل 30 ثانية__`,
    '__التداول لأصحاب الهويات والحسابات البنكية فقط__',
  ].join('\n'));
  if (hasBanner) e.setImage('attachment://banner.png');
  return e;
}

function modal(id, title, qtyLabel, qtyPh) {
  return new ModalBuilder().setCustomId(id).setTitle(title).addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('company').setLabel('اسم الشركة أو رمزها')
      .setStyle(TextInputStyle.Short).setRequired(true).setMinLength(2).setMaxLength(40).setPlaceholder('ARM / DRD / DRT / AAPL')),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('qty').setLabel(qtyLabel)
      .setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(12).setPlaceholder(qtyPh)),
  );
}

function alertModal() {
  return new ModalBuilder().setCustomId('td_alert').setTitle('إشعار تداول').addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('company').setLabel('اسم الشركة (أو الكل لإيقاف الكل)')
      .setStyle(TextInputStyle.Short).setRequired(true).setMinLength(2).setMaxLength(40).setPlaceholder('ARM / DRD / DRT / AAPL')),
  );
}

function alertEmbed(co, m, news) {
  const diff = m.price - m.prev, day = m.price - m.open;
  return tcard([
    '# __Price Alert__',
    '## __إشعار سعر السهم__',
    LINE,
    `**${co.ar}** (${co.sym})`,
    `سعر السهم الآن: **${money(m.price)}**`,
    LINE,
  ].join('\n'), [
    { name: 'آخر تغير', value: `${diff >= 0 ? '▲' : '▼'} ${signed(diff)} (${pctText(diff, m.price - diff)})`, inline: true },
    { name: 'التغير اليوم', value: pctText(day, m.open), inline: true },
    { name: 'أعلى / أدنى اليوم', value: `${fmt(m.high)} / ${fmt(m.low)}`, inline: true },
    ...(news ? [{ name: 'خبر', value: news }] : []),
  ]).setFooter({ text: 'DRF SYSTEM | لإيقاف الإشعار: تشغيل إشعار تداول ثم اكتب اسم الشركة مرة ثانية' });
}

function newsLines(t, n = 3) {
  return t.news.slice(0, n).map(x => `> ${x.up ? '▲' : '▼'} ${x.text}`);
}

function boardEmbed(t) {
  const lines = newsLines(t);
  return tcard([
    '# __Market Board__',
    '## __لوحة أسعار بورصة دريفت تايم__',
    LINE,
    lines.length ? '**آخر الأخبار:**' : '',
    ...lines,
    lines.length ? LINE : '',
    '__تتحدث الأسعار كل 30 ثانية__',
  ].filter(x => x !== '').join('\n')).setImage('attachment://market.png');
}

function textPricesEmbed(t) {
  return tcard('# __Market Prices__\n## __أسعار الشركات__\n' + LINE,
    COMPANIES.map(c => {
      const m = t.market[c.sym];
      return { name: `${c.sym} | ${c.ar}`, value: `**${money(m.price)}**\nالتغير اليوم: ${pctText(m.price - m.open, m.open)}\nأعلى: ${fmt(m.high)} | أدنى: ${fmt(m.low)}` };
    }));
}

function portfolioEmbed(t, gt, pf) {
  let value = 0, cost = 0;
  const fields = [];
  for (const [sym, h] of Object.entries(pf.holdings)) {
    const co = COMPANIES.find(c => c.sym === sym);
    if (!co) continue;
    const price = t.market[sym].price;
    const val = price * h.shares, c = Math.round(h.cost), pl = val - c;
    value += val; cost += c;
    fields.push({
      name: `${sym} | ${co.ar}`,
      value: [`الكمية: **${fmt(h.shares)}** سهم`, `متوسط الشراء: **${fmt(Math.round(h.cost / h.shares))}**`, `السعر الحالي: **${fmt(price)}**`,
        `القيمة: **${money(val)}**`, `الربح/الخسارة: **${signed(pl)}** (${pctText(pl, c)})`].join('\n'),
      inline: true,
    });
  }
  const unreal = value - cost;
  return tcard([
    '# __My Portfolio__',
    '## __محفظتي الاستثمارية__',
    LINE,
    `عزيزي العميل **${gt.idr.name}**،`,
    fields.length ? 'هذي أسهمك الحالية بأسعار السوق.' : 'ما عندك أسهم بعد. اشتر من خيار **شراء أسهم**.',
    LINE,
  ].join('\n'), [
    { name: 'القيمة السوقية للأسهم', value: money(value), inline: true },
    { name: 'ربح/خسارة غير محققة', value: `${signed(unreal)} (${pctText(unreal, cost)})`, inline: true },
    { name: 'ربح/خسارة محققة', value: signed(pf.realized || 0), inline: true },
    { name: 'رصيدك البنكي', value: money(gt.acct.balance), inline: true },
    { name: 'إجمالي ثروتك', value: money(gt.acct.balance + value), inline: true },
    { name: '\u200b', value: '\u200b', inline: true },
    ...fields,
    ...((t.alerts[k(gt.acct.guildId, gt.acct.userId)]?.syms?.length)
      ? [{ name: 'إشعاراتي', value: t.alerts[k(gt.acct.guildId, gt.acct.userId)].syms.join(' | ') }] : []),
  ]);
}

/* ===================== لوحة الأسعار (صورة) ===================== */
const esc = s => String(s).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));

function sparkline(hist, x, y, w, h, up) {
  const pts = hist.length > 1 ? hist : [hist[0], hist[0]];
  const lo = Math.min(...pts), hi = Math.max(...pts), span = hi - lo || 1;
  const xy = pts.map((p, i) => [x + (i / (pts.length - 1)) * w, y + h - ((p - lo) / span) * h]);
  const line = xy.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(' ');
  const area = `${x},${y + h} ${line} ${x + w},${y + h}`;
  const col = up ? '#e8e8e8' : '#8d8f92';
  const [lx, ly] = xy[xy.length - 1];
  return `<polygon points="${area}" fill="${col}" opacity="0.10"/>
    <polyline points="${line}" fill="none" stroke="${col}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="5" fill="${col}"/>`;
}

function buildBoardSvg(t) {
  const W = 1000, rowH = 112, top = 160, H = top + COMPANIES.length * (rowH + 14) + 70;
  const time = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const rows = COMPANIES.map((c, i) => {
    const m = t.market[c.sym];
    const y = top + i * (rowH + 14);
    const diff = m.price - m.open, up = diff >= 0;
    const col = up ? '#e8e8e8' : '#8d8f92';
    const tri = up
      ? `<polygon points="612,${y + 82} 624,${y + 98} 600,${y + 98}" fill="${col}"/>`
      : `<polygon points="600,${y + 82} 624,${y + 82} 612,${y + 98}" fill="${col}"/>`;
    const nameSize = c.ar.length > 14 ? 23 : 27;
    const priceText = fmt(m.price);
    const priceSize = priceText.length > 6 ? 31 : 38;
    return `
    <rect x="40" y="${y}" width="920" height="${rowH}" rx="16" fill="#2a2b2d" stroke="#4a4b4e" stroke-width="1.5"/>
    <text x="930" y="${y + 46}" text-anchor="end" font-size="${nameSize}" font-weight="bold" fill="#f2f2f2">${esc(c.ar)}</text>
    <text x="930" y="${y + 80}" text-anchor="end" font-size="17" fill="#9a9c9f" direction="ltr">${esc(c.sym)}  |  ${esc(c.en)}</text>
    <text x="625" y="${y + 58}" text-anchor="end" font-size="${priceSize}" font-weight="bold" fill="#ffffff">${priceText}</text>
    ${tri}
    <text x="590" y="${y + 98}" text-anchor="end" font-size="19" fill="${col}">${pctText(diff, m.open)}</text>
    <text x="415" y="${y + 44}" text-anchor="end" font-size="14" fill="#9a9c9f">أعلى  ${fmt(m.high)}</text>
    <text x="415" y="${y + 74}" text-anchor="end" font-size="14" fill="#9a9c9f">أدنى  ${fmt(m.low)}</text>
    ${sparkline(m.history, 64, y + 18, 240, rowH - 36, m.price >= (m.history[0] ?? m.price))}`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="DejaVu Sans">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3b3c3e"/><stop offset="1" stop-color="#1e1f21"/></linearGradient>
    <linearGradient id="hd" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8e9093"/><stop offset=".5" stop-color="#c2c4c7"/><stop offset="1" stop-color="#8e9093"/></linearGradient>
  </defs>
  <rect width="${W}" height="${H}" rx="26" fill="url(#bg)"/>
  <rect x="10" y="10" width="${W - 20}" height="${H - 20}" rx="20" fill="none" stroke="#9a9c9f" stroke-width="2"/>
  <rect x="24" y="24" width="${W - 48}" height="110" rx="14" fill="url(#hd)"/>
  <text x="500" y="82" text-anchor="middle" font-size="40" font-weight="bold" fill="#1d1d1f">بورصة دريفت تايم</text>
  <text x="500" y="114" text-anchor="middle" font-size="16" fill="#2c2c2e" letter-spacing="2">DRIFT TIME EXCHANGE  •  LIVE MARKET</text>
  ${rows}
  <line x1="60" y1="${H - 58}" x2="940" y2="${H - 58}" stroke="#6a6c6f" stroke-width="1"/>
  <text x="60" y="${H - 28}" font-size="17" fill="#8e9093" letter-spacing="2">DRF SYSTEM</text>
  <text x="940" y="${H - 28}" text-anchor="end" font-size="17" fill="#8e9093">آخر تحديث ${time}</text>
</svg>`;
}

function renderBoard(t) {
  const { Resvg } = require('@resvg/resvg-js');
  const resvg = new Resvg(buildBoardSvg(t), {
    font: {
      fontFiles: [findFile('fonts', 'DejaVuSans.ttf'), findFile('fonts', 'DejaVuSans-Bold.ttf')],
      loadSystemFonts: false,
      defaultFontFamily: 'DejaVu Sans',
    },
    fitTo: { mode: 'width', value: 1000 },
  });
  return resvg.render().asPng();
}

/* ===================== لوحة الأسعار المباشرة (تتحدث تلقائياً) ===================== */
let clientRef = null;
let updating = false;

async function updateBoards() {
  if (!clientRef || updating) return;
  updating = true;
  try {
    const db = load();
    const t = tdb(db);
    const entries = Object.entries(t.settings).filter(([, s]) => s.boardChannel);
    if (!entries.length) return;
    const png = renderBoard(t);
    for (const [gid, s] of entries) {
      try {
        const ch = await clientRef.channels.fetch(s.boardChannel);
        const payload = () => ({ embeds: [boardEmbed(t)], files: [new AttachmentBuilder(png, { name: 'market.png' })] });
        let done = false;
        if (s.boardMessageId) {
          try {
            const msg = await ch.messages.fetch(s.boardMessageId);
            await msg.edit({ ...payload(), attachments: [] });
            done = true;
          } catch (e) {
            if (e.code !== 10008) { console.error('تحديث لوحة الأسعار:', e.message); continue; } // غير "الرسالة انحذفت": ما نرسل من جديد
          }
        }
        if (!done) {
          const sent = await ch.send(payload());
          const fresh = load();
          tdb(fresh).settings[gid] = { ...tdb(fresh).settings[gid], boardMessageId: sent.id };
          save(fresh);
        }
      } catch (e) { console.error('لوحة الأسعار المباشرة:', e.message); }
    }
  } finally { updating = false; }
}

/* ===================== إشعارات الأسعار على الخاص ===================== */
let notifying = false;

async function notifyAlerts(info) {
  if (!clientRef || !info || notifying) return;
  notifying = true;
  try {
    const db = load();
    const t = tdb(db);
    const m = t.market[info.co.sym];
    const subs = Object.entries(t.alerts).filter(([, a]) => a.syms.includes(info.co.sym));
    const dead = []; // مشتركين ما عاد يستاهلون (هوية/حساب انحذف أو الخاص مقفل)
    const ok = new Set(), fail = new Set();
    for (const [key, a] of subs) {
      const idr = db.ids[key], acct = bank.api.bankDb(db).accounts[key];
      if (!idr || idr.status !== 'accepted' || !acct) { dead.push(key); continue; }
      try {
        const u = await clientRef.users.fetch(a.userId);
        await u.send({ embeds: [alertEmbed(info.co, m, info.news)] });
        ok.add(key);
      } catch { fail.add(key); }
      await new Promise(r => setTimeout(r, 250)); // نخفف الضغط على ديسكورد
    }
    if (dead.length || ok.size || fail.size) {
      const fresh = load(); const ft = tdb(fresh);
      for (const key of dead) delete ft.alerts[key];
      for (const key of ok) if (ft.alerts[key]) ft.alerts[key].fails = 0;
      for (const key of fail) {
        const a = ft.alerts[key]; if (!a) continue;
        a.fails = (a.fails || 0) + 1;
        if (a.fails >= 3) delete ft.alerts[key]; // الخاص مقفل: نوقف الإشعارات
      }
      save(fresh);
    }
  } finally { notifying = false; }
}

function start(client) {
  clientRef = client;
  const db = load(); tdb(db); save(db); // نتأكد إن السوق موجود
  setInterval(async () => {
    try {
      const info = tick();
      await updateBoards().catch(e => console.error('لوحة الأسعار:', e.message));
      await notifyAlerts(info);
    } catch (e) { console.error('خطأ بحركة السوق:', e); }
  }, TICK_MS);
  console.log('سوق الأسهم شغال (تحديث كل 30 ثانية)');
}

/* ===================== التفاعلات ===================== */
async function sendPanel(i) {
  const ch = i.options.getChannel('الروم') || i.channel;
  const bn = banner('banner-trading.png');
  try {
    await ch.send({ embeds: [panelEmbed(!!bn)], components: [menuRow()], files: bn ? [new AttachmentBuilder(bn, { name: 'banner.png' })] : [] });
  } catch (e) {
    console.error('فشل إرسال بنل التداول:', e.message);
    return i.reply({ content: 'ما قدرت أرسل في هذا الروم (تأكد من صلاحيات البوت).', flags: EPH });
  }
  return i.reply({ content: `تم إرسال بنل التداول في ${ch}`, flags: EPH });
}

async function handleCommand(i) {
  if (i.commandName === 'التداول') { await sendPanel(i); return true; }
  if (i.commandName === 'تحديد-روم-الاسهم') {
    const ch = i.options.getChannel('الروم');
    const db = load();
    tdb(db).settings[i.guild.id] = { boardChannel: ch.id }; // رسالة جديدة للروم الجديد
    save(db);
    await i.reply({ content: `تم تحديد ${ch} كروم لوحة الأسعار المباشرة. راح تظهر خلال ثواني.`, flags: EPH });
    updateBoards().catch(e => console.error(e.message));
    return true;
  }
  if (i.commandName === 'تغيير-سعر-سهم') {
    if (!i.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      await i.reply({ embeds: [errEmbed('هذا الأمر للإدارة فقط.')], flags: EPH });
      return true;
    }
    const r = opSetPrice(i.options.getString('الشركة'), i.options.getInteger('السعر'), i.options.getString('الخبر'));
    if (r.error) { await i.reply({ embeds: [errEmbed(r.error)], flags: EPH }); return true; }
    const diff = r.price - r.before;
    await i.reply({
      embeds: [tcard([
        '# __Price Updated__',
        '## __تم تغيير سعر السهم__',
        LINE,
        `**${r.co.ar}** (${r.co.sym})`,
        LINE,
      ].join('\n'), [
        { name: 'السعر السابق', value: money(r.before), inline: true },
        { name: 'السعر الجديد', value: money(r.price), inline: true },
        { name: 'التغير', value: `${diff >= 0 ? '▲' : '▼'} ${signed(diff)} (${pctText(diff, r.before)})`, inline: true },
        ...(r.news ? [{ name: 'الخبر', value: r.news }] : []),
      ])],
      flags: EPH,
    });
    // تحديث اللوحة وإشعار المشتركين بدون ما ننتظر
    updateBoards().catch(e => console.error('لوحة الأسعار:', e.message));
    notifyAlerts({ co: r.co, news: r.news }).catch(e => console.error('إشعارات الأسعار:', e.message));
    await blog(i.guild, 'تداول | تغيير سعر سهم يدوي', [
      { name: 'الإداري', value: `<@${i.user.id}>`, inline: true },
      { name: 'الشركة', value: `${r.co.sym} | ${r.co.ar}`, inline: true },
      { name: 'السعر', value: `${fmt(r.before)} ← ${fmt(r.price)}`, inline: true },
      ...(r.news ? [{ name: 'الخبر', value: r.news }] : []),
    ]);
    return true;
  }
  return false;
}

async function handleMenu(i) {
  const choice = i.values[0];
  const resetMenu = () => i.message.edit({ components: [menuRow()] }).catch(() => {});

  if (choice === 'reset') {
    await i.reply({ content: 'تم إعادة الاختيار.', flags: EPH });
    return resetMenu();
  }

  if (choice === 'prices') {
    await i.deferReply({ flags: EPH });
    resetMenu();
    const db = load(); const t = tdb(db); save(db);
    try {
      const png = renderBoard(t);
      return i.editReply({ embeds: [boardEmbed(t)], files: [new AttachmentBuilder(png, { name: 'market.png' })] });
    } catch (e) {
      console.error('فشل رسم لوحة الأسعار:', e.message);
      return i.editReply({ embeds: [textPricesEmbed(t)] });
    }
  }

  const db = load();
  const gt = gate(db, i.guild.id, i.user.id);
  if (gt.error) { resetMenu(); return i.reply({ embeds: [errEmbed(gt.error)], flags: EPH }); }
  const t = tdb(db);
  const pf = t.portfolios[k(i.guild.id, i.user.id)];

  if (choice === 'portfolio') {
    resetMenu();
    if (!pf) {
      return i.reply({
        embeds: [tcard('# __Create Portfolio__\n## __إنشاء محفظة استثمارية__\n' + LINE + '\nما عندك محفظة بعد.\nاضغط الزر بالأسفل لإنشاء محفظتك وابدأ التداول.\n' + LINE)],
        components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('td_create').setLabel('إنشاء محفظة').setStyle(ButtonStyle.Secondary))],
        flags: EPH,
      });
    }
    return i.reply({ embeds: [portfolioEmbed(t, gt, pf)], flags: EPH });
  }

  if (choice === 'alert') {
    resetMenu();
    return i.showModal(alertModal());
  }

  if (choice === 'buy' || choice === 'sell') {
    resetMenu();
    if (!pf) return i.reply({ embeds: [errEmbed('ما عندك **محفظة** بعد.\nاختر **عرض محفظتي** من القائمة وأنشئ محفظتك أول.')], flags: EPH });
    return choice === 'buy'
      ? i.showModal(modal('td_buy', 'شراء أسهم', 'عدد الأسهم', 'مثال: 10'))
      : i.showModal(modal('td_sell', 'بيع أسهم', 'عدد الأسهم (أو اكتب: الكل)', 'مثال: 5'));
  }
}

async function handleCreatePortfolio(i) {
  const r = opCreatePortfolio(i.guild.id, i.user.id);
  if (r.error) return i.update({ embeds: [errEmbed(r.error)], components: [] });
  await i.update({ embeds: [portfolioEmbed(r.t, r.gt, r.pf)], components: [] });
  return blog(i.guild, 'إنشاء محفظة تداول', [{ name: 'العميل', value: `<@${i.user.id}>\n${r.gt.idr.name}`, inline: true }]);
}

async function handleAlert(i) {
  await i.deferReply({ flags: EPH });
  const r = opToggleAlert(i.guild.id, i.user.id, i.fields.getTextInputValue('company'));
  if (r.error) return i.editReply({ embeds: [errEmbed(r.error)] });

  if (r.stopAll) {
    return i.editReply({ embeds: [tcard(`# __Alerts Off__\n## __تم إيقاف كل الإشعارات__\n${LINE}\n${r.had ? `تم إيقاف **${r.had}** إشعار.` : 'ما كان عندك إشعارات شغالة.'}\n${LINE}`)] });
  }

  if (r.on) {
    // نجرب نرسل لك أول إشعار فوراً عشان نتأكد إن الخاص مفتوح
    try {
      await i.user.send({ embeds: [alertEmbed(r.co, r.m, null)] });
    } catch {
      opToggleAlert(i.guild.id, i.user.id, r.co.sym); // نرجع نلغي التشغيل
      return i.editReply({ embeds: [errEmbed('ما قدرت أرسل لك بالخاص. افتح الرسائل الخاصة من إعدادات الخصوصية وجرب مرة ثانية.')] });
    }
  }

  await i.editReply({
    embeds: [tcard([
      r.on ? '# __Alert On__' : '# __Alert Off__',
      r.on ? '## __تم تشغيل إشعار التداول__' : '## __تم إيقاف إشعار التداول__',
      LINE,
      `عزيزي العميل **${r.idr.name}**،`,
      r.on ? `راح يوصلك سعر سهم **${r.co.ar}** على الخاص كل ما تغير.` : `تم إيقاف إشعارات **${r.co.ar}**.`,
      '',
      `**شركاتك المتابعة:** ${r.syms.length ? r.syms.join(' | ') : 'لا يوجد'}`,
      LINE,
      '__تقدر تتابع أكثر من شركة. اكتب اسم شركة شغالة مرة ثانية لإيقافها، أو اكتب الكل__',
    ].join('\n'))],
  });
  return blog(i.guild, r.on ? 'تداول | تشغيل إشعار سهم' : 'تداول | إيقاف إشعار سهم', [
    { name: 'العميل', value: `<@${i.user.id}>\n${r.idr.name}`, inline: true },
    { name: 'الشركة', value: `${r.co.sym} | ${r.co.ar}`, inline: true },
  ]);
}

async function handleOrder(i) {
  const buy = i.customId === 'td_buy';
  await i.deferReply({ flags: EPH });
  const company = i.fields.getTextInputValue('company');
  const qty = i.fields.getTextInputValue('qty');
  const r = buy ? opBuy(i.guild.id, i.user.id, company, qty) : opSell(i.guild.id, i.user.id, company, qty);
  if (r.error) return i.editReply({ embeds: [errEmbed(r.error)] });

  const fields = [
    { name: 'الشركة', value: `${r.co.sym} | ${r.co.ar}`, inline: true },
    { name: 'الكمية', value: `${fmt(r.qty)} سهم`, inline: true },
    { name: 'سعر السهم', value: money(r.price), inline: true },
    { name: buy ? 'إجمالي الشراء' : 'إجمالي البيع', value: money(r.total), inline: true },
    { name: 'رصيدك البنكي الآن', value: money(r.balance), inline: true },
    { name: 'رقم العملية', value: `\`${r.ref}\``, inline: true },
  ];
  if (!buy) fields.splice(4, 0, { name: 'الربح/الخسارة', value: `${signed(r.pl)} ريال دريفت تايمي`, inline: true });

  await i.editReply({
    embeds: [tcard([
      buy ? '# __Purchase Confirmation__' : '# __Sale Confirmation__',
      buy ? '## __تم تنفيذ أمر الشراء__' : '## __تم تنفيذ أمر البيع__',
      LINE,
      `عزيزي العميل **${r.idr.name}**،`,
      buy ? `تم شراء **${fmt(r.qty)}** سهم من **${r.co.ar}** بسعر السوق.` : `تم بيع **${fmt(r.qty)}** سهم من **${r.co.ar}** بسعر السوق.`,
      LINE,
    ].join('\n'), fields)],
  });
  return blog(i.guild, buy ? 'تداول | شراء أسهم' : 'تداول | بيع أسهم', [
    { name: 'العميل', value: `<@${i.user.id}>\n${r.idr.name}`, inline: true },
    { name: 'الشركة', value: `${r.co.sym} | ${r.co.ar}`, inline: true },
    { name: 'الكمية', value: fmt(r.qty), inline: true },
    { name: 'السعر', value: money(r.price), inline: true },
    { name: 'الإجمالي', value: money(r.total), inline: true },
  ]);
}

async function handle(i) {
  if (i.isChatInputCommand()) return handleCommand(i);
  if (i.isStringSelectMenu() && i.customId === 'td_menu') { await handleMenu(i); return true; }
  if (i.isButton() && i.customId === 'td_create') { await handleCreatePortfolio(i); return true; }
  if (i.isModalSubmit() && (i.customId === 'td_buy' || i.customId === 'td_sell')) { await handleOrder(i); return true; }
  if (i.isModalSubmit() && i.customId === 'td_alert') { await handleAlert(i); return true; }
  return false;
}

module.exports = {
  commands, handle, start, closePortfolioSync,
  _t: { setClient: c => { clientRef = c; }, tick, opSetPrice, tdb, opBuy, opSell, opCreatePortfolio, opToggleAlert, notifyAlerts, findCompany, buildBoardSvg, COMPANIES, MAX_PRICE, MIN_PRICE },
};
