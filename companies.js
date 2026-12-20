// نظام شركات دريفت (عقارات / نفط ومصافي / سيارات / اتصالات + شركات الأسهم ونقل الملكية)
const {
  EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle,
  AttachmentBuilder, SlashCommandBuilder, PermissionFlagsBits, ChannelType, MessageFlags,
} = require('discord.js');
const { load, save, banner } = require('./store');
const bank = require('./bank');
const trading = require('./trading');
const { renderDeed } = require('./deed');
const { gate, liteGate, pushTx, genRef, blog, errEmbed, money, fmt, LINE, normAr, normDigits, addTax, TAX_RATE } = bank.api;

/* ===================== الإعدادات ===================== */
const COLOR = 0x808080; // رصاصي
const BRAND = 'Drift Time Companies';
const FOOTER = { text: 'DRF SYSTEM | Drift Time Companies' };
const EPH = MessageFlags.Ephemeral;
const TICK_MS = 30 * 1000;        // كل كم ثانية تتحرك الأسعار
const OIL_ORDER_MIN_MS = 20 * 60 * 1000; // مهلة احتياطية بين محاولات التصدير
const OIL_ORDER_COOLDOWN_MS = 60 * 60 * 1000; // مدة الانتظار بعد قبول/رفض طلب تصدير قبل ما يجي طلب جديد (غيّر 60 لعدد الدقايق)
const OIL_PRODUCTION_MS = 5 * 60 * 1000; // المصنع الأساسي: 100 برميل كل خمس دقائق
const OIL_UPGRADED_PRODUCTION_MS = 10 * 60 * 1000; // المصنع المطور: 1000 برميل كل عشر دقائق
const OIL_BARRELS_PER_BATCH = 100; // إنتاج المصنع الأساسي
const OIL_UPGRADED_BARRELS_PER_BATCH = 1000; // إنتاج المصنع المطور
const OIL_UPGRADE_PRICE = 1000000; // تطوير المصنع مرة واحدة
const OIL_FACTORY_PRICE = 500000; // سعر شراء مصنع النفط
const OIL_COST_PER_BARREL = 280; // تكلفة إنتاج البرميل الواحد
const OIL_BATCH_COST = OIL_BARRELS_PER_BATCH * OIL_COST_PER_BARREL; // 28,000 ريال لكل دفعة أساسية
const OIL_UPGRADED_BATCH_COST = OIL_UPGRADED_BARRELS_PER_BATCH * OIL_COST_PER_BARREL; // 280,000 ريال لكل دفعة مطورة
const OIL_SUPER_PRICE = 10000000; // المصنع الفائق: يُدفع من خزنة النفط
const OIL_SUPER_PRODUCTION_MS = 60 * 1000; // المصنع الفائق: 10,000 برميل كل دقيقة
const OIL_SUPER_BARRELS_PER_BATCH = 10000;
const MAX_EMPLOYEES = 20; // أقصى عدد موظفين لكل شركة
const SALARY_ALERT_COOLDOWN_MS = 15 * 60 * 1000; // أقل مدة بين تنبيهات الرواتب
function oilSpec(f) {
  if (f?.super) return { ms: OIL_SUPER_PRODUCTION_MS, qty: OIL_SUPER_BARRELS_PER_BATCH, label: 'دقيقة' };
  if (f?.upgraded) return { ms: OIL_UPGRADED_PRODUCTION_MS, qty: OIL_UPGRADED_BARRELS_PER_BATCH, label: '10 دقائق' };
  return { ms: OIL_PRODUCTION_MS, qty: OIL_BARRELS_PER_BATCH, label: '5 دقائق' };
}
const OIL_TARGET_PROFIT = 20; // أقل ربح مستهدف للبرميل؛ وقد يرتفع إلى 30 حسب السوق
const OIL_PRICE_MIN = 300; // أقل سعر بيع: 280 تكلفة + 20 ربح
const OIL_PRICE_MAX = 310; // أعلى سعر بيع: 280 تكلفة + 30 ربح
const MAX_QTY = 10000;            // أقصى كمية للأمر الواحد لتقليل الشراء/التصنيع/البيع بالجملة
const HISTORY = 60;               // نقاط تاريخ السعر المحفوظة (متابع الأسعار)
const RES_MIN = 100, RES_MAX = 200; // أسعار الموارد العامة

// الصناعات المتوفرة. (العقارات حسب طلبك، والنفط والاتصالات أرقامها مبدئية وتتعدل من هنا)
const INDUSTRIES = {
  estate: {
    name: 'عقارات',
    resources: [{ id: 'cement', name: 'أسمنت' }, { id: 'tile', name: 'بلاط' }, { id: 'brick', name: 'طوبة' }, { id: 'steel', name: 'حديد' }, { id: 'land', name: 'أرض' }],
    products: [
      { id: 'apartment', name: 'شقة', need: 500, base: 550000 },
      { id: 'house', name: 'بيت', need: 1000, base: 1100000 },
      { id: 'villa', name: 'فيلا', need: 2000, base: 2200000 },
      { id: 'mansion', name: 'قصر', need: 5000, base: 5500000 },
    ],
    // أسعار العقارات: ترتفع كثير وتنزل خفيف
    profile: { up: 0.50, upMin: 0.004, upMax: 0.010, downMin: 0.004, downMax: 0.010, lo: 0.85, hi: 1.25 },
  },
  // النفط: مصنع آلي ينتج براميل جاهزة بتكلفة 280 ريالاً للبرميل وسعر سوق 300–310 ريال.
  oil: {
    name: 'نفط ومصافي',
    resources: [], // النفط ينتج براميل جاهزة تلقائياً ولا يحتاج شراء مواد خام يدوياً
    products: [{ id: 'crude', name: 'برميل نفط', need: 1, base: OIL_PRICE_MIN }],
    profile: { up: 0.50, upMin: 0.1, upMax: 0.3, downMin: 0.1, downMax: 0.3, lo: 1, hi: 1.0333333333 },
  },
  cars: {
    name: 'سيارات',
    resources: [{ id: 'steel', name: 'حديد السيارات' }, { id: 'parts', name: 'قطع ميكانيكية' }, { id: 'electronics', name: 'أنظمة إلكترونية' }],
    // كتالوج موديلات فعلية؛ يختار اللاعب الموديل عند التصنيع والبيع ونقل الملكية.
    products: [
      { id: 'kia_k4', name: 'Kia K4', need: 200, base: 50000 },
      { id: 'kia_k5', name: 'Kia K5', need: 260, base: 65000 },
      { id: 'kia_k8', name: 'Kia K8', need: 360, base: 90000 },
      { id: 'kia_k9', name: 'Kia K9', need: 480, base: 120000 },
      { id: 'toyota_corolla', name: 'Toyota Corolla', need: 210, base: 52000 },
      { id: 'toyota_camry', name: 'Toyota Camry', need: 280, base: 70000 },
      { id: 'toyota_land_cruiser', name: 'Toyota Land Cruiser', need: 600, base: 150000 },
      { id: 'hyundai_elantra', name: 'Hyundai Elantra', need: 200, base: 48000 },
      { id: 'hyundai_sonata', name: 'Hyundai Sonata', need: 290, base: 72000 },
      { id: 'nissan_patrol', name: 'Nissan Patrol', need: 620, base: 155000 },
      // إضافات سيارات شفروليه بتكلفة تصنيع أقل من بقية الموديلات.
      { id: 'chevrolet_tahoe_2018', name: 'شفروليه تاهو 2018', need: 150, base: 85000 },
      { id: 'chevrolet_tahoe_2021', name: 'شفروليه تاهو 2021', need: 180, base: 110000 },
      { id: 'chevrolet_caprice_2009', name: 'شفروليه كابرس 2009', need: 110, base: 35000 },
    ],
    profile: { up: 0.50, upMin: 0.003, upMax: 0.007, downMin: 0.003, downMax: 0.007, lo: 0.97, hi: 1.05 },
  },
  telecom: {
    name: 'اتصالات',
    resources: [{ id: 'tower', name: 'أبراج' }, { id: 'fiber', name: 'ألياف' }, { id: 'device', name: 'أجهزة' }],
    products: [
      { id: 'plan', name: 'باقة اتصال', need: 300, base: 190000 },
      { id: 'local', name: 'شبكة محلية', need: 1000, base: 650000 },
      { id: 'national', name: 'شبكة وطنية', need: 3000, base: 1900000 },
    ],
    profile: { up: 0.50, upMin: 0.004, upMax: 0.012, downMin: 0.004, downMax: 0.012, lo: 0.85, hi: 1.25 },
  },
};
const MAX_STOCK_COMPANIES = 5; // شركات الأسهم للشخص الواحد (يتحكم فيها trading.js)

/* ===================== الأوامر ===================== */
const commands = [
  new SlashCommandBuilder().setName('شركات')
    .setDescription('إرسال بنل نظام شركات دريفت في الروم')
    .addChannelOption(o => o.setName('الروم').setDescription('الروم اللي يرسل فيه (اختياري)').addChannelTypes(ChannelType.GuildText))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
].map(c => c.toJSON());

/* ===================== البيانات ===================== */
const k = (g, u) => `${g}:${u}`;
const norm = s => normAr(normDigits(String(s))).replace(/\s+/g, ' ');
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const rnd = (a, b) => a + Math.random() * (b - a);
const signed = n => (n > 0 ? `+${fmt(n)}` : n < 0 ? `-${fmt(-n)}` : '0');
const pctText = (a, b) => (b ? `${a >= 0 ? '+' : '-'}${Math.abs((a / b) * 100).toFixed(1)}%` : '0.0%');

function cdb(db) {
  db.cos ||= {};
  const C = db.cos;
  C.companies ||= {}; C.seq ||= 0; C.res ||= {}; C.prod ||= {}; C.transfers ||= {}; C.assets ||= {};
  for (const co of Object.values(C.companies)) {
    co.inv ||= { res: {}, prod: {} };
    co.inv.res ||= {};
    co.inv.prod ||= {};
  }
  for (const [sid, ind] of Object.entries(INDUSTRIES)) {
    for (const r of ind.resources) C.res[`${sid}.${r.id}`] ||= { price: sid === 'cars' ? 75 : Math.round(rnd(RES_MIN, RES_MAX)) };
    if (sid === 'cars') for (const r of ind.resources) C.res[`${sid}.${r.id}`].price = 75;
    for (const p of ind.products) {
      C.prod[`${sid}.${p.id}`] ||= { price: p.base, prev: p.base, base: p.base, history: [p.base] };
      // ترحيل سعر النفط إلى نطاق السوق الجديد: 300–310 ريال للبرميل.
      if (sid === 'oil' && p.id === 'crude') {
        const market = C.prod['oil.crude'];
        market.base = OIL_PRICE_MIN;
        market.price = clamp(Math.round(Number(market.price) || market.base), OIL_PRICE_MIN, OIL_PRICE_MAX);
        market.prev = clamp(Math.round(Number(market.prev) || market.price), OIL_PRICE_MIN, OIL_PRICE_MAX);
        market.history = Array.isArray(market.history) ? market.history.slice(-HISTORY).map(v => clamp(Math.round(Number(v) || market.base), OIL_PRICE_MIN, OIL_PRICE_MAX)) : [market.price];
        if (!market.history.length) market.history = [market.price];
      }
      // ترحيل أسعار موديلات السيارات القديمة إلى الأسعار المتوازنة الجديدة.
      if (sid === 'cars') {
        const market = C.prod[`cars.${p.id}`];
        const lo = Math.round(p.base * 0.97), hi = Math.round(p.base * 1.08);
        market.base = p.base;
        market.price = clamp(Math.round(Number(market.price) || p.base), lo, hi);
        market.prev = clamp(Math.round(Number(market.prev) || market.price), lo, hi);
        market.history = Array.isArray(market.history) ? market.history.slice(-HISTORY).map(v => clamp(Math.round(Number(v) || p.base), lo, hi)) : [market.price];
        if (!market.history.length) market.history = [market.price];
      }
    }
  }
  // تحقق متكرر من شراء المصنع القديم: لا نترك paid=false عالقًا إذا كان إثبات الدفع موجودًا.
  // بعض الإصدارات السابقة خزّنت حالة المصنع قبل أن تسجّل paid بشكل صحيح؛ لذلك نفحص
  // سجل البنك في كل تحميل، ونقبل أيضًا دليل الإنتاج السابق الذي لا يمكن أن يحدث إلا بعد التفعيل.
  const bankAccounts = bank.api.bankDb(db).accounts;
  const hasOilFactoryPayment = acct => Array.isArray(acct?.tx) && acct.tx.some(tx => {
    if (!tx) return false;
    const type = String(tx.type || '').toLowerCase();
    const note = norm(tx.note || '');
    const amount = Math.abs(Number(tx.amount) || 0);
    const recognizedType = ['oil_factory', 'oil-factory', 'oil_factory_purchase', 'company_oil_factory', 'buy_oil_factory'].includes(type);
    const recognizedNote = note.includes('شراء مصنع نفط') || note.includes('شراء مصنع نفط ومصافي');
    return amount >= OIL_FACTORY_PRICE && (recognizedType || recognizedNote);
  });
  for (const co of Object.values(C.companies)) {
    if (co.sector !== 'oil') continue;
    const acct = bankAccounts[k(co.guildId, co.owner)];
    const ledgerProof = hasOilFactoryPayment(acct);
    const factory = co.factory || (co.factory = {});
    const productionProof = Number(co.made) > 0 || Number(factory.totalProduced) > 0 || Number(factory.productionBatches) > 0 || Number(factory.lastProductionAt) > 0 || (Array.isArray(acct?.tx) && acct.tx.some(tx => tx?.type === 'oil_production' && norm(tx.note || '').includes(norm(co.name))));
    const verified = factory.paid === true || factory.paymentVerified === true || ledgerProof || productionProof;
    if (factory.paid !== verified || factory.paymentVerified !== verified) {
      factory.paid = verified;
      factory.paymentVerified = verified;
      if (verified) {
        factory.purchaseVerifiedAt ||= Date.now();
        factory.paymentVerificationSource ||= ledgerProof ? 'bank_transaction' : productionProof ? 'historical_production' : 'saved_verified_flag';
      }
    }
    factory.purchasePrice = OIL_FACTORY_PRICE;
    if (typeof factory.autoProductionEnabled !== 'boolean') factory.autoProductionEnabled = true;
    if (typeof factory.useTreasury !== 'boolean') factory.useTreasury = true;
    factory.upgraded = factory.upgraded === true;
    factory.treasury = Math.max(0, Number(factory.treasury) || 0);
    factory.totalProduced = Math.max(0, Number(factory.totalProduced) || Number(co.made) || 0);
    if (!Number(factory.nextProductionAt)) factory.nextProductionAt = Date.now() + (oilSpec(factory).ms);
    if (!Number(factory.nextOrderAt)) factory.nextOrderAt = Date.now() + OIL_ORDER_MIN_MS;
    if (!Number.isFinite(Number(factory.ordersSent))) factory.ordersSent = 0;
    const finished = co.inv?.prod?.crude;
    if (finished) finished.cost = Math.max(0, Number(finished.qty) || 0) * OIL_COST_PER_BARREL;
  }
  // إعادة تسعير مخزون موارد السيارات القديم على السعر الجديد الثابت (75 ريالًا للوحدة).
  for (const co of Object.values(C.companies)) {
    if (co.sector !== 'cars' || !co.inv?.res) continue;
    for (const r of INDUSTRIES.cars.resources) {
      const slot = co.inv.res[r.id];
      if (slot) slot.cost = Math.max(0, Number(slot.qty) || 0) * 75;
    }
  }
  return C;
}

