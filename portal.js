// بوابة اللاعب DRFT TIME: دخول ديسكورد، الهوية، البنك، أبشر، طاولة المخدرات
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { load, IMG_DIR } = require('./store');
const bank = require('./bank');
const crime = require('./crime');
const { renderIdCard } = require('./card');
const apply = require('./apply');

const api = bank.api;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n = v => Number(v || 0).toLocaleString('en-US');
const plain = s => String(s).replace(/\*\*|`/g, '');
let cfg = null;

const sign = v => crypto.createHmac('sha256', cfg.secret).update(v).digest('base64url');
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')));
const cookie = (name, val, age) => `${name}=${val}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${cfg.url.startsWith('https') ? '; Secure' : ''}`;
function userOf(req) {
  const [uid, exp, mac] = (cookies(req).s || '').split('.');
  return mac && mac === sign(`${uid}.${exp}`) && Date.now() < Number(exp) ? uid : null;
}
const go = (res, to, set = []) => { res.writeHead(302, { Location: to, 'Set-Cookie': set }); res.end(); };

// هوية اللاعب المقبولة (السيرفر الأساسي أول)
function me(db, u) {
  const all = Object.entries(db.ids || {}).filter(([k, r]) => k.endsWith(`:${u}`) && r.status === 'accepted');
  const hit = all.find(([k]) => k.startsWith(`${process.env.GUILD_ID}:`)) || all[0];
  return hit && { key: hit[0], g: hit[0].split(':')[0], u, id: hit[1] };
}

const page = (body, nav = '') => `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DRFT TIME</title>
<link href="https://fonts.googleapis.com/css2?family=Reem+Kufi:wght@600&family=IBM+Plex+Sans+Arabic:wght@400;700&display=swap" rel="stylesheet">
<style>:root{--bg:#0b1426;--card:#132039;--ink:#f3eee2;--mute:#a9b2c6;--gold:#cfae6b}
body{margin:0;background:radial-gradient(ellipse at top,#1b2d52,var(--bg) 60%) fixed var(--bg);color:var(--ink);font:16px/1.7 'IBM Plex Sans Arabic',Tahoma,sans-serif;min-height:100vh}
main{max-width:920px;margin:auto;padding:24px 16px}h1,h2,h3{font-family:'Reem Kufi',Tahoma,sans-serif;color:var(--gold);margin:.4em 0}h1{font-size:44px;text-align:center;direction:ltr;letter-spacing:4px}
nav{display:flex;justify-content:center;flex-wrap:wrap;gap:26px;border-block:1px solid #cfae6b55;padding:10px;margin-bottom:24px}a{color:var(--mute);text-decoration:none}nav a[aria-current]{color:var(--gold);font-weight:700}
.box{background:var(--card);border:1px solid #cfae6b44;border-radius:4px;padding:18px;margin-bottom:16px;box-shadow:inset 0 0 0 4px var(--card),inset 0 0 0 5px #cfae6b22}
.big{font:600 40px 'Reem Kufi',Tahoma;color:var(--gold)}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:16px}img{max-width:100%;border-radius:8px}
input,select,button,.btn{font:inherit;padding:8px 14px;border-radius:3px;border:1px solid #cfae6b77;background:#0b1426;color:var(--ink);margin:4px 0}button,.btn{background:var(--gold);color:#0b1426;font-weight:700;cursor:pointer;display:inline-block}
input[type=number]{width:90px}form{display:inline-block;margin-inline-end:8px}p small{color:var(--mute)}</style>
<main><h1>DRFT TIME</h1>${nav}${body}</main></html>`;

const form = (act, inner, label) => `<form method="post" action="/do"><input type="hidden" name="act" value="${act}">${inner}<button>${label}</button></form>`;
const qty = '<input type="number" name="qty" min="1" value="1" required aria-label="الكمية">';
const hidden = (k, v) => `<input type="hidden" name="${k}" value="${esc(v)}">`;

function view(tab, p, db) {
  const acct = db.bank?.accounts?.[p.key];
  if (tab === 'bank') {
    if (!acct) return '<div class="box">ما عندك حساب بنكي. افتحه من الديسكورد.</div>';
    return `<div class="box">رصيدك البنكي<div class="big">${n(acct.balance)}</div>كاش: ${n(acct.cash)}<br>الايبان: <bdi>${esc(acct.iban)}</bdi><br>${['deposit', 'withdraw'].map(a => form(a, '<input type="number" name="amount" min="1" required aria-label="المبلغ">', a === 'deposit' ? 'أودع' : 'اسحب')).join('')}</div>
      <div class="box"><h3>آخر العمليات</h3>${[...(acct.tx || [])].reverse().slice(0, 30).map(t => `<p>${/_in$|^gift$|sell|sale|income|distribute|add|rise|salary|^deposit$/.test(t.type) ? '+' : '-'}${n(t.amount)} <small>${esc(t.note || t.type)}، ${esc(String(t.at).slice(0, 10))}</small></p>`).join('') || 'ما فيه عمليات.'}</div>`;
  }
  if (tab === 'absher') {
    const loans = Object.values(db.bank?.loans || {}).filter(l => `${l.guildId}:${l.userId}` === p.key && api.isActiveLoan(l));
    return `<div class="box"><h2>أبشر</h2>الهوية: مقبولة<br>الحساب: ${!acct ? 'لا يوجد' : acct.frozen ? 'موقوف من الإدارة' : 'مفتوح'}</div>
      <div class="box"><h3>قروضي</h3>${loans.map(l => `<p>قرض ${esc(l.id)}: المتبقي ${n(api.loanRemaining(l))} ${form('repay', hidden('id', l.id), 'سدد القرض')}</p>`).join('') || 'ما عليك قروض.'}</div>
      <div class="box"><h3>الضرائب</h3>${acct?.taxDue > 0 ? `المستحق ${n(acct.taxDue)} ${form('tax', '', 'ادفع الضرائب')}` : 'ما عليك ضرائب.'}</div>`;
  }
  if (tab === 'drugs') {
    const r = db.crime?.users?.[p.key];
    if (!r?.drugTable) return '<div class="box">ما عندك طاولة مخدرات.</div>';
    const res = crime.D_RES;
    return `<div class="box"><h3>المواد</h3>${res.map(x => `${x.name}: <b>${n(r.dRes?.[x.id])}</b> (${n(x.price)} ريال)`).join('<br>')}<br>
      ${form('buy', `<select name="id">${res.map(x => `<option value="${x.id}">${x.name}</option>`).join('')}</select>${qty}<select name="method"><option value="visa">فيزا</option><option value="cash">كاش</option></select>`, 'اشتر')}</div>
      <div class="grid">${crime.DRUGS.map(d => `<div class="box"><h3>${d.name}</h3><p><small>${d.danger}</small><br>الدفعة: ${Object.entries(d.need).map(([id, c]) => `${c} ${res.find(x => x.id === id).name}`).join('، ')}<br>تطلع ${d.yield} كيلو، سعر الكيلو ${n(d.sell)}<br>عندك: <b>${n(r.drugs?.[d.id])}</b> كيلو</p>
      ${form('craft', hidden('id', d.id) + qty, 'صنّع')}${form('sell', hidden('id', d.id) + qty, 'بع')}</div>`).join('')}</div>`;
  }
  return `<div class="box"><h2>${esc(p.id.name)}</h2>رقم الهوية: <bdi>${esc(p.id.idNumber)}</bdi></div><img src="/card.png" alt="بطاقة هويتك">`;
}

function act(f, p) {
  const id = f.get('id'), q = f.get('qty');
  switch (f.get('act')) {
    case 'craft': return crime.opCraftDrug(p.g, p.u, id, q);
    case 'sell': return crime.opSell(p.g, p.u, 'd', id, q);
    case 'buy': return crime.opBuyRes(p.g, p.u, 'd', id, q, f.get('method') === 'cash' ? 'cash' : 'visa');
    case 'repay': return api.opRepayLoan(p.g, p.u, id);
    case 'tax': return api.opPayTax(p.g, p.u);
    case 'deposit': case 'withdraw': {
      const a = api.parseAmount(f.get('amount') || '', api.MAX_BALANCE);
      return a.error ? a : bank._t.opCash(p.g, p.u, f.get('act'), a.value);
    }
    default: return { error: 'طلب غير معروف.' };
  }
}

async function login(url, req, res) {
  const redirect = `${cfg.url}/callback`;
  if (url.pathname === '/login') {
    const state = crypto.randomBytes(16).toString('hex');
    return go(res, `https://discord.com/oauth2/authorize?${new URLSearchParams({ client_id: cfg.id, response_type: 'code', scope: 'identify', redirect_uri: redirect, state })}`, [cookie('st', state, 600)]);
  }
  if (!url.searchParams.get('code') || url.searchParams.get('state') !== cookies(req).st) return go(res, '/');
  const tok = await (await fetch('https://discord.com/api/oauth2/token', { method: 'POST', body: new URLSearchParams({ client_id: cfg.id, client_secret: cfg.secret, grant_type: 'authorization_code', code: url.searchParams.get('code'), redirect_uri: redirect }) })).json();
  const user = await (await fetch('https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${tok.access_token}` } })).json();
  if (!user.id) { console.error('[WEB] فشل دخول ديسكورد', tok.error || user.message); return go(res, '/'); }
  const v = `${user.id}.${Date.now() + 7 * 864e5}`;
  return go(res, '/', [cookie('s', `${v}.${sign(v)}`, 7 * 86400)]);
}

async function handle(req, res, url, client) {
  const secret = process.env.DISCORD_CLIENT_SECRET, base = (process.env.SITE_URL || '').replace(/\/+$/, '');
  const send = (body, nav) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(page(body, nav)); };
  if (!secret || !base) return send('<div class="box">الموقع يحتاج DISCORD_CLIENT_SECRET و SITE_URL في ريل واي.</div>');
  cfg = { secret, url: base, id: client.application.id };
  if (url.pathname === '/login' || url.pathname === '/callback') return login(url, req, res);
  if (url.pathname === '/logout') return go(res, '/', [cookie('s', '', 0)]);
  const uid = userOf(req);
  if (!uid) return send('<div class="box" style="text-align:center"><h2>حياك في دريفت تايم</h2><a class="btn" href="/login">ادخل بحساب ديسكورد</a></div>');
  const db = load(), p = me(db, uid);
  const flash = () => { const m = cookies(req).m; if (!m) return ''; res.setHeader('Set-Cookie', cookie('m', '', 0)); return `<div class="box">${esc(Buffer.from(m, 'base64url').toString())}</div>`; };
  if (url.pathname === '/apply' || !p) {
    const guild = client.guilds.cache.get(p?.g || process.env.GUILD_ID || Object.keys(db.act?.settings || db.idSettings || {})[0]);
    if (!guild) return send('<div class="box">حط GUILD_ID في ريل واي.</div>');
    if (req.method === 'POST') {
      if (req.headers.origin !== new URL(cfg.url).origin) { res.writeHead(403); return res.end(); }
      const msg = await apply.submit(req, guild, uid);
      return go(res, '/apply', [cookie('m', Buffer.from(msg.slice(0, 500)).toString('base64url'), 30)]);
    }
    return send(flash() + apply.view(guild.id, uid), '<nav><a href="/">الرئيسية</a><a href="/logout">خروج</a></nav>');
  }

  if (req.method === 'POST' && url.pathname === '/do') {
    if (req.headers.origin !== new URL(cfg.url).origin) { res.writeHead(403); return res.end(); }
    let raw = '';
    for await (const chunk of req) { raw += chunk; if (raw.length > 2000) return req.destroy(); }
    const f = new URLSearchParams(raw), out = act(f, p);
    const msg = out.error ? plain(out.error) : 'تمت العملية.';
    const tab = { repay: 'absher', tax: 'absher', deposit: 'bank', withdraw: 'bank' }[f.get('act')] || 'drugs';
    return go(res, `/?tab=${tab}`, [cookie('m', Buffer.from(msg.slice(0, 500)).toString('base64url'), 20)]);
  }
  if (url.pathname === '/card.png') {
    const face = path.join(IMG_DIR, `id_face_${p.g}_${p.u}.png`);
    const png = await renderIdCard(p.id, fs.existsSync(face) ? fs.readFileSync(face) : null);
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'private, no-store' });
    return res.end(png);
  }
  const tabs = { id: 'هويتي', bank: 'البنك', absher: 'أبشر', drugs: 'طاولة المخدرات' };
  if (!db.crime?.users?.[p.key]?.drugTable) delete tabs.drugs;
  const tab = tabs[url.searchParams.get('tab')] ? url.searchParams.get('tab') : 'id';
  send(flash() + view(tab, p, db),
    `<nav>${Object.entries(tabs).map(([k, v]) => `<a href="/?tab=${k}"${k === tab ? ' aria-current="page"' : ''}>${v}</a>`).join('')}<a href="/apply">التقديم</a><a href="/logout">خروج</a></nav>`);
}

module.exports = { handle };
