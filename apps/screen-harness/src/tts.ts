// The contestant's spoken lines: ElevenLabs makes the clip; the orb page (in OBS) or the Mac plays it.
// Same model, format and caption rules as the Werewolf voices test: the words are made speakable,
// cut into film captions of at most two lines, and each caption starts when the voice reaches it
// (ElevenLabs' character timestamps). The caption code is the client's, imported, not copied.

import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { captionChunks, speakable } from "../../../packages/client/src/sound/captions.ts";

const API = "https://api.elevenlabs.io/v1";
const FLASH = "eleven_flash_v2_5";
const FORMAT = "mp3_44100_128";

export type Caption = { text: string; start: number };

type Alignment = {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
};

/** Makes one clip and returns how long it plays and its captions, timed to the voice. */
export async function makeClip(opts: { apiKey: string; voice: string; text: string; file: string }): Promise<{ seconds: number; captions: Caption[] }> {
  const chunks = captionChunks(speakable(opts.text));
  const spoken = chunks.join(" ");
  const res = await fetch(`${API}/text-to-speech/${opts.voice}/with-timestamps?output_format=${FORMAT}`, {
    method: "POST",
    headers: { "xi-api-key": opts.apiKey, "content-type": "application/json" },
    body: JSON.stringify({ text: spoken, model_id: FLASH }),
  });
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body = (await res.json()) as { audio_base64: string; alignment: Alignment };
  await writeFile(opts.file, Buffer.from(body.audio_base64, "base64"));

  const starts = body.alignment.character_start_times_seconds;
  const ends = body.alignment.character_end_times_seconds;
  const captions: Caption[] = [];
  let offset = 0;
  for (const text of chunks) {
    captions.push({ text, start: starts[Math.min(offset, starts.length - 1)] ?? 0 });
    offset += text.length + 1; // the chunks are joined with one space
  }
  // If the timings are missing, guess from the words (about 2.6 a second).
  const seconds = ends[ends.length - 1] ?? spoken.split(/\s+/).length / 2.6;
  return { seconds, captions };
}

/** Plays a clip on the Mac's own output; resolves when it ends. */
export function playOnMac(file: string): Promise<void> {
  return new Promise((done) => {
    const p = spawn("afplay", [file], { stdio: "ignore" });
    p.on("exit", () => done());
    p.on("error", () => done());
  });
}
