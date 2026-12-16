// نظام الرول لسيرفر ER:LC: /فتح-رول  /قفل-رول  /تصويت-رول
// يحتاج في Railway → Variables:  ERLC_API_KEY  (مفتاح السيرفر من إعدادات ER:LC)
// اختياري (احتياط لو تعطل الـ API):  ERLC_SERVER_NAME  و  ERLC_SERVER_CODE
const fs = require('fs');
const path = require('path');
const {
  SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder,
  ButtonStyle, AttachmentBuilder, PermissionFlagsBits, MessageFlags,
} = require('discord.js');
const { load, save } = require('./store');

const EPH = MessageFlags.Ephemeral;
const COLOR = 0x808080; // رصاصي
const FOOTER = { text: 'DRF SYSTEM | Drift Time ER:LC' };
const EVERYONE = { content: '@everyone', allowedMentions: { parse: ['everyone'] } };
const API_URL = 'https://api.policeroleplay.community/v2/server?Players=true&Staff=true&JoinLogs=true';

/* ===================== الأوامر ===================== */
const mk = (name, desc) => new SlashCommandBuilder().setName(name).setDescription(desc)
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator).setDMPermission(false);
const commands = [
  mk('فتح-رول', 'فتح الرول وإعلانه مع معلومات السيرفر (ER:LC)'),
  mk('قفل-رول', 'قفل الرول وإرسال الشكر مع عدد اللي دخلوا'),
  mk('تصويت-رول', 'فتح تصويت: مين يبي يلعب رول؟'),
].map(c => c.toJSON());

function canManage(i) {
  const owners = String(process.env.OWNER_ID || '').split(',').map(s => s.trim()).filter(Boolean);
  return i.memberPermissions?.has(PermissionFlagsBits.Administrator) || owners.includes(i.user.id);
}

/* ===================== البنرات (رصاصي وأسود) ===================== */
function findFile(dir, name) {
  const a = path.join(__dirname, dir, name);
  if (fs.existsSync(a)) return a;
  const b = path.join(__dirname, name);
  return fs.existsSync(b) ? b : a;
}
const esc = s => String(s).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));

