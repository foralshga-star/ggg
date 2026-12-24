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

const FOUNDER_SHARE = 0;      // لا تُنشأ أموال جديدة عند شراء أسهم شركة يملكها اللاعب
const LEGACY_FOUNDER_SHARE = 0.75; // لتفسير سجلات الاسترداد القديمة فقط
// شركات ترتفع أكثر من المعتاد (احتمال صعود أعلى + حركة صعود أقوى + نزول أخف)
const BOOSTED = {}; // لا توجد شركات بارتفاع نقدي أو اتجاه صعود مضمون
const COMPANY_TAX = 250000;            // ضريبة الدولة على الشركة الكبيرة (تنضاف لضرائب صاحبها)
const COMPANY_TAX_PRICE = 100000;      // الشركة اللي سعر سهمها وصل هذا الرقم أو أكثر
const COMPANY_TAX_EARNINGS = 100000;   // أو اللي إيراداتها (شراء الناس + قسمة الارتفاع) وصلت هذا الرقم أو أكثر
const MAX_OWNER_COMPANIES = 5; // أقصى شركات أسهم للشخص الواحد
const MAX_COMPANIES = 12;     // أقصى عدد شركات بالسوق
const START_PRICE = 100;      // سعر البداية لكل سهم
const MIN_PRICE = 10;         // أقل سعر للسهم
const MAX_PRICE = 100000;     // أعلى سعر للسهم
const TICK_MS = 30 * 1000;    // كل كم ثانية يتغير سهم
const HISTORY = 60;           // عدد نقاط الرسم البياني المحفوظة
const MAX_QTY = 1000;         // أقصى كمية للأمر الواحد لتقليل التداول السريع
const TRADE_LOG = 1000;       // عدد العمليات المحفوظة لكل محفظة (يستخدمها استرداد الأموال)
const RISE_BIAS = 0;          // لا يوجد ميل صعود مضمون للسوق
const RISE_BOOST = 0;         // لا يوجد تضخيم تلقائي لحركات الصعود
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

/* ===================== الأوامر ===================== */
const adminOnly = b => b.setDefaultMemberPermissions(PermissionFlagsBits.Administrator);
const commands = [
  adminOnly(new SlashCommandBuilder().setName('التداول')
    .setDescription('إرسال بنل نظام تداول دريفت تايم في الروم')
    .addChannelOption(o => o.setName('الروم').setDescription('الروم اللي يرسل فيه (اختياري)').addChannelTypes(ChannelType.GuildText))),
  adminOnly(new SlashCommandBuilder().setName('تحديد-روم-الاسهم')
    .setDescription('تحديد روم لوحة الأسعار المباشرة (تتحدث كل 30 ثانية)')
    .addChannelOption(o => o.setName('الروم').setDescription('روم لوحة الأسعار').setRequired(true).addChannelTypes(ChannelType.GuildText))),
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
  t.market ||= {}; t.portfolios ||= {}; t.settings ||= {}; t.news ||= []; t.alerts ||= {}; t.companies ||= [];
  for (const c of t.companies) if (!COMPANIES.some(x => x.sym === c.sym)) COMPANIES.push(c); // شركات المستثمرين
  for (const c of COMPANIES) {
    if (!t.market[c.sym]) {
      t.market[c.sym] = {
        price: START_PRICE, prev: START_PRICE, open: START_PRICE, high: START_PRICE, low: START_PRICE,
        trend: 0, history: [START_PRICE], dayKey: dayKey(), updatedAt: new Date().toISOString(),
      };
    }
  }
  return t;
}

function autoSym(name) {
  const latin = name.toUpperCase().replace(/[^A-Z ]/g, '').trim();
  let base = latin.split(' ').filter(Boolean).map(w => w[0]).join('');
  if (base.length < 3) base = latin.replace(/ /g, '').slice(0, 4);
  base = base.slice(0, 4);
  if (base.length >= 2 && !COMPANIES.some(c => c.sym === base)) return base;
  for (let i = 0; i < 500; i++) {
    const r = Array.from({ length: 3 }, () => String.fromCharCode(65 + crypto.randomInt(26))).join('');
    if (!COMPANIES.some(c => c.sym === r)) return r;
  }
  return 'C' + crypto.randomInt(1000, 9999);
}

// إضافة شركة تداول جديدة من نظام المستثمرين
function opAddCompany(g, u, { name, sym, price }) {
  const db = load();
  const t = tdb(db);
  name = String(name || '').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 40) return { error: 'اسم الشركة لازم يكون من **2 إلى 40** حرف.' };
  if (t.companies.filter(c => c.owner === u && c.guildId === g).length >= MAX_OWNER_COMPANIES) return { error: `وصلت للحد الأقصى من شركات الأسهم (**${MAX_OWNER_COMPANIES}** شركات لكل مستثمر).` };
  if (COMPANIES.length >= MAX_COMPANIES) return { error: `سوق الأسهم وصل للحد الأقصى (**${MAX_COMPANIES}** شركات).` };
  const p = Math.round(Number(price));
  if (!Number.isFinite(p) || p < MIN_PRICE || p > MAX_PRICE) return { error: `سعر البداية لازم يكون بين **${fmt(MIN_PRICE)}** و **${fmt(MAX_PRICE)}**.` };
  let s = String(sym || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
  if (sym && String(sym).trim() && s.length < 2) return { error: 'رمز الشركة لازم يكون **حرفين إنجليزيين** على الأقل (أو اتركه فاضي).' };
  if (!s) s = autoSym(name);
  if (COMPANIES.some(c => c.sym === s)) return { error: `الرمز **${s}** مستخدم. اختر رمز ثاني.` };
  if (COMPANIES.some(c => norm(c.ar) === norm(name) || norm(c.en) === norm(name))) return { error: 'يوجد شركة بنفس الاسم في السوق.' };
  const co = { sym: s, ar: name, en: s, alias: [norm(name)], owner: u, guildId: g, createdAt: new Date().toISOString() };
  t.companies.push(co);
  COMPANIES.push(co);
  tdb(db); // ينشئ سجل السوق للشركة
  const m = t.market[s];
  m.price = m.prev = m.open = m.high = m.low = p; m.history = [p];
  save(db);
  return { co, price: p };
}

