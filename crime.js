// نظام الإجرام - دريفت تايم (يشتغل من الخاص: -اجرام)
const {
  EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle,
  ButtonBuilder, ButtonStyle, SlashCommandBuilder, PermissionFlagsBits, ChannelType,
} = require('discord.js');
const { load, save } = require('./store');
const bank = require('./bank');

/* ===================== الإعدادات (عدّل الأسعار من هنا) ===================== */
const COLOR = 0x808080;
const BRAND = 'DRF SYSTEM | Crime';
const FOOTER = { text: 'DRF SYSTEM | Drift Time Crime' };
const LINE = '━━━━━━━━━━━━━━━━━━━━━━━━';
const MAX_QTY = 1e11; // مئة مليار للعملية الواحدة: عملياً بدون حد (وآمن ضمن دقة أرقام JavaScript)
const parseQty = (t) => parseAmount(t, MAX_QTY, `الحد الأقصى للكمية بالعملية الواحدة هو **${fmt(MAX_QTY)}**.`);
const EPH = 64; // رسائل مخفية (تظهر للاعب فقط مع زر Dismiss)
const CITY_CHANNEL = process.env.CITY_CHANNEL_ID || '1566463840722485369';
const CITY_ROLE = process.env.CITY_ROLE_ID || '1349592707462467706';

const WEAPON_TABLE_PRICE = 500000;      // طاولة تصنيع الأسلحة
const DRUG_TABLE_PRICE = 20000000;      // طاولة تصنيع المخدرات
const STEALTH_PRICE = 100000;           // ميزة الإخفاء بالسوق السوداء

// موارد الأسلحة
const W_RES = [
  { id: 'gunpowder', name: 'بارود', price: 30 },
  { id: 'iron', name: 'حديد', price: 30 },
  { id: 'lead', name: 'رصاص', price: 30 },
];
// الأسلحة: المواد المطلوبة للقطعة + سعر البيع (التصنيع بدون رسوم)
const WEAPONS = {
  // الدفعة الواحدة تستهلك المواد (12,000 ريال) وتطلع 6 قطع، وكل قطعة تنباع 12,000 = 72,000 (6 أضعاف)
  pistol: { id: 'pistol', name: 'pistol', danger: 'عالية', yield: 6, sell: 12000, need: { gunpowder: 150, iron: 150, lead: 100 } },
};

// موارد المخدرات (أسماء عامة للّعبة)
const D_RES = [
  { id: 'raw', name: 'مادة خام', price: 1000 },
  { id: 'chem', name: 'مادة كيميائية', price: 1500 },
  { id: 'pure', name: 'مادة تنقية', price: 2500 },
];
// أنواع المخدرات: التصنيع بالمواد الخام فقط (بدون رسوم) + سعر البيع للكيلو
const DRUGS = [
  // need = مواد الدفعة الواحدة | yield = كم كيلو تطلع الدفعة | sell = سعر الكيلو
  { id: 'd1', name: 'حشيش',    danger: 'خطورة منخفضة',     yield: 7, sell: 2000,  need: { raw: 2 } },                    // مواد 2,000 -> 14,000 (7x)
  { id: 'd2', name: 'كبتاجون', danger: 'خطورة متوسطة',     yield: 7, sell: 3500,  need: { raw: 2, chem: 1 } },           // 3,500 -> 24,500 (7x)
  { id: 'd3', name: 'كوكايين', danger: 'خطورة عالية',      yield: 7, sell: 5000,  need: { raw: 2, chem: 2 } },           // 5,000 -> 35,000 (7x)
  { id: 'd4', name: 'هيروين',  danger: 'خطورة عالية جداً', yield: 5, sell: 10000, need: { raw: 2, chem: 2, pure: 1 } },  // 7,500 -> 50,000 (6.7x)
  { id: 'd5', name: 'كريستال', danger: 'الأخطر',           yield: 5, sell: 12000, need: { raw: 2, chem: 2, pure: 2 } },  // 10,000 -> 60,000 (6x)
];

/* ===================== أدوات ===================== */
const { fmt, money, errEmbed, parseAmount, pushTx, genRef, gate, normAr } = bank.api;
const resName = (list, id) => list.find(r => r.id === id)?.name || id;
const needText = (need, list) => Object.entries(need).map(([id, n]) => `${n} ${resName(list, id)}`).join(' + ');

function crimeDb(db) { db.crime ||= {}; db.crime.users ||= {}; return db.crime; }
function userRec(db, g, u) {
  const c = crimeDb(db);
  const r = (c.users[`${g}:${u}`] ||= {});
  r.weaponTable = !!r.weaponTable; r.drugTable = !!r.drugTable;
  r.wRes ||= {}; r.weapons ||= {}; r.dRes ||= {}; r.drugs ||= {};
  return r;
}

/* قفل سوق المخدرات (لكل سيرفر): رئيس العصابات يقفله ويفتحه من لوحته */
const DRUG_LOCK_MSG = 'سوق المخدرات **مقفل** حالياً من رئيس العصابات. ما تقدر تشتري ولا تبيع لين ينفتح.';
const drugLocked = (db, g) => !!db.crime?.settings?.[g]?.drugLock;
function setDrugLock(db, g, locked) {
  const c = crimeDb(db); c.settings ||= {}; c.settings[g] ||= {};
  c.settings[g].drugLock = locked;
}

function card(desc, fields) {
  const e = new EmbedBuilder().setColor(COLOR).setAuthor({ name: BRAND }).setDescription(desc).setFooter(FOOTER).setTimestamp();
  if (fields?.length) e.addFields(fields);
  return e;
}
const note = text => card(`# __Notice__\n## إشعار\n${LINE}\n${text}\n${LINE}`);

// تحديد السيرفر من الخاص: السيرفر اللي فيه هوية مقبولة + حساب بنكي للاعب
function guildFor(client, userId) {
  const db = load();
  const cands = [...client.guilds.cache.keys()].filter(g => db.ids?.[`${g}:${userId}`]?.status === 'accepted' && db.bank?.accounts?.[`${g}:${userId}`]);
  if (!cands.length) return null;
  if (process.env.GUILD_ID && cands.includes(process.env.GUILD_ID)) return process.env.GUILD_ID;
  return cands[0];
}

/* ===================== لوق الإجرام لمالك البوت (خاص) ===================== */
let clientRef = null;
let ownerIdsCache = null;
async function ownerIdList() {
  if (ownerIdsCache?.size) return ownerIdsCache;
  const ids = new Set(String(process.env.OWNER_ID || '').split(',').map(x => x.trim()).filter(Boolean));
  try {
    const app = await clientRef.application.fetch();
    const o = app.owner;
    if (o) ids.add(o.ownerId || o.id); // لو البوت لفريق نأخذ مالك الفريق
  } catch { /* نكتفي بـ OWNER_ID */ }
  ownerIdsCache = ids;
  return ids;
}
const whoText = (g, u) => `${load().ids?.[`${g}:${u}`]?.name || 'بدون اسم'} (<@${u}>)`;
// حسابات ما يوصلها لوق الإجرام (صلاحياتها ما تتغير)
const NO_CRIME_LOG = new Set(['1339967472186425366']);
// يرسل لمالك البوت بالخاص فقط، وما يعطل العملية لو فشل
function olog(g, u, title, lines) {
  if (!clientRef) return;
  let embed;
  try { // نبني التقرير ولقطة المخزون الحين (قبل أي عملية تالية) عشان الأرقام تكون لحظة العملية
    embed = card(['# __Crime Log__', `## __${title}__`, LINE, `**اللاعب:** ${whoText(g, u)} | \`${u}\``, ...lines, LINE, '**مخزونه الحالي:**', ...holdingsLines(load(), g, u)].join('\n'));
  } catch (e) { console.warn('لوق الإجرام:', e.message); return; }
  (async () => {
    try {
      const ids = await ownerIdList();
      for (const id of ids) {
        if (NO_CRIME_LOG.has(id)) continue;
        const us = await clientRef.users.fetch(id);
        await us.send({ embeds: [embed] }).catch(() => {});
      }
    } catch (e) { console.warn('لوق الإجرام:', e.message); }
  })();
}

/* ===================== الواجهات ===================== */
function mainMenu() {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId('cr_main').setPlaceholder('قائمة الإجرام')
      .addOptions(
        { label: 'شراء طاولة تصنيع', value: 'buy_w', description: `طاولة تصنيع الأسلحة - ${fmt(WEAPON_TABLE_PRICE)} ريال` },
        { label: 'طاولتي', value: 'my_w', description: 'إدارة طاولة تصنيع الأسلحة' },
        { label: 'شراء طاولة تصنيع مخدرات', value: 'buy_d', description: `${fmt(DRUG_TABLE_PRICE)} ريال` },
        { label: 'طاولة المخدرات', value: 'my_d', description: 'إدارة طاولة تصنيع المخدرات' },
        { label: 'إرسال رسالة إلى المدينة', value: 'city', description: 'رسالة تنرسل لروم المدينة مع منشن' },
      ),
  );
}
function weaponMenu() {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId('cr_wt').setPlaceholder('طاولة الأسلحة')
      .addOptions(
        { label: 'عرض مواردي', value: 'res', description: 'الموارد اللي تملكها' },
        { label: 'شراء موارد تصنيع أسلحة', value: 'buy', description: 'بارود، حديد، رصاص' },
        { label: 'تصنيع سلاح', value: 'craft', description: 'تصنيع pistol من مواردك' },
        { label: 'عرض مخزوني', value: 'inv', description: 'الأسلحة اللي صنعتها' },
        { label: 'إعطاء سلاح', value: 'give', description: 'أعطِ سلاح للاعب بالآيدي أو الاسم' },
        { label: 'بيع سلاح', value: 'sell', description: 'بيع أسلحتك وإيداع المبلغ ببنكك' },
        { label: 'عرض في السوق السوداء', value: 'bm', description: 'نشر عرض مجهول وتحدد سعره' },
      ),
  );
}
function drugMenu() {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId('cr_dt').setPlaceholder('طاولة المخدرات')
      .addOptions(
        { label: 'عرض مواردي', value: 'res', description: 'الموارد اللي تملكها' },
        { label: 'شراء مواد', value: 'buy', description: 'مواد التصنيع' },
        { label: 'تصنيع مواد', value: 'craft', description: 'اختر النوع وكمية الكيلو' },
        { label: 'عرض مخزوني', value: 'inv', description: 'اللي صنعته' },
        { label: 'بيع مواد', value: 'sell', description: 'بيع مخزونك واستلام المبلغ كاش' },
        { label: 'عرض في السوق السوداء', value: 'bm', description: 'نشر عرض مجهول وتحدد سعره' },
      ),
  );
}
function pickMenu(id, placeholder, list, extra) {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId(id).setPlaceholder(placeholder)
      .addOptions(list.map(r => ({ label: r.name, value: r.id, description: extra(r).slice(0, 100) }))),
  );
}
function qtyModal(customId, title, label, ph = '1') {
  return new ModalBuilder().setCustomId(customId).setTitle(title).addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('qty').setLabel(label).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(15).setPlaceholder(ph),
    ),
  );
}

function welcomeEmbed(name) {
  return card([
    '# __Crime Boss__',
    '## __نظام الإجرام | دريفت تايم__',
    LINE,
    `أهلاً **${name}**، مرحبا فيك يا ملك الإجرام.`,
    'هنا تصنع المخدرات والأسلحة وكل شي تبيه يا أمير، وتقدر تبيعها وتكبّر مالك.',
    LINE,
    `> طاولة تصنيع الأسلحة: **${fmt(WEAPON_TABLE_PRICE)}** ريال`,
    `> طاولة تصنيع المخدرات: **${fmt(DRUG_TABLE_PRICE)}** ريال`,
    LINE,
    '__اختر من القائمة بالأسفل__',
  ].join('\n'));
}

/* ===================== العمليات ===================== */
function charge(db, gt, amount, note_, silent = false) {
  gt.acct.balance -= amount;
  if (!silent) pushTx(gt.acct, { type: 'crime_buy', amount, ref: genRef(), note: note_ });
}
function pay(gt, amount, note_) {
  if (gt.acct.balance + amount > bank.api.MAX_BALANCE) return false;
  gt.acct.balance += amount;
  pushTx(gt.acct, { type: 'crime_sell', amount, ref: genRef(), note: note_ });
  return true;
}

