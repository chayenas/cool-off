// Mirrors lib/verdict.js into public/index.html between the VERDICT-BEGIN / VERDICT-END markers
// (the page is a single static file and cannot import the module). Run after every change to lib/verdict.js.
import { readFileSync, writeFileSync } from 'node:fs';
const root = new URL('..', import.meta.url);
export const A = '/*VERDICT-BEGIN mirrored from lib/verdict.js by scripts/sync-verdict.mjs. Do not edit here.*/', B = '/*VERDICT-END*/';
export const inline = src => src.replace(/^\/\/.*\n/gm, '').replace(/^export /gm, '').trim();
export function parts() {
  const html = readFileSync(new URL('public/index.html', root), 'utf8'), src = readFileSync(new URL('lib/verdict.js', root), 'utf8');
  const a = html.indexOf(A), b = html.indexOf(B);
  if (a < 0 || b < a) throw new Error('markers not found in public/index.html');
  return { html, a, b, want: inline(src), have: html.slice(a + A.length, b).trim() };
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const { html, a, b, want, have } = parts();
  if (want === have) console.log('index.html already in step with lib/verdict.js');
  else { writeFileSync(new URL('public/index.html', root), html.slice(0, a + A.length) + '\n' + want + '\n' + html.slice(b)); console.log('index.html verdict block updated'); }
}