const BANNERS = {
  open: { title: 'تم فتح رول', sub: 'دريفت تايم', en: 'DRIFT TIME  •  ROLEPLAY OPEN' },
  vote: { title: 'تصويت رول', sub: 'دريفت تايم', en: 'DRIFT TIME  •  ROLEPLAY VOTE' },
  close: { title: 'تم قفل رول', sub: 'دريفت تايم', en: 'DRIFT TIME  •  ROLEPLAY CLOSED' },
};
function bannerSvg(b) {
  const W = 1200, H = 420;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="DejaVu Sans">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#46474a"/><stop offset=".5" stop-color="#242527"/><stop offset="1" stop-color="#0d0d0e"/></linearGradient>
    <linearGradient id="bar" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7d7f82"/><stop offset=".5" stop-color="#d4d6d9"/><stop offset="1" stop-color="#7d7f82"/></linearGradient>
  </defs>
  <rect width="${W}" height="${H}" rx="26" fill="url(#bg)"/>
  <rect x="12" y="12" width="${W - 24}" height="${H - 24}" rx="20" fill="none" stroke="#9a9c9f" stroke-width="2"/>
  <rect x="22" y="22" width="${W - 44}" height="${H - 44}" rx="14" fill="none" stroke="#5d5f62" stroke-width="1"/>
  <g fill="none" stroke="#ffffff" opacity="0.05" stroke-width="2">
    <circle cx="140" cy="210" r="90"/><circle cx="140" cy="210" r="140"/><circle cx="140" cy="210" r="190"/>
    <circle cx="1060" cy="210" r="90"/><circle cx="1060" cy="210" r="140"/><circle cx="1060" cy="210" r="190"/>
  </g>
  <rect x="300" y="58" width="600" height="6" rx="3" fill="url(#bar)"/>
  <polygon points="570,128 576,92 592,112 600,86 608,112 624,92 630,128" fill="#c9cbce"/>
  <text x="600" y="222" text-anchor="middle" font-size="86" font-weight="bold" fill="#f4f4f4">${esc(b.title)}</text>
  <text x="600" y="284" text-anchor="middle" font-size="46" font-weight="bold" fill="#b9bbbe">${esc(b.sub)}</text>
  <line x1="380" y1="310" x2="820" y2="310" stroke="#9a9c9f" stroke-width="2"/>
  <polygon points="600,304 607,310 600,316 593,310" fill="#c9cbce"/>
  <text x="600" y="346" text-anchor="middle" font-size="20" fill="#8e9093" letter-spacing="4">${esc(b.en)}</text>
  <rect x="300" y="${H - 46}" width="600" height="6" rx="3" fill="url(#bar)"/>
</svg>`;
}
const bannerCache = {};
function bannerPng(kind) {
  if (bannerCache[kind]) return bannerCache[kind];
  const { Resvg } = require('@resvg/resvg-js');
  const png = new Resvg(bannerSvg(BANNERS[kind]), {
    font: {
      fontFiles: [findFile('fonts', 'DejaVuSans.ttf'), findFile('fonts', 'DejaVuSans-Bold.ttf')],
      loadSystemFonts: false, defaultFontFamily: 'DejaVu Sans',
    },
    fitTo: { mode: 'width', value: 1200 },
  }).render().asPng();
  return (bannerCache[kind] = png);
}
const bannerFile = kind => new AttachmentBuilder(bannerPng(kind), { name: `rp-${kind}.png` });

/* ===================== ER:LC API ===================== */
let cache = { at: 0, data: null };

// ينظف المفتاح: يشيل المسافات وعلامات التنصيص وكلمة Server-Key لو انلصقت مع المفتاح بالغلط
function cleanKey(v) {
  let k = String(v || '');
  for (let n = 0; n < 3; n++) {
    k = k.trim()
      .replace(/^["'`]+|["'`]+$/g, '')
      .replace(/^(server-?key|authorization)\s*[:=]\s*/i, '');
  }
  return k.replace(/\s+/g, '');
}

// يحدد السبب الحقيقي من رد الـ API بدل ما كل شي يطلع "المفتاح غلط"
function explainFailure(status, raw) {
  const code = Number(raw?.code ?? raw?.errorCode);
  if (code === 2000) return 'المفتاح ما انرسل مع الطلب';
  if (code === 2001) return 'صيغة المفتاح غلط، انسخه من إعدادات السيرفر بدون مسافات ولا علامات تنصيص';
  if (code === 2002) return 'المفتاح منتهي أو مو تبع هذا السيرفر، اسحب مفتاح جديد من إعدادات السيرفر';
  if (code === 2003 || code === 2004) return 'المفتاح محظور أو مو مقبول من ER:LC';
  if (code === 3002 || status === 422) return 'سيرفر ER:LC مقفل أو فاضي (ما فيه أحد داخله)';
  if (code === 4001 || status === 429) return 'الـ API يحدد عدد الطلبات، جرب بعد شوي';
  if (code === 1001 || code === 1002) return 'فيه مشكلة من جهة روبلوكس أو ER:LC، جرب بعد شوي';
  if (code === 9998) return 'ER:LC يقول إن المصدر محظور على هذا المفتاح (9998)، تأكد إن المفتاح تبع نفس السيرفر اللي فاتحه الحين';
  if (code === 9999) return 'ER:LC حدّث الـ API وهذا الإصدار ما عاد يشتغل، لازم تحديث للكود';
  if (!Number.isFinite(code) && (status === 401 || status === 403)) {
    return `الطلب انرفض (HTTP ${status}) من غير رد من ER:LC، غالباً حماية الموقع حاجبة عنوان الاستضافة، مو غلط في المفتاح`;
  }
  if (status === 401 || status === 403) return `الـ API رفض الطلب (HTTP ${status}، كود ${show(Number.isFinite(code) ? code : null)})`;
  return `رد غير متوقع من الـ API (HTTP ${status}${Number.isFinite(code) ? `، كود ${code}` : ''})`;
}

