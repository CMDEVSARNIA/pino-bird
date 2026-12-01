import { cachedVoice, speak, voiceReady } from "../lib/voice.mts";
import { canBuyPresents, xmasFor } from "../lib/christmas.mts";
import type { Config, Context } from "@netlify/functions";
import { earn, EARN, identityPrompt, isNight, liteArt, parseJSON, publicView, seedsOf, START_SEEDS, talkPrompt, viewSnapshot, type Person, type ViewSnapshot } from "../lib/pino.mts";
import { ask, hasBrain } from "../lib/brain.mts";
import { GIFTS, GIFT_BY_ID, QUICK_TREAT_PRICE, repeatable } from "../lib/gifts.mts";
import { cocoaWeather } from "../lib/more.mts";
import {
  addChat, addEvent, addNote, claimGift, loadPhoto, claimedGiftIds, countEvents, countNotes, getPerson, loadState, meet,
  getBoost, peopleIndex, recentChats, setBoost, store, updatePerson, saveEyes, eyesAge, loadView, type Who,
} from "../lib/store.mts";
import { EXHIBIT_BY_ID } from "../lib/museum.mts";
import { bondLabel, bondOf, noteTopics } from "../lib/life.mts";
import { EYES_MAX_BYTES, fromB64 } from "../lib/b64.mts";
// who can be Pino's eyes: his owner, and anyone who has become at least "a friend"
const canBeEyes = (id: string, p: { visits: number; chats: number; pets: number; gave: string[] } | null | undefined) =>
  OWNERS.has(id) || (!!p && bondOf(p) >= 20);

// GET  /api/state   -> what the viewer page shows
// POST /api/talk    -> talk to him, instant reply      {"text", "who": {"id","name"}}
// POST /api/pet     -> pet him                         {"who"}
// POST /api/treat   -> drop him a snack                {"who"}
// POST /api/give    -> give him a one-of-a-kind gift   {"id", "who"}
// POST /api/message -> leave a note he answers later   {"text", "who"}
// POST /api/watch   -> "I'm still watching" ping, earns seeds (1/min, capped daily)
// GET  /api/museum-image?id=starry -> picture of a museum painting (public domain, via Wikipedia; cached)
// Seeds 🌱 are earned by watching, chatting and petting, and spent on gifts and treats.

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
const clean = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

async function body(req: Request) {
  try { return (await req.json()) as Record<string, any>; } catch { return {}; }
}
function whoFrom(b: Record<string, any>): Who | null {
  const id = clean(b?.who?.id, 64);
  return /^[a-z0-9-]{8,64}$/i.test(id) ? { id, name: clean(b?.who?.name, 30) } : null;
}

// a quick fingerprint of a reply, to tell whether anything changed
function fnv(str: string) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36) + str.length.toString(36); }

