// Renders the social share card: the home page's title and picture on the site's own colours. Run: PW_CHANNEL=msedge node scripts/make-og-card.js
// The picture and the colours come from content/home-scene.svg and static/assets/site.css, so the card follows them.
// When the card changes, write it under a new file name and point og:image in build.py to it, so social sites fetch it again.
const {chromium} = require('@playwright/test');
const {readFileSync} = require('fs');
const OUT = 'static/assets/og-card-3.png';
const css = readFileSync('static/assets/site.css', 'utf8'), scene = readFileSync('content/home-scene.svg', 'utf8');
// Social sites show the card about 500 px wide, so its words are few and the picture's labels larger than on the page.
const html = `<!doctype html><html lang="zh-Hant" data-theme="light"><meta charset="utf-8"><style>${css}
body{width:1200px;height:630px;margin:0;display:grid;grid-template-columns:392px 1fr;background:var(--band);color:var(--band-ink)}
.t{padding:0 0 0 56px;align-self:center}
.t h1{font-size:76px;line-height:1.15;margin:0 0 22px;letter-spacing:0;white-space:nowrap}
.t p{font-size:36px;line-height:1.5;margin:0 0 34px;white-space:nowrap}
.t small{display:block;font-size:25px;line-height:1.6;color:var(--band-muted);white-space:nowrap}
.p{align-self:center;margin:0 40px 0 44px;background:var(--bg);padding:30px 26px 22px}
.scene{max-width:none}
.scene text{font-size:21px}.scene .rec{font-size:18px}
</style><div class="t"><h1>AIoT 導讀</h1><p>一筆感測資料，<br>從現場走到決策</p><small>iPAS AIoT 應用工程師初級<br>圖解與練習・非官方</small></div><div class="p"><div class="scene">${scene}</div></div>`;
(async () => {
  const b = await chromium.launch(process.env.PW_CHANNEL ? {channel: process.env.PW_CHANNEL} : {});
  const p = await b.newPage({viewport: {width: 1200, height: 630}, colorScheme: 'light'});
  await p.setContent(html);
  await p.screenshot({path: OUT});
  await b.close();
  console.log('wrote ' + OUT);
})();
