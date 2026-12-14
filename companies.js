// نظام شركات دريفت (عقارات / نفط ومصافي / سيارات / اتصالات + شركات الأسهم ونقل الملكية)
const {
  EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle,
  AttachmentBuilder, SlashCommandBuilder, PermissionFlagsBits, ChannelType, MessageFlags,
} = require('discord.js');
const { load, save, banner } = require('./store');
const bank = require('./bank');
const trading = require('./trading');
const { gate, liteGate, pushTx, genRef, blog, errEmbed, money, fmt, LINE, normAr, normDigits, addTax, TAX_RATE } = bank.api;

/* ===================== الإعدادات ===================== */
const COLOR = 0x808080; // رصاصي
const BRAND = 'Drift Time Companies';
const FOOTER = { text: 'DRF SYSTEM | Drift Time Companies' };
const EPH = MessageFlags.Ephemeral;
const TICK_MS = 30 * 1000;        // كل كم ثانية تتحرك الأسعار
const OIL_ORDER_MIN_MS = 20 * 60 * 1000; // أقل مدة بين طلبات التصدير
const OIL_RAW_PER_BARREL = 5; // خمس وحدات خام لكل برميل
const OIL_RAW_UNIT_PRICE = 50; // سعر وحدة الخام الواحدة
const OIL_COST_PER_BARREL = OIL_RAW_PER_BARREL * OIL_RAW_UNIT_PRICE; // تكلفة البرميل 250 ريالًا
const OIL_TARGET_PROFIT = 20; // سقف صافي الربح المستهدف لكل برميل
const OIL_PRICE_MIN = OIL_COST_PER_BARREL + 10;
const OIL_PRICE_MAX = OIL_COST_PER_BARREL + OIL_TARGET_PROFIT; // سعر البيع 260–270 وصافي الربح 10–20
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
  // النفط: كل برميل يحتاج 5 وحدات خام، سعر الوحدة 50 ريالًا، والتكلفة 250 ريالًا.
  oil: {
    name: 'نفط وتصدير',
    resources: [{ id: 'crude_material', name: 'مواد خام نفطية' }],
    products: [{ id: 'crude', name: 'برميل نفط', need: OIL_RAW_PER_BARREL, base: OIL_COST_PER_BARREL + 15 }],
    profile: { up: 0.50, upMin: 0.5, upMax: 1.5, downMin: 0.5, downMax: 1.5, lo: OIL_PRICE_MIN / (OIL_COST_PER_BARREL + 15), hi: OIL_PRICE_MAX / (OIL_COST_PER_BARREL + 15) },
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
  for (const [sid, ind] of Object.entries(INDUSTRIES)) {
    for (const r of ind.resources) C.res[`${sid}.${r.id}`] ||= { price: sid === 'oil' ? OIL_RAW_UNIT_PRICE : sid === 'cars' ? 75 : Math.round(rnd(RES_MIN, RES_MAX)) };
    if (sid === 'oil') for (const r of ind.resources) C.res[`${sid}.${r.id}`].price = OIL_RAW_UNIT_PRICE;
    if (sid === 'cars') for (const r of ind.resources) C.res[`${sid}.${r.id}`].price = 75;
    for (const p of ind.products) {
      C.prod[`${sid}.${p.id}`] ||= { price: p.base, prev: p.base, base: p.base, history: [p.base] };
      // ضبط سعر النفط ضمن نطاق يحقق صافي ربح 10–20 ريالًا بعد تكلفة الخام.
      if (sid === 'oil' && p.id === 'crude') {
        const market = C.prod['oil.crude'];
        market.base = OIL_COST_PER_BARREL + 15;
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
  // إعادة احتساب تكلفة الخام والمخزون المنتج وفق 5 وحدات × 50 ريالًا = 250 ريالًا للبرميل.
  for (const co of Object.values(C.companies)) {
    if (co.sector !== 'oil') continue;
    const raw = co.inv?.res?.crude_material;
    if (raw) raw.cost = Math.max(0, Number(raw.qty) || 0) * OIL_RAW_UNIT_PRICE;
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
  for (const [sid, ind] of Object.entries(INDUSTRIES)) {
    for (const r of ind.resources) { // سعر وحدة الخام النفطية 50 ريالًا.
      const m = C.res[`${sid}.${r.id}`];
      if (sid === 'oil') { m.price = OIL_RAW_UNIT_PRICE; continue; }
      if (sid === 'cars') { m.price = 75; continue; }
      let np = Math.round(m.price * (1 + (Math.random() - 0.5) * 0.04));
      if (np === m.price) np += Math.random() < 0.5 ? -1 : 1;
      m.price = clamp(np, RES_MIN, RES_MAX);
    }
    const pf = ind.profile;
    for (const p of ind.products) {
      const m = C.prod[`${sid}.${p.id}`];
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
  // مصنع النفط يتطلب 200,000 ريال عند الإنشاء.
  if (sector === 'oil' && gt.acct.balance < 200000) return { error: `تحتاج **200,000 ريال** لإنشاء مصنع النفط. رصيدك الحالي: **${money(gt.acct.balance)}**.` };
  if (sector === 'oil') {
    gt.acct.balance -= 200000;
    pushTx(gt.acct, { type: 'oil_factory', amount: 200000, ref: genRef(), note: 'إنشاء مصنع نفط وتصدير' });
  }
  const id = `C${++C.seq}`;
  const co = { id, guildId: g, owner: u, sector, name, createdAt: new Date().toISOString(), inv: { res: {}, prod: {} }, made: 0, sold: 0, revenue: 0, profit: 0 };
  if (sector === 'oil') co.factory = { purchasePrice: 200000, totalProduced: 0, nextOrderAt: Date.now() + OIL_ORDER_MIN_MS, ordersSent: 0 };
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
  if (!r) return { error: 'المورد غير متوفر.' };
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
  out.qty += q.value; out.cost += cost;
  co.made += q.value;
  if (co.sector === 'oil') co.factory.totalProduced = (co.factory.totalProduced || 0) + q.value;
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
    if (qty > 100) return { error: 'الحد الأقصى لبيع النفط في العملية الواحدة 100 برميل.' };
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
            ? 80000 + Math.floor(Math.random() * 20001)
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
  const tax = co.sector === 'oil'
    ? Math.max(0, (price - OIL_COST_PER_BARREL - OIL_TARGET_PROFIT) * qty)
    : (pl > 0 ? addTax(gt.acct, pl) : 0); // النفط يثبت صافي ربحه عند 20 ريالًا للبرميل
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

// طلبات التصدير عشوائية، ولا يوجد أي تصنيع تلقائي. لا يصدر طلب إلا إذا كان المخزون يكفي.
async function oilTick(client) {
  const db = load(), C = cdb(db), now = Date.now();
  let changed = false;
  for (const co of Object.values(C.companies)) {
    if (co.sector !== 'oil') continue;
    co.factory ||= { purchasePrice: 200000, totalProduced: co.made || 0, nextOrderAt: now + OIL_ORDER_MIN_MS, ordersSent: 0 };
    if (!co.factory.nextOrderAt) co.factory.nextOrderAt = now + OIL_ORDER_MIN_MS;
    if (now < co.factory.nextOrderAt) continue;
    const slot = co.inv.prod.crude;
    const reserved = Object.values(C.transfers).filter(o => o?.kind === 'oil_export' && o.companyId === co.id && o.status === 'pending').reduce((n, o) => n + (Number(o.qty) || 0), 0);
    const availableStock = Math.max(0, (slot?.qty || 0) - reserved);
    if (!slot || availableStock < 10) {
      // لا نغرق الخاص برسائل إذا ما عنده مخزون؛ نعيد المحاولة لاحقاً.
      co.factory.nextOrderAt = now + OIL_ORDER_MIN_MS;
      changed = true;
      continue;
    }
    const availableOrders = [10, 100].filter(n => availableStock >= n);
    if (!availableOrders.length) {
      co.factory.nextOrderAt = now + OIL_ORDER_MIN_MS;
      changed = true;
      continue;
    }
    const qty = availableOrders[Math.floor(Math.random() * availableOrders.length)];
    const country = OIL_COUNTRIES[Math.floor(Math.random() * OIL_COUNTRIES.length)];
    const orderId = genRef();
    const unitPrice = C.prod['oil.crude'].price;
    C.transfers[`oil:${orderId}`] = { id: orderId, kind: 'oil_export', companyId: co.id, guildId: co.guildId, owner: co.owner, qty, country, unitPrice, status: 'pending', createdAt: now };
    co.factory.ordersSent = (co.factory.ordersSent || 0) + 1;
    co.factory.nextOrderAt = now + OIL_ORDER_MIN_MS + Math.floor(Math.random() * 20 * 60 * 1000);
    changed = true;
    if (client) {
      try {
        const owner = await client.users.fetch(co.owner);
        const total = unitPrice * qty;
        const taxPerBarrel = Math.max(0, unitPrice - OIL_COST_PER_BARREL - OIL_TARGET_PROFIT);
        const tax = taxPerBarrel * qty;
        await owner.send({ embeds: [ccard(['# __International Oil Request__', '## __طلب شراء نفط دولي__', LINE,
          `**الدولة الطالبة:** ${country}`,
          `**المصنع:** ${co.name}`,
          `**الكمية المطلوبة:** ${fmt(qty)} برميل`,
          `**المتاح قبل الطلب:** ${fmt(availableStock)} برميل`,
          `**سعر البرميل الحالي:** ${money(unitPrice)} (يتذبذب بين ${money(OIL_PRICE_MIN)} و${money(OIL_PRICE_MAX)})`,
          `**قيمة الطلب:** ${money(total)}`,
          `**ضريبة الدولة:** ${money(tax)} (${money(taxPerBarrel)} للبرميل)`,
          `**المخزون المتاح بعد حجز الطلب:** ${fmt(availableStock - qty)} برميل`,
          `رقم الطلب: \`${orderId}\``, LINE,
          'وافق على التصدير لخصم الكمية وإيداع قيمة الطلب، أو ارفض للاحتفاظ بالمخزون.'].join('\n'))], components: [new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId(`co_oil_ship:${orderId}`).setLabel('قبول وتصدير').setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId(`co_oil_skip:${orderId}`).setLabel('رفض الطلب').setStyle(ButtonStyle.Secondary))] });
      } catch (e) { console.warn(`تعذر إرسال طلب تصدير النفط إلى ${co.owner}:`, e.message); }
    }
  }
  if (changed) save(db);
}

async function handleOilExport(i) {
  const [action, orderId] = i.customId.split(':');
  const db = load(), C = cdb(db), order = C.transfers[`oil:${orderId}`];
  if (!order || order.status !== 'pending') return i.reply({ embeds: [errEmbed('طلب التصدير منتهي أو غير موجود.')], flags: EPH });
  if (i.user.id !== order.owner) return i.reply({ embeds: [errEmbed('طلب التصدير مخصص لمالك المصنع فقط.')], flags: EPH });
  const co = C.companies[order.companyId];
  if (!co || co.owner !== i.user.id) return i.reply({ embeds: [errEmbed('الشركة لم تعد مملوكة لك.')], flags: EPH });
  if (action === 'co_oil_skip') {
    order.status = 'rejected'; order.closedAt = Date.now(); save(db);
    return i.update({ embeds: [ccard(['# __Order Rejected__', '## __تم رفض طلب التصدير__', LINE, `تم رفض طلب الدولة **${order.country || 'غير محددة'}**، ولم يتغير مخزون المصنع.`, `الكمية التي بقيت في المخزون: **${fmt(order.qty)} برميل**`, LINE].join('\n'))], components: [] });
  }
  const gt = gate(db, order.guildId, order.owner);
  if (gt.error) return i.reply({ embeds: [errEmbed(gt.error)], flags: EPH });
  const slot = co.inv.prod.crude;
  if (!slot || slot.qty < order.qty) return i.reply({ embeds: [errEmbed('المخزون تغيّر ولا يكفي لإتمام التصدير.')], flags: EPH });
  if (Number(order.qty) > 100) { order.status = 'expired'; order.closedAt = Date.now(); save(db); return i.reply({ embeds: [errEmbed('انتهت صلاحية طلب تصدير قديم؛ الحد الأقصى الحالي 100 برميل للطلب.')], flags: EPH }); }
  const price = clamp(Math.round(Number(order.unitPrice || C.prod['oil.crude'].price) || 90), OIL_PRICE_MIN, OIL_PRICE_MAX), total = price * order.qty;
  const taxPerBarrel = Math.max(0, price - OIL_COST_PER_BARREL - OIL_TARGET_PROFIT);
  const tax = taxPerBarrel * order.qty;
  const exportCost = slot.qty > 0 ? (Number(slot.cost) || 0) * (order.qty / slot.qty) : 0;
  if (gt.acct.balance + total > bank.api.MAX_BALANCE) return i.reply({ embeds: [errEmbed('لا يمكن إيداع عائد التصدير بسبب حد الرصيد.')], flags: EPH });
  slot.qty -= order.qty; slot.cost = Math.max(0, slot.cost - exportCost); if (slot.qty <= 0) delete co.inv.prod.crude;
  gt.acct.balance += total;
  // تُحصّل الضريبة فقط على ما يتجاوز تكلفة 250 ريالًا وربحًا مستهدفًا 20 ريالًا؛ ضمن 260–270 يبقى الصافي 10–20.
  if (tax > 0) { gt.acct.taxDue = (gt.acct.taxDue || 0) + tax; if (!gt.acct.taxSince) gt.acct.taxSince = new Date().toISOString(); }
  const ref = genRef(); pushTx(gt.acct, { type: 'oil_export', amount: total, ref, note: `تصدير ${fmt(order.qty)} برميل إلى ${order.country || 'دولة'}` });
  co.sold = (co.sold || 0) + order.qty; co.revenue = (co.revenue || 0) + total; co.profit = (co.profit || 0) + (total - exportCost - tax);
  order.status = 'shipped'; order.closedAt = Date.now(); order.ref = ref; order.finalPrice = price; order.tax = tax;
  save(db);
  return i.update({ embeds: [ccard(['# __Oil Export Completed__', '## __تم التصدير بنجاح__', LINE,
    `الدولة: **${order.country || 'غير محددة'}**`, `الكمية: **${fmt(order.qty)} برميل**`,
    `سعر البرميل وقت البيع: **${money(price)}**`, `إجمالي المبلغ: **${money(total)}**`,
    `ضريبة الدولة: **${money(tax)}** (${money(taxPerBarrel)} لكل برميل)`,
    `رصيدك البنكي: **${money(gt.acct.balance)}**`, `رقم العملية: \`${ref}\``,
    `تكلفة الإنتاج: ${money(exportCost)}. صافي ربح الشركة المستهدف: ${money(OIL_TARGET_PROFIT * order.qty)}. ضريبة الدولة تُضاف إلى المستحقات الحكومية.`, LINE].join('\n'))], components: [] });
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
        { label: 'شركاتي', value: 'mine', description: 'مخزونك وموراد شركاتك وأرباحك' },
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
    '> ◆ **شراء موارد**: أسعار موارد السيارات ثابتة عند 75 ريالًا للوحدة، وبقية الموارد بين 100 و200',
    '> ◆ **تصنيع**: حوّل الموارد إلى منتجات (في العقارات: شقة وبيت وفيلا وقصر)',
    '> ◆ **بيع منتجات**: بع بسعر السوق وقت البيع',
    '> ◆ **متابع الأسعار**: أسعار المنتجات والموارد (العقارات ترتفع أكثر مما تنزل)',
    '> ◆ **شركاتي**: مخزونك وأرباحك',
    LINE,
    `__كل ربح عليه ضريبة ${TAX_RATE * 100}% للدولة. تقدر تنشئ أكثر من شركة أسهم__`,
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
    const factoryLine = c.sector === 'oil' ? `\n**مصنع النفط:** ${money(c.factory?.purchasePrice || 200000)} | إجمالي المصنّع ${fmt(c.factory?.totalProduced || c.made || 0)} برميل | طلبات التصدير ${fmt(c.factory?.ordersSent || 0)} | سعر البرميل الآن ${money(C.prod['oil.crude']?.price || OIL_PRICE_MIN)} (من ${money(OIL_PRICE_MIN)} إلى ${money(OIL_PRICE_MAX)})` : '';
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

  if (choice === 'mine') { resetMenu(); save(db); return i.reply({ embeds: [mineEmbed(db, g, u, lg.idr)], flags: EPH }); }
  if (choice === 'assets') {
    resetMenu();
    const owned = Object.values(C.assets).filter(a => a.guildId === g && a.owner === u && !a.transferred);
    const fields = owned.slice(0, 25).map(a => ({ name: `${a.name} · ${a.kind}`, value: `رقم الأصل: \`${a.id}\`\nالقيمة المسجلة: **${money(a.value)}**`, inline: true }));
    return i.reply({ embeds: [ccard(['# __My Assets__', '## __أصولي المسجلة__', LINE, owned.length ? `عدد أصولك: **${owned.length}**` : 'ما عندك أصول مسجلة. تقدر تشتري سيارة/عقار من عروض نقل الملكية.', LINE].join('\n'), fields)], flags: EPH });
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
    return i.reply({ embeds: [ccard(['# __Ownership Transfer__', '## __نقل الملكية__', LINE, 'اختر السيارة أو العقار الذي تريد عرضه للاعب آخر. أدخل اسم الهوية أو اسم الشخصية أو رقم الهوية أو الآيبان أو آيدي ديسكورد للمستلم مع السعر. سيصل للمستلم طلب خاص، ولا تنتقل الملكية إلا بعد موافقته وإتمام الدفع.', LINE].join('\n'))], components: [new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('co_transfer_pick').setPlaceholder('اختر الأصل').addOptions(options.slice(0, 25)))], flags: EPH });
  }
  if (!mine.length) return err('ما عندك شركة إنتاج. اختر **إنشاء شركة** وسوِّ شركة عقارات أو نفط ومصافي أو سيارات أو اتصالات.');
  resetMenu();
  const options = [];
  let desc = '';
  if (choice === 'buy') {
    for (const c of mine) for (const r of indOf(c).resources) options.push({ label: `${r.name} | ${c.name}`.slice(0, 100), value: `${c.id}:${r.id}`, description: `السعر الحالي: ${fmt(C.res[`${c.sector}.${r.id}`].price)} (يتحرك بين ${RES_MIN} و${RES_MAX})` });
    desc = 'اختر المورد اللي تبي تشتريه، وبعدها تكتب الكمية.';
  } else if (choice === 'craft') {
    for (const c of mine) for (const p of indOf(c).products) options.push({ label: `${p.name} | ${c.name}`.slice(0, 100), value: `${c.id}:${p.id}`, description: `يحتاج ${fmt(p.need)} من كل مورد` });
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
      { id: 'buyer', label: 'اسم الهوية/الشخصية أو رقم الهوية أو الآيبان أو آيدي', max: 80, placeholder: 'اسم الشخصية أو 6 أرقام هوية أو 4 أرقام آيبان' },
      { id: 'price', label: 'سعر الأصل بالريال', max: 14, placeholder: 'مثال: 150000' },
    ]));
  }
  const [cid, pid] = selected.split(':');
  return i.showModal(textModal(`co_transfer:${cid}:${pid}`, 'عرض نقل الملكية', [
    { id: 'buyer', label: 'اسم الهوية/الشخصية أو رقم الهوية أو الآيبان أو آيدي', max: 80, placeholder: 'اسم الشخصية أو 6 أرقام هوية أو 4 أرقام آيبان' },
    { id: 'price', label: 'سعر الأصل بالريال', max: 14, placeholder: 'مثال: 150000' },
  ]));
}

function resolveTransferBuyer(db, guildId, raw) {
  const q = norm(raw).trim();
  if (!q) return { error: 'اكتب اسم الهوية أو الشخصية أو رقم الهوية أو الآيبان أو آيدي ديسكورد.' };
  const accounts = Object.values(db.bank?.accounts || {}).filter(a => a.guildId === guildId);
  const ids = Object.entries(db.ids || {}).filter(([, r]) => r.guildId === guildId && r.status === 'accepted');
  const chars = db.chars || {};
  let userIds = [];
  const mention = q.match(/^<@!?(\d{17,20})>$/);
  if (mention || /^\d{17,20}$/.test(q)) {
    const uid = mention ? mention[1] : q;
    userIds = [uid];
  } else if (/^\d{4}$/.test(q)) {
    userIds = accounts.filter(a => String(a.iban) === q).map(a => a.userId);
  } else if (/^\d{6}$/.test(q)) {
    userIds = ids.filter(([, r]) => String(r.idNumber) === q).map(([key]) => key.split(':').slice(1).join(':'));
  } else {
    const exact = new Set();
    for (const [key, r] of ids) {
      const uid = key.split(':').slice(1).join(':');
      const charName = chars[key]?.name || '';
      if (norm(r.name || '') === q || norm(charName) === q) exact.add(uid);
    }
    userIds = [...exact];
    if (!userIds.length && q.length >= 3) {
      const partial = new Set();
      for (const [key, r] of ids) {
        const uid = key.split(':').slice(1).join(':');
        const charName = chars[key]?.name || '';
        if (norm(r.name || '').includes(q) || norm(charName).includes(q)) partial.add(uid);
      }
      userIds = [...partial];
    }
  }
  userIds = [...new Set(userIds)].filter(uid => uid && uid !== '');
  if (userIds.length === 1) return { userId: userIds[0] };
  if (!userIds.length) return { error: 'ما لقيت مستلم. جرّب اسم الهوية أو الشخصية كاملًا أو رقم الهوية أو الآيبان.' };
  return { error: `لقيت أكثر من لاعب (${userIds.length}). استخدم رقم الهوية أو الآيبان لتحديد المستلم بدقة.` };
}

async function createTransferOffer(i, client, cid, pid) {
  const g = i.guild.id, u = i.user.id;
  const buyerQuery = i.fields.getTextInputValue('buyer').trim();
  const price = Number(normDigits(i.fields.getTextInputValue('price')).replace(/[,،٬\s]/g, ''));
  const resolved = resolveTransferBuyer(load(), g, buyerQuery);
  if (resolved.error) return i.editReply({ embeds: [errEmbed(resolved.error)] });
  const buyerId = resolved.userId;
  if (buyerId === u) return i.editReply({ embeds: [errEmbed('ما تقدر تنقل الأصل لنفسك.')] });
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
  const buyerQuery = i.fields.getTextInputValue('buyer').trim();
  const price = Number(normDigits(i.fields.getTextInputValue('price')).replace(/[,،٬\s]/g, ''));
  const resolved = resolveTransferBuyer(load(), g, buyerQuery);
  if (resolved.error) return i.editReply({ embeds: [errEmbed(resolved.error)] });
  const buyerId = resolved.userId;
  if (buyerId === u) return i.editReply({ embeds: [errEmbed('ما تقدر تنقل الأصل لنفسك.')] });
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
  try { const seller = await i.client.users.fetch(offer.seller); await seller.send(`تم بيع **${offer.name}** إلى <@${offer.buyer}> بمبلغ ${money(offer.price)}. رقم العملية: ${ref}`); } catch {}
}

async function handleModal(i, client) {
  await i.deferReply({ flags: EPH });
  const g = i.guild.id, u = i.user.id;
  const id = i.customId;

  if (id.startsWith('co_transfer:')) { const [, cid, pid] = id.split(':'); return createTransferOffer(i, client, cid, pid); }
  if (id.startsWith('co_asset_transfer:')) return createAssetTransferOffer(i, client, id.split(':')[1]);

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
    await i.editReply({ embeds: [ccard([`# __Company Created__`, `## __تم إنشاء شركتك__`, LINE, `تم إنشاء شركة **${r.co.name}** في قطاع **${r.ind.name}**.`,
      'ابدأ بـ **شراء موارد**، وبعدها **تصنيع يدوي**. مصنع النفط تكلفته 200,000 ريال. كل برميل يحتاج 5 وحدات خام، سعر الوحدة 50 ريالًا، وتكلفة البرميل 250 ريالًا. سعر البيع يتذبذب بين 260 و270 ريالًا، وصافي الربح بين 10 و20 ريالًا للبرميل. طلبات التصدير 10 أو 100 برميل وبفاصل زمني لا يقل عن 20 دقيقة.', LINE].join('\n'))] });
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
    return i.editReply({ embeds: [ccard(['# __Crafting Done__', '## __تم التصنيع__', LINE, `صنّعت **${fmt(r.qty)} ${r.p.name}** في شركة **${r.co.name}**.`, LINE].join('\n'), [
      { name: 'تكلفة التصنيع', value: money(r.cost), inline: true }, { name: `مخزونك من ${r.p.name}`, value: fmt(r.stock), inline: true }])] });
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
  if (i.isStringSelectMenu() && i.customId === 'co_newtype') { await handleNewType(i); return true; }
  if (i.isStringSelectMenu() && i.customId.startsWith('co_pick:')) { await handlePick(i); return true; }
  if (i.isStringSelectMenu() && i.customId === 'co_transfer_pick') { await handleTransferPick(i); return true; }
  if (i.isButton() && (i.customId.startsWith('co_transfer_accept:') || i.customId.startsWith('co_transfer_reject:'))) { await handleTransferButton(i); return true; }
  if (i.isButton() && (i.customId.startsWith('co_oil_ship:') || i.customId.startsWith('co_oil_skip:'))) { await handleOilExport(i); return true; }
  if (i.isModalSubmit() && (i.customId === 'co_stock' || i.customId.startsWith('co_name:') || i.customId.startsWith('co_q:') || i.customId.startsWith('co_transfer:') || i.customId.startsWith('co_asset_transfer:'))) { await handleModal(i, client); return true; }
  return false;
}

function start(client) {
  const db = load(); cdb(db); save(db);
  setInterval(() => { try { tick(); } catch (e) { console.error('حركة أسعار الشركات:', e); } }, TICK_MS);
  setInterval(() => { oilTick(client).catch(e => console.error('إنتاج وتصدير النفط:', e)); }, 60 * 1000);
  console.log('نظام الشركات شغال: عقارات + نفط ومصافي + سيارات + اتصالات (الأسعار تتحدث كل 30 ثانية)');
}

module.exports = {
  commands, handle, start, closeSync, oilTick,
  _t: { cdb, tick, oilTick, opCreate, opBuyRes, opCraft, opSell, opStock, parseQty, INDUSTRIES, pricesEmbed, mineEmbed },
};
