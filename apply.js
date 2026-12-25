// صفحة التقديم: التفعيل والهوية
const { load, sessions } = require('./store');
const activation = require('./activation');
const identity = require('./identity');

const state = r => !r ? 'ما قدمت' : r.status === 'pending' ? 'قيد المراجعة' : r.status === 'accepted' ? 'مقبول' : 'مرفوض';

function view(g, u) {
  const db = load(), key = `${g}:${u}`;
  return `<div class="box"><h2>الشخصية</h2>الحالة: ${state(db.chars?.[key])}<form method="post" action="/apply" enctype="multipart/form-data"><input type="hidden" name="act" value="character">
    <p><input name="name" placeholder="الاسم الثلاثي" required> <input name="age" type="number" placeholder="العمر" required> <input name="birth" placeholder="الميلاد 15/3/2000" required></p>
    <p><input name="birthplace" placeholder="مكان الولادة" required> <input name="ambition" placeholder="طموح الشخصية" required> <input name="roblox" placeholder="اسمك في روبلوكس" required></p>
    <p>صورة الشخصية <input type="file" name="face" accept="image/*" required> <label><input type="checkbox" name="pledge" value="yes" required> أتعهد بعدم التخريب</label></p><button>أرسل طلب الشخصية</button></form></div>
  <div class="box"><h2>التفعيل</h2>الحالة: ${state(db.act?.recs?.[key])}<form method="post" action="/apply"><input type="hidden" name="act" value="activate">
    <p><input name="realName" placeholder="اسمك الثلاثي" required> <input name="age" type="number" placeholder="العمر" required> <input name="roblox" placeholder="اسم حساب روبلوكس" required></p>
    <p><input name="source" placeholder="من وين عرفتنا" required> <input name="ambition" placeholder="طموحك في السيرفر" required></p><button>أرسل طلب التفعيل</button></form></div>
  <div class="box"><h2>الهوية</h2>الحالة: ${state(db.ids?.[key])}<form method="post" action="/apply" enctype="multipart/form-data"><input type="hidden" name="act" value="identity">
    <p>صورة الوجه <input type="file" name="face" accept="image/*" required> فصيلة الدم <select name="blood">${['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(b => `<option>${b}</option>`).join('')}</select></p><button>أرسل تقديم الهوية</button></form></div>`;
}

async function submit(req, guild, uid) {
  const member = await guild.members.fetch(uid).catch(() => null);
  if (!member) return 'لازم تكون داخل سيرفر الديسكورد.';
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > 5e6) return 'الصورة كبيرة، الحد 5 ميقا.'; chunks.push(c); }
  const data = await new Response(Buffer.concat(chunks), { headers: { 'content-type': req.headers['content-type'] || '' } }).formData();
  if (sessions.has(uid)) return 'عندك عملية شغالة، انتظر شوي.';
  sessions.add(uid);
  try {
    if (data.get('act') === 'activate') return await activation.submitFromWeb(guild, member, Object.fromEntries(data));
    const file = data.get('face');
    const img = file?.arrayBuffer ? Buffer.from(await file.arrayBuffer()) : null;
    if (data.get('act') === 'character') return await guild.client.submitCharacter(guild, uid, Object.fromEntries(data), img);
    return await identity.submitFromWeb(guild, uid, data.get('blood'), img);
  } catch (e) {
    console.error('[WEB] تقديم', e);
    return 'صار خطأ، حاول مرة ثانية.';
  } finally { sessions.delete(uid); }
}

module.exports = { view, submit };