const indOf = c => INDUSTRIES[c.sector];
const isInvestor = (db, g, u) => !!db.invest?.investors?.[k(g, u)];
const myCompanies = (C, g, u) => Object.values(C.companies).filter(c => c.guildId === g && c.owner === u);

function findByName(list, text) {
  const q = norm(text);
  return list.find(x => norm(x.name) === q || x.id === q) || list.find(x => q.length >= 2 && norm(x.name).includes(q));
}

/* ===================== حركة الأسعار ===================== */
function tick() {
  const db = load();
  const C = cdb(db);
  for (const co of Object.values(C.companies)) {
    co.inv ||= { res: {}, prod: {} };
    co.inv.res ||= {};
    co.inv.prod ||= {};
  }
  for (const [sid, ind] of Object.entries(INDUSTRIES)) {
    for (const r of ind.resources) { // سعر وحدة الخام النفطية 2.8 ريال.
      const m = C.res[`${sid}.${r.id}`];
      if (sid === 'cars') { m.price = 75; continue; }
      let np = Math.round(m.price * (1 + (Math.random() - 0.5) * 0.04));
      if (np === m.price) np += Math.random() < 0.5 ? -1 : 1;
      m.price = clamp(np, RES_MIN, RES_MAX);
    }
    const pf = ind.profile;
    for (const p of ind.products) {
      const m = C.prod[`${sid}.${p.id}`];
      if (sid === 'oil' && p.id === 'crude') {
        m.prev = m.price;
        const delta = Math.random() < 0.5 ? -1 : 1;
        m.price = clamp(m.price + delta * (Math.random() < 0.25 ? 2 : 1), OIL_PRICE_MIN, OIL_PRICE_MAX);
        m.history.push(m.price);
        if (m.history.length > HISTORY) m.history.splice(0, m.history.length - HISTORY);
        continue;
      }
      const nearCap = m.price > p.base * pf.hi * 0.9;
      const up = Math.random() < (nearCap ? 0.5 : pf.up); // قرب السقف يهدأ الصعود
      const mag = (up ? rnd(pf.upMin, pf.upMax) : rnd(pf.downMin, pf.downMax)) / 100;
      let np = Math.round(m.price * (1 + (up ? mag : -mag)));
      if (np === m.price) np += up ? 1 : -1;
      m.prev = m.price;
      m.price = clamp(np, Math.round(p.base * pf.lo), Math.round(p.base * pf.hi));
      m.history.push(m.price);
      if (m.history.length > HISTORY) m.history.splice(0, m.history.length - HISTORY);
    }
  }
  save(db);
}

/* ===================== العمليات (متزامنة) ===================== */
function parseQty(text, allowAll) {
  const s = normDigits(String(text || '')).replace(/[,،٬\s]/g, '');
  if (allowAll && ['الكل', 'كل', 'all'].includes(s.toLowerCase())) return { all: true };
  if (!/^\d{1,9}$/.test(s) || Number(s) < 1) return { error: 'اكتب الكمية **بالأرقام فقط** (رقم صحيح من 1 وفوق).' };
  if (Number(s) > MAX_QTY) return { error: `الحد الأقصى للأمر الواحد **${fmt(MAX_QTY)}**.` };
  return { value: Number(s) };
}

function opCreate(g, u, sector, name) {
  const db = load();
  const gt = gate(db, g, u);
  if (gt.error) return gt;
  if (!isInvestor(db, g, u)) return { error: 'إنشاء الشركات **للمستثمرين فقط**.\nصِر مستثمر من **نظام المستثمرين** أول.' };
  const ind = INDUSTRIES[sector];
  if (!ind) return { error: 'نوع الشركة غير متوفر.' };
  name = String(name || '').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 40) return { error: 'اسم الشركة لازم يكون من **2 إلى 40** حرف.' };
  const C = cdb(db);
  if (myCompanies(C, g, u).some(c => c.sector === sector)) return { error: `عندك شركة **${ind.name}** بالفعل.` };
  if (Object.values(C.companies).some(c => c.guildId === g && norm(c.name) === norm(name))) return { error: 'يوجد شركة بنفس الاسم.' };
  // مصنع النفط يتطلب 500,000 ريال عند الإنشاء.
  if (sector === 'oil' && gt.acct.balance < OIL_FACTORY_PRICE) return { error: `تحتاج **${money(OIL_FACTORY_PRICE)}** لإنشاء مصنع النفط. رصيدك الحالي: **${money(gt.acct.balance)}**.` };
  if (sector === 'oil') {
    gt.acct.balance -= OIL_FACTORY_PRICE;
    pushTx(gt.acct, { type: 'oil_factory', amount: OIL_FACTORY_PRICE, ref: genRef(), note: 'شراء مصنع نفط ومصافي' });
  }
  const id = `C${++C.seq}`;
  const co = { id, guildId: g, owner: u, sector, name, createdAt: new Date().toISOString(), inv: { res: {}, prod: {} }, made: 0, sold: 0, revenue: 0, profit: 0 };
  if (sector === 'oil') co.factory = { purchasePrice: OIL_FACTORY_PRICE, paid: true, paymentVerified: true, totalProduced: 0, productionBatches: 0, nextProductionAt: Date.now() + OIL_PRODUCTION_MS, nextOrderAt: Date.now() + OIL_ORDER_MIN_MS, ordersSent: 0 };
  C.companies[id] = co;
  save(db);
  return { co, ind, idr: gt.idr };
}

function opBuyRes(g, u, cid, rid, qtyText) {
  const db = load();
  const gt = gate(db, g, u);
  if (gt.error) return gt;
  const C = cdb(db);
  const co = C.companies[cid];
  if (!co || co.owner !== u || co.guildId !== g) return { error: 'هذي الشركة مو لك أو انحذفت.' };
  const ind = indOf(co);
  const r = ind.resources.find(x => x.id === rid);
  if (!r) return { error: co.sector === 'oil' ? 'مصنع النفط ينتج البراميل تلقائياً ولا يحتاج شراء مواد خام.' : 'المورد غير متوفر.' };
  const q = parseQty(qtyText, false);
  if (q.error) return q;
  const price = C.res[`${co.sector}.${rid}`].price, total = price * q.value;
  if (gt.acct.balance < total) return { error: `رصيدك البنكي **غير كافي**.\nالإجمالي: **${money(total)}** (${fmt(q.value)} × ${fmt(price)})\nرصيدك: **${money(gt.acct.balance)}**.` };
  gt.acct.balance -= total;
  const ref = genRef();
  pushTx(gt.acct, { type: 'co_res', amount: total, ref, note: `${fmt(q.value)} × ${r.name}` });
  const slot = (co.inv.res[rid] ||= { qty: 0, cost: 0 });
  slot.qty += q.value; slot.cost += total;
  save(db);
  return { co, r, qty: q.value, price, total, held: slot.qty, balance: gt.acct.balance, ref, idr: gt.idr };
}

function opCraft(g, u, cid, pid, qtyText) {
  const db = load();
  const gt = gate(db, g, u);
  if (gt.error) return gt;
  const C = cdb(db);
  const co = C.companies[cid];
  if (!co || co.owner !== u || co.guildId !== g) return { error: 'هذي الشركة مو لك أو انحذفت.' };
  const ind = indOf(co);
  const p = ind.products.find(x => x.id === pid);
  if (!p) return { error: 'المنتج غير متوفر.' };
  if (co.sector === 'oil') return { error: 'مصنع النفط ينتج 100 برميل جاهز تلقائياً كل 5 دقائق؛ لا تستخدم التصنيع اليدوي.' };
  const q = parseQty(qtyText, false);
  if (q.error) return q;
  const missing = [];
  for (const r of ind.resources) {
    const need = p.need * q.value, have = co.inv.res[r.id]?.qty || 0;
    if (have < need) missing.push(`${r.name}: ناقصك **${fmt(need - have)}** (عندك ${fmt(have)} من ${fmt(need)})`);
  }
  if (missing.length) return { error: `ما تكفي الموارد لتصنيع **${fmt(q.value)} ${p.name}** (كل ${p.name} يحتاج ${fmt(p.need)} من كل مورد):\n${missing.join('\n')}` };
  let cost = 0;
  for (const r of ind.resources) {
    const slot = co.inv.res[r.id], use = p.need * q.value;
    const part = slot.cost * (use / slot.qty);
    cost += part; slot.qty -= use; slot.cost -= part;
    if (slot.qty <= 0) delete co.inv.res[r.id];
  }
  const out = (co.inv.prod[pid] ||= { qty: 0, cost: 0 });
  out.qty += q.value; out.cost += cost; out.craftedAt ||= new Date().toISOString();
  co.made += q.value;
  save(db);
  return { co, p, qty: q.value, cost: Math.round(cost), stock: out.qty, idr: gt.idr };
}

function opSell(g, u, cid, pid, qtyText) {
  const db = load();
  const gt = gate(db, g, u);
  if (gt.error) return gt;
  const C = cdb(db);
  const co = C.companies[cid];
  if (!co || co.owner !== u || co.guildId !== g) return { error: 'هذي الشركة مو لك أو انحذفت.' };
  const ind = indOf(co);
  const p = ind.products.find(x => x.id === pid);
  const slot = co.inv.prod[pid];
  if (!p || !slot || slot.qty < 1) return { error: `ما عندك **${p?.name || 'منتجات'}** جاهزة للبيع. صنّعها أول.` };
  const q = parseQty(qtyText, true);
  if (q.error) return q;
  const qty = q.all ? slot.qty : q.value;
  if (qty > slot.qty) return { error: `عندك **${fmt(slot.qty)}** ${p.name} فقط.` };
  if (co.sector === 'oil') {
    if (co.factory?.paid !== true) return { error: `مصنع النفط غير مفعّل. يجب شراء المصنع ودفع ${money(OIL_FACTORY_PRICE)} أولاً.` };
    const pendingExport = Object.values(C.transfers).some(o => o?.kind === 'oil_export' && o.companyId === co.id && o.status === 'pending');
    if (pendingExport) return { error: 'لديك طلب تصدير نفط قيد المراجعة. أنهِ الطلب أولاً قبل البيع اليدوي.' };
    const lastSale = Number(co.lastOilSaleAt) || 0;
    if (Date.now() - lastSale < 5 * 60 * 1000) return { error: 'بيع النفط متاح مرة كل 5 دقائق لكل مصنع.' };
  }
  let price = C.prod[`${co.sector}.${pid}`].price;
  const costPart = slot.cost * (qty / slot.qty);
  // أرباح العقارات والسيارات محددة كصافي ربح بعد ضريبة الدولة 25%.
  // نحسب سعر البيع من تكلفة التصنيع الفعلية حتى لا تتضخم الأرباح بسبب سعر سوق عشوائي.
  if (co.sector === 'estate' || co.sector === 'cars') {
    const netPerUnit = co.sector === 'cars'
      ? 10000 + Math.floor(Math.random() * 10001)
      : pid === 'apartment'
        ? 30000 + Math.floor(Math.random() * 20001)
        : pid === 'villa'
          ? 120000 + Math.floor(Math.random() * 80001)
          : pid === 'mansion'
            ? 200000 + Math.floor(Math.random() * 100001)
            : null;
    if (netPerUnit !== null) {
      const netTarget = netPerUnit * qty;
      const grossProfit = Math.ceil(netTarget / (1 - TAX_RATE));
      price = Math.ceil((costPart + grossProfit) / qty);
    }
  }
  const total = price * qty;
  if (gt.acct.balance + total > bank.api.MAX_BALANCE) return { error: 'ما نقدر نكمل البيع على هذا الحساب.' };
  const pl = Math.round(total - costPart);
  slot.qty -= qty; slot.cost -= costPart;
  if (slot.qty <= 0) delete co.inv.prod[pid];
  gt.acct.balance += total;
  const tax = co.sector === 'oil' ? 0 : (pl > 0 ? addTax(gt.acct, pl) : 0); // ربح النفط الصافي 20–30 ريالًا حسب سعر السوق
  const ref = genRef();
  if (co.sector === 'oil' && tax > 0) { gt.acct.taxDue = (gt.acct.taxDue || 0) + tax; if (!gt.acct.taxSince) gt.acct.taxSince = new Date().toISOString(); }
  pushTx(gt.acct, { type: 'co_sale', amount: total, ref, note: `${fmt(qty)} × ${p.name} @ ${fmt(price)}` });
  co.sold += qty; co.revenue += total; co.profit += pl - tax;
  if (co.sector === 'oil') co.lastOilSaleAt = Date.now();
  save(db);
  return { co, p, qty, price, total, pl, tax, balance: gt.acct.balance, ref, idr: gt.idr };
}

