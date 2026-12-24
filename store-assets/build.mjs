import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = dirname(fileURLToPath(import.meta.url));
const src = join(root, '_src');
const out = join(root, 'play-store');
const tmp = join(root, '_html');
mkdirSync(out, { recursive: true });
mkdirSync(tmp, { recursive: true });

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const file = (name) => `file://${join(src, name)}`;
const shot = (prefix) => file(readdirSync(src).find((f) => f.startsWith(prefix)));

const posters = {
  glass: file('season-glass-crown.jpg'),
  ledger: file('season-night-ledger.jpg'),
  heir: file('season-heir-contract.jpg'),
  ember: file('season-ember-court.jpg'),
  iron: file('season-001-iron-harbor.jpg'),
};
const icon = `file://${join(root, '..', 'apps/mobile/assets/icon.png')}`;

const base = `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: 100%; height: 100%; overflow: hidden; }
  body {
    font-family: -apple-system, "SF Pro Display", "Helvetica Neue", sans-serif;
    color: #F4F1EA;
    background: #0B0B0F;
    -webkit-font-smoothing: antialiased;
  }
  .gold { color: #E8B86D; }
`;

function render(name, width, height, html) {
  const htmlPath = join(tmp, `${name}.html`);
  writeFileSync(htmlPath, `<!doctype html><html><head><meta charset="utf-8"><style>${base}</style></head><body>${html}</body></html>`);
  execFileSync(CHROME, [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    '--allow-file-access-from-files',
    `--window-size=${width},${height}`,
    `--screenshot=${join(out, `${name}.png`)}`,
    `file://${htmlPath}`,
  ], { stdio: 'ignore' });
}

// Android-style status bar drawn over the iOS one in the captures.
const statusBar = `
  <div class="status">
    <span>10:37</span>
    <span class="icons">
      <svg width="34" height="24" viewBox="0 0 24 24"><path fill="#F4F1EA" d="M12 21 0 7.5C3.3 4.7 7.5 3 12 3s8.7 1.7 12 4.5z"/></svg>
      <svg width="30" height="24" viewBox="0 0 24 24"><path fill="#F4F1EA" d="M2 22h20V2z"/></svg>
      <svg width="20" height="30" viewBox="0 0 14 24"><rect x="4" y="0" width="6" height="3" rx="1" fill="#F4F1EA"/><rect x="0" y="2" width="14" height="22" rx="2.5" fill="#F4F1EA"/></svg>
    </span>
  </div>`;

function phone(screen, { width = 700 } = {}) {
  const height = Math.round(width * (1024 / 473));
  return `
    <div class="phone" style="width:${width + 28}px;height:${height + 28}px">
      <div class="screen" style="width:${width}px;height:${height}px">
        <img src="${screen}" />
        ${statusBar}
        <div class="camera"></div>
      </div>
    </div>`;
}

const phoneCss = `
  .phone {
    position: absolute; left: 50%; transform: translateX(-50%);
    background: linear-gradient(145deg, #3a3a46, #15151b 40%, #2b2b35);
    border-radius: 86px; padding: 14px;
    box-shadow: 0 60px 120px rgba(0,0,0,.65), 0 0 0 2px rgba(255,255,255,.06) inset, 0 0 140px rgba(232,184,109,.18);
  }
  .screen { position: relative; overflow: hidden; border-radius: 72px; background: #0B0B0F; }
  .screen img { width: 100%; height: 100%; display: block; }
  .status {
    position: absolute; top: 0; left: 0; right: 0; height: 80px;
    background: #0B0B0F; display: flex; align-items: center; justify-content: space-between;
    padding: 14px 64px 0; font-size: 30px; font-weight: 600; letter-spacing: .3px;
  }
  .status .icons { display: flex; gap: 12px; align-items: center; }
  .camera {
    position: absolute; top: 26px; left: 50%; width: 30px; height: 30px; margin-left: -15px;
    border-radius: 50%; background: #050507; box-shadow: 0 0 0 3px #1c1c24;
  }
`;