function opBuyTable(g, u, kind) {
  const db = load(); const gt = gate(db, g, u); if (gt.error) return gt;
  const r = userRec(db, g, u);
  const key = kind === 'w' ? 'weaponTable' : 'drugTable';
  const price = kind === 'w' ? WEAPON_TABLE_PRICE : DRUG_TABLE_PRICE;
  if (r[key]) return { error: 'عندك هذي الطاولة من قبل.' };
  if (gt.acct.balance < price) return { error: `رصيدك البنكي **غير كافي**.\nالسعر: **${money(price)}**\nرصيدك: **${money(gt.acct.balance)}**.` };
  charge(db, gt, price, kind === 'w' ? 'شراء طاولة تصنيع أسلحة' : 'شراء طاولة تصنيع مخدرات');
  r[key] = true; save(db);
  olog(g, u, 'شراء طاولة', [`**الطاولة:** ${kind === 'w' ? 'تصنيع الأسلحة' : 'تصنيع المخدرات'}`, `**السعر:** ${money(price)}`]);
  return { price, balance: gt.acct.balance };
}

function opBuyRes(g, u, kind, resId, qtyText, method = 'visa') { // method: visa (بنك) | cash (كاش) | quote (عرض السعر فقط)
  const db = load(); const gt = gate(db, g, u); if (gt.error) return gt;
  if (kind === 'd' && drugLocked(db, g)) return { error: DRUG_LOCK_MSG };
  const r = userRec(db, g, u);
  if (!(kind === 'w' ? r.weaponTable : r.drugTable)) return { error: 'لازم تشتري الطاولة أول.' };
  const list = kind === 'w' ? W_RES : D_RES;
  const res = list.find(x => x.id === resId); if (!res) return { error: 'المورد غير موجود.' };
  const q = parseQty(qtyText); if (q.error) return q;
  const total = res.price * q.value;
  if (method === 'quote') return { res, qty: q.value, total, cash: Number(gt.acct.cash) || 0, balance: gt.acct.balance };
  const cashPay = method === 'cash';
  if (cashPay) {
    const cash = Number(gt.acct.cash) || 0;
    if (cash < total) return { error: `كاشك **غير كافي**.\nالإجمالي: **${money(total)}** (${fmt(q.value)} × ${fmt(res.price)})\nكاشك: **${money(cash)}**.` };
    gt.acct.cash = cash - total; // دفع كاش: ما ينسجل بكشف الحساب
  } else {
    if (gt.acct.balance < total) return { error: `رصيدك البنكي **غير كافي**.\nالإجمالي: **${money(total)}** (${fmt(q.value)} × ${fmt(res.price)})\nرصيدك: **${money(gt.acct.balance)}**.` };
    charge(db, gt, total, `شراء ${fmt(q.value)} × ${res.name}`);
  }
  const bag = kind === 'w' ? r.wRes : r.dRes;
  bag[resId] = (bag[resId] || 0) + q.value;
  save(db);
  olog(g, u, 'شراء موارد', [`**الطاولة:** ${kind === 'w' ? 'الأسلحة' : 'المخدرات'}`, `**المورد:** ${res.name}`, `**الكمية:** ${fmt(q.value)}`, `**الإجمالي:** ${money(total)}`, `**الدفع:** ${cashPay ? 'كاش' : 'فيزا (بنك)'}`]);
  return { res, qty: q.value, total, cashPay, held: bag[resId], balance: gt.acct.balance, cash: Number(gt.acct.cash) || 0 };
}

function opCraftWeapon(g, u, qtyText) {
  const db = load(); const gt = gate(db, g, u); if (gt.error) return gt;
  const r = userRec(db, g, u);
  if (!r.weaponTable) return { error: 'لازم تشتري طاولة الأسلحة أول.' };
  const w = WEAPONS.pistol;
  const q = parseQty(qtyText); if (q.error) return q;
  for (const [id, n] of Object.entries(w.need)) {
    const have = r.wRes[id] || 0;
    if (have < n * q.value) return { error: `مواردك **ما تكفي**.\nالمطلوب لـ ${fmt(q.value)} دفعة: ${needText(Object.fromEntries(Object.entries(w.need).map(([a, b]) => [a, b * q.value])), W_RES)}\nعندك من ${resName(W_RES, id)}: **${fmt(have)}**.` };
  }
  for (const [id, n] of Object.entries(w.need)) r.wRes[id] -= n * q.value;
  const made = q.value * w.yield;
  r.weapons[w.id] = (r.weapons[w.id] || 0) + made;
  save(db);
  olog(g, u, 'تصنيع سلاح', [`**السلاح:** ${w.name}`, `**الدفعات:** ${fmt(q.value)}`, `**الناتج:** ${fmt(made)} قطعة`, `**المواد المستهلكة:** ${needText(Object.fromEntries(Object.entries(w.need).map(([a, b]) => [a, b * q.value])), W_RES)}`]);
  return { w, batches: q.value, made, held: r.weapons[w.id] };
}

function opCraftDrug(g, u, drugId, qtyText) {
  const db = load(); const gt = gate(db, g, u); if (gt.error) return gt;
  const r = userRec(db, g, u);
  if (!r.drugTable) return { error: 'لازم تشتري طاولة المخدرات أول.' };
  const d = DRUGS.find(x => x.id === drugId); if (!d) return { error: 'النوع غير موجود.' };
  const q = parseQty(qtyText); if (q.error) return q;
  const need = Object.fromEntries(Object.entries(d.need).map(([a, b]) => [a, b * q.value]));
  for (const [id, n] of Object.entries(need)) {
    if ((r.dRes[id] || 0) < n) return { error: `مواردك **ما تكفي**.\nالمطلوب لـ ${fmt(q.value)} دفعة ${d.name}: ${needText(need, D_RES)}\nعندك من ${resName(D_RES, id)}: **${fmt(r.dRes[id] || 0)}**.` };
  }
  for (const [id, n] of Object.entries(need)) r.dRes[id] -= n;
  const made = q.value * d.yield;
  r.drugs[d.id] = (r.drugs[d.id] || 0) + made;
  save(db);
  olog(g, u, 'تصنيع مخدرات', [`**النوع:** ${d.name} (${d.danger})`, `**الدفعات:** ${fmt(q.value)}`, `**الناتج:** ${fmt(made)} كيلو`, `**المواد المستهلكة:** ${needText(need, D_RES)}`]);
  return { d, batches: q.value, made, held: r.drugs[d.id] };
}

function opSell(g, u, kind, itemId, qtyText) {
  const db = load(); const gt = gate(db, g, u); if (gt.error) return gt;
  const r = userRec(db, g, u);
  const item = kind === 'w' ? WEAPONS[itemId] : DRUGS.find(x => x.id === itemId);
  if (!item) return { error: 'الصنف غير موجود.' };
  if (kind === 'd' && drugLocked(db, g)) return { error: DRUG_LOCK_MSG };
  const bag = kind === 'w' ? r.weapons : r.drugs;
  const q = parseQty(qtyText); if (q.error) return q;
  if ((bag[itemId] || 0) < q.value) return { error: `ما عندك الكمية.\nعندك: **${fmt(bag[itemId] || 0)}**.` };
  const total = item.sell * q.value;
  if (kind === 'd') { // فلوس المخدرات كاش: ما تنسجل في كشف الحساب ولا اللوق
    if ((Number(gt.acct.cash) || 0) + total > bank.api.MAX_BALANCE) return { error: 'ما نقدر نضيف هذا المبلغ لكاشك.' };
    gt.acct.cash = (Number(gt.acct.cash) || 0) + total;
  } else if (!pay(gt, total, `بيع ${fmt(q.value)} ${item.name}`)) return { error: 'ما نقدر نودع هذا المبلغ ببنكك.' };
  bag[itemId] -= q.value; if (!bag[itemId]) delete bag[itemId];
  save(db);
  olog(g, u, kind === 'd' ? 'بيع مخدرات' : 'بيع سلاح', [`**الصنف:** ${item.name}`, `**الكمية:** ${fmt(q.value)} ${kind === 'd' ? 'كيلو' : 'قطعة'}`, `**المبلغ:** ${money(total)} (${kind === 'd' ? 'كاش' : 'بنك'})`]);
  return { item, qty: q.value, total, cash: kind === 'd', balance: gt.acct.balance };
}

async function opGiveWeapon(client, g, u, targetText, qtyText) {
  const guild = client.guilds.cache.get(g);
  if (!guild) return { error: 'تعذر الوصول للسيرفر.' };
  const raw = String(targetText).trim();
  let member = null;
  const idm = raw.match(/\d{15,20}/);
  try {
    if (idm) member = await guild.members.fetch(idm[0]);
    else {
      const found = await guild.members.search({ query: raw.replace(/^@/, ''), limit: 5 });
      member = found.find(m => normAr(m.displayName) === normAr(raw) || normAr(m.user.username) === normAr(raw)) || found.first();
    }
  } catch { member = null; }
  if (!member || member.user.bot) return { error: 'ما لقيت اللاعب. اكتب **آيدي** حسابه أو اسمه بالضبط.' };
  if (member.id === u) return { error: 'ما تقدر تعطي نفسك.' };
  const db = load();
  const r = userRec(db, g, u);
  const q = parseQty(qtyText); if (q.error) return q;
  const have = r.weapons.pistol || 0;
  if (have < q.value) return { error: `مخزونك ما يكفي.\nعندك: **${fmt(have)}** ${WEAPONS.pistol.name}.` };
  const t = userRec(db, g, member.id);
  r.weapons.pistol -= q.value; if (!r.weapons.pistol) delete r.weapons.pistol;
  t.weapons.pistol = (t.weapons.pistol || 0) + q.value;
  save(db);
  olog(g, u, 'إعطاء سلاح', [`**المستلم:** ${whoText(g, member.id)}`, `**الكمية:** ${fmt(q.value)} ${WEAPONS.pistol.name}`]);
  return { member, qty: q.value };
}

/* ===================== العرض ===================== */
const resView = (title, bag, list) => card([`# __${title}__`, LINE,
  ...list.map(r => `> **${r.name}**: ${fmt(bag[r.id] || 0)}`), LINE].join('\n'));

function weaponInv(r) {
  const lines = Object.entries(r.weapons).map(([id, n]) => `> **${WEAPONS[id]?.name || id}**: ${fmt(n)}`);
  return card(['# __Weapons Inventory__', '## __مخزون الأسلحة__', LINE, ...(lines.length ? lines : ['لا يوجد عندك أسلحة.']), LINE].join('\n'));
}
function drugInv(r) {
  const lines = DRUGS.filter(d => r.drugs[d.id]).map(d => `> **${d.name}**: ${fmt(r.drugs[d.id])} كيلو`);
  return card(['# __Drugs Inventory__', '## __مخزون المخدرات__', LINE, ...(lines.length ? lines : ['لا يوجد عندك مخزون.']), LINE].join('\n'));
}
function drugsInfo() {
  return DRUGS.map(d => `> **${d.name}** (${d.danger}) | الدفعة: ${needText(d.need, D_RES)} = ${d.yield} كيلو | البيع: ${fmt(d.sell)} للكيلو`).join('\n');
}

/* ===================== التعامل مع الرسائل والتفاعلات ===================== */
/* ===================== السوق السوداء ===================== */
const bmItem = (kind, id) => kind === 'w' ? WEAPONS[id] : DRUGS.find(d => d.id === id);
const bmUnit = kind => kind === 'w' ? 'قطعة' : 'كيلو';
function bmEmbed(l, status) {
  const it = bmItem(l.kind, l.itemId);
  const e = card([
    '# __Black Market__', '## __السوق السوداء__', LINE,
    status === 'sold' ? '**تم بيع هذا العرض.**' : status === 'cancelled' ? '**تم سحب هذا العرض.**' : 'عرض جديد من **مجهول**.',
    LINE,
  ].join('\n'), [
    { name: 'النوع', value: l.kind === 'w' ? 'سلاح' : 'مخدرات', inline: true },
    { name: 'الاسم', value: it?.name || l.itemId, inline: true },
    { name: 'الخطورة', value: it?.danger || '-', inline: true },
    { name: 'الكمية', value: `${fmt(l.qty)} ${bmUnit(l.kind)}`, inline: true },
    { name: 'السعر', value: money(l.price), inline: true },
    { name: 'البائع', value: 'مجهول', inline: true },
    ...(l.desc ? [{ name: 'الوصف', value: l.desc.slice(0, 1000) }] : []),
  ]);
  return e;
}
const bmButtons = (id, disabled = false) => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`cr_bmbuy:${id}`).setLabel('شراء').setStyle(ButtonStyle.Success).setDisabled(disabled),
  new ButtonBuilder().setCustomId(`cr_bmcancel:${id}`).setLabel('سحب العرض').setStyle(ButtonStyle.Secondary).setDisabled(disabled),
);
function bag(r, kind) { return kind === 'w' ? r.weapons : r.drugs; }

