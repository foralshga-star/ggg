# DRF SYSTEM

Discord bot project (discord.js v14).

## Run
- Node.js 18 or newer.
- Install dependencies: `npm install`.
- Start: `npm start`.

## Railway
- Keep `index.js` and `package.json` in the repository root.
- Start command: `npm start`.
- Add `TOKEN` in Railway Variables.
- Optional: set `GUILD_ID` to register slash commands immediately in one test server. Without it, commands are registered globally and may take time to appear.
- If using a persistent Railway volume, set `DATA_DIR` to the volume mount path (for example `/data`).

## Included systems
- Character and identity applications.
- Bank, loans, transfers, finance panel, taxes and statements.
- Activation requests and review.
- Stock market and portfolios.
- Investor system.
- Companies: real estate, oil, cars and telecom.
- Asset ownership offers and buyer-side bank payment.

## Oil factory
- Factory purchase price: 500,000 SAR.
- Automatically produces 100 finished oil barrels every 5 minutes.
- Production cost: 280 SAR per barrel (28,000 SAR per 100-barrel batch), deducted from the owner's bank account when the batch is produced. Production pauses for that cycle if the account is unavailable or the balance is insufficient.
- Market price fluctuates between 300 and 310 SAR per barrel, giving 20–30 SAR net profit per barrel before any unrelated account activity.
- In **My Companies**, select **شركة النفط** / the oil company to view its status, inventory, next production cycle and manage oil sales.
- Legacy oil-factory repair: on startup and when opening **My Companies**, the bot rechecks old factory purchase records. A previous `paid=false` flag is corrected when a matching 500,000 SAR factory-purchase transaction, a prior verified-payment flag, or historical oil production is present. It does not charge the owner again and does not activate a factory with no purchase/production evidence.
- International export requests are sent one at a time by DM for 100 or 1,000 barrels, only for a factory whose 500,000 purchase is verified and which has enough finished stock. The owner must accept or reject each request. If Discord temporarily rejects the DM, the request remains pending and the bot retries delivery every 60 seconds; it is not silently discarded.

## Notes
- Never commit `.env` or a real bot token to GitHub.
- Users must allow DMs to receive identity questions, export requests and transfer offers.
- The bot needs the required channel, role and message permissions in Discord.


## نظام نقاط الإدارة (Admin Points)
تمت إضافة `admin_points.js` وربطه بالملف الرئيسي `index.js`.

### الأوامر
- `/نقاط-إدارة`: لوحة الإداري (تسجيل دخول، نقاطي، الرتبة التالية، المسجلون، تسجيل خروج).
- `/تعيين-رتب-تلقائية`: لمدير السيرفر. أدخل كل رتبة في سطر بصيغة `منشن الرتبة | النقاط`، بحد أقصى 10 رتب.
- `/تحكم-إداري`: لمدير السيرفر. إضافة/خصم/تصفير/عرض نقاط مستخدم باستخدام المنشن أو ID.

### قواعد النقاط والحماية
- تسجيل الدخول يمنح 5 نقاط.
- بعد تسجيل الخروج توجد مهلة 30 دقيقة قبل السماح بتسجيل دخول جديد.
- كل فترة 10 دقائق تمنح 5 نقاط عند إرسال 3 رسائل على الأقل خلالها.
- كل 10 رسائل أثناء الجلسة تمنح نقطة إضافية.
- عدم إرسال أي رسالة لمدة ساعة يؤدي إلى تسجيل خروج تلقائي.
- النقاط والجلسات وسجل التعديلات تحفظ ضمن `data.json`.
- الترقيات التلقائية تطابق رتب Discord بالـID، وتزيل الرتبة الإدارية القديمة التي يديرها هذا النظام عند الترقية.

### متطلبات Discord
- فعّل `Server Members Intent` إذا أردت أن تكون مزامنة الرتب أكثر موثوقية.
- امنح البوت صلاحية `Manage Roles`، وضع أعلى رتبة للبوت فوق الرتب التي سيمنحها.
- يحتاج البوت إلى `View Channel` و`Read Message History` و`View Channel`، كما يحتاج إلى `Guild Messages` intent (مضاف برمجيًا) لعد الرسائل. لا يحتاج إلى `Message Content` intent لأن النظام لا يقرأ محتوى الرسائل.
- أوامر الإدارة الحساسة مقيدة بصلاحية `Manage Server`، وتسجيل الحضور متاح لمن لديه `Manage Messages` أو `Moderate Members` أو صلاحيات إدارة أعلى.
