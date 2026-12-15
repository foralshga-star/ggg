// نظام المستثمرين - بورصة دريفت تايم
const crypto = require('crypto');
const {
  EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle,
  ModalBuilder, TextInputBuilder, TextInputStyle, AttachmentBuilder, SlashCommandBuilder,
  PermissionFlagsBits, ChannelType, MessageFlags,
} = require('discord.js');
const { load, save, banner } = require('./store');
const bank = require('./bank');
const trading = require('./trading');
const {
  bankDb, gate, liteGate, pushTx, genRef, blog, errEmbed, money, fmt, LINE, normDigits,
  suspension, addTax, opPayTax, taxPaidEmbed, stamp, TAX_RATE, TAX_GRACE, MAX_BALANCE,
} = bank.api;

/* ===================== الإعدادات ===================== */
const COLOR = 0x808080; // رصاصي
const BRAND = 'Drift Time Investors';
const FOOTER = { text: 'DRF SYSTEM | Drift Time Investors' };
const EPH = MessageFlags.Ephemeral;

const INVESTOR_FEE = 50000;   // رسوم الدولة لتصير مستثمر (وأقل رصيد مطلوب)
const MIN_INVEST = 1000;      // أقل مبلغ للاستثمار الواحد
const MAX_INVEST = 25000;     // سقف الاستثمار الواحد
const MAX_ACTIVE = 2;         // أقصى عدد استثمارات شغالة للشخص
const SETTLE_MS = 30 * 1000;  // كل كم ثانية يفحص البوت الاستثمارات المنتهية

// أنواع الاستثمار: البوت يقرأ كلام العميل ويربطه بنوع (خطورة وعائد ومدة مختلفة)
const CATS = [
  { id: 'estate', name: 'عقارات', kw: ['عقار', 'ارض', 'اراضي', '=بيت', 'بيوت', 'فلة', 'فيلا', 'شقة', 'شقق', 'مبنى', 'عمارة', 'estate', 'villa'], risk: 'منخفضة', win: 0.42, min: -0.08, max: 0.06, mins: 30 },
  { id: 'gold', name: 'ذهب ومعادن', kw: ['ذهب', 'فضة', 'سبائك', 'معادن', 'gold', 'silver'], risk: 'منخفضة', win: 0.42, min: -0.08, max: 0.06, mins: 30 },
  { id: 'cars', name: 'سيارات وسباقات', kw: ['سيارة', 'سيارات', 'سباق', 'سباقات', 'تعديل', 'معرض', 'درفت', 'car', 'drift'], risk: 'متوسطة', win: 0.40, min: -0.15, max: 0.10, mins: 45 },
  { id: 'business', name: 'مشاريع وتجارة', kw: ['مشروع', 'مشاريع', 'تجارة', 'مطعم', 'كافيه', 'قهوة', 'محل', 'متجر', 'مصنع', 'شركة', 'business', 'shop'], risk: 'متوسطة', win: 0.40, min: -0.15, max: 0.10, mins: 45 },
  { id: 'crypto', name: 'عملات وفوركس', kw: ['عملات', 'عمله', 'كريبتو', 'بيتكوين', 'فوركس', 'crypto', 'bitcoin', 'forex'], risk: 'عالية', win: 0.35, min: -0.30, max: 0.18, mins: 60 },
  { id: 'general', name: 'استثمار عام', kw: [], risk: 'متوسطة', win: 0.40, min: -0.15, max: 0.10, mins: 45 },
];

/* ===================== الأوامر ===================== */
const commands = [
  new SlashCommandBuilder().setName('نظام-مستثمرين')
    .setDescription('إرسال بنل نظام المستثمرين في الروم')
    .addChannelOption(o => o.setName('الروم').setDescription('الروم اللي يرسل فيه (اختياري)').addChannelTypes(ChannelType.GuildText))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
].map(c => c.toJSON());

/* ===================== البيانات ===================== */
const k = (g, u) => `${g}:${u}`;
const norm = s => bank.api.normAr(normDigits(String(s))).replace(/\s+/g, ' ');

function idb(db) {
  db.invest ||= {};
  const v = db.invest;
  v.investors ||= {}; v.items ||= {}; v.seq ||= 0; v.treasury ||= 0;
  return v;
}

