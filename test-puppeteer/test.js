const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: true, args: ['--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();

  page.on('console', msg => console.log('PAGE LOG:', msg.text()));

  await page.goto('http://localhost:8080');

  // Wait for the app to load
  await page.waitForSelector('.lang-card', { timeout: 5000 }).catch(() => {});
  
  // Select language if needed
  const langCard = await page.$('.lang-card');
  if (langCard) {
    await langCard.click();
    await page.waitForTimeout(1000);
  }

  await page.evaluate(() => {
    console.log('Voices available:', window.speechSynthesis.getVoices().map(v => v.name).join(', '));
  });
  
  // Wait for voices to load
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    console.log('Voices available (after 1s):', window.speechSynthesis.getVoices().map(v => v.name).join(', '));
  });

  // Click on the first topic
  console.log('Clicking topic...');
  await page.waitForSelector('.topic-card');
  await page.click('.topic-card');

  // Wait and see what happens
  await page.waitForTimeout(5000);

  const ttsWorks = await page.evaluate(() => window.state.ttsWorks);
  console.log('ttsWorks state:', ttsWorks);

  const transcript = await page.evaluate(() => document.getElementById('transcript-box').innerText);
  console.log('Transcript:', transcript);
  
  const isBannerHidden = await page.evaluate(() => document.getElementById('no-speech-banner').classList.contains('hidden'));
  console.log('Is banner hidden?', isBannerHidden);

  await browser.close();
})();
