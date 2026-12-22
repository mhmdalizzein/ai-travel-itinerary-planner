// Records the looping Home walkthrough from the running app (npm run dev): the Rome sample
// trip is built, its days and map are shown, and a change is asked for in writing and applied.
//
// Smoothness: every video frame is its own screenshot. Scrolling moves in exact 1/30 s steps on
// an eased curve, so it never jumps, and the page's own CSS animations are slowed to the capture
// speed so they play at their real pace in the video. Frames are decoded ahead of time while
// encoding and drawn on an absolute clock, so the WebM has even frame timing.
// Runs headless: no browser window opens. Usage: node scripts/record-demo.mjs [http://localhost:5180]
import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

const base = process.argv[2] ?? 'http://localhost:5180';
const out = new URL('../frontend/public/images/home/', import.meta.url);
const size = { width: 1200, height: 750 };
const scale = 1.25;
const FRAME = 1000 / 30;

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
const context = await browser.newContext({
  viewport: size,
  deviceScaleFactor: scale,
  reducedMotion: 'no-preference',
});
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send('Animation.enable');

/** @type {{ data: string, hold: number }[]} */
const frames = [];
async function snap(hold) {
  const shot = await page.screenshot({ type: 'jpeg', quality: 84 });
  frames.push({ data: shot.toString('base64'), hold });
}
/** A still moment. */
const still = (ms) => snap(ms);
/** Something on the page animating (a hover, a change applied): page animations are slowed to
 * the capture speed, so each frame is 1/30 s of their real motion. */
async function live(ms) {
  await cdp.send('Animation.setPlaybackRate', { playbackRate: rate });
  for (let n = 0; n < Math.round(ms / FRAME); n++) await snap(FRAME);
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 });
}
// How long one screenshot takes, so page animations can be slowed to match a 30 fps video.
async function pace() {
  const start = Date.now();
  for (let n = 0; n < 4; n++) await page.screenshot({ type: 'jpeg', quality: 84 });
  return Math.min(1, FRAME / ((Date.now() - start) / 4));
}
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
/** A smooth scroll: one frame per 1/30 s on an eased curve. */
async function glide(to, ms = 1200) {
  const from = await page.evaluate(() => scrollY);
  const target = Math.max(
    0,
    Math.min(to, await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)),
  );
  const steps = Math.round(ms / FRAME);
  await cdp.send('Animation.setPlaybackRate', { playbackRate: rate });
  for (let n = 1; n <= steps; n++) {
    const y = Math.round(from + (target - from) * ease(n / steps));
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await snap(FRAME);
  }
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 });
}
/** Typing, one frame per key. */
async function type(locator, text) {
  await locator.click();
  for (const ch of text) {
    await locator.pressSequentially(ch);
    await snap(55);
  }
}
const top = (selector) =>
  page
    .locator(selector)
    .first()
    .evaluate((e) => e.getBoundingClientRect().top + scrollY);
async function hover(locator) {
  const box = await locator.boundingBox();
  if (!box) return;
  // Glide the pointer in a few steps so the hover arrives the way a hand moves.
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height / 2, { steps: 4 });
  await live(520);
}

await page.goto(`${base}/plan`);
await page.goto(`${base}/plan?sample=rome&from=Beirut%2C%20Lebanon`);
const build = page.getByRole('button', { name: 'Build itinerary', exact: false }).first();
await build.waitFor();
await page.waitForTimeout(600);
const rate = await pace();
await still(1600);
await build.hover();
await live(300);
await build.click();
await still(900);
await page.locator('.preview-table').waitFor({ timeout: 60_000 });
await page.waitForLoadState('networkidle').catch(() => undefined);
await page.waitForTimeout(800);
await still(1800);

// The day: the timeline beside the map, each stop lighting its pin.
await glide((await top('#trip-preview')) - 72, 1400);
await page.waitForTimeout(500);
await still(700);
const rows = page.locator('.preview-table tbody tr');
for (let n = 0; n < Math.min(3, await rows.count()); n++) await hover(rows.nth(n));
await still(500);

// Asking for a change in writing.
await page.mouse.move(5, 5);
await glide((await top('#trip-chat')) - 110, 1300);
await still(500);
await type(
  page.getByLabel('What would you like to change?'),
  'Make day 2 cheaper with free places',
);
await still(500);
await page.getByRole('button', { name: /Preview change/ }).click();
await still(700);
const proposal = page.locator('.edit-proposal');
await proposal.waitFor({ timeout: 60_000 }).catch(async (error) => {
  await page.screenshot({ path: process.env.DEMO_DEBUG ?? 'demo-failed.png' });
  throw error;
});
await page.waitForTimeout(400);
await glide((await top('.edit-proposal')) - 100, 1000);
await still(2300);
await proposal.getByRole('button', { name: /Apply/ }).click();
await live(700);
await glide((await top('#trip-preview')) - 72, 1400);
await page.waitForTimeout(600);
await still(2600);
// Back to the top for a seamless loop.
await glide(0, 1500);
await still(900);

const poster = frames.find((f, n) => n > 0 && f.hold >= 1500)?.data ?? frames[0].data;
await writeFile(new URL('demo-poster.jpg', out), Buffer.from(poster, 'base64'));

