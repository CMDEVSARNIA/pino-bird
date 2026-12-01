// Pino's voice: his chat replies, spoken by OpenAI's text-to-speech (gpt-4o-mini-tts), steered to sound like
// a small, gentle, curious kiwi. Needs OPENAI_API_KEY in Netlify (his thinking still uses Claude).
// Each reply is spoken once and kept, so replaying it (or other visitors hearing it) costs nothing more.
// A daily cap keeps the bill tiny however chatty the town gets.
import { getStore } from "@netlify/blobs";

const voiceStore = () => getStore({ name: "voice", consistency: "strong", region: "us-east-2" });
const env = (k: string) => Netlify.env.get(k);
export const voiceReady = () => !!env("OPENAI_API_KEY");

export const VOICE_INSTRUCTIONS =
  "You are the voice of Pino, a small, round, curious young kiwi bird who lives in a little town and chats with kids and their families. " +
  "Speak warmly and gently, bright and a little soft, with a light New Zealand accent. Friendly and playful, unhurried, never loud, " +
  "like a cheerful little bird telling a friend about their day. Smile through the words.";

// what can sensibly be read aloud: no *actions*, emojis or markdown, and not too long
export function speakable(text: string) {
  return text
    .replace(/\*[^*]{0,80}\*/g, " ")                       // *tilts head* (the bubble shows those)
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "")
    .replace(/[_#>`~]/g, "")
    .replace(/\s+/g, " ").trim().slice(0, 600);
}

const day = () => new Date().toISOString().slice(0, 10);
async function usedToday() { return Number((await voiceStore().get(`usage-${day()}`)) ?? 0); }

export async function cachedVoice(key: string) {
  return (await voiceStore().get(key, { type: "arrayBuffer" })) as ArrayBuffer | null;
}

// speak it (or say why not): returns mp3 bytes
export async function speak(key: string, text: string): Promise<{ mp3?: ArrayBuffer; why?: string }> {
  const say = speakable(text);
  if (!say) return { why: "nothing to say" };
  if (!voiceReady()) return { why: "no voice set up" };
  const cap = Number(env("PINO_VOICE_DAILY_CHARS") || 30000);
  const used = await usedToday();
  if (used + say.length > cap) return { why: "Pino's voice is resting until tomorrow" };
  const r = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: { "Authorization": `Bearer ${env("OPENAI_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: env("PINO_TTS_MODEL") || "gpt-4o-mini-tts",
      voice: env("PINO_VOICE") || "coral",
      input: say, instructions: VOICE_INSTRUCTIONS, response_format: "mp3", speed: 1.05,
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) {
    console.log(`Pino's voice failed: ${r.status} ${(await r.text()).slice(0, 200)}`);
    return { why: r.status === 401 ? "the voice key was rejected" : "his voice didn't work just now" };
  }
  const mp3 = await r.arrayBuffer();
  const vs = voiceStore();
  await Promise.all([vs.set(key, mp3), vs.set(`usage-${day()}`, String(used + say.length))]);
  return { mp3 };
}