async function bmList(i, client, g, u, kind, itemId, qtyText, priceText, descText = '') {
  const db = load(); const c = crimeDb(db);
  if (kind === 'd' && drugLocked(db, g)) return { error: DRUG_LOCK_MSG };
  const chId = c.settings?.[g]?.bmChannel;
  if (!chId) return { error: 'روم السوق السوداء ما انحدد بعد. اطلب من الإدارة تستخدم أمر **/تحديد-روم-سوق-سوداء**.' };
  const it = bmItem(kind, itemId); if (!it) return { error: 'الصنف غير موجود.' };
  if (!db.bank?.accounts?.[`${g}:${u}`]) return { error: 'لازم يكون عندك حساب بنكي عشان تستلم فلوس العرض.' };
  const r = userRec(db, g, u);
  const q = parseQty(qtyText); if (q.error) return q;
  const p = parseAmount(priceText, bank.api.MAX_BALANCE); if (p.error) return p;
  if ((bag(r, kind)[itemId] || 0) < q.value) return { error: `ما عندك الكمية.\nعندك: **${fmt(bag(r, kind)[itemId] || 0)}**.` };
  c.market ||= {};
  const id = genRef();
  const desc = String(descText || '').trim().slice(0, 300);
  const l = { id, g, seller: u, kind, itemId, qty: q.value, price: p.value, desc, status: 'open', createdAt: Date.now() };
  let msg;
  try {
    const ch = await client.channels.fetch(chId);
    const payload = { embeds: [bmEmbed(l)], components: [bmButtons(id)] };
    if (kind === 'd') { // عرض مخدرات: منشن رتبة المدينة
      payload.content = `<@&${CITY_ROLE}>`;
      payload.allowedMentions = { roles: [CITY_ROLE] };
    }
    msg = await ch.send(payload);
  } catch (e) {
    console.error('السوق السوداء:', e.message);
    return { error: 'تعذر النشر. تأكد إن البوت يشوف روم السوق السوداء ويقدر يرسل فيه.' };
  }
  bag(r, kind)[itemId] -= q.value; if (!bag(r, kind)[itemId]) delete bag(r, kind)[itemId]; // البضاعة محجوزة لين البيع أو السحب
  l.channelId = msg.channelId; l.messageId = msg.id;
  c.market[id] = l; save(db);
  olog(g, u, 'نشر عرض بالسوق السوداء', [`**الصنف:** ${it.name} (${kind === 'w' ? 'سلاح' : 'مخدرات'})`, `**الكمية:** ${fmt(q.value)} ${bmUnit(kind)}`, `**السعر:** ${money(p.value)}`, ...(desc ? [`**الوصف:** ${desc}`] : []), `**رقم العرض:** ${id}`]);
  return { l };
}

async function bmPick(i, r, kind, g) {
  if (kind === 'd' && drugLocked(load(), g)) return await fail(i, DRUG_LOCK_MSG);
  const list = kind === 'w' ? Object.keys(r.weapons).map(id => WEAPONS[id]).filter(Boolean) : DRUGS.filter(d => r.drugs[d.id]);
  if (!list.length) return await fail(i, 'ما عندك شي في المخزون تعرضه.');
  const menu = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId('cr_bmpick').setPlaceholder('اختر الصنف')
      .addOptions(list.map(x => ({ label: x.name, value: `${kind}:${x.id}`, description: `عندك ${fmt(bag(r, kind)[x.id] || 0)} ${bmUnit(kind)} | ${x.danger}`.slice(0, 100) }))),
  );
  return await ok(i, card('# __Black Market__\n## __عرض في السوق السوداء__\n' + LINE + '\nاختر الصنف، وبعدها تحدد الكمية والسعر. يُنشر العرض باسم **مجهول**.'), [menu]);
}

async function handleBm(i, client) {
  const [act, id] = i.customId.split(':');
  const db = load(); const c = crimeDb(db); const l = c.market?.[id];
  const u = i.user.id;
  if (!l || l.status !== 'open' || l.g !== i.guildId) return await i.reply({ embeds: [errEmbed('هذا العرض ما عاد متاح.')], flags: EPH }), true;
  if (act === 'cr_bmcancel') {
    if (l.seller !== u) return await i.reply({ embeds: [errEmbed('هذا مو عرضك.')], flags: EPH }), true;
    const r = userRec(db, l.g, u);
    bag(r, l.kind)[l.itemId] = (bag(r, l.kind)[l.itemId] || 0) + l.qty;
    l.status = 'cancelled'; save(db);
    olog(l.g, u, 'سحب عرض من السوق السوداء', [`**الصنف:** ${bmItem(l.kind, l.itemId)?.name}`, `**الكمية:** ${fmt(l.qty)} ${bmUnit(l.kind)}`, `**رقم العرض:** ${id}`]);
    await i.update({ embeds: [bmEmbed(l, 'cancelled')], components: [bmButtons(id, true)] });
    return true;
  }
  // شراء
  if (l.kind === 'd' && drugLocked(db, l.g)) return await i.reply({ embeds: [errEmbed(DRUG_LOCK_MSG)], flags: EPH }), true;
  if (l.seller === u) return await i.reply({ embeds: [errEmbed('ما تقدر تشتري عرضك. استخدم **سحب العرض**.')], flags: EPH }), true;
  const gt = gate(db, l.g, u);
  if (gt.error) return await i.reply({ embeds: [errEmbed(gt.error)], flags: EPH }), true;
  if (gt.acct.balance < l.price) return await i.reply({ embeds: [errEmbed(`رصيدك البنكي **غير كافي**.\nالسعر: **${money(l.price)}**\nرصيدك: **${money(gt.acct.balance)}**.`)], flags: EPH }), true;
  const sellerAcct = db.bank?.accounts?.[`${l.g}:${l.seller}`];
  if (!sellerAcct) return await i.reply({ embeds: [errEmbed('تعذر إتمام العملية حالياً.')], flags: EPH }), true;
  const stealth = !!userRec(db, l.g, u).stealth; // ميزة الإخفاء: لا يظهر شي بسجلك
  charge(db, gt, l.price, 'شراء من السوق السوداء', stealth);
  sellerAcct.cash = (Number(sellerAcct.cash) || 0) + l.price; // البائع يستلم كاش
  const br = userRec(db, l.g, u);
  bag(br, l.kind)[l.itemId] = (bag(br, l.kind)[l.itemId] || 0) + l.qty;
  l.status = 'sold'; l.buyer = u; l.soldAt = Date.now(); save(db);
  olog(l.g, u, 'شراء من السوق السوداء', [`**المشتري:** ${whoText(l.g, u)}`, `**البائع:** ${whoText(l.g, l.seller)}`, `**الصنف:** ${bmItem(l.kind, l.itemId)?.name} (${l.kind === 'w' ? 'سلاح' : 'مخدرات'})`, `**الكمية:** ${fmt(l.qty)} ${bmUnit(l.kind)}`, `**السعر:** ${money(l.price)}`, `**ميزة الإخفاء:** ${stealth ? 'مفعّلة (ما ظهر بسجله)' : 'غير مفعّلة'}`, `**رقم العرض:** ${id}`]);
  await i.update({ embeds: [bmEmbed(l, 'sold')], components: [bmButtons(id, true)] });
  const it = bmItem(l.kind, l.itemId);
  await i.followUp({ embeds: [card(['# __Purchase Complete__', '## __تمت عملية الشراء__', LINE, `اشتريت **${fmt(l.qty)} ${bmUnit(l.kind)} ${it?.name}** بمبلغ **${money(l.price)}**.`, 'انضافت لمخزونك.', LINE].join('\n'))], flags: EPH });
  i.client.users.fetch(l.seller).then(us => us.send({ embeds: [card(['# __Black Market__', '## __انباع عرضك__', LINE, `انباع عرضك **${fmt(l.qty)} ${bmUnit(l.kind)} ${it?.name}** واستلمت **${money(l.price)}** كاش.`, LINE].join('\n'))] })).catch(() => {});
  return true;
}

const commands = [
  new SlashCommandBuilder().setName('تحديد-روم-سوق-سوداء')
    .setDescription('تحديد الروم اللي تنرسل فيه عروض السوق السوداء')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addChannelOption(o => o.setName('الروم').setDescription('روم السوق السوداء').setRequired(true).addChannelTypes(ChannelType.GuildText))
    .toJSON(),
  new SlashCommandBuilder().setName('سوق-سوداء')
    .setDescription('إرسال لوحة السوق السوداء في الروم')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addChannelOption(o => o.setName('الروم').setDescription('الروم اللي ينرسل فيه (اختياري)').addChannelTypes(ChannelType.GuildText))
    .toJSON(),
];

function blackMarketPanel() {
  const embed = card([
    '# __Black Market__', '## __السوق السوداء__', LINE,
    'هنا تتعامل بعيد عن أعين الدولة. بيع بضاعتك باسم **مجهول** وتاجر بدون ما أحد يعرف.',
    LINE,
    `> **شراء ميزة الإخفاء**: ${fmt(STEALTH_PRICE)} ريال، وبعدها أي شراء من السوق السوداء ما يظهر بسجلك ولا أحد يراقبك.`,
    '> **عرض مخدراتي**: انشر مخدراتك للبيع بسعر تحدده.',
    '> **عرض أسلحتي**: انشر أسلحتك للبيع بسعر تحدده.',
    LINE, '__اختر من القائمة بالأسفل__',
  ].join('\n'));
  const menu = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId('cr_bmmenu').setPlaceholder('السوق السوداء')
      .addOptions(
        { label: 'شراء ميزة الإخفاء', value: 'stealth', description: `${fmt(STEALTH_PRICE)} ريال - مشترياتك ما تظهر بسجلك` },
        { label: 'عرض مخدراتي', value: 'drugs', description: 'انشر مخدراتك للبيع بالسوق السوداء' },
        { label: 'عرض أسلحتي', value: 'weapons', description: 'انشر أسلحتك للبيع بالسوق السوداء' },
      ),
  );
  return { embeds: [embed], components: [menu] };
}

async function handleBmMenu(i) {
  const u = i.user.id, g = i.guildId;
  const v = i.values[0];
  const db = load();
  if (v === 'stealth') {
    const gt = gate(db, g, u); if (gt.error) return await fail(i, gt.error), true;
    const r = userRec(db, g, u);
    if (r.stealth) return await fail(i, 'عندك ميزة الإخفاء من قبل.'), true;
    if (gt.acct.balance < STEALTH_PRICE) return await fail(i, `رصيدك البنكي **غير كافي**.\nالسعر: **${money(STEALTH_PRICE)}**\nرصيدك: **${money(gt.acct.balance)}**.`), true;
    charge(db, gt, STEALTH_PRICE, 'مشتريات النشاط الإجرامي');
    r.stealth = true; save(db);
    olog(g, u, 'شراء ميزة الإخفاء', [`**السعر:** ${money(STEALTH_PRICE)}`]);
    return await ok(i, card(['# __Stealth Activated__', '## __تم تفعيل ميزة الإخفاء__', LINE, 'من الحين أي شراء من السوق السوداء **ما يظهر في سجلك** ولا أحد يراقبه.', `رصيدك البنكي: **${money(gt.acct.balance)}**`, LINE].join('\n'))), true;
  }
  const r = userRec(db, g, u);
  return await bmPick(i, r, v === 'drugs' ? 'd' : 'w', g), true;
}

