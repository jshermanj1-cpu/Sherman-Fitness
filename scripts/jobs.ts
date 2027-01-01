/** Calls the scheduled-job address every 5 minutes. Use this only if your host has no scheduler. */
const url = `${(process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '')}/api/cron`;
const run = async () => {
  try {
    const r = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${process.env.CRON_SECRET || 'development-only-CRON_SECRET'}` } });
    console.log(new Date().toISOString(), r.status, await r.text());
  } catch (e) { console.error(new Date().toISOString(), (e as Error).message); }
};
await run();
if (!process.argv.includes('--once')) setInterval(run, 5 * 60_000);
export {};
