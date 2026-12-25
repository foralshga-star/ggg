// نظام التفعيل - دريفت تايم
const {
  EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle,
  ModalBuilder, TextInputBuilder, TextInputStyle, AttachmentBuilder, SlashCommandBuilder,
  PermissionFlagsBits, ChannelType, MessageFlags,
} = require('discord.js');
const { REVIEW_PING, load, save, banner, sessions } = require('./store');

/* ===================== الإعدادات ===================== */
const COLOR = 0x808080; // رصاصي
const BRAND = 'DRF SYSTEM';
const FOOTER = { text: 'DRF SYSTEM | Drift Time Activation' };
const LINE = '━━━━━━━━━━━━━━━━━━━━━━━━';
const EPH = MessageFlags.Ephemeral;
const DM_TIMEOUT = 5 * 60 * 1000;
const NICK_PREFIX = 'DT | ';
const MIN_AGE = 5, MAX_AGE = 99;

/* ===================== الأوامر ===================== */
const commands = [
  new SlashCommandBuilder().setName('تفعيل')
    .setDescription('إعداد نظام التفعيل وإرسال البنل')
    .addChannelOption(o => o.setName('روم-التفعيل').setDescription('الروم اللي ينرسل فيه إيمبيد التفعيل').setRequired(true).addChannelTypes(ChannelType.GuildText))
    .addChannelOption(o => o.setName('روم-الطلبات').setDescription('الروم اللي تنرسل فيه طلبات التفعيل').setRequired(true).addChannelTypes(ChannelType.GuildText))
    .addRoleOption(o => o.setName('رتبة-تنعطى').setDescription('الرتبة اللي تنعطى بعد القبول').setRequired(true))
    .addRoleOption(o => o.setName('رتبة-تنحذف').setDescription('الرتبة اللي تنحذف بعد القبول').setRequired(true))
    .addRoleOption(o => o.setName('رتبة-المراجعين').setDescription('الرتبة اللي تقبل وترفض (اختياري، الأدمن يقدر دايماً)'))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
].map(c => c.toJSON());

/* ===================== أدوات ===================== */
const k = (g, u) => `${g}:${u}`;
const normDigits = s => String(s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
const sleep = ms => new Promise(r => setTimeout(r, ms));
function actDb(db) { db.act ||= {}; db.act.settings ||= {}; db.act.recs ||= {}; return db.act; }
function isReviewer(member, st) {
  return member.permissions.has(PermissionFlagsBits.Administrator) || (st?.reviewerRole && member.roles.cache.has(st.reviewerRole));
}

/* ===================== واجهات ===================== */
function base() { return new EmbedBuilder().setColor(COLOR).setAuthor({ name: BRAND }).setFooter(FOOTER); }

function menuRow() {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId('act_menu').setPlaceholder('نظام التفعيل | Drift Time')
      .addOptions(
        { label: 'تقديم طلب تفعيل', value: 'start', description: 'ابدأ تفعيل حسابك بالسيرفر' },
        { label: 'إعادة الاختيار', value: 'reset', description: 'ارجع القائمة لوضعها الأول' },
      ),
  );
}

function panelEmbed(hasBanner) {
  const e = base().setTimestamp().setDescription([
    '# __Drift Time Activation__',
    '## __نظام التفعيل | دريفت تايم__',
    LINE,
    '### القوانين',
    '> ◆ اكتب **اسمك الثلاثي** الحقيقي',
    '> ◆ اكتب **عمرك الحقيقي**',
    '> ◆ اكتب **اسم حسابك في روبلوكس**، ونعرض لك صورة وجه الحساب تأكد إنه حسابك',
    '> ◆ بعد القبول يتغير اسمك بالسيرفر إلى `DT | اسم حسابك`',
    LINE,
    '__اختر من القائمة بالأسفل لبدء التفعيل__',
  ].join('\n'));
  if (hasBanner) e.setImage('attachment://banner.png');
  return e;
}

function qEmbed(step, total, title, body) {
  return base().setTitle(title).setDescription(body).setFooter({ text: `DRF SYSTEM | سؤال ${step}/${total}` });
}

function rulesDm() {
  return base().setTitle('تعليمات التفعيل').setDescription([
    'راح أسألك كم سؤال، جاوب على كل سؤال برسالة وحدة هنا بالخاص.',
    '',
    '> عندك **5 دقايق** لكل سؤال.',
    '> اكتب **اسمك الحقيقي** و**عمرك الحقيقي**.',
    '> بعدها اكتب **اسم حسابك في روبلوكس** وتأكد إن الصورة اللي تطلع لك هي صورتك.',
    '> اكتب `إلغاء` بأي وقت لإيقاف العملية.',
  ].join('\n'));
}