function portfolioSummary(db, g, u) {
  const t = tdb(db);
  const pf = t.portfolios[k(g, u)];
  if (!pf) return null;
  let value = 0, cost = 0;
  const rows = [];
  for (const [sym, h] of Object.entries(pf.holdings)) {
    const co = COMPANIES.find(c => c.sym === sym);
    const val = (t.market[sym]?.price || 0) * h.shares;
    value += val; cost += Math.round(h.cost);
    rows.push({ sym, ar: co?.ar || sym, shares: h.shares, value: val, pl: val - Math.round(h.cost) });
  }
  return { value, cost, realized: pf.realized || 0, rows };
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
function tick() {
  const db = load();
  const t = tdb(db);
  const co = COMPANIES[crypto.randomInt(COMPANIES.length)];
  const m = t.market[co.sym];

  const dk = dayKey();
  if (m.dayKey !== dk) { m.dayKey = dk; m.open = m.price; m.high = m.price; m.low = m.price; }

  // مساحة الصعود: 1 عند سعر البداية وتقل لين توصل 0 عند أعلى سعر (عشان السهم ما يلزق بالسقف بسرعة)
  const room = clamp(1 - Math.log(m.price / START_PRICE) / Math.log(MAX_PRICE / START_PRICE), 0, 1);

  // اتجاه عام بطيء يتغير مع الوقت (يعطي حركة أقرب للسوق الحقيقي)
  m.trend = clamp(m.trend * 0.96 + (Math.random() - 0.5) * 0.6, -1, 1); // موجات قوية تستمر شوي
  let pUp = 0.50 + RISE_BIAS * room + 0.30 * m.trend;
  if (m.price > MAX_PRICE * 0.7) pUp -= 0.25; // قرب السقف ينزل أكثر
  if (m.price < 30) pUp += 0.3;               // قرب القاع يطلع أكثر
  const bst = BOOSTED[co.sym];                // شركات مميزة (مثل DTN) ترتفع أكثر من المعتاد
  if (bst) pUp += bst.pUp;
  let up = Math.random() < pUp;

  let pct = 0.01 + Math.random() * Math.random() * 0.12; // حركة قوية: من 1% لين 13%
  let isNews = false;
  if (Math.random() < 0.08) { // خبر قوي (ارتفاع أو نزول)
    pct = 0.15 + Math.random() * 0.25; isNews = true;
    up = Math.random() < 0.5 + 0.03 * room + (bst ? bst.news : 0);
  }
  pct *= up ? (1 + RISE_BOOST * room) * (bst ? bst.up : 1) : (bst ? bst.down : 1); // الصعود والنزول متوازنين (إلا الشركات المميزة)
  let np = Math.round(m.price * (1 + (up ? pct : -pct) + (bst ? bst.drift : 0))); // الشركات المميزة: دفعة صعود ثابتة بكل حركة
  if (np === m.price) np += up ? 1 : -1;
  np = clamp(np, MIN_PRICE, MAX_PRICE);

  let newsText = null;
  if (isNews && np !== m.price) {
    const pool = np > m.price ? NEWS_UP : NEWS_DOWN;
    newsText = pool[crypto.randomInt(pool.length)].replace('{n}', co.ar);
    t.news.unshift({ sym: co.sym, up: np > m.price, text: newsText, at: new Date().toISOString() });
    t.news.length = Math.min(t.news.length, 10);
  }

  const before = m.price;
  m.prev = m.price; m.price = np;
  m.high = Math.max(m.high, np); m.low = Math.min(m.low, np);
  m.history.push(np);
  if (m.history.length > HISTORY) m.history.splice(0, m.history.length - HISTORY);
  m.updatedAt = new Date().toISOString();

  // ارتفاع سعر السهم يرفع قيمة المحفظة فقط؛ لا يُحوّل إلى أموال نقدية للمؤسس.
  save(db);
  return { co, before, price: np, open: m.open, high: m.high, low: m.low, news: newsText };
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
  // قيمة الشراء لا تُدفع للمؤسس؛ تبقى خارج أرصدة اللاعبين لمنع تدوير الشراء والبيع لتوليد المال.
  const founder = null;
  pf.log.unshift({ type: 'buy', sym: f.co.sym, qty, price, total, paid: founder ? founder.pay : 0, to: founder ? founder.userId : null, at: new Date().toISOString() });
  pf.log.length = Math.min(pf.log.length, TRADE_LOG);
  save(db);
  return { co: f.co, qty, price, total, balance: gt.acct.balance, ref, idr: gt.idr, acct: gt.acct, held: h.shares, founder };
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
  const price = m.price, gross = price * qty;
  const fee = Math.ceil(gross * 0.20); // رسوم تداول 20% تمنع تدوير الشراء والبيع السريع
  const total = gross - fee;
  if (gt.acct.balance + total > MAX_BALANCE) return { error: 'ما نقدر نكمل البيع على هذا الحساب.' };
  const costPart = h.cost * (qty / h.shares);
  const pl = Math.round(total - costPart);
  h.shares -= qty; h.cost -= costPart;
  if (h.shares <= 0) delete pf.holdings[f.co.sym];
  pf.realized = (pf.realized || 0) + pl;
  gt.acct.balance += total;
  const tax = pl > 0 ? bank.api.addTax(gt.acct, pl) : 0; // ضريبة الدولة 25% من الربح بعد رسوم التداول
  const ref = genRef();
  pushTx(gt.acct, { type: 'trade_sell', amount: total, ref, note: `${fmt(qty)} × ${f.co.sym} @ ${fmt(price)} | رسوم 20%: ${fmt(fee)}` });
  pf.log.unshift({ type: 'sell', sym: f.co.sym, qty, price, gross, fee, total, pl, at: new Date().toISOString() });
  pf.log.length = Math.min(pf.log.length, TRADE_LOG);
  save(db);
  return { co: f.co, qty, price, total, pl, tax, balance: gt.acct.balance, ref, idr: gt.idr, left: h.shares || 0 };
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

// رسالة لصاحب الشركة لما يرتفع سهمه (قسمة الارتفاع)
async function notifyOwner(info) {
  if (!clientRef || !info?.owner) return;
  const o = info.owner;
  const e = tcard([
    '# __Company Rise Share__',
    '## __قسمة ارتفاع سهم شركتك__',
    LINE,
    `ارتفع سهم **${info.co.ar}** (${info.co.sym}) من **${fmt(info.before)}** إلى **${fmt(info.price)}** للسهم (**+${fmt(o.pay)}**).`,
    `نزلت قيمة الارتفاع **${money(o.pay)}** في حسابك البنكي.`,
    o.tax > 0 ? `ضريبة الدولة المستحقة عليها: **${money(o.tax)}** (ادفعها من نظام المستثمرين خلال 24 ساعة).` : '',
    LINE,
  ].filter(Boolean).join('\n'), [{ name: 'رصيدك البنكي', value: money(o.balance), inline: true }]);
  try { const u = await clientRef.users.fetch(o.userId); await u.send({ embeds: [e] }); } catch { /* الخاص مقفل */ }
}

/* ===================== لوحة مالك البوت (خاص) - تغيير الأسعار بصمت ===================== */
let ownerIdsCache = null;
async function botOwnerIds() {
  if (ownerIdsCache?.size) return ownerIdsCache;
  const ids = new Set((process.env.OWNER_ID || '').split(',').map(s => s.trim()).filter(Boolean));
  try {
    const app = await clientRef.application.fetch();
    const o = app.owner;
    if (o) ids.add(o.ownerId || o.id); // لو البوت لفريق نأخذ مالك الفريق
  } catch { /* نكتفي بـ OWNER_ID */ }
  ownerIdsCache = ids;
  return ids;
}
const isBotOwner = async userId => (await botOwnerIds()).has(userId);

function ownerPanel(t, last) {
  const cos = COMPANIES;
  const e = tcard([
    '# __Owner Console__',
    '## __لوحة مالك البوت__',
    LINE,
    'اختر شركة من القائمة وغيّر سعر سهمها، أو اختر **إرسال رسالة** لأي شخص.',
    'اكتب **رقم** (مثل `15000`) أو **نسبة** (مثل `+10%` أو `-5%`).',
    '**التغيير صامت:** ما ينسجل بأي لوق وما يوصل إشعارات ولا أخبار ولا قسمة ارتفاع.',
    LINE,
    last ? `آخر عملية: **${last}**` : '',
  ].filter(Boolean).join('\n'), cos.map(c => ({ name: `${c.sym} | ${c.ar}`, value: `**${fmt(t.market[c.sym].price)}**`, inline: true })));
  const row = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId('own_pick').setPlaceholder('اختر الشركة').addOptions(
      [{ label: 'إرسال رسالة', value: '__dm', description: 'رسالة مزخرفة بالخاص لأي شخص' },
        { label: 'ضرائب شركات', value: '__tax', description: `فرض ${fmt(COMPANY_TAX)} ضريبة على الشركات الكبيرة` },
        { label: 'ضرائب جميع القطاعات', value: '__sectortax', description: 'نفط وعقارات وسيارات واتصالات وأسهم — اختر القطاع والشركات والمبلغ' },
        { label: 'ضريبة شركات الأسهم (قديم)', value: '__ctax', description: 'اختيار شركات سوق الأسهم فقط' },
        { label: 'سحب فلوس لاعب', value: '__claw', description: 'استرداد الفلوس اللي دخلت من لاعب لغيره' },
        { label: 'كشف أرصدة جميع الحسابات', value: '__balances', description: 'عرض البنك والكاش والإجمالي لكل صاحب حساب بنكي' },
        { label: 'كشف حركة أموال شخصية', value: '__audit', description: 'كل العمليات المالية المسجلة: دخلت، خرجت، مشتريات، أسهم وتحويلات' },
        { label: 'حذف شركة إنتاج', value: '__delco', description: 'حذف الشركة ومخزون مواردها وطلبات النقل المرتبطة بها' },
        { label: 'تصفير شامل للاعب', value: '__fullreset', description: 'حذف أموال اللاعب وهويته وعقاراته وشركاته وكل ممتلكاته' },
        { label: 'حذف شركة أسهم', value: '__delstock', description: 'حذف شركة من سوق الأسهم وإزالة أسهمها من المحافظ' },
        { label: 'إعطاء مخدرات', value: '__givedrug', description: 'تعطي لاعب كمية مخدرات بالآيدي' },
        { label: 'إعطاء هوية', value: '__giveid', description: 'تصدر هوية مقبولة لأي شخص بالآيدي ومعلوماته' },
        ...cos.slice(0, 13).map(c => ({ label: `${c.sym} | ${c.ar}`.slice(0, 100), value: c.sym, description: `السعر الحالي: ${fmt(t.market[c.sym].price)}` }))]));
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('own_cash').setLabel('سحب كاش').setStyle(ButtonStyle.Secondary));
  return { embeds: [e], components: [row, row2] };
}

/* سحب كاش صامت: بدون إشعار لصاحب الحساب وبدون أي سجل أو لوق */
async function handleOwnerCash(i) {
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.' });
  if (i.isButton()) {
    return i.showModal(new ModalBuilder().setCustomId('own_cashq').setTitle('سحب كاش').addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('user').setLabel('آيدي الشخص (ديسكورد)').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(40)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('amount').setLabel('المبلغ (أو اكتب الكل)').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(20)),
    ));
  }
  const say = text => i.reply({ content: text, ephemeral: true });
  const uid = i.fields.getTextInputValue('user').match(/\d{15,22}/)?.[0];
  if (!uid) return say('اكتب آيدي صحيح.');
  const db = load();
  const mine = Object.values(bank.api.bankDb(db).accounts || {}).filter(a => a && a.userId === uid);
  const acct = mine.find(a => a.guildId === process.env.GUILD_ID && Number(a.cash) > 0) || mine.sort((a, b) => (Number(b.cash) || 0) - (Number(a.cash) || 0))[0];
  if (!acct) return say('ما عنده حساب بنكي.');
  const cash = Number(acct.cash) || 0;
  const raw = i.fields.getTextInputValue('amount').trim();
  let amount = cash;
  if (raw !== 'الكل') {
    const q = bank.api.parseAmount(raw, 1e15, 'المبلغ كبير جداً.');
    if (q.error) return say(q.error);
    amount = q.value;
  }
  if (!cash) return say('ما عنده كاش.');
  if (amount > cash) return say(`كاشه أقل من المبلغ. عنده: ${fmt(cash)}`);
  acct.cash = cash - amount;
  save(db);
  return say(`تم سحب ${fmt(amount)} من كاش <@${uid}>. المتبقي: ${fmt(acct.cash)}`);
}

// المالك يرسل -drft بالخاص للبوت
async function handleOwnerMessage(message) {
  if (!clientRef || !(await isBotOwner(message.author.id))) return false; // غير المالك: تجاهل تام
  const db = load(); const t = tdb(db); save(db);
  await message.channel.send(ownerPanel(t));
  return true;
}

