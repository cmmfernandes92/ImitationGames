/**
 * Composition root for the Game Server (ADR 2, ADR 19): wires adapters into ports.
 * Plays a scripted match by default, with a live feed over WebSocket to the client.
 *
 *   npm run server                              builds the client, then serves http://localhost:8787 and runs a scripted match
 *   npm run server -- --rewatch <episode id>    shows one stored episode instead (temporary, ADR 24)
 *     --real-names                              with --rewatch: seats played by another model (--seat) show that model's name
 *   npm run server -- --town-hall gathering --cast haiku,terra,hydrogen [--canon] [--budget 2]
 *   npm run server -- --town-hall aftermath --after <match id> [--without <seat id>] [--floor moderated]
 *                                               a town hall with you as host (ADR 28): open http://localhost:8787/?viewer=host.
 *                                               The CLI prepares it first; if a check fails, each problem is printed and the
 *                                               server stops. An aftermath runs everyone once in turn, then you give the floor.
 *                                               Human seats join as listening seats; --without (repeatable) leaves any seat out.
 *                                               --effort <seat id>=<effort> (aftermaths, repeatable) sets a seat's effort here.
 *     --opening "<line>"  --turns <n>  --scripted  --notebook-db <file>
 *
 *   --voices                                    any of the above with voices instead of reading text (a test, no ADR yet): the
 *                                               screen asks for each line's clip (ElevenLabs Flash) and shows it as film
 *                                               subtitles. Needs ELEVENLABS_API_KEY. Clips are kept in data/voices/.
 *     --voice-budget <characters>               new characters this run may spend (default 3000); past it, lines stay text
 *   --drip <seconds>                            with --rewatch, development only: publish the stored episode as if live, waiting
 *                                               this long before each event that carries words (a model thinking)
 */
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createEpisodeFeed, createSeatAgents, runEpisode } from "@ig/core/application";
import type { Clock } from "@ig/core/ports";
import { createElevenLabsVoices, type Voices } from "@ig/adapters/elevenlabs-voices";
import { createHostChannel } from "@ig/adapters/host-channel";
import { createProviders, loadEnv, providerSendsPictures, spendCap } from "@ig/adapters/providers";
import { createSqliteEventStore } from "@ig/adapters/sqlite-event-store";
import { createSqliteTelemetry } from "@ig/adapters/sqlite-telemetry";
import { EpisodeBusyError, startTransport } from "@ig/adapters/transport";
import { parseConfig as parseTownHallConfig, townHall } from "@ig/town-hall";
import { blindPictureNote, pictureNote, townHallPromptKit } from "@ig/town-hall/prompt";
import { scriptedTownHallAgents } from "@ig/town-hall/scripted";
import { werewolf } from "@ig/werewolf";
import { FAMOUS_WOLVES, scriptedAgents } from "@ig/werewolf/scripted";
import { rewatchEvents, withRealNames } from "./rewatch.ts";
import { prepareTownHall, problemLines } from "./town-hall.ts";

const { values } = parseArgs({
  options: {
    rewatch: { type: "string" },
    "real-names": { type: "boolean", default: false },
    "town-hall": { type: "string" },
    cast: { type: "string" },
    after: { type: "string" },
    without: { type: "string", multiple: true },
    effort: { type: "string", multiple: true },
    floor: { type: "string" },
    canon: { type: "boolean", default: false },
    opening: { type: "string" },
    scripted: { type: "boolean", default: false },
    budget: { type: "string", default: "2" },
    turns: { type: "string" },
    "notebook-db": { type: "string" },
    voices: { type: "boolean", default: false },
    "voice-budget": { type: "string", default: "3000" },
    drip: { type: "string" },
  },
});

const port = Number(process.env.PORT ?? 8787);
const dbPath = process.env.MATCH_DB ?? "data/match.db";
const staticDir = fileURLToPath(new URL("../../../packages/client/dist", import.meta.url));
/** The client's asset store, made by `npm run bake` (ADR 31). */
const bakedDir = fileURLToPath(new URL("../../../packages/client/.baked", import.meta.url));
/** Room for adaptive thinking plus the answer (the CLI's value). */
const MAX_OUTPUT_TOKENS = 16_000;

const clock: Clock = { now: () => new Date().toISOString() };
const store = createSqliteEventStore(dbPath);
const feed = createEpisodeFeed();
const hostChannel = values["town-hall"] ? createHostChannel() : undefined;
/** Aborts the running episode on shutdown, so it ends as aborted instead of staying "running" (ADR 28). */
const controller = new AbortController();
let running: Promise<unknown> | undefined;

async function startEpisode(requestedSeed: string | undefined) {
  if (running) throw new EpisodeBusyError();
  const seed = requestedSeed ?? randomBytes(4).toString("hex");
  const episodeId = `werewolf-${seed}-${Date.now().toString(36)}`;
  running = runEpisode({
    module: werewolf,
    episodeId,
    seed,
    seats: FAMOUS_WOLVES,
    agents: scriptedAgents(FAMOUS_WOLVES, seed),
    store,
    clock,
    onEvent: feed.publish,
    signal: controller.signal,
  })
    .then((result) => console.log(`${episodeId}: ${result.ending.kind}, ${result.events.length} events`))
    .catch((err: unknown) => console.error(`${episodeId} failed`, err))
    .finally(() => {
      running = undefined;
    });
  return { episodeId };
}

