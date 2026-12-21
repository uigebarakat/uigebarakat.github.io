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
// Туркменские комплекты: только фото (цены и размеры пока не заведены) — stories/tool/turkmen/t01.jpg …
const TURK = fs.existsSync(path.join(HERE, 'turkmen')) ? fs.readdirSync(path.join(HERE, 'turkmen')).filter(f => /\.jpg$/i.test(f)).sort() : [];
const turkUrl = f => 'file://' + path.join(HERE, 'turkmen', f);
const turkNo = f => parseInt(f.replace(/\D/g, ''), 10);

// Дизайн «Журнал»: фото во весь экран, крупная антиква, тонкие золотые акценты, без плашек.
const css = `
@import url("file://${path.join(HERE, 'fonts/fonts.css')}");
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1920px;overflow:hidden;background:#1d1613}
body{font-family:Manrope,sans-serif;position:relative;color:#fff}
.bg{position:absolute;inset:0;background:center/cover no-repeat}
.shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(20,14,12,.35) 0%,rgba(20,14,12,0) 20%,rgba(20,14,12,0) 40%,rgba(20,14,12,.85) 100%)}
.box{position:absolute;left:90px;right:90px}
.k{font-weight:600;font-size:30px;letter-spacing:.3em;text-transform:uppercase;opacity:.9}
.h{font-family:"Cormorant Garamond",serif;font-weight:600;font-size:116px;line-height:1.0;letter-spacing:-.005em}
.h span{display:block;white-space:nowrap}
.gold{color:#E8C9A9}
.n{font-weight:500;font-size:38px;line-height:1.45;border-left:3px solid #E8C9A9;padding-left:28px;opacity:.95}
.s{font-weight:500;font-size:30px;line-height:1.5;opacity:.88}
.chip{display:inline-block;border:2px solid rgba(255,255,255,.75);border-radius:999px;padding:12px 26px;font-weight:600;font-size:28px;margin-right:14px}
.chip.g{border-color:#E8C9A9;color:#E8C9A9}
.handle{position:absolute;left:90px;bottom:130px;font-weight:600;font-size:28px;letter-spacing:.25em;opacity:.85}
`;
// подгоняем размер заголовка, чтобы строки не вылезали за край
const fit = `<script>document.fonts.ready.then(()=>{document.querySelectorAll('.h').forEach(h=>{let s=parseFloat(getComputedStyle(h).fontSize);while([...h.querySelectorAll('span')].some(x=>x.scrollWidth>h.clientWidth)&&s>56){s-=4;h.style.fontSize=s+'px'}});document.body.dataset.ready=1})</script>`;
function page(body, extra = '') {
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><style>${css}${extra}</style></head><body>${body}${fit}</body></html>`;
}
const H = (lines, cls = '') => `<div class="h ${cls}">${lines.map(l => `<span>${esc(l)}</span>`).join('')}</div>`;
const bg = id => `<div class="bg" style="background-image:url('${photo(id)}')"></div>`;
const handle = (t = '@UIGE.BARAKAT') => `<div class="handle">${esc(t)}</div>`;
let GIFT_BADGE = null;

// 1. Уют
function cozy(item, p) {
  return page(`${bg(p.photos[1] || p.photos[0])}<div class="shade"></div>
    <div class="box" style="bottom:300px">
      <div class="k" style="margin-bottom:30px">Uige Barakat · уют</div>
      ${H(item.lines)}
      ${item.note ? `<div class="n" style="margin-top:34px">${esc(item.note)}</div>` : ''}
    </div>${handle()}`);
}

// 2. Товар дня
function product(p) {
  const sizes = sizeLines(p.size).filter(s => !/^\d-спальный$/i.test(s)).slice(0, 3).join(' · ');
  const name = cleanName(p.name).replace(/^Комплект\s+/i, '');
  return page(`${bg(p.photos[0])}<div class="shade"></div>
    <div class="box" style="top:220px"><div class="k">${p.cat === 'Покрывало' ? 'Покрывало дня' : 'Комплект дня'}</div></div>
    <div class="box" style="bottom:290px">
      ${H([name])}
      <div class="h gold" style="font-size:88px;margin:14px 0 24px">${price(p.price)}</div>
      ${sizes ? `<div class="s">${esc(sizes)}</div>` : ''}
      <div style="margin-top:28px">${GIFT_BADGE ? `<span class="chip g">${esc(GIFT_BADGE)}</span>` : ''}<span class="chip">${p.pre ? 'под заказ' : 'в наличии'}</span></div>
      <div class="s" style="margin-top:32px">Напишите «хочу» в ответ — пришлю видео и детали</div>
    </div>${handle()}`);
}

// 2б. Туркменский комплект (через день вместо «Товара дня»)
function turkmen(f) {
  return page(`<div class="bg" style="background-image:url('${turkUrl(f)}');background-position:56% center"></div><div class="shade"></div>
    <div class="box" style="top:220px"><div class="k">Новинка · узор № ${turkNo(f)}</div></div>
    <div class="box" style="bottom:240px">
      ${H(['Туркменские', 'комплекты'])}
      <div class="n" style="margin-top:30px">Яркие, как будто лето задержалось в спальне. Всего ${TURK.length} узоров — покажу каждый.</div>
      <div style="margin-top:26px">${(content.turkmen_sizes || []).map(x => `<div class="s" style="margin-top:12px;font-size:27px;line-height:1.4"><b style="color:#E8C9A9">${esc(x.title)}</b><br>${x.items.map(i => esc(i).replace(/ /g, '&nbsp;')).join(' · ')}</div>`).join('')}</div>
      <div style="margin-top:24px">${GIFT_BADGE ? `<span class="chip g">${esc(GIFT_BADGE)}</span>` : ''}</div>
      <div class="s" style="margin-top:24px">Напишите «№ ${turkNo(f)}» в ответ — пришлю цену и видео</div>
    </div>${handle()}`);
}

// 3. Полезное
function tip(t, p) {
  return page(`${bg(p.photos[0])}<div class="shade" style="background:rgba(20,14,12,.66)"></div>
    <div class="box" style="top:300px">
      <div class="k" style="margin-bottom:34px">Полезное</div>
      ${H(t.hook)}
      <div style="margin-top:70px">${t.points.map((x, i) => `<div class="pt"><span class="num">${i + 1}</span><span>${esc(x)}</span></div>`).join('')}</div>
    </div>
    <div class="box" style="bottom:200px"><div class="k" style="color:#E8C9A9;letter-spacing:.2em">Сохраните, пригодится</div></div>`, `
    .pt{display:flex;align-items:baseline;gap:30px;padding:26px 0;border-top:1px solid rgba(232,201,169,.45);font-weight:500;font-size:44px;line-height:1.3}
    .pt:last-child{border-bottom:1px solid rgba(232,201,169,.45)}
    .num{font-family:"Cormorant Garamond",serif;font-weight:600;font-size:64px;color:#E8C9A9;min-width:46px}`);
}

// 4. 1 или 2
function duel(q, a, b) {
  const half = (p, n, top) => p.turk
    ? `<div class="hf" style="top:${top}px;background-image:url('${turkUrl(p.turk)}');background-position:center 60%"></div>
    <div class="cap" style="top:${top + (n === 1 ? 210 : 470)}px"><span class="num">${n}</span><span class="nm">Туркменский комплект<br><b>узор № ${turkNo(p.turk)}</b></span></div>`
    : `<div class="hf" style="top:${top}px;background-image:url('${photo(p.photos[0])}')"></div>
    <div class="cap" style="top:${top + (n === 1 ? 210 : 470)}px"><span class="num">${n}</span><span class="nm">${esc(cleanName(p.name))}<br><b>${price(p.price)}</b></span></div>`;
  return page(`${half(a, 1, 0)}${half(b, 2, 1150)}
    <div class="band"><div class="k" style="margin-bottom:18px">Выбираем вместе</div>${H([q])}<div class="k" style="margin-top:22px;color:#E8C9A9;letter-spacing:.2em">Ответьте цифрой 1 или 2</div></div>`, `
    .hf{position:absolute;left:0;right:0;height:770px;background:center/cover no-repeat}
    .band{position:absolute;left:0;right:0;top:770px;height:380px;z-index:2;background:#1d1613;display:flex;flex-direction:column;justify-content:center;padding:0 90px}
    .band .h{font-size:92px}
    .cap{position:absolute;left:60px;display:flex;align-items:center;gap:22px;background:rgba(29,22,19,.72);padding:10px 34px 10px 24px;border-radius:24px}
    .cap .num{font-family:"Cormorant Garamond",serif;font-weight:600;font-size:120px;line-height:1;color:#E8C9A9}
    .cap .nm{font-weight:600;font-size:32px;line-height:1.35}
    .cap b{color:#E8C9A9}`);
}

// 5. Условия
function info(it, p) {
  return page(`${bg(p.photos[0])}<div class="shade"></div>
    <div class="box" style="bottom:300px">
      <div class="k" style="margin-bottom:30px">На заметку</div>
      ${H(it.lines.slice(0, -1))}${H([it.lines.at(-1)], 'gold')}
      ${it.note ? `<div class="n" style="margin-top:34px">${esc(it.note)}</div>` : ''}
    </div>${handle('WHATSAPP +7 778 419 55 46')}`);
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
  // Если пары той же категории нет (например, осталось одно покрывало), берём любой другой товар
  const bPool = [
    others.filter(p => p.id !== a.id && root(p) !== root(a) && p.cat === a.cat),
    others.filter(p => p.id !== a.id && root(p) !== root(a)),
    others.filter(p => p.id !== a.id),
  ].find(l => l.length);
  const b = pick(bPool, day * 3 + 2);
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

  // Туркменские: нечётные дни — в 12:00, чётные — в «1 или 2»; узоры идут по кругу
  const turkDay = TURK.length && day % 2 === 1;
  const turkDuel = TURK.length > 1 && day % 2 === 0;
  const tf = TURK.length ? pick(TURK, Math.floor(day / 2)) : null;
  const ta = TURK.length > 1 ? pick(TURK, day + 5) : null;
  const tb = TURK.length > 1 ? pick(TURK.filter(f => f !== ta), day * 3 + 1) : null;

  const plan = [];
  const pages = [];
  for (const [i, s] of content.slots.entries()) {
    let doc, about;
    if (s.kind === 'cozy') { doc = cozy(cz, decor); about = 'Уют: ' + cz.lines.join(' '); }
    if (s.kind === 'product') {
      if (turkDay) { doc = turkmen(tf); about = 'Новинка: туркменский комплект, узор № ' + turkNo(tf); }
      else { doc = product(prod); about = 'Товар дня: ' + cleanName(prod.name); }
    }
    if (s.kind === 'tip') { doc = tip(tp, tipPic); about = 'Полезное: ' + tp.hook.join(' '); }
    if (s.kind === 'duel') {
      const q = pick(content.questions, day);
      if (turkDuel) { doc = duel(q, { turk: ta }, { turk: tb }); about = `1 или 2: туркменские узоры № ${turkNo(ta)} / № ${turkNo(tb)}`; }
      else { doc = duel(q, a, b); about = `1 или 2: ${cleanName(a.name)} / ${cleanName(b.name)}`; }
    }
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
    await pg.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 15000 }).catch(() => {});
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
