// Records the looping Home demo from the running app (npm run dev): a trip is
// built from the Rome example, its days and map are shown, and a change is asked
// for and applied. Frames come from the browser's DevTools screencast and are
// encoded to WebM inside the browser with MediaRecorder, so no extra tools are
// needed. Usage: node scripts/record-demo.mjs [http://localhost:5180]
import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

const base = process.argv[2] ?? 'http://localhost:5180';
const out = new URL('../frontend/public/images/home/', import.meta.url);
const size = { width: 1200, height: 750 };
const scale = 1.25;
// Long waits (the build, a change being checked) are shortened in the video.
const longestHold = 1600;

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
const context = await browser.newContext({ viewport: size, deviceScaleFactor: scale });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
const frames = [];
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
  frames.push({ data, t: metadata.timestamp * 1000 });
  void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => undefined);
});

const pause = (ms) => page.waitForTimeout(ms);
async function glide(y) {
  // Smooth scrolling, so the video does not jump.
  await page.evaluate(
    (to) =>
      new Promise((done) => {
        window.scrollTo({ top: to, behavior: 'smooth' });
        setTimeout(done, 900);
      }),
    y,
  );
}
const top = (selector) =>
  page
    .locator(selector)
    .first()
    .evaluate((e) => e.getBoundingClientRect().top + scrollY);

await page.goto(`${base}/plan`);
await page.getByLabel('Travelling from').waitFor();
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90 });
await pause(700);
await page.getByLabel('Travelling from').pressSequentially('Beirut, Lebanon', { delay: 70 });
await pause(500);
await page.getByRole('button', { name: 'Use the Rome example', exact: true }).click();
await pause(1600);
await page.getByRole('button', { name: 'Build itinerary', exact: true }).first().click();
await page.locator('.preview-table').waitFor({ timeout: 60_000 });
await pause(1200);
await glide((await top('#trip-preview')) - 80);
await pause(800);
const rows = page.locator('.preview-table tbody tr');
for (let n = 0; n < Math.min(4, await rows.count()); n++) {
  await rows.nth(n).hover();
  await pause(650);
}
await page.getByRole('group', { name: 'Preview a day' }).getByRole('button').nth(1).click();
await pause(1400);
await glide((await top('#trip-chat')) - 120);
await pause(500);
await page.getByLabel('What would you like to change?').click();
await page
  .getByLabel('What would you like to change?')
  .pressSequentially('Make day 2 cheaper with free places', { delay: 45 });
await pause(400);
await page.getByRole('button', { name: /Preview change/ }).click();
const proposal = page.locator('.edit-proposal');
await proposal.waitFor({ timeout: 60_000 });
await pause(300);
await glide((await top('.edit-proposal')) - 100);
await pause(2200);
await proposal.getByRole('button', { name: /Apply/ }).click();
await pause(900);
await glide((await top('#trip-preview')) - 80);
await pause(2600);
await cdp.send('Page.stopScreencast');

// How long each frame stays on screen.
const shots = frames.map((f, n) => ({
  data: f.data,
  hold: Math.min(longestHold, Math.max(16, (frames[n + 1]?.t ?? f.t + 1500) - f.t)),
}));
const poster = shots.at(-1).data;
await writeFile(new URL('demo-poster.jpg', out), Buffer.from(poster, 'base64'));

// Encode: draw each frame on a canvas for its hold time while MediaRecorder runs.
const encoder = await context.newPage();
await encoder.setContent('<canvas></canvas>');
let next = 0;
await encoder.exposeFunction('nextShot', () => shots[next++] ?? null);
const webm = await encoder.evaluate(
  async ({ width, height }) => {
    const canvas = document.querySelector('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, {
      mimeType: 'video/webm;codecs=vp9',
      videoBitsPerSecond: 2_200_000,
    });
    const parts = [];
    recorder.ondataavailable = (e) => parts.push(e.data);
    const load = (data) =>
      new Promise((done) => {
        const image = new Image();
        image.onload = () => done(image);
        image.src = `data:image/jpeg;base64,${data}`;
      });
    let shot = await window.nextShot();
    ctx.drawImage(await load(shot.data), 0, 0, width, height);
    recorder.start();
    while (shot) {
      const following = window.nextShot();
      const image = await load(shot.data);
      ctx.drawImage(image, 0, 0, width, height);
      await new Promise((r) => setTimeout(r, shot.hold));
      shot = await following;
    }
    await new Promise((r) => {
      recorder.onstop = r;
      recorder.stop();
    });
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000)
      text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(text);
  },
  { width: Math.round(size.width * scale), height: Math.round(size.height * scale) },
);
await writeFile(new URL('demo.webm', out), Buffer.from(webm, 'base64'));
console.log(`Recorded ${frames.length} frames into demo.webm and demo-poster.jpg`);
await browser.close();