// الكلمة اللي تبدأ بـ = لازم تطابق كلمة كاملة (عشان "بيتكوين" ما تنحسب عقار)
function classify(what) {
  const t = norm(what);
  const words = t.split(' ');
  const hit = w => (w.startsWith('=') ? words.includes(norm(w.slice(1))) : t.includes(norm(w)));
  return CATS.find(c => c.kw.some(hit)) || CATS[CATS.length - 1];
}

const signed = n => (n > 0 ? `+${fmt(n)}` : n < 0 ? `-${fmt(-n)}` : '0');

/* ===================== العمليات ===================== */
function opJoin(g, u) {
  const db = load();
  const gt = gate(db, g, u);
  if (gt.error) return gt;
  const I = idb(db);
  if (I.investors[k(g, u)]) return { error: 'أنت **مستثمر** بالفعل.' };
  if (gt.acct.balance < INVESTOR_FEE) {
    return { error: `لازم يكون رصيدك البنكي **${money(INVESTOR_FEE)}** على الأقل.\nرصيدك الحالي: **${money(gt.acct.balance)}**.` };
  }
  gt.acct.balance -= INVESTOR_FEE;
  pushTx(gt.acct, { type: 'state_fee', amount: INVESTOR_FEE, ref: genRef(), note: 'رسوم مستثمر' });
  I.treasury += INVESTOR_FEE;
  I.investors[k(g, u)] = { userId: u, guildId: g, since: new Date().toISOString() };
  save(db);
  return { idr: gt.idr, acct: gt.acct };
}

function opInvest(g, u, what, amountText) {
  const db = load();
  const gt = gate(db, g, u);
  if (gt.error) return gt;
  const I = idb(db);
  if (!I.investors[k(g, u)]) return { error: 'الاستثمار **للمستثمرين فقط**. اختر **صير مستثمر** أول.' };
  what = String(what || '').trim();
  if (what.length < 2) return { error: 'اكتب وش بتستثمر فيه (مثال: عقارات، ذهب، مطعم).' };
  const am = bank.api.parseAmount(amountText, Math.min(gt.acct.balance, MAX_INVEST), `الحد الأقصى للاستثمار الواحد **${money(MAX_INVEST)}**.`);
  if (am.error) return am;
  if (am.value < MIN_INVEST) return { error: `أقل مبلغ للاستثمار **${money(MIN_INVEST)}**.` };
  const active = Object.values(I.items).filter(x => x.userId === u && x.guildId === g && x.status === 'active');
  if (active.length >= MAX_ACTIVE) return { error: `عندك **${MAX_ACTIVE}** استثمارات شغالة. انتظر انتهاء واحد منها.` };

  const cat = classify(what);
  gt.acct.balance -= am.value;
  const id = `I${++I.seq}`;
  const now = Date.now();
  const item = {
    id, userId: u, guildId: g, what: what.slice(0, 80), cat: cat.id, amount: am.value, status: 'active',
    startAt: new Date(now).toISOString(), maturesAt: new Date(now + cat.mins * 60e3).toISOString(),
  };
  I.items[id] = item;
  pushTx(gt.acct, { type: 'invest_out', amount: am.value, ref: id, note: what.slice(0, 40) });
  save(db);
  return { item, cat, idr: gt.idr, acct: gt.acct };
}

// يحسب نتيجة الاستثمار: ربح أو خسارة حسب نوعه
function outcome(item) {
  const c = CATS.find(x => x.id === item.cat) || CATS[CATS.length - 1];
  const win = Math.random() < c.win;
  const f = 0.50 + 0.50 * Math.random();
  let delta = Math.round(item.amount * (win ? c.max : c.min) * f);
  if (delta === 0) delta = win ? 1 : -1;
  return delta;
}

