// Syntax check for everything that ships: the inline scripts of public/index.html, the functions and lib, then the verdict test.
//   node scripts/check.mjs
import { readFileSync, writeFileSync, mkdtempSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname, tmp = mkdtempSync(join(tmpdir(), 'cooloff-'));
let bad = 0;
const check = (file, label) => { try { execFileSync('node', ['--check', file], { stdio: 'pipe' }); console.log('ok  ', label) } catch (e) { bad++; console.log('FAIL', label, '\n' + String(e.stderr).slice(0, 800)) } };
for (const page of ['index.html', 'proof.html']) {
  const html = readFileSync(join(root, 'public', page), 'utf8'); let i = 0;
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) { const f = join(tmp, `${page}.${i}.js`); writeFileSync(f, m[1]); check(f, `public/${page} inline script ${i++}`) }
}
const walk = d => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : /\.m?js$/.test(n) ? [p] : [] });
for (const f of [...walk(join(root, 'lib')), ...walk(join(root, 'functions')), ...walk(join(root, 'scripts'))]) check(f, f.slice(root.length));
try { console.log(execFileSync('node', [join(root, 'scripts/test-verdict.mjs')], { encoding: 'utf8' })) } catch (e) { bad++; console.log(e.stdout || e.message) }
process.exit(bad ? 1 : 0);
