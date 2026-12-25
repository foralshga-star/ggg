// موقع البنك (قراءة فقط) - يشتغل داخل نفس خدمة البوت ويقرأ نفس data.json
const http = require('http');
const crypto = require('crypto');
const { load } = require('./store');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n = v => Number(v || 0).toLocaleString('en-US');
const date = v => v ? new Date(v).toLocaleString('en-GB', { timeZone: 'Asia/Riyadh', dateStyle: 'short', timeStyle: 'short' }) : '-';
const sum = (a, f) => a.reduce((t, x) => t + Number(f(x) || 0), 0);
const hash = s => crypto.createHash('sha256').update(s).digest();

const TYPE = { transfer_out: 'تحويل صادر', transfer_in: 'تحويل وارد', deposit: 'إيداع', withdraw: 'سحب', loan_in: 'إيداع قرض', admin_add: 'إضافة من الإدارة', admin_remove: 'خصم من الإدارة', zero: 'تصفير', gift: 'هدية', distribute: 'توزيع', trade_buy: 'شراء أسهم', trade_sell: 'بيع أسهم', loan_pay: 'تسديد قرض', tax_pay: 'دفع ضرائب', state_fee: 'رسوم الدولة', invest_out: 'استثمار', invest_in: 'عائد استثمار', company_income: 'إيراد شركة', company_rise: 'ارتفاع سهم', co_res: 'شراء موارد', co_sale: 'بيع منتجات', crime_buy: 'مشتريات إجرامية', crime_sell: 'مبيعات إجرامية', company_salary: 'راتب شركة' };
const LOAN = { pending: 'قيد المراجعة', accepted: 'مقبول', rejected: 'مرفوض', cancelled: 'ملغي' };

const table = (head, rows) => rows.length
  ? `<div class="scroll"><table><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`
  : '<p>ما فيه بيانات للحين.</p>';

// عرض عام لأي قسم في data.json (أي قسم جديد يضيفه البوت يطلع تلقائياً)
const SECTION = { ids: 'الهويات', chars: 'الشخصيات', bank: 'البنك', trade: 'الأسهم', invest: 'الاستثمارات', cos: 'الشركات والمصانع', crime: 'النشاط الإجرامي', settings: 'إعدادات الرومات', idSettings: 'إعدادات الهوية', meta: 'معلومات النظام', act: 'التفعيل', adminPoints: 'نقاط الإدارة', rp: 'الرول' };
const isObj = v => v !== null && typeof v === 'object';

function show(v, db, depth = 0) {
  if (!isObj(v)) {
    const who = typeof v === 'string' && /^\d{15,22}$/.test(v) && Object.entries(db.ids || {}).find(([k]) => k.endsWith(`:${v}`));
    return `<bdi>${esc(v ?? '-')}</bdi>${who ? ` (${esc(who[1].name)})` : ''}`;
  }
  const entries = Object.entries(v);
  if (!entries.length) return '-';
  const label = k => { const who = db.ids?.[k]?.name; return esc(who ? `${who} (${k})` : k); };
  return `<ul>${entries.map(([k, x]) => isObj(x)
    ? `<li><details><summary>${label(k)} <small>(${Object.keys(x).length})</small></summary>${depth < 8 ? show(x, db, depth + 1) : esc(JSON.stringify(x))}</details></li>`
    : `<li><span>${label(k)}:</span> ${show(x, db)}</li>`).join('')}</ul>`;
}