/* ===================== مخزون اللاعبين وجرد المالك ===================== */
// أمر المالك بالخاص: -جرد  => جرد كامل لكل اللاعبين (غير المالك يتجاهله البوت)
const isOwner = async (id) => (await ownerIdList()).has(id);
function bagText(bagObj, defs, unit = '') {
  return defs.filter(x => bagObj?.[x.id]).map(x => `${x.name}: ${fmt(bagObj[x.id])}${unit}`).join(' | ') || 'لا شي';
}
function holdingsLines(db, g, u) {
  const key = `${g}:${u}`;
  const r = db.crime?.users?.[key] || {};
  const acct = db.bank?.accounts?.[key];
  const weapons = Object.entries(r.weapons || {}).map(([id, n]) => `${WEAPONS[id]?.name || id}: ${fmt(n)}`).join(' | ') || 'لا شي';
  const listed = Object.values(db.crime?.market || {}).filter(l => l.status === 'open' && l.g === g && l.seller === u)
    .map(l => `${bmItem(l.kind, l.itemId)?.name || l.itemId} × ${fmt(l.qty)} ${bmUnit(l.kind)} بسعر ${money(l.price)}`);
  return [
    `**موارد الأسلحة:** ${bagText(r.wRes, W_RES)}`,
    `**الأسلحة:** ${weapons}`,
    `**موارد المخدرات:** ${bagText(r.dRes, D_RES)}`,
    `**المخدرات:** ${bagText(r.drugs, DRUGS, ' كيلو')}`,
    `**الطاولات:** أسلحة ${r.weaponTable ? '✅' : '❌'} | مخدرات ${r.drugTable ? '✅' : '❌'} | إخفاء ${r.stealth ? '✅' : '❌'}`,
    listed.length ? `**معروض بالسوق السوداء:** ${listed.join(' ؛ ')}` : '',
    `**البنك:** ${acct ? money(acct.balance) : '-'} | **الكاش:** ${acct ? money(Number(acct.cash) || 0) : '-'}`,
  ].filter(Boolean);
}
async function ownerInventory(message) {
  const db = load();
  const users = Object.entries(db.crime?.users || {}).filter(([, r]) => r.weaponTable || r.drugTable
    || Object.keys(r.wRes || {}).length || Object.keys(r.weapons || {}).length || Object.keys(r.dRes || {}).length || Object.keys(r.drugs || {}).length);
  if (!users.length) return await message.channel.send({ embeds: [card('# __Crime Inventory__\n## __جرد الإجرام__\n' + LINE + '\nما فيه لاعب عنده طاولة أو مخزون حالياً.\n' + LINE)] });
  const totW = {}, totD = {};
  const blocks = users.map(([key, r]) => {
    const [g, u] = key.split(':');
    for (const [id, n] of Object.entries(r.weapons || {})) totW[id] = (totW[id] || 0) + n;
    for (const [id, n] of Object.entries(r.drugs || {})) totD[id] = (totD[id] || 0) + n;
    return [`**${db.ids?.[key]?.name || '-'}** | <@${u}> | \`${u}\``, ...holdingsLines(db, g, u)].join('\n');
  });
  const summary = [
    '# __Crime Inventory__', '## __جرد الإجرام__', LINE,
    `**عدد اللاعبين:** ${fmt(users.length)}`,
    `**إجمالي الأسلحة:** ${Object.entries(totW).map(([id, n]) => `${WEAPONS[id]?.name || id}: ${fmt(n)}`).join(' | ') || 'لا شي'}`,
    `**إجمالي المخدرات:** ${bagText(totD, DRUGS, ' كيلو')}`,
    LINE,
  ].join('\n');
  await message.channel.send({ embeds: [card(summary)] });
  let chunk = [], len = 0;
  const flush = async () => { if (chunk.length) await message.channel.send({ embeds: [card(chunk.join(`\n${LINE}\n`))] }); chunk = []; len = 0; };
  for (const b of blocks) {
    if (len + b.length > 3500) await flush();
    chunk.push(b); len += b.length + LINE.length;
  }
  await flush();
}

/* ===================== رئيس العصابات ===================== */
// -رئيس العصابات (بالخاص): لوحة تحكم بكل المجرمين (اللي عندهم طاولة أسلحة أو مصنع مخدرات).
// هوياتهم مخفية عن الرئيس وتظهر له كـ "مجهول N" (رقم ثابت لكل مجرم).
// صلاحية الرئيس: مالك البوت دائماً، أو من عيّنه المالك بـ -رئيس-تعيين <آيدي>، أو من عنده رتبة GANG_BOSS_ROLE_ID.
// تنظيف الأمر: يشيل رموز الاتجاه المخفية (تجي من كيبورد الجوال) ويوحّد الشرطات والمسافات والأرقام العربية
const normCmd = t => String(t).replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
  .replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660)).replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x06F0))
  .trim().replace(/[\s_\u2010-\u2015\u2212-]+/g, '-');
const BOSS_TRIGGERS = new Set(['-رئيس-العصابات', '-رئيسالعصابات']); // بعد normCmd: المسافة والشرطة السفلية تصير شرطة
const hasTable = r => !!(r.weaponTable || r.drugTable);
const tablesText = r => [r.weaponTable ? 'طاولة أسلحة' : '', r.drugTable ? 'مصنع مخدرات' : ''].filter(Boolean).join(' + ');

async function bossGuildFor(client, u) {
  const db = load(); const c = crimeDb(db);
  const stored = (c.bosses || []).includes(u);
  const owner = await isOwner(u);
  const guilds = [...client.guilds.cache.values()];
  let roleGuild = null;
  const roleIds = String(process.env.GANG_BOSS_ROLE_ID || '').split(',').map(x => x.trim()).filter(Boolean);
  if (roleIds.length) {
    for (const gl of guilds) {
      const m = await gl.members.fetch(u).catch(() => null);
      if (m && roleIds.some(rid => m.roles.cache.has(rid))) { roleGuild = gl; break; }
    }
  }
  if (!stored && !owner && !roleGuild) return null;
  return roleGuild?.id || guildFor(client, u) || (process.env.GUILD_ID && client.guilds.cache.has(process.env.GUILD_ID) ? process.env.GUILD_ID : null) || guilds[0]?.id || null;
}

// كل المجرمين بالسيرفر (ما عدا الرئيس) مع رقمهم المجهول الثابت
function criminals(db, g, exceptId) {
  const c = crimeDb(db); const out = []; out.dirty = false;
  for (const [key, r] of Object.entries(c.users)) {
    const [kg, ku] = key.split(':');
    if (kg !== g || ku === exceptId || !hasTable(r)) continue;
    r.wRes ||= {}; r.weapons ||= {}; r.dRes ||= {}; r.drugs ||= {}; // سجلات قديمة ممكن تنقصها بعض الخانات
    if (!r.alias) { c.aliasSeq ||= {}; c.aliasSeq[g] = (c.aliasSeq[g] || 0) + 1; r.alias = c.aliasSeq[g]; out.dirty = true; }
    out.push({ userId: ku, r, alias: r.alias });
  }
  return out.sort((a, b) => a.alias - b.alias);
}
function findAlias(db, g, alias, exceptId) { return criminals(db, g, exceptId).find(x => x.alias === Number(alias)) || null; }
function aliasOf(db, g, u) { // رقم مجهول لأي لاعب (للردود)
  const c = crimeDb(db); const r = userRec(db, g, u);
  if (!r.alias) { c.aliasSeq ||= {}; c.aliasSeq[g] = (c.aliasSeq[g] || 0) + 1; r.alias = c.aliasSeq[g]; }
  return r.alias;
}

const bossMenuRow = () => new ActionRowBuilder().addComponents(
  new StringSelectMenuBuilder().setCustomId('cr_bossmenu').setPlaceholder('لوحة تحكم رئيس العصابات').addOptions(
    { label: 'عرض المجرمين', value: 'list', description: 'كل من عنده مصنع مخدرات أو طاولة تصنيع (بدون أسماء)' },
    { label: 'إرسال رسالة لمجرم', value: 'msg', description: 'رسالة باسم رئيس العصابات وهو يقدر يرد عليها' },
    { label: 'سحب مخدرات أو أسلحة', value: 'take', description: 'تسحب كمية من مجرم وتنضاف لمخزونك' },
    { label: 'سحب مواد', value: 'takeres', description: 'تسحب مواد تصنيع من مجرم وتنضاف لك' },
    { label: 'توزيع مخدرات على كل المجرمين', value: 'dist', description: 'توزع من مخزونك (لازم تكون صنعتها)' },
    { label: 'قفل سوق المخدرات', value: 'lock', description: 'محد يقدر يشتري ولا يبيع مخدرات' },
    { label: 'فتح سوق المخدرات', value: 'unlock', description: 'يرجع البيع والشراء' },
    { label: 'مخزوني', value: 'mine', description: 'الأسلحة والمخدرات اللي معك' },
  ));
function bossPanelEmbed(n) {
  return card(['# __Gang Boss__', '## __لوحة رئيس العصابات__', LINE,
    'تتحكم بكل المجرمين من هنا. هوياتهم مخفية وتظهر لك كـ **مجهول + رقم**.',
    `> عدد المجرمين الحالي: **${fmt(n)}**`, LINE, '__اختر من القائمة__'].join('\n'));
}
function bossListEmbed(list) {
  if (!list.length) return card(['# __Criminals__', '## __المجرمين__', LINE, 'ما فيه أحد عنده طاولة تصنيع أو مصنع مخدرات حالياً.', LINE].join('\n'));
  let shown = 0, body = '';
  for (const x of list) {
    const line = `**مجهول ${x.alias}** — أسلحة: ${x.r.weaponTable ? '✅' : '❌'} | مخدرات: ${x.r.drugTable ? '✅' : '❌'}\n`;
    if (body.length + line.length > 3600) break;
    body += line; shown++;
  }
  return card(['# __Criminals__', '## __المجرمين__', LINE, `**العدد:** ${fmt(list.length)}`, LINE, body.trimEnd(), shown < list.length ? `\n…و ${fmt(list.length - shown)} آخرين` : '', LINE].filter(Boolean).join('\n'));
}
function bossPicker(list, action, page, title) {
  const PAGE = 25; const pages = Math.max(1, Math.ceil(list.length / PAGE));
  page = Math.min(Math.max(Number(page) || 0, 0), pages - 1);
  const menu = new StringSelectMenuBuilder().setCustomId(`cr_bosspick:${action}`).setPlaceholder('اختر المجرم')
    .addOptions(list.slice(page * PAGE, page * PAGE + PAGE).map(x => ({ label: `مجهول ${x.alias}`, value: String(x.alias), description: tablesText(x.r) })));
  const comps = [new ActionRowBuilder().addComponents(menu)];
  if (pages > 1) comps.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`cr_bosspg:${action}:${page - 1}`).setLabel('السابق').setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
    new ButtonBuilder().setCustomId(`cr_bosspg:${action}:${page + 1}`).setLabel('التالي').setStyle(ButtonStyle.Secondary).setDisabled(page >= pages - 1),
  ));
  return { embeds: [card(['# __Gang Boss__', `## __${title}__`, LINE, `**المجرمين:** ${fmt(list.length)}${pages > 1 ? ` | صفحة ${page + 1}/${pages}` : ''}`, LINE, '__اختر المجرم__'].join('\n'))], components: comps };
}
const bossMsgModal = alias => new ModalBuilder().setCustomId(`cr_bossmsgq:${alias}`).setTitle(`رسالة إلى مجهول ${alias}`).addComponents(
  new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('title').setLabel('عنوان الرسالة').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100)),
  new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('body').setLabel('نص الرسالة').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1500)),
);
const dmSafe = async (client, userId, payload) => { try { const us = await client.users.fetch(userId); await us.send(payload); return true; } catch { return false; } };

async function bossAuth(i, client) {
  if (i.guild) { await i.reply({ content: 'لوحة رئيس العصابات تشتغل **بالخاص** فقط. اكتب -رئيس العصابات للبوت بالخاص.', flags: EPH }); return null; }
  const g = await bossGuildFor(client, i.user.id);
  if (!g) { await fail(i, 'هذي اللوحة لرئيس العصابات فقط.'); return null; }
  return g;
}

