# DRF SYSTEM — إعداد Railway

## الملفات
هذا المشروع جاهز للتشغيل من `index.js`، ويضم أنظمة الهوية والبنك والتفعيل والتداول والاستثمار والشركات.

## إعدادات التشغيل الموجودة
- `package.json`: أمر التشغيل `npm start` ويشغّل `node index.js`.
- `railway.json`: يحدد Railway صراحةً باستخدام `npm start`.
- `Procfile`: يحتوي `worker: npm start`.
- إصدار Node محدد في `.node-version`.

## خطوات النشر
1. فك ضغط الملف وارفع **محتويات مجلد المشروع** إلى مستودع GitHub جديد.
2. في Railway اختر New Project ثم Deploy from GitHub Repo واختر المستودع.
3. افتح الخدمة ثم Variables وأضف:
   - `TOKEN` = توكن بوت Discord (سري، لا ترسله لأحد ولا تضعه في GitHub).
   - `OWNER_ID` = (اختياري) رقم حساب مالك البوت.
   - `GUILD_ID` = (اختياري) رقم سيرفر التجربة لتسجيل أوامر Slash فيه مباشرة.
   - `DATA_DIR` = `/data` إذا أضفت Volume.
4. لإبقاء البيانات والصور بعد إعادة النشر: أضف Volume للخدمة واجعل Mount Path هو `/data`، ثم أضف `DATA_DIR=/data` في Variables.
5. في Discord Developer Portal > Applications > Bot فعّل **Message Content Intent**.
6. ابدأ النشر. إعداد Railway في `railway.json` يشغّل `npm start` تلقائياً؛ لا تحتاج لكتابة أمر يدوي إذا قرأ Railway ملف الإعداد.

## التحقق
في Logs يفترض أن ترى رسالة تفيد بأن البوت شغال بعد نجاح تسجيل الدخول. إذا ظهر `TOKEN غير موجود` فأضف المتغير. إذا ظهر `Invalid token` أنشئ/انسخ توكن صحيحاً. إذا ظهر خطأ آخر أرسل آخر 30 سطراً من Logs.

## تنبيه
لا يمكن تضمين توكن Discord في ملف ZIP بأمان، ولا يمكنني ضبط Variables أو إنشاء Volume داخل حساب Railway نيابةً عنك. هذه الخطوات تتطلب دخولك إلى حسابك. لا تشارك التوكن أو صورة تكشفه.