async function settleDue(client) {
  const db = load();
  const I = idb(db);
  const b = bankDb(db);
  const now = Date.now();
  const done = [];
  for (const item of Object.values(I.items)) {
    if (item.status !== 'active' || new Date(item.maturesAt).getTime() > now) continue;
    const acct = b.accounts[k(item.guildId, item.userId)];
    if (!acct) { item.status = 'void'; continue; } // الحساب انحذف
    const delta = outcome(item);
    const payout = item.amount + delta;
    acct.balance = Math.min(MAX_BALANCE, acct.balance + payout);
    pushTx(acct, { type: 'invest_in', amount: payout, ref: item.id, note: item.what.slice(0, 40) });
    item.tax = delta > 0 ? addTax(acct, delta) : 0;
    item.status = 'done'; item.delta = delta; item.doneAt = new Date().toISOString();
    done.push({ item, name: db.ids[k(item.guildId, item.userId)]?.name || '-', balance: acct.balance, taxDue: acct.taxDue || 0 });
  }
  if (!done.length) return;
  save(db);
  for (const d of done) {
    const { item } = d;
    const win = item.delta > 0;
    const e = icard([
      '# __Investment Result__',
      win ? '## __استثمارك حقق ربح__' : '## __استثمارك انتهى بخسارة__',
      LINE,
      `عزيزي العميل **${d.name}**،`,
      `انتهى استثمارك في **${item.what}** وكانت النتيجة **${win ? 'ربح' : 'خسارة'}**.`,
      item.tax > 0 ? `**ضريبة الدولة (${TAX_RATE * 100}%):** ${money(item.tax)}. ادفعها خلال 24 ساعة من **نظام المستثمرين** وإلا تتجمد حساباتك وخدماتك.` : '',
      LINE,
    ].filter(Boolean).join('\n'), [
      { name: 'المبلغ المستثمر', value: money(item.amount), inline: true },
      { name: win ? 'الربح' : 'الخسارة', value: money(Math.abs(item.delta)), inline: true },
      { name: 'المبلغ المرجّع لحسابك', value: money(item.amount + item.delta), inline: true },
      { name: 'رصيدك الحالي', value: money(d.balance), inline: true },
      { name: 'رقم الاستثمار', value: `\`${item.id}\``, inline: true },
    ]);
    try { const u = await client.users.fetch(item.userId); await u.send({ embeds: [e] }); } catch { /* الخاص مقفل */ }
    try {
      const guild = await client.guilds.fetch(item.guildId);
      await blog(guild, win ? 'استثمار | ربح' : 'استثمار | خسارة', [
        { name: 'العميل', value: `<@${item.userId}>\n${d.name}`, inline: true }, { name: 'الاستثمار', value: item.what, inline: true },
        { name: 'المبلغ', value: money(item.amount), inline: true }, { name: 'النتيجة', value: `${signed(item.delta)}`, inline: true },
      ]);
    } catch { /* ما لقينا السيرفر */ }
    await new Promise(r => setTimeout(r, 300));
  }
}

// يستخدمه نظام حذف الشخصية
function closeSync(db, guildId, userId) {
  const I = idb(db);
  delete I.investors[k(guildId, userId)];
  for (const item of Object.values(I.items)) {
    if (item.guildId === guildId && item.userId === userId && item.status === 'active') item.status = 'void';
  }
}

/* ===================== الواجهات ===================== */
function icard(desc, fields) {
  const e = new EmbedBuilder().setColor(COLOR).setAuthor({ name: BRAND }).setDescription(desc).setFooter(FOOTER).setTimestamp();
  if (fields?.length) e.addFields(fields);
  return e;
}

function menuRow() {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId('iv_menu').setPlaceholder('اختر من نظام المستثمرين')
      .addOptions(
        { label: 'صير مستثمر', value: 'join', description: `رسوم ${fmt(INVESTOR_FEE)} ريال للدولة` },
        { label: 'رؤية استثماراتي', value: 'mine', description: 'أسهمك وتداولك واستثماراتك والضرائب' },
        { label: 'استثمار فلوسي', value: 'invest', description: 'حدد وين تستثمر والمبلغ: ربح أو خسارة' },
        { label: 'إضافة شركة تداول', value: 'company', description: 'أضف شركتك لسوق الأسهم' },
        { label: 'دفع ضرائب الدولة', value: 'tax', description: `${TAX_RATE * 100}% من كل ربح` },
        { label: 'إعادة الاختيار', value: 'reset', description: 'ارجع القائمة لوضعها الأول' },
      ),
  );
}

