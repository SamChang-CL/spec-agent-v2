// The Dashboard's GAI section (user, 2026-12-28): the generative-AI engines the team tests, listed beside the
// products with no platform, one line each: engine name, status, schedule, report link (lib/gai.ts).
// Usage: node scripts/gai.ts                                   list the engines
//        node scripts/gai.ts set "<engine>" [--status "<state>"] [--schedule "<when>"] [--report <https://…>] [--name "<new name>"]
//                                                              add the engine, or change the fields given
//        node scripts/gai.ts remove "<engine>"                 take it off the list
// A field given as "" is cleared. The list is library/gai/engines.json, committed.
import { arg } from './lib/library.ts';
import { readEngines, removeEngine, setEngine } from './lib/gai.ts';

const FLAGS = ['status', 'schedule', 'report', 'name'];
const words = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !FLAGS.includes((all[i - 1] ?? '').replace(/^--/, '')) );
const [cmd, ...rest] = words, name = rest.join(' ').trim();
const fail = (msg: string): never => { console.error(msg); process.exit(1); };

try {
  if (!cmd || cmd === 'list') {
    const list = readEngines();
    if (!list.length) console.log('No engine listed yet. Add one: node scripts/gai.ts set "<engine>" --status "<state>" --schedule "<when>" --report <https://…>');
    for (const e of list) console.log(`${e.name}\n  status: ${e.status || '–'}\n  schedule: ${e.schedule || '–'}\n  report: ${e.report || '–'}`);
  } else if (cmd === 'set') {
    if (!name) fail('Usage: node scripts/gai.ts set "<engine>" [--status "<state>"] [--schedule "<when>"] [--report <https://…>] [--name "<new name>"]');
    const e = setEngine(name, { status: arg('status'), schedule: arg('schedule'), report: arg('report'), rename: arg('name') });
    console.log(`Saved: ${e.name} · ${e.status || 'no status'} · ${e.schedule || 'no schedule'} · ${e.report || 'no report link'}`);
  } else if (cmd === 'remove') {
    if (!name) fail('Usage: node scripts/gai.ts remove "<engine>"');
    if (!removeEngine(name)) fail(`No engine named "${name}" is listed.`);
    console.log(`Removed: ${name}`);
  } else fail('Usage: node scripts/gai.ts [list] | set "<engine>" [--status …] [--schedule …] [--report …] [--name …] | remove "<engine>"');
} catch (e) { fail((e as Error).message); }
