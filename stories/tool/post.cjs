#!/usr/bin/env node
// Публикует сторис через официальный Instagram API (бесплатно).
//   node post.cjs            — выложить сторис, время которых уже наступило (и ещё не выложены)
//   node post.cjs --only 2   — выложить сторис №2 сегодняшнего дня прямо сейчас
//   node post.cjs --check    — проверить токен, ничего не публикуя
//   node post.cjs --refresh  — продлить токен (Instagram даёт токен на 60 дней, продление отодвигает срок)
// Токен берётся из переменной IG_TOKEN (секрет GitHub).
const fs = require('fs');
const path = require('path');

// Ключ от входа через Instagram начинается с IGAA… (graph.instagram.com),
// ключ от входа через Facebook — с EAA… (graph.facebook.com). Поддерживаем оба.
const FB = (process.env.IG_TOKEN || '').startsWith('EA');
const G = FB ? 'https://graph.facebook.com/v21.0' : 'https://graph.instagram.com/v21.0';
const TOKEN = process.env.IG_TOKEN;
const SITE = 'https://uigebarakat.github.io/stories';
const RAW = 'https://raw.githubusercontent.com/uigebarakat/uigebarakat.github.io/main/stories';
const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const astana = new Date(Date.now() + 5 * 3600e3);
const date = astana.toISOString().slice(0, 10);
const nowMin = astana.getUTCHours() * 60 + astana.getUTCMinutes();
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function ig(method, p, params = {}) {
  const u = new URL(p.startsWith('http') ? p : G + p);
  const body = new URLSearchParams({ ...params, access_token: TOKEN });
  const r = method === 'GET'
    ? await fetch(u + (u.search ? '&' : '?') + body)
    : await fetch(u, { method, body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`${method} ${u.pathname}: ${JSON.stringify(j.error || j).slice(0, 400)}`);
  return j;
}

async function me() {
  if (process.env.IG_USER_ID) return { id: process.env.IG_USER_ID, username: process.env.IG_USERNAME || process.env.IG_USER_ID };
  if (!FB) {
    const j = await ig('GET', '/me', { fields: 'user_id,username' });
    return { id: j.user_id || j.id, username: j.username };
  }
  // Facebook: ищем Instagram, привязанный к странице (ключ пользователя или ключ страницы)
  const pages = await ig('GET', '/me/accounts', { fields: 'name,instagram_business_account{id,username}' }).catch(() => null);
  let acc = pages && (pages.data || []).map(p => p.instagram_business_account).find(Boolean);
  if (!acc) {
    const pg = await ig('GET', '/me', { fields: 'instagram_business_account{id,username}' }).catch(() => ({}));
    acc = pg.instagram_business_account;
  }
  if (!acc) {
    // Ключ системного пользователя (Unified login): ищем Instagram через бизнес-портфолио
    const biz = await ig('GET', '/me/businesses', { fields: 'id,name' }).catch(() => ({ data: [] }));
    for (const bz of biz.data || []) {
      for (const edge of ['owned_instagram_accounts', 'instagram_accounts']) {
        const r = await ig('GET', `/${bz.id}/${edge}`, { fields: 'id,username' }).catch(() => ({ data: [] }));
        const hit = (r.data || []).find(x => !process.env.IG_USERNAME || x.username === process.env.IG_USERNAME) || (r.data || [])[0];
        if (hit) { acc = hit; break; }
      }
      if (acc) break;
    }
  }
  if (!acc) throw new Error('К этому ключу не привязан Instagram-аккаунт (нужна страница Facebook, связанная с @uige.barakat).');
  return { id: acc.id, username: acc.username };
}

async function publicUrl(file) {
  for (const base of process.env.STORIES_BASE ? [process.env.STORIES_BASE] : [SITE, RAW]) {
    const url = `${base}/${date}/${file}`;
    for (let i = 0; i < 10; i++) {
      const r = await fetch(url, { method: 'HEAD' }).catch(() => null);
      if (r && r.ok) return url;
      await sleep(15000);
    }
  }
  throw new Error(`Картинка ${file} не открывается по ссылке — GitHub Pages ещё не обновился?`);
}

async function postStory(user, file) {
  const image_url = await publicUrl(file);
  const c = await ig('POST', `/${user.id}/media`, { image_url, media_type: 'STORIES' });
  for (let i = 0; i < 20; i++) {
    const s = await ig('GET', `/${c.id}`, { fields: 'status_code' });
    if (s.status_code === 'FINISHED') break;
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Error(`Instagram не принял картинку: ${s.status_code}`);
    await sleep(3000);
  }
  return ig('POST', `/${user.id}/media_publish`, { creation_id: c.id });
}

// Статистика сторис: Instagram отдаёт её только пока сторис живёт (24 ч), поэтому собираем каждое утро
// за вчера и сохраняем в stories/stats/<дата>.json — по этим цифрам потом выбираем, что работает.
async function insights(user) {
  const metrics = ['reach', 'views', 'replies', 'shares', 'total_interactions', 'navigation'];
  for (const back of [1, 0]) {
    const d = new Date(astana.getTime() - back * 864e5).toISOString().slice(0, 10);
    const pf = path.join(ROOT, d, 'posted.json');
    if (!fs.existsSync(pf)) continue;
    const out = [];
    for (const s of JSON.parse(fs.readFileSync(pf, 'utf8')).filter(x => typeof x === 'object' && x.id)) {
      const row = { ...s };
      for (const m of metrics) {
        const extra = m === 'navigation' ? { breakdown: 'story_navigation_action_type' } : {};
        const j = await ig('GET', `/${s.id}/insights`, { metric: m, ...extra }).catch(e => ({ err: e.message.slice(0, 120) }));
        const v = j.data && j.data[0];
        if (v) row[m] = v.total_value ? (v.total_value.breakdowns ? Object.fromEntries((v.total_value.breakdowns[0].results || []).map(r => [r.dimension_values[0], r.value])) : v.total_value.value) : (v.values && v.values[0] && v.values[0].value);
      }
      out.push(row);
    }
    if (!out.length) continue;
    fs.mkdirSync(path.join(ROOT, 'stats'), { recursive: true });
    const f = path.join(ROOT, 'stats', d + '.json');
    const old = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : [];
    const merged = out.map(r => ({ ...(old.find(o => o.id === r.id) || {}), ...Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)) }));
    fs.writeFileSync(f, JSON.stringify(merged, null, 1));
    merged.forEach(r => console.log(`${d} ${r.time} охват ${r.reach ?? '—'} · ответы ${r.replies ?? '—'} · ${r.about}`));
  }
}

