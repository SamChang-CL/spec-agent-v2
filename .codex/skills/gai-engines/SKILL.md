---
name: gai-engines
description: Refresh the Dashboard's GAI section (the choice after the products in the top bar's first menu) from the team's engines sheet - read one tab of the team's workbook on the company's SharePoint, through the signed-in browser pane or a connector that can read the workbook's cells, and save the reading for the pages server to show (engine name, status, schedule, report link). Use when the user asks to update or refresh the GAI engines or the GAI tab, hands over or mentions the engines sheet, or when `node scripts/gai.ts due` says the reading is missing or over a week old. Not for changing the sheet, and not for the Dashboard's layout.
---

# GAI engines

**Before starting (2026-12-28).** Team preferences: `preferences/pages.md` (repo root; read it first). GAI is not a
product: it has no profile, platform, table or knowledge brief, so those steps of other skills do not apply here.

The Dashboard's GAI section lists the generative-AI engines the team tests, one line each: engine name, status,
schedule, report link. The engines come from one tab of the team's own workbook on the company's SharePoint, named
in `library/gai/source.json` (the address and the tab; the address lives only there). SharePoint answers only a
signed-in person, so no script and no pages server can read it. Like the crash rates, an agent reads the tab and
saves it with `scripts/gai.ts`; the page shows what was saved, when and by whom.

## When

- The user asks to update or refresh the GAI engines or the GAI tab, or hands over or mentions the engines sheet.
- `node scripts/gai.ts due` says there is no reading yet, or that it is over a week old.

Saving a reading changes no table, run or eBug and needs no go-ahead. The sheet is only read: nothing is written to
it and nothing is sent to anyone.

## Through the browser pane

1. **What is there.** `node scripts/gai.ts` prints the sheet's address and the last reading: when, by whom, how many
   engines. `node scripts/gai.ts show` gives that reading as JSON, for step 6's comparison: keep its counts per
   status before the new reading replaces it.
2. **Open the sheet** at that address in the built-in browser pane. If it lands on a sign-in page, name the page's
   host and ask the user to sign in there, then go on. Never type a password or a code.
3. **Start the receiver** in the background, its output going to a file in the session's scratch folder:
   `node scripts/gai.ts receive --by "Claude"` (or `"Codex"`, or the person's name; `--seconds <n>` to wait longer
   than the default 300). Read the file: between 「----- script -----」 and 「----- end of script -----」 is the
   script for the page. It holds a one-time address on this computer, so it is good for this receiver only.
4. **Run that script as it is** with the browser's JavaScript tool, in the workbook's page. It asks SharePoint for
   the workbook with the page's own sign-in, opens it inside the page, takes the tab's filled cells and links and
   posts them to the receiver. Its answer says what it sent: the tab, the number of cells and links, the bytes. An
   error names the cause (the page is not the workbook, the sign-in ran out, no tab of that name): fix that and run
   it again while the receiver still waits.
5. **Read the receiver's last line**: 「Saved the GAI engines: N engines …」, or the reason it refused (not the
   engines' tab, no 「Engine Name」 column, nothing posted in time). A refusal keeps the earlier reading. After a
   refusal or a time-out, start again from step 3: each receiver takes one post and then stops.
6. **Look.** Open `?prod=gai` on the pages server and read it once in both languages. Tell the user in two or three
   sentences: how many engines, how many per status (and how many with none), and what changed since the last
   reading where step 1 had one. Close the tab you opened on the sheet.

## Through a connector

When the session has a connector that can read the workbook's cells (a Microsoft 365 connector, for one), no
browser is needed. Read the tab named in `library/gai/source.json` with it: every filled cell, and the address each
linked cell points to. Build the grid with a script from the connector's answers, never by retyping (a reading is
thousands of cells), and write it as a JSON file in the session's scratch folder:

```json
{ "tab": "<the tab's name>", "cells": { "A1": "Date", "B1": "Engine Name" }, "links": { "D2": "https://…" } }
```

Then `node scripts/gai.ts save <grid.json> --by "Claude"`, and step 6 above. A connector that gives a cell's text
but not its link would save engines without report links: say so and use the browser route instead. A connector
that is listed but cannot open this workbook is not a reason to try another address or account: say what it
answered and use the browser route.

**Tried 2026-12-28.** The Microsoft 365 connector finds the workbook and reads the tab, but as rows of text: a
linked cell comes back as its words (「Link」) with no address, and every row passes through the agent. So it is
not the route for this sheet while that holds: use the browser route, which keeps the report links.

## What a reading keeps

By the column heads of the tab's first row, so a column that moves is still found (`scripts/lib/gai.ts`):

| Column | Kept as |
|---|---|
| Engine Name | the name; a row without one is not an engine |
| Date | the row's date (a sheet day number becomes YYYY-MM-DD) |
| Status | the status: the first Status column that says something (the tab has two) |
| Schedule | the schedule, its lines joined |
| Summary | its first line only, the muted line under the name |
| Report, Slide, any other linked cell of the row | the links, the report first |

A report cell that says 「Drop」 with no link is the engine's status when no Status column gives one. **Nothing else
is kept:** not the owners' names, the details or the benchmark. Nothing is computed or guessed: a field the tab
leaves empty stays empty, and an engine with no status shows none.

The reading is one file on the pages computer (`~/.spec-agent-v2/gai/reading.json`), replaced by each new reading.
Git never holds it: its report links are the team's share links. A remote push can copy it to the hub with the other
readings. See [data sharing](../capabilities/references/data-and-sharing.md). The page says 「over a week old」
once the reading is more than 7 days old.

## Never

- Never change the sheet: no edit, comment, sort, filter or share setting, in the browser or through a connector.
- Never save the workbook file to disk, and never download it another way when the script fails.
- Never commit the reading or copy its rows or links into a file git tracks.
- Never put rows in by hand: no edited `reading.json`, no grid typed or patched from memory or from a screenshot.
- Never guess a status, a schedule or a date the tab does not give, and never carry one over from an older reading.
- Never paste the sheet's address into a skill, a rule or a page's source: it lives in `library/gai/source.json`.