/** A town hall prepared by the CLI, with the operator as host. Stops the server, with every problem, if a check fails. */
async function startTownHall(kind: string): Promise<void> {
  if (kind !== "gathering" && kind !== "aftermath") throw new Error("--town-hall is gathering or aftermath");
  const floor = values.floor;
  if (floor !== undefined && floor !== "moderated" && floor !== "in-turn") throw new Error("--floor is moderated or in-turn");
  const prepared = await prepareTownHall({
    kind,
    ...(values.cast ? { cast: values.cast } : {}),
    ...(values.after ? { after: values.after } : {}),
    ...(values.without?.length ? { without: values.without } : {}),
    ...(values.effort?.length ? { efforts: values.effort } : {}),
    ...(floor ? { floor } : {}),
    canon: values.canon,
    ...(values.opening ? { opening: values.opening } : {}),
    ...(values.turns ? { turns: Number(values.turns) } : {}),
    scripted: values.scripted,
    db: dbPath,
    ...(values["notebook-db"] ? { notebookDb: values["notebook-db"] } : {}),
  });
  if (!prepared.ok) {
    console.error(`The town hall can't start:\n- ${problemLines(prepared.problems).join("\n- ")}`);
    await shutdown(1);
    return;
  }
  const parsedConfig = parseTownHallConfig(prepared.config);
  const seats = prepared.seats;
  // A human seat speaks over the seat channel, which isn't built yet (ADR 19): on the Game Server it listens only.
  const humans = seats.filter((s) => s.agentKind === "human");
  const listeningIds = [...new Set([...parsedConfig.listening, ...humans.map((s) => s.seatId)])];
  const config = listeningIds.length === parsedConfig.listening.length ? parsedConfig : { ...parsedConfig, listening: listeningIds };
  const listeningSet = new Set(config.listening);
  const seed = randomBytes(4).toString("hex");
  const episodeId = `town-hall-${config.kind}-${seed}-${Date.now().toString(36)}`;
  const ai = seats.filter((s) => s.agentKind === "ai");
  if (ai.length) loadEnv();
  const providers = createProviders(ai.flatMap((s) => (s.binding ? [s.binding.provider] : [])));
  const telemetryDb = createSqliteTelemetry(dbPath);
  const budgetUsd = values.budget === "none" ? Number.POSITIVE_INFINITY : Number(values.budget);
  if (!(budgetUsd > 0)) throw new Error("--budget needs a positive number of dollars, or none");
  const { telemetry, spend } = spendCap({ budgetUsd, sink: telemetryDb, controller, warn: console.log });
  const scripted = scriptedTownHallAgents(seats, seed);
  const speakingAi = ai.filter((s) => !listeningSet.has(s.seatId));
  const aiBySeat = new Map(speakingAi.map((s) => [s.seatId, s]));
  const blindSeats = speakingAi.filter((s) => !s.binding || !providerSendsPictures(s.binding.provider));
  const seeingCount = speakingAi.length - blindSeats.length;
  hostChannel!.setPictures({
    seats: speakingAi.map((s) => s.seatId),
    onPicture(picture) {
      const bytes = Buffer.from(picture.data, "base64");
      const dims = imageDimensions(bytes);
      const kb = Math.round(bytes.length / 1024);
      const blindNote = blindSeats.length ? ` (${blindSeats.map((s) => s.displayName).join(", ")} can't see it)` : "";
      console.log(`picture shown: ${dims ? `${dims.width}×${dims.height}, ` : ""}${kb} KB, for ${seeingCount} ${seeingCount === 1 ? "seat" : "seats"}${blindNote}`);
    },
  });
  const takePicture = (seatId: string) => {
    const image = hostChannel!.takePicture(seatId);
    if (!image) return undefined;
    const seat = aiBySeat.get(seatId);
    if (seat?.binding && providerSendsPictures(seat.binding.provider)) {
      return { image, note: pictureNote(config.hostName) };
    }
    return { note: blindPictureNote(config.hostName) };
  };
  const agents = createSeatAgents({
    episodeId,
    seats,
    providers,
    kit: townHallPromptKit(config, seats.map((s) => s.seatId)),
    minds: prepared.minds,
    contestantNames: prepared.contestantNames,
    ...(prepared.castNote ? { castNote: prepared.castNote } : {}),
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    // With a host and voices, a seat's next turn usually comes after a 5-minute cache has expired.
    ...(config.kind === "aftermath" ? { cacheLifetime: "long" as const } : {}),
    telemetry,
    onFatal: (error) => controller.abort(error),
    takePicture,
    other: (seat) =>
      listeningSet.has(seat.seatId)
        ? {
            act: async () => {
              throw new Error(`${seat.seatId} is a listening seat and cannot speak`);
            },
          }
        : scripted[seat.seatId]!,
  });
  const listeningNote = humans.length
    ? `; ${humans.map((s) => s.displayName).join(", ")} ${humans.length === 1 ? "is" : "are"} listening: a human seat can't speak on the Game Server yet`
    : "";
  console.log(`${episodeId}: ${config.kind === "aftermath" ? `an aftermath of ${prepared.linkedTo}` : "a gathering"} with ${seats.map((s) => s.displayName).join(", ")}${prepared.canon ? ", canon" : ""}${listeningNote}`);
  // Stage the episode so the host's page can build its places and orbs before pressing START; nothing starts or is spent until then (ADR 28).
  feed.stage({ episodeId, moduleId: townHall.id, seats });
  console.log(`Waiting for the host page: http://localhost:${port}/?viewer=host (press START there)`);
  await Promise.race([hostChannel!.whenReady(), new Promise((resolve) => controller.signal.addEventListener("abort", resolve, { once: true }))]);
  if (controller.signal.aborted) return;
  console.log("The host pressed START: starting.");
  running = runEpisode({
    module: townHall,
    episodeId,
    seed,
    config,
    seats,
    agents,
    store,
    clock,
    telemetry,
    host: hostChannel!,
    ...(prepared.canon && !prepared.linkedTo ? { canon: true } : {}),
    ...(prepared.linkedTo ? { linkedTo: prepared.linkedTo } : {}),
    signal: controller.signal,
    onEvent: feed.publish,
  })
    .then((result) => console.log(`${episodeId}: ${result.ending.kind}${result.ending.kind !== "outcome" ? ` (${result.ending.reason})` : ""}, ${result.events.length} events, $${spend.costUsd.toFixed(4)}`))
    .catch((err: unknown) => console.error(`${episodeId} failed`, err))
    .finally(() => {
      telemetryDb.close();
      running = undefined;
    });
}