function reviewRow(userId) {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId(`act_review:${userId}`).setPlaceholder('اختر القرار')
      .addOptions(
        { label: 'قبول التفعيل', value: 'accept' },
        { label: 'رفض التفعيل', value: 'reject' },
        { label: 'إعادة الاختيار', value: 'reset' },
      ),
  );
}

function appEmbed(rec, statusText, withImage = true) {
  const e = base().setTitle('طلب تفعيل جديد').setTimestamp().addFields(
    { name: 'الاسم الحقيقي', value: rec.realName, inline: true },
    { name: 'العمر الحقيقي', value: String(rec.age), inline: true },
    { name: 'المتقدم', value: `<@${rec.userId}>`, inline: true },
    { name: 'حساب روبلوكس', value: `[${rec.roblox.name}](https://www.roblox.com/users/${rec.roblox.id}/profile)`, inline: true },
    { name: 'ايدي روبلوكس', value: `\`${rec.roblox.id}\``, inline: true },
    { name: 'تاريخ إنشاء الحساب', value: rec.roblox.created ? `<t:${Math.floor(new Date(rec.roblox.created).getTime() / 1000)}:D>` : 'غير معروف', inline: true },
    { name: 'من وين عرفنا', value: rec.source },
    { name: 'الطموح بالسيرفر', value: rec.ambition },
  );
  if (withImage) e.setImage('attachment://roblox.png');
  if (statusText) e.setDescription(statusText);
  return e;
}

/* ===================== روبلوكس ===================== */
async function rfetch(url, opts = {}) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 8000);
  try { return await fetch(url, { ...opts, signal: ac.signal }); } finally { clearTimeout(t); }
}

// يرجع null لو الحساب ما انلقى، ويرمي خطأ لو روبلوكس ما رد
async function lookupRoblox(name) {
  const r = await rfetch('https://users.roblox.com/v1/usernames/users', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usernames: [name], excludeBannedUsers: true }),
  });
  if (!r.ok) throw new Error(`roblox users ${r.status}`);
  const u = (await r.json()).data?.[0];
  if (!u) return null;

  let created = null;
  try {
    const r2 = await rfetch(`https://users.roblox.com/v1/users/${u.id}`);
    if (r2.ok) created = (await r2.json()).created || null;
  } catch { /* اختياري */ }

  let image = null;
  for (let n = 0; n < 3 && !image; n++) {
    try {
      const r3 = await rfetch(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${u.id}&size=420x420&format=Png&isCircular=false`);
      if (r3.ok) {
        const d = (await r3.json()).data?.[0];
        if (d?.state === 'Completed' && d.imageUrl) {
          const r4 = await rfetch(d.imageUrl);
          if (r4.ok) image = Buffer.from(await r4.arrayBuffer());
        }
      }
    } catch { /* نعيد المحاولة */ }
    if (!image) await sleep(1200);
  }
  return { id: String(u.id), name: u.name, display: u.displayName || u.name, created, image };
}

function robloxTaken(db, g, robloxId, userId) {
  return Object.values(actDb(db).recs).some(r => r.guildId === g && r.userId !== userId && r.roblox?.id === robloxId);
}

/* ===================== جلسة الخاص ===================== */
async function ask(dm, user, step, total, title, body, validate) {
  while (true) {
    await dm.send({ embeds: [qEmbed(step, total, title, body)] });
    let collected;
    try {
      collected = await dm.awaitMessages({ filter: m => m.author.id === user.id, max: 1, time: DM_TIMEOUT, errors: ['time'] });
    } catch {
      await dm.send('انتهى الوقت وانلغت العملية. ارجع اختر **تقديم طلب تفعيل** من القائمة.');
      return null;
    }
    const text = collected.first().content.trim();
    if (text === 'إلغاء' || text.toLowerCase() === 'cancel') { await dm.send('تم إلغاء العملية.'); return null; }
    const r = validate(text);
    if (r.error) { await dm.send(r.error); continue; }
    return r.value;
  }
}

async function askRoblox(dm, user, guildId, step, total) {
  while (true) {
    const uname = await ask(dm, user, step, total, 'حساب روبلوكس', 'اكتب **اسم حسابك في روبلوكس** (اليوزر نيم وليس اسم العرض).',
      t => (/^[A-Za-z0-9_]{3,20}$/.test(t) ? { value: t } : { error: 'اسم روبلوكس غير صحيح (3-20 حرف إنجليزي أو أرقام أو `_`).' }));
    if (!uname) return null;

    let info;
    try { info = await lookupRoblox(uname); } catch (e) {
      console.error('خطأ روبلوكس:', e.message);
      await dm.send('ما قدرت أتواصل مع روبلوكس الحين. اكتب اسمك مرة ثانية بعد شوي.');
      continue;
    }
    if (!info) { await dm.send('ما لقيت حساب بهذا الاسم. تأكد من الكتابة وجرب مرة ثانية.'); continue; }
    if (robloxTaken(load(), guildId, info.id, user.id)) {
      await dm.send('هذا الحساب **مستخدم مع عضو ثاني** بالتفعيل. اكتب حسابك أنت.');
      continue;
    }

    const files = info.image ? [new AttachmentBuilder(info.image, { name: 'roblox.png' })] : [];
    const e = base().setTitle('هل هذا أنت؟').setDescription([
      `الاسم: **${info.name}**`,
      `اسم العرض: **${info.display}**`,
      `الايدي: \`${info.id}\``,
      '',
      '**هل هذا حسابك في روبلوكس؟**',
    ].join('\n'));
    if (files.length) e.setImage('attachment://roblox.png');
    const msg = await dm.send({
      embeds: [e], files,
      components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('act_rb_yes').setLabel('نعم، هذا أنا').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId('act_rb_no').setLabel('لا، ليس أنا').setStyle(ButtonStyle.Secondary),
      )],
    });
    let btn;
    try {
      btn = await msg.awaitMessageComponent({ filter: i => i.user.id === user.id, time: DM_TIMEOUT });
    } catch {
      await msg.edit({ components: [] }).catch(() => {});
      await dm.send('انتهى الوقت وانلغت العملية.');
      return null;
    }
    await btn.update({ components: [] });
    if (btn.customId === 'act_rb_yes') return info;
    await dm.send('تمام، اكتب اسم حسابك الصحيح.');
  }
}

