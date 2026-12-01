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

const css = `
@import url("file://${path.join(HERE, 'fonts/fonts.css')}");
:root{--blush:#F7E9E7;--rose:#EDC4C4;--rose-deep:#B98587;--sage:#B4CDCB;--sage-deep:#5B7F7C;--cocoa:#3F3838;--muted:#7D7272;--white:#FFFCFB;--line:#EAD9D7;}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1920px;overflow:hidden}
body{background:var(--blush);color:var(--cocoa);font-family:Manrope,sans-serif;position:relative}
.serif{font-family:"Cormorant Garamond",serif;font-weight:600;line-height:1.02;letter-spacing:-.01em}
.script{font-family:"Marck Script",cursive;color:var(--rose-deep)}
.mono{font-family:"IBM Plex Mono",monospace;letter-spacing:.08em;text-transform:uppercase}
.brand{position:absolute;left:0;right:0;bottom:150px;text-align:center;font-size:30px;color:var(--muted)}
.brand b{font-family:"Marck Script",cursive;font-weight:400;font-size:46px;color:var(--rose-deep);display:block;margin-bottom:4px;text-transform:none;letter-spacing:0}
.frame{position:absolute;inset:48px;border:2px solid var(--line);border-radius:44px;pointer-events:none}
.chip{display:inline-block;padding:14px 30px;border-radius:999px;font-size:28px}
`;

