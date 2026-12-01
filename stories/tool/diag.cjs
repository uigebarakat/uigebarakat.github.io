// Диагностика: что видит ключ (сам ключ не печатается)
const T = process.env.IG_TOKEN || '';
const hosts = ['https://graph.facebook.com/v21.0', 'https://graph.instagram.com/v21.0'];
const paths = [
  '/me?fields=id,name,username,user_id',
  '/me/accounts?fields=id,name,instagram_business_account{id,username},connected_instagram_account{id,username}',
  '/me/businesses?fields=id,name',
  '/me/instagram_accounts?fields=id,username',
  '/me/assigned_business_assets',
  '/me/permissions',
];
(async () => {
  console.log('prefix', T.slice(0, 4), 'len', T.length);
  for (const h of hosts) for (const p of paths) {
    const u = h + p + (p.includes('?') ? '&' : '?') + 'access_token=' + encodeURIComponent(T);
    const r = await fetch(u).then(r => r.text()).catch(e => String(e));
    console.log('\n' + h.replace('https://', '') + p + '\n  ' + r.slice(0, 700));
  }
  const biz = await fetch(`${hosts[0]}/me/businesses?fields=id&access_token=${encodeURIComponent(T)}`).then(r => r.json()).catch(() => ({}));
  for (const b of biz.data || []) for (const e of ['owned_instagram_accounts', 'instagram_accounts', 'client_instagram_assets', 'owned_pages']) {
    const r = await fetch(`${hosts[0]}/${b.id}/${e}?fields=id,username,name,instagram_business_account{id,username}&access_token=${encodeURIComponent(T)}`).then(r => r.text());
    console.log(`\nbiz ${b.id}/${e}\n  ${r.slice(0, 700)}`);
  }
})();
