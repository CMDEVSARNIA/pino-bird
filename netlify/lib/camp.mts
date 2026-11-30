// The forest campsite: a pine and birch forest south of the park, past the edge of town, with a clearing,
// a little canvas tent, a stone fire ring with log seats, a woodpile and a water bucket.
// Campfire rules (kids are watching): only in the stone ring, never in rain or strong wind, not after
// bedtime, and he ALWAYS puts it out with the water bucket before he leaves.
import type { Weather } from "./weather.mts";

export type Camp = { wood: number; lit: number; fires: number; tries: number; tracks: Record<string, number>; marsh: number; bestSkip?: number };
export const newCamp = (): Camp => ({ wood: 0, lit: 0, fires: 0, tries: 0, tracks: {}, marsh: 0 });

const BURN_MS = 90 * 60_000;   // a small campfire burns down in about an hour and a half
export const fireLit = (c: Camp | undefined, now: number) => !!c?.lit && now - c.lit < BURN_MS;
const wetOrWindy = (w: Weather | undefined) => !!w && (/rain|drizzle|storm/.test(w.kind) || w.wind >= 30);

type Eff = { food?: number; energy?: number; joy?: number };
export function campActivities(c: Camp | undefined, w: Weather | undefined, seasonName: string, night: boolean, dark: boolean, now: number, pondFrozen = false) {
  const camp = c ?? newCamp(), acts: Record<string, Eff> = {}, cold = (w?.temp ?? 10) < 5;
  if (fireLit(camp, now)) {
    acts["toast a marshmallow over the campfire"] = { food: 10, joy: 12 };
    acts["warm my feathers by the campfire"] = { energy: 6, joy: cold ? 10 : 5 };
    acts["sing a campfire song"] = { joy: 10, energy: -1 };
    acts["watch the sparks float up from the campfire"] = { joy: 7, energy: 3 };
    acts["put out the campfire with the water bucket"] = { joy: 3 };
  } else {
    if (camp.wood < 9) acts["gather sticks for the campfire"] = { joy: 5, energy: -3, food: -1 };
    if (camp.wood >= 3 && !wetOrWindy(w) && !night) acts["light a campfire in the stone ring"] = { joy: 8, energy: -1 };
  }
  acts["look for animal tracks in the forest"] = { joy: 7, energy: -2 };
  acts["sit on a log and listen to the forest"] = { joy: 5, energy: 4 };
  acts["take a nap in my tent"] = { energy: 12 };
  // the little forest pond where the river ends, just past the clearing
  if (!pondFrozen && !dark) acts["skip stones on the forest pond"] = { joy: 9, energy: -1 };
  if (pondFrozen && !dark) acts["slide pebbles across the frozen forest pond (from the shore)"] = { joy: 8 };
  if (!pondFrozen && (seasonName === "spring" || seasonName === "summer")) acts["listen to the frogs at the forest pond"] = { joy: 8, energy: 3 };
  acts["sit by the forest pond and watch the water"] = { joy: 5, energy: 4 };
  if (dark) acts["look up at the stars through the treetops"] = { joy: 8, energy: 2 };
  if (seasonName === "summer" && !dark) acts["pick wild blueberries at the edge of the clearing"] = { food: 14, joy: 8 };
  if (seasonName === "autumn" && !dark) acts["crunch through the fallen leaves on the forest trail"] = { joy: 10, energy: -3 };
  return acts;
}

// real animals of the woods around Sarnia, and what their tracks look like
const TRACKS: [string, string, number][] = [
  ["a white-tailed deer", "two pointy halves like an upside-down heart", 20],
  ["an eastern grey squirrel", "tiny hand-like prints, back feet landing in front of the front ones", 22],
  ["a raccoon", "little prints that look just like baby hands", 16],
  ["a red fox", "neat prints in an almost perfectly straight line, like it was walking a tightrope", 12],
  ["a cottontail rabbit", "two long back feet and two small round front ones, in a hopping pattern", 14],
  ["a wild turkey", "big three-toed bird prints, much bigger than mine", 8],
  ["a chipmunk", "tiny prints that dash from log to log", 10],
  ["a porcupine", "pigeon-toed prints with a swishy mark from its tail dragging behind", 4],
  ["a coyote", "dog-like prints with claw marks, trotting along the trail", 4],
];
const pickTrack = () => { let r = Math.random() * TRACKS.reduce((n, t) => n + t[2], 0); for (const t of TRACKS) if ((r -= t[2]) < 0) return t; return TRACKS[0]; };

