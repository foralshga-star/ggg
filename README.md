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


### إعداد الترقيات التلقائية
استخدم `/تعيين-رتب-تلقائية` ثم اختر الرتبة من قائمة الرتب الظاهرة، وبعدها أدخل عدد النقاط المطلوب في النافذة. كرر الأمر لإضافة رتب أخرى حتى 10 رتب. لا تحتاج إلى نسخ ID الرتبة أو كتابته يدويًا.

## تقارير الإجرام لمالك البوت
- كل عملية بنظام الإجرام (شراء طاولة/موارد، تصنيع، بيع، إعطاء، السوق السوداء، ميزة الإخفاء، رسالة المدينة) توصل مالك البوت بالخاص: اسم اللاعب وآيديه، المواد والكميات، ومخزونه الحالي (موارد، أسلحة، مخدرات، بنك، كاش).
- أمر المالك بالخاص: `-جرد` لعرض جرد كامل لكل اللاعبين مع الإجماليات. غير المالك يتجاهله البوت.
- المالك يتحدد من `OWNER_ID` (يقبل أكثر من آيدي مفصولة بفاصلة) أو من مالك التطبيق تلقائياً.

## الدفع (كاش / فيزا)
عند شراء موارد التصنيع (أسلحة ومخدرات) يظهر خيار **دفع كاش** أو **دفع فيزا**. الكاش يُسحب من كاش اللاعب ولا ينسجل بكشف الحساب، والفيزا تُسحب من الرصيد البنكي وتنسجل. طريقة الدفع تظهر بتقرير المالك.

## الكميات
تم رفع حد الكمية بالعملية الواحدة (شراء موارد، تصنيع، بيع، إعطاء، السوق السوداء) من 10,000 إلى 100 مليار، وسقف الرصيد/الكاش من 10 تريليون إلى 1 كوادريليون. المتغيرات: `MAX_QTY` في crime.js و`MAX_BALANCE` في bank.js (لا ترفعهما فوق 9e15 عشان دقة أرقام JavaScript).

## إصلاح لوحة -drft (رسالة "كلم الإدارة")
- السبب: خيارا **كشف حركة أموال شخصية** و**تصفير شامل للاعب** كان عنوان خانة الكتابة فيهم 49 حرف، وحد ديسكورد 45، فيرمي خطأ ويطلع "صار خطأ غير متوقع... كلم الإدارة". تم تقصير العنوان وانتقل الشرح للـ placeholder.
- إصلاح ثاني: قائمة **ضريبة شركات (قديم)** كانت تنهار لو الشركات أكثر من 25؛ صارت تعرض أول 25.

## حفظ الرومات والإعدادات (ما تحتاج تحط ايمبيد/بنل جديد بعد كل تعديل)
- **ليش كانت تضيع؟** الرومات والرتب (التفعيل، الهوية، الشخصيات، القروض...) تنحفظ في `data.json`. لو الاستضافة تمسح الملف مع كل نشر، يرجع البوت يقول "كلم الإدارة" وتضطر تسوي البنل من جديد.
- **الحل الدائم:** على ريل واي أضف **Volume** (البوت يلقطه تلقائياً من `RAILWAY_VOLUME_MOUNT_PATH`)، أو حط `DATA_DIR=/data` في Variables. وقتها البيانات ما تنمسح أبداً.
- **حماية إضافية تلقائية (حتى بدون Volume):**
  1. كل ما تتغير الرومات/الرتب يرسل البوت نسخة `data.json` لمالك البوت بالخاص خلال ثواني.
  2. يرسل نسخة قبل إيقاف البوت أو إعادة تشغيله.
  3. عند التشغيل، لو لقى البيانات فاضية يرجّعها لحاله من آخر نسخة سليمة بخاص المالك (مع صور الشخصيات). البنلات القديمة ترجع تشتغل بدون ما تنشر جديد.
  4. لو `data.json` تلف يرجع للنسخة المحلية `data.json.bak` بدل ما يصفّر كل شي.
- **مهم:** خلّ الخاص مفتوح للبوت (مالك التطبيق)، وما تحذف رسائل النسخ الاحتياطية من الخاص.

## رئيس العصابات
- الأمر: `-رئيس العصابات` **بالخاص** للبوت. يطلع إيمبيد لوحة تحكم بقائمة خيارات:
  1. **عرض المجرمين:** كل من عنده طاولة أسلحة أو مصنع مخدرات، بدون اسم أو يوزر أو آيدي، يظهرون كـ `مجهول 1`، `مجهول 2`... (الرقم ثابت لكل مجرم).
  2. **إرسال رسالة لمجرم:** تختار المجرم وتكتب العنوان والنص، تصله من "رئيس العصابات" مع زر **الرد** (يفتح له نموذج) والرد يوصلك باسم `مجهول N` مع زر رد سريع.
  3. **سحب مخدرات أو أسلحة:** تختار المجرم والصنف وتكتب الكمية، تنسحب منه وتنضاف لمخزونك، ويوصله إشعار "تم سحب مخدراتك من قبل رئيس العصابات".
  4. **توزيع مخدرات على كل المجرمين:** تختار المخدر وتكتب الكمية **لكل مجرم**، وتنسحب من مخزونك (لازم تكون صنعتها) وتوصل كل المجرمين مع إشعار.
  5. **مخزوني:** أسلحتك ومخدراتك.
- **من هو الرئيس؟** مالك البوت دائماً، ومن يعيّنه المالك بالخاص: `-رئيس-تعيين <آيدي>` و`-رئيس-حذف <آيدي>` و`-رؤساء-العصابات` للقائمة. أو أي شخص عنده رتبة `GANG_BOSS_ROLE_ID` (متغير بيئة، تقدر تحط أكثر من رتبة بينها فاصلة).
- مالك البوت يوصله لوق بكل العمليات مع الأسماء الحقيقية.

## خيارات جديدة في لوحة المالك (-drft)
- **إعطاء مخدرات:** تختار نوع المخدر، تكتب آيدي الشخص والكمية، تنضاف لمخزونه ويوصله إشعار "من الإدارة".
- **إعطاء هوية:** تضغط الخيار فيطلع مودل فيه **آيدي الشخص بس**. بعدها يسألك البوت بالخاص خطوة خطوة: الاسم، تاريخ الميلاد (يوم/شهر/سنة)، مكان الولادة، فصيلة الدم (قائمة)، وصورة الوجه كمرفق (أو اكتب `تخطي` بدون صورة). بعد آخر سؤال تنحفظ الهوية **مقبولة** برقم 6 أرقام، ويوصله بطاقته بالخاص مع الصورة، وتنعطى له رتبة المقبولين (لو محددة). لو ما عنده شخصية تنسوى له شخصية مقبولة بنفس البيانات. اكتب `إلغاء` بأي وقت لإيقاف العملية. لو عنده هوية مقبولة يرفض ويقولك احذفها أول (تصفير شامل).
- الشخص لازم يكون عضو في سيرفر فيه البوت.
