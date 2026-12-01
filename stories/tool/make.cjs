#!/usr/bin/env node
// Собирает 5 сторис на день: node make.cjs [YYYY-MM-DD] [--catalog путь/к/uigebarakat.github.io]
// Результат: out/<дата>/1.png … 5.png и plan.json (что, во сколько, о чём).
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const HERE = __dirname;
const args = process.argv.slice(2);
const date = args.find(a => /^\d{4}-\d{2}-\d{2}$/.test(a)) || new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);
const catIdx = args.indexOf('--catalog');
const CATALOG = catIdx >= 0 ? path.resolve(args[catIdx + 1])
  : fs.existsSync(path.resolve(HERE, '../../index.html')) ? path.resolve(HERE, '../..')
  : path.resolve(HERE, '../../../uigebarakat.github.io');
const outIdx = args.indexOf('--out');
const OUTROOT = outIdx >= 0 ? path.resolve(args[outIdx + 1]) : path.join(HERE, 'out');
const JPEG = args.includes('--jpeg'); // Instagram API принимает только JPEG

const content = JSON.parse(fs.readFileSync(path.join(HERE, 'content.json'), 'utf8'));
const html = fs.readFileSync(path.join(CATALOG, 'index.html'), 'utf8');
const products = JSON.parse(html.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)[1])
  .filter(p => p.price > 1000 && p.photos && p.photos.length);
const inStock = products.filter(p => !p.pre);

// Номер дня от старта: каждый день берём следующий элемент каждой рубрики.
const START = Date.UTC(2026, 11, 1);
const [y, m, d] = date.split('-').map(Number);
const day = Math.round((Date.UTC(y, m - 1, d) - START) / 864e5);
const month = m;
const pick = (arr, k) => arr[((k % arr.length) + arr.length) % arr.length];

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const cleanName = n => n.replace(/[\u{1F300}-\u{1FAFF}☀-➿]/gu, '').trim();
const price = n => n.toLocaleString('ru-RU').replace(/ /g, ' ') + ' ₸';
const photo = id => 'file://' + path.join(CATALOG, 'photos', id + '.jpg');
const sizeLines = s => s ? s.split(' · ') : [];