const screens = [
  {
    name: '02-screenshot-home',
    kicker: 'BINGE-WORTHY DRAMA',
    title: 'Voiced stories,<br/><span class="gold">ready to play</span>',
    screen: shot('IMG_5361'),
    glow: '#E8B86D',
  },
  {
    name: '03-screenshot-player',
    kicker: 'IMMERSIVE AUDIO',
    title: 'Emotional voice acting<br/><span class="gold">in every episode</span>',
    screen: shot('IMG_5362'),
    glow: '#FF6B6B',
  },
  {
    name: '04-screenshot-languages',
    kicker: '7 LANGUAGES',
    title: 'English, Tagalog<br/><span class="gold">& more</span>',
    screen: shot('IMG_5364'),
    glow: '#7DCEA0',
  },
  {
    name: '05-screenshot-video',
    kicker: 'COMING SOON',
    title: 'Vertical video<br/><span class="gold">dramas are next</span>',
    screen: shot('IMG_5363'),
    glow: '#8E7DFF',
  },
];

for (const s of screens) {
  render(s.name, 1080, 1920, `
    <style>
      ${phoneCss}
      .bg { position: absolute; inset: 0;
        background:
          radial-gradient(900px 700px at 50% 85%, ${s.glow}38, transparent 70%),
          radial-gradient(700px 500px at 10% 0%, #E8B86D22, transparent 70%),
          linear-gradient(180deg, #121219 0%, #0B0B0F 100%); }
      .copy { position: absolute; top: 120px; left: 0; right: 0; text-align: center; }
      .kicker { font-size: 32px; letter-spacing: 8px; font-weight: 700; color: #E8B86D; }
      .title { margin-top: 26px; font-size: 84px; line-height: 1.08; font-weight: 800; letter-spacing: -1.5px; }
      .phone { top: 470px; }
    </style>
    <div class="bg"></div>
    <div class="copy">
      <div class="kicker">${s.kicker}</div>
      <div class="title">${s.title}</div>
    </div>
    ${phone(s.screen)}
  `);
}

// Poster wall screenshot.
render('01-screenshot-posters', 1080, 1920, `
  <style>
    .bg { position: absolute; inset: 0; background: linear-gradient(180deg, #121219, #0B0B0F); }
    .wall { position: absolute; top: 560px; left: -120px; right: -120px; display: grid;
      grid-template-columns: repeat(4, 1fr); gap: 28px; transform: rotate(-8deg); }
    .wall img { width: 100%; aspect-ratio: 2 / 3; object-fit: cover; object-position: top;
      border-radius: 28px; box-shadow: 0 30px 60px rgba(0,0,0,.6); }
    .wall img:nth-child(4n+2) { margin-top: 120px; }
    .wall img:nth-child(4n+4) { margin-top: 70px; }
    .fade { position: absolute; inset: 0;
      background: linear-gradient(180deg, #0B0B0F 0%, #0B0B0F 26%, rgba(11,11,15,.2) 45%, rgba(11,11,15,0) 70%, rgba(11,11,15,.85) 100%); }
    .copy { position: absolute; top: 140px; left: 0; right: 0; text-align: center; }
    .brand { display: inline-flex; align-items: center; gap: 22px; font-size: 44px; font-weight: 800; }
    .brand img { width: 96px; height: 96px; border-radius: 26px; box-shadow: 0 10px 30px rgba(0,0,0,.5); }
    .title { margin-top: 44px; font-size: 92px; line-height: 1.05; font-weight: 800; letter-spacing: -2px; }
    .sub { margin-top: 26px; font-size: 38px; color: #A8A3B5; }
    .badge { position: absolute; bottom: 120px; left: 50%; transform: translateX(-50%);
      background: #E8B86D; color: #0B0B0F; font-weight: 800; font-size: 40px;
      padding: 26px 56px; border-radius: 999px; box-shadow: 0 20px 50px rgba(232,184,109,.35); white-space: nowrap; }
  </style>
  <div class="bg"></div>
  <div class="wall">
    ${[posters.glass, posters.ledger, posters.heir, posters.ember,
       posters.iron, posters.heir, posters.glass, posters.ledger,
       posters.ember, posters.iron, posters.ledger, posters.glass].map((p) => `<img src="${p}"/>`).join('')}
  </div>
  <div class="fade"></div>
  <div class="copy">
    <div class="brand"><img src="${icon}"/>Biboy Stories</div>
    <div class="title">Your next<br/><span class="gold">obsession</span> starts here</div>
    <div class="sub">Romance · Revenge · Horror · Crime</div>
  </div>
  <div class="badge">▶&nbsp; New episodes every day</div>
`);

