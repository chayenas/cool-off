export function upstream(env) {
  const key = env.CG_KEY, type = env.CG_KEY_TYPE;
  if (key && type === 'pro') return { base: 'https://pro-api.coingecko.com/api/v3/onchain', headers: { 'x-cg-pro-api-key': key } };
  if (key && type === 'demo') return { base: 'https://api.coingecko.com/api/v3/onchain', headers: { 'x-cg-demo-api-key': key } };
  return { base: 'https://api.geckoterminal.com/api/v2', headers: {} };
}

export async function cgGet(env, path) {
  const { base, headers } = upstream(env);
  for (let a = 0; a < 2; a++) {
    const r = await fetch(base + path, { headers: { accept: 'application/json', ...headers } });
    if (r.ok) return r.json();
    if (r.status !== 429) throw new Error('cg ' + r.status);
    await new Promise(s => setTimeout(s, 2000));
  }
  throw new Error('cg 429');
}
