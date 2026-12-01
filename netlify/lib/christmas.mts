// Christmas in Pino's house (Toronto calendar): from December 1 a little potted tree stands in his house and the
// house is decorated. He trims the tree bit by bit himself, puts the star on top, and on Christmas Eve leaves
// cookies out. Visitors can give him wrapped presents (December 1-24): they sit under his tree, he can shake
// them and guess, but he can't open them until Christmas morning.

export type Present = { id: string; from: string; who?: string; wrap: string; at: number; opened?: number };
export type Xmas = { year: number; ornaments: number; star: boolean; cookies?: number; cookiesEaten?: boolean; presents: Present[]; guesses: number };

export const XMAS_PRESENTS: { id: string; name: string; emoji: string; desc: string; play: string; price: number }[] = [
  { id: "xmas-snowglobe", name: "a snow globe with a tiny kiwi inside", emoji: "🔮", desc: "Shake it and snow swirls around a tiny kiwi.", play: "shake my snow globe and watch the snow swirl", price: 12 },
  { id: "xmas-reindeer", name: "a soft reindeer plush", emoji: "🦌", desc: "Squishy, with a shiny red nose. A friend for Pip!", play: "cuddle my reindeer plush", price: 15 },
  { id: "xmas-musicbox", name: "a music box that plays Jingle Bells", emoji: "🎶", desc: "Wind it up and a little dancer spins.", play: "wind up my music box and listen to Jingle Bells", price: 15 },
  { id: "xmas-sweater", name: "a knitted Christmas sweater with a kiwi on it", emoji: "🧶", desc: "Red and green, a bit itchy, very festive.", play: "try on my Christmas sweater and admire it", price: 18 },
  { id: "xmas-pencils", name: "a big tin of coloured pencils", emoji: "🖍️", desc: "Forty-eight colours, sharpened and ready.", play: "colour a picture with my new pencils", price: 12 },
  { id: "xmas-yoyo", name: "a shiny red yo-yo", emoji: "🪀", desc: "Up, down... and tangled. He'll learn.", play: "practise tricks with my yo-yo", price: 8 },
  { id: "xmas-popup", name: "a pop-up book about the North Pole", emoji: "📖", desc: "Polar bears, the northern lights and Santa's workshop pop off every page.", play: "flip through my North Pole pop-up book", price: 12 },
  { id: "xmas-mittens", name: "a pair of fuzzy mittens for his wings", emoji: "🧤", desc: "Stripy and warm.", play: "wiggle my wings in my fuzzy new mittens", price: 10 },
  { id: "xmas-kaleidoscope", name: "a kaleidoscope", emoji: "🌈", desc: "Twist it and the colours tumble into new patterns.", play: "look through my kaleidoscope", price: 10 },
  { id: "xmas-gingerbread", name: "a tin of gingerbread cookies", emoji: "🍪", desc: "Shaped like little kiwis, with icing feathers.", play: "nibble a gingerbread cookie from my tin", price: 8 },
  { id: "xmas-ornament", name: "a hand-painted ornament with his name on it", emoji: "⭐", desc: "\"PINO\" in gold letters. It goes on his tree.", play: "admire my ornament with my name on it", price: 8 },
];
export const PRESENT_BY_ID = Object.fromEntries(XMAS_PRESENTS.map((p) => [p.id, p]));
const WRAPS = ["red paper with white snowflakes", "green paper with a gold ribbon", "silver paper with a red bow", "blue paper with little stars", "striped candy-cane paper", "gold paper with a green bow"];
export const wrapColour = (w: string) => w.startsWith("red") ? "#d33a3a" : w.startsWith("green") ? "#2f8a4a" : w.startsWith("silver") ? "#c9d1d9" : w.startsWith("blue") ? "#3a6fd3" : w.startsWith("striped") ? "#f2f2f2" : "#e2b93a";

export function torontoDate(now: number) {
  const [y, m, d, h] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", hourCycle: "h23" })
    .formatToParts(new Date(now)).filter((p) => p.type !== "literal").map((p) => Number(p.value));
  return { y, m, d, h };
}
export const isXmasSeason = (now: number) => { const { m, d } = torontoDate(now); return m === 12 || (m === 1 && d <= 6); };
export const canBuyPresents = (now: number) => { const { m, d } = torontoDate(now); return m === 12 && d <= 24; };
export const canOpenPresents = (now: number) => { const { m, d } = torontoDate(now); return (m === 12 && d >= 25) || m === 1 || (m >= 2 && m < 12); };
const seasonYear = (now: number) => { const { y, m } = torontoDate(now); return m === 1 ? y - 1 : y; };

// a fresh Christmas each December (unopened presents carry over - they're still his)
export function xmasFor(x: Xmas | undefined, now: number): Xmas {
  const yr = seasonYear(now);
  if (x && x.year === yr) return x;
  return { year: yr, ornaments: 0, star: false, presents: (x?.presents ?? []).filter((p) => !p.opened), guesses: 0 };
}
export function addPresent(x: Xmas, id: string, from: string, who: string | undefined, now: number) {
  x.presents.push({ id, from, who, wrap: WRAPS[Math.floor(Math.random() * WRAPS.length)], at: now });
  x.presents = x.presents.slice(-40);
}