async function startActivation(user, guild, member) {
  const db = load();
  const A = actDb(db);
  const st = A.settings[guild.id];
  if (!st?.requestChannel || !st.grantRole) return { ok: false, msg: 'نظام التفعيل لسه ما انضبط. كلم الإدارة.' };
  const rec = A.recs[k(guild.id, user.id)];
  if (rec?.status === 'pending') return { ok: false, msg: 'طلب تفعيلك **قيد المراجعة**، انتظر رد الإدارة.' };
  if (rec?.status === 'accepted' && member?.roles?.cache?.has(st.grantRole)) return { ok: false, msg: 'حسابك **مفعّل** من قبل.' };
  if (sessions.has(user.id)) return { ok: false, msg: 'عندك عملية شغالة بالخاص، كملها أول.' };

  let dm;
  try {
    dm = await user.createDM();
    await dm.send({ embeds: [rulesDm()] });
  } catch {
    return { ok: false, msg: 'ما قدرت أرسل لك بالخاص. افتح الرسائل الخاصة من إعدادات الخصوصية وجرب مرة ثانية.' };
  }

  sessions.add(user.id);
  runQuestions(user, guild, dm)
    .catch(async e => {
      console.error('خطأ في التفعيل:', e);
      await dm.send('صار خطأ أثناء إرسال طلبك (غالباً البوت ما عنده صلاحية بروم الطلبات). كلم الإدارة.').catch(() => {});
    })
    .finally(() => sessions.delete(user.id));
  return { ok: true, msg: 'تم إرسال الأسئلة لك بالخاص، شيك على رسائلك.' };
}

