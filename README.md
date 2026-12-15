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
- Automatically produces 100 raw units every 5 minutes.
- One barrel consumes 100 raw units; production cost is 70 SAR per barrel.
- Barrel market price ranges from 200 to 1,000 SAR; tax calculation leaves a target net profit of 20 SAR per barrel.
- Export requests are for 10, 100 or 1,000 barrels, depending on finished stock.
- Only one export request can be pending per factory. The next request is created after the previous one is accepted or rejected.

## Notes
- Never commit `.env` or a real bot token to GitHub.
- Users must allow DMs to receive identity questions, export requests and transfer offers.
- The bot needs the required channel, role and message permissions in Discord.