function panelEmbed(hasBanner) {
  const e = icard([
    '# __Drift Time Investors__',
    '## __نظام المستثمرين__',
    LINE,
    `أي عميل رصيده البنكي فوق **${money(INVESTOR_FEE)}** يقدر يصير **مستثمر**.`,
    '',
    `> ◆ **صير مستثمر**: رسوم ${fmt(INVESTOR_FEE)} للدولة تنخصم من رصيدك`,
    '> ◆ **رؤية استثماراتي**: أسهمك وتداولك واستثماراتك والضرائب',
    '> ◆ **استثمار فلوسي**: اكتب المجال والمبلغ، والنتيجة ربح أو خسارة بعد 30 إلى 60 دقيقة، مع حد أقصى 25,000 ريال للعملية',
    '> ◆ **إضافة شركة تداول**: تضيف شركتك لسوق الأسهم بسعر تحدده؛ ارتفاع السهم يرفع قيمة المحفظة فقط ولا يضيف رصيدًا نقديًا تلقائيًا',
    `> ◆ **دفع ضرائب الدولة**: ${TAX_RATE * 100}% من كل ربح`,
    LINE,
    `__كل ربح عليه ضريبة ${TAX_RATE * 100}% للدولة. إذا ما دفعتها خلال يوم تتجمد حساباتك وخدماتك لين تدفعها__`,
  ].join('\n'));
  if (hasBanner) e.setImage('attachment://banner.png');
  return e;
}

function modal(id, title, fields) {
  return new ModalBuilder().setCustomId(id).setTitle(title).addComponents(...fields.map(f => {
    const t = new TextInputBuilder().setCustomId(f.id).setLabel(f.label).setStyle(TextInputStyle.Short)
      .setRequired(f.required !== false).setMaxLength(f.max || 60);
    if (f.placeholder) t.setPlaceholder(f.placeholder);
    return new ActionRowBuilder().addComponents(t);
  }));
}

function taxRow(due) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('iv_taxpay').setLabel('دفع الضرائب الآن').setStyle(ButtonStyle.Secondary).setDisabled(due < 1),
  );
}

function taxEmbed(acct, idr) {
  const due = acct.taxDue || 0;
  const deadline = acct.taxSince ? new Date(new Date(acct.taxSince).getTime() + TAX_GRACE).toISOString() : null;
  const over = deadline && new Date(deadline).getTime() < Date.now();
  return icard([
    '# __State Taxes__', '## __ضرائب الدولة__', LINE,
    `عزيزي العميل **${idr.name}**،`,
    due > 0
      ? (over ? '**فات موعد الدفع، حسابك وخدماتك متجمدة لين تدفع الضرائب.**' : 'عليك ضرائب مستحقة. ادفعها قبل الموعد عشان ما تتجمد خدماتك.')
      : 'ما عليك ضرائب مستحقة حالياً.',
    LINE,
  ].join('\n'), [
    { name: 'الضرائب المستحقة', value: money(due), inline: true },
    { name: 'آخر موعد للدفع', value: deadline ? stamp(deadline) : '-', inline: true },
    { name: 'رصيدك البنكي', value: money(acct.balance), inline: true },
  ]);
}