function opStock(g, u, { name, sym, price }) {
  const db = load();
  const gt = gate(db, g, u);
  if (gt.error) return gt;
  if (!isInvestor(db, g, u)) return { error: 'إنشاء الشركات **للمستثمرين فقط**.\nصِر مستثمر من **نظام المستثمرين** أول.' };
  const r = trading.api.addCompany(g, u, { name, sym, price });
  return r.error ? r : { ...r, idr: gt.idr };
}

// يستخدمه نظام حذف الشخصية
function closeSync(db, guildId, userId) {
  const C = cdb(db);
  for (const c of Object.values(C.companies)) if (c.guildId === guildId && c.owner === userId) delete C.companies[c.id];
}

/* ===================== مصانع النفط والتصدير ===================== */
const OIL_COUNTRIES = ['اليابان', 'الصين', 'الهند', 'كوريا الجنوبية', 'ألمانيا', 'فرنسا', 'إيطاليا', 'تركيا', 'مصر', 'الإمارات', 'البحرين', 'سنغافورة', 'البرازيل', 'إسبانيا', 'هولندا'];

// قفل يمنع تداخل دورات الإنتاج إذا استغرق إرسال رسالة التصدير وقتاً.
let oilTickRunning = false;

// رواتب الموظفين: تُدفع من خزنة النفط مع كل دفعة إنتاج، والنقص ينتج تنبيه فقط.
function runPayroll(db, C, co, now, alerts) {
  const g = co.guildId, owner = co.owner;
  const payer = Object.values(C.companies).filter(c => c.owner === owner && c.guildId === g && c.sector === 'oil' && c.factory?.paid === true)
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))[0];
  if (!payer || payer.id !== co.id) return false;
  const staff = [];
  for (const c of Object.values(C.companies)) if (c.owner === owner && c.guildId === g) for (const e of c.employees || []) staff.push({ e, c });
  if (!staff.length) return false;
  const unpaid = [];
  for (const { e, c } of staff) {
    const acct = db.bank?.accounts?.[`${g}:${e.userId}`];
    const t = Math.max(0, Number(co.factory.treasury) || 0);
    if (!acct) { unpaid.push(`${e.name} (ما عنده حساب بنكي)`); continue; }
    if (t < e.salary) { unpaid.push(`${e.name} - ${money(e.salary)} (${c.name})`); continue; }
    co.factory.treasury = t - e.salary;
    acct.balance += e.salary;
    pushTx(acct, { type: 'company_salary', amount: e.salary, ref: genRef(), note: `راتب من شركة ${c.name}` });
  }
  if (unpaid.length && now - (Number(co.factory.lastSalaryAlertAt) || 0) >= SALARY_ALERT_COOLDOWN_MS) {
    co.factory.lastSalaryAlertAt = now;
    alerts.push({ ownerId: owner, companyName: co.name, unpaid, treasury: Math.max(0, Number(co.factory.treasury) || 0) });
  }
  return true;
}

// ينتج المصنع 100 برميل جاهز كل خمس دقائق. تكلفة الدفعة 28,000 ريال (280 للبرميل).
async function oilTick(client) {
  if (oilTickRunning) return;
  oilTickRunning = true;
  try {
    const db = load(), C = cdb(db), now = Date.now();
    let changed = false;
    const notifications = [];
    const salaryAlerts = [];
    for (const co of Object.values(C.companies)) {
      if (co.sector !== 'oil') continue;
      co.factory ||= { purchasePrice: OIL_FACTORY_PRICE, paid: false, paymentVerified: false, totalProduced: co.made || 0, productionBatches: 0, nextProductionAt: now + OIL_PRODUCTION_MS, nextOrderAt: now + OIL_ORDER_MIN_MS, ordersSent: 0 };
      co.factory.purchasePrice = OIL_FACTORY_PRICE;
      if (co.factory.paid !== true) {
        if (co.factory.lastProductionStatus !== 'factory_not_paid') { co.factory.lastProductionStatus = 'factory_not_paid'; changed = true; }
        continue;
      }
      if (co.factory.autoProductionEnabled === false) {
        if (co.factory.lastProductionStatus !== 'manually_paused') { co.factory.lastProductionStatus = 'manually_paused'; changed = true; }
        continue;
      }
      const productionInterval = oilSpec(co.factory).ms;
      const productionQty = oilSpec(co.factory).qty;
      const productionCost = productionQty * OIL_COST_PER_BARREL;
      if (!Number(co.factory.nextProductionAt)) co.factory.nextProductionAt = now + productionInterval;

      // تكلفة الإنتاج تُخصم من خزنة المصنع فقط؛ لا يتم السحب من الرصيد البنكي الشخصي.
      if (now >= Number(co.factory.nextProductionAt)) {
        const treasury = Math.max(0, Number(co.factory.treasury) || 0);
        if (co.factory.useTreasury !== false && treasury >= productionCost) {
          co.factory.treasury = treasury - productionCost;
          const ref = genRef();
          const finished = (co.inv.prod.crude ||= { qty: 0, cost: 0 });
          finished.qty += productionQty;
          finished.cost += productionCost;
          co.made = (co.made || 0) + productionQty;
          co.factory.totalProduced = (co.factory.totalProduced || 0) + productionQty;
          co.factory.productionBatches = (co.factory.productionBatches || 0) + 1;
          co.factory.lastProductionAt = now;
          co.factory.lastProductionStatus = 'success';
          co.factory.lastProductionRef = ref;
        } else {
          co.factory.lastProductionStatus = co.factory.useTreasury === false ? 'treasury_mode_disabled' : 'treasury_insufficient';
        }
        co.factory.nextProductionAt = now + productionInterval;
        runPayroll(db, C, co, now, salaryAlerts);
        changed = true;
      }

      const pendingOrder = Object.values(C.transfers).find(o => o?.kind === 'oil_export' && o.companyId === co.id && o.status === 'pending');
      if (pendingOrder) {
        // إذا تعذر إرسال الخاص، يبقى الطلب معلقًا ويعاد إرسال الرسالة بدل إخفائه أو إلغائه.
        if (!pendingOrder.dmSentAt && now >= (Number(pendingOrder.nextDmRetryAt) || 0) && client) {
          const slot = co.inv.prod.crude;
          notifications.push({ ownerId: co.owner, companyId: co.id, orderId: pendingOrder.id, qty: pendingOrder.qty, country: pendingOrder.country, unitPrice: pendingOrder.unitPrice, availableStock: Number(slot?.qty) || 0, companyName: co.name });
        }
        continue;
      }
      if (now < (Number(co.factory.nextOrderAt) || 0)) continue;
      const slot = co.inv.prod.crude;
      const availableStock = Math.max(0, Number(slot?.qty) || 0);
      if (availableStock < 100) {
        co.factory.nextOrderAt = now + OIL_PRODUCTION_MS;
        changed = true;
        continue;
      }
      const availableOrders = [100, 1000].filter(n => availableStock >= n);
      const qty = availableOrders[Math.floor(Math.random() * availableOrders.length)];
      const country = OIL_COUNTRIES[Math.floor(Math.random() * OIL_COUNTRIES.length)];
      const orderId = genRef();
      const unitPrice = C.prod['oil.crude'].price;
      C.transfers[`oil:${orderId}`] = { id: orderId, kind: 'oil_export', companyId: co.id, guildId: co.guildId, owner: co.owner, qty, country, unitPrice, status: 'pending', createdAt: now, dmAttempts: 0, nextDmRetryAt: now, dmSentAt: null };
      co.factory.ordersSent = (co.factory.ordersSent || 0) + 1;
      co.factory.nextOrderAt = now + OIL_ORDER_MIN_MS;
      changed = true;
      if (client) notifications.push({ ownerId: co.owner, companyId: co.id, orderId, qty, country, unitPrice, availableStock, companyName: co.name });
    }

    // احفظ الإنتاج والطلبات قبل أي اتصال خارجي حتى لا تضيع تحديثات السوق أو تحدث دفعة مكررة.
    if (changed) save(db);

    for (const al of salaryAlerts) {
      try {
        if (!client) break;
        const owner = await client.users.fetch(al.ownerId);
        await owner.send({ embeds: [ccard(['# __Payroll Alert__', '## __تنبيه رواتب الموظفين__', LINE,
          `خزنة النفط في **${al.companyName}** ما كفت لدفع رواتب بعض الموظفين.`,
          `**رصيد الخزنة الحالي:** ${money(al.treasury)}`,
          '**لم يُدفع لهم:**', ...al.unpaid.map(x => `> ${x}`), LINE,
          'أضف أموال إلى خزنة النفط وتنصرف الرواتب مع الدفعة القادمة.'].join('\n'))] });
      } catch (e) { console.warn('تعذر إرسال تنبيه الرواتب:', e.message); }
    }

    for (const notice of notifications) {
      try {
        const owner = await client.users.fetch(notice.ownerId);
        const total = notice.unitPrice * notice.qty;
        const profitPerBarrel = Math.max(0, notice.unitPrice - OIL_COST_PER_BARREL);
        await owner.send({ embeds: [ccard(['# __International Oil Request__', '## __طلب شراء نفط دولي__', LINE,
          `**الدولة الطالبة:** ${notice.country}`,
          `**المصنع:** ${notice.companyName}`,
          `**الكمية المطلوبة:** ${fmt(notice.qty)} برميل`,
          `**المتاح قبل الطلب:** ${fmt(notice.availableStock)} برميل`,
          `**سعر البرميل الحالي:** ${money(notice.unitPrice)} (تكلفة 280 ريالًا + ربح ${money(profitPerBarrel)} للبرميل)`,
          `**قيمة الطلب:** ${money(total)}`,
          `**صافي الربح المتوقع:** ${money(profitPerBarrel * notice.qty)} (${money(profitPerBarrel)} للبرميل)`,
          `**المخزون المتاح بعد الطلب:** ${fmt(notice.availableStock - notice.qty)} برميل`,
          `رقم الطلب: \`${notice.orderId}\``, LINE,
          'وافق على التصدير لخصم الكمية وإيداع قيمة الطلب، أو ارفض للاحتفاظ بالمخزون.'].join('\n'))], components: [new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId(`co_oil_ship:${notice.orderId}`).setLabel('قبول وتصدير').setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId(`co_oil_skip:${notice.orderId}`).setLabel('رفض الطلب').setStyle(ButtonStyle.Secondary))] });
        const latest = load(), latestC = cdb(latest);
        const deliveredOrder = latestC.transfers[`oil:${notice.orderId}`];
        if (deliveredOrder?.status === 'pending') {
          deliveredOrder.dmAttempts = (deliveredOrder.dmAttempts || 0) + 1;
          deliveredOrder.dmSentAt = Date.now();
          deliveredOrder.dmLastError = null;
          save(latest);
        }
      } catch (e) {
        const latest = load(), latestC = cdb(latest);
        const failedOrder = latestC.transfers[`oil:${notice.orderId}`];
        if (failedOrder?.status === 'pending') {
          failedOrder.dmAttempts = (failedOrder.dmAttempts || 0) + 1;
          failedOrder.nextDmRetryAt = Date.now() + 60 * 1000;
          failedOrder.dmLastError = String(e?.message || e).slice(0, 300);
        }
        save(latest);
        console.warn(`تعذر إرسال طلب تصدير النفط إلى ${notice.ownerId}؛ ستتم إعادة المحاولة:`, e.message);
      }
    }
  } finally {
    oilTickRunning = false;
  }
}