const BASE = 'https://api.policeroleplay.community';
// أخطاء ما ينفع معها نجرب مسار ثاني: مفتاح غلط، سيرفر مقفل، حد الطلبات
const STOP_CODES = [2000, 2001, 2002, 2003, 2004, 3002, 4001];

async function call(url, key) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 10000);
  try {
    const res = await fetch(url, { headers: { 'Server-Key': key, Accept: 'application/json' }, signal: ctl.signal });
    const text = await res.text().catch(() => '');
    let raw = null;
    try { raw = JSON.parse(text); } catch {}
    return { status: res.status, ok: res.ok && raw && typeof raw === 'object', raw, text };
  } finally { clearTimeout(t); }
}
const stopHere = r => {
  const code = Number(r.raw?.code ?? r.raw?.errorCode);
  return r.status === 422 || r.status === 429 || STOP_CODES.includes(code);
};
const logFail = (tag, r) => console.error(`[DRF RP] ${tag}: HTTP ${r.status} | ${String(r.text).replace(/\s+/g, ' ').slice(0, 300)}`);

async function fetchRaw(key) {
  // 1) الإصدار 2 بكل البيانات
  let r = await call(API_URL, key);
  if (r.ok) return { raw: r.raw, src: 'v2' };
  logFail('v2 كامل', r);
  if (stopHere(r)) return { fail: r };
  // 2) الإصدار 2 باللاعبين فقط
  const r2 = await call(`${BASE}/v2/server?Players=true`, key);
  if (r2.ok) { console.log('[DRF RP] اشتغل v2 باللاعبين فقط'); return { raw: r2.raw, src: 'v2-min' }; }
  logFail('v2 لاعبين فقط', r2);
  if (stopHere(r2)) return { fail: r2 };
  // 3) الإصدار 1 (ثلاث طلبات)
  const [sv, pl, jl] = await Promise.all([
    call(`${BASE}/v1/server`, key), call(`${BASE}/v1/server/players`, key), call(`${BASE}/v1/server/joinlogs`, key),
  ]);
  if (sv.ok) {
    console.log('[DRF RP] اشتغل v1');
    const raw = { ...sv.raw, Players: Array.isArray(pl.raw) ? pl.raw : undefined, JoinLogs: Array.isArray(jl.raw) ? jl.raw : undefined };
    return { raw, src: 'v1' };
  }
  logFail('v1', sv);
  return { fail: r };
}

async function fetchServer(force) {
  const key = cleanKey(process.env.ERLC_API_KEY);
  if (!key) return { ok: false, reason: 'متغير ERLC_API_KEY مو موجود في Railway → Variables' };
  if (!force && cache.data && Date.now() - cache.at < 10000) return cache.data;
  try {
    const got = await fetchRaw(key);
    if (got.fail) return { ok: false, reason: explainFailure(got.fail.status, got.fail.raw) };
    const out = { ok: true, ...summarize(got.raw), raw: got.raw };
    cache = { at: Date.now(), data: out };
    return out;
  } catch (e) {
    console.error('[DRF RP] تعذر الاتصال بـ ER:LC API:', e?.message || e);
    return { ok: false, reason: e?.name === 'AbortError' ? 'الـ API تأخر وما رد' : 'ما قدرت أتصل بالـ API' };
  }
}

const nameOf = s => String(s || '').split(':')[0] || '—';
function summarize(raw) {
  const players = Array.isArray(raw.Players) ? raw.Players : null;
  const team = p => String(p?.Team || '').toLowerCase();
  const isStaff = p => { const perm = String(p?.Permission || '').toLowerCase(); return !!perm && perm !== 'normal'; };
  const list = players || [];
  const staff = list.filter(isStaff);
  return {
    name: raw.Name || process.env.ERLC_SERVER_NAME || null,
    code: raw.JoinKey || process.env.ERLC_SERVER_CODE || null,
    current: Number.isFinite(raw.CurrentPlayers) ? raw.CurrentPlayers : (players ? players.length : null),
    max: Number.isFinite(raw.MaxPlayers) ? raw.MaxPlayers : null,
    inMap: players ? players.length : (Number.isFinite(raw.CurrentPlayers) ? raw.CurrentPlayers : null),
    staffOnline: players ? staff.length : null,
    staffNames: staff.map(p => `${nameOf(p.Player)} (${p.Permission})`),
    police: players ? list.filter(p => ['police', 'sheriff'].includes(team(p))).length : null,
    civilians: players ? list.filter(p => team(p) === 'civilian').length : null,
    joinLogs: Array.isArray(raw.JoinLogs) ? raw.JoinLogs : null,
  };
}
const show = v => (v === null || v === undefined ? 'غير متاح' : String(v));