function mineEmbed(db, g, u, gt) {
  const I = idb(db);
  const inv = I.investors[k(g, u)];
  const ps = trading.api.portfolioSummary(db, g, u);
  const mine = Object.values(I.items).filter(x => x.userId === u && x.guildId === g);
  const active = mine.filter(x => x.status === 'active');
  const hist = mine.filter(x => x.status === 'done').sort((a, b) => new Date(b.doneAt) - new Date(a.doneAt)).slice(0, 5);
  const due = gt.acct.taxDue || 0;
  const eligible = gt.acct.balance >= INVESTOR_FEE;
  const fields = [
    { name: 'حالة المستثمر', value: inv ? `مستثمر منذ ${stamp(inv.since, 'd')}` : (eligible ? 'غير مستثمر (مؤهل: رصيدك فوق الحد)' : 'غير مستثمر'), inline: true },
    { name: 'رصيدك البنكي', value: money(gt.acct.balance), inline: true },
    { name: 'ضرائب مستحقة', value: due > 0 ? `${money(due)}\nقبل ${stamp(new Date(new Date(gt.acct.taxSince).getTime() + TAX_GRACE).toISOString(), 'R')}` : 'لا يوجد', inline: true },
  ];
  if (ps) {
    const unreal = ps.value - ps.cost;
    fields.push({
      name: 'محفظة الأسهم',
      value: [`القيمة السوقية: **${money(ps.value)}**`, `ربح/خسارة غير محققة: **${signed(unreal)}**`, `ربح/خسارة محققة: **${signed(ps.realized)}**`,
        ...ps.rows.slice(0, 6).map(r => `> ${r.sym} | ${fmt(r.shares)} سهم | ${money(r.value)}`)].join('\n'),
    });
  } else {
    fields.push({ name: 'محفظة الأسهم', value: 'ما عندك محفظة تداول بعد. أنشئها من **نظام التداول**.' });
  }
  const myCo = (db.trade?.companies || []).find(c => c.owner === u && c.guildId === g);
  if (myCo) fields.push({ name: 'شركتك في السوق', value: `${myCo.sym} | ${myCo.ar}\nإجمالي إيراداتك من الأسهم: **${money(myCo.revenue || 0)}**` });
  fields.push({
    name: `استثمارات شغالة (${active.length}/${MAX_ACTIVE})`,
    value: active.length ? active.map(x => `> \`${x.id}\` | ${x.what} | ${money(x.amount)} | تنتهي ${stamp(x.maturesAt, 'R')}`).join('\n') : 'لا يوجد',
  });
  fields.push({
    name: 'آخر النتائج',
    value: hist.length ? hist.map(x => `> ${x.what} | ${x.delta >= 0 ? 'ربح' : 'خسارة'} ${money(Math.abs(x.delta))}`).join('\n') : 'لا يوجد',
  });
  return icard(['# __My Investments__', '## __استثماراتي__', LINE, `عزيزي العميل **${gt.idr.name}**، هذي نظرة على كل استثماراتك.`, LINE].join('\n'), fields);
}

/* ===================== التفاعلات ===================== */
async function handleCommand(i) {
  if (i.commandName !== 'نظام-مستثمرين') return false;
  const ch = i.options.getChannel('الروم') || i.channel;
  const bn = banner('banner-investors.png');
  try {
    await ch.send({ embeds: [panelEmbed(!!bn)], components: [menuRow()], files: bn ? [new AttachmentBuilder(bn, { name: 'banner.png' })] : [] });
  } catch (e) {
    console.error('فشل إرسال بنل المستثمرين:', e.message);
    await i.reply({ content: 'ما قدرت أرسل في هذا الروم (تأكد من صلاحيات البوت).', flags: EPH });
    return true;
  }
  await i.reply({ content: `تم إرسال بنل نظام المستثمرين في ${ch}`, flags: EPH });
  return true;
}

