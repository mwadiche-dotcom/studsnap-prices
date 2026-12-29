// Makes StudSnap's daily price list from Brick Owl's bulk price lists.
// Runs once a day (.github/workflows/daily.yml). The key comes from the BRICKOWL_KEY secret
// and is never printed or written. Brick Owl allows 6 bulk price downloads a day; this uses 3.
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const TYPES = [
  { list: 'set', ids: 'Set', code: 'S' },
  { list: 'minifigure', ids: 'Minifigure', code: 'M' },
  { list: 'part', ids: 'Part', code: 'P' },
];

const cells = (line) => line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));

/** Rows of the price list as objects with only the columns used, found by name (their order may change). */
export function readPrices(csv) {
  const lines = csv.split(/\r?\n/);
  const head = cells(lines[0].replace(/^\uFEFF/, ''));
  const need = ['boid', '6months_average_new', '6months_average_used', '2year_average_new', '2year_average_used', 'current_total_lots_all'];
  const at = need.map((n) => head.indexOf(n));
  const gone = need.filter((_, i) => at[i] < 0);
  if (gone.length) throw new Error(`Brick Owl's list has no column ${gone.join(', ')}`);
  const num = (v) => (Number(v) > 0 ? Number(v) : null);
  const rows = [];
  for (const line of lines.slice(1)) {
    if (!line) continue;
    const c = cells(line);
    const [boid, new6, used6, new24, used24, lots] = at.map((i) => c[i]);
    // Average sale price over 6 months, else over 2 years.
    rows.push({ boid, fresh: num(new6) ?? num(new24), used: num(used6) ?? num(used24), lots: num(lots) ?? 0 });
  }
  return rows;
}

/** Brick Owl color id to BrickLink color ids. */
export function readColors(json) {
  const m = new Map();
  for (const [id, c] of Object.entries(json)) m.set(String(c.id ?? id), (c.bl_ids ?? []).map(Number).filter((n) => Number.isInteger(n) && n >= 0));
  return m;
}

/** Lines "C11 TAB Black": BrickLink's color names. */
export function colorLines(json) {
  const m = new Map();
  for (const c of Object.values(json)) (c.bl_ids ?? []).forEach((id, i) => m.set(Number(id), String(c.bl_names?.[i] ?? c.name).replace(/\s+/g, ' ')));
  return [...m].filter(([id]) => id > 0).map(([id, name]) => `C${id}\t${name}`);
}

/**
 * Lines "S75192-1 TAB brick owl id TAB color:used:new,color:used:new" with BrickLink numbers and
 * colors (0 = no color), in dollars. When several Brick Owl items share a BrickLink number, the
 * one with the most lots for sale gives the price.
 */
export function makeLines(code, rows, ids, colors, rate) {
  const usd = (gbp) => (gbp == null ? '' : String(Math.max(0.001, Math.round(gbp * rate * 1000) / 1000)));
  const items = new Map();
  for (const r of [...rows].sort((a, b) => b.lots - a.lots)) {
    if (r.fresh == null && r.used == null) continue;
    // Each color of a part has its own row: "771344-38" is part 771344 in Brick Owl's color 38.
    const [, base, color] = code === 'P' ? /^(.*?)(?:-(\d+))?$/.exec(r.boid) : [, r.boid];
    const numbers = ids[r.boid] ?? ids[base];
    if (!numbers) continue;
    const to = color == null ? [0] : colors.get(color) ?? [];
    for (const no of [numbers].flat()) {
      if (!no || /[\t\n]/.test(no)) continue;
      let it = items.get(String(no));
      if (!it) items.set(String(no), (it = { boid: base, colors: new Map() }));
      for (const c of to) if (!it.colors.has(c)) it.colors.set(c, `${c}:${usd(r.used)}:${usd(r.fresh)}`);
    }
  }
  return [...items].filter(([, it]) => it.colors.size).map(([no, it]) => `${code}${no}\t${it.boid}\t${[...it.colors.values()].join(',')}`);
}

async function get(url, headers = {}) {
  const res = await fetch(url, { headers: { 'User-Agent': 'StudSnap price list', ...headers }, signal: AbortSignal.timeout(180000) });
  if (!res.ok) throw new Error(`${new URL(url).pathname}: HTTP ${res.status}`);
  return res;
}

async function main() {
  const key = process.env.BRICKOWL_KEY?.trim();
  if (!key) throw new Error('The BRICKOWL_KEY secret is missing.');
  const owl = (path) => get(`https://api.brickowl.com/v1/catalog/${path}`, { Authorization: `Bearer ${key}` });
  // The free answers first, so a problem there doesn't use up a price download.
  const rate = (await (await get('https://api.frankfurter.app/latest?from=GBP&to=USD')).json())?.rates?.USD;
  if (!(rate > 0)) throw new Error('No exchange rate from pounds to dollars.');
  const colorJson = await (await owl('color_list')).json();
  const colors = readColors(colorJson);
  const ids = {};
  for (const t of TYPES) ids[t.code] = (await (await owl(`id_list?type=${t.ids}&id_type=bl_item_no`)).json()).boids ?? {};
  const out = colorLines(colorJson);
  for (const t of TYPES) {
    const rows = readPrices(await (await owl(`price_history_bulk?type=${t.list}`)).text());
    const lines = makeLines(t.code, rows, ids[t.code], colors, rate);
    console.log(`${t.list}: ${rows.length} rows, ${Object.keys(ids[t.code]).length} known numbers, ${lines.length} items with a price`);
    // Too few means something changed at Brick Owl: stop, and yesterday's list stays online.
    if (lines.length < 1000) throw new Error(`Only ${lines.length} prices for ${t.list}.`);
    out.push(...lines);
  }
  mkdirSync('site', { recursive: true });
  writeFileSync('site/prices-v1.txt', `# Prices from Brick Owl, https://www.brickowl.com\n# ${new Date().toISOString().slice(0, 10)}\n${out.join('\n')}\n`);
  writeFileSync('site/index.html', '<!doctype html><title>StudSnap prices</title><p>Daily price list for the StudSnap app. Prices from <a href="https://www.brickowl.com">Brick Owl</a>.</p>');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => {
    console.error(String(e?.message ?? e));
    process.exit(1);
  });
}