async function handleOilExport(i) {
  const [action, orderId] = i.customId.split(':');
  const db = load(), C = cdb(db), order = C.transfers[`oil:${orderId}`];
  if (!order || order.status !== 'pending') return i.reply({ embeds: [errEmbed('طلب التصدير منتهي أو غير موجود.')], flags: EPH });
  if (i.user.id !== order.owner) return i.reply({ embeds: [errEmbed('طلب التصدير مخصص لمالك المصنع فقط.')], flags: EPH });
  const co = C.companies[order.companyId];
  if (!co || co.owner !== i.user.id) return i.reply({ embeds: [errEmbed('الشركة لم تعد مملوكة لك.')], flags: EPH });
  if (co.factory?.paid !== true) return i.reply({ embeds: [errEmbed(`مصنع النفط غير مفعّل؛ يلزم إثبات دفع ${money(OIL_FACTORY_PRICE)}.`)], flags: EPH });
  if (action === 'co_oil_skip') {
    order.status = 'rejected'; order.closedAt = Date.now(); co.factory.nextOrderAt = Date.now() + OIL_ORDER_COOLDOWN_MS; save(db);
    const result = await i.update({ embeds: [ccard(['# __Order Rejected__', '## __تم رفض طلب التصدير__', LINE, `تم رفض طلب الدولة **${order.country || 'غير محددة'}**، ولم يتغير مخزون المصنع.`, `الكمية التي بقيت في المخزون: **${fmt(order.qty)} برميل**`, LINE].join('\n'))], components: [] });
    return result;
  }
  const gt = gate(db, order.guildId, order.owner);
  if (gt.error) return i.reply({ embeds: [errEmbed(gt.error)], flags: EPH });
  const slot = co.inv.prod.crude;
  if (!slot || slot.qty < order.qty) return i.reply({ embeds: [errEmbed('المخزون تغيّر ولا يكفي لإتمام التصدير.')], flags: EPH });
  if (Number(order.qty) > 1000) { order.status = 'expired'; order.closedAt = Date.now(); save(db); return i.reply({ embeds: [errEmbed('انتهت صلاحية طلب تصدير قديم؛ الحد الأقصى الحالي 1,000 برميل للطلب.')], flags: EPH }); }
  const price = clamp(Math.round(Number(order.unitPrice || C.prod['oil.crude'].price) || OIL_PRICE_MIN), OIL_PRICE_MIN, OIL_PRICE_MAX), total = price * order.qty;
  const profitPerBarrel = Math.max(0, price - OIL_COST_PER_BARREL);
  const tax = 0;
  const exportCost = slot.qty > 0 ? (Number(slot.cost) || 0) * (order.qty / slot.qty) : 0;
  if (gt.acct.balance + total > bank.api.MAX_BALANCE) return i.reply({ embeds: [errEmbed('لا يمكن إيداع عائد التصدير بسبب حد الرصيد.')], flags: EPH });
  slot.qty -= order.qty; slot.cost = Math.max(0, slot.cost - exportCost); if (slot.qty <= 0) delete co.inv.prod.crude;
  gt.acct.balance += total;
  // لا تُفرض ضريبة إضافية على تصدير النفط؛ صافي الربح يساوي سعر السوق ناقص تكلفة 280 ريالًا.
  if (tax > 0) { gt.acct.taxDue = (gt.acct.taxDue || 0) + tax; if (!gt.acct.taxSince) gt.acct.taxSince = new Date().toISOString(); }
  const ref = genRef(); pushTx(gt.acct, { type: 'oil_export', amount: total, ref, note: `تصدير ${fmt(order.qty)} برميل إلى ${order.country || 'دولة'}` });
  co.sold = (co.sold || 0) + order.qty; co.revenue = (co.revenue || 0) + total; co.profit = (co.profit || 0) + (total - exportCost - tax);
  order.status = 'shipped'; order.closedAt = Date.now(); order.ref = ref; order.finalPrice = price; order.tax = tax;
  co.factory.nextOrderAt = Date.now() + OIL_ORDER_COOLDOWN_MS;
  save(db);
  const result = await i.update({ embeds: [ccard(['# __Oil Export Completed__', '## __تم التصدير بنجاح__', LINE,
    `الدولة: **${order.country || 'غير محددة'}**`, `الكمية: **${fmt(order.qty)} برميل**`,
    `سعر البرميل وقت البيع: **${money(price)}**`, `إجمالي المبلغ: **${money(total)}**`,
    `صافي الربح: **${money(profitPerBarrel * order.qty)}** (${money(profitPerBarrel)} لكل برميل)`,
    `رصيدك البنكي: **${money(gt.acct.balance)}**`, `رقم العملية: \`${ref}\``,
    `تكلفة الإنتاج: ${money(exportCost)}. صافي الربح حسب سعر السوق: ${money(profitPerBarrel * order.qty)}.`, LINE].join('\n'))], components: [] });
  return result;
}

/* ===================== الواجهات ===================== */
function ccard(desc, fields) {
  const e = new EmbedBuilder().setColor(COLOR).setAuthor({ name: BRAND }).setDescription(desc).setFooter(FOOTER).setTimestamp();
  if (fields?.length) e.addFields(fields);
  return e;
}

function menuRow() {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId('co_menu').setPlaceholder('اختر من نظام الشركات')
      .addOptions(
        { label: 'إنشاء شركة', value: 'create', description: 'شركة أسهم أو عقارات أو نفط ومصافي أو سيارات أو اتصالات (للمستثمرين)' },
        { label: 'شركاتي', value: 'mine', description: 'اختر شركة تملكها وتحكم بمخزونها وإنتاجها ومبيعاتها' },
        { label: 'شراء موارد', value: 'buy', description: 'اشترِ موارد التصنيع لشركتك' },
        { label: 'تصنيع', value: 'craft', description: 'صنّع منتجات من الموارد' },
        { label: 'بيع منتجات', value: 'sell', description: 'بع منتجاتك الجاهزة بسعر السوق' },
        { label: 'نقل ملكية', value: 'transfer', description: 'اعرض سيارة أو عقار للبيع للاعب آخر بموافقته' },
        { label: 'أصولي', value: 'assets', description: 'عرض السيارات والعقارات المسجلة باسمك' },
        { label: 'متابع الأسعار', value: 'prices', description: 'أسعار المنتجات والموارد الحالية' },
        { label: 'إعادة الاختيار', value: 'reset', description: 'ارجع القائمة لوضعها الأول' },
      ),
  );
}

function panelEmbed(hasBanner) {
  const e = ccard([
    '# __Drift Time Companies__',
    '## __نظام شركات دريفت__',
    LINE,
    'أنشئ شركتك وابنِ مشروعك. الإنشاء **للمستثمرين فقط**.',
    '',
    '> ◆ **إنشاء شركة**: شركة أسهم أو عقارات أو نفط ومصافي أو سيارات أو اتصالات',
    '> ◆ **شراء موارد**: أسعار موارد السيارات ثابتة عند 75 ريالًا للوحدة، وبقية الموارد بين 100 و200 (مصنع النفط لا يحتاج شراء موارد)',
    '> ◆ **تصنيع**: حوّل الموارد إلى منتجات (النفط ينتج 100 برميل تلقائياً كل 5 دقائق)',
    '> ◆ **بيع منتجات**: بع بسعر السوق وقت البيع',
    '> ◆ **متابع الأسعار**: أسعار المنتجات والموارد (العقارات ترتفع أكثر مما تنزل)',
    '> ◆ **شركاتي**: اختر شركة من شركاتك لإدارتها، بما فيها مصنع النفط والإنتاج التلقائي',
    LINE,
    `__تُطبق ضريبة ${TAX_RATE * 100}% على القطاعات الخاضعة لها. أرباح النفط لا تُفرض عليها ضريبة إضافية هنا. تقدر تنشئ أكثر من شركة أسهم.__`,
  ].join('\n'));
  if (hasBanner) e.setImage('attachment://banner.png');
  return e;
}

function qtyModal(customId, title, label, ph) {
  return new ModalBuilder().setCustomId(customId.slice(0, 100)).setTitle(title).addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('qty').setLabel(label).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(12).setPlaceholder(ph)),
  );
}

function textModal(id, title, fields) {
  return new ModalBuilder().setCustomId(id).setTitle(title).addComponents(...fields.map(f => {
    const t = new TextInputBuilder().setCustomId(f.id).setLabel(f.label).setStyle(TextInputStyle.Short).setRequired(f.required !== false).setMaxLength(f.max || 60);
    if (f.placeholder) t.setPlaceholder(f.placeholder);
    return new ActionRowBuilder().addComponents(t);
  }));
}

function pricesEmbed(db) {
  const C = cdb(db);
  const fields = Object.entries(INDUSTRIES).map(([sid, ind]) => ({
    name: `قطاع ${ind.name}`,
    value: [
      ...ind.products.map(p => {
        const m = C.prod[`${sid}.${p.id}`];
        return `> **${p.name}**: ${fmt(m.price)} | عن الأساس ${pctText(m.price - m.base, m.base)} | آخر 30 دقيقة ${pctText(m.price - m.history[0], m.history[0])}`;
      }),
      `**الموارد:** ${ind.resources.map(r => `${r.name} ${fmt(C.res[`${sid}.${r.id}`].price)}`).join(' | ')}`,
    ].join('\n'),
  }));
  return ccard(['# __Market Tracker__', '## __متابع الأسعار__', LINE, 'أسعار البيع الحالية للمنتجات وأسعار الموارد. تتحدث كل 30 ثانية.', LINE].join('\n'), fields);
}

function mineEmbed(db, g, u, idr) {
  const C = cdb(db);
  const fields = [];
  for (const c of myCompanies(C, g, u)) {
    const ind = indOf(c);
    const res = ind.resources.map(r => `${r.name}: ${fmt(c.inv.res[r.id]?.qty || 0)}`).join(' | ');
    const prod = ind.products.map(p => `${p.name}: ${fmt(c.inv.prod[p.id]?.qty || 0)}`).join(' | ');
    const factoryLine = c.sector === 'oil' ? `\n**مصنع النفط:** ${c.factory?.paid === true ? 'مدفوع ومفعّل' : 'غير مفعّل — لم يثبت دفع 500,000 ريال'} | ${c.factory?.paid === true ? 'إنتاج تلقائي: 100 برميل كل 5 دقائق' : 'الإنتاج وطلبات التصدير متوقفة'} | تكلفة الدفعة ${money(OIL_BATCH_COST)} | إجمالي الإنتاج ${fmt(c.factory?.totalProduced || c.made || 0)} برميل | طلبات التصدير ${fmt(c.factory?.ordersSent || 0)} | سعر البرميل الآن ${money(C.prod['oil.crude']?.price || OIL_PRICE_MIN)} (تكلفة 280 + ربح 20–30)` : '';
    fields.push({
      name: `${c.name} | ${ind.name}`,
      value: [`**الموارد:** ${res}`, `**المنتجات:** ${prod}${factoryLine}`,  `صنعت: **${fmt(c.made)}** | بعت: **${fmt(c.sold)}**`, `الإيرادات: **${money(c.revenue)}** | الربح: **${signed(Math.round(c.profit))}**`].join('\n'),
    });
  }
  const stock = (db.trade?.companies || []).filter(c => c.owner === u && c.guildId === g);
  if (stock.length) {
    fields.push({
      name: 'شركات الأسهم',
      value: stock.map(c => `> ${c.sym} | ${c.ar} | السعر ${fmt(db.trade.market[c.sym]?.price || 0)} | إيراداتك ${money((c.revenue || 0) + (c.riseIncome || 0))}`).join('\n'),
    });
  }
  return ccard(['# __My Companies__', '## __شركاتي__', LINE, fields.length ? `عزيزي **${idr.name}**، هذي شركاتك.` : 'ما عندك شركات بعد. اختر **إنشاء شركة**.', LINE].join('\n'), fields);
}

/* ===================== التفاعلات ===================== */
function companySelectRow(C, g, u) {
  const owned = myCompanies(C, g, u).slice(0, 25);
  if (!owned.length) return [];
  return [new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('co_company_select').setPlaceholder('اختر الشركة التي تريد إدارتها').addOptions(owned.map(c => ({
    label: `${c.sector === 'oil' ? 'شركة النفط' : `شركة ${indOf(c).name}`} | ${c.name}`.slice(0, 100),
    value: c.id,
    description: c.sector === 'oil' ? 'إدارة مصنع النفط والإنتاج والتصدير' : `إدارة شركة ${indOf(c).name}`,
  }))))];
}

function companyManageEmbed(db, co) {
  const C = cdb(db), ind = indOf(co);
  const lines = [`# __Company Control__`, `## __إدارة ${co.name}__`, LINE, `**نوع الشركة:** ${ind.name}`];
  if (co.sector === 'oil') {
    const slot = co.inv.prod.crude;
    const next = Math.max(0, Number(co.factory?.nextProductionAt || 0) - Date.now());
    const status = co.factory?.lastProductionStatus === 'insufficient_funds' ? 'متوقف مؤقتاً: الرصيد لا يكفي لتكلفة الدفعة' : co.factory?.lastProductionStatus === 'account_unavailable' ? 'متوقف مؤقتاً: الحساب البنكي غير متاح' : 'يعمل تلقائياً';
    const paidText = co.factory?.paid === true ? 'مدفوع ومفعّل' : 'غير مفعّل — لم يتم إثبات دفع 500,000 ريال';
    lines.push(`**سعر المصنع:** ${money(OIL_FACTORY_PRICE)}`, `**حالة الشراء:** ${paidText}`, `**حالة الإنتاج:** ${co.factory?.paid === true ? status : 'متوقف حتى إثبات شراء المصنع'}`, `**تطوير المصنع:** ${co.factory?.upgraded ? 'مطوّر' : `أساسي (التطوير ${money(OIL_UPGRADE_PRICE)})`}`, `**الإنتاج:** ${fmt(oilSpec(co.factory).qty)} برميل كل ${oilSpec(co.factory).label}`, `**تكلفة البرميل:** ${money(OIL_COST_PER_BARREL)}`, `**تكلفة كل دفعة:** ${money(oilSpec(co.factory).qty * OIL_COST_PER_BARREL)}`, `**المخزون الجاهز:** ${fmt(slot?.qty || 0)} برميل`, `**إجمالي الإنتاج:** ${fmt(co.factory?.totalProduced || co.made || 0)} برميل`, `**السعر الحالي:** ${money(C.prod['oil.crude']?.price || OIL_PRICE_MIN)} للبرميل`, `**الربح المتوقع:** 20–30 ريالاً للبرميل`, `**الدفعة القادمة:** ${Math.ceil(next / 1000)} ثانية تقريباً`, `**طلبات التصدير:** ${fmt(co.factory?.ordersSent || 0)}`, `**حالة التصنيع التلقائي:** ${co.factory?.autoProductionEnabled === false ? 'متوقف' : 'يعمل'}`, `**خزنة النفط:** ${money(co.factory?.treasury || 0)}`, `**مصدر تكلفة الإنتاج:** خزنة النفط فقط (لا يُسحب من رصيدك البنكي)`, LINE, 'تكلفة كل دفعة 28,000 ريال، ويحتاج المصنع رصيدًا كافيًا في خزنة النفط.');
  } else {
    const res = ind.resources.map(r => `${r.name}: ${fmt(co.inv.res[r.id]?.qty || 0)}`).join(' | ') || 'لا توجد موارد';
    const prod = ind.products.map(p => `${p.name}: ${fmt(co.inv.prod[p.id]?.qty || 0)}`).join(' | ');
    lines.push(`**الموارد:** ${res}`, `**المنتجات:** ${prod}`, `**الإيرادات:** ${money(co.revenue || 0)}`, `**الربح:** ${money(Math.round(co.profit || 0))}`);
  }
  const staffList = co.employees || [];
  if (staffList.length) lines.push(LINE, `**الموظفون (${staffList.length}):**`, ...staffList.map(e => `> ${e.name} - راتب ${money(e.salary)} لكل دفعة`));
  if (co.sector === 'oil' && co.factory?.super) lines.push(LINE, `**المصنع الفائق:** ${fmt(OIL_SUPER_BARRELS_PER_BATCH)} برميل كل دقيقة (تكلفة الدفعة ${money(OIL_SUPER_BARRELS_PER_BATCH * OIL_COST_PER_BARREL)} من الخزنة)`);
  return ccard(lines.join('\n'));
}