// Стиль «как у живых сторис»: фото во весь экран + белые плашки текста, как в самом Instagram.
const css = `
@import url("file://${path.join(HERE, 'fonts/fonts.css')}");
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1920px;overflow:hidden;background:#222}
body{font-family:Manrope,sans-serif;position:relative;color:#1b1b1b}
.bg{position:absolute;inset:0;background:center/cover no-repeat}
.dim{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.18) 0%,rgba(0,0,0,0) 28%,rgba(0,0,0,0) 55%,rgba(0,0,0,.45) 100%)}
.stack{position:absolute;left:0;right:0;display:flex;flex-direction:column;align-items:center;gap:0;text-align:center}
.lab{display:inline-block;background:#fff;color:#141414;font-weight:800;font-size:64px;line-height:1.08;padding:14px 30px 16px;border-radius:22px;margin-top:-6px;letter-spacing:-.01em;max-width:960px}
.lab.dark{background:#141414;color:#fff}
.lab.rose{background:#F2D4D2;color:#3a2a2a}
.lab.sm{font-size:44px;font-weight:700;padding:12px 26px 14px;border-radius:18px}
.note{display:inline-block;max-width:880px;margin-top:26px;font-weight:600;font-size:36px;line-height:1.35;color:#fff;background:rgba(18,18,18,.66);padding:16px 28px 18px;border-radius:20px}
.handle{position:absolute;left:50%;transform:translateX(-50%);bottom:120px;white-space:nowrap;color:#fff;font-weight:700;font-size:28px;letter-spacing:.02em;background:rgba(18,18,18,.5);padding:10px 24px;border-radius:999px}
.pill{display:inline-block;padding:12px 26px;border-radius:999px;font-weight:700;font-size:32px}
`;
function page(body, extra = '') {
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><style>${css}${extra}</style></head><body>${body}</body></html>`;
}
const labs = (lines, cls = '') => lines.map(l => `<span class="lab ${cls}">${esc(l)}</span>`).join('');
const bg = id => `<div class="bg" style="background-image:url('${photo(id)}')"></div>`;
const handle = (t = '@uige.barakat') => `<div class="handle">${esc(t)}</div>`;

// 1. Уют / хук: фото + фраза плашками сверху
function cozy(item, p) {
  return page(`${bg(p.photos[1] || p.photos[0])}<div class="dim"></div>
    <div class="stack" style="top:300px">${labs(item.lines)}
    ${item.note ? `<div class="note">${esc(item.note)}</div>` : ''}</div>${handle()}`);
}

// 2. Товар дня: фото во весь экран, снизу название, цена, наличие, призыв
let GIFT_BADGE = null;
function product(p) {
  const sizes = sizeLines(p.size).filter(s => !/^\d-спальный$/i.test(s)).slice(0, 3).join(' · ');
  return page(`${bg(p.photos[0])}<div class="dim"></div>
    <div class="stack" style="top:250px"><span class="lab sm rose">${p.cat === 'Покрывало' ? 'покрывало дня' : 'комплект дня'}</span></div>
    <div class="stack" style="bottom:330px">
      <span class="lab">${esc(cleanName(p.name))}</span>
      <span class="lab dark">${price(p.price)}</span>
      ${sizes ? `<div class="note" style="font-size:28px;margin-top:18px;padding:10px 22px">${esc(sizes)}</div>` : ''}
      ${GIFT_BADGE ? `<div style="margin-top:22px"><span class="pill" style="background:#fff;color:#141414">${esc(GIFT_BADGE)}</span></div>` : ''}
      <div style="margin-top:14px"><span class="pill" style="background:${p.pre ? '#F2D4D2;color:#3a2a2a' : '#CFE3E1;color:#203836'}">${p.pre ? 'под заказ' : 'в наличии · Астана'}</span></div>
      <div class="note">напишите «хочу» в ответ —<br>пришлю видео и все детали</div>
    </div>${handle()}`);
}

// 3. Полезное: хук плашками + 3 коротких пункта
function tip(t, p) {
  return page(`${bg(p.photos[0])}<div class="dim" style="background:rgba(20,16,16,.52)"></div>
    <div class="stack" style="top:280px">${labs(t.hook)}</div>
    <div class="stack" style="top:${330 + t.hook.length * 86 + 120}px;gap:26px">
      ${t.points.map((x, i) => `<div class="pt"><span class="n">${i + 1}</span><span>${esc(x)}</span></div>`).join('')}
    </div>
    <div class="stack" style="bottom:300px"><span class="lab sm rose">сохраните, пригодится</span></div>${handle()}`, `
    .pt{display:flex;align-items:center;gap:26px;background:rgba(255,255,255,.95);border-radius:26px;padding:26px 36px;width:880px;text-align:left;font-weight:700;font-size:44px;line-height:1.2}
    .n{flex:0 0 70px;height:70px;border-radius:50%;background:#141414;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:38px}`);
}

// 4. 1 или 2: два фото сверху и снизу, вопрос посередине
function duel(q, a, b) {
  const half = (p, n, top) => `<div class="h" style="top:${top}px;background-image:url('${photo(p.photos[0])}')">
    <span class="num">${n}</span><span class="cap">${esc(cleanName(p.name))} · ${price(p.price)}</span></div>`;
  return page(`${half(a, 1, 0)}${half(b, 2, 960)}
    <div class="stack" style="top:888px">${labs([q])}</div>
    <div class="stack" style="bottom:200px"><span class="lab sm">ответьте цифрой 1 или 2</span></div>`, `
    .h{position:absolute;left:0;right:0;height:960px;background:center/cover no-repeat}
    .num{position:absolute;left:60px;top:60px;width:120px;height:120px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:68px}
    .h:first-child .num{top:230px}
    .cap{position:absolute;right:40px;bottom:120px;background:rgba(20,20,20,.72);color:#fff;font-weight:700;font-size:32px;padding:10px 22px;border-radius:14px}
    .h:nth-child(2) .cap{bottom:300px}`);
}

// 5. Условия: фото + крупная плашка-оффер
function info(it, p) {
  return page(`${bg(p.photos[0])}<div class="dim" style="background:linear-gradient(180deg,rgba(0,0,0,.05),rgba(0,0,0,.5))"></div>
    <div class="stack" style="top:620px">${labs(it.lines.slice(0, -1))}<span class="lab dark" style="font-size:88px">${esc(it.lines.at(-1))}</span>
    ${it.note ? `<div class="note">${esc(it.note)}</div>` : ''}</div>${handle('WhatsApp +7 778 419 55 46 · @uige.barakat')}`);
}

async function main() {
  const out = path.join(OUTROOT, date);
  fs.mkdirSync(out, { recursive: true });

  const cozyPool = content.cozy.filter(c => !c.season || c.season.includes(month));
  const prod = pick(inStock, day);
  const others = products.filter(p => p.id !== prod.id);
  // Для «1 или 2» берём два непохожих товара (разные первые слова в названии)
  const root = p => cleanName(p.name).replace(/^Комплект\s+/i, '').split(/\s+/)[0].toLowerCase();
  const a = pick(others, day * 2 + 1);
  const b = pick(others.filter(p => p.id !== a.id && root(p) !== root(a) && p.cat === a.cat), day * 3 + 2);
  const rest = others.filter(p => ![a.id, b.id].includes(p.id));
  const decor = pick(rest, day + 3);
  const infoPic = pick(rest.filter(p => p.id !== decor.id), day * 5 + 7);
  const tipPic = pick(rest.filter(p => ![decor.id, infoPic.id].includes(p.id)), day * 7 + 2);
  const cz = pick(cozyPool, day);
  const tp = pick(content.tips, day);
  // Сезонные акции (every_other_day) показываем через день, остальное — по кругу
  const infoPool = content.info.filter(x => !x.season || x.season.includes(month));
  const promoPool = infoPool.filter(x => x.every_other_day);
  const restPool = infoPool.filter(x => !x.every_other_day);
  const inf = promoPool.length && day % 2 === 0 ? pick(promoPool, day / 2) : pick(restPool.length ? restPool : infoPool, Math.floor(day / 2));
  GIFT_BADGE = content.gift_badge && content.gift_badge.season.includes(month) ? content.gift_badge.text : null;

  const plan = [];
  const pages = [];
  for (const [i, s] of content.slots.entries()) {
    let doc, about;
    if (s.kind === 'cozy') { doc = cozy(cz, decor); about = 'Уют: ' + cz.lines.join(' '); }
    if (s.kind === 'product') { doc = product(prod); about = 'Товар дня: ' + cleanName(prod.name); }
    if (s.kind === 'tip') { doc = tip(tp, tipPic); about = 'Полезное: ' + tp.hook.join(' '); }
    if (s.kind === 'duel') { const q = pick(content.questions, day); doc = duel(q, a, b); about = `1 или 2: ${cleanName(a.name)} / ${cleanName(b.name)}`; }
    if (s.kind === 'info') { doc = info(inf, infoPic); about = 'Условия: ' + inf.lines.join(' '); }
    pages.push(doc);
    plan.push({ n: i + 1, file: `${i + 1}.${JPEG ? 'jpg' : 'png'}`, time: s.time, kind: s.kind, about });
  }

  const browser = await chromium.launch();
  const pg = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  for (const [i, doc] of pages.entries()) {
    const f = path.join(out, `_${i + 1}.html`);
    fs.writeFileSync(f, doc);
    await pg.goto('file://' + f);
    await pg.evaluate(() => document.fonts.ready);
    await pg.waitForTimeout(150);
    await pg.screenshot(JPEG ? { path: path.join(out, `${i + 1}.jpg`), type: 'jpeg', quality: 90 } : { path: path.join(out, `${i + 1}.png`) });
    fs.unlinkSync(f);
  }
  await browser.close();
  fs.writeFileSync(path.join(out, 'plan.json'), JSON.stringify({ date, timezone: 'Asia/Almaty (UTC+5)', stories: plan }, null, 2));
  console.log(out);
  plan.forEach(p => console.log(`${p.time}  ${p.about}`));
}
main().catch(e => { console.error(e); process.exit(1); });
