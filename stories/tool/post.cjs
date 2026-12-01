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

async function main() {
  if (!TOKEN) throw new Error('Нет IG_TOKEN. Добавьте токен в GitHub → Settings → Secrets and variables → Actions → IG_TOKEN.');
  const user = await me();
  console.log(`Instagram: @${user.username}`);
  if (args.includes('--check')) return;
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
  const onlyIdx = args.indexOf('--only');
  const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

  const due = onlyIdx >= 0
    ? plan.stories.filter(s => s.n === Number(args[onlyIdx + 1]))
    : plan.stories.filter(s => !done.includes(s.n) && toMin(s.time) <= nowMin + 10 && nowMin - toMin(s.time) <= 150);

  if (!due.length) { console.log('Сейчас выкладывать нечего.'); return; }
  for (const s of due) {
    const r = await postStory(user, s.file);
    console.log(`✓ ${s.time} ${s.about} (id ${r.id})`);
    if (!done.includes(s.n)) done.push(s.n);
    fs.writeFileSync(doneFile, JSON.stringify(done));
  }
}
main().catch(e => { console.error('::error::' + e.message); process.exit(1); });
