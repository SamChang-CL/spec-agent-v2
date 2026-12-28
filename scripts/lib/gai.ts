// GAI on the Dashboard (user, 2026-12-28): a section beside the products in the top bar's first menu, with no
// platform under it. It lists the generative-AI engines the team tests, one line each:
//   Engine name / Status / Schedule / Report link
// The engines come from the team's own sheet (user, 2026-12-28: "here's a link to some current results, can you
// include this into the workflow to update the GAI tab?"): one tab of a workbook on the company's SharePoint, named
// in library/gai/source.json (committed: the address and the tab). SharePoint answers only a signed-in person, so no
// script can read it: like the crash rates, an agent reads the tab (through the signed-in browser pane, or a
// connector that can read the workbook) and saves it with scripts/gai.ts (the gai-engines skill); the Dashboard shows
// what was saved, when and by whom. The reading is kept on the pages computer (~/.spec-agent-v2/gai/reading.json),
// never in git (its report links are the team's share links), and goes to the hub with the other readings.
//
// What a reading takes from the tab, by the column heads of its first row (a column that moves is still found):
//   Engine Name → name (a row without one is not an engine)     Date → date (an Excel day number becomes YYYY-MM-DD)
//   Status → status: the first 「Status」 column that says something (the tab has two)
//   Schedule → schedule (its lines joined)                      Summary → its first line, the muted line under the name
//   Report, Slide and any other cell of the row that holds a link → links, the report first
// A report cell that says 「Drop」 with no link is the engine's status when no Status column says one. Nothing else is
// kept: not the owners' names, the details or the benchmark. Nothing is computed or guessed: a field the tab leaves
// empty stays empty.
// library/gai/ holds no product.json and no feature folder: it is not a product, has no table, roadmap or eCL name.
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { STATE_HOME } from './legacy-names.ts';
import { LIBRARY } from './library.ts';

/** The section's folder under library/, which is not a product's. */
export const GAI_DIR = 'gai';
export const SOURCE_FILE = join(LIBRARY, GAI_DIR, 'source.json');
// (SPEC_AGENT_V2_GAI_DIR: another folder, for a look at the page with sample engines that never reach the real one)
const dir = () => process.env.SPEC_AGENT_V2_GAI_DIR || join(STATE_HOME, 'gai');
const readingFile = () => join(dir(), 'reading.json');
/** A reading older than this is said to be old on the page and listed by `gai.ts due`. */
export const STALE_DAYS = 7;
const MAX_ENGINES = 2000, MAX_BODY = 8 * 1024 * 1024;

export type Source = { url: string; tab: string };
export type Link = { label: string; url: string };
export type Engine = { row: number; date: string; name: string; status: string; schedule: string; summary: string; links: Link[] };
export type Reading = { read_at: string; by: string; source: Source; engines: Engine[] };
/** One tab as read: every filled cell by its address (「B12」) as text, and the address a cell links to. */
export type Grid = { tab?: string; cells: Record<string, string>; links?: Record<string, string> };

/** The sheet the engines are read from; null while library/gai/source.json names none. */
export function gaiSource(file = SOURCE_FILE): Source | null {
  let j: any = null; try { j = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null; } catch {}
  const url = typeof j?.url === 'string' ? j.url.trim() : '', tab = typeof j?.tab === 'string' ? j.tab.trim() : '';
  return /^https:\/\//.test(url) && tab ? { url, tab } : null;
}

