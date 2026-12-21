// Holt Releases (Spotify) und Plays (SoundCloud) und baut danach index.html neu.
// Fällt eine Quelle aus, bleibt ihr letzter Stand erhalten.
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { build } from './build.mjs';

const root = new URL('../', import.meta.url);
const read = (f, fallback) => { try { return JSON.parse(fs.readFileSync(new URL(f, root), 'utf8')); } catch { return fallback; } };
const cfg = read('data/config.json');
const old = read('data/music.json', { releases: [], tracks: [], playsUpdated: null });

async function get(url, type = 'text') {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return type === 'text' ? r.text() : Buffer.from(await r.arrayBuffer());
}

async function embed(kind, id) {
  const html = await get(`https://open.spotify.com/embed/${kind}/${id}`);
  const json = html.match(/id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s);
  const entity = json && JSON.parse(json[1]).props?.pageProps?.state?.data?.entity;
  if (!entity?.name) throw new Error(`Keine Daten für ${kind} ${id}`);
  return entity;
}

// Farben aus dem Cover ableiten, für Releases ohne eigene Palette in config.json.
async function palette(page, jpg) {
  const { h, c, l } = await page.evaluate(async (src) => {
    const img = new Image(); img.src = src; await img.decode();
    const cv = document.createElement('canvas'); cv.width = cv.height = 48;
    const g = cv.getContext('2d'); g.drawImage(img, 0, 0, 48, 48);
    const d = g.getImageData(0, 0, 48, 48).data;
    const lin = (v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    let A = 0, B = 0, L = 0, C = 0, n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      const r = lin(d[i]), gr = lin(d[i + 1]), b = lin(d[i + 2]);
      const x = Math.cbrt(0.4122214708 * r + 0.5363325363 * gr + 0.0514459929 * b);
      const y = Math.cbrt(0.2119034982 * r + 0.6806995451 * gr + 0.1073969566 * b);
      const z = Math.cbrt(0.0883024619 * r + 0.2817188376 * gr + 0.6299787005 * b);
      const a = 1.9779984951 * x - 2.428592205 * y + 0.4505937099 * z;
      const bb = 0.0259040371 * x + 0.7827717662 * y - 0.808675766 * z;
      const w = Math.hypot(a, bb);
      L += 0.2104542553 * x + 0.793617785 * y - 0.0040720468 * z; A += a * w; B += bb * w; C += w;
    }
    return { h: (Math.atan2(B, A) * 180 / Math.PI + 360) % 360, c: C / n, l: L / n };
  }, `data:image/jpeg;base64,${jpg.toString('base64')}`);
  const k = Math.min(1, c / 0.06), hue = h.toFixed(0);
  const o = (L, C) => `oklch(${L} ${(C * k).toFixed(3)} ${hue})`;
  return l > 0.62
    ? { bg: o(0.86, 0.035), panel: o(0.81, 0.04), ink: o(0.27, 0.04), soft: o(0.41, 0.04), line: o(0.69, 0.045), mark: o(0.4, 0.09), onMark: o(0.96, 0.015) }
    : { bg: o(0.26, 0.05), panel: o(0.31, 0.055), ink: o(0.95, 0.015), soft: o(0.78, 0.04), line: o(0.45, 0.055), mark: o(0.85, 0.09), onMark: o(0.22, 0.04) };
}

async function spotify(browser) {
  const page = await browser.newPage({ locale: 'de-DE' });
  await page.goto(`https://open.spotify.com/artist/${cfg.spotifyArtist}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('a[href*="/album/"]', { timeout: 25000, state: 'attached' });
  await page.waitForTimeout(3000);
  const found = await page.$$eval('a[href*="/album/"]', (a) => a.map((x) => x.href.match(/album\/([A-Za-z0-9]{22})/)?.[1]).filter(Boolean));
  await page.close();
  const known = new Map(old.releases.map((r) => [r.id, r]));
  const tool = await browser.newPage();
  for (const id of new Set(found)) {
    if (known.has(id)) continue;
    const album = await embed('album', id);
    if (!album.subtitle?.includes(cfg.artistName) || !album.trackList?.length) continue;
    const trackId = (t) => t.uri.split(':').pop();
    const first = await embed('track', trackId(album.trackList[0]));
    const date = first.releaseDate?.isoString?.slice(0, 10);
    if (!date) throw new Error(`Kein Datum für ${album.name}`);
    const cover = album.visualIdentity.image.reduce((a, b) => (b.maxHeight > a.maxHeight ? b : a)).url;
    const jpg = await get(cover, 'buffer');
    fs.writeFileSync(new URL(`assets/covers/${id}.jpg`, root), jpg);
    known.set(id, {
      id, name: album.name, date, palette: await palette(tool, jpg),
      tracks: album.trackList.map((t) => ({ id: trackId(t), title: t.title, ms: t.duration })),
    });
    console.log(`Neues Release: ${album.name}`);
  }
  await tool.close();
  return [...known.values()].sort((a, b) => b.date.localeCompare(a.date));
}

// Offizielle Widget-API: https://developers.soundcloud.com/docs/api/html5-widget
async function soundcloud(browser) {
  const page = await browser.newPage();
  const src = `https://w.soundcloud.com/player/?url=${encodeURIComponent(cfg.soundcloud)}`;
  await page.setContent(`<iframe id="w" src="${src}"></iframe><script src="https://w.soundcloud.com/player/api.js"></script>`);
  await page.waitForFunction(() => window.SC?.Widget, null, { timeout: 20000 });
  const sounds = await page.evaluate(() => new Promise((ok, fail) => {
    const w = SC.Widget('w');
    setTimeout(() => fail(new Error('SoundCloud antwortet nicht')), 25000);
    w.bind(SC.Widget.Events.READY, () => setInterval(() => w.getSounds((s) => {
      if (s?.length && s.every((t) => t.title)) ok(s.map((t) => ({ id: t.id, title: t.title, plays: t.playback_count, url: t.permalink_url })));
    }), 700));
  }));
  await page.close();
  const good = sounds.filter((t) => Number.isInteger(t.plays) && t.url.startsWith('https://soundcloud.com/'));
  if (!good.length) throw new Error('Keine Plays erhalten');
  return good.sort((a, b) => b.plays - a.plays);
}

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : 'chrome') });
const [sp, sc] = await Promise.allSettled([spotify(browser), soundcloud(browser)]);
await browser.close();
for (const [name, r] of [['Spotify', sp], ['SoundCloud', sc]]) if (r.status === 'rejected') console.log(`::warning::${name}: ${r.reason.message}`);

const next = { ...old };
if (sp.status === 'fulfilled') next.releases = sp.value;
if (sc.status === 'fulfilled' && JSON.stringify(sc.value) !== JSON.stringify(old.tracks)) {
  next.tracks = sc.value;
  next.playsUpdated = new Date().toISOString();
}
fs.writeFileSync(new URL('data/music.json', root), JSON.stringify(next, null, 1) + '\n');
build();
console.log(`${next.releases.length} Releases, ${next.tracks.length} Tracks`);
if (sp.status === 'rejected' && sc.status === 'rejected') process.exit(1);