async function handleOwnerPick(i) {
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.' });
  if (i.values[0] === '__audit') {
    return i.showModal(new ModalBuilder().setCustomId('own_audit').setTitle('كشف حركة أموال شخصية').addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('search').setLabel('هوية أو آيبان أو آيدي ديسكورد').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(80).setPlaceholder('اسم الهوية أو رقمها أو الآيبان أو آيدي ديسكورد')),
    ));
  }
  if (i.values[0] === '__fullreset') {
    return i.showModal(new ModalBuilder().setCustomId('own_fullreset').setTitle('تصفير شامل للاعب').addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('search').setLabel('هوية أو آيبان أو آيدي ديسكورد').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(80).setPlaceholder('اسم الهوية أو رقمها أو الآيبان أو آيدي ديسكورد')),
    ));
  }
  if (i.values[0] === '__givedrug') {
    const drugs = require('./crime').DRUGS;
    return i.reply({ embeds: [tcard(['# __Give Drugs__', '## __إعطاء مخدرات__', LINE, 'اختر نوع المخدر، بعدها تكتب آيدي الشخص والكمية.'].join('\n'))], ephemeral: true, components: [
      new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('own_givedrugpick').setPlaceholder('اختر المخدر')
        .addOptions(drugs.slice(0, 25).map(d => ({ label: d.name, value: d.id })))),
    ] });
  }
  if (i.values[0] === '__giveid') {
    return i.showModal(new ModalBuilder().setCustomId('own_giveid').setTitle('إعطاء هوية').addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('user').setLabel('آيدي الشخص (ديسكورد)').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(40).setPlaceholder('مثال: 123456789012345678')),
    ));
  }
  if (i.values[0] === '__delstock') {
    const db = load(), list = (db.trade?.companies || []);
    if (!list.length) return i.reply({ content: 'ما فيه شركات أسهم مملوكة للاعبين للحذف.', ephemeral: true });
    const opts = list.slice(0, 25).map(c => ({ label: `${c.ar || c.en || c.sym} (${c.sym})`.slice(0, 100), value: c.sym, description: `المالك: ${c.owner || 'غير معروف'}`.slice(0, 100) }));
    return i.reply({ embeds: [tcard(['# __Delete Stock Company__', '## __حذف شركة أسهم__', LINE, 'اختر شركة الأسهم. سيتم حذف سجل الشركة وسعرها وإزالة رمزها من جميع محافظ المستثمرين؛ لا يتم رد قيمة الأسهم.', '**الحذف نهائي.**'].join('\n'))], components: [new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('own_delstockpick').setPlaceholder('اختر شركة الأسهم').addOptions(opts))], ephemeral: true });
  }
  if (i.values[0] === '__dm') {
    return i.showModal(new ModalBuilder().setCustomId('own_dm').setTitle('إرسال رسالة').addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('user').setLabel('الشخص (ايدي ديسكورد أو اسم هويته)')
        .setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(60).setPlaceholder('مثال: 123456789012345678')),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('title').setLabel('العنوان (يظهر فوق الرسالة)')
        .setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('body').setLabel('نص الرسالة')
        .setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1800)),
    ));
  }
  if (i.values[0] === '__delco') {
    const db0 = load();
    const list = Object.values(db0.cos?.companies || {});
    if (!list.length) return i.update({ content: 'ما فيه شركات إنتاج مسجلة للحذف.', embeds: [], components: [] });
    const options = list.slice(0, 25).map(c => ({
      label: `${c.name || 'شركة بدون اسم'} (${c.sector || 'غير محدد'})`.slice(0, 100),
      value: String(c.id),
      description: `المالك: ${c.owner || 'غير معروف'} | الموارد: ${Object.values(c.inv?.res || {}).reduce((n, x) => n + (Number(x.qty) || 0), 0)}`.slice(0, 100),
    }));
    return i.reply({
      embeds: [tcard(['# __Delete Production Company__', '## __حذف شركة إنتاج__', LINE,
        'اختر الشركة المراد حذفها. سيُحذف معها مخزون الموارد والمنتجات وطلبات التصدير/النقل المعلّقة التابعة لها.',
        '**تنبيه:** الحذف نهائي ولا يمكن التراجع عنه.',
        list.length > 25 ? `يتم عرض أول 25 شركة من أصل ${fmt(list.length)}.` : '', LINE].filter(Boolean).join('\n'))],
      components: [new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder().setCustomId('own_delcopick').setPlaceholder('اختر الشركة للحذف').addOptions(options))],
      ephemeral: true,
    });
  }
  if (i.values[0] === '__balances') {
    const db = load();
    const accounts = Object.values(bank.api.bankDb(db).accounts || {})
      .filter(a => a && a.userId && a.guildId)
      .map(a => ({
        acct: a,
        name: db.ids?.[`${a.guildId}:${a.userId}`]?.name || 'بدون هوية',
        bank: Math.max(0, Number(a.balance) || 0),
        cash: Math.max(0, Number(a.cash) || 0),
      }))
      .sort((a, b) => (b.bank + b.cash) - (a.bank + a.cash));
    if (!accounts.length) return i.reply({ content: 'ما فيه حسابات بنكية مسجلة حاليًا.', ephemeral: true });
    const totalBank = accounts.reduce((n, x) => n + x.bank, 0);
    const totalCash = accounts.reduce((n, x) => n + x.cash, 0);
    const pages = [];
    for (let start = 0; start < accounts.length; start += 20) {
      const batch = accounts.slice(start, start + 20);
      const fields = batch.map((x, idx) => ({
        name: `${start + idx + 1}. ${x.name}`.slice(0, 256),
        value: `العضو: <@${x.acct.userId}>\nالبنك: **${money(x.bank)}**\nالكاش: **${money(x.cash)}**\nالإجمالي: **${money(x.bank + x.cash)}**`,
        inline: true,
      }));
      pages.push(tcard([
        '# __Bank Balances Report__',
        '## __كشف أرصدة الحسابات البنكية__',
        LINE,
        `عدد الحسابات: **${fmt(accounts.length)}**`,
        `عرض الحسابات: **${fmt(start + 1)} - ${fmt(start + batch.length)}**`,
        LINE,
      ].join('\n'), fields));
    }
    pages[0].addFields(
      { name: 'إجمالي أرصدة البنك', value: money(totalBank), inline: true },
      { name: 'إجمالي الكاش', value: money(totalCash), inline: true },
      { name: 'إجمالي أموال الجميع', value: money(totalBank + totalCash), inline: true },
    );
    await i.reply({ content: `تم إنشاء كشف الأرصدة. عدد الصفحات: ${pages.length}. يظهر الكشف لك وحدك هنا.`, embeds: pages.slice(0, 10), ephemeral: true });
    for (let start = 10; start < pages.length; start += 10) {
      await i.followUp({ embeds: pages.slice(start, start + 10), ephemeral: true });
    }
    return;
  }
  if (i.values[0] === '__claw') {
    return i.showModal(new ModalBuilder().setCustomId('own_claw').setTitle('سحب فلوس لاعب').addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('user').setLabel('ايدي ديسكورد للاعب')
        .setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(30).setPlaceholder('مثال: 123456789012345678'))));
  }
  if (i.values[0] === '__sectortax') {
    return i.reply({
      embeds: [tcard(['# __Sector Tax Control__', '## __إدارة ضرائب القطاعات__', LINE,
        'اختر القطاع الذي تريد فرض الضريبة على شركاته. بعد ذلك تحدد الشركات والمبلغ، ثم تؤكد قبل تسجيل الضريبة على أصحابها.',
        LINE].join('\n'))],
      components: [new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('own_taxsector').setPlaceholder('اختر القطاع')
        .addOptions([
          { label: 'كل الشركات (إنتاج وأسهم)', value: 'all', description: 'نفط + عقارات + سيارات + اتصالات + سوق الأسهم' },
          { label: 'شركات النفط', value: 'oil' },
          { label: 'شركات العقارات', value: 'estate' },
          { label: 'شركات السيارات', value: 'cars' },
          { label: 'شركات الاتصالات', value: 'telecom' },
          { label: 'شركات سوق الأسهم', value: 'shares' },
        ]))], ephemeral: true,
    });
  }
  if (i.values[0] === '__ctax') {
    const db0 = load(); const t0 = tdb(db0);
    const cands = manualTaxCandidates(db0, t0);
    if (!cands.length) return i.update(ownerPanel(t0, 'ضريبة شركات: ما فيه شركات مستثمرين'));
    const shownCands = cands.slice(0, 25); // حد ديسكورد: 25 خيار / 25 حقل
    return i.reply({
      embeds: [tcard(['# __Company Tax__', '## __ضريبة على شركات تختارها__', LINE, 'اختر الشركة (أو الشركات) من القائمة، وبعدها تكتب مبلغ الضريبة لكل شركة.', LINE].join('\n'),
        shownCands.map(x => ({ name: `${x.reg.sym} | ${x.reg.ar}`, value: `الصاحب: **${x.name}**\nالسعر: **${fmt(x.price)}**\nالإيرادات: **${fmt(x.earnings)}**`, inline: true })))],
      components: [new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder().setCustomId('own_ctpick').setPlaceholder('اختر الشركات').setMinValues(1).setMaxValues(shownCands.length)
          .addOptions(shownCands.map(x => ({ label: `${x.reg.sym} | ${x.reg.ar}`.slice(0, 100), value: x.reg.sym, description: `الصاحب: ${x.name}`.slice(0, 100) }))))],
    });
  }
  if (i.values[0] === '__tax') {
    const db0 = load(); const t0 = tdb(db0);
    const list = taxableCompanies(db0, t0);
    if (!list.length) return i.update(ownerPanel(t0, 'ضرائب شركات: ما فيه شركة مؤهلة'));
    return i.reply({
      embeds: [tcard([
        '# __Company Tax__', '## __ضرائب الشركات__', LINE,
        `راح تنفرض ضريبة **${money(COMPANY_TAX)}** على كل شركة من هذي (تنضاف لضرائب صاحبها وعليه يدفعها خلال 24 ساعة وإلا تتجمد خدماته)، ويوصله إشعار بالخاص.`,
        `**الشروط:** سعر السهم ${fmt(COMPANY_TAX_PRICE)} أو أكثر، أو إيرادات الشركة ${fmt(COMPANY_TAX_EARNINGS)} أو أكثر.`,
        LINE,
      ].join('\n'), list.map(x => ({
        name: `${x.reg.sym} | ${x.reg.ar}`,
        value: `السعر: **${fmt(x.price)}**\nالإيرادات: **${fmt(x.earnings)}**\nالسبب: ${[x.byPrice && 'سعر السهم', x.byEarn && 'الإيرادات'].filter(Boolean).join(' + ')}`,
        inline: true,
      })))],
      components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('own_taxok').setLabel(`تأكيد الفرض (${list.length} شركة)`).setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId('own_taxno').setLabel('إلغاء').setStyle(ButtonStyle.Secondary),
      )],
    });
  }
  const db = load(); const t = tdb(db);
  const co = COMPANIES.find(c => c.sym === i.values[0]);
  if (!co) return i.update(ownerPanel(t));
  return i.showModal(new ModalBuilder().setCustomId(`own_set:${co.sym}`).setTitle(`سعر ${co.sym}`.slice(0, 45)).addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('price').setLabel('السعر الجديد (رقم أو +10% أو -5%)')
      .setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(15).setPlaceholder(`الحالي: ${fmt(t.market[co.sym].price)}`))));
}

/* ===================== ضرائب الشركات الكبيرة + إشعار صاحب الشركة بالشراء ===================== */
function taxableCompanies(db, t) {
  const b = bank.api.bankDb(db);
  const out = [];
  for (const reg of t.companies) {
    const m = t.market[reg.sym];
    if (!m || !reg.owner) continue;
    const earnings = (reg.revenue || 0) + (reg.riseIncome || 0);
    const byPrice = m.price >= COMPANY_TAX_PRICE, byEarn = earnings >= COMPANY_TAX_EARNINGS;
    if (!byPrice && !byEarn) continue;
    const acct = b.accounts[k(reg.guildId, reg.owner)];
    if (!acct) continue;
    out.push({ reg, price: m.price, earnings, byPrice, byEarn, acct });
  }
  return out;
}

function applyCompanyTax() {
  const db = load(); const t = tdb(db);
  const list = taxableCompanies(db, t);
  for (const x of list) { bank.api.addTaxFlat(x.acct, COMPANY_TAX); x.reg.taxCharged = (x.reg.taxCharged || 0) + COMPANY_TAX; }
  if (list.length) save(db);
  return list.map(x => ({ userId: x.reg.owner, co: x.reg, price: x.price, earnings: x.earnings, byPrice: x.byPrice, byEarn: x.byEarn, taxDue: x.acct.taxDue }));
}

async function notifyCompanyTax(x) {
  if (!clientRef) return;
  const e = tcard([
    '# __State Tax__',
    '## __ضريبة الدولة على شركتك__',
    LINE,
    x.manual
      ? `فرضت الدولة ضريبة **${money(x.amount)}** على شركتك **${x.co.ar}** (${x.co.sym}).`
      : `فرضت الدولة ضريبة **${money(COMPANY_TAX)}** على شركتك **${x.co.ar}** (${x.co.sym}) بسبب ${[x.byPrice && `وصول سعر السهم إلى ${fmt(x.price)}`, x.byEarn && `إيرادات الشركة (${fmt(x.earnings)})`].filter(Boolean).join(' و')}.`,
    `إجمالي ضرائبك المستحقة الحين: **${money(x.taxDue)}**.`,
    '**ادفعها خلال 24 ساعة من نظام المستثمرين (دفع ضرائب الدولة) وإلا تتجمد حساباتك وخدماتك.**',
    LINE,
  ].join('\n'));
  try { const u = await clientRef.users.fetch(x.userId); await u.send({ embeds: [e] }); } catch { /* الخاص مقفل */ }
}