const LIGHT_FAIL = [
  "the match fizzled out before the kindling caught",
  "only got a puff of smoke - the sticks were too big and I forgot the little kindling first",
  "the kindling smouldered, then went out. Next time: more tiny twigs, and blow gently",
];
export function doCamp(c: Camp, action: string, t: string, level: number, w: Weather | undefined, now: number): { note: string; learned?: string } | null {
  if (c.lit && !fireLit(c, now)) c.lit = 0; // it burned down to cold ashes
  if (action === "gather sticks for the campfire") {
    const got = 2 + Math.floor(Math.random() * 2) + (level >= 3 ? 1 : 0);
    c.wood = Math.min(12, c.wood + got);
    return { note: `found ${got} good dry sticks and some tiny twigs for kindling (the woodpile has ${c.wood} now)` };
  }
  if (action === "light a campfire in the stone ring") {
    c.tries += 1;
    const chance = Math.min(0.95, 0.4 + level * 0.11 + (c.tries > 2 ? 0.1 : 0));
    if (Math.random() > chance) return { note: LIGHT_FAIL[Math.floor(Math.random() * LIGHT_FAIL.length)], learned: "a campfire needs tiny twigs first, then bigger sticks, and gentle breaths" };
    c.lit = now; c.wood = Math.max(0, c.wood - 3); c.fires += 1; c.tries = 0;
    return { note: c.fires === 1 ? "my very first campfire! The kindling crackled and caught, and I sat back very proud - the water bucket ready beside me, just in case" : "the fire crackled into life in the stone ring, the water bucket ready beside me" };
  }
  if (action === "put out the campfire with the water bucket") {
    c.lit = 0;
    return { note: "poured the water bucket over it, stirred the ashes with a stick and poured again until it stopped hissing and was cold to the touch" };
  }
  if (action === "toast a marshmallow over the campfire") {
    c.marsh += 1;
    const burnt = Math.random() < Math.max(0.1, 0.5 - level * 0.08);
    return { note: burnt ? "it caught fire! I blew it out - a bit black on the outside, but gooey inside" : "turned it slowly until it was perfectly golden and gooey" };
  }
  if (action === "skip stones on the forest pond") {
    const skips = Math.max(0, Math.round(level * 1.3 + Math.random() * 3 - 0.5)), best = c.bestSkip ?? 0;
    if (skips > best) c.bestSkip = skips;
    return { note: skips === 0 ? "plop! it sank straight away. Flat stones work better, thrown low and sideways" : `${skips} skip${skips === 1 ? "" : "s"}!${skips > best && best ? ` A new record (beat ${best})!` : ""}`, learned: skips === 0 ? "the flattest stones skip best, thrown low and sideways" : undefined };
  }
  if (action === "look for animal tracks in the forest") {
    const [who, look] = pickTrack(), first = !c.tracks[who];
    c.tracks[who] = (c.tracks[who] ?? 0) + 1;
    const snowy = (w?.snow ?? 0) >= 1, muddy = w && /rain|drizzle/.test(w.kind);
    return { note: `found the tracks of ${who} ${snowy ? "in the fresh snow" : muddy ? "in the soft mud" : "by the trail"}: ${look}${first ? " - the first time I've ever spotted them!" : ""}`, learned: first ? `${who} leaves tracks like ${look}` : undefined };
  }
  return null;
}

// he never walks away from a burning campfire
export function leaveCamp(c: Camp | undefined, now: number): string {
  if (!c?.lit) return "";
  const burning = fireLit(c, now); c.lit = 0;
  return burning ? "first put out the campfire with the water bucket until it was cold, then " : "first poured water on the last warm ashes of the campfire, then ";
}

export function campLine(c: Camp | undefined, w: Weather | undefined, now: number) {
  const camp = c ?? newCamp(), seen = Object.keys(camp.tracks);
  return `The forest campsite, a longer walk south past the park and the edge of town: a pine and birch forest with a clearing, your little canvas tent, a stone fire ring with log seats, a woodpile (${camp.wood} stick${camp.wood === 1 ? "" : "s"}) and a water bucket. Just past the clearing the river flows into a little forest pond${camp.bestSkip ? ` (your stone-skipping record there: ${camp.bestSkip} skips)` : ""}. ` +
    (fireLit(camp, now) ? "Your campfire is burning right now. " : camp.fires ? `You've lit ${camp.fires} campfire${camp.fires === 1 ? "" : "s"} there. ` : "You've never lit a campfire yet - you need at least 3 sticks first. ") +
    "Campfire rules you always keep: only in the stone ring, never when it's raining or windy, not after bedtime, and always put it out with the water bucket before you leave." +
    (wetOrWindy(w) ? " (Too wet or windy for a fire today.)" : "") +
    (seen.length ? ` Animal tracks you've found there: ${seen.join(", ")}.` : "");
}

export function campView(c: Camp | undefined, now: number) {
  const camp = c ?? newCamp();
  return { lit: fireLit(camp, now), wood: camp.wood, fires: camp.fires, tracks: Object.keys(camp.tracks).length };
}
