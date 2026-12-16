const {
  SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle, MessageFlags, PermissionFlagsBits, RoleSelectMenuBuilder,
} = require('discord.js');
const { load, save } = require('./store');

const GOLD = 0xC6A34A;
const BRAND = 'DRF SYSTEM | Drift Time';
const TEN_MIN = 10 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const LOGIN_COOLDOWN = 30 * 60 * 1000;

const commands = [
  new SlashCommandBuilder()
    .setName('نقاط-إدارة')
    .setDescription('لوحة نقاط الإداريين وتسجيل الحضور'),
  new SlashCommandBuilder()
    .setName('تعيين-رتب-تلقائية')
    .setDescription('إعداد حتى 10 رتب إدارية حسب النقاط')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder()
    .setName('تحكم-إداري')
    .setDescription('إدارة نقاط الإداريين')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
].map(c => c.toJSON());

function ensure(db) {
  db.adminPoints ||= {};
  db.adminPoints.guilds ||= {};
  return db.adminPoints;
}
function guildData(db, guildId) {
  const root = ensure(db);
  root.guilds[guildId] ||= { users: {}, sessions: {}, ranks: [] };
  const g = root.guilds[guildId];
  g.users ||= {};
  g.sessions ||= {};
  g.ranks ||= [];
  return g;
}
function userData(g, userId) {
  g.users[userId] ||= {
    points: 0, totalMessages: 0, totalLogins: 0, totalWorkPoints: 0,
    lastLoginBonusAt: 0, lastLogoutAt: 0, rankRoleId: null, history: [],
  };
  const u = g.users[userId];
  u.points = Math.max(0, Number(u.points) || 0);
  u.totalMessages = Math.max(0, Number(u.totalMessages) || 0);
  u.history ||= [];
  return u;
}
function saveDb(db) { save(db); }
function isStaff(member) {
  return !!member && (
    member.permissions?.has(PermissionFlagsBits.Administrator) ||
    member.permissions?.has(PermissionFlagsBits.ManageGuild) ||
    member.permissions?.has(PermissionFlagsBits.ManageMessages) ||
    member.permissions?.has(PermissionFlagsBits.ModerateMembers)
  );
}
function isManager(member) {
  return !!member && (
    member.permissions?.has(PermissionFlagsBits.Administrator) ||
    member.permissions?.has(PermissionFlagsBits.ManageGuild)
  );
}
function embed(title, description) {
  return new EmbedBuilder().setColor(GOLD).setAuthor({ name: BRAND })
    .setTitle(title).setDescription(description).setFooter({ text: 'DRIFT TIME • نظام نقاط الإدارة' }).setTimestamp();
}
function panel() {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId('ap:menu').setPlaceholder('اختر إجراءً من القائمة').addOptions(
      { label: 'تسجيل دخول إداري', value: 'login', description: 'بدء فترة العمل الإداري' },
      { label: 'رؤية نقاطي', value: 'mine', description: 'عرض رصيد نقاطك الإدارية' },
      { label: 'الرتبة التالية', value: 'next', description: 'معرفة الترقية القادمة' },
      { label: 'رؤية المسجلين دخول', value: 'online', description: 'عرض الإداريين على رأس العمل' },
      { label: 'تسجيل خروج', value: 'logout', description: 'إنهاء فترة العمل الحالية' },
    ),
  );
}
function controlPanel() {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId('ap:control').setPlaceholder('اختر إجراء التحكم').addOptions(
      { label: 'إضافة نقاط', value: 'add' },
      { label: 'خصم نقاط', value: 'remove' },
      { label: 'تصفير نقاط', value: 'reset' },
      { label: 'عرض نقاط إداري', value: 'view' },
    ),
  );
}
function modal(customId, title, fields) {
  const m = new ModalBuilder().setCustomId(customId).setTitle(title);
  for (const f of fields) {
    const input = new TextInputBuilder().setCustomId(f.id).setLabel(f.label)
      .setStyle(f.paragraph ? TextInputStyle.Paragraph : TextInputStyle.Short)
      .setRequired(f.required !== false);
    if (f.placeholder) input.setPlaceholder(f.placeholder);
    if (f.maxLength) input.setMaxLength(f.maxLength);
    if (f.minLength) input.setMinLength(f.minLength);
    if (f.value) input.setValue(f.value);
    m.addComponents(new ActionRowBuilder().addComponents(input));
  }
  return m;
}
function record(u, type, amount, actorId, note) {
  u.history.unshift({ type, amount, actorId, note: String(note || '').slice(0, 250), at: Date.now() });
  if (u.history.length > 50) u.history.length = 50;
}
function addPoints(g, userId, amount, reason, actorId) {
  const u = userData(g, userId);
  u.points = Math.max(0, u.points + amount);
  record(u, amount >= 0 ? 'add' : 'remove', amount, actorId, reason);
  return u;
}
function nextRank(g, points) {
  return [...g.ranks].filter(r => Number(r.points) > points).sort((a,b) => a.points-b.points)[0] || null;
}
async function syncRank(member, g, u) {
  if (!member || !Array.isArray(g.ranks)) return;
  const sorted = [...g.ranks].sort((a,b) => a.points-b.points);
  const eligible = sorted.filter(r => u.points >= Number(r.points));
  const target = eligible[eligible.length - 1] || null;
  const managedIds = new Set(sorted.map(r => r.roleId));
  const remove = member.roles.cache.filter(role => managedIds.has(role.id) && role.id !== target?.roleId).map(role => role.id);
  if (remove.length) await member.roles.remove(remove, 'تحديث الرتبة التلقائية حسب نقاط الإدارة');
  if (target && !member.roles.cache.has(target.roleId)) await member.roles.add(target.roleId, 'ترقية تلقائية حسب نقاط الإدارة');
  u.rankRoleId = target?.roleId || null;
}
async function settleSession(g, userId, now = Date.now()) {
  const session = g.sessions[userId];
  if (!session) return { ended: false };
  const u = userData(g, userId);
  if (now - Number(session.lastActivityAt || session.startedAt) >= HOUR) {
    const elapsed = Math.max(0, now - Number(session.lastActivityAt || session.startedAt));
    const periods = Math.floor(Math.max(0, Number(session.windowMessages) >= 3 ? now - Number(session.windowStart) : 0) / TEN_MIN);
    delete g.sessions[userId];
    u.lastLogoutAt = now;
    record(u, 'auto_logout', 0, 'system', 'تسجيل خروج تلقائي بعد ساعة دون رسائل');
    return { ended: true, idleMinutes: Math.floor(elapsed / 60000), periods };
  }
  while (now - Number(session.windowStart) >= TEN_MIN) {
    if (Number(session.windowMessages) >= 3) {
      u.points += 5;
      u.totalWorkPoints = (Number(u.totalWorkPoints) || 0) + 5;
      record(u, 'work', 5, 'system', 'مكافأة فترة 10 دقائق مع 3 رسائل على الأقل');
    }
    session.windowStart += TEN_MIN;
    session.windowMessages = 0;
  }
  return { ended: false };
}
async function refreshAll(client) {
  const db = load();
  const root = ensure(db);
  let changed = false;
  for (const [guildId, g] of Object.entries(root.guilds)) {
    for (const userId of Object.keys(g.sessions || {})) {
      const before = Number(g.users?.[userId]?.points) || 0;
      const result = await settleSession(g, userId);
      const after = Number(g.users?.[userId]?.points) || 0;
      if (after !== before) {
        try {
          const guild = client.guilds.cache.get(guildId) || await client.guilds.fetch(guildId);
          const member = await guild.members.fetch(userId).catch(() => null);
          if (member) await syncRank(member, g, userData(g, userId));
        } catch (e) { console.error('[ADMIN_POINTS] periodic rank sync:', e); }
      }
      if (result.ended) {
        changed = true;
        try {
          const guild = client.guilds.cache.get(guildId) || await client.guilds.fetch(guildId);
          const user = await client.users.fetch(userId);
          await user.send({ embeds: [embed('انتهاء تسجيل الدخول الإداري', 'تم تسجيل خروجك تلقائيًا بسبب عدم إرسال أي رسالة في السيرفر لمدة ساعة.')] });
        } catch {}
      }
    }
  }
  if (changed || Object.keys(root.guilds).length) saveDb(db);
}
async function handle(interaction, client) {
  if (!interaction.guild) return false;
  const guildId = interaction.guild.id;
  if (interaction.isChatInputCommand()) {
    if (interaction.commandName === 'نقاط-إدارة') {
      if (!isStaff(interaction.member)) {
        await interaction.reply({ content: 'هذا النظام مخصص للإداريين فقط.', flags: MessageFlags.Ephemeral });
        return true;
      }
      await interaction.reply({ embeds: [embed('نظام نقاط الإدارة', 'اختر الخدمة المطلوبة من القائمة.\n\n**احتساب النقاط**\n• تسجيل الدخول: 5 نقاط، مرة كل 6 ساعات.\n• كل 10 دقائق: 5 نقاط عند إرسال 3 رسائل على الأقل خلال الفترة.\n• كل 10 رسائل: نقطة إضافية.\n• ساعة دون رسائل: تسجيل خروج تلقائي.\n• بعد تسجيل الخروج، يلزم انتظار 30 دقيقة قبل تسجيل الدخول مجددًا.')], components: [panel()] });
      return true;
    }
    if (interaction.commandName === 'تعيين-رتب-تلقائية') {
      if (!isManager(interaction.member)) {
        await interaction.reply({ content: 'هذا الأمر لمدير السيرفر فقط.', flags: MessageFlags.Ephemeral }); return true;
      }
      const db = load(), g = guildData(db, guildId);
      if (g.ranks.length >= 10) {
        await interaction.reply({ content: 'وصلت للحد الأقصى: 10 رتب. احذف إعدادات الرتب الحالية قبل إضافة المزيد.', flags: MessageFlags.Ephemeral });
        return true;
      }
      const rolePicker = new ActionRowBuilder().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId('ap:rankrole')
          .setPlaceholder('اختر الرتبة الإدارية من القائمة')
          .setMinValues(1).setMaxValues(1)
      );
      await interaction.reply({
        embeds: [embed('إعداد الترقيات التلقائية', `اختر الرتبة من القائمة، ثم أدخل عدد النقاط المطلوبة لها.\n\n**الرتب المحددة:** ${g.ranks.length}/10\n${g.ranks.length ? g.ranks.map((r,i) => `${i+1}. <@&${r.roleId}> — ${r.points} نقطة`).join('\n') : 'لم تتم إضافة رتب بعد.'}`)],
        components: [rolePicker], flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    if (interaction.commandName === 'تحكم-إداري') {
      if (!isManager(interaction.member)) {
        await interaction.reply({ content: 'هذا الأمر لمدير السيرفر فقط.', flags: MessageFlags.Ephemeral }); return true;
      }
      await interaction.reply({ embeds: [embed('لوحة التحكم الإداري', 'اختر عملية لإدارة نقاط أحد الإداريين.')], components: [controlPanel()] });
      return true;
    }
  }
  if (interaction.isStringSelectMenu() && interaction.customId === 'ap:menu') {
    if (!isStaff(interaction.member)) {
      await interaction.reply({ content: 'هذا النظام مخصص للإداريين فقط.', flags: MessageFlags.Ephemeral }); return true;
    }
    const db = load(), g = guildData(db, guildId), u = userData(g, interaction.user.id);
    const choice = interaction.values[0];
    if (choice === 'login') {
      if (g.sessions[interaction.user.id]) {
        await interaction.reply({ content: 'أنت مسجل دخول بالفعل.', flags: MessageFlags.Ephemeral }); return true;
      }
      const remaining = LOGIN_COOLDOWN - (Date.now() - Number(u.lastLogoutAt || 0));
      if (remaining > 0) {
        await interaction.reply({ content: `لا يمكنك تسجيل الدخول الآن. انتظر ${Math.ceil(remaining/60000)} دقيقة بعد آخر خروج.`, flags: MessageFlags.Ephemeral }); return true;
      }
      return interaction.showModal(modal('ap:login', 'تسجيل دخول إداري', [
        { id: 'name', label: 'اسم الإداري', maxLength: 60, placeholder: interaction.user.username },
        { id: 'rank', label: 'الرتبة الإدارية', maxLength: 60, placeholder: 'مثال: مشرف' },
      ]));
    }
    if (choice === 'mine' || choice === 'next') {
      await settleSession(g, interaction.user.id);
      const n = nextRank(g, u.points);
      saveDb(db);
      const desc = choice === 'mine'
        ? `**الإداري:** <@${interaction.user.id}>\n**النقاط:** ${u.points}\n**إجمالي الرسائل المحتسبة:** ${u.totalMessages}\n**مرات تسجيل الدخول:** ${u.totalLogins}`
        : (n ? `**رتبتك القادمة:** <@&${n.roleId}>\n**النقاط المطلوبة:** ${n.points}\n**المتبقي:** ${Math.max(0,n.points-u.points)} نقطة` : 'أنت وصلت إلى أعلى رتبة محددة حاليًا.');
      await interaction.reply({ embeds: [embed(choice === 'mine' ? 'رصيد نقاطك الإدارية' : 'الترقية القادمة', desc)], flags: MessageFlags.Ephemeral });
      return true;
    }
    if (choice === 'online') {
      const entries = Object.entries(g.sessions);
      const desc = entries.length ? entries.map(([id,s]) => `**<@${id}>** — ${s.adminName || 'إداري'} | ${s.adminRank || 'بدون رتبة'} | آخر نشاط <t:${Math.floor((s.lastActivityAt||s.startedAt)/1000)}:R>`).join('\n') : 'لا يوجد إداريون مسجلون دخول حاليًا.';
      await interaction.reply({ embeds: [embed('الإداريون المسجلون دخول', desc)], flags: MessageFlags.Ephemeral });
      return true;
    }
    if (choice === 'logout') {
      const s = g.sessions[interaction.user.id];
      if (!s) { await interaction.reply({ content: 'أنت غير مسجل دخول حاليًا.', flags: MessageFlags.Ephemeral }); return true; }
      await settleSession(g, interaction.user.id);
      if (g.sessions[interaction.user.id]) {
        delete g.sessions[interaction.user.id];
        u.lastLogoutAt = Date.now();
        record(u, 'logout', 0, interaction.user.id, 'تسجيل خروج يدوي');
      }
      saveDb(db);
      await interaction.reply({ embeds: [embed('تم تسجيل الخروج', `تم إنهاء فترة العمل. رصيدك الحالي: **${u.points} نقطة**.\nيمكنك تسجيل الدخول مجددًا بعد 30 دقيقة.`)], flags: MessageFlags.Ephemeral });
      return true;
    }
  }
  if (interaction.isRoleSelectMenu() && interaction.customId === 'ap:rankrole') {
    if (!isManager(interaction.member)) { await interaction.reply({ content: 'غير مصرح لك.', flags: MessageFlags.Ephemeral }); return true; }
    const roleId = interaction.values[0];
    const role = await interaction.guild.roles.fetch(roleId).catch(() => null);
    if (!role) { await interaction.reply({ content: 'تعذر العثور على الرتبة المختارة.', flags: MessageFlags.Ephemeral }); return true; }
    const db = load(), g = guildData(db, guildId);
    if (g.ranks.length >= 10) { await interaction.reply({ content: 'وصلت للحد الأقصى: 10 رتب.', flags: MessageFlags.Ephemeral }); return true; }
    if (g.ranks.some(r => r.roleId === roleId)) { await interaction.reply({ content: 'هذه الرتبة مضافة مسبقًا.', flags: MessageFlags.Ephemeral }); return true; }
    await interaction.showModal(modal(`ap:rankpoints:${roleId}`, 'تحديد نقاط الترقية', [
      { id: 'points', label: 'كم نقطة تحتاج هذه الرتبة؟', maxLength: 9, placeholder: 'مثال: 100' },
    ]));
    return true;
  }
  if (interaction.isStringSelectMenu() && interaction.customId === 'ap:control') {
    if (!isManager(interaction.member)) { await interaction.reply({ content: 'غير مصرح لك باستخدام لوحة التحكم.', flags: MessageFlags.Ephemeral }); return true; }
    const choice = interaction.values[0];
    const titles = { add: 'إضافة نقاط', remove: 'خصم نقاط', reset: 'تصفير نقاط', view: 'عرض نقاط إداري' };
    await interaction.showModal(modal(`ap:manage:${choice}`, titles[choice], [
      { id: 'target', label: 'منشن الإداري أو ID', maxLength: 30, placeholder: '@Admin أو 123456789012345678' },
      ...(choice === 'view' ? [] : [{ id: 'amount', label: choice === 'reset' ? 'اكتب RESET للتأكيد' : 'عدد النقاط', maxLength: 10, placeholder: choice === 'reset' ? 'RESET' : 'مثال: 25' }]),
      { id: 'reason', label: 'السبب أو الملاحظة', required: choice !== 'reset', maxLength: 200, placeholder: 'سبب التعديل' },
    ]));
    return true;
  }
  if (interaction.type === 5 && interaction.customId === 'ap:login') {
    if (!isStaff(interaction.member)) { await interaction.reply({ content: 'لم تعد تملك صلاحية الإداري.', flags: MessageFlags.Ephemeral }); return true; }
    const adminName = interaction.fields.getTextInputValue('name').trim();
    const adminRank = interaction.fields.getTextInputValue('rank').trim();
    if (!adminName || !adminRank) { await interaction.reply({ content: 'اكتب اسم الإداري ورتبته.', flags: MessageFlags.Ephemeral }); return true; }
    const db = load(), g = guildData(db, guildId), u = userData(g, interaction.user.id);
    if (g.sessions[interaction.user.id]) { await interaction.reply({ content: 'أنت مسجل دخول بالفعل.', flags: MessageFlags.Ephemeral }); return true; }
    const now = Date.now();
    if (now - Number(u.lastLogoutAt || 0) < LOGIN_COOLDOWN) { await interaction.reply({ content: 'يجب الانتظار 30 دقيقة بعد تسجيل الخروج.', flags: MessageFlags.Ephemeral }); return true; }
    g.sessions[interaction.user.id] = { startedAt: now, lastActivityAt: now, windowStart: now, windowMessages: 0, adminName, adminRank, bonusMessageCount: 0 };
    u.totalLogins++;
    u.points += 5;
    u.lastLoginBonusAt = now;
    record(u, 'login', 5, interaction.user.id, 'مكافأة تسجيل الدخول');
    const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
    await syncRank(member, g, u).catch(e => console.error('[ADMIN_POINTS] rank sync:', e));
    saveDb(db);
    await interaction.reply({ embeds: [embed('تم تسجيل الدخول الإداري', `**الاسم:** ${adminName}\n**الرتبة:** ${adminRank}\n**مكافأة الدخول:** 5 نقاط\n**رصيدك:** ${u.points} نقطة`)], flags: MessageFlags.Ephemeral });
    return true;
  }
  if (interaction.type === 5 && interaction.customId.startsWith('ap:rankpoints:')) {
    if (!isManager(interaction.member)) { await interaction.reply({ content: 'غير مصرح لك.', flags: MessageFlags.Ephemeral }); return true; }
    const roleId = interaction.customId.split(':')[2];
    const pointsRaw = interaction.fields.getTextInputValue('points').trim();
    const points = Number(pointsRaw);
    if (!/^\d+$/.test(pointsRaw) || !Number.isSafeInteger(points) || points < 1 || points > 100000000) {
      await interaction.reply({ content: 'أدخل عدد نقاط صحيحًا أكبر من صفر.', flags: MessageFlags.Ephemeral }); return true;
    }
    const role = await interaction.guild.roles.fetch(roleId).catch(() => null);
    if (!role) { await interaction.reply({ content: 'الرتبة المختارة لم تعد موجودة.', flags: MessageFlags.Ephemeral }); return true; }
    const db = load(), g = guildData(db, guildId);
    if (g.ranks.length >= 10) { await interaction.reply({ content: 'وصلت للحد الأقصى: 10 رتب.', flags: MessageFlags.Ephemeral }); return true; }
    if (g.ranks.some(r => r.roleId === roleId)) { await interaction.reply({ content: 'هذه الرتبة مضافة مسبقًا.', flags: MessageFlags.Ephemeral }); return true; }
    if (g.ranks.some(r => Number(r.points) === points)) { await interaction.reply({ content: 'هذا العدد من النقاط مستخدم لرتبة أخرى. اختر عددًا مختلفًا.', flags: MessageFlags.Ephemeral }); return true; }
    g.ranks.push({ roleId, points, name: role.name });
    g.ranks.sort((a,b) => a.points-b.points);
    saveDb(db);
    await interaction.reply({ embeds: [embed('تمت إضافة رتبة تلقائية', `**الرتبة:** <@&${roleId}>\n**النقاط المطلوبة:** ${points}\n**عدد الرتب المحددة:** ${g.ranks.length}/10\n\n${g.ranks.map((r,i) => `${i+1}. <@&${r.roleId}> — **${r.points} نقطة**`).join('\n')}`)], flags: MessageFlags.Ephemeral });
    return true;
  }
  if (interaction.type === 5 && interaction.customId.startsWith('ap:manage:')) {
    if (!isManager(interaction.member)) { await interaction.reply({ content: 'غير مصرح لك.', flags: MessageFlags.Ephemeral }); return true; }
    const action = interaction.customId.split(':')[2];
    const rawTarget = interaction.fields.getTextInputValue('target').trim();
    const targetId = rawTarget.match(/\d{15,25}/)?.[0];
    if (!targetId) { await interaction.reply({ content: 'اكتب منشن صحيح أو ID صحيح.', flags: MessageFlags.Ephemeral }); return true; }
    const db = load(), g = guildData(db, guildId), u = userData(g, targetId);
    if (action === 'view') {
      await interaction.reply({ embeds: [embed('رصيد الإداري', `**العضو:** <@${targetId}>\n**النقاط:** ${u.points}\n**إجمالي الرسائل:** ${u.totalMessages}\n**مرات الدخول:** ${u.totalLogins}`)], flags: MessageFlags.Ephemeral });
      return true;
    }
    const amountRaw = interaction.fields.getTextInputValue('amount').trim();
    const reason = interaction.fields.getTextInputValue('reason')?.trim() || 'تعديل إداري';
    if (action === 'reset') {
      if (amountRaw !== 'RESET') { await interaction.reply({ content: 'اكتب RESET حرفيًا لتأكيد تصفير النقاط.', flags: MessageFlags.Ephemeral }); return true; }
      const before = u.points; u.points = 0; record(u, 'reset', -before, interaction.user.id, reason);
    } else {
      const amount = Number(amountRaw);
      if (!Number.isSafeInteger(amount) || amount < 1 || amount > 100000) { await interaction.reply({ content: 'أدخل عدد نقاط صحيحًا بين 1 و100000.', flags: MessageFlags.Ephemeral }); return true; }
      if (action === 'add') addPoints(g, targetId, amount, reason, interaction.user.id);
      else if (action === 'remove') addPoints(g, targetId, -amount, reason, interaction.user.id);
    }
    saveDb(db);
    const member = await interaction.guild.members.fetch(targetId).catch(() => null);
    if (member) await syncRank(member, g, u).catch(e => console.error('[ADMIN_POINTS] rank sync:', e));
    await interaction.reply({ embeds: [embed('تم تحديث نقاط الإداري', `**الإداري:** <@${targetId}>\n**الرصيد الجديد:** ${u.points} نقطة\n**السبب:** ${reason}`)], flags: MessageFlags.Ephemeral });
    return true;
  }
  return false;
}
async function onMessage(message) {
  try {
    if (!message.guild || message.author.bot || message.webhookId) return;
    const db = load(), g = guildData(db, message.guild.id), session = g.sessions[message.author.id];
    if (!session) return;
    const now = Date.now();
    const settled = await settleSession(g, message.author.id, now);
    if (settled.ended || !g.sessions[message.author.id]) { saveDb(db); return; }
    const s = g.sessions[message.author.id], u = userData(g, message.author.id);
    const oldPoints = u.points;
    s.lastActivityAt = now;
    s.windowMessages = (Number(s.windowMessages) || 0) + 1;
    s.bonusMessageCount = (Number(s.bonusMessageCount) || 0) + 1;
    u.totalMessages++;
    if (s.bonusMessageCount >= 10) {
      const bonuses = Math.floor(s.bonusMessageCount / 10);
      u.points += bonuses;
      s.bonusMessageCount %= 10;
      record(u, 'messages', bonuses, 'system', `مكافأة كل 10 رسائل (${bonuses} نقطة)`);
    }
    if (u.points !== oldPoints) {
      await syncRank(await message.guild.members.fetch(message.author.id).catch(() => null), g, u).catch(e => console.error('[ADMIN_POINTS] rank sync:', e));
    }
    saveDb(db);
  } catch (e) { console.error('[ADMIN_POINTS] message tracking:', e?.stack || e); }
}
function start(client) {
  setInterval(() => refreshAll(client).catch(e => console.error('[ADMIN_POINTS] session sweep:', e)), 60 * 1000);
}
module.exports = { commands, handle, onMessage, start };