async function handleMenu(i) {
  const choice = i.values[0];
  const g = i.guild.id, u = i.user.id;
  const resetMenu = () => i.message.edit({ components: [menuRow()] }).catch(() => {});
  const err = async text => { resetMenu(); return i.reply({ embeds: [errEmbed(text)], flags: EPH }); };

  if (choice === 'reset') { await i.reply({ content: 'تم إعادة الاختيار.', flags: EPH }); return resetMenu(); }

  // الرؤية والضرائب مفتوحة حتى لو الخدمات موقوفة (عشان يقدر يسدد)
  if (choice === 'mine' || choice === 'tax') {
    const db = load();
    const lg = liteGate(db, g, u);
    if (lg.error) return err(lg.error);
    resetMenu();
    if (choice === 'mine') return i.reply({ embeds: [mineEmbed(db, g, u, lg)], flags: EPH });
    return i.reply({ embeds: [taxEmbed(lg.acct, lg.idr)], components: [taxRow(lg.acct.taxDue || 0)], flags: EPH });
  }

  const db = load();
  const gt = gate(db, g, u);
  if (gt.error) return err(gt.error);
  const I = idb(db);
  const isInv = !!I.investors[k(g, u)];

  if (choice === 'join') {
    if (isInv) return err('أنت **مستثمر** بالفعل.');
    if (gt.acct.balance < INVESTOR_FEE) return err(`لازم يكون رصيدك البنكي **${money(INVESTOR_FEE)}** على الأقل.\nرصيدك الحالي: **${money(gt.acct.balance)}**.`);
    resetMenu();
    return i.reply({
      embeds: [icard([
        '# __Become an Investor__', '## __تأكيد التسجيل كمستثمر__', LINE,
        `راح تنخصم **${money(INVESTOR_FEE)}** من رصيدك البنكي كرسوم للدولة (ما ترجع).`,
        'بعدها تقدر تستثمر فلوسك وتضيف شركة لسوق الأسهم.',
        LINE,
      ].join('\n'), [{ name: 'رصيدك الحالي', value: money(gt.acct.balance), inline: true }, { name: 'رصيدك بعد الخصم', value: money(gt.acct.balance - INVESTOR_FEE), inline: true }])],
      components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('iv_joinok').setLabel('تأكيد ودفع الرسوم').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId('iv_joinno').setLabel('إلغاء').setStyle(ButtonStyle.Secondary),
      )],
      flags: EPH,
    });
  }

  if (!isInv) return err('هذا الخيار **للمستثمرين فقط**.\nاختر **صير مستثمر** أول.');
  resetMenu();
  if (choice === 'invest') {
    return i.showModal(modal('iv_inv', 'استثمار فلوسي', [
      { id: 'what', label: 'في وش بتستثمرها؟', max: 80, placeholder: 'مثال: عقارات / ذهب / مطعم / سيارات' },
      { id: 'amount', label: `المبلغ (أقل شي ${fmt(MIN_INVEST)})`, max: 15, placeholder: `رصيدك: ${fmt(gt.acct.balance)}` },
    ]));
  }
  if (choice === 'company') {
    return i.showModal(modal('iv_co', 'إضافة شركة تداول', [
      { id: 'name', label: 'اسم الشركة', max: 40 },
      { id: 'price', label: `سعر بداية السهم (${fmt(trading.api.MIN_PRICE)} - ${fmt(trading.api.MAX_PRICE)})`, max: 10, placeholder: 'مثال: 100' },
      { id: 'sym', label: 'رمز الشركة بالإنجليزي (اختياري)', max: 5, required: false, placeholder: 'مثال: DTX' },
    ]));
  }
}

async function handleButton(i) {
  if (i.customId === 'iv_joinno') return i.update({ content: 'تم الإلغاء.', embeds: [], components: [] });
  if (i.customId === 'iv_joinok') {
    const r = opJoin(i.guild.id, i.user.id);
    if (r.error) return i.update({ embeds: [errEmbed(r.error)], components: [] });
    await i.update({
      embeds: [icard(['# __Welcome Investor__', '## __صرت مستثمر__', LINE, `مبروك يا **${r.idr.name}**، تم تسجيلك كمستثمر ودفع رسوم **${money(INVESTOR_FEE)}** للدولة.`, 'تقدر الحين تستثمر فلوسك وتضيف شركة لسوق الأسهم.', LINE].join('\n'),
        [{ name: 'رصيدك الحالي', value: money(r.acct.balance), inline: true }])],
      components: [],
    });
    return blog(i.guild, 'تسجيل مستثمر', [{ name: 'العميل', value: `<@${i.user.id}>\n${r.idr.name}`, inline: true }, { name: 'الرسوم', value: money(INVESTOR_FEE), inline: true }]);
  }
  if (i.customId === 'iv_taxpay') {
    const r = opPayTax(i.guild.id, i.user.id);
    if (r.error) return i.update({ embeds: [errEmbed(r.error)], components: [] });
    await i.update({ embeds: [taxPaidEmbed(r)], components: [] });
    return blog(i.guild, 'دفع ضرائب الدولة', [{ name: 'العميل', value: `<@${i.user.id}>\n${r.idr.name}`, inline: true }, { name: 'المدفوع', value: money(r.pay), inline: true }, { name: 'المتبقي', value: money(r.remaining), inline: true }]);
  }
}