/** Excel writes a control character in a string as 「_x000D_」 (and a literal 「_x」 as 「_x005F_x」): back to the character. */
export const unescapeCell = (v: string) => v.replace(/_x([0-9A-Fa-f]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
const flat = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const lines = (v: unknown) => String(v ?? '').split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
const colNo = (letters: string) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
/** An Excel day number as YYYY-MM-DD (day 1 = 1900-01-01, with the format's leap day of 1900); other text as written. */
export function sheetDate(v: string): string {
  const s = v.trim();
  if (/^\d{4}-\d\d-\d\d/.test(s)) return s.slice(0, 10);
  if (!/^\d+(\.\d+)?$/.test(s)) return flat(s, 20);
  const n = Math.floor(Number(s));
  if (n < 20000 || n > 80000) return flat(s, 20);   // 1954 … 2119: anything else is not a date of a test
  return new Date(Date.UTC(1899, 11, 30) + n * 86_400_000).toISOString().slice(0, 10);
}
/** A link as an address a browser opens: http(s) as written; the workbook's own relative link (「../../../:p:/g/…」)
 *  from the site the workbook is on, when it is one of the site's share or library addresses; anything else (a place in the workbook, mailto, a script) is no link. */
export function linkUrl(raw: string, source: Source): string {
  const s = String(raw ?? '').trim();
  if (!s || s.startsWith('#')) return '';
  let u: URL;
  // (a relative link is taken only when it is one of the site's own share or library addresses: one relative to the
  // workbook's folder cannot be placed from here, and a wrong address would look like a working link)
  const rel = /^(?:\.\.?\/)*\/?((?::[a-z]:\/|personal\/|sites\/|teams\/).*)$/i.exec(s);
  try { u = rel ? new URL('/' + rel[1], new URL(source.url).origin) : new URL(s); } catch { return ''; }
  return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
}
const GENERIC = /^(link|report|sheet|slide)?\s*\d*$/i;

/** The engines of a tab as read. Throws, with every problem named, when the grid is not the engines' tab. */
export function enginesOf(grid: Grid, source: Source): Engine[] {
  const cells = grid?.cells, links = grid?.links ?? {};
  if (!cells || typeof cells !== 'object' || Array.isArray(cells)) throw new Error('The grid has no "cells": expected { "tab": "…", "cells": { "A1": "Date", … }, "links": { "D2": "https://…" } }.');
  const at: Record<number, Record<number, string>> = {}; let maxRow = 0;
  for (const [k, v] of Object.entries(cells)) { const m = /^([A-Z]{1,3})(\d{1,6})$/.exec(k); if (!m || v == null || String(v).trim() === '') continue;
    const r = +m[2]; (at[r] ??= {})[colNo(m[1])] = unescapeCell(String(v)); maxRow = Math.max(maxRow, r); }
  const head = Object.entries(at[1] ?? {}).map(([c, v]) => [+c, v.replace(/\s+/g, ' ').trim().toLowerCase()] as const).sort((a, b) => a[0] - b[0]);
  const col = (name: string) => head.filter(h => h[1] === name).map(h => h[0]);
  const [cName] = col('engine name'), [cDate] = col('date'), [cReport] = col('report'), [cSlide] = col('slide'), [cSummary] = col('summary'), [cSchedule] = col('schedule'), cStatus = col('status');
  if (!cName) throw new Error(`The tab's first row has no 「Engine Name」 column (it has: ${head.map(h => h[1]).join(', ') || 'nothing'}). Is this the ${source.tab} tab?`);
  const linkAt: Record<number, Record<number, string>> = {};
  for (const [k, v] of Object.entries(links)) { const m = /^([A-Z]{1,3})(\d{1,6})$/.exec(k); if (m) (linkAt[+m[2]] ??= {})[colNo(m[1])] = String(v ?? ''); }
  const out: Engine[] = [];
  for (let r = 2; r <= maxRow; r++) {
    const row = at[r] ?? {}, name = flat(row[cName], 160); if (!name) continue;
    const reportText = flat(row[cReport], 60), rowLinks = linkAt[r] ?? {};
    let status = ''; for (const c of cStatus) { status = flat(row[c], 40); if (status) break; }
    if (!status && /^drop(ped)?$/i.test(reportText) && !rowLinks[cReport]) status = reportText;
    const found: Link[] = [];
    // the report first, wherever its column sits
    for (const c of Object.keys(rowLinks).map(Number).sort((a, b) => Number(b === cReport) - Number(a === cReport) || a - b)) {
      const url = linkUrl(rowLinks[c], source); if (!url) continue;
      const said = flat(row[c], 40), base = c === cReport ? 'Report' : c === cSlide ? 'Slide' : 'Link';
      found.push({ label: said && !GENERIC.test(said) ? said : base, url });
    }
    out.push({ row: r, date: cDate ? sheetDate(row[cDate] ?? '') : '', name, status, schedule: lines(row[cSchedule]).join(' · ').slice(0, 160),
      summary: (lines(row[cSummary])[0] ?? '').slice(0, 200), links: found.slice(0, 6) });
  }
  if (!out.length) throw new Error(`The tab has an 「Engine Name」 column but no engine under it. Is this the ${source.tab} tab?`);
  if (out.length > MAX_ENGINES) throw new Error(`${out.length} engines is more than the ${MAX_ENGINES} a reading holds.`);
  return out;
}

/** Check a grid and keep it as the reading. `by`: who read it (「Claude」, 「Codex」, a person's name). */
export function saveGrid(grid: Grid, by: string, source = gaiSource()): Reading {
  if (!source) throw new Error('No sheet is named yet: library/gai/source.json needs "url" (https://…) and "tab".');
  const who = flat(by, 60); if (!who) throw new Error('Who read the sheet? Add --by "Claude" (or "Codex", or the person\'s name).');
  if (grid?.tab && flat(grid.tab, 80).toLowerCase() !== source.tab.toLowerCase()) throw new Error(`The grid is of the tab 「${flat(grid.tab, 80)}」, not 「${source.tab}」.`);
  const reading: Reading = { read_at: new Date().toISOString(), by: who, source, engines: enginesOf(grid, source) };
  mkdirSync(dir(), { recursive: true });
  writeFileSync(readingFile(), JSON.stringify(reading, null, 1) + '\n', { mode: 0o600 });
  return reading;
}

const validReading = (j: any): j is Reading => !!j && typeof j.read_at === 'string' && Array.isArray(j.engines);
/** What the Dashboard shows: the sheet, the newest reading's engines (newest first: the tab adds at its end) and its age. */
export function gaiView(): { source: Source | null; read_at: string; by: string; stale: boolean; engines: Engine[] } {
  let j: any = null; try { j = existsSync(readingFile()) ? JSON.parse(readFileSync(readingFile(), 'utf8')) : null; } catch {}
  const source = gaiSource();
  if (!validReading(j)) return { source, read_at: '', by: '', stale: false, engines: [] };
  const engines = j.engines.filter((e: any) => e && typeof e.name === 'string' && e.name).map((e: any): Engine => ({ row: Number(e.row) || 0, date: flat(e.date, 20), name: flat(e.name, 160), status: flat(e.status, 40),
    schedule: flat(e.schedule, 160), summary: flat(e.summary, 200),
    links: (Array.isArray(e.links) ? e.links : []).filter((l: any) => l && /^https?:\/\//.test(String(l.url))).map((l: any) => ({ label: flat(l.label, 40) || 'Link', url: String(l.url) })) })).reverse();
  const kept = typeof j.source?.url === 'string' && /^https:\/\//.test(j.source.url) && typeof j.source?.tab === 'string' ? { url: j.source.url, tab: j.source.tab } : null;
  return { source: source ?? kept, read_at: j.read_at, by: flat(j.by, 60), stale: Date.now() - Date.parse(j.read_at) > STALE_DAYS * 86_400_000, engines };
}

/** The script an agent runs in the browser pane, on the workbook's own page while it is signed in: it asks SharePoint
 *  for the workbook as the page itself would, opens it in the page (an .xlsx is a zip of XML), takes the one tab's
 *  filled cells and links and posts them to `to`, this computer's own receiver (`receive` below). The workbook is
 *  never saved to disk and no row passes through the agent's own words. The value it returns says what it sent. */
export function extractorJs(tab: string, to: string): string {
  return `// Reads the tab ${JSON.stringify(tab)} of the workbook open in this page and posts its cells to this computer (scripts/gai.ts receive).
const TAB = ${JSON.stringify(tab)}, TO = ${JSON.stringify(to)};
const from = new URL(location.href); from.hash = ''; from.searchParams.set('download', '1');
const res = await fetch(from, { credentials: 'include' });
if (!res.ok || !/spreadsheetml|octet-stream|zip/.test(res.headers.get('content-type') || '')) throw new Error('The workbook did not come back (' + res.status + ' ' + (res.headers.get('content-type') || '') + '): is this page the workbook, signed in?');
const buf = new Uint8Array(await res.arrayBuffer()), dv = new DataView(buf.buffer), td = new TextDecoder();
let e = buf.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
if (e < 0) throw new Error('Not an .xlsx file.');
const files = {}; let p = dv.getUint32(e + 16, true);
for (let i = 0, n = dv.getUint16(e + 10, true); i < n; i++) { const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
  files[td.decode(buf.subarray(p + 46, p + 46 + nl))] = { method: dv.getUint16(p + 10, true), size: dv.getUint32(p + 20, true), off: dv.getUint32(p + 42, true) }; p += 46 + nl + el + cl; }
const read = async name => { const f = files[name]; if (!f) return ''; const s = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true), d = buf.subarray(s, s + f.size);
  return f.method === 0 ? td.decode(d) : await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text(); };
const dec = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
const attr = (tag, name) => { const m = new RegExp('(?:^|\\\\s)' + name + '="([^"]*)"').exec(tag); return m ? dec(m[1]) : ''; };
const sheets = [...(await read('xl/workbook.xml')).matchAll(/<sheet\\s[^>]*>/g)].map(m => ({ name: attr(m[0], 'name'), id: attr(m[0], 'r:id') }));
const sheet = sheets.find(s => s.name.trim().toLowerCase() === TAB.trim().toLowerCase());
if (!sheet) throw new Error('No tab named ' + TAB + ' (tabs: ' + sheets.map(s => s.name).join(', ') + ').');
const rels = xml => Object.fromEntries([...xml.matchAll(/<Relationship\\s[^>]*>/g)].map(m => [attr(m[0], 'Id'), attr(m[0], 'Target')]));
const target = rels(await read('xl/_rels/workbook.xml.rels'))[sheet.id]; if (!target) throw new Error('The tab has no sheet file.');
const path = target.startsWith('/') ? target.slice(1) : 'xl/' + target, xml = await read(path);
const text = x => [...x.replace(/<t(?:\\s[^>]*)?\\/>/g, '').matchAll(/<t(?:\\s[^>]*)?>([\\s\\S]*?)<\\/t>/g)].map(t => t[1]).join('');
const shared = [...(await read('xl/sharedStrings.xml')).matchAll(/<si>([\\s\\S]*?)<\\/si>/g)].map(m => dec(text(m[1].replace(/<rPh[\\s\\S]*?<\\/rPh>/g, ''))));
const cells = {}, links = {};
for (const c of xml.matchAll(/<c\\s([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/c>)/g)) { const ref = attr(c[1], 'r'), t = attr(c[1], 't'), body = c[2] || '', v = (/<v>([\\s\\S]*?)<\\/v>/.exec(body) || [])[1];
  const val = t === 's' ? shared[+v] : t === 'inlineStr' ? dec(text(body)) : v == null ? '' : dec(v); if (ref && val != null && String(val).trim() !== '') cells[ref] = String(val);
  const f = /<f(?:\\s[^>]*)?>\\s*HYPERLINK\\(\\s*(?:"|&quot;)([\\s\\S]*?)(?:"|&quot;)\\s*[,)]/i.exec(body); if (ref && f) links[ref] = dec(f[1]); }
const lrel = rels(await read(path.replace(/([^/]+)$/, '_rels/$1.rels')));
const colNo = a => [...a].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0), colName = n => { let a = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) a = String.fromCharCode(65 + (n - 1) % 26) + a; return a; };
for (const h of xml.matchAll(/<hyperlink\\s[^>]*>/g)) { const id = attr(h[0], 'r:id'), m = /^([A-Z]+)(\\d+)(?::([A-Z]+)(\\d+))?$/.exec(attr(h[0], 'ref')); if (!m || !id || !lrel[id]) continue;
  // a link set on a range of cells is every cell's link (at most 5000 cells of one range)
  const c1 = colNo(m[1]), c2 = colNo(m[3] || m[1]), r1 = +m[2], r2 = +(m[4] || m[2]); let n = 0;
  for (let r = r1; r <= r2 && n < 5000; r++) for (let c = c1; c <= c2 && n < 5000; c++, n++) links[colName(c) + r] = lrel[id]; }
const body = JSON.stringify({ tab: sheet.name, cells, links });
await fetch(TO, { method: 'POST', mode: 'no-cors', body });
JSON.stringify({ tab: sheet.name, cells: Object.keys(cells).length, links: Object.keys(links).length, bytes: body.length, sent_to: TO })`;
}

/** Wait on this computer alone for one grid posted by the browser script, save it and stop. `onReady` gets the script to
 *  run in the page. The address holds a one-time word, so nothing else on the computer can post a reading. */
export function receive(by: string, opts: { seconds?: number; onReady: (js: string, url: string) => void }): Promise<Reading> {
  const source = gaiSource();
  if (!source) return Promise.reject(new Error('No sheet is named yet: library/gai/source.json needs "url" (https://…) and "tab".'));
  if (!flat(by, 60)) return Promise.reject(new Error('Who reads the sheet? Add --by "Claude" (or "Codex", or the person\'s name).'));
  const word = randomBytes(18).toString('hex');
  return new Promise((resolve, reject) => {
    let done = false;
    const server = createServer((req, res) => {
      if (req.method !== 'POST' || req.url !== `/${word}`) { res.writeHead(404).end(); return; }
      const parts: Buffer[] = []; let size = 0;
      req.on('data', (c: Buffer) => { size += c.length; if (size <= MAX_BODY) { parts.push(c); return; }
        res.writeHead(413).end(); req.destroy(); if (done) return; done = true; finish(); reject(new Error(`The tab is larger than the ${MAX_BODY / 1024 / 1024} MiB a reading takes.`)); });
      req.on('end', () => {
        if (done || size > MAX_BODY) return; done = true;
        try { const reading = saveGrid(JSON.parse(Buffer.concat(parts).toString('utf8')), by, source); res.writeHead(204).end(); finish(); resolve(reading); }
        catch (e) { res.writeHead(400).end(); finish(); reject(e); }
      });
    });
    const timer = setTimeout(() => { if (done) return; done = true; finish(); reject(new Error(`Nothing was posted in ${opts.seconds ?? 300} seconds. Run the script again in the workbook's page.`)); }, (opts.seconds ?? 300) * 1000);
    const finish = () => { clearTimeout(timer); server.close(); server.closeAllConnections?.(); };
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => { const a = server.address(), url = `http://127.0.0.1:${typeof a === 'object' && a ? a.port : 0}/${word}`; opts.onReady(extractorJs(source.tab, url), url); });
  });
}
