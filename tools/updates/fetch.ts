/**
 * Daily: finds Cassation rulings that sjc.iq published since the last run, signs a new manifest.
 * Usage: MIZAN_SIGN_KEY=<hex> node tools/updates/fetch.ts <site-dir> [pages-per-category]
 * Writes <site-dir>/manifest.json (every run, as a heartbeat), <site-dir>/sjc/*.json and, when something is new, <site-dir>/../report.md.
 * Polite: one request at a time, a pause between them, stops after repeated errors.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SJC_CATS, sjcIds, sjcListUrl, sjcView, sjcViewUrl, type Principle } from '../../packages/core/src/sjc.ts';
import { packYears, signManifest } from '../../packages/core/src/updates.ts';

const [dir = 'site', pagesArg = '2'] = process.argv.slice(2), maxPages = +pagesArg, key = process.env.MIZAN_SIGN_KEY ?? '';
if (!/^[0-9a-f]{64}$/.test(key)) throw new Error('MIZAN_SIGN_KEY must be the 32-byte signing key in hex');
const PAUSE = 1500, UA = 'Mozilla/5.0 (compatible; MizanUpdater/1.0)';

let errors = 0;
async function get(url: string): Promise<string | null> {
  await new Promise(r => setTimeout(r, PAUSE));
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ar' }, signal: AbortSignal.timeout(30000) });
    if (r.ok) { errors = 0; return await r.text(); }
    console.warn(r.status, url);
  } catch (e) { console.warn(String(e), url); }
  if (++errors >= 3) throw new Error('sjc.iq keeps failing; stopping without changes');
  return null;
}

const known = new Map<number, Principle>();
mkdirSync(join(dir, 'sjc'), { recursive: true });
for (const f of readdirSync(join(dir, 'sjc'))) for (const p of JSON.parse(readFileSync(join(dir, 'sjc', f), 'utf8')) as Principle[]) known.set(p.id, p);
const oldSeq = existsSync(join(dir, 'manifest.json')) ? (JSON.parse(JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')).body) as { seq: number }).seq : 0;

// Newest first: stop paging a category once a whole page is already known.
const fresh: number[] = [];
for (const cat of SJC_CATS) for (let page = 0; page < maxPages; page++) {
  const html = await get(sjcListUrl(cat, page));
  const ids = html ? sjcIds(html) : [], unseen = ids.filter(id => !known.has(id) && !fresh.includes(id));
  fresh.push(...unseen);
  if (!unseen.length) break;
}
const added: Principle[] = [];
for (const id of fresh.sort((a, b) => a - b)) {
  const html = await get(sjcViewUrl(id)), p = html && sjcView(html, id);
  if (p) { known.set(id, p); added.push(p); } else console.warn('not a ruling page', id);
}
console.log(`${known.size} rulings, ${added.length} new`);

const files = packYears([...known.values()]);
for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
// Signed even when nothing is new: its date tells the app this publisher is alive, so it need not read sjc.iq itself.
writeFileSync(join(dir, 'manifest.json'), JSON.stringify(signManifest(files, oldSeq + 1, new Date().toISOString(), key)));
if (!added.length) process.exit(0);
writeFileSync(join(dir, '..', 'report.md'), `${added.length} قراراً جديداً من محكمة التمييز الاتحادية (sjc.iq):\n\n`
  + added.map(p => `- [${p.kind} · ${p.no}](${sjcViewUrl(p.id)}) · ${p.date}\n  ${p.p.slice(0, 200)}`).join('\n') + '\n');