// Foldables: unfolded inner screen shows several app screens side by side.
const foldCss = `
  .bg { position: absolute; inset: 0;
    background:
      radial-gradient(1200px 800px at 50% 90%, rgba(232,184,109,.22), transparent 70%),
      radial-gradient(800px 600px at 0% 0%, rgba(255,107,107,.10), transparent 70%),
      linear-gradient(180deg, #121219, #0B0B0F); }
  .copy { position: absolute; left: 0; right: 0; text-align: center; }
  .kicker { font-weight: 700; color: #E8B86D; }
  .title { font-weight: 800; letter-spacing: -2px; line-height: 1.06; }
  .fold {
    position: absolute; left: 50%; transform: translateX(-50%);
    background: linear-gradient(145deg, #3a3a46, #15151b 40%, #2b2b35);
    border-radius: 64px; padding: 22px;
    box-shadow: 0 70px 140px rgba(0,0,0,.65), 0 0 160px rgba(232,184,109,.16);
  }
  .inner { position: relative; display: flex; overflow: hidden; border-radius: 44px; background: #0B0B0F; }
  .inner .pane { position: relative; flex: 1; overflow: hidden; }
  .inner .pane img { width: 100%; height: 100%; object-fit: cover; object-position: top; display: block; }
  .inner .pane + .pane { border-left: 2px solid #1c1c24; }
  .crease { position: absolute; top: 0; bottom: 0; left: 50%; width: 3px; margin-left: -1.5px;
    background: linear-gradient(180deg, rgba(255,255,255,.0), rgba(255,255,255,.07), rgba(255,255,255,.0)); }
  .inner .status { position: absolute; top: 0; left: 0; right: 0; height: 64px; background: #0B0B0F;
    display: flex; align-items: center; justify-content: space-between; padding: 8px 48px 0;
    font-size: 26px; font-weight: 600; z-index: 2; }
  .inner .status .icons { display: flex; gap: 10px; align-items: center; }
`;

function foldable(panes, w, h) {
  return `
    <div class="fold" style="width:${w + 44}px;height:${h + 44}px">
      <div class="inner" style="width:${w}px;height:${h}px">
        ${panes.map((p) => `<div class="pane"><img src="${p}"/></div>`).join('')}
        ${statusBar}
        <div class="crease"></div>
      </div>
    </div>`;
}

render('06-foldable-unfolded-1x1', 2048, 2048, `
  <style>${foldCss}
    .copy { top: 110px; } .kicker { font-size: 40px; letter-spacing: 10px; }
    .title { margin-top: 24px; font-size: 104px; }
    .fold { top: 470px; }
  </style>
  <div class="bg"></div>
  <div class="copy">
    <div class="kicker">MADE FOR BIG SCREENS</div>
    <div class="title">Browse and listen <span class="gold">side by side</span></div>
  </div>
  ${foldable([shot('IMG_5361'), shot('IMG_5362')], 1480, 1500)}
`);

render('07-foldable-unfolded-4x3', 2560, 1920, `
  <style>${foldCss}
    .copy { top: 100px; } .kicker { font-size: 40px; letter-spacing: 10px; }
    .title { margin-top: 22px; font-size: 100px; }
    .fold { top: 400px; }
  </style>
  <div class="bg"></div>
  <div class="copy">
    <div class="kicker">ROMANCE · REVENGE · HORROR · CRIME</div>
    <div class="title">Stories in <span class="gold">7 languages</span>, every day</div>
  </div>
  ${foldable([shot('IMG_5361'), shot('IMG_5362'), shot('IMG_5364')], 2040, 1440)}
`);