export default async (req: Request, context: Context) => {
  const url = new URL(req.url);
  const { pathname } = url;
  const now = Date.now();

  if (req.method === "GET" && pathname === "/api/museum-image") return museumImage(url.searchParams.get("id") ?? "");

  if (req.method === "GET" && pathname === "/api/state") {
    const meId = url.searchParams.get("who") ?? "";
    // read the heartbeat's ready-made view (small) instead of all his memories; fall back to the full state once
    let [snap, unread, chats, claimed, people, mePerson, boost] = await Promise.all([loadView<ViewSnapshot>(), countNotes(), recentChats(14), claimedGiftIds(), peopleIndex(),
      /^[a-z0-9-]{8,64}$/i.test(meId) ? getPerson(meId) : Promise.resolve(null), getBoost()]);
    const full = url.searchParams.get("art") === "full";   // a phone that needs the drawings themselves (rare)
    let view: any = snap?.view;
    if (!snap?.view || full) {
      const st = await loadState(); st.boostUntil = boost;
      if (!snap?.view) snap = viewSnapshot(st, now);
      view = publicView(st, 0, now, []);
    }
    mePerson = await grantSeeds(mePerson, people, now);
    const gc = snap!.gift;
    const gone = new Set([...claimed, ...gc.received].filter((id) => !GIFT_BY_ID[id] || !repeatable(GIFT_BY_ID[id])));
    const body = {
      ...liteArt({ ...view, unread, chats: chats.map(({ at, you, pino, name, react }) => ({ at, you, pino, name, react })) }, full),
      version: context?.deploy?.id ?? "",
      giftsAvailable: GIFTS.filter((g) => !gone.has(g.id) && (g.kind !== "cocoa" || gc.cocoaOk) && (g.kind !== "birdcake" || gc.received.includes("thing-feeder")) && (g.kind !== "fishfood" || gc.fishHungry) && (g.id !== "thing-pipbowtie" || gc.teddy) && (g.kind !== "xmas" || gc.xmasBuy) && (g.id !== "thing-bigtank" || (gc.fish && !gc.bigTank))).map(({ id, kind, name, emoji, desc, price }) => ({ id, kind, name, emoji, desc, price })),
      voice: voiceReady(),
      me: { eyes: canBeEyes(meId, mePerson), owner: OWNERS.has(meId), boostUntil: OWNERS.has(meId) ? boost : undefined, letters: (mePerson?.letters ?? []).slice(-20), name: mePerson?.name ?? null, seeds: seedsOf(mePerson), earned: mePerson?.earned ?? null, rules: EARN, treatPrice: QUICK_TREAT_PRICE },
      friends: Object.values(people).filter((p) => p.visits > 0).sort((a, b) => b.lastSeen - a.lastSeen).slice(0, 30)
        .map(({ name, visits, note, lastSeen, bond }) => ({ name, visits, note, lastSeen, bond: bondLabel(bond ?? 0) })),
    };
    // nothing has changed since this phone last asked: a tiny "same as before" instead of the whole thing
    const tag = `"${fnv(JSON.stringify({ ...body, serverNow: 0 }))}"`;
    const head = { "ETag": tag, "X-Server-Now": String(now), "Cache-Control": "no-store" };
    if (!full && req.headers.get("if-none-match") === tag) return new Response(null, { status: 304, headers: head });
    return new Response(JSON.stringify({ ...body, serverNow: now }), { headers: { "Content-Type": "application/json", ...head } });
  }

  // a photo from Pino's album
  if (pathname === "/api/photo") {
    const key = url.searchParams.get("key") ?? "";
    if (!/^p-\d{10,16}$/.test(key)) return json({ ok: false }, 400);
    const jpg = await loadPhoto(key);
    return jpg ? new Response(jpg, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=31536000, immutable" } }) : json({ ok: false }, 404);
  }

  // Pino's voice: one of his chat replies, spoken (made once, then kept)
  if (pathname === "/api/voice") {
    const at = Number(url.searchParams.get("at"));
    if (!at) return json({ ok: false }, 400);
    const key = `chat-${at}`;
    const hit = await cachedVoice(key);
    const mp3Head = { "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=31536000, immutable" };
    if (hit) return new Response(hit, { headers: mp3Head });
    const chat = (await recentChats(40)).find((c) => c.at === at);
    if (!chat || !chat.pino || chat.pino.startsWith("💤")) return json({ ok: false, error: "nothing to say" }, 404);
    const { mp3, why } = await speak(key, chat.pino);
    return mp3 ? new Response(mp3, { headers: mp3Head }) : json({ ok: false, error: why }, voiceReady() ? 429 : 503);
  }

  if (req.method !== "POST") return new Response("Not found", { status: 404 });
  const b = await body(req);
  const who = whoFrom(b);

  if (pathname === "/api/boost") {
    if (!who || !OWNERS.has(who.id)) return json({ ok: false, error: "Only Pino's owner can do that." }, 403);
    const hours = Math.max(0, Math.min(12, Number(b.hours) || 0));
    const until = hours ? now + hours * 3_600_000 : 0;
    await setBoost(until);
    console.log(hours ? `Fast thinking on for ${hours} h` : "Fast thinking off");
    return json({ ok: true, until });
  }

  // Pino's eyes: a friend's phone sends a small picture of his world from where he's standing
  if (pathname === "/api/eyes") {
    if (!who) return json({ ok: false }, 400);
    const person = await getPerson(who.id);
    if (!canBeEyes(who.id, person)) return json({ ok: false, error: "Only Pino's friends can be his eyes." }, 403);
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.img ?? ""));
    if (!m) return json({ ok: false, error: "bad picture" }, 400);
    const jpeg = fromB64(m[1]);
    if (jpeg.length > EYES_MAX_BYTES || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return json({ ok: false, error: "bad picture" }, 400);
    if (await eyesAge() < 40_000) return json({ ok: true, skipped: true });   // someone else just sent one
    await saveEyes(jpeg, { at: now, by: who.id, place: String(b.place ?? "").slice(0, 20), room: String(b.room ?? "").slice(0, 20), doing: String(b.doing ?? "").slice(0, 200) });
    return json({ ok: true });
  }

  if (pathname === "/api/letter-read") {
    if (!who) return json({ ok: false }, 400);
    const at = Number(b.at);
    await updatePerson(who.id, (p) => { for (const l of p.letters ?? []) if (l.at === at) l.read = true; });
    return json({ ok: true });
  }

  if (pathname === "/api/watch") {
    if (!who) return json({ ok: false }, 400);
    let got = 0;
    const view = ["town", "house", "library", "museum"].includes(b.view) ? b.view : undefined;
    const p = await meet(who, (p) => {
      if (view) p.viewing = view;
      // a ping that only says "I've moved to another room" doesn't earn seeds
      if (!b.moved && now - (p.lastWatch ?? 0) >= 50_000) { got = earn(p, "watch", now); p.lastWatch = now; }
    });
    return json({ ok: true, got, seeds: seedsOf(p) });
  }

  if (pathname === "/api/message") {
    const text = clean(b.text, 300);
    if (!text) return json({ ok: false, error: "Write something first." }, 400);
    if ((await countNotes()) >= 20) return json({ ok: false, error: "Pino's mailbox is full. Try again later." }, 429);
    await addNote(who?.name ? `(from ${who.name}) ${text}` : text);
    await meet(who, () => {});
    return json({ ok: true });
  }

  if (pathname === "/api/pet" || pathname === "/api/treat") {
    if ((await countEvents()) >= 60) return json({ ok: false, reaction: "Pino needs a little breather. Try again in a few minutes." }, 429);
    const s = await loadState();
    const sleeping = /^(sleep|take a nap)/.test(s.doing);
    let reaction: string;
    if (pathname === "/api/pet") {
      reaction = sleeping ? "Pino shuffles in his sleep and makes a tiny happy peep."
        : pick(["Pino fluffs up his feathers and leans into your hand.", "Pino closes his eyes and chirps softly.",
                "Pino does a happy little hop.", "Pino nuzzles your finger with his long beak."]);
    } else {
      if (s.needs.food >= 95) return json({ ok: false, reaction: "Pino looks at the snack, then at his round tummy. He's too full right now!" });
      reaction = sleeping ? "You leave a snack by his bed. He'll find it when he wakes up."
        : pick(["Pino gobbles it up and does a crumb-covered wiggle.", "Pino pecks at the treat. Crunch crunch!",
                "Pino inspects the snack very seriously, then eats it all."]);
    }
    if (pathname === "/api/treat") {
      const before = who ? await getPerson(who.id) : null;
      if (!who || seedsOf(before) < QUICK_TREAT_PRICE) {
        return json({ ok: false, reaction: `A treat costs 🌱 ${QUICK_TREAT_PRICE}. Earn seeds by watching and chatting with Pino!` }, 402);
      }
    }
    let got = 0;
    const p = await meet(who, (p) => {
      if (pathname === "/api/pet") { p.pets += 1; got = earn(p, "pet", now); }
      else { p.seeds = seedsOf(p) - QUICK_TREAT_PRICE; }
    });
    if (pathname === "/api/treat") console.log(`Quick treat from ${p?.name || "a visitor"}: now ${seedsOf(p)} seeds`);
    await addEvent({ type: pathname === "/api/pet" ? "pet" : "treat", at: now, who: who ?? undefined });
    return json({ ok: true, reaction, got, seeds: seedsOf(p) });
  }

  if (pathname === "/api/give") {
    const gift = GIFT_BY_ID[clean(b.id, 80)];
    if (!gift) return json({ ok: false, error: "That gift doesn't exist." }, 400);
    if (!who) return json({ ok: false, error: "Refresh the page and try again." }, 400);
    const giver = await getPerson(who.id);
    if (seedsOf(giver) < gift.price) {
      return json({ ok: false, error: `That costs 🌱 ${gift.price} and you have 🌱 ${seedsOf(giver)}. Keep watching and chatting with Pino to earn more!` }, 402);
    }
    const s = await loadState();
    if (!repeatable(gift) && (s.gifts?.received?.includes(gift.id) || !(await claimGift(gift.id, who)))) {
      return json({ ok: false, error: "Someone already gave Pino that one!" }, 409);
    }
    let extra: { text?: string; from?: string } = {};
    if (gift.kind === "postcard") {
      extra = { text: clean(b.text, 160), from: clean(b.from, 40) };
      if (!extra.text || !extra.from) return json({ ok: false, error: "Write where you are and a little message first." }, 400);
    }
    if (gift.kind === "treat" && s.needs.food >= 95) return json({ ok: false, error: "Pino pats his round tummy. He's too full right now - try again a bit later!" }, 409);
    if (gift.kind === "cocoa" && !cocoaWeather(s.weather, now)) return json({ ok: false, error: "It's too warm for cocoa right now!" }, 409);
    if (gift.kind === "birdcake" && !(s.gifts?.received ?? []).includes("thing-feeder")) return json({ ok: false, error: "Pino needs a bird feeder first." }, 409);
    if (gift.kind === "fishfood" && !s.fish) return json({ ok: false, error: "Pino doesn't have a fish yet." }, 409);
    if (gift.kind === "xmas") {
      if (!canBuyPresents(now)) return json({ ok: false, error: "Christmas presents can go under his tree from December 1 to 24." }, 409);
      const mine = xmasFor(s.xmas, now).presents.filter((p) => !p.opened && p.who === who.id).length;
      if (mine >= 3) return json({ ok: false, error: "You've already put 3 presents under his tree - that's plenty! 🎄" }, 409);
    }
    if (gift.id === "thing-bigtank" && (!s.fish || s.fish.big)) return json({ ok: false, error: s.fish ? "His fish already has the big aquarium!" : "Pino needs his fish first." }, 409);
    if (gift.id === "thing-pipbowtie" && !s.teddy) return json({ ok: false, error: "Pino needs his penguin teddy first." }, 409);
    if (gift.kind === "fishfood" && Date.now() - s.fish!.fed < 4 * 3_600_000) return json({ ok: false, error: `${s.fish!.name ?? "His fish"} has been fed recently - not too much!` }, 409);
    await addEvent({ type: "gift", id: gift.id, at: now, who, ...extra });
    const after = await meet(who, (p) => { p.gave = [...p.gave, gift.name].slice(-20); p.seeds = seedsOf(p) - gift.price; });
    const reaction = gift.kind === "postcard" ? `Pino reads your postcard twice, then pins it on his wall at home. 📮`
      : gift.kind === "cocoa" ? `Pino wraps his wings around the warm mug. ☕ Sip... ahhh.`
      : gift.kind === "fishfood" ? `You sprinkle a pinch of food into the tank. ${s.fish?.name ?? "The fish"} gobbles it up! 🐟`
      : gift.kind === "birdcake" ? `Pino hangs the seed cake on his feeder. Listen - the birds are already coming! 🪺`
      : gift.kind === "seedpack" ? `Pino tucks ${gift.name} into his feathers. ${gift.emoji} He'll plant it in his garden when he's ready.`
      : gift.kind === "treat" ? `Pino's eyes go wide at ${gift.name}. He'll dig in any second!`
      : gift.kind === "book" ? `Pino hugs ${gift.name} and carries it off to his library shelf.`
      : gift.kind === "holiday" ? `Pino tucks ${gift.name} under his wing and hurries to the library. ${gift.emoji}`
      : gift.kind === "artbook" ? `Pino flips through ${gift.name} with wide eyes. He's going to practise everything in it!`
      : gift.kind === "snack" ? `Pino watches a brand new button appear on the vending machine. ${gift.emoji}`
      : gift.kind === "song" ? `Pino puts ${gift.name} on his gramophone straight away! 💿`
      : `Pino gasps. ${gift.name.charAt(0).toUpperCase() + gift.name.slice(1)}, just for him!`;
    return json({ ok: true, reaction, seeds: seedsOf(after) });
  }

  if (pathname === "/api/talk") {
    const text = clean(b.text, 280);
    if (!text) return json({ ok: false, error: "Say something first." }, 400);
    const [s, chats, person] = await Promise.all([loadState(), recentChats(40), who ? getPerson(who.id) : Promise.resolve(null)]);
    if (chats.filter((c) => now - c.at < 60_000).length >= 8) {
      return json({ ok: false, error: "Pino's head is spinning. Give him a minute to think!" }, 429);
    }
    const known: Person | null = person ? { ...person, name: who?.name || person.name } : who?.name
      ? { id: who.id, name: who.name, firstMet: now, lastSeen: now, visits: 0, chats: 0, facts: [], gave: [], pets: 0 } : null;
    const mine = chats.filter((c) => who && c.who === who.id);
    // asleep: he can't answer. The message waits by his bed with his notes, and he reads it and writes back when he wakes
    if (/^(sleep|take a nap)/.test(s.doing)) {
      const nap = s.doing.startsWith("take a nap");
      const name = who?.name || person?.name || "";
      if ((await countNotes()) >= 20) return json({ ok: false, error: "Pino is fast asleep and his bedside pile of messages is full. Try again when he wakes up." }, 429);
      const reply = `💤 *${nap ? "snoozes" : "is fast asleep"}* ...your message is tucked by his bed. He'll read it and write back when he wakes up.`;
      await Promise.all([
        addNote(name ? `(from ${name}) ${text}` : text),
        addChat({ at: now, you: text, pino: reply, who: who?.id, name, react: "" }),
        meet(who ? { id: who.id, name } : null, () => {}),
      ]);
      return json({ ok: true, asleep: true, reply, mood: "asleep", react: "", at: now, name: name || undefined, got: 0, seeds: seedsOf(person) });
    }

    let reply = "", mood = "curious", remember = "", theirName = "", react = "", promise = "";
    if (!hasBrain()) {
      reply = "*tilts head and chirps* (Pino has no brain connected yet.)";
    } else {
      try {
        const { text: out } = await ask(identityPrompt(s), talkPrompt(s, mine, text, now, known), 20_000, 900);
        const parsed = parseJSON(out);
        reply = clean(parsed?.reply ?? out, 600);
        mood = typeof parsed?.mood === "string" ? parsed.mood : mood;
        remember = clean(parsed?.remember, 160);
        theirName = clean(parsed?.their_name, 30);
        promise = clean(parsed?.promise, 80);
        // one emoji only (a short grapheme run, no words)
        const r = clean(parsed?.react, 16);
        react = /^[\p{Extended_Pictographic}\p{Emoji_Component}\u200d\ufe0f]{1,12}$/u.test(r) ? r : "";
      } catch (e) {
        console.error("talk failed:", (e as Error).message);
        return json({ ok: false, error: "Pino got distracted by a butterfly. Try again in a moment." }, 503);
      }
    }
    if (!reply) reply = isNight(now) ? "*yawns* ...mm?" : "*chirp?*";
    const name = who?.name || theirName || person?.name || "";
    let got = 0, seeds = seedsOf(person);
    await Promise.all([
      addChat({ at: now, you: text, pino: reply, who: who?.id, name, react }),
      addEvent({ type: "talk", at: now, text, reply, who: who ? { id: who.id, name } : undefined, promise: promise || undefined }),
      meet(who ? { id: who.id, name } : null, (p) => {
        p.chats += 1;
        p.topics = noteTopics(p.topics, text);
        got = earn(p, "chat", now); seeds = seedsOf(p);
        if (remember && !p.facts.some((f) => f.toLowerCase() === remember.toLowerCase())) p.facts = [...p.facts, remember].slice(-12);
      }),
    ]);
    return json({ ok: true, reply, mood, react, at: now, name: name || undefined, firstMeeting: !person, got, seeds });
  }

  return new Response("Not found", { status: 404 });
};