// تنبيه مالك البوت بالخاص لو ناقص اسم السيرفر أو الكود
let lastOwnerPing = 0;
async function notifyOwner(client, text) {
  if (Date.now() - lastOwnerPing < 30 * 60 * 1000) return; // مرة كل نص ساعة بس عشان ما نزعجه
  lastOwnerPing = Date.now();
  try {
    await client.application.fetch();
    const o = client.application.owner;
    const user = o && (o.ownerId ? await client.users.fetch(o.ownerId) : o);
    if (user?.send) await user.send(text);
  } catch (e) { console.error('[DRF RP] تعذر تنبيه مالك البوت:', e?.message || e); }
}
const missingText = reason => '**نظام الرول (ER:LC)**: ناقصني **اسم السيرفر** و**كود السيرفر**.\n'
  + `السبب: ${reason}\n`
  + 'الحل: ضيف في Railway → Variables المتغير `ERLC_API_KEY` (مفتاح السيرفر)، أو حط `ERLC_SERVER_NAME` و`ERLC_SERVER_CODE` يدوي، وبعدها جرب الأمر مرة ثانية.';

/* ===================== حالة الرول ===================== */
function rpState(db, g) { db.rp ||= {}; db.rp[g] ||= { open: false, vote: null }; return db.rp[g]; }

/* ===================== الرسائل ===================== */
function openEmbed(d, by) {
  const full = d.current !== null && d.max ? `${d.current} / ${d.max}` : show(d.current);
  return new EmbedBuilder().setColor(COLOR)
    .setDescription('# __تم فتح رول__\n**دريفت تايم**: السيرفر مفتوح، حياكم الله! اختار من القائمة اللي تحت.')
    .addFields(
      { name: 'اسم السيرفر', value: `**${show(d.name)}**`, inline: true },
      { name: 'كود السيرفر', value: `**${show(d.code)}**`, inline: true },
      { name: 'عدد اللاعبين', value: `**${full}**`, inline: true },
      { name: 'الموجودين في الماب', value: `**${show(d.inMap)}**`, inline: true },
      { name: 'الرقابة (أدمن)', value: `**${show(d.staffOnline)}**`, inline: true },
      { name: 'العساكر', value: `**${show(d.police)}**`, inline: true },
      { name: 'المواطنين', value: `**${show(d.civilians)}**`, inline: true },
    )
    .setImage('attachment://rp-open.png')
    .setFooter({ text: by ? `${FOOTER.text} • فتحه ${by}` : FOOTER.text }).setTimestamp();
}
function openMenu() {
  return new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('rp_open_menu')
    .setPlaceholder('اختر من القائمة')
    .addOptions(
      { label: 'تحديث الإحصائيات', value: 'refresh', description: 'يحدّث عدد اللاعبين والعساكر والمواطنين' },
      { label: 'كود السيرفر وطريقة الدخول', value: 'code', description: 'يعرض لك الكود وخطوات الدخول' },
      { label: 'الرقابة المتواجدة', value: 'staff', description: 'أسماء الرقابة اللي داخل الماب الحين' },
    ));
}
function voteEmbed(count) {
  return new EmbedBuilder().setColor(COLOR)
    .setDescription('# __تصويت رول__\n**اختار من القائمة اللي تحت.**\n\n**تصويت للعب رول**\n**إعادة اختيار**: لو غيرت رايك')
    .addFields({ name: 'عدد المصوتين', value: `**${count}**`, inline: true })
    .setImage('attachment://rp-vote.png').setFooter(FOOTER).setTimestamp();
}
function voteComponents() {
  return [
    new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('rp_vote_menu').setPlaceholder('اختر من القائمة')
      .addOptions(
        { label: 'تصويت للعب رول', value: 'play', description: 'صوّت إنك تبي تلعب رول' },
        { label: 'إعادة اختيار', value: 'reset', description: 'تلغي تصويتك وتختار من جديد' },
      )),
    new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('rp_vote_count').setLabel('اضغط هنا لعرض عدد المصوتين').setStyle(ButtonStyle.Secondary)),
  ];
}
function closeEmbed(joined, by) {
  return new EmbedBuilder().setColor(COLOR)
    .setDescription('# __تم قفل رول__\n**مشكورين** على حضوركم ومشاركتكم في **دريفت تايم**، نشوفكم على خير في الرول الجاي!')
    .addFields({ name: 'عدد الأعضاء اللي دخلوا الرول', value: `**${show(joined)}**`, inline: true })
    .setImage('attachment://rp-close.png')
    .setFooter({ text: by ? `${FOOTER.text} • قفله ${by}` : FOOTER.text }).setTimestamp();
}

