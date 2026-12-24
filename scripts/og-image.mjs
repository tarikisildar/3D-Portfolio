/**
 * Takes the picture that links to the site show in chats and on social media:
 * the flat at night, straight from the running site.
 *
 *   npm run build && npm start        (in another terminal)
 *   node scripts/og-image.mjs [http://localhost:3000]
 *
 * Writes public/images/og.jpg. Run it again when the flat or its light changes.
 */
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';

const site = process.argv[2] ?? 'http://localhost:3000';
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [W, H] = [1200, 630];

const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  // The stage takes 66 % of the window on Home.
  await page.setViewport({ width: W, height: Math.ceil(H / 0.66), deviceScaleFactor: 2 });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.goto(`${site}/?time=2100`, { waitUntil: 'networkidle2' });
  await page.waitForSelector('.hotspot', { timeout: 60000 });
  await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    for (const el of document.body.querySelectorAll('*'))
      if (!el.contains(canvas) && el !== canvas) el.style.visibility = 'hidden';
    // Markers come and go on their own, so a rule and not a style on each.
    document.head.append(Object.assign(document.createElement('style'), { textContent: '.hotspot{display:none!important}' }));
    const name = document.createElement('div');
    name.innerHTML = '<b>Tarik Isildar</b><span>Portfolio</span>';
    name.style.cssText = 'position:fixed;z-index:9999;right:56px;top:36px;color:#ede4d6;display:grid;gap:10px;justify-items:end';
    name.children[0].style.cssText = "font:700 64px/1 var(--font-archivo);font-stretch:125%;letter-spacing:-0.02em";
    name.children[1].style.cssText = "font:500 28px/1 var(--font-archivo);opacity:.8";
    document.body.append(name);
  });
  await new Promise((r) => setTimeout(r, 6000));
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: W, height: H } });
  await sharp(png).resize(W, H).jpeg({ quality: 86, mozjpeg: true }).toFile('public/images/og.jpg');
} finally {
  await browser.close();
}
