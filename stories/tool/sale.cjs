#!/usr/bin/env node
// Разовые сторис-продажи (новая партия): node sale.cjs <sale.json> <папка с фото> --out ..
// sale.json: { "days": { "YYYY-MM-DD": [ {kind, ...}, ×5 ] } }. Дизайн тот же «Журнал», что в make.cjs.
// Рисует stories/<дата>/1–5.jpg и plan.json; ежедневный генератор такие дни пропускает (plan.json уже есть).
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const HERE = __dirname;
const [specFile, photoDir] = process.argv.slice(2);
const outIdx = process.argv.indexOf('--out');
const OUTROOT = outIdx >= 0 ? path.resolve(process.argv[outIdx + 1]) : path.join(HERE, 'out');
const spec = JSON.parse(fs.readFileSync(specFile, 'utf8'));
const content = JSON.parse(fs.readFileSync(path.join(HERE, 'content.json'), 'utf8'));
const TIMES = content.slots.map(s => s.time);

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const photo = f => 'file://' + path.resolve(photoDir, f);

const css = `
@import url("file://${path.join(HERE, 'fonts/fonts.css')}");
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1920px;overflow:hidden;background:#1d1613}
body{font-family:Manrope,sans-serif;position:relative;color:#fff}
.bg{position:absolute;inset:0;background:center/cover no-repeat}
.shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(20,14,12,.45) 0%,rgba(20,14,12,0) 22%,rgba(20,14,12,0) 38%,rgba(20,14,12,.88) 100%)}
.box{position:absolute;left:90px;right:90px}
.k{font-weight:600;font-size:30px;letter-spacing:.3em;text-transform:uppercase;opacity:.92}
.h{font-family:"Cormorant Garamond",serif;font-weight:600;font-size:116px;line-height:1.0;letter-spacing:-.005em}
.h span{display:block;white-space:nowrap}
.gold{color:#E8C9A9}
.n{font-weight:500;font-size:38px;line-height:1.45;border-left:3px solid #E8C9A9;padding-left:28px;opacity:.95}
.s{font-weight:500;font-size:32px;line-height:1.5;opacity:.9}
.chip{display:inline-block;border:2px solid rgba(255,255,255,.75);border-radius:999px;padding:12px 26px;font-weight:600;font-size:28px;margin:0 14px 14px 0}
.chip.g{border-color:#E8C9A9;color:#E8C9A9}
.handle{position:absolute;left:90px;bottom:130px;font-weight:600;font-size:28px;letter-spacing:.25em;opacity:.85}
.pr{display:flex;justify-content:space-between;align-items:baseline;padding:22px 0;border-top:1px solid rgba(232,201,169,.45);font-weight:500;font-size:40px}
.pr:last-child{border-bottom:1px solid rgba(232,201,169,.45)}
.pr b{font-family:"Cormorant Garamond",serif;font-weight:600;font-size:72px;color:#E8C9A9}
`;
const fit = `<script>document.fonts.ready.then(()=>{document.querySelectorAll('.h').forEach(h=>{let s=parseFloat(getComputedStyle(h).fontSize);while([...h.querySelectorAll('span')].some(x=>x.scrollWidth>h.clientWidth)&&s>56){s-=4;h.style.fontSize=s+'px'}});document.body.dataset.ready=1})</script>`;
const page = (body, extra = '') => `<!doctype html><html lang="ru"><head><meta charset="utf-8"><style>${css}${extra}</style></head><body>${body}${fit}</body></html>`;
const H = (lines, cls = '', style = '') => `<div class="h ${cls}" style="${style}">${lines.map(l => `<span>${esc(l)}</span>`).join('')}</div>`;
const bg = (f, pos = 'center') => `<div class="bg" style="background-image:url('${photo(f)}');background-position:${pos}"></div>`;
const handle = (t = '@UIGE.BARAKAT') => `<div class="handle">${esc(t)}</div>`;
const chips = (list = [], gold = []) => list.length || gold.length
  ? `<div style="margin-top:28px">${gold.map(c => `<span class="chip g">${esc(c)}</span>`).join('')}${list.map(c => `<span class="chip">${esc(c)}</span>`).join('')}</div>` : '';