type Eff = { food?: number; energy?: number; joy?: number };
// things to do with the tree and presents (at home)
export function xmasActivities(x: Xmas | undefined, now: number) {
  const acts: Record<string, Eff> = {};
  if (!isXmasSeason(now) && !(x?.presents ?? []).some((p) => !p.opened)) return acts;
  const { m, d, h } = torontoDate(now), xm = x ?? xmasFor(undefined, now), unopened = xm.presents.filter((p) => !p.opened);
  if (isXmasSeason(now)) {
    if (xm.ornaments < 20) acts["decorate my Christmas tree"] = { joy: 10, energy: -2 };
    if (xm.ornaments >= 12 && !xm.star) acts["put the star on top of my Christmas tree"] = { joy: 14 };
    if (xm.ornaments >= 6) acts["sit by my Christmas tree and look at the twinkly lights"] = { joy: 8, energy: 4 };
    if (m === 12 && d === 24 && h >= 17 && !xm.cookies) acts["leave cookies and milk out for Santa"] = { joy: 12 };
  }
  if (unopened.length && !canOpenPresents(now)) acts["shake the presents under my tree and guess what's inside"] = { joy: 7 };
  if (unopened.length && canOpenPresents(now)) {
    const p = unopened[0];
    acts[`open a Christmas present from ${p.from} (wrapped in ${p.wrap})`] = { joy: 25 };
  }
  // play with presents opened in the last ten days
  for (const p of xm.presents.filter((q) => q.opened && now - q.opened < 10 * 86_400_000).slice(-3)) {
    const c = PRESENT_BY_ID[p.id]; if (c) acts[c.play] = { joy: 9, energy: c.id === "xmas-gingerbread" ? 0 : -1, ...(c.id === "xmas-gingerbread" ? { food: 8 } : {}) };
  }
  return acts;
}

export function doXmas(x: Xmas, action: string, now: number): { note: string } | null {
  if (action === "decorate my Christmas tree") {
    const add = 3 + Math.floor(Math.random() * 3); x.ornaments = Math.min(20, x.ornaments + add);
    return { note: x.ornaments >= 20 ? "hung the very last ornaments - the tree is completely decorated!" : `hung ${add} more ornaments and a bit more tinsel (${x.ornaments} on the tree now)` };
  }
  if (action === "put the star on top of my Christmas tree") { x.star = true; return { note: "stood on tiptoe on a stool and put the golden star on top. Perfect!" }; }
  if (action === "leave cookies and milk out for Santa") { x.cookies = now; return { note: "left a plate of cookies and a glass of milk by the tree, with a little note for Santa" }; }
  if (action === "shake the presents under my tree and guess what's inside") {
    x.guesses += 1; const n = x.presents.filter((p) => !p.opened).length;
    return { note: `gave the ${n === 1 ? "present" : `${n} presents`} a gentle shake. Something rattled... no peeking until Christmas morning!` };
  }
  const m = action.match(/^open a Christmas present from (.+) \(wrapped in/);
  if (m) {
    const p = x.presents.find((q) => !q.opened && q.from === m[1]) ?? x.presents.find((q) => !q.opened);
    if (!p) return null;
    p.opened = now;
    const c = PRESENT_BY_ID[p.id];
    const cookies = x.cookies && !x.cookiesEaten ? (x.cookiesEaten = true, " (and the cookies I left out were gone - just crumbs and a thank-you note!)") : "";
    return { note: `tore off the paper - it's ${c?.name ?? "a surprise"}! ${c?.emoji ?? "🎁"} Thank you, ${p.from}!${cookies}` };
  }
  return null;
}

export function xmasLine(x: Xmas | undefined, now: number) {
  if (!isXmasSeason(now) && !(x?.presents ?? []).some((p) => !p.opened)) return "";
  const xm = x ?? xmasFor(undefined, now), unopened = xm.presents.filter((p) => !p.opened);
  const { m, d } = torontoDate(now), days = m === 12 && d < 25 ? 25 - d : 0;
  return (isXmasSeason(now) ? `It's Christmas time! Your house is decorated (garland, twinkly lights, stockings) and a little potted Christmas tree stands in the corner: ${xm.ornaments ? `${xm.ornaments} ornaments on it${xm.star ? " and the golden star on top" : ""}` : "still bare - you get to decorate it yourself"}. ` : "") +
    (unopened.length ? `${unopened.length} wrapped present${unopened.length === 1 ? "" : "s"} under your tree (from ${[...new Set(unopened.map((p) => p.from))].join(", ")}). ` +
      (days ? `You can't open them until Christmas morning - ${days} day${days === 1 ? "" : "s"} to go! You don't know what's inside.` : "It's Christmas - you can open them now, one at a time!") : "") +
    (days ? "" : "");
}

export function xmasView(x: Xmas | undefined, now: number) {
  if (!isXmasSeason(now) && !(x?.presents ?? []).some((p) => !p.opened)) return null;
  const xm = x ?? xmasFor(undefined, now);
  return {
    season: isXmasSeason(now), ornaments: xm.ornaments, star: xm.star, cookies: !!xm.cookies && !xm.cookiesEaten, canOpen: canOpenPresents(now),
    // wrapped ones show only the wrapping (it's a surprise for everyone until he opens it)
    presents: xm.presents.map((p) => p.opened ? { from: p.from, wrap: p.wrap, opened: true, emoji: PRESENT_BY_ID[p.id]?.emoji, name: PRESENT_BY_ID[p.id]?.name } : { from: p.from, wrap: wrapColour(p.wrap), opened: false }),
  };
}
