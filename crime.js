const {
  EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ModalBuilder,
  TextInputBuilder, TextInputStyle, MessageFlags,
} = require('discord.js');
const { load, save } = require('./store');

const BRAND = 'مخدرات في ديس';
const COLOR = 0x6d28d9;
const TABLE_GUN = 500000;
const TABLE_LAB = 20000000;
const RESOURCE_PRICE = 30;
const GUN_COST = 12000;
const PARTS = ['مكوّن صناعي', 'شريحة إلكترونية', 'قطعة معدنية'];
const GOODS = [
  { id: 'violet', name: 'غبار بنفسجي', cost: 5000, sell: 6500, desc: 'صنف خيالي منخفض القيمة' },
  { id: 'neon', name: 'بلورات نيون', cost: 25000, sell: 33000, desc: 'صنف خيالي متوسط القيمة' },
  { id: 'shadow', name: 'رذاذ الظل', cost: 50000, sell: 70000, desc: 'صنف خيالي مرتفع القيمة' },
  { id: 'nova', name: 'مصل نوفا', cost: 100000, sell: 145000, desc: 'صنف خيالي نادر' },
  { id: 'blackstar', name: 'بلاك ستار', cost: 250000, sell: 375000, desc: 'أندر الأصناف الخيالية' },
];
const fmt = n => Number(n || 0).toLocaleString('en-US');
const k = (g, u) => `${g}:${u}`;
function dbCrime(db) { db.crime ||= { players: {} }; db.crime.players ||= {}; return db.crime; }
function getGuildForUser(db, userId) {
  const chars = db.chars || {};
  const matches = Object.values(chars).filter(c => c && c.userId === userId && c.guildId && c.status === 'accepted');
  if (matches.length) return matches[matches.length - 1].guildId;
  const bankAccounts = db.bank?.accounts || {};
  const accountKey = Object.keys(bankAccounts).find(x => x.endsWith(`:${userId}`));
  return accountKey ? accountKey.slice(0, accountKey.lastIndexOf(':')) : null;
}
function playerFor(db, guildId, userId) {
  const root = dbCrime(db), id = k(guildId, userId);
  root.players[id] ||= { gunTable: false, labTable: false, resources: {}, stock: {}, guns: 0, goods: {} };
  const p = root.players[id]; p.resources ||= {}; p.stock ||= {}; p.goods ||= {}; p.labMaterials ||= {};
  return p;
}
function accountFor(db, guildId, userId) { return db.bank?.accounts?.[k(guildId, userId)] || null; }
function charge(db, guildId, userId, amount) {
  const acct = accountFor(db, guildId, userId);
  if (!acct) return 'ما لقيت حسابك البنكي. افتح حساب بنكي أولاً.';
  const total = Number(acct.cash || 0) + Number(acct.balance || 0);
  if (total < amount) return `رصيدك غير كافٍ. تحتاج **${fmt(amount)}** ريال.`;
  const fromCash = Math.min(Number(acct.cash || 0), amount);
  acct.cash = Number(acct.cash || 0) - fromCash;
  acct.balance = Number(acct.balance || 0) - (amount - fromCash);
  return null;
}
function embed(title, description, fields = []) {
  const e = new EmbedBuilder().setColor(COLOR).setAuthor({ name: BRAND }).setTitle(title).setDescription(description).setFooter({ text: BRAND }).setTimestamp();
  if (fields.length) e.addFields(fields);
  return e;
}
function menu(customId, placeholder, options) {
  return new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(customId).setPlaceholder(placeholder).addOptions(options));
}
function mainPanel(user) {
  return {
    embeds: [embed('مرحباً بك في عالم الإجرام', `ارحب يا ملك الإجرام **${user.username}** 👑\nهنا عالم رول بلاي خيالي؛ اشترِ طاولاتك، اجمع مقتنياتك، وصنّع أغراض اللعبة وبِعها.`, [
      { name: 'طاولة تصنيع الأسلحة', value: `السعر: **${fmt(TABLE_GUN)}** ريال`, inline: true },
      { name: 'طاولة المختبر الخيالي', value: `السعر: **${fmt(TABLE_LAB)}** ريال`, inline: true },
    ])],
    components: [menu('crime:home', 'اختر من القائمة', [
      { label: 'شراء طاولة تصنيع أسلحة', value: 'buy_gun_table', description: 'السعر 500,000 ريال' },
      { label: 'شراء طاولة المختبر', value: 'buy_lab_table', description: 'السعر 20,000,000 ريال' },
      { label: 'طاولتي', value: 'my_tables', description: 'إدارة الطاولات والمخزون' },
    ])],
  };
}
function tablesPanel(p) {
  const options = [];
  if (p.gunTable) options.push({ label: 'طاولة الأسلحة', value: 'gun', description: 'إدارة مقتنيات طاولة الأسلحة' });
  if (p.labTable) options.push({ label: 'طاولة المختبر', value: 'lab', description: 'إدارة أصناف المختبر الخيالية' });
  options.push({ label: 'رجوع', value: 'back', description: 'العودة للقائمة الرئيسية' });
  return { embeds: [embed('طاولتي', `**طاولة الأسلحة:** ${p.gunTable ? 'مملوكة' : 'غير مملوكة'}\n**طاولة المختبر:** ${p.labTable ? 'مملوكة' : 'غير مملوكة'}`)], components: [menu('crime:tables', 'اختر طاولتك', options)] };
}
function gunPanel(p) {
  return { embeds: [embed('طاولة تصنيع الأسلحة', 'إدارة مواردك ومقتنياتك الافتراضية.', [
    { name: 'مواردك', value: PARTS.map(x => `${x}: **${p.resources[x] || 0}**`).join('\n'), inline: true },
    { name: 'مخزونك', value: `Pistol: **${p.guns || 0}**`, inline: true },
  ])], components: [menu('crime:gun', 'اختر العملية', [
    { label: 'عرض مواردي', value: 'resources' }, { label: 'شراء موارد', value: 'buy_resources' },
    { label: 'عرض مخزوني', value: 'stock' }, { label: 'تصنيع Pistol', value: 'craft_pistol', description: 'تكلفة اللعبة 12,000 ريال' },
    { label: 'إعطاء سلاح للاعب', value: 'give_gun', description: 'نقل عنصر افتراضي للاعب آخر' },
    { label: 'بيع Pistol', value: 'sell_gun' }, { label: 'رجوع', value: 'back' },
  ])] };
}
function labPanel(p) {
  return { embeds: [embed('طاولة المختبر الخيالي', 'الأصناف التالية أسماء خيالية بالكامل ومخصصة لاقتصاد الرول بلاي، وليست مواد أو وصفات حقيقية.', [
    { name: 'موادي', value: ['مركّب خيالي', 'بلورة طاقة', 'عبوة مختبر'].map(x => `${x}: **${p.labMaterials?.[x] || 0}**`).join('\n') },
    { name: 'مخزوني', value: GOODS.map(g => `${g.name}: **${p.goods[g.id] || 0}**`).join('\n') },
  ])], components: [menu('crime:lab', 'اختر العملية', [
    { label: 'عرض موادي', value: 'resources' }, { label: 'شراء مواد', value: 'buy_materials' },
    { label: 'عرض مخزوني', value: 'stock' }, { label: 'تصنيع صنف خيالي', value: 'craft' },
    { label: 'بيع من المخزون', value: 'sell' }, { label: 'رجوع', value: 'back' },
  ])] };
}
async function show(i, payload) { if (i.deferred || i.replied) return i.editReply(payload); return i.update(payload); }
async function handle(i) {
  if (i.isStringSelectMenu() && i.customId.startsWith('crime:')) {
    const db = load(); const guildId = getGuildForUser(db, i.user.id);
    if (!guildId) return i.reply({ content: 'لا توجد لك شخصية مقبولة أو حساب بنكي مرتبط بسيرفر. أنشئ شخصية وافتح حساباً أولاً.', flags: MessageFlags.Ephemeral });
    const p = playerFor(db, guildId, i.user.id); const v = i.values[0];
    if (i.customId === 'crime:home') {
      if (v === 'buy_gun_table' || v === 'buy_lab_table') {
        const isGun = v === 'buy_gun_table', prop = isGun ? 'gunTable' : 'labTable', price = isGun ? TABLE_GUN : TABLE_LAB;
        if (p[prop]) return i.reply({ content: 'أنت تملك هذه الطاولة بالفعل.', flags: MessageFlags.Ephemeral });
        const err = charge(db, guildId, i.user.id, price); if (err) return i.reply({ content: err, flags: MessageFlags.Ephemeral });
        p[prop] = true; save(db);
        return i.update({ embeds: [embed('تم الشراء بنجاح', `مبروك! أصبحت تملك **${isGun ? 'طاولة تصنيع الأسلحة' : 'طاولة المختبر الخيالي'}**.`)], components: [menu('crime:home', 'اختر من القائمة', [
          { label: 'طاولتي', value: 'my_tables' }, { label: 'شراء طاولة تصنيع أسلحة', value: 'buy_gun_table' }, { label: 'شراء طاولة المختبر', value: 'buy_lab_table' },
        ])] });
      }
      if (v === 'my_tables') return i.update(tablesPanel(p));
    }
    if (i.customId === 'crime:tables') {
      if (v === 'back') return i.update(mainPanel(i.user));
      return i.update(v === 'gun' ? gunPanel(p) : labPanel(p));
    }
    if (i.customId === 'crime:gun') {
      if (!p.gunTable) return i.reply({ content: 'لازم تشتري طاولة الأسلحة أولاً.', flags: MessageFlags.Ephemeral });
      if (v === 'back') return i.update(tablesPanel(p));
      if (v === 'resources') return i.reply({ embeds: [embed('مواردي', PARTS.map(x => `**${x}:** ${p.resources[x] || 0}`).join('\n'))], flags: MessageFlags.Ephemeral });
      if (v === 'stock') return i.reply({ embeds: [embed('مخزوني', `Pistol: **${p.guns || 0}**`)], flags: MessageFlags.Ephemeral });
      if (v === 'buy_resources') return i.reply({ embeds: [embed('شراء موارد اللعبة', `سعر كل مورد **${RESOURCE_PRICE}** ريال. اختر نوع المورد الافتراضي.`)], components: [menu('crime:buyres', 'اختر المورد', PARTS.map((x, n) => ({ label: x, value: String(n), description: `السعر ${RESOURCE_PRICE} ريال` })))], flags: MessageFlags.Ephemeral });
      if (v === 'craft_pistol') {
        const missingPart = PARTS.find(x => !(p.resources[x] > 0));
        if (missingPart) return i.reply({ content: `تحتاج مورد **${missingPart}**. اشترِ الموارد أولاً.`, flags: MessageFlags.Ephemeral });
        const err = charge(db, guildId, i.user.id, GUN_COST); if (err) return i.reply({ content: err, flags: MessageFlags.Ephemeral });
        PARTS.forEach(x => p.resources[x]--);
        p.guns = (p.guns || 0) + 1; save(db);
        return i.update({ embeds: [embed('تم التصنيع', 'أُضيف عنصر **Pistol** إلى مخزون الرول بلاي.')] , components: [menu('crime:gun', 'اختر العملية', [{ label: 'عرض مخزوني', value: 'stock' }, { label: 'رجوع', value: 'back' }])] });
      }
      if (v === 'give_gun') {
        if (!(p.guns > 0)) return i.reply({ content: 'ما عندك Pistol في المخزون.', flags: MessageFlags.Ephemeral });
        const modal = new ModalBuilder().setCustomId(`crime:give:${guildId}`).setTitle('إعطاء عنصر للاعب');
        modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('target').setLabel('اكتب ID اللاعب المستلم').setStyle(TextInputStyle.Short).setRequired(true).setMinLength(17).setMaxLength(20)));
        return i.showModal(modal);
      }
      if (v === 'sell_gun') {
        if (!(p.guns > 0)) return i.reply({ content: 'ما عندك Pistol للبيع.', flags: MessageFlags.Ephemeral });
        p.guns--; const acct = accountFor(db, guildId, i.user.id); if (acct) acct.cash = Number(acct.cash || 0) + 9000; save(db);
        return i.reply({ content: 'تم بيع عنصر Pistol الافتراضي مقابل 9,000 ريال كاش.', flags: MessageFlags.Ephemeral });
      }
    }
    if (i.customId === 'crime:buyres') {
      const part = PARTS[Number(v)]; if (!part) return i.reply({ content: 'مورد غير معروف.', flags: MessageFlags.Ephemeral });
      const err = charge(db, guildId, i.user.id, RESOURCE_PRICE); if (err) return i.reply({ content: err, flags: MessageFlags.Ephemeral });
      p.resources[part] = (p.resources[part] || 0) + 1; save(db);
      return i.reply({ content: `تم شراء **${part}** مقابل ${RESOURCE_PRICE} ريال.`, flags: MessageFlags.Ephemeral });
    }
    if (i.customId === 'crime:lab') {
      if (!p.labTable) return i.reply({ content: 'لازم تشتري طاولة المختبر أولاً.', flags: MessageFlags.Ephemeral });
      if (v === 'back') return i.update(tablesPanel(p));
      if (v === 'resources') return i.reply({ embeds: [embed('موادي', ['مركّب خيالي', 'بلورة طاقة', 'عبوة مختبر'].map(x => `**${x}:** ${p.labMaterials[x] || 0}`).join('\n'))], flags: MessageFlags.Ephemeral });
      if (v === 'stock') return i.reply({ embeds: [embed('مخزوني', GOODS.map(g => `**${g.name}:** ${p.goods[g.id] || 0}`).join('\n'))], flags: MessageFlags.Ephemeral });
      if (v === 'buy_materials') return i.reply({ embeds: [embed('شراء مواد اللعبة', 'مواد افتراضية عامة لاقتصاد الرول بلاي. سعر كل وحدة 30 ريال.')], components: [menu('crime:buylabmat', 'اختر المادة', ['مركّب خيالي', 'بلورة طاقة', 'عبوة مختبر'].map((x, n) => ({ label: x, value: String(n), description: 'السعر 30 ريال' })))], flags: MessageFlags.Ephemeral });
      if (v === 'craft') return i.reply({ embeds: [embed('تصنيع صنف خيالي', 'اختر صنفاً من قائمة اقتصاد اللعبة. يتم احتساب التكلفة وإضافة العنصر للمخزون.')], components: [menu('crime:craftgood', 'اختر الصنف', GOODS.map(g => ({ label: g.name, value: g.id, description: `تكلفة اللعبة ${fmt(g.cost)} ريال` })))], flags: MessageFlags.Ephemeral });
      if (v === 'sell') return i.reply({ embeds: [embed('بيع من المخزون', 'اختر الصنف الذي تريد بيعه.')], components: [menu('crime:sellgood', 'اختر الصنف', GOODS.map(g => ({ label: g.name, value: g.id, description: `سعر البيع ${fmt(g.sell)} ريال` })))], flags: MessageFlags.Ephemeral });
    }
    if (i.customId === 'crime:buylabmat') {
      const materials = ['مركّب خيالي', 'بلورة طاقة', 'عبوة مختبر']; const material = materials[Number(v)];
      if (!material) return i.reply({ content: 'مادة غير معروفة.', flags: MessageFlags.Ephemeral });
      const err = charge(db, guildId, i.user.id, RESOURCE_PRICE); if (err) return i.reply({ content: err, flags: MessageFlags.Ephemeral });
      p.labMaterials[material] = (p.labMaterials[material] || 0) + 1; save(db);
      return i.reply({ content: `تم شراء **${material}** مقابل ${RESOURCE_PRICE} ريال.`, flags: MessageFlags.Ephemeral });
    }
    if (['crime:buygood', 'crime:craftgood', 'crime:sellgood'].includes(i.customId)) {
      if (!p.labTable) return i.reply({ content: 'لازم تشتري طاولة المختبر أولاً.', flags: MessageFlags.Ephemeral });
      const good = GOODS.find(g => g.id === v); if (!good) return i.reply({ content: 'الصنف غير معروف.', flags: MessageFlags.Ephemeral });
      if (i.customId === 'crime:sellgood') {
        if (!(p.goods[v] > 0)) return i.reply({ content: 'ما عندك هذا الصنف في المخزون.', flags: MessageFlags.Ephemeral });
        p.goods[v]--; const acct = accountFor(db, guildId, i.user.id); if (acct) acct.cash = Number(acct.cash || 0) + good.sell; save(db);
        return i.reply({ content: `تم بيع **${good.name}** مقابل ${fmt(good.sell)} ريال.`, flags: MessageFlags.Ephemeral });
      }
      if (i.customId === 'crime:craftgood') {
        const mats = ['مركّب خيالي', 'بلورة طاقة', 'عبوة مختبر'];
        const missing = mats.find(x => !(p.labMaterials[x] > 0));
        if (missing) return i.reply({ content: `تحتاج توفر مادة **${missing}** من قائمة شراء المواد أولاً.`, flags: MessageFlags.Ephemeral });
        mats.forEach(x => p.labMaterials[x]--);
      }
      const err = charge(db, guildId, i.user.id, good.cost); if (err) return i.reply({ content: err, flags: MessageFlags.Ephemeral });
      p.goods[v] = (p.goods[v] || 0) + 1; save(db);
      return i.reply({ content: `تمت العملية: أُضيف **${good.name}** للمخزون مقابل ${fmt(good.cost)} ريال.`, flags: MessageFlags.Ephemeral });
    }
  }
  if (i.isModalSubmit() && i.customId.startsWith('crime:give:')) {
    const guildId = i.customId.split(':')[2]; const db = load();
    const p = playerFor(db, guildId, i.user.id);
    const targetId = i.fields.getTextInputValue('target').trim();
    if (!/^\d{17,20}$/.test(targetId) || targetId === i.user.id) return i.reply({ content: 'اكتب ID لاعب صحيحاً غير حسابك.', flags: MessageFlags.Ephemeral });
    if (!(p.guns > 0)) return i.reply({ content: 'ما عندك Pistol في المخزون.', flags: MessageFlags.Ephemeral });
    const target = playerFor(db, guildId, targetId); p.guns--; target.guns = (target.guns || 0) + 1; save(db);
    return i.reply({ content: `تم نقل عنصر Pistol الافتراضي إلى <@${targetId}>.`, allowedMentions: { users: [targetId] }, flags: MessageFlags.Ephemeral });
  }
  return false;
}
async function handleDmCommand(message) {
  const db = load(); const guildId = getGuildForUser(db, message.author.id);
  if (!guildId) return message.reply('لا توجد لك شخصية مقبولة أو حساب بنكي مرتبط بسيرفر. أنشئ شخصية وافتح حساباً أولاً.');
  const p = playerFor(db, guildId, message.author.id); save(db);
  return message.reply(mainPanel(message.author));
}
module.exports = { handle, handleDmCommand };