/* ---- ضريبة مرنة لجميع شركات الإنتاج وسوق الأسهم من لوحة المالك ---- */
const pendingSectorTax = new Map();
const SECTOR_NAMES = { oil: 'النفط', estate: 'العقارات', cars: 'السيارات', telecom: 'الاتصالات', shares: 'سوق الأسهم' };
function sectorTaxCandidates(db, sector) {
  const b = bank.api.bankDb(db), out = [];
  const cos = db.cos?.companies || {};
  for (const co of Object.values(cos)) {
    if (sector !== 'all' && co.sector !== sector) continue;
    const acct = b.accounts[k(co.guildId, co.owner)];
    if (!acct || !co.owner) continue;
    out.push({ id: `prod:${co.id}`, kind: 'prod', co, acct, userId: co.owner, guildId: co.guildId,
      name: co.name || 'شركة بدون اسم', sector: SECTOR_NAMES[co.sector] || co.sector || 'إنتاج',
      ownerName: db.ids?.[k(co.guildId, co.owner)]?.name || co.owner });
  }
  const t = tdb(db);
  if (sector === 'shares' || sector === 'all') {
    for (const co of t.companies) {
      const acct = co.owner && b.accounts[k(co.guildId, co.owner)];
      if (!acct || !co.owner) continue;
      out.push({ id: `stock:${co.sym}`, kind: 'stock', co, acct, userId: co.owner, guildId: co.guildId,
        name: `${co.ar} (${co.sym})`, sector: 'سوق الأسهم', ownerName: db.ids?.[k(co.guildId, co.owner)]?.name || co.owner });
    }
  }
  return out;
}
function taxCandidateLabel(x) { return `${x.name} | ${x.sector}`.slice(0, 100); }
async function handleOwnerTaxSector(i) {
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.', ephemeral: true });
  const sector = i.values[0];
  const db = load();
  const list = sectorTaxCandidates(db, sector);
  if (!list.length) return i.update({ content: 'ما فيه شركات مسجلة بهذا القطاع ولديها حساب بنكي صالح.', embeds: [], components: [] });
  const options = list.slice(0, 25).map(x => ({ label: taxCandidateLabel(x), value: x.id,
    description: `المالك: ${x.ownerName}`.slice(0, 100) }));
  return i.update({
    embeds: [tcard(['# __Choose Companies__', `## __اختيار شركات ${sector === 'all' ? 'كل القطاعات' : SECTOR_NAMES[sector]}__`, LINE,
      'حدد شركة واحدة أو أكثر. تقدر تختار الكل من الخيارات الظاهرة، وبعدها تدخل مبلغ الضريبة لكل شركة.',
      list.length > 25 ? `تنبيه: ديسكورد يسمح بعرض 25 شركة في القائمة؛ المعروض أول 25 من أصل ${fmt(list.length)}.` : '', LINE].filter(Boolean).join('\n'),
      list.slice(0, 25).map(x => ({ name: taxCandidateLabel(x), value: `المالك: **${x.ownerName}**`, inline: true })))],
    components: [new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`own_taxcompanies:${sector}`)
      .setPlaceholder('اختر الشركات لفرض الضريبة').setMinValues(1).setMaxValues(options.length).addOptions(options))],
  });
}
async function handleOwnerTaxCompanies(i) {
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.', ephemeral: true });
  const sector = i.customId.split(':')[1] || 'all';
  const token = crypto.randomBytes(6).toString('hex');
  pendingSectorTax.set(token, { ids: i.values.slice(), sector, exp: Date.now() + 10 * 60 * 1000 });
  return i.showModal(new ModalBuilder().setCustomId(`own_taxamount:${token}`).setTitle('تحديد مبلغ الضريبة').addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('amount').setLabel('مبلغ الضريبة لكل شركة')
      .setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(25).setPlaceholder('مثال: 250000 أو 2 مليون'))));
}
async function handleOwnerTaxAmount(i) {
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.' });
  const token = i.customId.split(':')[1], pending = pendingSectorTax.get(token);
  if (!pending || pending.exp < Date.now()) { pendingSectorTax.delete(token); return i.reply({ content: 'انتهت صلاحية الاختيار. ابدأ من لوحة -drft من جديد.', ephemeral: true }); }
  const amount = parseBigAmount(i.fields.getTextInputValue('amount'));
  if (amount.error) return i.reply({ content: amount.error, ephemeral: true });
  const db = load(), candidates = sectorTaxCandidates(db, pending.sector);
  const picked = candidates.filter(x => pending.ids.includes(x.id));
  if (!picked.length) return i.reply({ content: 'الشركات المختارة لم تعد متاحة أو لا تملك حسابات بنكية.', ephemeral: true });
  const confirmToken = crypto.randomBytes(6).toString('hex');
  pendingSectorTax.delete(token);
  pendingSectorTax.set(confirmToken, { ids: picked.map(x => x.id), sector: pending.sector, amount: amount.value, exp: Date.now() + 10 * 60 * 1000 });
  return i.reply({
    embeds: [tcard(['# __Confirm Sector Tax__', '## __معاينة فرض الضريبة__', LINE,
      `**القطاع:** ${pending.sector === 'all' ? 'كل القطاعات' : SECTOR_NAMES[pending.sector]}`,
      `**الضريبة لكل شركة:** ${money(amount.value)}`,
      `**عدد الشركات:** ${fmt(picked.length)}`,
      `**إجمالي الضرائب:** ${money(amount.value * picked.length)}`,
      'ستضاف الضريبة إلى المستحقات الحكومية لمالك كل شركة، وتطبق عليها مهلة السداد الموجودة في النظام (24 ساعة).', LINE].join('\n'),
      picked.slice(0, 25).map(x => ({ name: taxCandidateLabel(x), value: `المالك: **${x.ownerName}**`, inline: true })))],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`own_taxconfirm:${confirmToken}`).setLabel('تأكيد فرض الضريبة').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId(`own_taxcancel:${confirmToken}`).setLabel('إلغاء').setStyle(ButtonStyle.Secondary))], ephemeral: true,
  });
}
async function handleOwnerTaxConfirm(i) {
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.', ephemeral: true });
  const [action, token] = i.customId.split(':');
  const pending = pendingSectorTax.get(token);
  if (action === 'own_taxcancel') { pendingSectorTax.delete(token); return i.update({ content: 'تم إلغاء فرض الضريبة.', embeds: [], components: [] }); }
  if (!pending || pending.exp < Date.now()) { pendingSectorTax.delete(token); return i.update({ content: 'انتهت صلاحية التأكيد. ابدأ من جديد.', embeds: [], components: [] }); }
  const db = load(), current = sectorTaxCandidates(db, pending.sector);
  const picked = current.filter(x => pending.ids.includes(x.id));
  let total = 0;
  for (const x of picked) {
    bank.api.addTaxFlat(x.acct, pending.amount);
    if (x.kind === 'stock') x.co.taxCharged = (x.co.taxCharged || 0) + pending.amount;
    else x.co.taxCharged = (x.co.taxCharged || 0) + pending.amount;
    total += pending.amount;
  }
  if (picked.length) save(db);
  pendingSectorTax.delete(token);
  await i.update({ embeds: [tcard(['# __Tax Applied__', '## __تم فرض الضرائب__', LINE,
    `تم فرض **${money(pending.amount)}** على **${fmt(picked.length)}** شركة.`,
    `**الإجمالي المضاف للمستحقات:** ${money(total)}`,
    `وصل إشعار خاص إلى أصحاب الشركات الذين أمكن فرض الضريبة عليهم.`, LINE].join('\n'))], components: [] });
  for (const x of picked) {
    try {
      const user = await clientRef.users.fetch(x.userId);
      await user.send({ embeds: [tcard(['# __State Tax Notice__', '## __إشعار ضريبة شركة__', LINE,
        `فرضت الدولة ضريبة **${money(pending.amount)}** على شركتك **${x.name}**.`,
        `**القطاع:** ${x.sector}`, `**إجمالي مستحقاتك الحكومية:** ${money(x.acct.taxDue || 0)}`,
        'يرجى السداد خلال 24 ساعة من نظام المستثمرين؛ وقد تتوقف الخدمات وفق آلية النظام عند التأخر.', LINE].join('\n'))] });
    } catch { /* الخاص مغلق */ }
    await new Promise(r => setTimeout(r, 250));
  }
}

function resolveOwnerPlayer(db, rawQuery) {
  const q = normDigits(String(rawQuery || '')).trim();
  if (!q) return { error: 'اكتب اسم الهوية أو رقم الهوية أو الآيبان أو آيدي ديسكورد.' };
  const accounts = Object.values(db.bank?.accounts || {});
  const ids = Object.entries(db.ids || {});
  let matches = [];
  const mention = q.match(/^<@!?(\d{17,20})>$/);
  const discordId = mention ? mention[1] : (/^\d{17,20}$/.test(q) ? q : null);
  if (discordId) {
    const keys = new Set([...accounts.filter(a => a.userId === discordId).map(a => `${a.guildId}:${a.userId}`), ...ids.filter(([,r]) => r.userId === discordId).map(([key]) => key)]);
    matches = [...keys].map(key => { const [guildId,userId] = key.split(':'); return {guildId,userId}; });
  } else if (/^\d{4}$/.test(q)) {
    matches = accounts.filter(a => String(a.iban) === q).map(a => ({guildId:a.guildId,userId:a.userId}));
  } else if (/^\d{6}$/.test(q)) {
    matches = ids.filter(([,r]) => String(r.idNumber) === q && r.status === 'accepted').map(([key]) => { const [guildId,userId] = key.split(':'); return {guildId,userId}; });
  } else {
    const target = normAr(q).replace(/\s+/g,' ').trim();
    matches = ids.filter(([,r]) => r.status === 'accepted' && normAr(String(r.name || '')).replace(/\s+/g,' ').trim() === target)
      .map(([key]) => { const [guildId,userId] = key.split(':'); return {guildId,userId}; });
    if (!matches.length && target.length >= 3) {
      matches = ids.filter(([,r]) => r.status === 'accepted' && normAr(String(r.name || '')).includes(target))
        .map(([key]) => { const [guildId,userId] = key.split(':'); return {guildId,userId}; });
    }
  }
  const unique = [...new Map(matches.map(x => [`${x.guildId}:${x.userId}`,x])).values()];
  if (!unique.length) return { error: 'ما لقيت شخصية مطابقة. جرّب اسم الهوية كاملًا أو رقم الهوية أو الآيبان أو آيدي ديسكورد.' };
  if (unique.length > 1) return { error: `النتيجة غير محددة؛ لقيت ${unique.length} شخصيات بنفس البحث. استخدم رقم الهوية أو الآيبان أو آيدي ديسكورد.` };
  return unique[0];
}