/* ===================== الأوامر ===================== */
async function sendToChannel(i, payload) {
  const ch = i.channel || await i.client.channels.fetch(i.channelId);
  return ch.send({ ...EVERYONE, ...payload, allowedMentions: EVERYONE.allowedMentions });
}

async function cmdOpen(i, client) {
  await i.deferReply({ flags: EPH });
  const d = await fetchServer(true);
  let data = d;
  if (!d.ok) {
    const name = process.env.ERLC_SERVER_NAME || null, code = process.env.ERLC_SERVER_CODE || null;
    if (!name || !code) await notifyOwner(client, missingText(d.reason));
    if (!name && !code) {
      return i.editReply({ content: `ما قدرت أجيب بيانات السيرفر (${d.reason}).\nنبهت **مالك البوت** إن ناقص اسم السيرفر وكوده، والرول ما انفتح.` });
    }
    data = { ok: false, name, code, current: null, max: null, inMap: null, staffOnline: null, police: null, civilians: null };
  } else if (!d.name || !d.code) {
    await notifyOwner(client, missingText('الـ API ما رجّع الاسم أو الكود'));
  }
  try {
    const msg = await sendToChannel(i, { embeds: [openEmbed(data, i.user.tag)], files: [bannerFile('open')], components: [openMenu()] });
    const db = load(); const st = rpState(db, i.guild.id);
    st.open = true; st.openedAt = Date.now(); st.openedBy = i.user.id; st.openedByTag = i.user.tag; st.joined = {}; st.channelId = msg.channelId || i.channelId; st.messageId = msg.id;
    save(db);
    return i.editReply({ content: data.ok ? 'أبشر، انفتح الرول وانرسل الإعلان.' : `انفتح الرول، بس الإحصائيات مو متوفرة (${d.reason}).` });
  } catch (e) {
    console.error('[DRF RP] فشل إرسال إعلان فتح الرول:', e);
    return i.editReply({ content: 'ما قدرت أرسل الإعلان في هذا الروم. تأكد إن البوت يقدر يرسل رسايل ويمنشن @everyone هنا.' });
  }
}

async function cmdVote(i) {
  await i.deferReply({ flags: EPH });
  try {
    const msg = await sendToChannel(i, { embeds: [voteEmbed(0)], files: [bannerFile('vote')], components: voteComponents() });
    const db = load(); const st = rpState(db, i.guild.id);
    st.vote = { channelId: msg.channelId || i.channelId, messageId: msg.id, voters: {}, createdAt: Date.now() };
    save(db);
    return i.editReply({ content: 'أبشر، انرسل التصويت.' });
  } catch (e) {
    console.error('[DRF RP] فشل إرسال التصويت:', e);
    return i.editReply({ content: 'ما قدرت أرسل التصويت في هذا الروم. تأكد من صلاحيات البوت.' });
  }
}