async function runQuestions(user, guild, dm) {
  const T = 5;
  const parts = t => t.split(/\s+/).filter(Boolean);

  const realName = await ask(dm, user, 1, T, 'الاسم الحقيقي', 'اكتب **اسمك الثلاثي الحقيقي**.', t => {
    const p = parts(t);
    if (p.length < 3) return { error: 'لازم الاسم يكون **ثلاثي** (ثلاث كلمات).' };
    if (!p.every(x => /^[\p{L}'-]{2,}$/u.test(x))) return { error: 'الاسم لازم يكون حروف فقط بدون أرقام أو رموز.' };
    return { value: p.join(' ') };
  });
  if (!realName) return;

  const age = await ask(dm, user, 2, T, 'العمر الحقيقي', 'اكتب **عمرك الحقيقي** بالأرقام.', t => {
    const n = Number(normDigits(t));
    if (!Number.isInteger(n)) return { error: 'اكتب العمر بالأرقام فقط.' };
    if (n < MIN_AGE || n > MAX_AGE) return { error: 'اكتب عمر منطقي.' };
    return { value: n };
  });
  if (!age) return;

  const roblox = await askRoblox(dm, user, guild.id, 3, T);
  if (!roblox) return;

  const source = await ask(dm, user, 4, T, 'من وين عرفتنا', 'من وين **عرفت السيرفر**؟', t =>
    t.length < 2 ? { error: 'اكتب إجابة أوضح.' } : t.length > 200 ? { error: 'الحد الأقصى 200 حرف.' } : { value: t });
  if (!source) return;

  const ambition = await ask(dm, user, 5, T, 'الطموح', 'وش **طموحك في السيرفر**؟', t =>
    t.length < 3 ? { error: 'اكتب طموح أوضح.' } : t.length > 300 ? { error: 'الحد الأقصى 300 حرف.' } : { value: t });
  if (!ambition) return;

  // تحقق أخير قبل الإرسال
  const db = load();
  const A = actDb(db);
  const st = A.settings[guild.id];
  if (!st?.requestChannel) { await dm.send('روم الطلبات ما انحدد. كلم الإدارة.'); return; }
  if (A.recs[k(guild.id, user.id)]?.status === 'pending') { await dm.send('عندك طلب قيد المراجعة بالفعل.'); return; }
  if (robloxTaken(db, guild.id, roblox.id, user.id)) { await dm.send('هذا حساب روبلوكس صار مستخدم مع عضو ثاني. كلم الإدارة.'); return; }

  const rec = {
    userId: user.id, guildId: guild.id, realName, age, source, ambition, status: 'pending', at: new Date().toISOString(),
    roblox: { id: roblox.id, name: roblox.name, display: roblox.display, created: roblox.created },
  };
  const channel = await guild.channels.fetch(st.requestChannel);
  const sent = await channel.send({
    ...REVIEW_PING, // منشن للإدارة
    embeds: [appEmbed(rec, null, !!roblox.image)],
    files: roblox.image ? [new AttachmentBuilder(roblox.image, { name: 'roblox.png' })] : [],
    components: [reviewRow(user.id)],
  });
  rec.messageId = sent.id;
  const fresh = load();
  actDb(fresh).recs[k(guild.id, user.id)] = rec;
  save(fresh);

  await dm.send({
    embeds: [base().setDescription('# __تم إرسال طلبك__\nانتظر قبول **المسؤولين**.')],
  });
}

/* ===================== التفاعلات ===================== */
async function handleCommand(i) {
  if (i.commandName !== 'تفعيل') return false;
  const g = i.guild;
  const panelCh = i.options.getChannel('روم-التفعيل');
  const reqCh = i.options.getChannel('روم-الطلبات');
  const grant = i.options.getRole('رتبة-تنعطى');
  const remove = i.options.getRole('رتبة-تنحذف');
  const rev = i.options.getRole('رتبة-المراجعين');
  if (grant.id === remove.id) {
    await i.reply({ content: 'الرتبة اللي تنعطى لازم تختلف عن الرتبة اللي تنحذف.', flags: EPH });
    return true;
  }

  const db = load();
  const A = actDb(db);
  A.settings[g.id] = {
    ...A.settings[g.id], panelChannel: panelCh.id, requestChannel: reqCh.id, grantRole: grant.id, removeRole: remove.id,
    ...(rev ? { reviewerRole: rev.id } : {}),
  };
  save(db);

  const bn = banner('banner-activation.png');
  try {
    await panelCh.send({
      embeds: [panelEmbed(!!bn)], components: [menuRow()],
      files: bn ? [new AttachmentBuilder(bn, { name: 'banner.png' })] : [],
    });
  } catch (e) {
    console.error('فشل إرسال بنل التفعيل:', e.message);
    await i.reply({ content: 'تم حفظ الإعدادات لكن ما قدرت أرسل البنل في الروم (تأكد من صلاحيات البوت).', flags: EPH });
    return true;
  }

  // تنبيهات على صلاحيات البوت
  const warns = [];
  const me = g.members?.me;
  if (me) {
    if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) warns.push('البوت ما عنده صلاحية **Manage Roles**.');
    if (!me.permissions.has(PermissionFlagsBits.ManageNicknames)) warns.push('البوت ما عنده صلاحية **Manage Nicknames** (لتغيير الأسماء).');
    if (grant.editable === false) warns.push(`رتبة ${grant} أعلى من رتبة البوت أو مو قابلة للتعديل.`);
    if (remove.editable === false) warns.push(`رتبة ${remove} أعلى من رتبة البوت أو مو قابلة للتعديل.`);
  }
  await i.reply({
    embeds: [base().setTitle('تم إعداد نظام التفعيل').setDescription([
      `البنل: ${panelCh}`,
      `روم الطلبات: ${reqCh}`,
      `الرتبة اللي تنعطى: ${grant}`,
      `الرتبة اللي تنحذف: ${remove}`,
      `المراجعين: ${rev ? rev : (A.settings[g.id].reviewerRole ? `<@&${A.settings[g.id].reviewerRole}>` : 'الأدمن فقط')}`,
      ...(warns.length ? ['', '**تنبيهات:**', ...warns.map(w => `> ${w}`)] : []),
    ].join('\n'))],
    flags: EPH,
  });
  return true;
}

async function handleMenu(i) {
  const resetMenu = () => i.message.edit({ components: [menuRow()] }).catch(() => {});
  if (i.values[0] === 'reset') {
    await i.reply({ content: 'تم إعادة الاختيار.', flags: EPH });
    return resetMenu();
  }
  await i.deferReply({ flags: EPH });
  const r = await startActivation(i.user, i.guild, i.member);
  await i.editReply(r.msg);
  return resetMenu();
}

async function handleReview(i, client) {
  const userId = i.customId.split(':')[1];
  const g = i.guild;
  const db0 = load();
  const st = actDb(db0).settings[g.id];
  if (!isReviewer(i.member, st)) return i.reply({ content: 'ما عندك صلاحية المراجعة.', flags: EPH });

  const choice = i.values[0];
  if (choice === 'reset') return i.update({ components: [reviewRow(userId)] });

  if (choice === 'reject') {
    return i.showModal(new ModalBuilder().setCustomId(`act_reject:${userId}`).setTitle('سبب رفض التفعيل')
      .addComponents(new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('reason').setLabel('اكتب سبب الرفض')
          .setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(500))));
  }

  // قبول
  await i.deferUpdate();
  const db = load();
  const A = actDb(db);
  const rec = A.recs[k(g.id, userId)];
  if (!rec || rec.status !== 'pending') {
    await i.editReply({ components: [] });
    return i.followUp({ content: 'هذا الطلب انتهى أو انحذف.', flags: EPH });
  }
  rec.status = 'accepted'; rec.reviewedBy = i.user.id; rec.acceptedAt = new Date().toISOString();
  save(db);

  const warns = [];
  const member = await g.members.fetch(userId).catch(() => null);
  if (!member) {
    warns.push('العضو مو موجود بالسيرفر حالياً، ما انعطى رتبة ولا تغير اسمه.');
  } else {
    if (st?.grantRole) await member.roles.add(st.grantRole).catch(() => warns.push('تعذر إعطاء الرتبة (تأكد من صلاحيات البوت وترتيب الرتب).'));
    if (st?.removeRole) await member.roles.remove(st.removeRole).catch(() => warns.push('تعذر سحب الرتبة (تأكد من صلاحيات البوت وترتيب الرتب).'));
    await member.setNickname(`${NICK_PREFIX}${rec.roblox.name}`.slice(0, 32), 'تفعيل').catch(() => warns.push('تعذر تغيير الاسم (صلاحية Manage Nicknames أو رتبة العضو أعلى من البوت).'));
  }

  const user = await client.users.fetch(userId).catch(() => null);
  await user?.send({
    embeds: [base().setTitle('تم قبول تفعيلك').setDescription(
      `**تم قبول تفعيلك في دريفت تايم!**\nتم تغيير اسمك إلى \`${NICK_PREFIX}${rec.roblox.name}\`.\nنتمنى لك وقت ممتع.`)],
  }).catch(() => {});

  const status = `**تم القبول** بواسطة ${i.user}${warns.length ? `\n${warns.map(w => `> تنبيه: ${w}`).join('\n')}` : ''}`;
  return i.editReply({ content: '', embeds: [appEmbed(rec, status, hasImage(i))], components: [] });
}

const hasImage = i => !!i.message?.embeds?.[0]?.image;

async function handleReject(i, client) {
  const userId = i.customId.split(':')[1];
  const g = i.guild;
  const db = load();
  const A = actDb(db);
  if (!isReviewer(i.member, A.settings[g.id])) return i.reply({ content: 'ما عندك صلاحية المراجعة.', flags: EPH });
  const reason = i.fields.getTextInputValue('reason').trim();
  const rec = A.recs[k(g.id, userId)];
  if (!rec || rec.status !== 'pending') return i.reply({ content: 'هذا الطلب انتهى أو انحذف.', flags: EPH });

  await i.deferUpdate();
  delete A.recs[k(g.id, userId)]; // يقدر يقدم من جديد
  save(db);

  const user = await client.users.fetch(userId).catch(() => null);
  await user?.send({
    embeds: [base().setTitle('تم رفض تفعيلك').setDescription(
      `**تم رفض طلب تفعيلك.**\n\n**السبب:**\n> ${reason}\n\nتقدر تقدم من جديد من قائمة **نظام التفعيل**.`)],
  }).catch(() => {});

  return i.editReply({
    content: '',
    embeds: [appEmbed(rec, `**تم الرفض** بواسطة ${i.user}\n**السبب:** ${reason}`, hasImage(i))],
    components: [],
  });
}

async function handle(i, client) {
  if (i.isChatInputCommand()) return handleCommand(i);
  if (i.isStringSelectMenu()) {
    if (i.customId === 'act_menu') { await handleMenu(i); return true; }
    if (i.customId.startsWith('act_review:')) { await handleReview(i, client); return true; }
    return false;
  }
  if (i.isModalSubmit() && i.customId.startsWith('act_reject:')) { await handleReject(i, client); return true; }
  return false;
}

module.exports = { commands, handle, _t: { lookupRoblox } };

// طلب التفعيل من الموقع (نفس شروط ورسالة المراجعة حق البوت)
module.exports.submitFromWeb = async (guild, member, f) => {
  const u = member.id, id = k(guild.id, u);
  const db = load(); const A = actDb(db); const st = A.settings[guild.id];
  if (!st?.requestChannel || !st.grantRole) return 'نظام التفعيل لسه ما انضبط.';
  if (A.recs[id]?.status === 'pending') return 'طلب تفعيلك قيد المراجعة.';
  if (A.recs[id]?.status === 'accepted' && member.roles.cache.has(st.grantRole)) return 'حسابك مفعل من قبل.';
  const realName = String(f.realName || '').trim().split(/\s+/).join(' '), age = Number(normDigits(String(f.age || '')));
  const source = String(f.source || '').trim(), ambition = String(f.ambition || '').trim();
  if (realName.split(' ').length < 3 || !/^[\p{L}' -]+$/u.test(realName) || realName.length > 80) return 'اكتب اسمك الثلاثي بالحروف.';
  if (!Number.isInteger(age) || age < MIN_AGE || age > MAX_AGE) return 'اكتب عمر منطقي.';
  if (source.length < 2 || source.length > 200 || ambition.length < 3 || ambition.length > 300) return 'اكتب إجابة أوضح في (من وين عرفتنا) و(الطموح).';
  const roblox = await lookupRoblox(String(f.roblox || '').trim().slice(0, 30));
  if (!roblox) return 'ما لقيت حساب روبلوكس بهذا الاسم.';
  if (robloxTaken(load(), guild.id, roblox.id, u)) return 'حساب روبلوكس مستخدم مع عضو ثاني.';
  const rec = { userId: u, guildId: guild.id, realName, age, source, ambition, status: 'pending', at: new Date().toISOString(),
    roblox: { id: roblox.id, name: roblox.name, display: roblox.display, created: roblox.created } };
  const channel = await guild.channels.fetch(st.requestChannel);
  const sent = await channel.send({ ...REVIEW_PING, embeds: [appEmbed(rec, null, !!roblox.image)],
    files: roblox.image ? [new AttachmentBuilder(roblox.image, { name: 'roblox.png' })] : [], components: [reviewRow(u)] });
  rec.messageId = sent.id;
  const fresh = load(); actDb(fresh).recs[id] = rec; save(fresh);
  return 'انرسل طلب التفعيل للإدارة.';
};