async function main() {
  if (!TOKEN) throw new Error('Нет IG_TOKEN. Добавьте токен в GitHub → Settings → Secrets and variables → Actions → IG_TOKEN.');
  const user = await me();
  console.log(`Instagram: @${user.username}`);
  if (args.includes('--check')) return;
  if (args.includes('--insights')) return insights(user);
  if (args.includes('--refresh')) {
    if (FB) { console.log('Ключ Facebook: продление не требуется или делается вручную.'); return; }
    const j = await ig('GET', 'https://graph.instagram.com/refresh_access_token', { grant_type: 'ig_refresh_token' });
    const days = Math.round((j.expires_in || 0) / 86400);
    console.log(`Токен продлён ещё на ${days} дн.`);
    if (j.access_token && j.access_token !== TOKEN) console.log('::warning::Instagram выдал новый токен — обновите секрет IG_TOKEN.');
    return;
  }

  const dir = path.join(ROOT, date);
  const plan = JSON.parse(fs.readFileSync(path.join(dir, 'plan.json'), 'utf8'));
  const doneFile = path.join(dir, 'posted.json');
  const done = fs.existsSync(doneFile) ? JSON.parse(fs.readFileSync(doneFile, 'utf8')) : [];
  const isDone = n => done.some(d => (typeof d === 'number' ? d : d.n) === n);
  const onlyIdx = args.indexOf('--only');
  const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

  const due = onlyIdx >= 0
    ? plan.stories.filter(s => s.n === Number(args[onlyIdx + 1]))
    : plan.stories.filter(s => !isDone(s.n) && toMin(s.time) <= nowMin + 10 && nowMin - toMin(s.time) <= 150);

  if (!due.length) { console.log('Сейчас выкладывать нечего.'); return; }
  for (const s of due) {
    const r = await postStory(user, s.file);
    console.log(`✓ ${s.time} ${s.about} (id ${r.id})`);
    if (!isDone(s.n)) done.push({ n: s.n, id: r.id, kind: s.kind, about: s.about, time: s.time });
    fs.writeFileSync(doneFile, JSON.stringify(done));
  }
}
main().catch(e => { console.error('::error::' + e.message); process.exit(1); });