// Encode with WebCodecs: every frame carries its own timestamp and the encoder takes as long as
// it needs, so no frame is dropped and the timing in the file is exact. A small WebM writer
// below packs the VP9 frames; no extra tools are needed.
const encoderBrowser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
});
const encoder = await encoderBrowser.newPage();
// WebCodecs needs a secure origin; localhost counts.
await encoder.goto(`${base}/favicon.svg`);
await encoder.exposeFunction('frameAt', (n) => frames[n] ?? null);
const webm = await encoder.evaluate(
  async ({ width, height, count }) => {
    const chunks = [];
    let failure = null;
    const video = new VideoEncoder({
      output: (chunk) => {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        chunks.push({ key: chunk.type === 'key', t: Math.round(chunk.timestamp / 1000), data });
      },
      error: (e) => (failure = e),
    });
    video.configure({
      codec: 'vp09.00.10.08',
      width,
      height,
      bitrate: 3_000_000,
      framerate: 30,
      latencyMode: 'quality',
    });
    let time = 0;
    let sinceKey = 0;
    for (let n = 0; n < count; n++) {
      const f = await window.frameAt(n);
      const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
      const hold = Math.max(1, Math.round(f.hold));
      const frame = new VideoFrame(bitmap, { timestamp: time * 1000, duration: hold * 1000 });
      video.encode(frame, { keyFrame: n === 0 || sinceKey >= 2000 });
      sinceKey = n === 0 || sinceKey >= 2000 ? hold : sinceKey + hold;
      frame.close();
      bitmap.close();
      time += hold;
      while (video.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 5));
      if (failure) throw failure;
    }
    await video.flush();
    if (failure) throw failure;

    // Minimal WebM (Matroska) writer.
    const parts = [];
    const vint = (n) => {
      const out = [0x01];
      for (let i = 6; i >= 0; i--) out.push(Math.floor(n / 2 ** (8 * i)) & 0xff);
      return out;
    };
    const uint = (n) => {
      const out = [];
      do {
        out.unshift(n & 0xff);
        n = Math.floor(n / 256);
      } while (n > 0);
      return out;
    };
    const id = (hex) => hex.match(/../g).map((h) => parseInt(h, 16));
    const el = (hex, body) => {
      const flat = body instanceof Uint8Array ? body : Uint8Array.from(body);
      return [...id(hex), ...vint(flat.length), ...flat];
    };
    const text = (s) => [...new TextEncoder().encode(s)];
    const float = (x) => {
      const b = new Uint8Array(8);
      new DataView(b.buffer).setFloat64(0, x);
      return [...b];
    };
    const ebml = el('1A45DFA3', [
      ...el('4286', [1]),
      ...el('42F7', [1]),
      ...el('42F2', [4]),
      ...el('42F3', [8]),
      ...el('4282', text('webm')),
      ...el('4287', [4]),
      ...el('4285', [2]),
    ]);
    const info = el('1549A966', [
      ...el('2AD7B1', uint(1_000_000)),
      ...el('4D80', text('itinerary demo')),
      ...el('5741', text('itinerary demo')),
      ...el('4489', float(time)),
    ]);
    const tracks = el('1654AE6B', [
      ...el('AE', [
        ...el('D7', [1]),
        ...el('73C5', [1]),
        ...el('83', [1]),
        ...el('86', text('V_VP9')),
        ...el('E0', [...el('B0', uint(width)), ...el('BA', uint(height))]),
      ]),
    ]);
    const clusters = [];
    let cluster = null;
    const close = () => {
      if (!cluster) return;
      const body = [...el('E7', uint(cluster.t))];
      const blocks = cluster.blocks.map((b) => {
        const head = [0x81, (b.rel >> 8) & 0xff, b.rel & 0xff, b.key ? 0x80 : 0x00];
        const block = new Uint8Array(head.length + b.data.length);
        block.set(head);
        block.set(b.data, head.length);
        return block;
      });
      let size = body.length;
      const encoded = blocks.map((block) => {
        const prefix = [...id('A3'), ...vint(block.length)];
        size += prefix.length + block.length;
        return [prefix, block];
      });
      clusters.push(Uint8Array.from([...id('1F43B675'), ...vint(size), ...body]));
      for (const [prefix, block] of encoded) {
        clusters.push(Uint8Array.from(prefix));
        clusters.push(block);
      }
      cluster = null;
    };
    for (const c of chunks) {
      if (!cluster || c.key || c.t - cluster.t > 30000) {
        close();
        cluster = { t: c.t, blocks: [] };
      }
      cluster.blocks.push({ rel: c.t - cluster.t, key: c.key, data: c.data });
    }
    close();
    const segmentBody = [Uint8Array.from(info), Uint8Array.from(tracks), ...clusters];
    const segmentSize = segmentBody.reduce((s, b) => s + b.length, 0);
    parts.push(Uint8Array.from(ebml));
    parts.push(Uint8Array.from([...id('18538067'), ...vint(segmentSize)]));
    parts.push(...segmentBody);
    const all = new Uint8Array(parts.reduce((s, b) => s + b.length, 0));
    let at = 0;
    for (const b of parts) {
      all.set(b, at);
      at += b.length;
    }
    let out = '';
    for (let i = 0; i < all.length; i += 0x8000)
      out += String.fromCharCode(...all.subarray(i, i + 0x8000));
    return btoa(out);
  },
  {
    width: Math.round(size.width * scale),
    height: Math.round(size.height * scale),
    count: frames.length,
  },
);
await writeFile(new URL('demo.webm', out), Buffer.from(webm, 'base64'));
const seconds = frames.reduce((s, f) => s + f.hold, 0) / 1000;
console.log(`Recorded ${frames.length} frames (${seconds.toFixed(1)} s) into demo.webm`);
await encoderBrowser.close();
await browser.close();