function companyActionRow(co) {
  const opts = [{ label: 'عرض التفاصيل', value: 'details', description: 'عرض حالة الشركة والمخزون' }, { label: 'عرض مواردي', value: 'resources', description: 'عرض كميات الموارد والمنتجات المتوفرة' }];
  if (co.sector === 'oil') {
    opts.push({ label: 'بيع براميل النفط', value: 'sell', description: 'بيع النفط المتوفر بسعر السوق' }, { label: 'إيقاف التصنيع التلقائي', value: 'oil_pause', description: 'إيقاف إنتاج 100 برميل كل 5 دقائق' }, { label: 'تشغيل التصنيع التلقائي', value: 'oil_resume', description: 'استئناف الإنتاج من خزنة النفط' }, { label: 'إضافة أموال إلى خزنة النفط', value: 'oil_deposit', description: 'إيداع مبلغ من رصيدك البنكي في خزنة المصنع' });
    if (!co.factory?.super) opts.push({ label: 'مصنع فائق - 10,000,000 ريال', value: 'oil_super', description: 'إنتاج 10,000 برميل كل دقيقة، يلزم خزنة ممتلئة' });
    if (!co.factory?.upgraded) opts.push({ label: 'تطوير مصنع النفط - 1,000,000 ريال', value: 'oil_upgrade', description: 'إنتاج 1000 برميل كل 10 دقائق مقابل 280,000 من الخزنة لكل دفعة' });
  } else {
    opts.push({ label: 'شراء موارد', value: 'buy', description: 'شراء موارد لهذه الشركة' }, { label: 'تصنيع منتجات', value: 'craft', description: 'تصنيع منتجات هذه الشركة' }, { label: 'بيع منتجات', value: 'sell', description: 'بيع منتجات هذه الشركة' });
  }
  opts.push({ label: 'إضافة موظف', value: 'emp_add', description: 'اسم الموظف من الهوية وراتبه لكل دفعة' }, { label: 'فصل موظف', value: 'emp_fire', description: 'إزالة موظف من الشركة' });
  opts.push({ label: 'العودة إلى شركاتي', value: 'back', description: 'اختيار شركة أخرى' });
  return new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`co_company_action:${co.id}`).setPlaceholder('اختر عملية لإدارة الشركة').addOptions(opts));
}

async function handleCompanySelect(i) {
  const db = load(), C = cdb(db), co = C.companies[i.values[0]];
  if (!co || co.guildId !== i.guildId || co.owner !== i.user.id) return i.reply({ embeds: [errEmbed('هذه الشركة ليست ضمن شركاتك أو لم تعد موجودة.')], flags: EPH });
  return i.update({ embeds: [companyManageEmbed(db, co)], components: [companyActionRow(co)] });
}

async function handleCompanyAction(i) {
  const [, cid] = i.customId.split(':');
  const db = load(), C = cdb(db), co = C.companies[cid];
  if (!co || co.guildId !== i.guildId || co.owner !== i.user.id) return i.reply({ embeds: [errEmbed('هذه الشركة ليست ضمن شركاتك أو لم تعد موجودة.')], flags: EPH });
  const action = i.values[0];
  if (action === 'back') {
    const lg = liteGate(db, i.guildId, i.user.id);
    if (lg.error) return i.reply({ embeds: [errEmbed(lg.error)], flags: EPH });
    return i.update({ embeds: [mineEmbed(db, i.guildId, i.user.id, lg.idr)], components: companySelectRow(C, i.guildId, i.user.id) });
  }
  if (action === 'details') return i.update({ embeds: [companyManageEmbed(db, co)], components: [companyActionRow(co)] });
  if (co.sector === 'oil' && action === 'oil_upgrade') {
    co.factory ||= {};
    if (co.factory.paid !== true) return i.reply({ embeds: [errEmbed('لا يمكن تطوير المصنع قبل إثبات شراء المصنع الأساسي.')], flags: EPH });
    if (co.factory.upgraded) return i.reply({ embeds: [errEmbed('مصنع النفط مطوّر بالفعل.')], flags: EPH });
    const treasury = Math.max(0, Number(co.factory.treasury) || 0);
    if (treasury < OIL_UPGRADE_PRICE) return i.reply({ embeds: [errEmbed(`خزنة النفط لا تكفي للتطوير. تحتاج ${money(OIL_UPGRADE_PRICE)}، والمتوفر ${money(treasury)}.`)], flags: EPH });
    co.factory.treasury = treasury - OIL_UPGRADE_PRICE;
    co.factory.upgradeRef = genRef();
    co.factory.upgraded = true;
    co.factory.upgradedAt = Date.now();
    co.factory.nextProductionAt = Date.now() + OIL_UPGRADED_PRODUCTION_MS;
    co.factory.lastProductionStatus = 'upgraded';
    save(db);
    return i.update({ embeds: [ccard(['# __Oil Factory Upgrade__', '## __تم تطوير مصنع النفط بنجاح__', LINE, `**تكلفة التطوير:** ${money(OIL_UPGRADE_PRICE)}`, '**الإنتاج الجديد:** 1,000 برميل كل 10 دقائق', `**تكلفة الدفعة:** ${money(OIL_UPGRADED_BATCH_COST)}`, `**رصيد الخزنة المتبقي:** ${money(co.factory.treasury)}`, '**ملاحظة:** تكاليف الإنتاج تُخصم من خزنة النفط فقط.'].join('\n'))], components: [companyActionRow(co)] });
  }
  if (co.sector === 'oil' && action === 'oil_super') {
    co.factory ||= {};
    if (co.factory.paid !== true) return i.reply({ embeds: [errEmbed('لا يمكن شراء المصنع الفائق قبل إثبات شراء المصنع الأساسي.')], flags: EPH });
    if (co.factory.super) return i.reply({ embeds: [errEmbed('عندك المصنع الفائق بالفعل.')], flags: EPH });
    const treasury = Math.max(0, Number(co.factory.treasury) || 0);
    if (treasury < OIL_SUPER_PRICE) return i.reply({ embeds: [errEmbed(`خزنة النفط لا تكفي. تحتاج ${money(OIL_SUPER_PRICE)}، والمتوفر ${money(treasury)}.`)], flags: EPH });
    co.factory.treasury = treasury - OIL_SUPER_PRICE;
    co.factory.super = true;
    co.factory.superAt = Date.now();
    co.factory.superRef = genRef();
    co.factory.nextProductionAt = Date.now() + OIL_SUPER_PRODUCTION_MS;
    co.factory.lastProductionStatus = 'upgraded';
    save(db);
    return i.update({ embeds: [ccard(['# __Super Oil Factory__', '## __تم شراء المصنع الفائق__', LINE, `**التكلفة:** ${money(OIL_SUPER_PRICE)}`, `**الإنتاج:** ${fmt(OIL_SUPER_BARRELS_PER_BATCH)} برميل كل دقيقة`, `**تكلفة كل دفعة:** ${money(OIL_SUPER_BARRELS_PER_BATCH * OIL_COST_PER_BARREL)} تنخصم من خزنة النفط`, `**رصيد الخزنة المتبقي:** ${money(co.factory.treasury)}`, LINE, 'خل الخزنة مليانة عشان المصنع يكمل الإنتاج، وإذا نقصت يتوقف مؤقتاً.'].join('\n'))], components: [companyActionRow(co)] });
  }
  if (action === 'emp_add') return i.showModal(textModal(`co_emp_add:${co.id}`, 'إضافة موظف', [{ id: 'name', label: 'اسم الموظف في الهوية', max: 60 }, { id: 'salary', label: 'الراتب لكل دفعة', max: 12, placeholder: 'مثال: 50000' }]));
  if (action === 'emp_fire') return i.showModal(textModal(`co_emp_fire:${co.id}`, 'فصل موظف', [{ id: 'name', label: 'اسم الموظف في الهوية', max: 60 }]));
  if (co.sector === 'oil' && ['oil_pause', 'oil_resume'].includes(action)) {
    co.factory ||= {}; co.factory.autoProductionEnabled = action === 'oil_resume';
    co.factory.lastProductionStatus = action === 'oil_resume' ? 'resumed' : 'manually_paused';
    if (action === 'oil_resume') co.factory.nextProductionAt = Date.now() + (oilSpec(co.factory).ms);
    save(db);
    return i.update({ embeds: [companyManageEmbed(db, co)], components: [companyActionRow(co)] });
  }
  if (co.sector === 'oil' && action === 'oil_deposit') {
    return i.showModal(textModal(`co_oil_deposit:${co.id}`, 'إضافة أموال إلى خزنة النفط', [{ id: 'amount', label: 'المبلغ المراد إيداعه من حسابك البنكي', max: 15, placeholder: 'مثال: 100000' }]));
  }
  if (action === 'resources') {
    const ind = indOf(co);
    const resourceLines = ind.resources.map(r => `**${r.name}:** ${fmt(co.inv.res?.[r.id]?.qty || 0)}`).join('\n') || 'لا توجد موارد خام في هذا القطاع.';
    const productLines = ind.products.map(p => `**${p.name}:** ${fmt(co.inv.prod?.[p.id]?.qty || 0)}`).join('\n') || 'لا توجد منتجات.';
    return i.update({ embeds: [ccard([`# __Company Resources__`, `## __موارد ${co.name}__`, LINE, '**الموارد الخام**', resourceLines, LINE, '**المنتجات الجاهزة**', productLines, LINE].join('\n'))], components: [companyActionRow(co)] });
  }
  const options = [];
  if (action === 'buy') {
    for (const r of indOf(co).resources) options.push({ label: r.name.slice(0, 100), value: `${co.id}:${r.id}`, description: `السعر الحالي ${fmt(C.res[`${co.sector}.${r.id}`].price)}` });
  } else if (action === 'craft') {
    for (const p of indOf(co).products) options.push({ label: p.name.slice(0, 100), value: `${co.id}:${p.id}`, description: `يحتاج ${fmt(p.need)} من كل مورد` });
  } else if (action === 'sell') {
    for (const p of indOf(co).products) {
      const slot = co.inv.prod[p.id];
      if (slot?.qty > 0) options.push({ label: p.name.slice(0, 100), value: `${co.id}:${p.id}`, description: `المتوفر ${fmt(slot.qty)} | السعر ${fmt(C.prod[`${co.sector}.${p.id}`].price)}` });
    }
  }
  if (!options.length) return i.reply({ embeds: [errEmbed(action === 'sell' ? 'لا يوجد مخزون جاهز للبيع في هذه الشركة.' : 'لا توجد خيارات متاحة لهذه العملية.')], flags: EPH });
  const title = action === 'buy' ? 'شراء موارد الشركة' : action === 'craft' ? 'تصنيع منتجات الشركة' : 'بيع منتجات الشركة';
  return i.update({ embeds: [ccard([`# __${title}__`, LINE, `الشركة المحددة: **${co.name}**`, 'اختر العنصر المطلوب ثم أدخل الكمية.', LINE].join('\n'))], components: [new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`co_pick:${action}`).setPlaceholder('اختر العنصر').addOptions(options.slice(0, 25)))] });
}

async function handleCommand(i) {
  if (i.commandName !== 'شركات') return false;
  const ch = i.options.getChannel('الروم') || i.channel;
  const bn = banner('banner-companies.png');
  try {
    await ch.send({ embeds: [panelEmbed(!!bn)], components: [menuRow()], files: bn ? [new AttachmentBuilder(bn, { name: 'banner.png' })] : [] });
  } catch (e) {
    console.error('فشل إرسال بنل الشركات:', e.message);
    await i.reply({ content: 'ما قدرت أرسل في هذا الروم (تأكد من صلاحيات البوت).', flags: EPH });
    return true;
  }
  await i.reply({ content: `تم إرسال بنل نظام الشركات في ${ch}`, flags: EPH });
  return true;
}