export const config: Config = {
  path: ["/api/state", "/api/message", "/api/pet", "/api/treat", "/api/give", "/api/talk", "/api/watch", "/api/museum-image", "/api/letter-read", "/api/boost", "/api/eyes", "/api/voice", "/api/photo"],
  method: ["GET", "POST"],
};

// Museum paintings are all public domain. We fetch each one once from Wikipedia's
// page summary (its lead image), keep a copy in Blobs, and serve it from here so
// the 3D view can use it as a texture.
const UA = "PinoTown/1.0 (https://pino-bird.netlify.app; an AI kiwi's museum)";
async function museumImage(id: string) {
  const ex = EXHIBIT_BY_ID[id];
  if (!ex?.wiki) return new Response("No such painting", { status: 404 });
  const key = `museum-img/${id}`;
  // the pictures never change: Netlify's edge keeps a copy, so most views never wake this function up
  const headers = (type: string) => ({ "Content-Type": type, "Cache-Control": "public, max-age=2592000, immutable",
    "Netlify-CDN-Cache-Control": "public, durable, max-age=31536000, immutable", "Netlify-Vary": "query=id" });
  const cached = await store().getWithMetadata(key, { type: "arrayBuffer" });
  if (cached?.data) return new Response(cached.data, { headers: headers(String(cached.metadata?.type ?? "image/jpeg")) });
  try {
    const sum = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(ex.wiki)}`, {
      headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(6000),
    }).then((r) => r.json());
    const thumb: string | undefined = sum?.thumbnail?.source;
    if (!thumb) throw new Error("no picture on the page");
    let img: Response | null = null;
    for (const src of [thumb.replace(/\/\d+px-/, "/500px-"), thumb]) {
      const r = await fetch(src, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
      if (r.ok && (r.headers.get("content-type") ?? "").startsWith("image/")) { img = r; break; }
    }
    if (!img) throw new Error("picture download failed");
    const type = img.headers.get("content-type") ?? "image/jpeg";
    const data = await img.arrayBuffer();
    await store().set(key, data, { metadata: { type, src: thumb } });
    return new Response(data, { headers: headers(type) });
  } catch (e) {
    console.log(`Museum picture ${id} failed:`, (e as Error).message);
    return new Response("Picture unavailable", { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}

// Pino's owner (Christian's visitor id): only he gets the fast-thinking switch
const OWNERS = new Set(["20976603-f2a4-4711-bb72-d332f9c8929c"]);

// One-off top-ups the owner asked for. Each is paid once, ever, to the visitor with that
// name who has visited most (so a newcomer can't claim it by typing the same name).
const GRANTS = [{ key: "grants/2026-11-25-christian-300", name: "christian", seeds: 300 }];
async function grantSeeds(me: Person | null, people: Record<string, { name: string; visits: number }>, now: number) {
  if (!me) return me;
  for (const g of GRANTS) {
    if (me.name.trim().toLowerCase() !== g.name) continue;
    const top = Object.entries(people).filter(([, p]) => (p.name ?? "").trim().toLowerCase() === g.name).sort((a, b) => b[1].visits - a[1].visits)[0];
    if (top?.[0] !== me.id) continue;
    const r = await store().setJSON(g.key, { at: now, id: me.id }, { onlyIfNew: true });
    if (!r.modified) continue;
    me = (await meet({ id: me.id, name: me.name }, (p) => { p.seeds = seedsOf(p) + g.seeds; })) ?? me;
    console.log(`Granted ${g.seeds} seeds to ${me.name} (${me.id})`);
  }
  return me;
}