async function handleBoss(i, client) {
  const id = i.customId; const u = i.user.id;

  /* ---- ردود المجرم على رئيس العصابات (ما تحتاج صلاحية رئيس) ---- */
  if (i.isButton() && id.startsWith('cr_bossrep:')) {
    const [, g, boss] = id.split(':');
    await i.showModal(new ModalBuilder().setCustomId(`cr_bossrepq:${g}:${boss}`).setTitle('الرد على رئيس العصابات').addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('body').setLabel('ردك').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1500)),
    ));
    return true;
  }
  if (i.isModalSubmit() && id.startsWith('cr_bossrepq:')) {
    const [, g, boss] = id.split(':');
    const text = i.fields.getTextInputValue('body').trim();
    const db = load(); const r = crimeDb(db).users[`${g}:${u}`];
    if (!r || !hasTable(r)) { await fail(i, 'ما تقدر ترد على هالرسالة.'); return true; }
    const alias = aliasOf(db, g, u); save(db);
    const sent = await dmSafe(client, boss, {
      embeds: [card(['# __Reply__', `## __رد من مجهول ${alias}__`, LINE, text, LINE].join('\n'))],
      components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`cr_bossto:${alias}`).setLabel(`رد على مجهول ${alias}`).setStyle(ButtonStyle.Primary))],
    });
    if (!sent) { await fail(i, 'تعذر إيصال ردك لرئيس العصابات.'); return true; }
    olog(g, u, 'رد على رئيس العصابات', [`**الرد:** ${text}`]);
    await ok(i, card(['# __Sent__', '## __تم إرسال ردك__', LINE, 'وصل ردك لرئيس العصابات.', LINE].join('\n')));
    return true;
  }

  /* ---- باقي اللوحة: للرئيس فقط ---- */
  const g = await bossAuth(i, client); if (!g) return true;

  if (i.isButton() && id.startsWith('cr_bossto:')) { // رد الرئيس على مجرم من زر الرد
    const db = load(); const t = findAlias(db, g, id.split(':')[1], u);
    if (!t) { await fail(i, 'هذا المجرم ما عاد عنده طاولة تصنيع.'); return true; }
    await i.showModal(bossMsgModal(t.alias)); return true;
  }
  if (i.isButton() && id.startsWith('cr_bosspg:')) {
    const [, action, page] = id.split(':');
    const db = load(); const list = criminals(db, g, u); if (list.dirty) save(db);
    await i.update(bossPicker(list, action, page, action === 'msg' ? 'إرسال رسالة' : action === 'take' ? 'سحب من مجرم' : 'سحب مواد')); return true;
  }

  if (i.isStringSelectMenu() && id === 'cr_bossmenu') {
    const v = i.values[0];
    const db = load(); const list = criminals(db, g, u); if (list.dirty) save(db);
    if (v === 'lock' || v === 'unlock') {
      const lock = v === 'lock';
      if (drugLocked(db, g) === lock) { await fail(i, `سوق المخدرات ${lock ? 'مقفل' : 'مفتوح'} من قبل.`); return true; }
      setDrugLock(db, g, lock); save(db);
      olog(g, u, `رئيس العصابات: ${lock ? 'قفل' : 'فتح'} سوق المخدرات`, []);
      await ok(i, card(['# __Drug Market__', `## __تم ${lock ? 'قفل' : 'فتح'} سوق المخدرات__`, LINE,
        lock ? 'محد يقدر يشتري ولا يبيع لين تفتحه.' : 'رجع البيع والشراء للكل.', LINE].join('\n')));
      return true;
    }
    if (v === 'list') { await ok(i, bossListEmbed(list)); return true; }
    if (v === 'mine') {
      const r = userRec(db, g, u);
      await ok(i, card(['# __My Stock__', '## __مخزونك__', LINE, ...holdingsLines(db, g, u).slice(0, 4), LINE].join('\n'))); return true;
    }
    if (v === 'msg' || v === 'take' || v === 'takeres') {
      if (!list.length) { await fail(i, 'ما فيه مجرمين حالياً.'); return true; }
      await i.reply({ ...bossPicker(list, v, 0, v === 'msg' ? 'إرسال رسالة' : v === 'take' ? 'سحب من مجرم' : 'سحب مواد'), flags: EPH }); return true;
    }
    if (v === 'dist') {
      if (!list.length) { await fail(i, 'ما فيه مجرمين حالياً.'); return true; }
      const br = userRec(db, g, u);
      await ok(i, card(['# __Distribution__', '## __توزيع مخدرات__', LINE, `بيوصل لكل المجرمين (**${fmt(list.length)}**) نفس الكمية من مخزونك.`, LINE, '__اختر المخدر__'].join('\n')), [
        new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('cr_bossdist').setPlaceholder('اختر المخدر')
          .addOptions(DRUGS.map(d => ({ label: d.name, value: d.id, description: `عندك: ${fmt(br.drugs[d.id] || 0)} كيلو` })))),
      ]);
      return true;
    }
    return true;
  }

  if (i.isStringSelectMenu() && id.startsWith('cr_bosspick:')) {
    const action = id.split(':')[1]; const alias = i.values[0];
    const db = load(); const t = findAlias(db, g, alias, u);
    if (!t) { await fail(i, 'هذا المجرم ما عاد عنده طاولة تصنيع.'); return true; }
    if (action === 'msg') { await i.showModal(bossMsgModal(t.alias)); return true; }
    // سحب: نختار الصنف (ونبين كم عنده)
    const opts = action === 'takeres' ? [
      ...D_RES.map(x => ({ label: x.name, value: `dr:${x.id}`, description: `مواد مخدرات | عنده: ${fmt(t.r.dRes[x.id] || 0)}` })),
      ...W_RES.map(x => ({ label: x.name, value: `wr:${x.id}`, description: `مواد أسلحة | عنده: ${fmt(t.r.wRes[x.id] || 0)}` })),
    ] : [
      ...DRUGS.map(d => ({ label: d.name, value: `d:${d.id}`, description: `مخدرات | عنده: ${fmt(t.r.drugs[d.id] || 0)} كيلو` })),
      ...Object.values(WEAPONS).map(w => ({ label: w.name, value: `w:${w.id}`, description: `أسلحة | عنده: ${fmt(t.r.weapons[w.id] || 0)} قطعة` })),
    ];
    await i.update({ embeds: [card(['# __Gang Boss__', `## __سحب من مجهول ${t.alias}__`, LINE, '__اختر اللي تبي تسحبه__'].join('\n'))], components: [
      new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`cr_bossitem:${t.alias}`).setPlaceholder('اختر الصنف').addOptions(opts)),
    ] });
    return true;
  }
  if (i.isStringSelectMenu() && id.startsWith('cr_bossitem:')) {
    const alias = id.split(':')[1]; const [kind, item] = i.values[0].split(':');
    await i.showModal(qtyModal(`cr_bosstakeq:${alias}:${kind}:${item}`, `سحب من مجهول ${alias}`, 'الكمية')); return true;
  }
  if (i.isStringSelectMenu() && id === 'cr_bossdist') {
    const d = DRUGS.find(x => x.id === i.values[0]);
    if (!d) { await fail(i, 'مخدر غير معروف.'); return true; }
    await i.showModal(qtyModal(`cr_bossdistq:${d.id}`, `توزيع ${d.name}`, 'الكمية لكل مجرم (كيلو)')); return true;
  }

  /* ---- تنفيذ العمليات (نماذج) ---- */
  if (i.isModalSubmit() && id.startsWith('cr_bossmsgq:')) {
    const alias = id.split(':')[1];
    const title = i.fields.getTextInputValue('title').trim(); const body = i.fields.getTextInputValue('body').trim();
    const db = load(); const t = findAlias(db, g, alias, u);
    if (!t) { await fail(i, 'هذا المجرم ما عاد عنده طاولة تصنيع.'); return true; }
    const sent = await dmSafe(client, t.userId, {
      embeds: [card(['# __Gang Boss__', '## __رسالة من رئيس العصابات__', LINE, `**${title}**`, body, LINE].join('\n'))],
      components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`cr_bossrep:${g}:${u}`).setLabel('الرد').setStyle(ButtonStyle.Primary))],
    });
    if (!sent) { await fail(i, `تعذر إرسال الرسالة لـ **مجهول ${t.alias}** (خاصه مقفول).`); return true; }
    olog(g, u, 'رئيس العصابات: رسالة لمجرم', [`**المستلم:** ${whoText(g, t.userId)} (مجهول ${t.alias})`, `**العنوان:** ${title}`, `**النص:** ${body}`]);
    await ok(i, card(['# __Sent__', '## __تم الإرسال__', LINE, `وصلت رسالتك لـ **مجهول ${t.alias}**، وبيقدر يرد عليك.`, LINE].join('\n')));
    return true;
  }

  if (i.isModalSubmit() && id.startsWith('cr_bosstakeq:')) {
    const [, alias, kind, itemId] = id.split(':');
    const q = parseQty(i.fields.getTextInputValue('qty')); if (q.error) { await fail(i, q.error); return true; }
    const bags = { w: ['weapons', WEAPONS[itemId], 'أسلحتك'], d: ['drugs', DRUGS.find(d => d.id === itemId), 'مخدراتك'],
      wr: ['wRes', W_RES.find(x => x.id === itemId), 'موادك'], dr: ['dRes', D_RES.find(x => x.id === itemId), 'موادك'] };
    const [bagKey, item, yours] = bags[kind] || [];
    if (!item) { await fail(i, 'صنف غير معروف.'); return true; }
    const db = load(); const t = findAlias(db, g, alias, u);
    if (!t) { await fail(i, 'هذا المجرم ما عاد عنده طاولة تصنيع.'); return true; }
    const unit = bagKey.endsWith('Res') ? 'وحدة' : bmUnit(kind); const src = t.r[bagKey]; const have = src[item.id] || 0;
    if (have < q.value) { await fail(i, `**مجهول ${t.alias}** ما عنده كمية كافية.\nعنده: **${fmt(have)}** ${unit} من ${item.name}.`); return true; }
    src[item.id] = have - q.value; if (!src[item.id]) delete src[item.id];
    const br = userRec(db, g, u); const dst = br[bagKey];
    dst[item.id] = (dst[item.id] || 0) + q.value;
    save(db);
    const left = src[item.id] || 0;
    const notified = await dmSafe(client, t.userId, { embeds: [card(['# __Gang Boss__', `## __تم سحب ${yours}__`, LINE,
      `تم سحب **${fmt(q.value)} ${unit} ${item.name}** من مخزونك من قبل **رئيس العصابات**.`, `> المتبقي عندك: **${fmt(left)}** ${unit}`, LINE].join('\n'))] });
    olog(g, u, 'رئيس العصابات: سحب من مجرم', [`**من:** ${whoText(g, t.userId)} (مجهول ${t.alias})`, `**الصنف:** ${item.name}`, `**الكمية:** ${fmt(q.value)} ${unit}`]);
    await ok(i, card(['# __Withdrawn__', '## __تم السحب__', LINE, `سحبت **${fmt(q.value)} ${unit} ${item.name}** من **مجهول ${t.alias}** وانضافت لمخزونك.`,
      `> مخزونك من ${item.name}: **${fmt(dst[item.id])}** ${unit}`, notified ? '' : '> (تعذر إشعاره: خاصه مقفول)', LINE].filter(Boolean).join('\n')));
    return true;
  }

  if (i.isModalSubmit() && id.startsWith('cr_bossdistq:')) {
    const drug = DRUGS.find(d => d.id === id.split(':')[1]);
    if (!drug) { await fail(i, 'مخدر غير معروف.'); return true; }
    const q = parseQty(i.fields.getTextInputValue('qty')); if (q.error) { await fail(i, q.error); return true; }
    const db = load(); const list = criminals(db, g, u);
    if (!list.length) { await fail(i, 'ما فيه مجرمين حالياً.'); return true; }
    const total = q.value * list.length;
    const br = userRec(db, g, u); const have = br.drugs[drug.id] || 0;
    if (have < total) { await fail(i, `ما عندك كمية كافية للتوزيع (لازم تصنعها أول).\nالمطلوب: **${fmt(total)}** كيلو (${fmt(q.value)} × ${fmt(list.length)} مجرم)\nعندك: **${fmt(have)}** كيلو من ${drug.name}.`); return true; }
    br.drugs[drug.id] = have - total; if (!br.drugs[drug.id]) delete br.drugs[drug.id];
    for (const x of list) x.r.drugs[drug.id] = (x.r.drugs[drug.id] || 0) + q.value;
    save(db);
    const results = await Promise.all(list.map(x => dmSafe(client, x.userId, { embeds: [card(['# __Gang Boss__', '## __استلام مخدرات__', LINE,
      `استلمت **${fmt(q.value)} كيلو ${drug.name}** من **رئيس العصابات**.`, LINE].join('\n'))] })));
    const failed = results.filter(r => !r).length;
    olog(g, u, 'رئيس العصابات: توزيع مخدرات', [`**المخدر:** ${drug.name}`, `**لكل مجرم:** ${fmt(q.value)} كيلو`, `**عدد المجرمين:** ${fmt(list.length)}`, `**الإجمالي:** ${fmt(total)} كيلو`]);
    await ok(i, card(['# __Distributed__', '## __تم التوزيع__', LINE, `وزّعت **${fmt(q.value)} كيلو ${drug.name}** على **${fmt(list.length)}** مجرم (الإجمالي ${fmt(total)} كيلو).`,
      `> المتبقي عندك: **${fmt(br.drugs[drug.id] || 0)}** كيلو`, failed ? `> تعذر إشعار ${fmt(failed)} منهم (خاصهم مقفول) لكن المخدرات وصلتهم.` : '', LINE].filter(Boolean).join('\n')));
    return true;
  }
  return true;
}

/* ===================== سوق المخدرات بالخاص: -سوق ===================== */
const AUTO_EVERY_MS = 60 * 1000; // كل دقيقة
const AUTO_BATCHES = 10;         // أقصى دفعات بكل مرة
const batchCost = d => Object.entries(d.need).reduce((s, [id, n]) => s + n * D_RES.find(x => x.id === id).price, 0);