async function handleOwnerMoneyAudit(i) {
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.', ephemeral: true });
  const db = load();
  const found = resolveOwnerPlayer(db, i.fields.getTextInputValue('search'));
  if (found.error) return i.reply({ content: found.error, ephemeral: true });
  const { userId, guildId } = found;
  await i.deferReply({ ephemeral: true });
  const key = `${guildId}:${userId}`;
  const acct = db.bank?.accounts?.[key];
  const idr = db.ids?.[key];
  const pf = db.trade?.portfolios?.[key];
  if (!acct && !pf && !idr) return i.editReply('ما لقيت بيانات مالية أو شخصية لهذا اللاعب.');

  const txLabels = { transfer_out:'تحويل صادر', transfer_in:'تحويل وارد', deposit:'إيداع من الكاش للبنك', withdraw:'سحب من البنك للكاش', loan_in:'إيداع قرض', admin_add:'إضافة من الإدارة', admin_remove:'خصم من الإدارة', zero:'تصفير الحساب', gift:'هدية من الدولة', distribute:'توزيع مالي من الدولة', loan_pay:'تسديد قرض', tax_pay:'دفع ضريبة', state_fee:'رسوم الدولة', invest_out:'استثمار', invest_in:'عائد استثمار', company_income:'دخل مؤسس شركة أسهم', company_rise:'قسمة ارتفاع سهم', co_res:'شراء موارد شركة', co_sale:'بيع منتجات شركة' };
  const tx = (acct?.tx || []).filter(x => !['trade_buy','trade_sell'].includes(x.type)).map(x => ({
    at: x.at || '', type: txLabels[x.type] || x.type || 'عملية مالية',
    amount: Number(x.amount) || 0, sign: ['transfer_out','admin_remove','zero','loan_pay','tax_pay','state_fee','invest_out','co_res'].includes(x.type) ? '-' : ['deposit','withdraw'].includes(x.type) ? '↔' : '+',
    note: [x.note, x.peer?.name ? `الطرف: ${x.peer.name}` : '', x.peer?.iban ? `آيبان: ${x.peer.iban}` : '', x.ref ? `مرجع: ${x.ref}` : ''].filter(Boolean).join(' | '),
    bal: x.bal,
  }));
  const trades = (pf?.log || []).map(x => ({
    at: x.at || '', type: x.type === 'buy' ? 'شراء أسهم' : x.type === 'sell' ? 'بيع أسهم' : 'عملية تداول',
    amount: Number(x.total) || 0, sign: x.type === 'buy' ? '-' : '+',
    note: `${x.sym || ''} | الكمية: ${fmt(x.qty || 0)} | سعر السهم: ${fmt(x.price || 0)}${x.pl != null ? ` | الربح/الخسارة: ${fmt(x.pl)}` : ''}`,
  }));
  const events = [...tx, ...trades].sort((a,b) => new Date(b.at || 0) - new Date(a.at || 0));
  const totalIn = tx.filter(x => x.sign === '+').reduce((n,x) => n + x.amount, 0) + trades.filter(x => x.sign === '+').reduce((n,x) => n + x.amount, 0);
  const totalOut = tx.filter(x => x.sign === '-').reduce((n,x) => n + x.amount, 0) + trades.filter(x => x.sign === '-').reduce((n,x) => n + x.amount, 0);
  const pages = [];
  const chunks = events.length ? Array.from({length: Math.ceil(events.length / 12)}, (_,n) => events.slice(n*12, n*12+12)) : [[]];
  for (let n=0; n<chunks.length; n++) {
    const lines = chunks[n].map((x,idx) => {
      const date = x.at && !Number.isNaN(new Date(x.at).getTime()) ? `<t:${Math.floor(new Date(x.at).getTime()/1000)}:f>` : 'تاريخ غير محفوظ';
      const note = x.note ? `\n└ ${x.note}` : '';
      const bal = x.bal != null ? ` | الرصيد بعد العملية: ${fmt(x.bal)}` : '';
      return `**${n*12+idx+1}. ${x.type}** — ${x.sign === '↔' ? '↔ ' : x.sign}${money(x.amount)}\n${date}${bal}${note}`;
    });
    pages.push(tcard([
      '# __Personal Money Audit__', '## __كشف حركة أموال الشخصية__', LINE,
      `**الشخصية:** ${idr?.name || acct?.name || 'بدون اسم'} | <@${userId}>`,
      `**البنك الحالي:** ${money(acct?.balance || 0)} | **الكاش الحالي:** ${money(acct?.cash || 0)}`,
      `**إجمالي الداخل المسجل:** ${money(totalIn)} | **إجمالي الخارج المسجل:** ${money(totalOut)}`,
      `**عدد العمليات المعروضة:** ${fmt(events.length)} | **الصفحة:** ${n+1}/${chunks.length}`,
      LINE,
      lines.length ? lines.join('\n\n') : 'لا توجد عمليات مالية محفوظة لهذه الشخصية.',
      LINE,
      '**ملاحظة مهمة:** هذا الكشف يعرض السجلات الموجودة حاليًا فقط. سجل البنك يحتفظ بآخر 1000 عملية، وسجل تداول الأسهم يحتفظ بآخر 1000 عملية؛ لذلك لا يمكن استرجاع عمليات قديمة تم حذفها تلقائيًا أو عمليات لم تكن تُسجّل وقت حدوثها.'
    ].join('\n')));
  }
  await i.editReply({ content: `جهزت كشف الحركة المالية. عدد الصفحات: ${pages.length}. الكشف ظاهر لك وحدك هنا.`, embeds: pages.slice(0, 10) });
  for (let n = 10; n < pages.length; n += 10) {
    await i.followUp({ embeds: pages.slice(n, n + 10), ephemeral: true });
  }
}

async function handleOwnerFullResetModal(i) {
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.', ephemeral: true });
  const db = load();
  const found = resolveOwnerPlayer(db, i.fields.getTextInputValue('search'));
  if (found.error) return i.reply({ content: found.error, ephemeral: true });
  const { userId, guildId } = found;
  const key = k(guildId, userId);
  const acct = db.bank?.accounts?.[key];
  const idr = db.ids?.[key];
  const name = idr?.name || acct?.name || 'لا توجد هوية مسجلة';
  const cos = Object.values(db.cos?.companies || {}).filter(c => c.guildId === guildId && c.owner === userId);
  const assets = Object.values(db.cos?.assets || {}).filter(a => a.guildId === guildId && a.owner === userId);
  const stocks = (db.trade?.companies || []).filter(c => c.guildId === guildId && c.owner === userId);
  const pf = db.trade?.portfolios?.[key];
  const holdings = Object.keys(pf?.holdings || {}).length;
  const ownedMoney = (Number(acct?.balance) || 0) + (Number(acct?.cash) || 0);
  const token = `${guildId}:${userId}`;
  return i.reply({ embeds: [tcard(['# __Full Player Reset__', '## __معاينة التصفير الشامل__', LINE,
    `**اللاعب:** <@${userId}>`, `**الهوية:** ${name}`, `**رقم الهوية:** ${idr?.idNumber || 'غير مسجل'}`, `**الآيبان:** ${acct?.iban || 'لا يوجد'}`,
    `**البنك:** ${money(acct?.balance || 0)} | **الكاش:** ${money(acct?.cash || 0)} | **الإجمالي:** ${money(ownedMoney)}`,
    `**شركات الإنتاج:** ${fmt(cos.length)} | **العقارات/الأصول:** ${fmt(assets.length)}`,
    `**شركات الأسهم المملوكة:** ${fmt(stocks.length)} | **رموز في محفظته:** ${fmt(holdings)}`,
    '**سيُحذف كذلك:** الهوية والشخصية، القروض، الضرائب، محفظة الأسهم والتنبيهات، صفة المستثمر وطلباته، وسجلات التفعيل المرتبطة.',
    LINE, '**تحذير:** العملية نهائية وتمسح بيانات هذا اللاعب في بيانات الشخصية المسجلة. اضغط تأكيد التصفير للمتابعة.**'].join('\n'))], components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`own_fullresetok:${token}`).setLabel('تأكيد التصفير الشامل').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('own_fullresetno').setLabel('إلغاء').setStyle(ButtonStyle.Secondary))], ephemeral: true });
}

async function handleOwnerFullResetButton(i) {
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.', ephemeral: true });
  if (i.customId === 'own_fullresetno') return i.update({ content: 'تم إلغاء التصفير.', embeds: [], components: [] });
  const raw = i.customId.slice('own_fullresetok:'.length), split = raw.split(':');
  if (split.length !== 2) return i.update({ content: 'تعذر تحديد اللاعب. أعد العملية.', embeds: [], components: [] });
  const [guildId, userId] = split, key = k(guildId, userId), db = load();
  const before = db.bank?.accounts?.[key];
  const moneyTotal = (Number(before?.balance) || 0) + (Number(before?.cash) || 0);
  // أموال، حساب بنكي، قروض، هوية وشخصية.
  if (db.bank?.accounts) delete db.bank.accounts[key];
  for (const [id, loan] of Object.entries(db.bank?.loans || {})) if (loan.guildId === guildId && loan.userId === userId) delete db.bank.loans[id];
  for (const map of ['ids', 'chars', 'idSettings']) if (db[map]) delete db[map][key];
  if (db.act?.recs) delete db.act.recs[key];
  // شركات الإنتاج وأصول العقارات والسيارات والتحويلات المرتبطة باللاعب.
  const C = db.cos || {};
  const removedProduction = new Set(Object.entries(C.companies || {}).filter(([, c]) => c.guildId === guildId && c.owner === userId).map(([id]) => id));
  for (const id of removedProduction) delete C.companies[id];
  for (const [id, a] of Object.entries(C.assets || {})) if (a.guildId === guildId && a.owner === userId) delete C.assets[id];
  for (const [id, tr] of Object.entries(C.transfers || {})) if (tr.guildId === guildId && (tr.owner === userId || tr.seller === userId || tr.buyer === userId || removedProduction.has(tr.companyId))) delete C.transfers[id];
  // شركات الأسهم ومحفظة المستثمر وتنبيهاته وإزالة أسهم شركاته من محافظ الآخرين.
  const T = db.trade || {};
  const removedSymbols = new Set((T.companies || []).filter(c => c.guildId === guildId && c.owner === userId).map(c => c.sym));
  T.companies = (T.companies || []).filter(c => !(c.guildId === guildId && c.owner === userId));
  for (const sym of removedSymbols) {
    delete T.market?.[sym];
    const globalIndex = COMPANIES.findIndex(c => c.sym === sym && c.owner === userId && c.guildId === guildId);
    if (globalIndex >= 0) COMPANIES.splice(globalIndex, 1);
  }
  for (const [pk, portfolio] of Object.entries(T.portfolios || {})) {
    if (pk === key) { delete T.portfolios[pk]; continue; }
    for (const sym of removedSymbols) if (portfolio?.holdings) delete portfolio.holdings[sym];
  }
  if (T.alerts) delete T.alerts[key];
  // صفة المستثمر وطلباته.
  if (db.invest?.investors) delete db.invest.investors[key];
  for (const item of Object.values(db.invest?.items || {})) if (item.guildId === guildId && item.userId === userId && item.status === 'active') item.status = 'void';
  save(db);
  return i.update({ content: `تم التصفير الشامل للاعب <@${userId}>. حُذف رصيد قدره **${money(moneyTotal)}**، و${fmt(removedProduction.size)} شركة إنتاج، و${fmt(removedSymbols.size)} شركة أسهم، وكل السجلات والممتلكات المرتبطة به.`, embeds: [], components: [] });
}