async function handleMenu(i) {
  const choice = i.values[0];
  const g = i.guild.id, u = i.user.id;
  const resetMenu = () => i.message.edit({ components: [menuRow()] }).catch(() => {});
  const err = async text => { resetMenu(); return i.reply({ embeds: [errEmbed(text)], flags: EPH }); };

  if (choice === 'reset') { await i.reply({ content: 'تم إعادة الاختيار.', flags: EPH }); return resetMenu(); }
  if (choice === 'prices') { resetMenu(); const db = load(); save(db); return i.reply({ embeds: [pricesEmbed(db)], flags: EPH }); }

  const db = load();
  const lg = liteGate(db, g, u);
  if (lg.error) return err(lg.error);
  const C = cdb(db);

  if (choice === 'mine') {
    resetMenu(); save(db);
    return i.reply({ embeds: [mineEmbed(db, g, u, lg.idr)], components: companySelectRow(C, g, u), flags: EPH });
  }
  if (choice === 'assets') {
    resetMenu();
    const items = deedItems(C, g, u);
    if (!items.length) return i.reply({ embeds: [ccard(['# __My Assets__', '## __أصولي المسجلة__', LINE, 'ما عندك سيارات أو عقارات. صنّع سيارة/عقار من شركتك، أو اشتر من عروض نقل الملكية.', LINE].join('\n'), [])], flags: EPH });
    await i.deferReply({ flags: EPH });
    const shown = items.slice(0, DEED_MAX);
    const files = [];
    for (const it of shown) {
      try { files.push(new AttachmentBuilder(await renderDeedItem(db, it), { name: `deed-${files.length + 1}.png` })); }
      catch (e) { console.error('[DRF DEED] فشل رسم وثيقة', e); }
    }
    const fields = [];
    for (const a of items.filter(x => x.type === 'asset').slice(0, 12).map(x => x.a)) fields.push({ name: `${a.name} · ${a.kind}`, value: `مشترى · رقم الأصل: \`${a.id}\`\nالقيمة المسجلة: **${money(a.value)}**`, inline: true });
    const seen = new Set();
    for (const it of items.filter(x => x.type === 'unit')) {
      const key = it.co.id + it.p.id; if (seen.has(key) || fields.length >= 24) continue; seen.add(key);
      fields.push({ name: `${it.p.name} · ${it.co.sector === 'cars' ? 'سيارة' : 'عقار'}`, value: `مصنّع في **${it.co.name}**\nالكمية: **${fmt(it.qty)}**\nتكلفة الوحدة: **${money(Math.round((Number(it.slot.cost) || 0) / (Number(it.slot.qty) || 1)))}**`, inline: true });
    }
    const note = files.length < shown.length ? '\nما قدرت أرسم بعض الوثائق، جرب مرة ثانية.' : '';
    const more = items.length > shown.length ? `\n(نعرض أول ${shown.length} من ${items.length})` : '';
    return i.editReply({
      embeds: [ccard(['# __My Assets__', '## __أصولي المسجلة__', LINE, `عدد سياراتك وعقاراتك: **${items.length}**\nوثائق إثبات الملكية مرفقة تحت.${more}${note}`, LINE].join('\n'), fields)],
      files,
      components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('co_deeds').setLabel('إرسال الوثائق للخاص').setStyle(ButtonStyle.Secondary))],
    });
  }

  const gt = gate(db, g, u);
  if (gt.error) return err(gt.error);

  if (choice === 'create') {
    if (!isInvestor(db, g, u)) return err('إنشاء الشركات **للمستثمرين فقط**.\nصِر مستثمر من **نظام المستثمرين** أول.');
    resetMenu();
    return i.reply({
      embeds: [ccard(['# __New Company__', '## __إنشاء شركة__', LINE, 'اختر نوع الشركة:', '> **شركة أسهم**: تنضاف لسوق الأسهم ويشتري منها الناس (تقدر تسوي أكثر من وحدة)', '> **عقارات / نفط ومصافي / سيارات / اتصالات**: شركات إنتاج تشتري الموارد وتصنّع وتبيع', LINE].join('\n'))],
      components: [new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder().setCustomId('co_newtype').setPlaceholder('اختر نوع الشركة')
          .addOptions({ label: 'شركة أسهم', value: 'stock', description: 'تنضاف لسوق الأسهم' },
            ...Object.entries(INDUSTRIES).map(([sid, ind]) => ({ label: `شركة ${ind.name}`, value: sid, description: myCompanies(C, g, u).some(c => c.sector === sid) ? 'عندك شركة من هذا النوع' : 'شركة إنتاج' }))),
      )],
      flags: EPH,
    });
  }

  // الشراء والتصنيع والبيع: نعرض قائمة الخيارات (مورد / منتج) لكل شركاتك
  const mine = myCompanies(C, g, u);
  if (choice === 'transfer') {
    const options = [];
    for (const c of mine.filter(x => ['cars', 'estate'].includes(x.sector))) {
      const ind = indOf(c);
      for (const p of ind.products) {
        const slot = c.inv.prod[p.id];
        if (slot?.qty > 0) options.push({ label: `${p.name} | مخزون ${c.name}`.slice(0, 100), value: `${c.id}:${p.id}`, description: `المتوفر ${fmt(slot.qty)} — تسجيل أصل ونقله` });
      }
    }
    for (const a of Object.values(C.assets).filter(x => x.guildId === g && x.owner === u)) {
      options.push({ label: `${a.name} | ملكي (${a.kind})`.slice(0, 100), value: `asset:${a.id}`, description: `قيمة مسجلة ${fmt(a.value)} — إعادة نقل الملكية` });
    }
    if (!options.length) return i.reply({ embeds: [errEmbed('ما عندك سيارات أو عقارات جاهزة للتسجيل كأصول. أنشئ شركة سيارات أو عقارات وصنّع منتجات أولاً.')], flags: EPH });
    resetMenu();
    return i.reply({ embeds: [ccard(['# __Ownership Transfer__', '## __نقل الملكية__', LINE, 'اختر السيارة أو العقار الذي تريد عرضه للاعب آخر. بعد ذلك أدخل آيدي المستلم والسعر. سيصل للمستلم طلب خاص، ولا تنتقل الملكية إلا بعد موافقته وإتمام الدفع.', LINE].join('\n'))], components: [new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('co_transfer_pick').setPlaceholder('اختر الأصل').addOptions(options.slice(0, 25)))], flags: EPH });
  }
  if (!mine.length) return err('ما عندك شركة إنتاج. اختر **إنشاء شركة** وسوِّ شركة عقارات أو نفط ومصافي أو سيارات أو اتصالات.');
  resetMenu();
  const options = [];
  let desc = '';
  if (choice === 'buy') {
    for (const c of mine.filter(x => x.sector !== 'oil')) for (const r of indOf(c).resources) options.push({ label: `${r.name} | ${c.name}`.slice(0, 100), value: `${c.id}:${r.id}`, description: `السعر الحالي: ${fmt(C.res[`${c.sector}.${r.id}`].price)} (يتحرك بين ${RES_MIN} و${RES_MAX})` });
    if (!options.length) return i.reply({ embeds: [errEmbed('مصنع النفط ينتج البراميل تلقائياً ولا يحتاج شراء موارد. اختر شركة أخرى لإدارة مواردها.')], flags: EPH });
    desc = 'اختر المورد اللي تبي تشتريه، وبعدها تكتب الكمية.';
  } else if (choice === 'craft') {
    for (const c of mine.filter(x => x.sector !== 'oil')) for (const p of indOf(c).products) options.push({ label: `${p.name} | ${c.name}`.slice(0, 100), value: `${c.id}:${p.id}`, description: `يحتاج ${fmt(p.need)} من كل مورد` });
    if (!options.length) return i.reply({ embeds: [errEmbed('مصنع النفط ينتج 100 برميل تلقائياً كل 5 دقائق ولا يحتاج تصنيعاً يدوياً.')], flags: EPH });
    desc = 'اختر المنتج اللي تبي تصنعه، وبعدها تكتب الكمية.';
  } else {
    for (const c of mine) for (const p of indOf(c).products) {
      const slot = c.inv.prod[p.id];
      if (slot?.qty > 0) options.push({ label: `${p.name} | ${c.name}`.slice(0, 100), value: `${c.id}:${p.id}`, description: `المتوفر ${fmt(slot.qty)} | السعر ${fmt(C.prod[`${c.sector}.${p.id}`].price)}` });
    }
    if (!options.length) return i.reply({ embeds: [errEmbed('ما عندك منتجات جاهزة للبيع. صنّع أول.')], flags: EPH });
    desc = 'اختر المنتج اللي تبي تبيعه، وبعدها تكتب الكمية (أو `الكل`).';
  }
  save(db);
  const action = choice;
  return i.reply({
    embeds: [ccard([`# __${action === 'buy' ? 'Buy Resources' : action === 'craft' ? 'Craft' : 'Sell Products'}__`, `## __${action === 'buy' ? 'شراء موارد' : action === 'craft' ? 'تصنيع' : 'بيع منتجات'}__`, LINE, desc, LINE].join('\n'))],
    components: [new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`co_pick:${action}`).setPlaceholder('اختر').addOptions(options.slice(0, 25)))],
    flags: EPH,
  });
}

async function handlePick(i) { // اختيار المورد/المنتج -> مودل الكمية
  const action = i.customId.split(':')[1];
  const [cid, key] = i.values[0].split(':');
  const titles = { buy: ['شراء موارد', 'الكمية', 'مثال: 500'], craft: ['تصنيع', 'عدد المنتجات', 'مثال: 1'], sell: ['بيع منتجات', 'الكمية (أو اكتب: الكل)', 'مثال: 1'] };
  const [title, label, ph] = titles[action];
  return i.showModal(qtyModal(`co_q:${action}:${cid}:${key}`, title, label, ph));
}

async function handleNewType(i) {
  const v = i.values[0];
  if (v === 'stock') {
    return i.showModal(textModal('co_stock', 'شركة أسهم جديدة', [
      { id: 'name', label: 'اسم الشركة', max: 40 },
      { id: 'price', label: `سعر بداية السهم (${fmt(trading.api.MIN_PRICE)} - ${fmt(trading.api.MAX_PRICE)})`, max: 10, placeholder: 'مثال: 100' },
      { id: 'sym', label: 'رمز الشركة بالإنجليزي (اختياري)', max: 5, required: false, placeholder: 'مثال: DTX' },
    ]));
  }
  return i.showModal(textModal(`co_name:${v}`, `شركة ${INDUSTRIES[v].name}`, [{ id: 'name', label: 'اسم الشركة', max: 40 }]));
}

async function handleTransferPick(i) {
  const selected = i.values[0];
  if (selected.startsWith('asset:')) {
    return i.showModal(textModal(`co_asset_transfer:${selected.slice(6)}`, 'إعادة نقل ملكية أصل', [
      { id: 'buyer', label: 'آيدي اللاعب المستلم', max: 22, placeholder: 'ضع آيدي ديسكورد' },
      { id: 'price', label: 'سعر الأصل بالريال', max: 14, placeholder: 'مثال: 150000' },
    ]));
  }
  const [cid, pid] = selected.split(':');
  return i.showModal(textModal(`co_transfer:${cid}:${pid}`, 'عرض نقل الملكية', [
    { id: 'buyer', label: 'آيدي اللاعب المستلم', max: 22, placeholder: 'ضع آيدي ديسكورد' },
    { id: 'price', label: 'سعر الأصل بالريال', max: 14, placeholder: 'مثال: 150000' },
  ]));
}

async function createTransferOffer(i, client, cid, pid) {
  const g = i.guild.id, u = i.user.id;
  const buyerId = normDigits(i.fields.getTextInputValue('buyer')).trim();
  const price = Number(normDigits(i.fields.getTextInputValue('price')).replace(/[,،٬\s]/g, ''));
  if (!/^\d{17,20}$/.test(buyerId) || buyerId === u) return i.editReply({ embeds: [errEmbed('آيدي المستلم غير صحيح أو لا يمكن أن يكون أنت.') ] });
  if (!Number.isSafeInteger(price) || price < 1 || price > 1_000_000_000_000) return i.editReply({ embeds: [errEmbed('اكتب سعراً صحيحاً أكبر من صفر.') ] });
  const db = load(), C = cdb(db), co = C.companies[cid];
  const gt = gate(db, g, u);
  if (gt.error) return i.editReply({ embeds: [errEmbed(gt.error)] });
  if (!co || co.owner !== u || co.guildId !== g || !['cars', 'estate'].includes(co.sector)) return i.editReply({ embeds: [errEmbed('الأصل غير متاح للنقل.') ] });
  const product = INDUSTRIES[co.sector].products.find(p => p.id === pid);
  const slot = co.inv.prod[pid];
  if (!product || !slot || slot.qty < 1) return i.editReply({ embeds: [errEmbed('ما عاد عندك هذا الأصل في المخزون.') ] });
  let buyer;
  try { buyer = await client.users.fetch(buyerId); } catch { return i.editReply({ embeds: [errEmbed('ما قدرت ألقى حساب المستلم. تأكد من الآيدي.') ] }); }
  const offerId = genRef();
  C.transfers[offerId] = { id: offerId, guildId: g, seller: u, buyer: buyerId, companyId: cid, productId: pid, name: product.name, sector: co.sector, price, status: 'pending', createdAt: Date.now() };
  save(db);
  try {
    await buyer.send({ embeds: [ccard(['# __Ownership Offer__', '## __عرض نقل ملكية__', LINE, `عندك عرض لشراء **${product.name}** من اللاعب <@${u}>.`, `**السعر:** ${money(price)}`, `**رقم العرض:** \`${offerId}\``, 'إذا وافقت، سيتم خصم المبلغ من حسابك البنكي وتحويله للبائع، ثم تسجيل الأصل باسمك.', LINE].join('\n'))], components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`co_transfer_accept:${offerId}`).setLabel('قبول العرض').setStyle(ButtonStyle.Success), new ButtonBuilder().setCustomId(`co_transfer_reject:${offerId}`).setLabel('رفض العرض').setStyle(ButtonStyle.Secondary))] });
  } catch { delete C.transfers[offerId]; save(db); return i.editReply({ embeds: [errEmbed('تعذر إرسال رسالة خاصة للمستلم. تأكد أن رسائله الخاصة مفتوحة.') ] }); }
  return i.editReply({ embeds: [ccard(['# __Offer Sent__', '## __تم إرسال عرض نقل الملكية__', LINE, `أرسلنا عرض **${product.name}** إلى <@${buyerId}> بسعر **${money(price)}**. لن تنتقل الملكية إلا بعد قبول العرض وإتمام الدفع.`, `رقم العرض: \`${offerId}\``].join('\n'))] });
}

