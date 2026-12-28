// The Dashboard's GAI section (user, 2026-12-28): the generative-AI engines the team tests, read from one tab of the
// team's workbook on SharePoint (library/gai/source.json) and shown beside the products with no platform: engine name,
// status, schedule, report link (lib/gai.ts). SharePoint answers only a signed-in person, so an agent reads the tab
// and saves it here (the gai-engines skill); the reading stays on this computer and goes to the hub with the others.
// Usage: node scripts/gai.ts                          the sheet, and the newest reading: when, by whom, how many engines
//        node scripts/gai.ts due                      says so when there is no reading, or it is over a week old
//        node scripts/gai.ts show                     the reading as the page shows it (JSON)
//        node scripts/gai.ts receive --by "Claude" [--seconds 300]
//                                                     wait for the browser script to post the tab, then save it: prints the
//                                                     script to run in the workbook's page (signed in, in the browser pane)
//        node scripts/gai.ts save <grid.json> --by "Claude"
//                                                     save a tab read another way (a connector): { "tab": "…",
//                                                     "cells": { "A1": "Date", "B1": "Engine Name", … }, "links": { "D2": "https://…" } }
import { readFileSync } from 'node:fs';
import { arg } from './lib/library.ts';
import { STALE_DAYS, gaiSource, gaiView, receive, saveGrid, type Reading } from './lib/gai.ts';

const [cmd, file] = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !['--by', '--seconds'].includes(all[i - 1] ?? ''));
const fail = (msg: string): never => { console.error(msg); process.exit(1); };
const saved = (r: Reading) => { const n = (k: 'status' | 'schedule') => r.engines.filter(e => e[k]).length, linked = r.engines.filter(e => e.links.length).length;
  console.log(`Saved the GAI engines: ${r.engines.length} engines from 「${r.source.tab}」 (${n('status')} with a status, ${n('schedule')} with a schedule, ${linked} with a report link), read by ${r.by}. The Dashboard shows them under GAI.`); };

try {
  const src = gaiSource(), v = gaiView();
  if (!cmd || cmd === 'due') {
    const none = !v.read_at, line = !src ? 'GAI engines: no sheet is named yet (library/gai/source.json).'
      : none ? `GAI engines: no reading yet of 「${src.tab}」.`
      : `GAI engines: ${v.engines.length} engines · read ${v.read_at.slice(0, 10)} by ${v.by}${v.stale ? ` · over ${STALE_DAYS} days old` : ''}`;
    if (cmd === 'due') console.log(!src ? line : none || v.stale ? `${line} Read it again with the gai-engines skill.` : `The GAI engines' reading is under ${STALE_DAYS} days old.`);
    else { console.log(line); if (src) console.log(`  sheet: ${src.url}`); }
  }
  else if (cmd === 'show') console.log(JSON.stringify(v, null, 2));
  else if (cmd === 'save') {
    if (!file) fail('Usage: node scripts/gai.ts save <grid.json> --by "Claude"');
    saved(saveGrid(JSON.parse(readFileSync(file, 'utf8')), arg('by') ?? ''));
  }
  else if (cmd === 'receive') {
    const seconds = Math.min(Math.max(Number(arg('seconds')) || 300, 10), 3600);
    saved(await receive(arg('by') ?? '', { seconds, onReady: js => {
      console.log(`Waiting ${seconds} seconds for the tab. Open the sheet in the browser pane, signed in:\n  ${src?.url}\nand run this script in that page (the browser's JavaScript tool), as it is:\n\n----- script -----\n${js}\n----- end of script -----\n`);
    } }));
  }
  else fail('Usage: node scripts/gai.ts [due | show | receive --by "<who>" [--seconds <n>] | save <grid.json> --by "<who>"]');
} catch (e: any) { fail(e?.message ?? String(e)); }