async function handleOwnerDeleteStockPick(i) {
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.', ephemeral: true });
  const sym = i.values[0], db = load(), co = (db.trade?.companies || []).find(c => c.sym === sym);
  if (!co) return i.update({ content: 'شركة الأسهم غير موجودة أو سبق حذفها.', embeds: [], components: [] });
  const holders = Object.values(db.trade?.portfolios || {}).filter(p => Number(p?.holdings?.[sym]?.shares) > 0).length;
  return i.update({ embeds: [tcard(['# __Confirm Stock Company Deletion__', '## __تأكيد حذف شركة الأسهم__', LINE,
    `**الشركة:** ${co.ar || co.en || sym} (${sym})`, `**المالك:** <@${co.owner}>`, `**عدد المحافظ التي تملك أسهمًا:** ${fmt(holders)}`,
    '**سيتم حذف الشركة وسعرها وإزالة أسهمها من جميع المحافظ دون استرداد قيمتها.**', LINE, '**هل تؤكد الحذف النهائي؟**'].join('\n'))], components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`own_delstockok:${sym}`).setLabel('تأكيد حذف شركة الأسهم').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('own_delstockno').setLabel('إلغاء').setStyle(ButtonStyle.Secondary))], ephemeral: true });
}

async function handleOwnerDeleteStockButton(i) {
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.', ephemeral: true });
  if (i.customId === 'own_delstockno') return i.update({ content: 'تم إلغاء الحذف.', embeds: [], components: [] });
  const sym = i.customId.slice('own_delstockok:'.length), db = load(), T = db.trade || {};
  const index = (T.companies || []).findIndex(c => c.sym === sym);
  if (index < 0) return i.update({ content: 'شركة الأسهم غير موجودة أو سبق حذفها.', embeds: [], components: [] });
  const [co] = T.companies.splice(index, 1);
  delete T.market?.[sym];
  let removed = 0;
  for (const pf of Object.values(T.portfolios || {})) if (pf?.holdings && pf.holdings[sym]) { delete pf.holdings[sym]; removed++; }
  const globalIndex = COMPANIES.findIndex(c => c.sym === sym && c.owner === co.owner && c.guildId === co.guildId);
  if (globalIndex >= 0) COMPANIES.splice(globalIndex, 1);
  save(db);
  return i.update({ content: `تم حذف شركة الأسهم **${co.ar || sym} (${sym})** وإزالة السهم من **${fmt(removed)}** محفظة. لم يتم رد قيمة الأسهم.`, embeds: [], components: [] });
}

async function handleOwnerDeleteCompanyPick(i) {
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.', ephemeral: true });
  const id = i.values[0];
  const db = load();
  const co = db.cos?.companies?.[id];
  if (!co) return i.update({ content: 'الشركة غير موجودة أو سبق حذفها.', embeds: [], components: [] });
  const resourceQty = Object.values(co.inv?.res || {}).reduce((n, x) => n + (Number(x.qty) || 0), 0);
  const productQty = Object.values(co.inv?.prod || {}).reduce((n, x) => n + (Number(x.qty) || 0), 0);
  const pending = Object.values(db.cos?.transfers || {}).filter(x => x?.companyId === id && x.status === 'pending').length;
  return i.update({
    embeds: [tcard(['# __Confirm Company Deletion__', '## __تأكيد حذف الشركة__', LINE,
      `**الشركة:** ${co.name || id}`,
      `**القطاع:** ${co.sector || 'غير محدد'}`,
      `**المالك:** <@${co.owner || '0'}>`,
      `**موارد سيتم حذفها:** ${fmt(resourceQty)} وحدة`,
      `**منتجات بالمخزون سيتم حذفها:** ${fmt(productQty)} وحدة`,
      `**طلبات معلّقة سيتم إلغاؤها:** ${fmt(pending)}`,
      LINE, '**هل أنت متأكد؟ لا يمكن استرجاع الشركة أو مخزونها بعد التأكيد.**'].join('\n'))],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`own_delcok:${id}`).setLabel('تأكيد الحذف النهائي').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('own_delcno').setLabel('إلغاء').setStyle(ButtonStyle.Secondary))],
    ephemeral: true,
  });
}

async function handleOwnerDeleteCompanyButton(i) {
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.', ephemeral: true });
  if (i.customId === 'own_delcno') return i.update({ content: 'تم إلغاء حذف الشركة.', embeds: [], components: [] });
  const id = i.customId.slice('own_delcok:'.length);
  const db = load();
  const C = db.cos;
  const co = C?.companies?.[id];
  if (!co) return i.update({ content: 'الشركة غير موجودة أو سبق حذفها.', embeds: [], components: [] });
  const resourceQty = Object.values(co.inv?.res || {}).reduce((n, x) => n + (Number(x.qty) || 0), 0);
  const productQty = Object.values(co.inv?.prod || {}).reduce((n, x) => n + (Number(x.qty) || 0), 0);
  let cancelled = 0;
  for (const [key, transfer] of Object.entries(C.transfers || {})) {
    if (String(transfer?.companyId) === String(id)) { delete C.transfers[key]; cancelled++; }
  }
  // إزالة أي طلب أو سجل تشغيلي مرتبط بالشركة، سواء كان معلقًا أو منتهيًا.
  if (C.assets && typeof C.assets === 'object') {
    for (const [assetId, asset] of Object.entries(C.assets)) {
      if (String(asset?.companyId) === String(id)) delete C.assets[assetId];
    }
  }
  delete C.companies[id]; // يحذف الشركة ومخزونها وبيانات مصنعها وأصولها التشغيلية المضمّنة
  save(db);
  return i.update({ content: `تم حذف شركة **${co.name || id}** نهائيًا. حُذف معها **${fmt(resourceQty)}** مورد و**${fmt(productQty)}** منتج، وأُلغيت **${fmt(cancelled)}** طلبات معلّقة.`, embeds: [], components: [] });
}

async function handleOwnerTaxButton(i) {
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.' });
  if (i.customId === 'own_taxno') return i.update({ content: 'تم الإلغاء.', embeds: [], components: [] });
  const res = applyCompanyTax();
  await i.update({
    embeds: [tcard(`# __Done__\n## __تم فرض ضرائب الشركات__\n${LINE}\nتم فرض **${money(COMPANY_TAX)}** على **${res.length}** شركة. الإجمالي: **${money(COMPANY_TAX * res.length)}**.\nوصل إشعار لكل صاحب شركة.`)],
    components: [],
  });
  for (const x of res) { await notifyCompanyTax(x); await new Promise(r => setTimeout(r, 300)); }
}

/* ---- ضريبة على شركات تختارها أنت (والمبلغ تحدده) ---- */
const pendingCT = new Map(); // token -> { syms, amount, exp }

function parseBigAmount(text) {
  const raw = normAr(normDigits(String(text))).replace(/[,،٬\s]/g, '');
  const m = raw.match(/^(\d+(?:\.\d+)?)(مليار|مليون|الف|k|m|b)?$/);
  if (!m) return { error: 'اكتب المبلغ بالأرقام (مثل `250000000`) أو `250 مليون` أو `250 الف`.' };
  const mult = { 'مليار': 1e9, b: 1e9, 'مليون': 1e6, m: 1e6, 'الف': 1e3, k: 1e3 }[m[2]] || 1;
  const n = Math.round(Number(m[1]) * mult);
  if (!(n >= 1) || n > 1e12) return { error: 'المبلغ لازم يكون بين 1 و 1,000,000,000,000.' };
  return { value: n };
}

function manualTaxCandidates(db, t) {
  const b = bank.api.bankDb(db);
  const out = [];
  for (const reg of t.companies) {
    const m = t.market[reg.sym];
    const acct = reg.owner && b.accounts[k(reg.guildId, reg.owner)];
    if (!m || !acct) continue;
    out.push({ reg, acct, price: m.price, earnings: (reg.revenue || 0) + (reg.riseIncome || 0), name: db.ids[k(reg.guildId, reg.owner)]?.name || reg.owner });
  }
  return out;
}

function applyManualCompanyTax(syms, amount) {
  const db = load(); const t = tdb(db);
  const picked = manualTaxCandidates(db, t).filter(x => syms.includes(x.reg.sym));
  for (const x of picked) { bank.api.addTaxFlat(x.acct, amount); x.reg.taxCharged = (x.reg.taxCharged || 0) + amount; }
  if (picked.length) save(db);
  return picked.map(x => ({ userId: x.reg.owner, co: x.reg, amount, manual: true, taxDue: x.acct.taxDue }));
}

async function handleOwnerCtPick(i) { // اختيار الشركات -> مودل المبلغ
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.' });
  return i.showModal(new ModalBuilder().setCustomId(`own_ctamt:${i.values.join(',')}`.slice(0, 100)).setTitle('مبلغ الضريبة').addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('amount').setLabel('مبلغ الضريبة لكل شركة')
      .setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(25).setPlaceholder('مثال: 250000000 أو 250 مليون'))));
}

async function handleOwnerCtAmount(i) { // المبلغ -> معاينة وتأكيد
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.' });
  const syms = i.customId.split(':')[1].split(',').filter(Boolean);
  const am = parseBigAmount(i.fields.getTextInputValue('amount'));
  if (am.error) return i.reply({ content: am.error });
  const db = load(); const t = tdb(db);
  const picked = manualTaxCandidates(db, t).filter(x => syms.includes(x.reg.sym));
  if (!picked.length) return i.reply({ content: 'الشركات المختارة ما عاد لها صاحب أو حساب.' });
  for (const [tk, p] of pendingCT) if (p.exp < Date.now()) pendingCT.delete(tk);
  const token = crypto.randomBytes(5).toString('hex');
  pendingCT.set(token, { syms: picked.map(x => x.reg.sym), amount: am.value, exp: Date.now() + 10 * 60 * 1000 });
  const payload = {
    embeds: [tcard([
      '# __Company Tax__', '## __تأكيد ضريبة الشركات__', LINE,
      `راح تنفرض ضريبة **${money(am.value)}** على كل شركة من هذي (تنضاف لضرائب صاحبها وعليه يدفعها خلال 24 ساعة وإلا تتجمد خدماته)، ويوصله إشعار بالخاص.`,
      `**الإجمالي:** ${money(am.value * picked.length)}`,
      LINE,
    ].join('\n'), picked.map(x => ({ name: `${x.reg.sym} | ${x.reg.ar}`, value: `الصاحب: **${x.name}**`, inline: true })))],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`own_ctok:${token}`).setLabel('تأكيد الفرض').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`own_ctno:${token}`).setLabel('إلغاء').setStyle(ButtonStyle.Secondary),
    )],
  };
  try { await i.update(payload); } catch { await i.reply(payload); }
}