const prices = rows => `<div style="margin-top:30px">${rows.map(([a, b]) => `<div class="pr"><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join('')}</div>`;

// Заголовок-история поверх фото (уют, анонс, условия)
function story(s) {
  return page(`${bg(s.photo, s.pos)}<div class="shade"></div>
    ${s.top ? `<div class="box" style="top:220px"><div class="k">${esc(s.top)}</div></div>` : ''}
    <div class="box" style="bottom:${s.prices ? 270 : 300}px">
      ${s.kicker ? `<div class="k" style="margin-bottom:30px">${esc(s.kicker)}</div>` : ''}
      ${H(s.lines)}${s.gold ? H(s.gold, 'gold') : ''}
      ${s.note ? `<div class="n" style="margin-top:34px">${esc(s.note)}</div>` : ''}
      ${s.prices ? prices(s.prices) : ''}
      ${chips(s.chips, s.goldChips)}
      ${s.cta ? `<div class="s" style="margin-top:26px">${esc(s.cta)}</div>` : ''}
    </div>${handle(s.handle)}`);
}

// Полезное: тёмная подложка и пункты
function tip(s) {
  return page(`${bg(s.photo, s.pos)}<div class="shade" style="background:rgba(20,14,12,.7)"></div>
    <div class="box" style="top:300px">
      <div class="k" style="margin-bottom:34px">${esc(s.kicker || 'Полезное')}</div>
      ${H(s.lines)}
      <div style="margin-top:70px">${s.points.map((x, i) => `<div class="pt"><span class="num">${i + 1}</span><span>${esc(x)}</span></div>`).join('')}</div>
    </div>
    <div class="box" style="bottom:200px"><div class="k" style="color:#E8C9A9;letter-spacing:.2em">${esc(s.footer || 'Сохраните, пригодится')}</div></div>`, `
    .pt{display:flex;align-items:baseline;gap:30px;padding:26px 0;border-top:1px solid rgba(232,201,169,.45);font-weight:500;font-size:42px;line-height:1.3}
    .pt:last-child{border-bottom:1px solid rgba(232,201,169,.45)}
    .num{font-family:"Cormorant Garamond",serif;font-weight:600;font-size:64px;color:#E8C9A9;min-width:46px}`);
}

// 1 или 2
function duel(s) {
  const half = (o, n, top) => `<div class="hf" style="top:${top}px;background-image:url('${photo(o.photo)}');background-position:${o.pos || 'center'}"></div>
    <div class="cap" style="top:${top + (n === 1 ? 210 : 470)}px"><span class="num">${n}</span><span class="nm">${esc(o.name)}<br><b>${esc(o.sub)}</b></span></div>`;
  return page(`${half(s.a, 1, 0)}${half(s.b, 2, 1150)}
    <div class="band"><div class="k" style="margin-bottom:18px">Выбираем вместе</div>${H([s.q])}<div class="k" style="margin-top:22px;color:#E8C9A9;letter-spacing:.2em">Ответьте цифрой 1 или 2</div></div>`, `
    .hf{position:absolute;left:0;right:0;height:770px;background:center/cover no-repeat}
    .band{position:absolute;left:0;right:0;top:770px;height:380px;z-index:2;background:#1d1613;display:flex;flex-direction:column;justify-content:center;padding:0 90px}
    .band .h{font-size:92px}
    .cap{position:absolute;left:60px;display:flex;align-items:center;gap:22px;background:rgba(29,22,19,.72);padding:10px 34px 10px 24px;border-radius:24px}
    .cap .num{font-family:"Cormorant Garamond",serif;font-weight:600;font-size:120px;line-height:1;color:#E8C9A9}
    .cap .nm{font-weight:600;font-size:32px;line-height:1.35}
    .cap b{color:#E8C9A9}`);
}

async function main() {
  const browser = await chromium.launch();
  const pg = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  for (const [date, slides] of Object.entries(spec.days)) {
    const out = path.join(OUTROOT, date);
    fs.mkdirSync(out, { recursive: true });
    const plan = [];
    for (const [i, s] of slides.entries()) {
      const doc = s.kind === 'duel' ? duel(s) : s.kind === 'tip' ? tip(s) : story(s);
      const f = path.join(out, `_${i + 1}.html`);
      fs.writeFileSync(f, doc);
      await pg.goto('file://' + f);
      await pg.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 15000 }).catch(() => {});
      await pg.waitForTimeout(150);
      await pg.screenshot({ path: path.join(out, `${i + 1}.jpg`), type: 'jpeg', quality: 90 });
      fs.unlinkSync(f);
      plan.push({ n: i + 1, file: `${i + 1}.jpg`, time: s.time || TIMES[i], kind: s.slot || s.kind, about: s.about });
    }
    fs.writeFileSync(path.join(out, 'plan.json'), JSON.stringify({ date, timezone: 'Asia/Almaty (UTC+5)', sale: true, stories: plan }, null, 2));
    console.log(date); plan.forEach(p => console.log(`  ${p.time}  ${p.about}`));
  }
  await browser.close();
}
main().catch(e => { console.error(e); process.exit(1); });