const marketMenu = () => new ActionRowBuilder().addComponents(
  new StringSelectMenuBuilder().setCustomId('cr_mk').setPlaceholder('سوق المخدرات').addOptions(
    { label: 'تصنيع مخدرات', value: 'craft', description: 'تصنيع يدوي من موادك' },
    { label: 'تصنيع تلقائي', value: 'auto', description: 'حط مبلغ بالخزنة واختر النوع' },
    { label: 'بيع', value: 'sell', description: 'بيع مخزونك كاش' },
    { label: 'عرض', value: 'bm', description: 'عرض مجهول بالسوق السوداء' },
    { label: 'مخزوني', value: 'inv', description: 'مخزونك من المخدرات' },
    { label: 'توريد للعصابات', value: 'supply', description: 'ترسل من مخزونك لعصابة (مجهول)' },
    { label: 'الكلام مع رئيس العصابات', value: 'boss', description: 'رسالة للرئيس وهو يرد عليك' },
    { label: 'الكلام مع مجهول', value: 'anon', description: 'رسالة بدون أسماء' },
  ));

const textModal = (id, title, label, long = true) => new ModalBuilder().setCustomId(id).setTitle(title).addComponents(
  new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('body').setLabel(label)
    .setStyle(long ? TextInputStyle.Paragraph : TextInputStyle.Short).setRequired(true).setMaxLength(long ? 1000 : 15)));
const box = (en, ar, ...lines) => card([`# __${en}__`, `## __${ar}__`, LINE, ...lines, LINE].join('\n'));

function vaultView(r) {
  const v = r.vault || { money: 0 };
  const d = DRUGS.find(x => x.id === v.drug);
  return {
    embeds: [box('Drug Vault', 'خزنة المخدرات', `> الرصيد: **${money(v.money)}**`, `> النوع: **${d ? d.name : 'متوقف'}**`,
      `كل دقيقة يصنع لين ${AUTO_BATCHES} دفعات ويخصم سعر المواد من الخزنة.`)],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('cr_mkvdep').setLabel('إيداع بالخزنة').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('cr_mkvout').setLabel('سحب وإيقاف').setStyle(ButtonStyle.Secondary)),
    pickMenu('cr_mkvtype', 'اختر النوع اللي يتصنع', DRUGS, x => `تكلفة الدفعة ${fmt(batchCost(x))} | تطلع ${x.yield} كيلو`)],
  };
}

function runAuto() {
  const db = load(); const users = crimeDb(db).users; const done = [];
  for (const [key, r] of Object.entries(users)) {
    const v = r.vault; const d = v && DRUGS.find(x => x.id === v.drug);
    if (!d || !r.drugTable) continue;
    const [g, u] = key.split(':');
    if (drugLocked(db, g)) continue; // السوق مقفل: ما يشتري مواد
    const cost = batchCost(d); const n = Math.min(AUTO_BATCHES, Math.floor(v.money / cost));
    if (n > 0) { v.money -= n * cost; r.drugs ||= {}; r.drugs[d.id] = (r.drugs[d.id] || 0) + n * d.yield; }
    if (v.money < cost) { delete v.drug; done.push({ u, d, left: v.money, held: r.drugs?.[d.id] || 0 }); }
  }
  save(db);
  for (const x of done) if (clientRef) dmSafe(clientRef, x.u, { embeds: [box('Auto Craft', 'خلص رصيد الخزنة',
    `وقف تصنيع **${x.d.name}**. مخزونك منه: **${fmt(x.held)}** كيلو.`, `الباقي بالخزنة: **${money(x.left)}**`)] });
}
function start(client) {
  clientRef = client;
  setInterval(() => { try { runAuto(); } catch (e) { console.error('التصنيع التلقائي:', e.message); } }, AUTO_EVERY_MS);
}

async function handleMarket(i, client, g, u) {
  const id = i.customId; const db = load(); const r = userRec(db, g, u);
  const no = async t => { await fail(i, t); return true; };
  const show = async x => { await i.showModal(x); return true; };
  const reply = async x => { await i.reply({ ...x, flags: EPH }); return true; };
  const locked = () => drugLocked(db, g);

  if (id === 'cr_mk') {
    const v = i.values[0];
    if (v === 'inv') return reply({ embeds: [drugInv(r)] });
    if (v === 'boss') {
      if (!hasTable(r)) return no('لازم يكون عندك طاولة تصنيع عشان تكلم الرئيس.');
      return show(textModal('cr_mkbossq', 'رئيس العصابات', 'رسالتك'));
    }
    if (v === 'anon') {
      if (!hasTable(r)) return no('لازم يكون عندك طاولة تصنيع عشان يقدر يرد عليك.');
      const list = criminals(db, g, u); if (list.dirty) save(db);
      if (!list.length) return no('ما فيه أحد تكلمه حالياً.');
      return reply({ embeds: [box('Anonymous', 'اختر مجهول', 'اسمك ما يطلع له.')], components: [pickMenu('cr_mkanon', 'اختر مجهول',
        list.slice(-25).map(x => ({ id: String(x.alias), name: `مجهول ${x.alias}` })), () => 'إرسال رسالة')] });
    }
    if (v === 'bm') { if (!r.drugTable) return no('ما عندك طاولة مخدرات.'); await bmPick(i, r, 'd', g); return true; }
    if (v === 'craft' || v === 'auto') {
      if (!r.drugTable) return no('لازم تشتري طاولة المخدرات أول. اكتب -اجرام.');
      if (v === 'auto') return reply(vaultView(r));
      return reply({ embeds: [box('Craft', 'تصنيع مخدرات', 'اختر النوع (لازم عندك المواد).')], components: [pickMenu('cr_dcraft', 'اختر النوع', DRUGS, d => `الدفعة تطلع ${d.yield} كيلو`)] });
    }
    if (v === 'sell' || v === 'supply') {
      if (locked()) return no(DRUG_LOCK_MSG);
      const owned = DRUGS.filter(d => r.drugs[d.id]);
      if (!owned.length) return no('ما عندك مخزون.');
      return reply({ embeds: [box(v === 'sell' ? 'Sell' : 'Supply', v === 'sell' ? 'بيع المخزون' : 'توريد للعصابات', 'اختر النوع.')],
        components: [pickMenu(v === 'sell' ? 'cr_dsell' : 'cr_mksup', 'اختر النوع', owned, d => `عندك ${fmt(r.drugs[d.id])} كيلو`)] });
    }
    return true;
  }

  /* ---- الخزنة ---- */
  if (id === 'cr_mkvdep') return show(textModal('cr_mkvdepq', 'إيداع بالخزنة', 'المبلغ (من الكاش، والباقي من البنك)', false));
  if (id === 'cr_mkvout') {
    const gt = gate(db, g, u); if (gt.error) return no(gt.error);
    const amt = r.vault?.money || 0;
    gt.acct.cash = (Number(gt.acct.cash) || 0) + amt; r.vault = { money: 0 }; save(db);
    return reply({ embeds: [box('Drug Vault', 'تم الإيقاف', `رجع لكاشك **${money(amt)}**.`)] });
  }
  if (id === 'cr_mkvdepq') {
    const gt = gate(db, g, u); if (gt.error) return no(gt.error);
    if (!r.drugTable) return no('ما عندك طاولة مخدرات.');
    const q = parseQty(i.fields.getTextInputValue('body')); if (q.error) return no(q.error);
    const cash = Number(gt.acct.cash) || 0;
    if (cash + gt.acct.balance < q.value) return no('كاشك ورصيدك **ما يكفون**.');
    const fromCash = Math.min(cash, q.value);
    gt.acct.cash = cash - fromCash;
    if (q.value > fromCash) charge(db, gt, q.value - fromCash, 'إيداع خزنة المخدرات');
    r.vault ||= { money: 0 }; r.vault.money += q.value; save(db);
    olog(g, u, 'إيداع خزنة المخدرات', [`**المبلغ:** ${money(q.value)}`]);
    return reply(vaultView(r));
  }
  if (id === 'cr_mkvtype') {
    if (locked()) return no(DRUG_LOCK_MSG);
    const d = DRUGS.find(x => x.id === i.values[0]);
    if (!d || !r.drugTable) return no('ما تقدر تشغل التصنيع.');
    if ((r.vault?.money || 0) < batchCost(d)) return no(`رصيد الخزنة ما يكفي لدفعة (${money(batchCost(d))}). أودع أول.`);
    r.vault.drug = d.id; save(db);
    olog(g, u, 'تشغيل تصنيع تلقائي', [`**النوع:** ${d.name}`, `**الخزنة:** ${money(r.vault.money)}`]);
    return reply({ embeds: [box('Auto Craft', 'اشتغل التصنيع', `يصنع **${d.name}** تلقائياً لين يخلص رصيد الخزنة.`)] });
  }

  /* ---- التوريد ---- */
  if (id === 'cr_mksup') {
    if (locked()) return no(DRUG_LOCK_MSG);
    const list = criminals(db, g, u); if (list.dirty) save(db);
    if (!list.length) return no('ما فيه عصابات حالياً.');
    return reply({ embeds: [box('Supply', 'اختر العصابة', 'اختر المستلم.')], components: [pickMenu(`cr_mksupto:${i.values[0]}`, 'اختر المستلم',
      list.slice(-25).map(x => ({ id: String(x.alias), name: `مجهول ${x.alias}` })), () => 'توريد له')] });
  }
  if (id.startsWith('cr_mksupto:')) return show(qtyModal(`cr_mksupq:${id.split(':')[1]}:${i.values[0]}`, 'توريد', 'الكمية (كيلو)'));
  if (id.startsWith('cr_mksupq:')) {
    if (locked()) return no(DRUG_LOCK_MSG);
    const [, drugId, alias] = id.split(':');
    const d = DRUGS.find(x => x.id === drugId); const t = findAlias(db, g, alias, u);
    if (!d || !t) return no('المستلم أو الصنف غير موجود.');
    const q = parseQty(i.fields.getTextInputValue('qty')); if (q.error) return no(q.error);
    const mine = userRec(db, g, u); const have = mine.drugs[d.id] || 0;
    if (have < q.value) return no(`ما عندك الكمية. عندك **${fmt(have)}** كيلو.`);
    const his = userRec(db, g, t.userId);
    mine.drugs[d.id] = have - q.value; if (!mine.drugs[d.id]) delete mine.drugs[d.id];
    his.drugs[d.id] = (his.drugs[d.id] || 0) + q.value; save(db);
    dmSafe(client, t.userId, { embeds: [box('Supply', 'وصلك توريد', `استلمت **${fmt(q.value)} كيلو ${d.name}**.`)] });
    olog(g, u, 'توريد', [`**المستلم:** ${whoText(g, t.userId)}`, `**الصنف:** ${d.name}`, `**الكمية:** ${fmt(q.value)} كيلو`]);
    return reply({ embeds: [box('Supply', 'تم التوريد', `ورّدت **${fmt(q.value)} كيلو ${d.name}** لـ **مجهول ${t.alias}**.`)] });
  }

  /* ---- الرسائل ---- */
  if (id === 'cr_mkbossq') {
    if (!hasTable(r)) return no('لازم يكون عندك طاولة تصنيع.');
    const text = i.fields.getTextInputValue('body').trim();
    const alias = aliasOf(db, g, u); save(db);
    let bosses = (crimeDb(db).bosses || []).filter(x => x !== u);
    if (!bosses.length) bosses = [...await ownerIdList()].filter(x => x !== u && !NO_CRIME_LOG.has(x));
    await i.deferReply({ flags: EPH });
    const sent = await Promise.all(bosses.map(b => dmSafe(client, b, {
      embeds: [box('Message', `رسالة من مجهول ${alias}`, text)],
      components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`cr_bossto:${alias}`).setLabel(`رد على مجهول ${alias}`).setStyle(ButtonStyle.Primary))],
    })));
    olog(g, u, 'رسالة لرئيس العصابات', [`**النص:** ${text}`]);
    await i.editReply({ embeds: [sent.some(Boolean) ? box('Sent', 'تم الإرسال', 'وصلت رسالتك لرئيس العصابات.') : errEmbed('ما قدرنا نوصلها للرئيس حالياً.')] });
    return true;
  }
  if (id === 'cr_mkanon') return show(textModal(`cr_mkmsgq:${i.values[0]}`, `رسالة إلى مجهول ${i.values[0]}`, 'رسالتك'));
  if (id.startsWith('cr_mkrep:')) return show(textModal(`cr_mkmsgq:${id.split(':')[1]}`, 'رد', 'ردك'));
  if (id.startsWith('cr_mkmsgq:')) {
    const t = findAlias(db, g, id.split(':')[1], u);
    if (!t) return no('هذا المجهول ما عاد موجود.');
    const text = i.fields.getTextInputValue('body').trim();
    const alias = aliasOf(db, g, u); save(db);
    await i.deferReply({ flags: EPH });
    const sent = await dmSafe(client, t.userId, {
      embeds: [box('Anonymous', `رسالة من مجهول ${alias}`, text)],
      components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`cr_mkrep:${alias}`).setLabel('الرد').setStyle(ButtonStyle.Primary))],
    });
    olog(g, u, 'رسالة مجهولة', [`**المستلم:** ${whoText(g, t.userId)}`, `**النص:** ${text}`]);
    await i.editReply({ embeds: [sent ? box('Sent', 'تم الإرسال', `وصلت رسالتك لـ **مجهول ${t.alias}**.`) : errEmbed('خاصه مقفول.')] });
    return true;
  }
  return true;
}

