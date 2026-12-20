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

## نظام مخدرات في ديس (رول بلاي خيالي)
- في الخاص أرسل للبوت `-اجرام-` لفتح لوحة النظام.
- يحتاج اللاعب إلى شخصية مقبولة أو حساب بنكي في السيرفر حتى يحدد النظام بياناته.
- شراء طاولة الأسلحة: 500,000 ريال. شراء طاولة المختبر الخيالي: 20,000,000 ريال.
- موارد طاولة الأسلحة افتراضية (مكوّن صناعي، شريحة إلكترونية، قطعة معدنية)، سعر كل مورد 30 ريال. عنصر Pistol افتراضي وتكلفة إضافته للمخزون 12,000 ريال، مع استهلاك مورد واحد من كل نوع.
- مواد المختبر افتراضية بالكامل وسعر الوحدة 30 ريال. أصناف اللعبة الخيالية الخمسة: غبار بنفسجي (5,000)، بلورات نيون (25,000)، رذاذ الظل (50,000)، مصل نوفا (100,000)، بلاك ستار (250,000) ريال. التصنيع يستهلك مادة واحدة من كل نوع ويضيف الصنف للمخزون.
- يمكن بيع عناصر المخزون، أو نقل عنصر Pistol افتراضي للاعب آخر باستخدام Discord User ID.
- بيانات الملكية والموارد والمخزون تحفظ في `data.json` ضمن `DATA_DIR`.