async function handleModal(i) {
  await i.deferReply({ flags: EPH });
  const g = i.guild.id, u = i.user.id;

  if (i.customId === 'iv_inv') {
    const r = opInvest(g, u, i.fields.getTextInputValue('what'), i.fields.getTextInputValue('amount'));
    if (r.error) return i.editReply({ embeds: [errEmbed(r.error)] });
    await i.editReply({
      embeds: [icard([
        '# __Investment Started__', '## __تم تحويل المبلغ للاستثمار__', LINE,
        `عزيزي العميل **${r.idr.name}**،`,
        `قرأنا استثمارك **${r.item.what}** وصنفناه ضمن **${r.cat.name}**.`,
        'النتيجة تطلع عند انتهاء المدة: **ربح أو خسارة**، وتوصلك على الخاص.',
        LINE,
      ].join('\n'), [
        { name: 'المبلغ المستثمر', value: money(r.item.amount), inline: true },
        { name: 'مستوى الخطورة', value: r.cat.risk, inline: true },
        { name: 'تنتهي', value: stamp(r.item.maturesAt, 'R'), inline: true },
        { name: 'نطاق العائد المتوقع', value: `من ${(r.cat.min * 100).toFixed(0)}% إلى +${(r.cat.max * 100).toFixed(0)}%`, inline: true },
        { name: 'رصيدك الحالي', value: money(r.acct.balance), inline: true },
        { name: 'رقم الاستثمار', value: `\`${r.item.id}\``, inline: true },
      ])],
    });
    return blog(i.guild, 'استثمار جديد', [{ name: 'العميل', value: `<@${u}>\n${r.idr.name}`, inline: true }, { name: 'الاستثمار', value: r.item.what, inline: true }, { name: 'المبلغ', value: money(r.item.amount), inline: true }]);
  }

  if (i.customId === 'iv_co') {
    const db = load();
    const gt = gate(db, g, u);
    if (gt.error) return i.editReply({ embeds: [errEmbed(gt.error)] });
    if (!idb(db).investors[k(g, u)]) return i.editReply({ embeds: [errEmbed('هذا الخيار **للمستثمرين فقط**.')] });
    let sym = ''; try { sym = i.fields.getTextInputValue('sym'); } catch { /* فاضي */ }
    const price = Number(normDigits(i.fields.getTextInputValue('price')).replace(/[,،٬\s]/g, ''));
    const r = trading.api.addCompany(g, u, { name: i.fields.getTextInputValue('name'), sym, price });
    if (r.error) return i.editReply({ embeds: [errEmbed(r.error)] });
    trading.api.refreshBoards().catch(e => console.error('تحديث اللوحة:', e.message)); // لوحة الأسعار تتحدث فوراً
    await i.editReply({
      embeds: [icard(['# __Company Listed__', '## __تمت إضافة شركتك لسوق الأسهم__', LINE,
        `تمت إضافة **${r.co.ar}** (${r.co.sym}) لسوق الأسهم، وصارت تظهر في لوحة التداول وأي أحد يقدر يشتري أسهمها.`,
        'ارتفاع سعر السهم يرفع قيمة محفظتك فقط ولا يضيف أموالًا نقدية تلقائيًا.', LINE].join('\n'),
      [{ name: 'الشركة', value: `${r.co.sym} | ${r.co.ar}`, inline: true }, { name: 'سعر البداية', value: money(r.price), inline: true }])],
    });
    return blog(i.guild, 'تداول | شركة جديدة', [{ name: 'المستثمر', value: `<@${u}>\n${gt.idr.name}`, inline: true }, { name: 'الشركة', value: `${r.co.sym} | ${r.co.ar}`, inline: true }, { name: 'سعر البداية', value: money(r.price), inline: true }]);
  }
}

async function handle(i) {
  if (i.isChatInputCommand()) return handleCommand(i);
  if (i.isStringSelectMenu() && i.customId === 'iv_menu') { await handleMenu(i); return true; }
  if (i.isButton() && ['iv_joinok', 'iv_joinno', 'iv_taxpay'].includes(i.customId)) { await handleButton(i); return true; }
  if (i.isModalSubmit() && (i.customId === 'iv_inv' || i.customId === 'iv_co')) { await handleModal(i); return true; }
  return false;
}

function start(client) {
  setTimeout(() => settleDue(client).catch(e => console.error('تسوية الاستثمارات:', e)), 15 * 1000);
  setInterval(() => settleDue(client).catch(e => console.error('تسوية الاستثمارات:', e)), SETTLE_MS);
  console.log('نظام المستثمرين شغال');
}

module.exports = {
  commands, handle, start, closeSync,
  _t: { opJoin, opInvest, outcome, classify, settleDue, idb, CATS, INVESTOR_FEE },
};
