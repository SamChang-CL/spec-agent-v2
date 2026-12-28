// GAI on the Dashboard (user, 2026-12-28): a section beside the products in the top bar's first menu, with no
// platform under it. It lists the generative-AI engines the team tests, one line each:
//   Engine name / Status / Schedule / Report link
// The list is library/gai/engines.json, committed so every computer's Dashboard (and the hub's) shows the same:
//   { "engines": [ { "name": "<engine>", "status": "<short state>", "schedule": "<when>", "report": "<https://…>" } ] }
// Status and schedule are the team's own words (「Testing」, 「2027-01-05 → 01-16」): nothing is computed from them.
// library/gai/ holds no product.json and no feature folder: it is not a product, has no table, roadmap or eCL name.
// Written by scripts/gai.ts; shown by scripts/boards-page.tpl (renderGai).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LIBRARY, writeJson } from './library.ts';

export type Engine = { name: string; status: string; schedule: string; report: string };
/** The section's folder under library/, which is not a product's. */
export const GAI_DIR = 'gai';
export const GAI_FILE = join(LIBRARY, GAI_DIR, 'engines.json');
const NOTE = 'GAI engines shown on the Dashboard (user, 2026-12-28): engine name, status, schedule and report link, in the order listed. Written by scripts/gai.ts.';
const one = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** A report link is kept only as an http(s) address. */
export function reportUrl(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!s) return '';
  let u: URL; try { u = new URL(s); } catch { throw new Error(`The report link must be a full address (https://…), got "${s}".`); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error(`The report link must start with https:// or http://, got "${s}".`);
  return u.href;
}

/** The engines, in the order the file lists them; an unreadable file or line is left out. */
export function readEngines(file = GAI_FILE): Engine[] {
  let all: any = null; try { all = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null; } catch {}
  if (!Array.isArray(all?.engines)) return [];
  return all.engines.filter((e: any) => e && typeof e.name === 'string' && e.name.trim()).map((e: any) => {
    let report = ''; try { report = reportUrl(e.report); } catch {}
    return { name: one(e.name, 80), status: one(e.status, 40), schedule: one(e.schedule, 120), report };
  });
}

/** Add an engine, or change the fields given of one already listed (by its name, case ignored). */
export function setEngine(name: string, fields: Partial<Omit<Engine, 'name'>> & { rename?: string }, file = GAI_FILE): Engine {
  const id = one(name, 80);
  if (!id) throw new Error('Which engine? Give its name.');
  const list = readEngines(file), at = list.findIndex(e => same(e.name, id));
  const was = at >= 0 ? list[at] : { name: id, status: '', schedule: '', report: '' };
  const next: Engine = {
    name: fields.rename !== undefined ? one(fields.rename, 80) || was.name : was.name,
    status: fields.status !== undefined ? one(fields.status, 40) : was.status,
    schedule: fields.schedule !== undefined ? one(fields.schedule, 120) : was.schedule,
    report: fields.report !== undefined ? reportUrl(fields.report) : was.report,
  };
  if (list.some((e, i) => i !== at && same(e.name, next.name))) throw new Error(`An engine named "${next.name}" is already listed.`);
  if (at >= 0) list[at] = next; else list.push(next);
  writeJson(file, { _note: NOTE, engines: list });
  return next;
}

/** Take an engine off the list; false when no engine has that name. */
export function removeEngine(name: string, file = GAI_FILE): boolean {
  const list = readEngines(file), rest = list.filter(e => !same(e.name, one(name, 80)));
  if (rest.length === list.length) return false;
  writeJson(file, { _note: NOTE, engines: rest });
  return true;
}