async function handleOwnerCtButton(i) {
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.' });
  const [kind, token] = i.customId.split(':');
  const p = pendingCT.get(token);
  pendingCT.delete(token);
  if (kind === 'own_ctno' || !p || p.exp < Date.now()) return i.update({ content: p || kind === 'own_ctno' ? 'تم الإلغاء.' : 'انتهت صلاحية الطلب. ابدأ من جديد.', embeds: [], components: [] });
  const res = applyManualCompanyTax(p.syms, p.amount);
  await i.update({
    embeds: [tcard(`# __Done__\n## __تم فرض الضريبة__\n${LINE}\nتم فرض **${money(p.amount)}** على **${res.length}** شركة. الإجمالي: **${money(p.amount * res.length)}**.\nوصل إشعار لكل صاحب شركة.`)],
    components: [],
  });
  for (const x of res) { await notifyCompanyTax(x); await new Promise(r => setTimeout(r, 300)); }
}

/* ---- سحب الفلوس اللي دخلت من لاعب (تحويلات + نصيب الشركات من شراء أسهمه) ---- */
const pendingClaw = new Map(); // token -> { userId, exp }

// يرجع كل مبلغ دخل حسابات غيره بسببه ولسا ما انسحب (حسب اللي محفوظ عند البوت)
function clawScan(db, userId) {
  const b = bank.api.bankDb(db);
  const t = tdb(db);
  const items = [];
  for (const src of Object.values(b.accounts).filter(a => a.userId === userId)) {
    // 1) تحويلات بنكية منه (تنحفظ بسجل عمليات المستلم مع ايبان المرسل)
    for (const acct of Object.values(b.accounts)) {
      if (acct.guildId !== src.guildId || acct.userId === userId) continue;
      for (const tx of acct.tx) {
        if (tx.type !== 'transfer_in' || tx.peer?.iban !== src.iban) continue;
        const rem = tx.amount - (tx.reclaimed || 0);
        if (rem > 0) items.push({ kind: 'transfer', acct, tx, rem, label: 'تحويل بنكي' });
      }
    }
    // 2) نصيب أصحاب الشركات (75%) من شراء أسهمه
    const pf = t.portfolios[k(src.guildId, userId)];
    for (const e of pf?.log || []) {
      if (e.type !== 'buy') continue;
      let paid = e.paid, to = e.to;
      if (paid === undefined) { // عملية قديمة: نحسبها بالقاعدة (75%) إذا الشركة لمستثمر ثاني
        const reg = t.companies.find(c => c.sym === e.sym);
        if (reg && reg.owner !== userId) { paid = Math.floor(e.total * LEGACY_FOUNDER_SHARE); to = reg.owner; } else paid = 0;
      }
      const rem = (paid || 0) - (e.reclaimed || 0);
      const oacct = to && b.accounts[k(src.guildId, to)];
      if (rem > 0 && oacct) items.push({ kind: 'shares', acct: oacct, entry: e, rem, label: `أسهم ${e.sym}` });
    }
  }
  return items;
}

function clawSummary(db, items) {
  const by = new Map();
  for (const it of items) {
    const key = `${it.acct.guildId}:${it.acct.userId}`;
    const row = by.get(key) || { name: db.ids[key]?.name || it.acct.userId, transfer: 0, shares: 0, balance: it.acct.balance };
    row[it.kind] += it.rem;
    by.set(key, row);
  }
  return [...by.values()].sort((a, b) => (b.transfer + b.shares) - (a.transfer + a.shares));
}

function applyClaw(userId) {
  const db = load();
  const items = clawScan(db, userId);
  let taken = 0, short = 0;
  const who = new Set();
  for (const it of items) {
    const take = Math.min(it.rem, Math.max(0, it.acct.balance));
    if (take > 0) {
      it.acct.balance -= take;
      pushTx(it.acct, { type: 'admin_remove', amount: take, ref: genRef(), note: 'استرداد من الإدارة' });
      if (it.kind === 'shares') { // نرجع جزء ضريبة الدولة اللي انحسبت على هذا الإيراد
        it.acct.taxDue = Math.max(0, (it.acct.taxDue || 0) - Math.floor(take * 0.25));
        if (!it.acct.taxDue) { it.acct.taxSince = null; it.acct.taxNotified = false; }
      }
      const holder = it.tx || it.entry;
      holder.reclaimed = (holder.reclaimed || 0) + take;
      taken += take; who.add(it.acct.userId);
    }
    short += it.rem - take;
  }
  if (items.length) save(db);
  return { taken, short, recipients: who.size };
}

async function handleOwnerClaw(i) { // مودل الايدي -> معاينة وتأكيد
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.' });
  const uid = (normDigits(i.fields.getTextInputValue('user')).match(/\d{15,22}/) || [])[0];
  if (!uid) return i.reply({ content: 'اكتب ايدي ديسكورد صحيح (أرقام).' });
  const db = load();
  const items = clawScan(db, uid);
  if (!items.length) return i.reply({ content: 'ما لقيت أي فلوس دخلت من هذا اللاعب لحسابات ثانية (حسب اللي محفوظ عند البوت).' });
  for (const [tk, p] of pendingClaw) if (p.exp < Date.now()) pendingClaw.delete(tk);
  const token = crypto.randomBytes(5).toString('hex');
  pendingClaw.set(token, { userId: uid, exp: Date.now() + 10 * 60 * 1000 });
  const rows = clawSummary(db, items);
  const sum = key => items.filter(x => x.kind === key).reduce((n, x) => n + x.rem, 0);
  const possible = items.reduce((n, x) => n + Math.min(x.rem, Math.max(0, x.acct.balance)), 0);
  const payload = {
    embeds: [tcard([
      '# __Money Recovery__', '## __سحب فلوس لاعب__', LINE,
      `اللاعب: **${db.ids[Object.keys(db.ids).find(x => x.endsWith(`:${uid}`)) || '']?.name || uid}** (\`${uid}\`)`,
      `**تحويلات بنكية:** ${money(sum('transfer'))}`,
      `**نصيب شركات من شراء أسهمه:** ${money(sum('shares'))}${items.some(x => x.entry && x.entry.paid === undefined) ? ' (بعضها تقديري للعمليات القديمة)' : ''}`,
      `**الإجمالي:** ${money(sum('transfer') + sum('shares'))} | **اللي ينسحب فعلاً الحين:** ${money(possible)}`,
      'الفلوس تنسحب من حسابات المستلمين (وتنشال من النظام ما ترجع لأحد). إذا رصيد المستلم أقل من المبلغ ينسحب اللي موجود بس، والباقي يتسحب لو شغلت الخيار مرة ثانية بعدين.',
      LINE,
    ].join('\n'), rows.slice(0, 20).map(r => ({ name: r.name, value: `تحويلات: ${fmt(r.transfer)}\nأسهم: ${fmt(r.shares)}\nرصيده: ${fmt(r.balance)}`, inline: true })))],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`own_clawok:${token}`).setLabel('تأكيد السحب').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`own_clawno:${token}`).setLabel('إلغاء').setStyle(ButtonStyle.Secondary),
    )],
  };
  return i.reply(payload);
}

async function handleOwnerClawButton(i) {
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.' });
  const [kind, token] = i.customId.split(':');
  const p = pendingClaw.get(token);
  pendingClaw.delete(token);
  if (kind === 'own_clawno') return i.update({ content: 'تم الإلغاء.', embeds: [], components: [] });
  if (!p || p.exp < Date.now()) return i.update({ content: 'انتهت صلاحية الطلب. ابدأ من جديد.', embeds: [], components: [] });
  const r = applyClaw(p.userId);
  return i.update({
    embeds: [tcard(`# __Done__\n## __تم سحب الفلوس__\n${LINE}\nانسحب **${money(r.taken)}** من **${r.recipients}** حساب.\n${r.short > 0 ? `باقي **${money(r.short)}** ما انسحب لأن أرصدة المستلمين ما تكفي.` : 'انسحب كل المبلغ.'}\n${LINE}`)],
    components: [],
  });
}

// يوصل صاحب الشركة إشعار بالخاص لما أحد يشتري من أسهمها وتنزل له فلوس
async function notifyFounderBuy(r) {
  if (!clientRef || !r.founder) return;
  const f = r.founder;
  const e = tcard([
    '# __Share Purchase__',
    '## __أحد اشترى من أسهم شركتك__',
    LINE,
    `اشترى **${r.idr.name}** **${fmt(r.qty)}** سهم من **${r.co.ar}** (${r.co.sym}) بسعر **${fmt(r.price)}** للسهم.`,
    `نزل في حسابك البنكي **${money(f.pay)}** (75% من قيمة الشراء).`,
    f.tax > 0 ? `ضريبة الدولة المستحقة عليها: **${money(f.tax)}** (ادفعها من نظام المستثمرين خلال 24 ساعة).` : '',
    LINE,
  ].filter(Boolean).join('\n'), [{ name: 'رصيدك البنكي', value: money(f.balance), inline: true }, { name: 'قيمة الشراء', value: money(r.total), inline: true }]);
  try { const u = await clientRef.users.fetch(f.userId); await u.send({ embeds: [e] }); } catch { /* الخاص مقفل */ }
}

// رسالة مزخرفة بالخاص: بدون أي إشارة للمرسل، العنوان فوق والنص تحته (صامتة: بدون لوق)
// السيرفر اللي فيه الشخص (يفضّل اللي له فيه سجلات، وإلا اللي هو عضو فيه)
async function ownerGuildFor(uid) {
  const guilds = [...clientRef.guilds.cache.values()];
  const db = load();
  for (const gl of guilds) {
    const kk = `${gl.id}:${uid}`;
    if (db.ids?.[kk] || db.chars?.[kk] || db.crime?.users?.[kk]) return gl;
  }
  for (const gl of guilds) if (await gl.members.fetch(uid).catch(() => null)) return gl;
  return null;
}
const ownerUid = raw => (normDigits(String(raw || '')).match(/\d{15,22}/) || [])[0];

