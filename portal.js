// بوابة اللاعب DRFT TIME: دخول ديسكورد، الهوية، البنك، أبشر، طاولة المخدرات
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { load, IMG_DIR } = require('./store');
const bank = require('./bank');
const crime = require('./crime');
const trading = require('./trading');
const invest = require('./invest');
const companies = require('./companies');
const { renderIdCard } = require('./card');
const apply = require('./apply');

const api = bank.api;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n = v => Number(v || 0).toLocaleString('en-US');
const plain = s => String(s).replace(/\*\*|`/g, '');
let cfg = null;
const codes = new Map(); // تحويلات تنتظر رمز التحقق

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
<style>:root{color-scheme:dark;--bg:#000;--ink:#e9e9ea;--mute:#8e9196;--line:#2c2e31;--silver:linear-gradient(105deg,#7d8085,#f4f4f5 35%,#9a9da2 60%,#dcdde0 85%,#75787d)}
*{box-sizing:border-box}body{margin:0;background:radial-gradient(120% 60% at 50% 0,#222326,#000 70%) fixed #000;color:var(--ink);font:16px/1.8 'IBM Plex Sans Arabic',Tahoma,sans-serif;min-height:100vh}
main{max-width:960px;margin:auto;padding:32px 18px}h1,h2,h3{font-family:'Reem Kufi',Tahoma,sans-serif;margin:.3em 0}
h1,.big{background:var(--silver);-webkit-background-clip:text;background-clip:text;color:transparent}h1{font-size:clamp(40px,11vw,76px);text-align:center;direction:ltr;letter-spacing:8px}
nav{display:flex;justify-content:center;flex-wrap:wrap;gap:8px 28px;border-block:1px solid var(--line);padding:12px;margin-bottom:28px}a{color:var(--mute);text-decoration:none}nav a:hover,nav a[aria-current]{color:#fff}nav a[aria-current]{border-bottom:1px solid #fff}
.box{background:linear-gradient(160deg,#1b1c1f,#0b0b0c 70%);border:1px solid var(--line);border-top-color:#66696f;border-radius:14px;padding:22px;margin-bottom:18px}
.big{font:600 52px 'Reem Kufi',Tahoma;overflow-wrap:anywhere}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:18px}img{max-width:100%;border-radius:14px;border:1px solid var(--line)}
input,select,button,.btn{font:inherit;max-width:100%;padding:9px 16px;border-radius:8px;border:1px solid #45474c;background:#08080a;color:var(--ink);margin:4px 0}button,.btn{background:var(--silver);color:#000;border:0;font-weight:700;cursor:pointer;display:inline-block}button:hover,.btn:hover{filter:brightness(1.15)}:focus-visible{outline:2px solid #fff;outline-offset:2px}
input[type=number]{width:100px}form{display:inline-block;margin-inline-end:8px}p small{color:var(--mute)}.pass{position:relative;overflow:hidden;max-width:520px;margin:8px auto 28px;aspect-ratio:1.7;padding:26px;border-radius:22px;background:linear-gradient(125deg,#55585d,#141517 40%,#2b2d31 65%,#0c0c0d);border:1px solid #777a80;display:flex;flex-direction:column;justify-content:space-between;box-shadow:0 30px 60px #000}
.pass::after{content:'';position:absolute;inset:0;background:repeating-linear-gradient(115deg,transparent 0 14px,#ffffff07 14px 15px);pointer-events:none}.pass strong{font:600 clamp(24px,6vw,38px) 'Reem Kufi',Tahoma}.pass span{color:#c6c8cc}.pass div{display:flex;justify-content:space-between;letter-spacing:3px}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:14px}.tile{min-height:130px;padding:18px;border-radius:18px;border:1px solid var(--line);background:linear-gradient(150deg,#222327,#09090a 75%);display:flex;flex-direction:column;justify-content:flex-end;transition:border-color .2s,transform .2s}
.tile:hover,.tile:focus-visible{border-color:#d5d7da;transform:translateY(-3px)}.tile b{font:600 21px 'Reem Kufi',Tahoma;color:#fff}.tile span{font-size:13px}
header{display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--line);margin-bottom:22px}.out{text-align:center}
@media(prefers-reduced-motion:reduce){.tile{transition:none}}</style>
<main><h1>DRFT TIME</h1>${nav}${body}</main></html>`;

const form = (act, inner, label) => `<form method="post" action="/do"><input type="hidden" name="act" value="${act}">${inner}<button>${label}</button></form>`;
const qty = '<input type="number" name="qty" min="1" value="1" required aria-label="الكمية">';
const hidden = (k, v) => `<input type="hidden" name="${k}" value="${esc(v)}">`;

const TITLES = { id: 'هويتي', bank: 'البنك', absher: 'أبشر', stocks: 'الأسهم', invest: 'الاستثمار', companies: 'شركاتي', weapons: 'طاولة الأسلحة', drugs: 'طاولة المخدرات' };

// الرئيسية: بطاقة اللاعب ثم مربعات الخدمات
function home(p, db) {
  const acct = db.bank?.accounts?.[p.key];
  const mine = Object.values(db.cos?.companies || {}).filter(c => c.owner === p.u && c.guildId === p.g).length;
  const active = Object.values(db.invest?.items || {}).filter(x => x.userId === p.u && x.guildId === p.g && x.status === 'active').length;
  const info = { id: 'بطاقتك الرسمية', bank: acct ? `${n(acct.balance)} ريال` : 'بدون حساب', absher: 'القروض والضرائب', stocks: 'محفظتك والسوق', invest: `${active} استثمار شغال`, companies: `${mine} شركة`, weapons: 'صناعة وبيع', drugs: 'صناعة وبيع' };
  const tile = (href, title, sub) => `<a class="tile" href="${href}"><b>${title}</b><span>${sub}</span></a>`;
  return `<section class="pass"><span>مملكة دريفت تايم</span><strong>${esc(p.id.name)}</strong><div><bdi>${esc(p.id.idNumber)}</bdi><bdi>${acct ? esc(acct.iban) : ''}</bdi></div></section>
    <div class="tiles">${Object.entries(TITLES).map(([k, t]) => tile(`/?tab=${k}`, t, info[k])).join('')}${tile('/apply', 'التقديم', 'الشخصية والتفعيل والهوية')}</div><p class="out"><a href="/logout">تسجيل الخروج</a></p>`;
}

function view(tab, p, db) {
  const acct = db.bank?.accounts?.[p.key];
  if (tab === 'invest') {
    if (!db.invest?.investors?.[p.key]) return `<div class="box">تصير مستثمر برسوم ${n(invest._t.INVESTOR_FEE)} ريال.<br>${form('join', '', 'صير مستثمر')}</div>`;
    const items = Object.values(db.invest.items || {}).filter(x => x.userId === p.u && x.guildId === p.g).reverse().slice(0, 20);
    return `<div class="box"><h3>استثمار جديد</h3>${form('invest', '<input name="what" placeholder="وش بتستثمر فيه؟" required> <input type="number" name="amount" min="1000" max="25000" placeholder="المبلغ" required>', 'استثمر')}</div>
      <div class="box"><h3>استثماراتك</h3>${items.map(x => `<p>${esc(x.what)}: ${n(x.amount)} <small>${x.status === 'active' ? `ينتهي ${new Date(x.maturesAt).toLocaleTimeString('en-GB', { timeZone: 'Asia/Riyadh' })}` : 'انتهى'}</small></p>`).join('') || 'ما عندك استثمارات.'}</div>`;
  }
  if (tab === 'companies') {
    const { INDUSTRIES } = companies._t;
    const mine = Object.values(db.cos?.companies || {}).filter(c => c.owner === p.u && c.guildId === p.g);
    const stock = (bag, list) => list.map(x => `${x.name}: <b>${n(bag?.[x.id]?.qty ?? bag?.[x.id])}</b>`).join('، ');
    const pick = (cid, name, list) => hidden('cid', cid) + `<select name="${name}">${list.map(x => `<option value="${x.id}">${x.name}</option>`).join('')}</select>${qty}`;
    return mine.map(c => { const i = INDUSTRIES[c.sector]; return !i ? '' : `<div class="box"><h3>${esc(c.name)}</h3><p><small>${i.name}، الأرباح ${n(c.profit)}</small></p>
      ${i.resources?.length ? `<p>المواد: ${stock(c.inv?.res, i.resources)}</p>${form('cbuy', pick(c.id, 'id', i.resources), 'اشتر مواد')}<br>` : ''}
      <p>المنتجات: ${stock(c.inv?.prod, i.products || [])}</p>${i.resources?.length ? form('cmake', pick(c.id, 'id', i.products), 'صنّع') : ''}${i.products?.length ? form('csell', pick(c.id, 'id', i.products), 'بع') : ''}</div>`; }).join('')
      + `<div class="box"><h3>اطرح أسهم شركة</h3>${form('list', '<input name="name" placeholder="اسم الشركة بالسوق" required> <input name="sym" placeholder="الرمز بالإنجليزي" required> <input type="number" name="price" placeholder="سعر السهم" required>', 'اطرح الأسهم')}</div>`
      + `<div class="box"><h3>شركة جديدة</h3>${form('cnew', `<select name="sector">${Object.entries(INDUSTRIES).map(([k, i]) => `<option value="${k}">${i.name}</option>`).join('')}</select> <input name="name" placeholder="اسم الشركة" required>`, 'أنشئ الشركة')}<p><small>للمستثمرين فقط. مصنع النفط له رسوم إنشاء.</small></p></div>`;
  }
  if (tab === 'bank') {
    if (!acct) return '<div class="box">ما عندك حساب بنكي. افتحه من الديسكورد.</div>';
    return `<div class="box">رصيدك البنكي<div class="big">${n(acct.balance)}</div>كاش: ${n(acct.cash)}<br>الايبان: <bdi>${esc(acct.iban)}</bdi><br>${['deposit', 'withdraw'].map(a => form(a, '<input type="number" name="amount" min="1" required aria-label="المبلغ">', a === 'deposit' ? 'أودع' : 'اسحب')).join('')}</div>
      <div class="box"><h3>تحويل</h3>${form('transfer', '<input name="iban" placeholder="ايبان المستلم" required> <input type="number" name="amount" min="1" max="100000" placeholder="المبلغ" required>', 'أرسل رمز التحقق')}
      ${codes.has(p.u) ? form('confirm', '<input name="code" placeholder="الرمز من الخاص" required>', 'أكد التحويل') : ''}</div>
      <div class="box"><h3>طلب قرض</h3>${form('loan', '<input type="number" name="amount" min="1" placeholder="المبلغ" required> <input name="duration" placeholder="المدة: 3 أيام" required> <input name="job" placeholder="وظيفتك" required> <input name="reason" placeholder="سبب القرض" required>', 'اطلب القرض')}</div>
      <div class="box"><h3>آخر العمليات</h3>${[...(acct.tx || [])].reverse().slice(0, 30).map(t => `<p>${/_in$|^gift$|sell|sale|income|distribute|add|rise|salary|^deposit$/.test(t.type) ? '+' : '-'}${n(t.amount)} <small>${esc(t.note || t.type)}، ${esc(String(t.at).slice(0, 10))}</small></p>`).join('') || 'ما فيه عمليات.'}</div>`;
  }
  if (tab === 'absher') {
    const loans = Object.values(db.bank?.loans || {}).filter(l => `${l.guildId}:${l.userId}` === p.key && api.isActiveLoan(l));
    return `<div class="box"><h2>أبشر</h2>الهوية: مقبولة<br>الحساب: ${!acct ? 'لا يوجد' : acct.frozen ? 'موقوف من الإدارة' : 'مفتوح'}</div>
      <div class="box"><h3>قروضي</h3>${loans.map(l => `<p>قرض ${esc(l.id)}: المتبقي ${n(api.loanRemaining(l))} ${form('repay', hidden('id', l.id), 'سدد القرض')}</p>`).join('') || 'ما عليك قروض.'}</div>
      <div class="box"><h3>الضرائب</h3>${acct?.taxDue > 0 ? `المستحق ${n(acct.taxDue)} ${form('tax', '', 'ادفع الضرائب')}` : 'ما عليك ضرائب.'}</div>`;
  }
  if (tab === 'stocks') {
    const t = db.trade || {}, pf = t.portfolios?.[p.key];
    if (!pf) return `<div class="box">ما عندك محفظة استثمارية.<br>${form('portfolio', '', 'افتح محفظة')}</div>`;
    return `<div class="grid">${Object.entries(t.market || {}).map(([sym, m]) => `<div class="box"><h3><bdi>${esc(sym)}</bdi></h3><div class="big">${n(m.price)}</div>تملك: ${n(pf.holdings?.[sym]?.shares)} سهم<br>${form('stockbuy', hidden('id', sym) + qty, 'شراء')}${form('stocksell', hidden('id', sym) + qty, 'بيع')}${form('alert', hidden('id', sym), t.alerts?.[p.key]?.syms?.includes(sym) ? 'ألغ التنبيه' : 'نبهني')}</div>`).join('') || '<div class="box">السوق فاضي.</div>'}</div>`;
  }
  if (tab === 'weapons') {
    const r = db.crime?.users?.[p.key];
    if (!r?.weaponTable) return `<div class="box">ما عندك طاولة أسلحة.<br>${form('table', hidden('id', 'w'), 'اشتر الطاولة')}</div>`;
    return `<div class="box"><h3>المواد</h3>${crime.W_RES.map(x => `${x.name}: <b>${n(r.wRes?.[x.id])}</b> (${n(x.price)} ريال)`).join('<br>')}<br>
      ${form('wbuy', `<select name="id">${crime.W_RES.map(x => `<option value="${x.id}">${x.name}</option>`).join('')}</select>${qty}<select name="method"><option value="visa">فيزا</option><option value="cash">كاش</option></select>`, 'اشتر')}</div>
      <div class="grid">${Object.values(crime.WEAPONS).map(w => `<div class="box"><h3>${w.name}</h3>الدفعة تطلع ${w.yield} قطع، سعر القطعة ${n(w.sell)}<br>${Object.entries(w.need).map(([id, c]) => `${c} ${crime.W_RES.find(x => x.id === id).name}`).join('، ')}<br>عندك: <b>${n(r.weapons?.[w.id])}</b><br>${form('give', '<input name="target" placeholder="آيدي اللاعب" required>' + qty, 'أعط سلاح')}<br>${form('wcraft', qty, 'صنّع')}${form('wsell', hidden('id', w.id) + qty, 'بع')}</div>`).join('')}</div>`;
  }
  if (tab === 'drugs') {
    const r = db.crime?.users?.[p.key];
    if (!r?.drugTable) return `<div class="box">ما عندك طاولة مخدرات.<br>${form('table', hidden('id', 'd'), 'اشتر الطاولة')}</div>`;
    const res = crime.D_RES;
    return `<div class="box"><h3>المواد</h3>${res.map(x => `${x.name}: <b>${n(r.dRes?.[x.id])}</b> (${n(x.price)} ريال)`).join('<br>')}<br>
      ${form('buy', `<select name="id">${res.map(x => `<option value="${x.id}">${x.name}</option>`).join('')}</select>${qty}<select name="method"><option value="visa">فيزا</option><option value="cash">كاش</option></select>`, 'اشتر')}</div>
      <div class="box"><h3>التصنيع التلقائي</h3>رصيد الخزنة: <b>${n(r.vault?.money)}</b>، ${r.vault?.drug ? `يصنع ${crime.DRUGS.find(d => d.id === r.vault.drug)?.name}` : 'متوقف'}<br>
        ${form('vdep', '<input type="number" name="amount" min="1" placeholder="المبلغ" required>', 'أودع بالخزنة')}${form('vrun', `<select name="id">${crime.DRUGS.map(d => `<option value="${d.id}">${d.name}</option>`).join('')}</select>`, 'شغّل')}${form('vout', '', 'اسحب وأوقف')}</div>
      <div class="grid">${crime.DRUGS.map(d => `<div class="box"><h3>${d.name}</h3><p><small>${d.danger}</small><br>الدفعة: ${Object.entries(d.need).map(([id, c]) => `${c} ${res.find(x => x.id === id).name}`).join('، ')}<br>تطلع ${d.yield} كيلو، سعر الكيلو ${n(d.sell)}<br>عندك: <b>${n(r.drugs?.[d.id])}</b> كيلو</p>
      ${form('craft', hidden('id', d.id) + qty, 'صنّع')}${form('sell', hidden('id', d.id) + qty, 'بع')}</div>`).join('')}</div>`;
  }
  return `<div class="box"><h2>${esc(p.id.name)}</h2>رقم الهوية: <bdi>${esc(p.id.idNumber)}</bdi></div><img src="/card.png" alt="بطاقة هويتك">`;
}

// تسجيل عمليات الموقع في روم لوق البنك (السحب ما ينسجل، مثل البوت)
const LOGGED = { confirm: 'تحويل', deposit: 'إيداع (كاش إلى بنك)', repay: 'تسديد قرض', tax: 'دفع ضرائب الدولة' };
async function logBank(client, p, action, out) {
  const guild = client.guilds.cache.get(p.g);
  if (!guild || !LOGGED[action] || out.error) return;
  const amount = out.amount ?? out.pay;
  await api.blog(guild, `${LOGGED[action]} (من الموقع)`, [api.who(load(), p.g, p.u),
    ...(amount ? [{ name: 'المبلغ', value: api.money(amount), inline: true }] : []),
    ...(out.toId ? [{ name: 'المستلم', value: `${out.toId.name} | ${out.to.iban}`, inline: true }] : []),
    ...(out.ref ? [{ name: 'رقم العملية', value: String(out.ref), inline: true }] : [])]).catch(e => console.error('[WEB] لوق', e.message));
}

async function act(f, p, client) {
  const id = f.get('id'), q = f.get('qty');
  switch (f.get('act')) {
    case 'craft': return crime.opCraftDrug(p.g, p.u, id, q);
    case 'sell': return crime.opSell(p.g, p.u, 'd', id, q);
    case 'buy': return crime.opBuyRes(p.g, p.u, 'd', id, q, f.get('method') === 'cash' ? 'cash' : 'visa');
    case 'loan': {
      const guild = client.guilds.cache.get(p.g);
      return guild ? bank.loanFromWeb(guild, p.u, Object.fromEntries(f)) : { error: 'السيرفر غير متاح.' };
    }
    case 'transfer': {
      const a = api.parseAmount(f.get('amount') || '', 100000, 'التحويل فوق 100,000 من البوت لأنه يحتاج إثبات.');
      if (a.error) return a;
      const iban = api.normDigits(f.get('iban') || '').trim();
      const check = bank._t.opTransfer(p.g, p.u, iban, a.value, true);
      if (check.error) return check;
      const old = codes.get(p.u);
      if (old && Date.now() - old.at < 60000) return { error: 'انتظر دقيقة قبل طلب رمز جديد.' };
      const code = String(crypto.randomInt(100000, 1000000));
      try { await (await client.users.fetch(p.u)).send(`أبشر: رمز تحويل ${n(a.value)} ريال إلى الايبان ${iban} هو ${code}. لا تعطيه أحد.`); }
      catch { return { error: 'افتح الخاص عشان يوصلك رمز التحقق.' }; }
      codes.set(p.u, { code, iban, amount: a.value, g: p.g, at: Date.now(), tries: 0 });
      return { msg: 'وصلك رمز بالخاص، اكتبه وأكد التحويل.' };
    }
    case 'confirm': {
      const c = codes.get(p.u);
      if (!c || Date.now() - c.at > 5 * 60000 || ++c.tries > 5) { codes.delete(p.u); return { error: 'الرمز انتهى، اطلب رمز جديد.' }; }
      if ((f.get('code') || '').trim() !== c.code) return { error: 'الرمز غلط.' };
      codes.delete(p.u);
      return bank._t.opTransfer(c.g, p.u, c.iban, c.amount);
    }
    case 'join': return invest._t.opJoin(p.g, p.u);
    case 'invest': return invest._t.opInvest(p.g, p.u, f.get('what'), f.get('amount') || '');
    case 'cnew': return companies._t.opCreate(p.g, p.u, f.get('sector'), f.get('name'));
    case 'cbuy': return companies._t.opBuyRes(p.g, p.u, f.get('cid'), id, q);
    case 'cmake': return companies._t.opCraft(p.g, p.u, f.get('cid'), id, q);
    case 'csell': return companies._t.opSell(p.g, p.u, f.get('cid'), id, q);
    case 'alert': return trading._t.opToggleAlert(p.g, p.u, id);
    case 'list': return companies._t.opStock(p.g, p.u, { name: f.get('name'), sym: f.get('sym'), price: f.get('price') });
    case 'give': return crime.opGiveWeapon(client, p.g, p.u, f.get('target') || '', q);
    case 'vdep': return crime.webVault(p.g, p.u, 'dep', f.get('amount') || '');
    case 'vrun': return crime.webVault(p.g, p.u, 'run', id);
    case 'vout': return crime.webVault(p.g, p.u, 'out');
    case 'table': return crime.opBuyTable(p.g, p.u, id === 'w' ? 'w' : 'd');
    case 'wbuy': return crime.opBuyRes(p.g, p.u, 'w', id, q, f.get('method') === 'cash' ? 'cash' : 'visa');
    case 'wcraft': return crime.opCraftWeapon(p.g, p.u, q);
    case 'wsell': return crime.opSell(p.g, p.u, 'w', id, q);
    case 'portfolio': return trading._t.opCreatePortfolio(p.g, p.u);
    case 'stockbuy': return trading._t.opBuy(p.g, p.u, id, q);
    case 'stocksell': return trading._t.opSell(p.g, p.u, id, q);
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
    return send(flash() + apply.view(guild.id, uid), '<header><a href="/">رجوع</a><h2>التقديم</h2></header>');
  }

  if (req.method === 'POST' && url.pathname === '/do') {
    if (req.headers.origin !== new URL(cfg.url).origin) { res.writeHead(403); return res.end(); }
    let raw = '';
    for await (const chunk of req) { raw += chunk; if (raw.length > 2000) return req.destroy(); }
    const f = new URLSearchParams(raw), out = await act(f, p, client);
    await logBank(client, p, f.get('act'), out);
    const msg = out.error ? plain(out.error) : out.msg || 'تمت العملية.';
    const tab = { repay: 'absher', tax: 'absher', deposit: 'bank', withdraw: 'bank', transfer: 'bank', confirm: 'bank', loan: 'bank', alert: 'stocks', list: 'companies', give: 'weapons', join: 'invest', invest: 'invest', cnew: 'companies', cbuy: 'companies', cmake: 'companies', csell: 'companies', portfolio: 'stocks', stockbuy: 'stocks', stocksell: 'stocks', wbuy: 'weapons', wcraft: 'weapons', wsell: 'weapons' }[f.get('act')] || (f.get('act') === 'table' && f.get('id') === 'w' ? 'weapons' : 'drugs');
    return go(res, `/?tab=${tab}`, [cookie('m', Buffer.from(msg.slice(0, 500)).toString('base64url'), 20)]);
  }
  if (url.pathname === '/card.png') {
    const face = path.join(IMG_DIR, `id_face_${p.g}_${p.u}.png`);
    const png = await renderIdCard(p.id, fs.existsSync(face) ? fs.readFileSync(face) : null);
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'private, no-store' });
    return res.end(png);
  }
  const tab = url.searchParams.get('tab');
  if (!TITLES[tab]) return send(flash() + home(p, db));
  send(flash() + view(tab, p, db), `<header><a href="/">رجوع</a><h2>${TITLES[tab]}</h2></header>`);
}

module.exports = { handle };