async function createAssetTransferOffer(i, client, assetId) {
  const g = i.guild.id, u = i.user.id;
  const buyerId = normDigits(i.fields.getTextInputValue('buyer')).trim();
  const price = Number(normDigits(i.fields.getTextInputValue('price')).replace(/[,،٬\s]/g, ''));
  if (!/^\d{17,20}$/.test(buyerId) || buyerId === u) return i.editReply({ embeds: [errEmbed('آيدي المستلم غير صحيح أو لا يمكن أن يكون أنت.')] });
  if (!Number.isSafeInteger(price) || price < 1 || price > 1_000_000_000_000) return i.editReply({ embeds: [errEmbed('اكتب سعراً صحيحاً أكبر من صفر.')] });
  const db = load(), C = cdb(db), asset = C.assets[assetId];
  const gt = gate(db, g, u);
  if (gt.error) return i.editReply({ embeds: [errEmbed(gt.error)] });
  if (!asset || asset.guildId !== g || asset.owner !== u) return i.editReply({ embeds: [errEmbed('هذا الأصل ليس مسجلاً باسمك.')] });
  let buyer;
  try { buyer = await client.users.fetch(buyerId); } catch { return i.editReply({ embeds: [errEmbed('ما قدرت ألقى حساب المستلم. تأكد من الآيدي.')] }); }
  const offerId = genRef();
  C.transfers[offerId] = { id: offerId, kind: 'asset_resale', assetId, guildId: g, seller: u, buyer: buyerId, name: asset.name, sector: asset.kind === 'سيارة' ? 'cars' : 'estate', price, status: 'pending', createdAt: Date.now() };
  save(db);
  try {
    await buyer.send({ embeds: [ccard(['# __Ownership Offer__', '## __عرض إعادة نقل ملكية__', LINE, `يعرض عليك اللاعب <@${u}> شراء **${asset.name}** (${asset.kind}).`, `**السعر:** ${money(price)}`, `**رقم العرض:** \`${offerId}\``, 'إذا وافقت، سيتم خصم المبلغ من حسابك البنكي وتحويله للبائع وتحديث سجل الملكية.', LINE].join('\n'))], components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`co_transfer_accept:${offerId}`).setLabel('قبول العرض').setStyle(ButtonStyle.Success), new ButtonBuilder().setCustomId(`co_transfer_reject:${offerId}`).setLabel('رفض العرض').setStyle(ButtonStyle.Secondary))] });
  } catch { delete C.transfers[offerId]; save(db); return i.editReply({ embeds: [errEmbed('تعذر إرسال رسالة خاصة للمستلم. تأكد أن رسائله الخاصة مفتوحة.')] }); }
  return i.editReply({ embeds: [ccard(['# __Offer Sent__', '## __تم إرسال عرض إعادة نقل الملكية__', LINE, `أرسلنا عرض **${asset.name}** إلى <@${buyerId}> بسعر **${money(price)}**.`, `رقم العرض: \`${offerId}\``].join('\n'))] });
}


// ===== وثيقة إثبات الملكية (صورة رصاصي وأسود تنرسل بالخاص) =====
async function buildDeedPng(db, asset) {
  const g = asset.guildId;
  const ownerId = db.ids?.[`${g}:${asset.owner}`], sellerId = asset.seller ? db.ids?.[`${g}:${asset.seller}`] : null;
  return renderDeed({
    kind: asset.kind, name: asset.name, assetId: asset.id,
    owner: ownerId?.name, ownerIdNumber: ownerId?.idNumber,
    seller: sellerId?.name || '',
    value: asset.value, ref: asset.transferRef, issuedAt: asset.acquiredAt,
  });
}
async function sendDeed(user, db, asset, text) {
  const png = await buildDeedPng(db, asset);
  const file = new AttachmentBuilder(png, { name: `deed-${asset.id}.png` });
  await user.send({ content: text || `**وثيقة إثبات ملكية** — ${asset.name}`, files: [file] });
  return file;
}

// كل سيارة/عقار تملكه: الأصول المشتراة + الوحدات المصنّعة في مخزون شركاتك
function deedItems(C, g, u) {
  const items = [];
  for (const a of Object.values(C.assets)) if (a.guildId === g && a.owner === u && !a.transferred) items.push({ type: 'asset', a });
  for (const co of Object.values(C.companies)) {
    if (co.guildId !== g || co.owner !== u || !['cars', 'estate'].includes(co.sector)) continue;
    for (const p of indOf(co).products) {
      const slot = co.inv?.prod?.[p.id];
      const qty = Math.floor(Number(slot?.qty) || 0);
      for (let n = 1; n <= qty; n++) items.push({ type: 'unit', co, p, slot, n, qty });
    }
  }
  return items;
}
function unitDeedPng(co, p, slot, n, idr) {
  const unitCost = Math.round((Number(slot.cost) || 0) / (Number(slot.qty) || 1));
  return renderDeed({
    kind: co.sector === 'cars' ? 'سيارة' : 'عقار', name: p.name, assetId: `${co.id}-${p.id}-${n}`,
    owner: idr?.name, ownerIdNumber: idr?.idNumber, sourceLabel: 'مصدر الملكية', seller: `تصنيع ${co.name}`,
    value: unitCost, ref: '', issuedAt: slot.craftedAt,
  });
}
async function renderDeedItem(db, it) {
  if (it.type === 'asset') return buildDeedPng(db, it.a);
  return unitDeedPng(it.co, it.p, it.slot, it.n, db.ids?.[`${it.co.guildId}:${it.co.owner}`]);
}
const DEED_MAX = 10;

async function handleDeeds(i) {
  const db = load(), C = cdb(db), g = i.guild.id, u = i.user.id;
  const items = deedItems(C, g, u);
  if (!items.length) return i.reply({ content: 'ما عندك سيارات أو عقارات عشان أصدر لها وثائق.', flags: EPH });
  await i.deferReply({ flags: EPH });
  let ok = 0;
  for (const it of items.slice(0, DEED_MAX)) {
    try {
      const file = new AttachmentBuilder(await renderDeedItem(db, it), { name: `deed-${ok + 1}.png` });
      await i.user.send({ content: `**وثيقة إثبات ملكية** — ${it.type === 'asset' ? it.a.name : it.p.name}`, files: [file] });
      ok++;
    } catch (e) { console.error('[DRF DEED] فشل إرسال وثيقة للخاص:', e); if (ok === 0) break; }
  }
  if (!ok) return i.editReply({ content: 'ما قدرت أرسل لك الوثائق بالخاص. افتح الرسائل الخاصة من إعدادات الخصوصية للسيرفر وجرّب مرة ثانية.' });
  return i.editReply({ content: `تم إرسال **${ok}** وثيقة ملكية إلى الخاص.${items.length > DEED_MAX ? ` (أول ${DEED_MAX} فقط من ${items.length})` : ''}` });
}

async function handleTransferButton(i) {
  const [action, offerId] = i.customId.split(':');
  const db = load(), C = cdb(db), offer = C.transfers[offerId];
  if (!offer || offer.status !== 'pending') return i.reply({ content: 'هذا العرض منتهي أو غير موجود.', flags: EPH });
  if (i.user.id !== offer.buyer) return i.reply({ content: 'هذا العرض مخصص للاعب المستلم فقط.', flags: EPH });
  if (action === 'co_transfer_reject') {
    offer.status = 'rejected'; offer.closedAt = Date.now(); save(db);
    await i.update({ content: 'تم رفض عرض نقل الملكية.', embeds: [], components: [] });
    return;
  }
  const buyerGate = gate(db, offer.guildId, offer.buyer);
  if (buyerGate.error) return i.reply({ content: buyerGate.error, flags: EPH });
  const sellerGate = gate(db, offer.guildId, offer.seller);
  if (sellerGate.error) return i.reply({ content: 'تعذر إتمام العرض لأن حساب البائع غير مؤهل حالياً.', flags: EPH });
  if (buyerGate.acct.balance < offer.price) return i.reply({ embeds: [errEmbed(`رصيدك غير كافٍ. تحتاج ${money(offer.price)}.`)], flags: EPH });
  if (sellerGate.acct.balance + offer.price > bank.api.MAX_BALANCE) return i.reply({ content: 'لا يمكن إيداع المبلغ في حساب البائع بسبب حد الرصيد.', flags: EPH });
  let assetId;
  if (offer.kind === 'asset_resale') {
    const asset = C.assets[offer.assetId];
    if (!asset || asset.owner !== offer.seller || asset.guildId !== offer.guildId) { offer.status = 'cancelled'; save(db); return i.reply({ content: 'الأصل لم يعد باسم البائع؛ ألغي العرض.', flags: EPH }); }
    assetId = asset.id;
  } else {
    const co = C.companies[offer.companyId], slot = co?.inv?.prod?.[offer.productId];
    if (!co || co.owner !== offer.seller || !slot || slot.qty < 1) { offer.status = 'cancelled'; save(db); return i.reply({ content: 'الأصل لم يعد متاحاً؛ ألغي العرض.', flags: EPH }); }
    const costPart = slot.cost * (1 / slot.qty);
    slot.qty -= 1; slot.cost -= costPart;
    if (slot.qty <= 0) delete co.inv.prod[offer.productId];
    assetId = `A${offerId}`;
    C.assets[assetId] = { id: assetId, guildId: offer.guildId, owner: offer.buyer, seller: offer.seller, name: offer.name, kind: offer.sector === 'cars' ? 'سيارة' : 'عقار', value: offer.price, acquiredAt: new Date().toISOString(), transferRef: null };
  }
  buyerGate.acct.balance -= offer.price; sellerGate.acct.balance += offer.price;
  const ref = genRef();
  pushTx(buyerGate.acct, { type: 'asset_buy', amount: -offer.price, ref, note: `شراء ${offer.name}` });
  pushTx(sellerGate.acct, { type: 'asset_sale', amount: offer.price, ref, note: `بيع ${offer.name}` });
  const assetRecord = C.assets[assetId];
  assetRecord.owner = offer.buyer; assetRecord.seller = offer.seller; assetRecord.value = offer.price;
  assetRecord.acquiredAt = new Date().toISOString(); assetRecord.transferRef = ref;
  offer.status = 'accepted'; offer.closedAt = Date.now(); offer.assetId = assetId;
  save(db);
  await i.update({ content: `تم قبول العرض وإتمام الدفع. أصبحت ملكية **${offer.name}** باسمك. رقم العملية: ${ref}`, embeds: [], components: [] });
  try {
    await sendDeed(i.user, db, assetRecord, `**مبروك! وثيقة إثبات ملكية ${assetRecord.kind}** — ${assetRecord.name}\nرقم العملية: ${ref}`);
  } catch (e) {
    console.error('[DRF DEED] فشل إرسال وثيقة الشراء:', e);
    try { await i.followUp({ content: 'تمت الملكية، لكن ما قدرت أرسل لك الوثيقة بالخاص. افتح الرسائل الخاصة، وبعدها اضغط **أصولي** ثم **إصدار وثائق الملكية**.', flags: EPH }); } catch {}
  }
  try { const seller = await i.client.users.fetch(offer.seller); await seller.send(`تم بيع **${offer.name}** إلى <@${offer.buyer}> بمبلغ ${money(offer.price)}. رقم العملية: ${ref}`); } catch {}
}

