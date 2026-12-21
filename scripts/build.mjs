// Baut index.html aus data/*.json.
// Die Seite ist englisch. Deutsche Texte stehen in data-de (bzw. data-de-alt usw.)
// und werden im Browser eingesetzt, wenn dort Deutsch vor Englisch eingestellt ist.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const read = (f) => JSON.parse(fs.readFileSync(new URL(f, root), 'utf8'));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const time = (ms) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const ext = 'target="_blank" rel="noopener"';
const vars = (p) => Object.entries(p).map(([k, v]) => `--${k}:${v}`).join(';');
// Element mit englischem Text und deutscher Übersetzung
const el = (tag, en, de, attrs = '') => `<${tag}${attrs && ' ' + attrs}${en === de ? '' : ` data-de="${esc(de)}"`}>${esc(en)}</${tag}>`;
const attr = (name, en, de) => `${name}="${esc(en)}" data-de-${name}="${esc(de)}"`;
const num = (n) => el('span', n.toLocaleString('en-GB'), n.toLocaleString('de-DE'));

export function build() {
  const cfg = read('data/config.json'), groups = read('data/apps.json'), music = read('data/music.json');
  const releases = music.releases.filter((r) => !cfg.hideReleases.includes(r.name));
  const month = (d) => ['en-GB', 'de-DE'].map((l) => new Date(d).toLocaleDateString(l, { month: 'long', year: 'numeric', timeZone: 'UTC' }));
  const spotify = `https://open.spotify.com/artist/${cfg.spotifyArtist}`;
  const pal = (r) => cfg.palettes[r.name] || r.palette;

  const themes = releases.map((r, i) => {
    const on = `:root:has(#r-${r.id}:checked)`;
    return `${i ? on : ':root'}{${vars(pal(r))}}\n${on} .is-${r.id}{display:block}`;
  }).join('\n');
  const picker = releases.map((r, i) => `
          <label><input type="radio" name="release" id="r-${r.id}"${i ? '' : ' checked'}><img src="assets/covers/${r.id}.jpg" width="96" height="96" alt=""><span><strong>${esc(r.name)}</strong>${el('small', ...month(r.date))}</span></label>`).join('');
  const panels = releases.map((r, i) => `
      <div class="release is-${r.id}">
        <img class="cover" src="assets/covers/${r.id}.jpg" width="640" height="640" ${attr('alt', `${r.name} cover`, `Cover von ${r.name}`)}${i ? ' loading="lazy"' : ''}>
        <div class="tracks">
          <h3>${esc(r.name)}</h3>
          <ol>${r.tracks.map((t) => `
            <li><a href="https://open.spotify.com/track/${t.id}" ${ext}><span>${esc(t.title)}</span><span class="num">${time(t.ms)}</span></a></li>`).join('')}
          </ol>
          ${el('a', `Listen to ${r.name} on Spotify`, `${r.name} auf Spotify hören`, `class="button" href="https://open.spotify.com/album/${r.id}" ${ext}`)}
        </div>
      </div>`).join('');
  const top = music.tracks.slice(0, cfg.topTracks).map((t) => `
        <li><a href="${esc(t.url)}" ${ext}><strong>${esc(t.title)}</strong><span class="num">${num(t.plays)}<small> plays</small></span></a></li>`).join('');
  const total = music.tracks.reduce((s, t) => s + t.plays, 0);
  const at = (l, o) => new Date(music.playsUpdated).toLocaleString(l, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin', ...o });
  const stamp = music.playsUpdated ? el('small', `Updated ${at('en-GB', { timeZoneName: 'short' })}`, `Stand: ${at('de-DE')} Uhr`) : '';
  const apps = groups.map((g) => `
      <section class="group" aria-labelledby="g-${esc(g.group)}">
        <h3 id="g-${esc(g.group)}">${esc(g.group)}</h3>
        <ul>${g.apps.map((a) => `
          <li><a href="${esc(a.url || `https://github.com/theStxve/${a.repo}`)}" ${ext}><img src="assets/apps/${esc(a.repo)}.webp" width="1280" height="640" alt="" loading="lazy"><strong>${esc(a.name)}</strong>${el('span', a.en + (a.fork ? ' Fork of an existing project.' : ''), a.de + (a.fork ? ' Fork eines bestehenden Projekts.' : ''))}</a></li>`).join('')}
        </ul>
      </section>`).join('');
  const channel = (href, name, en, de) => `
      <li><a href="${esc(href)}" ${ext}><strong>${name}</strong>${el('span', en, de)}</a></li>`;
  const title = 'Stxve17: Music and apps';
  const desc = 'Music, mashups and apps by Stxve17. Releases on Spotify, mashups on SoundCloud, clips on TikTok and code on GitHub.';

  fs.writeFileSync(new URL('index.html', root), `<!DOCTYPE html>
<!-- Automatisch erzeugt: Änderungen gehören in scripts/build.mjs, style.css oder data/. -->
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${el('title', title, 'Stxve17: Musik und Apps')}
<meta name="description" content="${desc}">
<link rel="canonical" href="https://sigma67.de/">
<meta property="og:type" content="website">
<meta property="og:url" content="https://sigma67.de/">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${desc}">
<meta property="og:image" content="https://sigma67.de/assets/logo.jpg">
<link rel="icon" type="image/png" href="assets/icon.png">
<link rel="preload" href="assets/familjen-grotesk.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="style.css">
<style>
${themes}
</style>
</head>
<body>
<nav ${attr('aria-label', 'Sections', 'Bereiche')}>
  ${el('a', 'Channels', 'Kanäle', 'href="#channels"')}
  <a href="#releases">Releases</a>
  <a href="#mashups">Mashups</a>
  <a href="#apps">Apps</a>
</nav>
<main>
  <header class="area intro" id="channels">
    <h1>Stxve17</h1>
    ${el('p', 'I make music, mashups and apps. You can find all of it here.', 'Ich mache Musik, Mashups und Apps. Hier findest du alles an einem Ort.', 'class="lead"')}
    <ul class="channels">${channel(spotify, 'Spotify', 'My own releases', 'Eigene Releases')}${channel(cfg.soundcloud, 'SoundCloud', 'Mashups and remixes', 'Mashups und Remixes')}${channel('https://www.tiktok.com/@thesteve2017', 'TikTok', '@thesteve2017', '@thesteve2017')}${channel('https://github.com/theStxve', 'GitHub', 'Apps and tools', 'Apps und Tools')}
    </ul>
  </header>

  <section class="area releases" id="releases">
    <h2>Releases</h2>
    <fieldset>
      ${el('legend', 'Choose a release', 'Release wählen', 'class="hidden"')}
      <div class="picker">${picker}
      </div>
    </fieldset>${panels}
  </section>

  <section class="area mashups" id="mashups">
    <div class="side">
      <h2>Mashups</h2>
      ${el('p', 'My most played mashups, remixes and edits on SoundCloud.', 'Meine meistgehörten Mashups, Remixes und Edits auf SoundCloud.')}
      <p class="total"><strong class="num">${num(total)}</strong> ${el('span', `plays across all ${music.tracks.length} tracks`, `Plays über alle ${music.tracks.length} Tracks`)}${stamp}</p>
      ${el('a', 'All tracks on SoundCloud', 'Alle Tracks auf SoundCloud', `class="button" href="${esc(cfg.soundcloud)}" ${ext}`)}
    </div>
    <ol class="top">${top}
    </ol>
  </section>

  <section class="area apps" id="apps">
    <h2>Apps</h2>
    ${el('p', 'Things I build on the side. The code is open on GitHub.', 'Was ich nebenbei baue. Der Code liegt offen auf GitHub.')}${apps}
    ${el('a', 'All projects on GitHub', 'Alle Projekte auf GitHub', `class="button" href="https://github.com/theStxve?tab=repositories" ${ext}`)}
  </section>
</main>
<script>
// Erste passende Browsersprache entscheidet, alles außer Deutsch bleibt Englisch.
if (/^de/i.test((navigator.languages || [navigator.language]).find((l) => /^(de|en)\\b/i.test(l)))) {
  document.documentElement.lang = 'de';
  document.querySelectorAll('[data-de]').forEach((e) => { e.textContent = e.dataset.de; });
  for (const a of ['alt', 'aria-label']) document.querySelectorAll('[data-de-' + a + ']').forEach((e) => e.setAttribute(a, e.getAttribute('data-de-' + a)));
}
</script>
</body>
</html>
`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) build();
