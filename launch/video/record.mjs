// Records the Navline demo walkthrough in the user's installed Edge, at 1280x800.
// Each scene waits at least as long as its narration line. Writes marks.json (scene start times, seconds).
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import fs from 'node:fs';

const DIR = process.argv[2];
const URL = 'https://galaxygaming9999-hub.github.io/navline/';
const dur = {};
for (const f of fs.readdirSync(`${DIR}/vo`)) {
  const s = execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 "${DIR}/vo/${f}"`).toString();
  dur[f.replace('.wav', '')] = parseFloat(s);
}

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
});
await ctx.addInitScript(() => {
  window.__toasts = [];
  new MutationObserver((ms) => {
    for (const m of ms) for (const n of m.addedNodes)
      if (n.nodeType === 1 && n.classList.contains('toast')) window.__toasts.push(n.textContent);
  }).observe(document, { childList: true, subtree: true });
});
const page = await ctx.newPage();
fs.rmSync(`${DIR}/frames`, { recursive: true, force: true });
fs.mkdirSync(`${DIR}/frames`);
const frames = [];
const cdp = await ctx.newCDPSession(page);
cdp.on('Page.screencastFrame', async (f) => {
  const i = frames.length;
  fs.writeFileSync(`${DIR}/frames/${String(i).padStart(5, '0')}.jpg`, Buffer.from(f.data, 'base64'));
  frames.push(Date.now());
  cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1280, maxHeight: 800, everyNthFrame: 1 });
const t0 = Date.now();
const now = () => (Date.now() - t0) / 1000;
const marks = [];
const sleep = (ms) => page.waitForTimeout(ms);

async function scene(name, fn) {
  const start = now();
  marks.push({ name, start });
  console.log(`${start.toFixed(1)}s  ${name}`);
  await fn();
  const left = start + (dur[name] ?? 0) + 0.8 - now();
  if (left > 0) await sleep(left * 1000);
}

async function smoothScrollTo(y, ms = 1200) {
  await page.evaluate(
    ([y, ms]) =>
      new Promise((res) => {
        const from = scrollY, t = performance.now();
        const step = (n) => {
          const k = Math.min(1, (n - t) / ms), e = 1 - Math.pow(1 - k, 3);
          scrollTo(0, from + (y - from) * e);
          k < 1 ? requestAnimationFrame(step) : res();
        };
        requestAnimationFrame(step);
      }),
    [y, ms],
  );
}
const yOf = (sel, offset = 80) => page.locator(sel).first().evaluate((el, o) => el.getBoundingClientRect().top + scrollY - o, offset);

async function txThen(click) {
  const before = await page.evaluate(() => window.__toasts.length);
  await click();
  await page.waitForFunction((n) => window.__toasts.length > n, before, { timeout: 150000 });
  const last = await page.evaluate(() => window.__toasts[window.__toasts.length - 1]);
  console.log('   toast:', last.replace(/\s+/g, ' ').slice(0, 90));
  if (/fail|error|rejected/i.test(last)) throw new Error('Transaction failed: ' + last);
  await sleep(2500);
}

await page.goto(URL, { waitUntil: 'networkidle' });
await page.waitForSelector('.weekclock');
await sleep(2500);

await scene('intro', async () => {
  await sleep(4000);
  await smoothScrollTo(await yOf('.weekclock', 90), 2500);
});

await scene('clock', async () => {
  const clock = page.locator('.weekclock svg').first();
  const b = await clock.boundingBox();
  await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.3, { steps: 25 });
  await sleep(3000);
  await page.mouse.move(b.x + b.width * 0.88, b.y + b.height * 0.5, { steps: 40 });
});

await scene('board', async () => {
  await smoothScrollTo(await yOf('.markets', 90), 2000);
  await sleep(3000);
  await smoothScrollTo((await yOf('.markets', 90)) + 900, 4000);
  await sleep(1000);
  await smoothScrollTo(await yOf('.markets', 90), 1500);
});

await scene('tesla', async () => {
  await page.locator('.markets tr', { hasText: 'Tesla' }).first().click();
  await page.waitForSelector('.chart', { timeout: 30000 });
  await sleep(2500);
  await smoothScrollTo(await yOf('.chart', 200), 2000);
});

await scene('wallet', async () => {
  await smoothScrollTo(0, 1200);
  await page.getByRole('button', { name: 'Try with a demo wallet' }).first().click();
  await page.getByRole('button', { name: 'Add trustlines' }).waitFor({ timeout: 60000 });
  await page.waitForFunction(() => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Add trustlines');
    return b && !b.disabled;
  }, null, { timeout: 90000 });
  const panel = page.locator('.steps').first();
  await smoothScrollTo(await yOf('.steps', 120), 1200);
  await txThen(() => page.getByRole('button', { name: 'Add trustlines' }).click());
  await page.waitForFunction(() => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Get test tokens');
    return b && !b.disabled;
  }, null, { timeout: 60000 });
  await txThen(() => page.getByRole('button', { name: 'Get test tokens' }).click());
  void panel;
});

await scene('deposit', async () => {
  await page.locator('.seg').waitFor({ timeout: 60000 });
  await smoothScrollTo(await yOf('.seg', 260), 1000);
  await page.getByRole('tab', { name: 'Deposit' }).click();
  await page.locator('button.link', { hasText: /^Max / }).click();
  await sleep(800);
  await txThen(() => page.getByRole('button', { name: 'Post mTSLA' }).click());
});

await scene('borrow', async () => {
  await page.getByRole('tab', { name: 'Borrow' }).click();
  await sleep(600);
  await page.locator('.amount input').click();
  await page.keyboard.type('2000', { delay: 140 });
  await sleep(2500);
  await txThen(() => page.getByRole('button', { name: 'Borrow USDC' }).click());
});

await scene('repay', async () => {
  await page.getByRole('tab', { name: 'Repay' }).click();
  await page.locator('button.link', { hasText: /^Max / }).click();
  await sleep(600);
  await txThen(() => page.getByRole('button', { name: 'Repay USDC' }).click());
  await page.getByRole('tab', { name: 'Withdraw' }).click();
  await sleep(1500);
  await page.locator('button.link', { hasText: /^Max / }).click();
  await sleep(600);
  await txThen(() => page.getByRole('button', { name: 'Withdraw mTSLA' }).click());
});

await scene('outro', async () => {
  await page.getByText('All markets').first().click();
  await page.waitForSelector('.weekclock');
  await sleep(1500);
  await smoothScrollTo(0, 800);
  await sleep(6000);
});
await sleep(1500);
marks.push({ name: 'end', start: now() });

await cdp.send('Page.stopScreencast');
await ctx.close();
await browser.close();
const ftimes = frames.map((t) => (t - t0) / 1000);
fs.writeFileSync(`${DIR}/marks.json`, JSON.stringify({ marks, frames: ftimes }, null, 1));
console.log('done', frames.length, 'frames');