/** Reads pixel dimensions from JPEG SOF or PNG IHDR bytes; undefined if unrecognized. */
function imageDimensions(bytes: Buffer): { readonly width: number; readonly height: number } | undefined {
  if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 3 < bytes.length) {
      if (bytes[i] !== 0xff) break;
      while (i < bytes.length && bytes[i] === 0xff) i++;
      const marker = bytes[i++];
      if (marker === undefined || marker === 0xd9 || marker === 0xda) break;
      if (i + 1 >= bytes.length) break;
      const len = bytes.readUInt16BE(i);
      if (len < 2 || i + len > bytes.length) break;
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && i + 7 < bytes.length) {
        return { height: bytes.readUInt16BE(i + 3), width: bytes.readUInt16BE(i + 5) };
      }
      i += len;
    }
  }
  return undefined;
}

/** Voices for the screen, when asked for: the key stays here, the browser only asks for clips. */
function startVoices(): Voices | undefined {
  if (!values.voices) return undefined;
  loadEnv();
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) throw new Error("--voices needs ELEVENLABS_API_KEY (in .env at the repo root, or the environment)");
  const budget = Number(values["voice-budget"]);
  if (!(budget >= 0)) throw new Error("--voice-budget needs a number of characters");
  const voices = createElevenLabsVoices({ apiKey, dir: process.env.VOICE_DIR ?? "data/voices", budget, log: console.log });
  console.log(`voices: on (${voices.model}), up to ${budget} new characters this run`);
  return voices;
}
const voices = startVoices();

const transport = await startTransport({ feed, startEpisode, staticDir, bakedDir, port, ...(hostChannel ? { hostChannel } : {}), ...(voices ? { voices } : {}) });
console.log(`Imitation Games on http://localhost:${transport.port} (match db: ${dbPath})`);

if (values.rewatch) {
  // the whole log at once: the client's Director paces it
  const stored = rewatchEvents(store, values.rewatch);
  const events = values["real-names"] ? withRealNames(stored) : stored;
  const drip = Number(values.drip ?? 0);
  if (drip > 0) {
    console.log(`rewatch: ${values.rewatch}, ${events.length} events, dripped as if live (${drip} s before each line)`);
    void (async () => {
      for (const envelope of events) {
        if (typeof (envelope.event as { text?: unknown }).text === "string") await new Promise((wait) => setTimeout(wait, drip * 1000));
        feed.publish(envelope);
      }
      console.log("rewatch: every event published");
    })();
  } else {
    for (const envelope of events) feed.publish(envelope);
    console.log(`rewatch: ${values.rewatch}, ${events.length} events`);
  }
} else if (values["town-hall"]) await startTownHall(values["town-hall"]);
else await startEpisode(undefined);

/** Stops the running episode (it ends as aborted, ADR 28), then the transport and the store. */
async function shutdown(code = 0): Promise<void> {
  if (running) {
    controller.abort(new Error("the server stopped"));
    await running;
  }
  await transport.close();
  store.close();
  process.exit(code);
}
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