function page(body, extra = '') {
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><style>${css}${extra}</style></head><body>${body}</body></html>`;
}

const brand = (label = 'каталог — ссылка в шапке профиля') =>
  `<div class="brand mono"><b>Uige Barakat</b>${esc(label)}</div>`;

// 1. Уют: фото во весь экран + мягкий текст
function cozy(item, p) {
  return page(`
    <div class="bg"></div><div class="shade"></div>
    <div class="box">
      <div class="script k">для уюта</div>
      <h1 class="serif">${esc(item.title)}</h1>
      <p>${esc(item.text)}</p>
    </div>
    <div class="brand mono light"><b>Uige Barakat</b>@uige.barakat</div>`, `
    .bg{position:absolute;inset:0;background:url("${photo(p.photos[1] || p.photos[0])}") center/cover}
    .shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(63,56,56,0) 30%,rgba(63,56,56,.55) 58%,rgba(63,56,56,.86) 100%)}
    .box{position:absolute;left:90px;right:90px;bottom:330px;color:var(--white)}
    .k{font-size:64px;color:var(--rose);margin-bottom:10px}
    h1{font-size:100px;margin-bottom:34px}
    p{font-size:40px;line-height:1.45;opacity:.95}
    .light{color:rgba(255,252,251,.8)} .light b{color:var(--rose)}`);
}

// 2. Товар дня
function product(p) {
  const pre = p.pre;
  return page(`
    <div class="ph"></div>
    <div class="card">
      <div class="script k">${p.cat === 'Покрывало' ? 'покрывало дня' : 'комплект дня'}</div>
      <h1 class="serif">${esc(cleanName(p.name))}</h1>
      <div class="sz mono">${sizeLines(p.size).map(esc).join('<br>')}</div>
      <div class="row">
        <div class="pr serif">${price(p.price)}</div>
        <div class="chip mono ${pre ? 'pre' : 'ok'}">${pre ? 'предзаказ' : 'в наличии · Астана'}</div>
      </div>
      <div class="cta">Ответьте «хочу» на эту сторис — пришлём фото поближе и все детали</div>
    </div>
    ${brand()}`, `
    .ph{position:absolute;left:0;right:0;top:0;bottom:560px;background:url("${photo(p.photos[0])}") center/cover}
    .card{position:absolute;left:56px;right:56px;bottom:260px;background:var(--white);border-radius:48px;padding:52px 64px 56px;box-shadow:0 20px 60px rgba(63,56,56,.12)}
    .k{font-size:54px;margin-bottom:2px}
    h1{font-size:92px;margin-bottom:18px}
    .sz{font-size:23px;line-height:1.6;color:var(--muted);margin-bottom:26px;min-height:20px}
    .row{display:flex;align-items:center;justify-content:space-between;gap:20px;margin-bottom:26px}
    .pr{font-size:86px;color:var(--cocoa)}
    .ok{background:var(--sage);color:#25403E}.pre{background:var(--rose);color:#5a3a3b}
    .cta{font-size:32px;line-height:1.4;color:var(--cocoa);border-top:2px solid var(--line);padding-top:24px}
    .brand{bottom:120px}`);
}

// 3. Полезное
function tip(t, n) {
  return page(`
    <div class="frame"></div>
    <div class="wrap">
      <div class="mono lab">полезное · №${n}</div>
      <h1 class="serif">${esc(t.title)}</h1>
      <ol>${t.points.map((x, i) => `<li><span class="serif num">${i + 1}</span><span>${esc(x)}</span></li>`).join('')}</ol>
      <div class="script save">сохраните, чтобы не потерять</div>
    </div>
    ${brand('@uige.barakat · домашний текстиль')}`, `
    .wrap{position:absolute;left:110px;right:110px;top:250px;bottom:300px;display:flex;flex-direction:column;justify-content:center}
    .lab{font-size:30px;color:var(--sage-deep);margin-bottom:34px}
    h1{font-size:124px;margin-bottom:80px}
    ol{list-style:none;display:flex;flex-direction:column;gap:54px}
    li{display:flex;gap:36px;align-items:flex-start;font-size:47px;line-height:1.4}
    .num{flex:0 0 76px;height:76px;border-radius:50%;background:var(--white);border:2px solid var(--rose);display:flex;align-items:center;justify-content:center;font-size:48px;color:var(--rose-deep);margin-top:-4px}
    .save{font-size:62px;margin-top:90px}`);
}

// 4. Голосование 1 или 2
function duel(q, a, b) {
  const cell = (p, n) => `
    <div class="c"><div class="im" style="background-image:url('${photo(p.photos[0])}')"><span class="serif n">${n}</span></div>
    <div class="nm serif">${esc(cleanName(p.name))}</div><div class="mono pp">${price(p.price)}</div></div>`;
  return page(`
    <div class="top"><div class="script k">выбираем вместе</div><h1 class="serif">${esc(q)}</h1></div>
    <div class="g">${cell(a, 1)}${cell(b, 2)}</div>
    <div class="ans">Ответьте на эту сторис цифрой <b>1</b> или <b>2</b></div>
    ${brand()}`, `
    .top{position:absolute;left:90px;right:90px;top:260px;text-align:center}
    .k{font-size:60px}
    h1{font-size:96px;margin-top:6px}
    .g{position:absolute;left:60px;right:60px;top:590px;display:grid;grid-template-columns:1fr 1fr;gap:36px}
    .im{height:760px;border-radius:40px;background:center/cover;position:relative;box-shadow:0 16px 44px rgba(63,56,56,.14)}
    .n{position:absolute;left:24px;top:20px;width:96px;height:96px;border-radius:50%;background:var(--white);display:flex;align-items:center;justify-content:center;font-size:66px;color:var(--rose-deep)}
    .nm{font-size:52px;margin-top:22px;text-align:center}
    .pp{font-size:24px;color:var(--muted);text-align:center;margin-top:6px}
    .ans{position:absolute;left:90px;right:90px;top:1560px;text-align:center;font-size:38px;line-height:1.4}
    .ans b{font-family:"Cormorant Garamond",serif;font-size:60px;color:var(--rose-deep)}
    .brand{bottom:110px}`);
}

// 5. Условия
function info(it, p) {
  return page(`
    <div class="frame"></div>
    <div class="wrap">
      <div class="ph"></div>
      <div class="script k">на заметку</div>
      <h1 class="serif">${esc(it.title)}</h1>
      <ul>${it.lines.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <div class="ask">Остались вопросы — просто напишите нам, ответим</div>
    </div>
    ${brand('wa.me/77784195546 · @uige.barakat')}`, `
    .ph{flex:1 1 auto;min-height:420px;margin-bottom:40px;border-radius:300px 300px 40px 40px;background:url("${photo(p.photos[0])}") center/cover}
    .wrap{position:absolute;left:110px;right:110px;top:240px;bottom:290px;display:flex;flex-direction:column}
    .k{font-size:58px}
    h1{font-size:104px;margin:4px 0 40px}
    ul{list-style:none;display:flex;flex-direction:column;gap:22px}
    li{font-size:46px;line-height:1.38;padding-left:54px;position:relative}
    li:before{content:"";position:absolute;left:0;top:.5em;width:22px;height:22px;border-radius:50%;background:var(--sage)}
    .ask{margin-top:44px;font-size:34px;color:var(--muted)}`);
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
  const cz = pick(cozyPool, day);
  const tp = pick(content.tips, day);
  const inf = pick(content.info, day);

  const plan = [];
  const pages = [];
  for (const [i, s] of content.slots.entries()) {
    let doc, about;
    if (s.kind === 'cozy') { doc = cozy(cz, decor); about = 'Уют: ' + cz.title; }
    if (s.kind === 'product') { doc = product(prod); about = 'Товар дня: ' + cleanName(prod.name); }
    if (s.kind === 'tip') { doc = tip(tp, (day % content.tips.length) + 1); about = 'Полезное: ' + tp.title; }
    if (s.kind === 'duel') { const q = pick(content.questions, day); doc = duel(q, a, b); about = `1 или 2: ${cleanName(a.name)} / ${cleanName(b.name)}`; }
    if (s.kind === 'info') { doc = info(inf, infoPic); about = 'Условия: ' + inf.title; }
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