function render(url) {
  const db = load();
  const bank = db.bank || {};
  const accounts = Object.entries(bank.accounts || {});
  const loans = Object.values(bank.loans || {});
  const list = accounts.map(([, a]) => a);
  const nameOf = (g, u) => db.ids?.[`${g}:${u}`]?.name || 'بدون هوية';
  const link = a => `<a href="/admin?u=${encodeURIComponent(`${a.guildId}:${a.userId}`)}">${esc(nameOf(a.guildId, a.userId))}</a>`;
  const txRows = txs => txs.map(t => [date(t.at), esc(TYPE[t.type] || t.type), n(t.amount), t.bal === undefined ? '-' : n(t.bal), esc(t.note || '-')]);
  const txHead = ['الوقت', 'العملية', 'المبلغ', 'الرصيد بعدها', 'ملاحظة'];
  const loanTable = ls => table(['رقم', 'العميل', 'المبلغ', 'المسدد', 'الحالة', 'التسليم', 'السبب'],
    ls.map(l => [esc(l.id), esc(l.name), n(l.amount), n(l.paid), l.paidAt ? 'مسدد' : esc(LOAN[l.status] || l.status), date(l.dueAt), esc(l.reason)]));

  const key = url.searchParams.get('u');
  if (key) {
    const a = bank.accounts?.[key];
    if (!a) return '<p>الحساب غير موجود. <a href="/admin">ارجع للقائمة</a></p>';
    const holdings = Object.entries(db.trade?.portfolios?.[key]?.holdings || {});
    return `<p><a href="/admin">كل الحسابات</a></p><h2>${esc(nameOf(a.guildId, a.userId))}</h2>
      <p>الايبان <bdi>${esc(a.iban)}</bdi>، رقم الهوية <bdi>${esc(db.ids?.[key]?.idNumber || '-')}</bdi></p>
      <p>البنك ${n(a.balance)}، الكاش ${n(a.cash)}، ضرائب مستحقة ${n(a.taxDue)}</p>
      <h3>العمليات</h3>${table(txHead, txRows([...(a.tx || [])].reverse()))}
      <h3>القروض</h3>${loanTable(loans.filter(l => `${l.guildId}:${l.userId}` === key))}
      <h3>الأسهم</h3>${table(['الرمز', 'العدد'], holdings.map(([s, h]) => [esc(s), n(h.shares)]))}`;
  }

  const tab = url.searchParams.get('tab') || 'accounts';
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  const tabs = { accounts: 'الحسابات', tx: 'آخر العمليات', loans: 'القروض', companies: 'الشركات', all: 'كل البيانات' };
  let body;
  if (tab === 'all') {
    const s = url.searchParams.get('s');
    body = `<p>${Object.keys(db).map(k => `<a href="/admin?tab=all&s=${encodeURIComponent(k)}">${esc(SECTION[k] || k)}</a>`).join(' | ')}</p>`
      + (s && Object.hasOwn(db, s) ? `<h3>${esc(SECTION[s] || s)}</h3>${show(db[s], db)}` : '<p>اختر القسم.</p>')
      + '<p><a href="/data.json">تنزيل data.json كامل</a></p>';
  } else if (tab === 'tx') {
    const all = list.flatMap(a => (a.tx || []).map(t => ({ a, t }))).sort((x, y) => String(y.t.at).localeCompare(String(x.t.at))).slice(0, 300);
    body = table(['العميل', ...txHead], all.map(({ a, t }) => [link(a), ...txRows([t])[0]]));
  } else if (tab === 'loans') {
    body = loanTable([...loans].reverse());
  } else if (tab === 'companies') {
    body = '<h3>شركات الإنتاج</h3>' + table(['الاسم', 'القطاع', 'المالك', 'المبيعات', 'الإيراد', 'الربح'],
      Object.values(db.cos?.companies || {}).map(c => [esc(c.name), esc(c.sector), esc(nameOf(c.guildId, c.owner)), n(c.sold), n(c.revenue), n(c.profit)]))
      + '<h3>شركات الأسهم</h3>' + table(['الرمز', 'الاسم', 'المالك', 'السعر'],
      (db.trade?.companies || []).map(c => [esc(c.sym), esc(c.ar || c.en), esc(nameOf(c.guildId, c.owner)), n(db.trade.market?.[c.sym]?.price)]));
  } else {
    const found = accounts
      .filter(([k, a]) => !q || [nameOf(a.guildId, a.userId), a.iban, a.userId, db.ids?.[k]?.idNumber].join(' ').toLowerCase().includes(q))
      .map(([, a]) => a).sort((x, y) => (y.balance + y.cash) - (x.balance + x.cash));
    body = `<form><input name="q" value="${esc(q)}" placeholder="الاسم أو الايبان أو الهوية"><button>بحث</button></form>`
      + table(['العميل', 'الايبان', 'البنك', 'الكاش', 'المجموع', 'الضرائب'],
        found.map(a => [link(a), `<bdi>${esc(a.iban)}</bdi>`, n(a.balance), n(a.cash), n(a.balance + a.cash), n(a.taxDue)]));
  }
  const active = loans.filter(l => l.status === 'accepted' && !l.paidAt);
  return `<div class="total"><span>مجموع الفلوس في البلد (ريال دريفت تايمي)</span><b>${n(sum(list, a => a.balance) + sum(list, a => a.cash))}</b></div>
    <p>في البنك ${n(sum(list, a => a.balance))}، كاش ${n(sum(list, a => a.cash))}، قروض قائمة ${n(sum(active, l => l.amount - (l.paid || 0)))}، ضرائب مستحقة ${n(sum(list, a => a.taxDue))}، عدد الحسابات ${n(list.length)}</p>
    <nav>${Object.entries(tabs).map(([id, label]) => `<a href="/admin?tab=${id}"${id === tab ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>${body}`;
}

const page = body => `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>بنك دريفت تايم المركزي</title>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;700&display=swap" rel="stylesheet">
<style>:root{color-scheme:light dark;--bg:#eef0f2;--card:#fff;--ink:#1c232b;--line:#cfd4da;--acc:#0d6b57}
@media(prefers-color-scheme:dark){:root{--bg:#14181d;--card:#1d232a;--ink:#e6e9ec;--line:#343c46;--acc:#5cc7ad}}
body{margin:0 auto;max-width:1100px;padding:20px;background:var(--bg);color:var(--ink);font:15px/1.7 'IBM Plex Sans Arabic',Tahoma,sans-serif}
a{color:var(--acc)}h1{font-size:20px}.total{border-block:3px double var(--acc);padding:14px 0}.total b{display:block;font-size:clamp(30px,8vw,56px);font-variant-numeric:tabular-nums}
ul{list-style:none;padding-inline-start:16px;border-inline-start:1px solid var(--line)}summary{cursor:pointer;color:var(--acc)}li{overflow-wrap:anywhere}
nav{display:flex;flex-wrap:wrap;gap:18px;border-bottom:1px solid var(--line);margin-bottom:14px}nav a{padding:8px 0;text-decoration:none}nav a[aria-current]{border-bottom:3px solid var(--acc);font-weight:700}
.scroll{overflow-x:auto;background:var(--card)}table{width:100%;border-collapse:collapse}th,td{padding:8px 12px;text-align:right;border-bottom:1px solid var(--line);white-space:nowrap;font-variant-numeric:tabular-nums}
input,button{font:inherit;padding:8px 12px;margin:0 0 10px 6px;border:1px solid var(--line);border-radius:4px;background:var(--card);color:var(--ink)}</style>
<h1>بنك دريفت تايم المركزي</h1>${body}</html>`;

function start(client) {
  const password = process.env.WEB_PASSWORD;
  const adminOn = !!password && password.length >= 8;
  const fails = new Map(); // ip -> { count, at }
  http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname !== '/admin' && url.pathname !== '/data.json') return await require('./portal').handle(req, res, url, client);
      if (!adminOn) { res.writeHead(404); return res.end(); }
      const ip = String(req.headers['x-real-ip'] || req.socket.remoteAddress);
      let f = fails.get(ip);
      if (f && Date.now() - f.at > 15 * 60 * 1000) { fails.delete(ip); f = null; }
      if (f?.count >= 10) { res.writeHead(429); return res.end('Too many attempts'); }
      const auth = Buffer.from((req.headers.authorization || '').split(' ')[1] || '', 'base64').toString();
      const given = auth.slice(auth.indexOf(':') + 1);
      if (!crypto.timingSafeEqual(hash(given), hash(password))) {
        if (given) fails.set(ip, { count: (f?.count || 0) + 1, at: Date.now() });
        res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="DRF Bank", charset="UTF-8"' });
        return res.end('Unauthorized');
      }
      fails.delete(ip);
      if (url.pathname === '/data.json') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="data.json"', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify(load(), null, 2));
      }
      const html = page(render(url));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
    } catch (e) {
      console.error('[WEB]', e);
      if (!res.headersSent) res.writeHead(500);
      res.end('Error');
    }
  }).on('error', e => console.error('[WEB] ما اشتغل السيرفر:', e.message))
    .listen(process.env.PORT || 3000, () => console.log('[WEB] موقع البنك شغال'));
}

module.exports = { start };