async function handleModal(i, client) {
  await i.deferReply({ flags: EPH });
  const g = i.guild.id, u = i.user.id;
  const id = i.customId;

  if (id.startsWith('co_transfer:')) { const [, cid, pid] = id.split(':'); return createTransferOffer(i, client, cid, pid); }
  if (id.startsWith('co_asset_transfer:')) return createAssetTransferOffer(i, client, id.split(':')[1]);

  if (id.startsWith('co_emp_add:') || id.startsWith('co_emp_fire:')) {
    const adding = id.startsWith('co_emp_add:');
    const db = load(), C = cdb(db), co = C.companies[id.split(':')[1]];
    if (!co || co.guildId !== g || co.owner !== u) return i.editReply({ embeds: [errEmbed('هذه الشركة ليست ضمن شركاتك.')] });
    co.employees ||= [];
    const n = norm(i.fields.getTextInputValue('name'));
    if (!n) return i.editReply({ embeds: [errEmbed('اكتب اسم الموظف.')] });
    if (!adding) {
      const idx = co.employees.findIndex(e => norm(e.name) === n) >= 0 ? co.employees.findIndex(e => norm(e.name) === n) : co.employees.findIndex(e => norm(e.name).includes(n));
      if (idx < 0) return i.editReply({ embeds: [errEmbed('ما لقيت موظف بهذا الاسم في هذي الشركة.')] });
      const [gone] = co.employees.splice(idx, 1); save(db);
      return i.editReply({ embeds: [ccard(['# __Employee Removed__', '## __تم فصل الموظف__', LINE, `تم فصل **${gone.name}** من **${co.name}**.`, LINE].join('\n'))] });
    }
    const salary = Number(normDigits(String(i.fields.getTextInputValue('salary'))).replace(/[,،٬\s]/g, ''));
    if (!Number.isSafeInteger(salary) || salary < 1 || salary > 100000000) return i.editReply({ embeds: [errEmbed('اكتب راتب صحيح بالأرقام.')] });
    if (co.employees.length >= MAX_EMPLOYEES) return i.editReply({ embeds: [errEmbed(`وصلت الحد الأقصى (${MAX_EMPLOYEES} موظف).`)] });
    const pool = Object.entries(db.ids || {}).filter(([k, r]) => k.startsWith(`${g}:`) && r?.status === 'accepted' && r.name && r.userId);
    let hit = pool.filter(([, r]) => norm(r.name) === n);
    if (!hit.length) hit = pool.filter(([, r]) => norm(r.name).includes(n));
    if (!hit.length) return i.editReply({ embeds: [errEmbed('ما لقيت هوية مقبولة بهذا الاسم. اكتب الاسم مثل ما هو بالهوية.')] });
    if (hit.length > 1) return i.editReply({ embeds: [errEmbed('أكثر من هوية تطابق هذا الاسم، اكتب الاسم الثلاثي كامل.')] });
    const rec = hit[0][1];
    if (rec.userId === u) return i.editReply({ embeds: [errEmbed('ما تقدر توظف نفسك.')] });
    if (Object.values(C.companies).some(c => (c.employees || []).some(e => e.userId === rec.userId && c.owner === u))) return i.editReply({ embeds: [errEmbed('هذا الموظف مسجل عندك بالفعل في إحدى شركاتك.')] });
    co.employees.push({ userId: rec.userId, name: rec.name, salary, addedAt: Date.now() });
    save(db);
    return i.editReply({ embeds: [ccard(['# __Employee Added__', '## __تمت إضافة الموظف__', LINE, `**الاسم:** ${rec.name}`, `**الشركة:** ${co.name}`, `**الراتب:** ${money(salary)} لكل دفعة`, '**مصدر الراتب:** خزنة النفط', LINE].join('\n'))] });
  }

  if (id.startsWith('co_oil_deposit:')) {
    const cid = id.split(':')[1], db = load(), C = cdb(db), co = C.companies[cid];
    if (!co || co.guildId !== g || co.owner !== u || co.sector !== 'oil') return i.editReply({ embeds: [errEmbed('مصنع النفط غير موجود أو ليس ملكك.')] });
    const rawAmount = normDigits(String(i.fields.getTextInputValue('amount') || '')).replace(/[,،٬\s]/g, '');
    const depositAmount = /^\d{1,15}$/.test(rawAmount) ? Number(rawAmount) : NaN;
    if (!Number.isSafeInteger(depositAmount) || depositAmount < 1) return i.editReply({ embeds: [errEmbed('اكتب مبلغًا صحيحًا بالأرقام، ويمكنك إيداع ملايين الريالات.') ] });
    const parsed = { value: depositAmount };
    const gt = gate(db, g, u); if (gt.error) return i.editReply({ embeds: [errEmbed(gt.error)] });
    if (Number(gt.acct.balance) < parsed.value) return i.editReply({ embeds: [errEmbed(`رصيدك البنكي لا يكفي. رصيدك الحالي ${money(gt.acct.balance)}.`)] });
    gt.acct.balance -= parsed.value;
    co.factory ||= {}; co.factory.treasury = Math.max(0, Number(co.factory.treasury) || 0) + parsed.value;
    const ref = genRef(); pushTx(gt.acct, { type: 'oil_treasury_deposit', amount: parsed.value, ref, note: `إيداع في خزنة مصنع النفط ${co.name}` });
    save(db);
    return i.editReply({ embeds: [ccard(['# __Oil Treasury Deposit__', '## __تم إيداع المبلغ في خزنة النفط__', LINE, `**الشركة:** ${co.name}`, `**المبلغ المضاف:** ${money(parsed.value)}`, `**رصيد خزنة النفط:** ${money(co.factory.treasury)}`, `**رصيدك البنكي المتبقي:** ${money(gt.acct.balance)}`, `**رقم العملية:** \`${ref}\``, LINE].join('\n'))] });
  }

  if (id === 'co_stock') {
    let sym = ''; try { sym = i.fields.getTextInputValue('sym'); } catch { /* فاضي */ }
    const price = Number(normDigits(i.fields.getTextInputValue('price')).replace(/[,،٬\s]/g, ''));
    const r = opStock(g, u, { name: i.fields.getTextInputValue('name'), sym, price });
    if (r.error) return i.editReply({ embeds: [errEmbed(r.error)] });
    trading.api.refreshBoards().catch(e => console.error('تحديث اللوحة:', e.message));
    await i.editReply({ embeds: [ccard(['# __Company Listed__', '## __تمت إضافة شركة الأسهم__', LINE, `تمت إضافة **${r.co.ar}** (${r.co.sym}) لسوق الأسهم بسعر **${money(r.price)}**.`, 'ارتفاع سعر السهم يرفع قيمة المحفظة فقط ولا يضيف أموالًا نقدية تلقائيًا للمؤسس.', LINE].join('\n'))] });
    return blog(i.guild, 'شركات | شركة أسهم جديدة', [{ name: 'المستثمر', value: `<@${u}>\n${r.idr.name}`, inline: true }, { name: 'الشركة', value: `${r.co.sym} | ${r.co.ar}`, inline: true }, { name: 'السعر', value: money(r.price), inline: true }]);
  }

  if (id.startsWith('co_name:')) {
    const r = opCreate(g, u, id.split(':')[1], i.fields.getTextInputValue('name'));
    if (r.error) return i.editReply({ embeds: [errEmbed(r.error)] });
    const sector = id.split(':')[1];
    const note = sector === 'oil'
      ? `مصنع النفط تكلفته ${money(OIL_FACTORY_PRICE)}. ينتج تلقائياً 100 برميل جاهز كل 5 دقائق. تكلفة البرميل ${money(OIL_COST_PER_BARREL)}، وسعر السوق 300–310 ريال، بصافي ربح 20–30 ريالاً للبرميل. تكلفة كل دفعة إنتاج ${money(OIL_BATCH_COST)} وتُخصم من حسابك البنكي. طلبات التصدير تصلك برسالة خاصة وتحتاج موافقتك.`
      : `ابدأ بـ **شراء الموارد** (${r.ind.resources.map(x => x.name).join('، ')})، ثم **صنّع** (${r.ind.products.slice(0, 4).map(x => x.name).join('، ')}${r.ind.products.length > 4 ? ' وغيرها' : ''})، وبعدها **بيع** المنتجات بسعر السوق أو انقل ملكيتها للاعب ثاني. كل هذا من **شركاتي** ← اختر شركتك.${['cars', 'estate'].includes(sector) ? '\nويوصلك لكل وحدة تصنّعها **وثيقة إثبات ملكية** بالخاص.' : ''}`;
    await i.editReply({ embeds: [ccard([`# __Company Created__`, `## __تم إنشاء شركتك__`, LINE, `تم إنشاء شركة **${r.co.name}** في قطاع **${r.ind.name}**.`, note, LINE].join('\n'))] });
    return blog(i.guild, 'شركات | شركة جديدة', [{ name: 'المستثمر', value: `<@${u}>\n${r.idr.name}`, inline: true }, { name: 'الشركة', value: `${r.co.name} | ${r.ind.name}`, inline: true }]);
  }

  // co_q:action:cid:key
  const [, action, cid, key] = id.split(':');
  const qty = i.fields.getTextInputValue('qty');
  if (action === 'buy') {
    const r = opBuyRes(g, u, cid, key, qty);
    if (r.error) return i.editReply({ embeds: [errEmbed(r.error)] });
    return i.editReply({ embeds: [ccard(['# __Purchase Confirmation__', '## __تم شراء الموارد__', LINE, `اشتريت **${fmt(r.qty)}** من **${r.r.name}** لشركة **${r.co.name}**.`, LINE].join('\n'), [
      { name: 'سعر الوحدة', value: money(r.price), inline: true }, { name: 'الإجمالي', value: money(r.total), inline: true }, { name: `مخزونك من ${r.r.name}`, value: fmt(r.held), inline: true },
      { name: 'رصيدك البنكي', value: money(r.balance), inline: true }, { name: 'رقم العملية', value: `\`${r.ref}\``, inline: true }])] });
  }
  if (action === 'craft') {
    const r = opCraft(g, u, cid, key, qty);
    if (r.error) return i.editReply({ embeds: [errEmbed(r.error)] });
    await i.editReply({ embeds: [ccard(['# __Crafting Done__', '## __تم التصنيع__', LINE, `صنّعت **${fmt(r.qty)} ${r.p.name}** في شركة **${r.co.name}**.`, LINE].join('\n'), [
      { name: 'تكلفة التصنيع', value: money(r.cost), inline: true }, { name: `مخزونك من ${r.p.name}`, value: fmt(r.stock), inline: true }])] });
    if (['cars', 'estate'].includes(r.co.sector)) {
      try {
        const slot = r.co.inv.prod[r.p.id], first = Math.max(1, r.stock - r.qty + 1), last = Math.max(first, Math.min(r.stock, first + 2));
        for (let n = first; n <= last; n++) {
          const png = await unitDeedPng(r.co, r.p, slot, n, r.idr);
          await i.user.send({ content: `**وثيقة إثبات ملكية ${r.co.sector === 'cars' ? 'سيارة' : 'عقار'}** — ${r.p.name}`, files: [new AttachmentBuilder(png, { name: `deed-${r.co.id}-${r.p.id}-${n}.png` })] });
        }
      } catch (e) {
        console.error('[DRF DEED] فشل إرسال وثيقة التصنيع:', e);
        try { await i.followUp({ content: 'تم التصنيع، لكن ما قدرت أرسل الوثيقة بالخاص. افتح الرسائل الخاصة، وبعدها شوفها من **أصولي**.', flags: EPH }); } catch {}
      }
    }
    return;
  }
  const r = opSell(g, u, cid, key, qty);
  if (r.error) return i.editReply({ embeds: [errEmbed(r.error)] });
  const fields = [
    { name: 'سعر الوحدة', value: money(r.price), inline: true }, { name: 'الإجمالي', value: money(r.total), inline: true }, { name: 'الربح/الخسارة', value: `${signed(r.pl)} ريال دريفت تايمي`, inline: true },
    { name: 'رصيدك البنكي', value: money(r.balance), inline: true }, { name: 'رقم العملية', value: `\`${r.ref}\``, inline: true },
  ];
  if (r.tax > 0) fields.push({ name: `ضريبة الدولة المستحقة (${TAX_RATE * 100}% من الربح)`, value: `${money(r.tax)}\nادفعها خلال 24 ساعة من **نظام المستثمرين** وإلا تتوقف خدماتك.` });
  await i.editReply({ embeds: [ccard(['# __Sale Confirmation__', '## __تم البيع__', LINE, `بعت **${fmt(r.qty)} ${r.p.name}** من شركة **${r.co.name}** بسعر السوق.`, LINE].join('\n'), fields)] });
  return blog(i.guild, 'شركات | بيع منتجات', [{ name: 'المستثمر', value: `<@${u}>\n${r.idr.name}`, inline: true }, { name: 'الشركة', value: `${r.co.name}`, inline: true }, { name: 'المنتج', value: `${fmt(r.qty)} ${r.p.name}`, inline: true }, { name: 'الإجمالي', value: money(r.total), inline: true }]);
}

async function handle(i, client) {
  if (i.isChatInputCommand()) return handleCommand(i);
  if (i.isStringSelectMenu() && i.customId === 'co_menu') { await handleMenu(i); return true; }
  if (i.isStringSelectMenu() && i.customId === 'co_company_select') { await handleCompanySelect(i); return true; }
  if (i.isStringSelectMenu() && i.customId.startsWith('co_company_action:')) { await handleCompanyAction(i); return true; }
  if (i.isStringSelectMenu() && i.customId === 'co_newtype') { await handleNewType(i); return true; }
  if (i.isStringSelectMenu() && i.customId.startsWith('co_pick:')) { await handlePick(i); return true; }
  if (i.isStringSelectMenu() && i.customId === 'co_transfer_pick') { await handleTransferPick(i); return true; }
  if (i.isButton() && i.customId === 'co_deeds') { await handleDeeds(i); return true; }
  if (i.isButton() && (i.customId.startsWith('co_transfer_accept:') || i.customId.startsWith('co_transfer_reject:'))) { await handleTransferButton(i); return true; }
  if (i.isButton() && (i.customId.startsWith('co_oil_ship:') || i.customId.startsWith('co_oil_skip:'))) { await handleOilExport(i); return true; }
  if (i.isModalSubmit() && (i.customId === 'co_stock' || i.customId.startsWith('co_oil_deposit:') || i.customId.startsWith('co_emp_add:') || i.customId.startsWith('co_emp_fire:') || i.customId.startsWith('co_name:') || i.customId.startsWith('co_q:') || i.customId.startsWith('co_transfer:') || i.customId.startsWith('co_asset_transfer:'))) { await handleModal(i, client); return true; }
  return false;
}

function start(client) {
  const db = load(); cdb(db); save(db);
  setInterval(() => { try { tick(); } catch (e) { console.error('حركة أسعار الشركات:', e); } }, TICK_MS);
  setTimeout(() => oilTick(client).catch(e => console.error('إنتاج وتصدير النفط:', e)), 10 * 1000);
  setInterval(() => { oilTick(client).catch(e => console.error('إنتاج وتصدير النفط:', e)); }, 10 * 1000);
  console.log('نظام الشركات شغال: عقارات + نفط ومصافي + سيارات + اتصالات (الأسعار تتحدث كل 30 ثانية)');
}

module.exports = {
  commands, handle, start, closeSync, oilTick,
  _t: { cdb, tick, oilTick, opCreate, opBuyRes, opCraft, opSell, opStock, parseQty, INDUSTRIES, pricesEmbed, mineEmbed, companyManageEmbed },
};
