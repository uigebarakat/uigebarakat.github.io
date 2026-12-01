// Диагностика: что видит ключ (сам ключ не печатается)
const T = process.env.IG_TOKEN || '';
const hosts = ['https://graph.facebook.com/v21.0', 'https://graph.instagram.com/v21.0'];
const paths = [
  '/me?fields=id,name',
  '/me/accounts?fields=id,name,instagram_business_account{id,username},connected_instagram_account{id,username}',
  '/me/businesses?fields=id,name',
  '/me/instagram_accounts?fields=id,username',
  '/me/assigned_business_assets',
  '/me/permissions',
];
(async () => {
  console.log('prefix', T.slice(0, 4), 'len', T.length);
  const dbg = await fetch(`${hosts[0]}/debug_token?input_token=${encodeURIComponent(T)}&access_token=${encodeURIComponent(T)}`).then(r => r.json()).catch(e => ({ e: String(e) }));
  const d = dbg.data || dbg; delete d.app_id; console.log('DEBUG', JSON.stringify({ type: d.type, expires_at: d.expires_at, granular_scopes: d.granular_scopes, profile_id: d.profile_id, error: dbg.error }));
  for (const id of ['40672752482323237','28892983460343125','39476451918665249','122107477647559219']) {
    for (const f of ['id,username','id,name,instagram_business_account{id,username}','id,assigned_business_assets']) {
      const r = await fetch(`${hosts[0]}/${id}?fields=${f}&access_token=${encodeURIComponent(T)}`).then(r => r.text());
      console.log('TRY', id, f, r.slice(0, 300));
    }
  }
  for (const sc of (d.granular_scopes || [])) for (const id of (sc.target_ids || [])) {
    const r = await fetch(`${hosts[0]}/${id}?fields=id,username,name&access_token=${encodeURIComponent(T)}`).then(r => r.text());
    console.log('TARGET', sc.scope, id, r.slice(0, 300));
  }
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
