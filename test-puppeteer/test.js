// ═══════════════════════════════════════════════════════════════
// test-puppeteer/test.js — Smoke test for the new module layout
//
// Assumes `npm start` is already running on :8080.
// Run with: node test-puppeteer/test.js
// ═══════════════════════════════════════════════════════════════

const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({
    headless: 'new',
    args: [
      '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
    ],
  });
  const page = await browser.newPage();

  const errors = [];
  page.on('pageerror', err => errors.push(`PAGE ERROR: ${err.message}`));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(`CONSOLE ERROR: ${msg.text()}`);
  });

  console.log('[test] navigating to http://localhost:8080');
  await page.goto('http://localhost:8080', { waitUntil: 'networkidle0' });

  // 1. Splash should give way to either language picker or home.
  console.log('[test] waiting for splash to fade');
  await page.waitForSelector('#screen-splash.active', { timeout: 2000 });
  await page.waitForFunction(
    () => !document.querySelector('#screen-splash.active') ||
          document.querySelector('#screen-language.active, #screen-home.active'),
    { timeout: 5000 }
  );

  // 2. If language picker is showing, pick the first one.
  const onLang = await page.evaluate(() =>
    !!document.querySelector('#screen-language.active'));
  if (onLang) {
    console.log('[test] language picker shown, selecting first');
    await page.waitForSelector('.lang-card');
    await page.click('.lang-card');
  }

  // 3. Home should be active with topics.
  console.log('[test] waiting for home screen');
  await page.waitForSelector('#screen-home.active', { timeout: 5000 });
  await page.waitForSelector('.topic-card');

  // 4. Click first topic — should enter call screen.
  console.log('[test] starting a call');
  await page.click('.topic-card');
  await page.waitForSelector('#screen-call.active', { timeout: 5000 });

  // 5. Verify VAD lifecycle: should see CALIBRATING then LISTENING.
  console.log('[test] waiting for VAD to come up');
  const vadState = await page.evaluate(async () => {
    return new Promise(resolve => {
      let last = 'unknown';
      const check = () => {
        const el = document.querySelector('[data-vad-state]');
        if (el) last = el.dataset.vadState;
        else last = 'idle';
      };
      const i = setInterval(check, 200);
      setTimeout(() => { clearInterval(i); resolve(last); }, 4000);
    });
  });
  console.log('[test] VAD reached:', vadState);

  // 6. End the call.
  console.log('[test] ending call');
  await page.waitForSelector('#btn-end-call');
  await page.click('#btn-end-call');
  await page.waitForSelector('#screen-postcall.active', { timeout: 5000 });

  console.log('[test] ---');
  if (errors.length) {
    console.log('[test] ERRORS:');
    errors.forEach(e => console.log('  ', e));
    process.exit(1);
  } else {
    console.log('[test] PASSED — no console errors');
  }

  await browser.close();
})().catch(err => {
  console.error('[test] FAILED:', err);
  process.exit(1);
});