render('08-foldable-folded-10x16', 1200, 1920, `
  <style>
    ${phoneCss}
    .bg { position: absolute; inset: 0;
      background:
        radial-gradient(900px 700px at 50% 85%, rgba(232,184,109,.22), transparent 70%),
        linear-gradient(180deg, #121219 0%, #0B0B0F 100%); }
    .copy { position: absolute; top: 120px; left: 0; right: 0; text-align: center; }
    .kicker { font-size: 32px; letter-spacing: 8px; font-weight: 700; color: #E8B86D; }
    .title { margin-top: 26px; font-size: 84px; line-height: 1.08; font-weight: 800; letter-spacing: -1.5px; }
    .phone { top: 470px; }
  </style>
  <div class="bg"></div>
  <div class="copy">
    <div class="kicker">FOLDED OR OPEN</div>
    <div class="title">Pick up right<br/><span class="gold">where you left off</span></div>
  </div>
  ${phone(shot('IMG_5362'), { width: 640 })}
`);

// Feature graphic 1024 x 500.
render('feature-graphic', 1024, 500, `
  <style>
    .bg { position: absolute; inset: 0;
      background:
        radial-gradient(520px 420px at 78% 50%, rgba(232,184,109,.28), transparent 70%),
        radial-gradient(400px 300px at 0% 100%, rgba(255,107,107,.14), transparent 70%),
        linear-gradient(120deg, #0B0B0F 0%, #15151d 55%, #1a1622 100%); }
    .left { position: absolute; left: 64px; top: 0; bottom: 0; width: 470px;
      display: flex; flex-direction: column; justify-content: center; }
    .brand { display: flex; align-items: center; gap: 16px; font-size: 26px; font-weight: 800; }
    .brand img { width: 64px; height: 64px; border-radius: 16px; box-shadow: 0 8px 24px rgba(0,0,0,.5); }
    .title { margin-top: 26px; font-size: 54px; line-height: 1.04; font-weight: 800; letter-spacing: -1.2px; }
    .sub { margin-top: 18px; font-size: 21px; color: #A8A3B5; line-height: 1.4; }
    .pill { margin-top: 26px; align-self: flex-start; background: #E8B86D; color: #0B0B0F;
      font-weight: 800; font-size: 19px; padding: 12px 24px; border-radius: 999px; }
    .stack { position: absolute; right: 30px; top: 0; bottom: 0; width: 470px; }
    .stack img { position: absolute; width: 200px; aspect-ratio: 2 / 3; object-fit: cover; object-position: top;
      border-radius: 18px; box-shadow: 0 24px 50px rgba(0,0,0,.7), 0 0 0 1px rgba(255,255,255,.08); }
    .p1 { left: 10px;  top: 105px; transform: rotate(-11deg); }
    .p2 { left: 135px; top: 60px;  transform: rotate(-3deg); z-index: 2; width: 220px !important; }
    .p3 { left: 265px; top: 95px;  transform: rotate(8deg); z-index: 1; }
  </style>
  <div class="bg"></div>
  <div class="left">
    <div class="brand"><img src="${icon}"/>Biboy Stories</div>
    <div class="title">Drama you can<br/><span class="gold">hear</span>.</div>
    <div class="sub">Fully voiced romance, revenge, horror &amp; crime stories in English, Tagalog and more.</div>
    <div class="pill">▶&nbsp; New episodes every day</div>
  </div>
  <div class="stack">
    <img class="p1" src="${posters.ledger}"/>
    <img class="p3" src="${posters.heir}"/>
    <img class="p2" src="${posters.glass}"/>
  </div>
`);

await sharp(join(root, '..', 'apps/mobile/assets/icon.png'))
  .resize(512, 512)
  .png()
  .toFile(join(out, 'app-icon-512.png'));

// Play rejects alpha in screenshots and the feature graphic.
for (const f of readdirSync(out).filter((n) => n.endsWith('.png') && n !== 'app-icon-512.png')) {
  const p = join(out, f);
  const buf = await sharp(p).flatten({ background: '#0B0B0F' }).jpeg({ quality: 92 }).toBuffer();
  await sharp(buf).toFile(p.replace(/\.png$/, '.jpg'));
  execFileSync('rm', [p]);
}
console.log('done', readdirSync(out));