async function cmdClose(i, client) {
  await i.deferReply({ flags: EPH });
  const db = load(); const st = rpState(db, i.guild.id);
  const since = st.open && st.openedAt ? st.openedAt : Date.now() - 6 * 3600 * 1000;
  const d = await fetchServer(true);
  let joined = null;
  if (d.ok && d.joinLogs) {
    const set = new Set();
    for (const e of d.joinLogs) {
      if (e && e.Join === true && Number(e.Timestamp) * 1000 >= since) set.add(String(e.Player));
    }
    joined = set.size;
    if (!set.size) { const tr = Object.keys(st.joined || {}).length; joined = tr || d.current || 0; }
  } else if (d.ok) { const tr = Object.keys(st.joined || {}).length; joined = tr || d.current; }
  if (joined === null || (d.ok && !d.joinLogs && !d.current)) {
    const tracked = Object.keys(st.joined || {}).length;
    if (tracked) joined = tracked;
  }
  try {
    await sendToChannel(i, { embeds: [closeEmbed(joined, i.user.tag)], files: [bannerFile('close')] });
    // نعطّل قائمة رسالة الفتح القديمة
    if (st.channelId && st.messageId) {
      try { const ch = await client.channels.fetch(st.channelId); const m = await ch.messages.fetch(st.messageId); await m.edit({ components: [] }); } catch {}
    }
    st.open = false; st.closedAt = Date.now();
    save(db);
    return i.editReply({ content: joined === null ? `انقفل الرول. (عدد الداخلين مو متوفر: ${d.reason})` : 'أبشر، انقفل الرول وانرسل الشكر.' });
  } catch (e) {
    console.error('[DRF RP] فشل إرسال إعلان قفل الرول:', e);
    return i.editReply({ content: 'ما قدرت أرسل الإعلان في هذا الروم. تأكد من صلاحيات البوت.' });
  }
}

/* ===================== القوائم والأزرار ===================== */
async function openMenuPick(i, client) {
  const v = i.values[0];
  if (v === 'refresh') {
    const d = await fetchServer(false);
    if (!d.ok) return i.reply({ content: `ما قدرت أحدّث: ${d.reason}`, flags: EPH });
    const st0 = rpState(load(), i.guild.id);
    return i.update({ embeds: [openEmbed(d, st0.openedByTag || null)], components: [openMenu()] });
  }
  const d = await fetchServer(false);
  if (v === 'code') {
    const code = d.ok ? d.code : process.env.ERLC_SERVER_CODE;
    const name = d.ok ? d.name : process.env.ERLC_SERVER_NAME;
    if (!code) { await notifyOwner(client, missingText(d.reason || 'ما فيه كود')); return i.reply({ content: 'الكود مو متوفر الحين، نبهت مالك البوت.', flags: EPH }); }
    return i.reply({ content: `**كود السيرفر:** \`${code}\`${name ? `\n**الاسم:** ${name}` : ''}\n\n**طريقة الدخول:** افتح ER:LC في روبلوكس، بعدها **Join Server** ثم **Join by Code** واكتب الكود.`, flags: EPH });
  }
  if (!d.ok) return i.reply({ content: `ما قدرت أجيب الرقابة: ${d.reason}`, flags: EPH });
  return i.reply({ content: d.staffNames?.length ? `**الرقابة المتواجدة (${d.staffNames.length}):**\n${d.staffNames.map(s => `• ${s}`).join('\n')}` : 'ما فيه رقابة داخل الماب الحين.', flags: EPH });
}

async function votePick(i) {
  const db = load(); const st = rpState(db, i.guild.id);
  if (!st.vote || st.vote.messageId !== i.message.id) return i.reply({ content: 'هذا التصويت منتهي. اطلب من الإدارة تفتح تصويت جديد.', flags: EPH });
  const v = i.values[0];
  if (v === 'play') st.vote.voters[i.user.id] = true; else delete st.vote.voters[i.user.id];
  save(db);
  await i.update({ embeds: [voteEmbed(Object.keys(st.vote.voters).length)], components: voteComponents() });
  return i.followUp({ content: v === 'play' ? 'انسجل تصويتك للعب رول.' : 'انلغى تصويتك، تقدر تختار من جديد.', flags: EPH });
}
async function voteCount(i) {
  const db = load(); const st = rpState(db, i.guild.id);
  const n = st.vote && st.vote.messageId === i.message.id ? Object.keys(st.vote.voters).length : null;
  return i.reply({ content: n === null ? 'هذا التصويت منتهي.' : `عدد المصوتين للعب رول: **${n}**`, flags: EPH });
}