const TRIGGERS = new Set(['-اجرام', '-إجرام', '-الاجرام', '-الإجرام']);
const OWNER_TRIGGERS = new Set(['-جرد', '-جرد-اجرام', '-جرد-الاجرام']);

async function onMessage(message, client) {
  clientRef = client || message.client;
  if (message.author.bot || message.guild) return false;
  const text = message.content.trim().replace(/[\u064B-\u065F\u0640]/g, '');
  if (OWNER_TRIGGERS.has(text)) { // جرد المالك: غير المالك يتجاهل تماماً
    if (!(await isOwner(message.author.id))) return false;
    await ownerInventory(message);
    return true;
  }
  /* ---- رئيس العصابات ---- */
  const ntext = normCmd(text);
  const bm = ntext.match(/^-?(?:رئيس-(تعيين|تعين|حذف|ازالة|ازاله|إزالة)|(تعيين|تعين|حذف|ازالة|ازاله|إزالة)-رئيس)-?(?:<@!?)?(\d{15,22})>?$/); // أوامر المالك لتعيين الرؤساء (يقبل كل الصيغ)
  if (bm || ntext === '-رؤساء-العصابات' || ntext === 'رؤساء-العصابات') {
    if (!(await isOwner(message.author.id))) return false;
    const db = load(); const c = crimeDb(db); c.bosses ||= [];
    if (bm) {
      const target = bm[3]; const assign = /^تعي+ن$/.test(bm[1] || bm[2]);
      if (assign) { if (!c.bosses.includes(target)) c.bosses.push(target); } else c.bosses = c.bosses.filter(x => x !== target);
      save(db);
      await message.channel.send({ embeds: [note(assign ? `تم تعيين <@${target}> رئيس عصابات.` : `تم سحب صلاحية رئيس العصابات من <@${target}>.`)] });
    } else {
      await message.channel.send({ embeds: [note(c.bosses.length ? `**رؤساء العصابات:**\n${c.bosses.map(x => `<@${x}> | \`${x}\``).join('\n')}` : 'ما فيه رؤساء معيّنين (المالك دائماً عنده الصلاحية).')] });
    }
    return true;
  }
  if (BOSS_TRIGGERS.has(ntext)) {
    const bg = await bossGuildFor(client, message.author.id);
    if (!bg) { await message.channel.send({ embeds: [errEmbed('هذا الأمر لرئيس العصابات فقط.')] }); return true; }
    const db = load(); const list = criminals(db, bg, message.author.id); if (list.dirty) save(db);
    await message.channel.send({ embeds: [bossPanelEmbed(list.length)], components: [bossMenuRow()] });
    return true;
  }
  const isMarket = text === '-سوق';
  if (!isMarket && !TRIGGERS.has(text)) return false;
  const g = guildFor(client, message.author.id);
  if (!g) {
    await message.channel.send({ embeds: [errEmbed('لازم تكون عندك **هوية مقبولة** و**حساب بنكي** بالسيرفر عشان تدخل نظام الإجرام.')] });
    return true;
  }
  if (isMarket) {
    await message.channel.send({ embeds: [card(['# __Drug Market__', '## __سوق المخدرات__', LINE, '__اختر من القائمة__', LINE].join('\n'))], components: [marketMenu()] });
    return true;
  }
  const name = message.author.globalName || message.author.username;
  await message.channel.send({ embeds: [welcomeEmbed(name)], components: [mainMenu()] });
  return true;
}

const ok = (i, embed, comps = []) => i.reply({ embeds: [embed], components: comps, flags: EPH });
const fail = (i, text) => i.reply({ embeds: [errEmbed(text)], flags: EPH });

async function handle(i, client) {
  clientRef = client || i.client;
  if (i.isChatInputCommand()) {
    if (!['تحديد-روم-سوق-سوداء', 'سوق-سوداء'].includes(i.commandName)) return false;
    if (!i.guild) { await i.reply({ content: 'الأمر داخل السيرفر فقط.', flags: EPH }); return true; }
    if (i.commandName === 'سوق-سوداء') {
      const target = i.options.getChannel('الروم') || i.channel;
      try { await target.send(blackMarketPanel()); }
      catch { await i.reply({ embeds: [errEmbed('تعذر الإرسال. تأكد إن البوت يقدر يرسل في الروم.')], flags: EPH }); return true; }
      await i.reply({ embeds: [card(`# __Black Market__\n## __تم الإرسال__\n${LINE}\nنُشرت لوحة السوق السوداء في ${target}.\n${LINE}`)], flags: EPH });
      return true;
    }
    const ch = i.options.getChannel('الروم');
    const db = load(); const c = crimeDb(db);
    c.settings ||= {}; c.settings[i.guild.id] = { ...c.settings[i.guild.id], bmChannel: ch.id }; save(db);
    await i.reply({ embeds: [card(`# __Black Market__\n## __تم تحديد الروم__\n${LINE}\nعروض السوق السوداء بتنرسل في ${ch}.\n${LINE}`)], flags: EPH });
    return true;
  }
  const id = i.customId;
  if (!id || !id.startsWith('cr_')) return false;
  if (id.startsWith('cr_boss')) return await handleBoss(i, client);
  if (i.isButton() && (id.startsWith('cr_bmbuy:') || id.startsWith('cr_bmcancel:'))) return await handleBm(i, client);
  if (i.guild && !id.startsWith('cr_bm')) { await i.reply({ content: 'نظام الإجرام يشتغل **بالخاص** فقط. اكتب -اجرام للبوت بالخاص.', flags: 64 }); return true; }
  const u = i.user.id;
  let g;
  if (i.guild) { // لوحة السوق السوداء داخل السيرفر
    const db0 = load();
    const ready = db0.ids?.[`${i.guildId}:${u}`]?.status === 'accepted' && db0.bank?.accounts?.[`${i.guildId}:${u}`];
    g = ready ? i.guildId : null;
  } else g = guildFor(client, u);
  if (!g) { await fail(i, 'لازم تكون عندك **هوية مقبولة** و**حساب بنكي** بالسيرفر.'); return true; }
  if (i.isStringSelectMenu() && id === 'cr_bmmenu') return await handleBmMenu(i);
  if (id.startsWith('cr_mk')) return await handleMarket(i, client, g, u);

  /* ---- تأكيد الدفع (كاش / فيزا) لشراء الموارد ---- */
  if (i.isButton() && id.startsWith('cr_pay:')) {
    const [, k, rid, q, method] = id.split(':');
    const res = opBuyRes(g, u, k, rid, q, method === 'cash' ? 'cash' : 'visa');
    if (res.error) return await i.update({ embeds: [errEmbed(res.error)], components: [] }), true;
    return await i.update({ embeds: [card(['# __Purchase Complete__', '## __تم الشراء__', LINE,
      `اشتريت **${fmt(res.qty)} ${res.res.name}** بمبلغ **${money(res.total)}** (${res.cashPay ? 'كاش' : 'فيزا'}).`,
      `عندك الحين: **${fmt(res.held)}**`,
      res.cashPay ? `كاشك: **${money(res.cash)}**` : `رصيدك البنكي: **${money(res.balance)}**`, LINE].join('\n'))], components: [] }), true;
  }

  /* ---- القائمة الرئيسية ---- */
  if (i.isStringSelectMenu() && id === 'cr_main') {
    const v = i.values[0];
    if (v === 'city') return await i.showModal(new ModalBuilder().setCustomId('cr_cityq').setTitle('رسالة إلى المدينة').addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('msg').setLabel('نص الرسالة').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1500)),
    )), true;
    const db = load(); const r = userRec(db, g, u);
    if (v === 'buy_w' || v === 'buy_d') {
      const res = opBuyTable(g, u, v === 'buy_w' ? 'w' : 'd');
      if (res.error) return await fail(i, res.error), true;
      await ok(i, card([`# __Purchase Complete__`, '## __تمت عملية الشراء__', LINE,
        `تم شراء **${v === 'buy_w' ? 'طاولة تصنيع الأسلحة' : 'طاولة تصنيع المخدرات'}** بمبلغ **${money(res.price)}**.`,
        `رصيدك البنكي الحالي: **${money(res.balance)}**`, LINE,
        v === 'buy_w' ? 'افتح **طاولتي** من القائمة الرئيسية.' : 'افتح **طاولة المخدرات** من القائمة الرئيسية.'].join('\n')));
      return true;
    }
    if (v === 'my_w') {
      if (!r.weaponTable) return await fail(i, 'ما عندك طاولة أسلحة. اشترها أول من القائمة الرئيسية.'), true;
      await ok(i, card(['# __My Table__', '## __طاولة الأسلحة__', LINE,
        `> **pistol**: الدفعة = ${needText(WEAPONS.pistol.need, W_RES)} وتطلع ${WEAPONS.pistol.yield} قطع`,
        `> سعر بيع القطعة: ${fmt(WEAPONS.pistol.sell)} ريال`, LINE, '__اختر من القائمة__'].join('\n')), [weaponMenu()]);
      return true;
    }
    if (v === 'my_d') {
      if (!r.drugTable) return await fail(i, 'ما عندك طاولة مخدرات. اشترها أول من القائمة الرئيسية.'), true;
      await ok(i, card(['# __Drug Table__', '## __طاولة المخدرات__', LINE, drugsInfo(), LINE, '__اختر من القائمة__'].join('\n')), [drugMenu()]);
      return true;
    }
    return true;
  }

  /* ---- قائمة طاولة الأسلحة ---- */
  if (i.isStringSelectMenu() && id === 'cr_wt') {
    const v = i.values[0];
    const db = load(); const r = userRec(db, g, u);
    if (!r.weaponTable) return await fail(i, 'ما عندك طاولة أسلحة.'), true;
    if (v === 'res') return await ok(i, resView('Weapon Resources', r.wRes, W_RES)), true;
    if (v === 'inv') return await ok(i, weaponInv(r)), true;
    if (v === 'buy') return await ok(i, card('# __Buy Resources__\n## __شراء موارد التصنيع__\n' + LINE + '\n' + W_RES.map(x => `> **${x.name}**: ${fmt(x.price)} ريال للوحدة`).join('\n')),
      [pickMenu('cr_wres', 'اختر المورد', W_RES, x => `${fmt(x.price)} ريال للوحدة`)]), true;
    if (v === 'craft') return await i.showModal(qtyModal('cr_wcraftq', 'تصنيع pistol', 'عدد الدفعات', '1')), true;
    if (v === 'bm') return await bmPick(i, r, 'w'), true;
    if (v === 'sell') return await i.showModal(qtyModal('cr_wsellq', 'بيع pistol', 'عدد القطع', '1')), true;
    if (v === 'give') return await i.showModal(new ModalBuilder().setCustomId('cr_wgiveq').setTitle('إعطاء سلاح').addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('target').setLabel('آيدي اللاعب أو اسمه').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(60)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('qty').setLabel('عدد القطع').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(15).setValue('1')),
    )), true;
    return true;
  }

  /* ---- قائمة طاولة المخدرات ---- */
  if (i.isStringSelectMenu() && id === 'cr_dt') {
    const v = i.values[0];
    const db = load(); const r = userRec(db, g, u);
    if (!r.drugTable) return await fail(i, 'ما عندك طاولة مخدرات.'), true;
    if ((v === 'sell' || v === 'buy') && drugLocked(db, g)) return await fail(i, DRUG_LOCK_MSG), true;
    if (v === 'res') return await ok(i, resView('Drug Resources', r.dRes, D_RES)), true;
    if (v === 'inv') return await ok(i, drugInv(r)), true;
    if (v === 'buy') return await ok(i, card('# __Buy Materials__\n## __شراء المواد__\n' + LINE + '\n' + D_RES.map(x => `> **${x.name}**: ${fmt(x.price)} ريال للوحدة`).join('\n')),
      [pickMenu('cr_dres', 'اختر المادة', D_RES, x => `${fmt(x.price)} ريال للوحدة`)]), true;
    if (v === 'craft') return await ok(i, card('# __Craft__\n## __تصنيع المواد__\n' + LINE + '\n' + DRUGS.map(d => `> **${d.name}** (${d.danger}) | الدفعة: ${needText(d.need, D_RES)} = ${d.yield} كيلو | البيع ${fmt(d.sell)}`).join('\n')),
      [pickMenu('cr_dcraft', 'اختر النوع', DRUGS, d => `${d.danger} | الدفعة تطلع ${d.yield} كيلو`)]), true;
    if (v === 'bm') return await bmPick(i, r, 'd', g), true;
    if (v === 'sell') {
      const owned = DRUGS.filter(d => r.drugs[d.id]);
      if (!owned.length) return await fail(i, 'ما عندك مخزون تبيعه.'), true;
      return await ok(i, card('# __Sell__\n## __بيع المخزون__\n' + LINE + '\n' + owned.map(d => `> **${d.name}**: عندك ${fmt(r.drugs[d.id])} كيلو | ${fmt(d.sell)} للكيلو`).join('\n')),
        [pickMenu('cr_dsell', 'اختر النوع', owned, d => `عندك ${fmt(r.drugs[d.id])} كيلو | ${fmt(d.sell)} للكيلو`)]), true;
    }
    return true;
  }

  if (i.isStringSelectMenu() && id === 'cr_bmpick') {
    const [kind, item] = i.values[0].split(':');
    return await i.showModal(new ModalBuilder().setCustomId(`cr_bmq:${kind}:${item}`).setTitle(`عرض ${bmItem(kind, item)?.name || ''}`).addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('qty').setLabel(`الكمية (${bmUnit(kind)})`).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(15)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('price').setLabel('السعر الإجمالي للعرض').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(15).setPlaceholder('مثال: 500000')),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('desc').setLabel('وصف (اختياري)').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(300).setPlaceholder('اكتب وصف للعرض لو تبي')),
    )), true;
  }

  /* ---- اختيارات تفتح مودال الكمية ---- */
  if (i.isStringSelectMenu() && (id === 'cr_dres' || id === 'cr_dsell') && drugLocked(load(), g)) return await fail(i, DRUG_LOCK_MSG), true;
  if (i.isStringSelectMenu() && id === 'cr_wres') return await i.showModal(qtyModal(`cr_wresq:${i.values[0]}`, `شراء ${resName(W_RES, i.values[0])}`, 'الكمية', '100')), true;
  if (i.isStringSelectMenu() && id === 'cr_dres') return await i.showModal(qtyModal(`cr_dresq:${i.values[0]}`, `شراء ${resName(D_RES, i.values[0])}`, 'الكمية', '10')), true;
  if (i.isStringSelectMenu() && id === 'cr_dcraft') return await i.showModal(qtyModal(`cr_dcraftq:${i.values[0]}`, `تصنيع ${DRUGS.find(d => d.id === i.values[0])?.name}`, 'عدد الدفعات', '1')), true;
  if (i.isStringSelectMenu() && id === 'cr_dsell') return await i.showModal(qtyModal(`cr_dsellq:${i.values[0]}`, `بيع ${DRUGS.find(d => d.id === i.values[0])?.name}`, 'عدد الكيلوات', '1')), true;

  /* ---- نتائج المودالات ---- */
  if (i.isModalSubmit()) {
    if (id === 'cr_cityq') {
      const text = i.fields.getTextInputValue('msg').trim();
      await i.deferReply({ flags: EPH });
      try {
        const ch = await client.channels.fetch(CITY_CHANNEL);
        await ch.send({
          content: `<@&${CITY_ROLE}>`,
          embeds: [card(['# __City Message__', '## __رسالة إلى المدينة__', LINE, text, LINE].join('\n'))],
          allowedMentions: { roles: [CITY_ROLE] },
        });
        olog(g, u, 'رسالة إلى المدينة', [`**النص:** ${text.slice(0, 900)}`]);
      } catch (e) {
        console.error('رسالة المدينة:', e.message);
        return await i.editReply({ embeds: [errEmbed('تعذر إرسال الرسالة. تأكد إن البوت يشوف الروم ويقدر يرسل فيه ويمنشن الرتبة.')] }), true;
      }
      return await i.editReply({ embeds: [card('# __Sent__\n## __تم الإرسال__\n' + LINE + '\nوصلت رسالتك إلى المدينة.\n' + LINE)] }), true;
    }
    if (id.startsWith('cr_bmq:')) {
      const [, kind, item] = id.split(':');
      await i.deferReply({ flags: EPH });
      const res = await bmList(i, client, g, u, kind, item, i.fields.getTextInputValue('qty'), i.fields.getTextInputValue('price'), i.fields.getTextInputValue('desc'));
      if (res.error) return await i.editReply({ embeds: [errEmbed(res.error)] }), true;
      return await i.editReply({ embeds: [card(['# __Listed__', '## __تم نشر العرض__', LINE, `نُشر عرضك بالسوق السوداء باسم **مجهول**.`, `الكمية: **${fmt(res.l.qty)} ${bmUnit(kind)}** | السعر: **${money(res.l.price)}**`, 'البضاعة محجوزة لين ينباع العرض أو تسحبه.', LINE].join('\n'))] }), true;
    }
    const [kind, arg] = id.split(':');
    const qty = i.fields.getTextInputValue('qty');
    if (kind === 'cr_wresq' || kind === 'cr_dresq') {
      const k = kind === 'cr_wresq' ? 'w' : 'd';
      const qt = opBuyRes(g, u, k, arg, qty, 'quote');
      if (qt.error) return await fail(i, qt.error), true;
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`cr_pay:${k}:${arg}:${qt.qty}:cash`).setLabel('دفع كاش').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`cr_pay:${k}:${arg}:${qt.qty}:visa`).setLabel('دفع فيزا').setStyle(ButtonStyle.Primary),
      );
      return await ok(i, card(['# __Payment__', '## __طريقة الدفع__', LINE,
        `**${fmt(qt.qty)} ${qt.res.name}** | الإجمالي: **${money(qt.total)}**`,
        `> كاشك: **${money(qt.cash)}**`, `> رصيد الفيزا (البنك): **${money(qt.balance)}**`, LINE, '__اختر طريقة الدفع__'].join('\n')), [row]), true;
    }
    if (kind === 'cr_wcraftq') {
      const res = opCraftWeapon(g, u, qty);
      if (res.error) return await fail(i, res.error), true;
      return await ok(i, card(['# __Crafted__', '## __تم التصنيع__', LINE,
        `صنعت **${fmt(res.batches)} دفعة** من مواردك وطلع لك **${fmt(res.made)} ${res.w.name}**.`,
        `مخزونك من ${res.w.name}: **${fmt(res.held)}**`, LINE].join('\n'))), true;
    }
    if (kind === 'cr_dcraftq') {
      const res = opCraftDrug(g, u, arg, qty);
      if (res.error) return await fail(i, res.error), true;
      return await ok(i, card(['# __Crafted__', '## __تم التصنيع__', LINE,
        `صنعت **${fmt(res.batches)} دفعة** من مواردك وطلع لك **${fmt(res.made)} كيلو ${res.d.name}**.`,
        `مخزونك من ${res.d.name}: **${fmt(res.held)} كيلو**`, LINE].join('\n'))), true;
    }
    if (kind === 'cr_wsellq' || kind === 'cr_dsellq') {
      const res = opSell(g, u, kind === 'cr_wsellq' ? 'w' : 'd', kind === 'cr_wsellq' ? 'pistol' : arg, qty);
      if (res.error) return await fail(i, res.error), true;
      return await ok(i, card(['# __Sold__', '## __تمت عملية البيع__', LINE,
        res.cash ? `بعت **${fmt(res.qty)} كيلو ${res.item.name}** واستلمت **${money(res.total)}** كاش.` : `بعت **${fmt(res.qty)} ${res.item.name}** وانودع لبنكك **${money(res.total)}**.`,
        res.cash ? 'الفلوس انضافت لكاشك، أودعها بالبنك من خيار **إيداع**.' : `رصيدك البنكي: **${money(res.balance)}**`, LINE].join('\n'))), true;
    }
    if (kind === 'cr_wgiveq') {
      await i.deferReply({ flags: EPH });
      const res = await opGiveWeapon(client, g, u, i.fields.getTextInputValue('target'), qty);
      if (res.error) return await i.editReply({ embeds: [errEmbed(res.error)] }), true;
      await i.editReply({ embeds: [card(['# __Given__', '## __تم الإعطاء__', LINE,
        `أعطيت ${res.member} عدد **${fmt(res.qty)} ${WEAPONS.pistol.name}**.`, LINE].join('\n'))] });
      res.member.user.send({ embeds: [card(['# __Weapon Received__', LINE,
        `استلمت **${fmt(res.qty)} ${WEAPONS.pistol.name}** من **${i.user.globalName || i.user.username}**.`, LINE].join('\n'))] }).catch(() => {});
      return true;
    }
  }
  return false;
}

