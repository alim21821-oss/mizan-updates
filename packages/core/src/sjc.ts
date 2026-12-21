/**
 * Federal Court of Cassation principles as published by the Supreme Judicial Council (sjc.iq).
 * Parsing only: tags are dropped and runs of spaces collapsed; no character of the text is changed.
 */

/** One published ruling. `id` is the site's own page number (qview.<id>), which only grows. */
export interface Principle {
  id: number;
  /** category as the site names it: مدني، جنائي… */
  kind: string;
  /** ruling number, panel and year exactly as printed: 8539 / الهيئة المدنية / 2026 */
  no: string;
  /** date of the ruling as printed, d/m/yyyy */
  date: string;
  /** yyyy-mm-dd, for sorting; '' if the date is unreadable */
  k: string;
  court: string;
  /** the principle (مبدأ القرار) */
  p: string;
  /** full text (نص القرار) */
  x: string;
}

export const SJC = 'https://www.sjc.iq';
/** Category pages, newest first. Slugs as the site uses them. */
export const SJC_CATS = ['civilian', 'family', 'procedure', 'commercial', 'criminal', 'execution', 'letting', 'personal', 'disciplinary', 'waqf', 'improvement', 'proof', 'miscellaneous'] as const;
export const sjcListUrl = (cat: string, page = 0) => `${SJC}/qanoun/${cat}/page_${page}/`;
export const sjcViewUrl = (id: number) => `${SJC}/qview.${id}/`;

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m);

/** HTML fragment to plain text: block ends become line breaks, spaces collapse. */
export function htmlText(h: string): string {
  return decode(h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, '\n').replace(/<[^>]*>/g, ''))
    .replace(/\r/g, '').replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim();
}

/** Ruling page ids listed in a category page. */
export function sjcIds(list: string): number[] {
  const table = list.slice(list.indexOf('<tbody'), list.indexOf('</tbody>'));
  return [...new Set([...table.matchAll(/href="\/qview\.(\d+)\/"/g)].map(m => +m[1]!))];
}

const strongs = (h: string, label: string) => {
  const i = h.indexOf(label);
  if (i < 0) return [];
  const row = h.slice(i, h.indexOf('</h2>', i));
  return [...row.matchAll(/<strong>([\s\S]*?)<\/strong>/g)].map(m => htmlText(m[1]!));
};
const section = (h: string, label: string) => {
  const i = h.indexOf(`>${label}</div>`);
  if (i < 0) return '';
  // the section runs to the next block: the next heading, or the related rulings
  const end = h.indexOf('<div', i + label.length + 7);
  return htmlText(h.slice(i + label.length + 7, end < 0 ? undefined : end));
};

/** Reads a ruling page. Null when the page is not a ruling (removed, error page, layout change). */
export function sjcView(html: string, id: number): Principle | null {
  const kind = strongs(html, 'نوع القرار')[0] ?? '', no = strongs(html, 'رقم القرار').join(' / ');
  const [d = '', m = '', y = ''] = strongs(html, 'تاريخ اصدار القرار'), court = strongs(html, 'جهة الاصدار')[0] ?? '';
  const p = section(html, 'مبدأ القرار'), x = section(html, 'نص القرار');
  if (!no || !x) return null;
  const ok = /^\d{1,2}$/.test(d) && /^\d{1,2}$/.test(m) && /^\d{4}$/.test(y) && +m >= 1 && +m <= 12;
  return { id, kind, no, date: d && m && y ? `${d}/${m}/${y}` : '', k: ok ? `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` : '', court, p, x };
}

/**
 * Rulings published on sjc.iq that `known` lacks: the first page of every category, then each unseen ruling,
 * at most `limit` of them. `get` fetches a URL as text and may throw; a failure stops the whole run.
 */
export async function sjcLatest(get: (url: string) => Promise<string>, known: Set<number>, limit = 40): Promise<Principle[]> {
  const ids: number[] = [];
  for (const c of SJC_CATS) for (const id of sjcIds(await get(sjcListUrl(c)))) if (!known.has(id) && !ids.includes(id)) ids.push(id);
  const out: Principle[] = [];
  for (const id of ids.slice(0, limit)) { const p = sjcView(await get(sjcViewUrl(id)), id); if (p) out.push(p); }
  return out;
}