/* ===================== التحديث التلقائي ===================== */
// طول ما الرول مفتوح، البوت يتابع السيرفر كل 20 ثانية ويحدّث رسالة الفتح لو تغير عدد اللاعبين أو العساكر أو المواطنين
const POLL_MS = 20 * 1000;
let polling = false, pollTimer = null;
const lastSig = {};

async function pollOpen(client) {
  if (polling) return;
  polling = true;
  try {
    const db = load();
    const opened = Object.entries(db.rp || {}).filter(([, st]) => st && st.open && st.channelId && st.messageId);
    if (!opened.length) return;
    const d = await fetchServer(true);
    if (!d.ok) return;
    let dirty = false;
    for (const [g, st] of opened) {
      // نسجل كل لاعب شفناه، عشان عدد الداخلين يطلع صح عند القفل حتى لو سجل الدخول ما توفر
      if (Array.isArray(d.raw?.Players)) {
        st.joined ||= {};
        for (const p of d.raw.Players) { const id = String(p?.Player || ''); if (id && !st.joined[id]) { st.joined[id] = 1; dirty = true; } }
      }
      const sig = JSON.stringify([d.name, d.code, d.current, d.max, d.inMap, d.staffOnline, d.police, d.civilians]);
      if (lastSig[g] === sig) continue;
      try {
        const ch = await client.channels.fetch(st.channelId);
        const m = await ch.messages.fetch(st.messageId);
        await m.edit({ embeds: [openEmbed(d, st.openedByTag || null)], components: [openMenu()] });
        lastSig[g] = sig;
      } catch (e) {
        if (e?.code === 10008 || e?.code === 10003) { st.messageId = null; dirty = true; } // الرسالة أو الروم انحذف
        else console.error('[DRF RP] تعذر تحديث رسالة الرول:', e?.message || e);
      }
    }
    if (dirty) save(db);
  } finally { polling = false; }
}
function start(client) {
  if (pollTimer) return;
  pollTimer = setInterval(() => pollOpen(client).catch(e => console.error('[DRF RP] خطأ التحديث التلقائي:', e?.message || e)), POLL_MS);
}

/* ===================== الموجّه ===================== */
async function handle(i, client) {
  try {
    if (i.isChatInputCommand() && ['فتح-رول', 'قفل-رول', 'تصويت-رول'].includes(i.commandName)) {
      if (!i.guild) return true;
      if (!canManage(i)) { await i.reply({ content: 'هذا الأمر للإدارة بس.', flags: EPH }); return true; }
      if (i.commandName === 'فتح-رول') await cmdOpen(i, client);
      else if (i.commandName === 'قفل-رول') await cmdClose(i, client);
      else await cmdVote(i);
      return true;
    }
    if (i.isStringSelectMenu() && i.customId === 'rp_open_menu') { await openMenuPick(i, client); return true; }
    if (i.isStringSelectMenu() && i.customId === 'rp_vote_menu') { await votePick(i); return true; }
    if (i.isButton() && i.customId === 'rp_vote_count') { await voteCount(i); return true; }
  } catch (e) {
    console.error('[DRF RP] خطأ:', e);
    try {
      const msg = { content: 'صار عندي خطأ غير متوقع في نظام الرول.', flags: EPH };
      if (i.deferred || i.replied) await i.followUp(msg); else await i.reply(msg);
    } catch {}
    return true;
  }
  return false;
}

module.exports = { commands, handle, start, _t: { summarize, fetchServer, bannerPng, openEmbed, voteEmbed, closeEmbed } };