async function handleOwnerGiveDrugPick(i) { // اختيار المخدر -> مودل الآيدي والكمية
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.' });
  const drug = require('./crime').DRUGS.find(d => d.id === i.values[0]);
  if (!drug) return i.reply({ content: 'مخدر غير معروف.' });
  return i.showModal(new ModalBuilder().setCustomId(`own_givedrugq:${drug.id}`).setTitle(`إعطاء ${drug.name}`.slice(0, 45)).addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('user').setLabel('آيدي الشخص (ديسكورد)').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(40).setPlaceholder('مثال: 123456789012345678')),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('qty').setLabel('الكمية (كيلو)').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(15)),
  ));
}
async function handleOwnerGiveDrug(i) { // تنفيذ الإعطاء
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.' });
  const uid = ownerUid(i.fields.getTextInputValue('user'));
  if (!uid) return i.reply({ content: 'اكتب ايدي ديسكورد صحيح (أرقام).' });
  const gl = await ownerGuildFor(uid);
  if (!gl) return i.reply({ content: 'ما لقيت الشخص بأي سيرفر فيه البوت (لازم يكون عضو).' });
  const res = await require('./crime').ownerGiveDrug(clientRef, gl.id, uid, i.customId.split(':')[1], i.fields.getTextInputValue('qty'));
  if (res.error) return i.reply({ embeds: [errEmbed(res.error)] });
  return i.reply({ embeds: [tcard(['# __Give Drugs__', '## __تم الإعطاء__', LINE,
    `أعطيت <@${uid}> (\`${uid}\`) **${fmt(res.qty)} كيلو ${res.drug.name}**.`, `> مخزونه الحين: **${fmt(res.total)}** كيلو`,
    res.notified ? '' : '> (تعذر إشعاره: خاصه مقفول، لكن المخدرات انضافت)', LINE].filter(Boolean).join('\n'))] });
}
async function handleOwnerGiveId(i) { // مودل الآيدي -> أسئلة الهوية بالخاص (الاسم، الميلاد، المكان، الفصيلة، الصورة)
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.' });
  const uid = ownerUid(i.fields.getTextInputValue('user'));
  if (!uid) return i.reply({ content: 'اكتب ايدي ديسكورد صحيح (أرقام).' });
  const gl = await ownerGuildFor(uid);
  if (!gl) return i.reply({ content: 'ما لقيت الشخص بأي سيرفر فيه البوت (لازم يكون عضو).' });
  const res = await require('./identity').startOwnerIssue(clientRef, gl, i.user, uid);
  if (res.error) return i.reply({ embeds: [errEmbed(res.error)] });
  return i.reply({ content: `تمام، جاوب على أسئلة هوية <@${uid}> تحت.` });
}

async function handleOwnerDm(i) {
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.' });
  const raw = i.fields.getTextInputValue('user').trim();
  const title = i.fields.getTextInputValue('title').trim();
  const body = i.fields.getTextInputValue('body').trim();
  const db = load(); const t = tdb(db);

  let uid = (normDigits(raw).match(/\d{15,22}/) || [])[0];
  let label = uid;
  if (!uid) { // نبحث بين أسماء الهويات المقبولة
    const q = norm(raw);
    const hits = [...new Map(Object.values(db.ids).filter(r => r.status === 'accepted' && norm(r.name).includes(q)).map(r => [r.userId, r])).values()];
    if (hits.length === 1) { uid = hits[0].userId; label = hits[0].name; }
    else return i.reply({ content: hits.length ? `فيه ${hits.length} أسماء متشابهة (${hits.slice(0, 5).map(r => r.name).join('، ')}). اكتب الايدي بدقة.` : 'ما لقيت الشخص. اكتب ايدي ديسكورد (أرقام) أو اسم هويته.' });
  }

  const e = new EmbedBuilder().setColor(COLOR).setAuthor({ name: 'DRF SYSTEM' })
    .setDescription(`# __${title}__\n\n${body}`.slice(0, 4000))
    .setFooter({ text: 'DRF SYSTEM' }).setTimestamp();
  try {
    const u = await clientRef.users.fetch(uid);
    await u.send({ embeds: [e] });
  } catch {
    return i.reply({ content: 'ما قدرت أرسل له (الايدي غلط أو خاصه مقفل).' });
  }
  const panel = ownerPanel(t, `رسالة أُرسلت إلى ${label}`);
  try { await i.update(panel); } catch { await i.reply(panel); }
}

async function handleOwnerSet(i) {
  if (!(await isBotOwner(i.user.id))) return i.reply({ content: 'غير مصرح.' });
  const sym = i.customId.split(':')[1];
  const db = load(); const t = tdb(db);
  const co = COMPANIES.find(c => c.sym === sym);
  const m = t.market[sym];
  if (!co || !m) return i.reply({ content: 'الشركة ما انلقت.' });

  const raw = normDigits(i.fields.getTextInputValue('price')).replace(/[,،٬\s]/g, '');
  let np;
  const rel = raw.match(/^([+-])(\d+(?:\.\d+)?)%$/);
  if (rel) np = Math.round(m.price * (1 + (rel[1] === '+' ? 1 : -1) * Number(rel[2]) / 100));
  else if (/^\d+$/.test(raw)) np = Number(raw);
  else return i.reply({ content: 'اكتب رقم صحيح أو نسبة مثل `+10%`.' });
  if (np < MIN_PRICE || np > MAX_PRICE) return i.reply({ content: `السعر لازم بين ${fmt(MIN_PRICE)} و ${fmt(MAX_PRICE)}.` });

  // تغيير صامت: بدون لوق، بدون خبر، بدون إشعارات أسعار، بدون قسمة ارتفاع لصاحب الشركة
  const before = m.price;
  m.prev = before; m.price = np;
  m.high = Math.max(m.high, np); m.low = Math.min(m.low, np);
  m.history.push(np);
  if (m.history.length > HISTORY) m.history.splice(0, m.history.length - HISTORY);
  m.updatedAt = new Date().toISOString();
  save(db);

  const panel = ownerPanel(t, `${co.sym}: ${fmt(before)} ← ${fmt(np)}`);
  try { await i.update(panel); } catch { await i.reply(panel); }
  updateBoards().catch(() => {}); // تحديث لوحة الأسعار المباشرة بالسعر الجديد
}

function start(client) {
  clientRef = client;
  const db = load(); tdb(db); save(db); // نتأكد إن السوق موجود
  setInterval(async () => {
    try {
      const info = tick();
      await updateBoards().catch(e => console.error('لوحة الأسعار:', e.message));
      await notifyAlerts(info);
      await notifyOwner(info);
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
  // لا يوجد توزيع نقدي تلقائي لمؤسس الشركة عند شراء الأسهم.
  if (!buy) fields.splice(4, 0, { name: 'رسوم البيع (20%)', value: money(r.fee), inline: true }, { name: 'الربح/الخسارة بعد الرسوم', value: `${signed(r.pl)} ريال دريفت تايمي`, inline: true });
  if (!buy && r.tax > 0) fields.push({ name: 'ضريبة الدولة المستحقة (25% من الربح)', value: `${money(r.tax)}\nادفعها خلال 24 ساعة من **نظام المستثمرين** وإلا تتوقف خدماتك.` });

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
  if (buy && r.founder) notifyFounderBuy(r).catch(() => {});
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
  if (i.isStringSelectMenu() && i.customId === 'own_pick') { await handleOwnerPick(i); return true; }
  if ((i.isButton() && i.customId === 'own_cash') || (i.isModalSubmit() && i.customId === 'own_cashq')) { await handleOwnerCash(i); return true; }
  if (i.isStringSelectMenu() && i.customId === 'own_taxsector') { await handleOwnerTaxSector(i); return true; }
  if (i.isStringSelectMenu() && i.customId.startsWith('own_taxcompanies:')) { await handleOwnerTaxCompanies(i); return true; }
  if (i.isModalSubmit() && i.customId.startsWith('own_taxamount:')) { await handleOwnerTaxAmount(i); return true; }
  if (i.isButton() && (i.customId.startsWith('own_taxconfirm:') || i.customId.startsWith('own_taxcancel:'))) { await handleOwnerTaxConfirm(i); return true; }
  if (i.isModalSubmit() && i.customId === 'own_audit') { await handleOwnerMoneyAudit(i); return true; }
  if (i.isModalSubmit() && i.customId === 'own_fullreset') { await handleOwnerFullResetModal(i); return true; }
  if (i.isButton() && (i.customId.startsWith('own_fullresetok:') || i.customId === 'own_fullresetno')) { await handleOwnerFullResetButton(i); return true; }
  if (i.isStringSelectMenu() && i.customId === 'own_delstockpick') { await handleOwnerDeleteStockPick(i); return true; }
  if (i.isButton() && (i.customId.startsWith('own_delstockok:') || i.customId === 'own_delstockno')) { await handleOwnerDeleteStockButton(i); return true; }
  if (i.isStringSelectMenu() && i.customId === 'own_delcopick') { await handleOwnerDeleteCompanyPick(i); return true; }
  if (i.isButton() && (i.customId.startsWith('own_delcok:') || i.customId === 'own_delcno')) { await handleOwnerDeleteCompanyButton(i); return true; }
  if (i.isModalSubmit() && i.customId.startsWith('own_set:')) { await handleOwnerSet(i); return true; }
  if (i.isModalSubmit() && i.customId === 'own_dm') { await handleOwnerDm(i); return true; }
  if (i.isStringSelectMenu() && i.customId === 'own_givedrugpick') { await handleOwnerGiveDrugPick(i); return true; }
  if (i.isModalSubmit() && i.customId.startsWith('own_givedrugq:')) { await handleOwnerGiveDrug(i); return true; }
  if (i.isModalSubmit() && i.customId === 'own_giveid') { await handleOwnerGiveId(i); return true; }
  if (i.isButton() && (i.customId === 'own_taxok' || i.customId === 'own_taxno')) { await handleOwnerTaxButton(i); return true; }
  if (i.isModalSubmit() && i.customId === 'own_claw') { await handleOwnerClaw(i); return true; }
  if (i.isButton() && (i.customId.startsWith('own_clawok:') || i.customId.startsWith('own_clawno:'))) { await handleOwnerClawButton(i); return true; }
  if (i.isStringSelectMenu() && i.customId === 'own_ctpick') { await handleOwnerCtPick(i); return true; }
  if (i.isModalSubmit() && i.customId.startsWith('own_ctamt:')) { await handleOwnerCtAmount(i); return true; }
  if (i.isButton() && (i.customId.startsWith('own_ctok:') || i.customId.startsWith('own_ctno:'))) { await handleOwnerCtButton(i); return true; }
  return false;
}

module.exports = {
  commands, handle, start, closePortfolioSync, handleOwnerMessage,
  api: { addCompany: opAddCompany, portfolioSummary, refreshBoards: () => updateBoards(), COMPANIES, MIN_PRICE, MAX_PRICE, MAX_COMPANIES },
  _t: { pendingClaw, clawScan, applyClaw, handleOwnerClaw, handleOwnerClawButton, pendingCT, parseBigAmount, manualTaxCandidates, applyManualCompanyTax, handleOwnerCtPick, handleOwnerCtAmount, handleOwnerCtButton, taxableCompanies, applyCompanyTax, notifyFounderBuy, notifyCompanyTax, handleOwnerTaxButton, handleOwnerDm, notifyOwner, ownerPanel, handleOwnerPick, handleOwnerSet, opAddCompany, setClient: c => { clientRef = c; }, tick, tdb, opBuy, opSell, opCreatePortfolio, opToggleAlert, notifyAlerts, findCompany, buildBoardSvg, COMPANIES, MAX_PRICE, MIN_PRICE },
};