// إعطاء مخدرات من مالك البوت (لوحة -drft): تنضاف لمخزون اللاعب ويوصله إشعار
async function ownerGiveDrug(client, g, uid, drugId, qtyText) {
  const drug = DRUGS.find(d => d.id === drugId);
  if (!drug) return { error: 'مخدر غير معروف.' };
  const q = parseQty(qtyText); if (q.error) return q;
  const db = load(); const r = userRec(db, g, uid);
  r.drugs[drug.id] = (r.drugs[drug.id] || 0) + q.value;
  save(db);
  const notified = await dmSafe(client, uid, { embeds: [card(['# __Delivery__', '## __استلام مخدرات__', LINE,
    `استلمت **${fmt(q.value)} كيلو ${drug.name}** من **الإدارة**.`, `> مخزونك من ${drug.name}: **${fmt(r.drugs[drug.id])}** كيلو`, LINE].join('\n'))] });
  return { drug, qty: q.value, total: r.drugs[drug.id], notified };
}

module.exports = { start, runAuto, handle, onMessage, commands, WEAPONS, DRUGS, ownerGiveDrug, D_RES, opCraftDrug, opBuyRes, opSell, opCraftWeapon, opBuyTable, W_RES, opGiveWeapon };

// خزنة التصنيع التلقائي من الموقع (نفس منطق أزرار البوت)
module.exports.webVault = (g, u, action, value) => {
  const db = load(); const gt = gate(db, g, u); if (gt.error) return gt;
  const r = userRec(db, g, u);
  if (!r.drugTable) return { error: 'ما عندك طاولة مخدرات.' };
  if (action === 'out') {
    const amt = r.vault?.money || 0;
    gt.acct.cash = (Number(gt.acct.cash) || 0) + amt; r.vault = { money: 0 }; save(db);
    return { msg: `وقف التصنيع ورجع لكاشك ${fmt(amt)}.` };
  }
  if (action === 'dep') {
    const q = parseQty(value); if (q.error) return q;
    const cash = Number(gt.acct.cash) || 0;
    if (cash + gt.acct.balance < q.value) return { error: 'كاشك ورصيدك ما يكفون.' };
    const fromCash = Math.min(cash, q.value);
    gt.acct.cash = cash - fromCash;
    if (q.value > fromCash) charge(db, gt, q.value - fromCash, 'إيداع خزنة المخدرات');
    r.vault ||= { money: 0 }; r.vault.money += q.value; save(db);
    olog(g, u, 'إيداع خزنة المخدرات', [`**المبلغ:** ${money(q.value)}`]);
    return {};
  }
  if (drugLocked(db, g)) return { error: DRUG_LOCK_MSG };
  const d = DRUGS.find(x => x.id === value);
  if (!d) return { error: 'اختر النوع.' };
  if ((r.vault?.money || 0) < batchCost(d)) return { error: `رصيد الخزنة ما يكفي لدفعة (${fmt(batchCost(d))}).` };
  r.vault.drug = d.id; save(db);
  olog(g, u, 'تشغيل تصنيع تلقائي', [`**النوع:** ${d.name}`, `**الخزنة:** ${money(r.vault.money)}`]);
  return { msg: `اشتغل تصنيع ${d.name}.` };
};
