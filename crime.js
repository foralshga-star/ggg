// نظام الإجرام - دريفت تايم (يشتغل من الخاص: -اجرام)
const {
  EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle,
} = require('discord.js');
const { load, save } = require('./store');
const bank = require('./bank');

/* ===================== الإعدادات (عدّل الأسعار من هنا) ===================== */
const COLOR = 0x808080;
const BRAND = 'DRF SYSTEM | Crime';
const FOOTER = { text: 'DRF SYSTEM | Drift Time Crime' };
const LINE = '━━━━━━━━━━━━━━━━━━━━━━━━';
const MAX_QTY = 10000;
const EPH = 64; // رسائل مخفية (تظهر للاعب فقط مع زر Dismiss)
const CITY_CHANNEL = process.env.CITY_CHANNEL_ID || '1566463840722485369';
const CITY_ROLE = process.env.CITY_ROLE_ID || '1349592707462467706';

const WEAPON_TABLE_PRICE = 500000;      // طاولة تصنيع الأسلحة
const DRUG_TABLE_PRICE = 20000000;      // طاولة تصنيع المخدرات

// موارد الأسلحة
const W_RES = [
  { id: 'gunpowder', name: 'بارود', price: 30 },
  { id: 'iron', name: 'حديد', price: 30 },
  { id: 'lead', name: 'رصاص', price: 30 },
];
// الأسلحة: المواد المطلوبة للقطعة + سعر البيع (التصنيع بدون رسوم)
const WEAPONS = {
  // الدفعة الواحدة تستهلك المواد (12,000 ريال) وتطلع 6 قطع، وكل قطعة تنباع 12,000 = 72,000 (6 أضعاف)
  pistol: { id: 'pistol', name: 'pistol', yield: 6, sell: 12000, need: { gunpowder: 150, iron: 150, lead: 100 } },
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
      new TextInputBuilder().setCustomId('qty').setLabel(label).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(8).setPlaceholder(ph),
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
function charge(db, gt, amount, note_) {
  gt.acct.balance -= amount;
  pushTx(gt.acct, { type: 'crime_buy', amount, ref: genRef(), note: note_ });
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
  return { price, balance: gt.acct.balance };
}

function opBuyRes(g, u, kind, resId, qtyText) {
  const db = load(); const gt = gate(db, g, u); if (gt.error) return gt;
  const r = userRec(db, g, u);
  if (!(kind === 'w' ? r.weaponTable : r.drugTable)) return { error: 'لازم تشتري الطاولة أول.' };
  const list = kind === 'w' ? W_RES : D_RES;
  const res = list.find(x => x.id === resId); if (!res) return { error: 'المورد غير موجود.' };
  const q = parseAmount(qtyText, MAX_QTY); if (q.error) return q;
  const total = res.price * q.value;
  if (gt.acct.balance < total) return { error: `رصيدك البنكي **غير كافي**.\nالإجمالي: **${money(total)}** (${fmt(q.value)} × ${fmt(res.price)})\nرصيدك: **${money(gt.acct.balance)}**.` };
  charge(db, gt, total, `شراء ${fmt(q.value)} × ${res.name}`);
  const bag = kind === 'w' ? r.wRes : r.dRes;
  bag[resId] = (bag[resId] || 0) + q.value;
  save(db);
  return { res, qty: q.value, total, held: bag[resId], balance: gt.acct.balance };
}

function opCraftWeapon(g, u, qtyText) {
  const db = load(); const gt = gate(db, g, u); if (gt.error) return gt;
  const r = userRec(db, g, u);
  if (!r.weaponTable) return { error: 'لازم تشتري طاولة الأسلحة أول.' };
  const w = WEAPONS.pistol;
  const q = parseAmount(qtyText, 1000); if (q.error) return q;
  for (const [id, n] of Object.entries(w.need)) {
    const have = r.wRes[id] || 0;
    if (have < n * q.value) return { error: `مواردك **ما تكفي**.\nالمطلوب لـ ${fmt(q.value)} دفعة: ${needText(Object.fromEntries(Object.entries(w.need).map(([a, b]) => [a, b * q.value])), W_RES)}\nعندك من ${resName(W_RES, id)}: **${fmt(have)}**.` };
  }
  for (const [id, n] of Object.entries(w.need)) r.wRes[id] -= n * q.value;
  const made = q.value * w.yield;
  r.weapons[w.id] = (r.weapons[w.id] || 0) + made;
  save(db);
  return { w, batches: q.value, made, held: r.weapons[w.id] };
}

function opCraftDrug(g, u, drugId, qtyText) {
  const db = load(); const gt = gate(db, g, u); if (gt.error) return gt;
  const r = userRec(db, g, u);
  if (!r.drugTable) return { error: 'لازم تشتري طاولة المخدرات أول.' };
  const d = DRUGS.find(x => x.id === drugId); if (!d) return { error: 'النوع غير موجود.' };
  const q = parseAmount(qtyText, MAX_QTY); if (q.error) return q;
  const need = Object.fromEntries(Object.entries(d.need).map(([a, b]) => [a, b * q.value]));
  for (const [id, n] of Object.entries(need)) {
    if ((r.dRes[id] || 0) < n) return { error: `مواردك **ما تكفي**.\nالمطلوب لـ ${fmt(q.value)} دفعة ${d.name}: ${needText(need, D_RES)}\nعندك من ${resName(D_RES, id)}: **${fmt(r.dRes[id] || 0)}**.` };
  }
  for (const [id, n] of Object.entries(need)) r.dRes[id] -= n;
  const made = q.value * d.yield;
  r.drugs[d.id] = (r.drugs[d.id] || 0) + made;
  save(db);
  return { d, batches: q.value, made, held: r.drugs[d.id] };
}

function opSell(g, u, kind, itemId, qtyText) {
  const db = load(); const gt = gate(db, g, u); if (gt.error) return gt;
  const r = userRec(db, g, u);
  const item = kind === 'w' ? WEAPONS[itemId] : DRUGS.find(x => x.id === itemId);
  if (!item) return { error: 'الصنف غير موجود.' };
  const bag = kind === 'w' ? r.weapons : r.drugs;
  const q = parseAmount(qtyText, MAX_QTY); if (q.error) return q;
  if ((bag[itemId] || 0) < q.value) return { error: `ما عندك الكمية.\nعندك: **${fmt(bag[itemId] || 0)}**.` };
  const total = item.sell * q.value;
  if (kind === 'd') { // فلوس المخدرات كاش: ما تنسجل في كشف الحساب ولا اللوق
    if ((Number(gt.acct.cash) || 0) + total > bank.api.MAX_BALANCE) return { error: 'ما نقدر نضيف هذا المبلغ لكاشك.' };
    gt.acct.cash = (Number(gt.acct.cash) || 0) + total;
  } else if (!pay(gt, total, `بيع ${fmt(q.value)} ${item.name}`)) return { error: 'ما نقدر نودع هذا المبلغ ببنكك.' };
  bag[itemId] -= q.value; if (!bag[itemId]) delete bag[itemId];
  save(db);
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
  const q = parseAmount(qtyText, 1000); if (q.error) return q;
  const have = r.weapons.pistol || 0;
  if (have < q.value) return { error: `مخزونك ما يكفي.\nعندك: **${fmt(have)}** ${WEAPONS.pistol.name}.` };
  const t = userRec(db, g, member.id);
  r.weapons.pistol -= q.value; if (!r.weapons.pistol) delete r.weapons.pistol;
  t.weapons.pistol = (t.weapons.pistol || 0) + q.value;
  save(db);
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
const TRIGGERS = new Set(['-اجرام', '-إجرام', '-الاجرام', '-الإجرام']);

async function onMessage(message, client) {
  if (message.author.bot || message.guild) return false;
  const text = message.content.trim().replace(/[\u064B-\u065F\u0640]/g, '');
  if (!TRIGGERS.has(text)) return false;
  const g = guildFor(client, message.author.id);
  if (!g) {
    await message.channel.send({ embeds: [errEmbed('لازم تكون عندك **هوية مقبولة** و**حساب بنكي** بالسيرفر عشان تدخل نظام الإجرام.')] });
    return true;
  }
  const name = message.author.globalName || message.author.username;
  await message.channel.send({ embeds: [welcomeEmbed(name)], components: [mainMenu()] });
  return true;
}

const ok = (i, embed, comps = []) => i.reply({ embeds: [embed], components: comps, flags: EPH });
const fail = (i, text) => i.reply({ embeds: [errEmbed(text)], flags: EPH });

async function handle(i, client) {
  const id = i.customId;
  if (!id || !id.startsWith('cr_')) return false;
  if (i.guild) { await i.reply({ content: 'نظام الإجرام يشتغل **بالخاص** فقط. اكتب -اجرام للبوت بالخاص.', flags: 64 }); return true; }
  const u = i.user.id;
  const g = guildFor(client, u);
  if (!g) { await fail(i, 'لازم تكون عندك **هوية مقبولة** و**حساب بنكي** بالسيرفر.'); return true; }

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
    if (v === 'sell') return await i.showModal(qtyModal('cr_wsellq', 'بيع pistol', 'عدد القطع', '1')), true;
    if (v === 'give') return await i.showModal(new ModalBuilder().setCustomId('cr_wgiveq').setTitle('إعطاء سلاح').addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('target').setLabel('آيدي اللاعب أو اسمه').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(60)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('qty').setLabel('عدد القطع').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(4).setValue('1')),
    )), true;
    return true;
  }

  /* ---- قائمة طاولة المخدرات ---- */
  if (i.isStringSelectMenu() && id === 'cr_dt') {
    const v = i.values[0];
    const db = load(); const r = userRec(db, g, u);
    if (!r.drugTable) return await fail(i, 'ما عندك طاولة مخدرات.'), true;
    if (v === 'res') return await ok(i, resView('Drug Resources', r.dRes, D_RES)), true;
    if (v === 'inv') return await ok(i, drugInv(r)), true;
    if (v === 'buy') return await ok(i, card('# __Buy Materials__\n## __شراء المواد__\n' + LINE + '\n' + D_RES.map(x => `> **${x.name}**: ${fmt(x.price)} ريال للوحدة`).join('\n')),
      [pickMenu('cr_dres', 'اختر المادة', D_RES, x => `${fmt(x.price)} ريال للوحدة`)]), true;
    if (v === 'craft') return await ok(i, card('# __Craft__\n## __تصنيع المواد__\n' + LINE + '\n' + DRUGS.map(d => `> **${d.name}** (${d.danger}) | الدفعة: ${needText(d.need, D_RES)} = ${d.yield} كيلو | البيع ${fmt(d.sell)}`).join('\n')),
      [pickMenu('cr_dcraft', 'اختر النوع', DRUGS, d => `${d.danger} | الدفعة تطلع ${d.yield} كيلو`)]), true;
    if (v === 'sell') {
      const owned = DRUGS.filter(d => r.drugs[d.id]);
      if (!owned.length) return await fail(i, 'ما عندك مخزون تبيعه.'), true;
      return await ok(i, card('# __Sell__\n## __بيع المخزون__\n' + LINE + '\n' + owned.map(d => `> **${d.name}**: عندك ${fmt(r.drugs[d.id])} كيلو | ${fmt(d.sell)} للكيلو`).join('\n')),
        [pickMenu('cr_dsell', 'اختر النوع', owned, d => `عندك ${fmt(r.drugs[d.id])} كيلو | ${fmt(d.sell)} للكيلو`)]), true;
    }
    return true;
  }

  /* ---- اختيارات تفتح مودال الكمية ---- */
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
      } catch (e) {
        console.error('رسالة المدينة:', e.message);
        return await i.editReply({ embeds: [errEmbed('تعذر إرسال الرسالة. تأكد إن البوت يشوف الروم ويقدر يرسل فيه ويمنشن الرتبة.')] }), true;
      }
      return await i.editReply({ embeds: [card('# __Sent__\n## __تم الإرسال__\n' + LINE + '\nوصلت رسالتك إلى المدينة.\n' + LINE)] }), true;
    }
    const [kind, arg] = id.split(':');
    const qty = i.fields.getTextInputValue('qty');
    if (kind === 'cr_wresq' || kind === 'cr_dresq') {
      const res = opBuyRes(g, u, kind === 'cr_wresq' ? 'w' : 'd', arg, qty);
      if (res.error) return await fail(i, res.error), true;
      return await ok(i, card([`# __Purchase Complete__`, '## __تم الشراء__', LINE,
        `اشتريت **${fmt(res.qty)} ${res.res.name}** بمبلغ **${money(res.total)}**.`,
        `عندك الحين: **${fmt(res.held)}**`, `رصيدك البنكي: **${money(res.balance)}**`, LINE].join('\n'))), true;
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

module.exports = { handle, onMessage, WEAPONS, DRUGS };
