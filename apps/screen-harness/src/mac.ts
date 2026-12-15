// The harness's view of the Mac: the helper binary, screen capture and app activation.

import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const HELPER = fileURLToPath(new URL("../bin/macctl", import.meta.url));

export type GameWindow = { id: number; pid: number; owner: string; name: string; layer: number; x: number; y: number; w: number; h: number };
export type FrontApp = { pid: number; name: string; bundle: string };
export type Point = { x: number; y: number };
export type TextLine = { text: string; x: number; y: number; w: number; h: number; confidence: number };

async function ctl<T>(...args: string[]): Promise<T> {
  const { stdout } = await run(HELPER, args);
  return JSON.parse(stdout) as T;
}

export const mac = {
  permissions: () => ctl<{ accessibility: boolean; screen: boolean }>("permissions"),
  askPermissions: () => ctl<{ accessibility: boolean; screen: boolean }>("ask-permissions"),
  windows: () => ctl<GameWindow[]>("windows"),
  front: () => ctl<FrontApp>("front"),
  mouse: () => ctl<Point>("mouse"),
  click: (p: Point, count = 1) => ctl<{ ok: boolean }>("click", p.x.toFixed(1), p.y.toFixed(1), String(count)),
  key: (code: number, holdMs = 90) => ctl<{ ok: boolean }>("key", String(code), String(holdMs)),
  ocr: (file: string) => ctl<TextLine[]>("ocr", file),
};

/** The game's main window: the largest normal window whose owner matches. */
export async function findGameWindow(owner: RegExp): Promise<GameWindow | undefined> {
  const wins = (await mac.windows()).filter((w) => w.layer === 0 && owner.test(w.owner) && w.w > 200 && w.h > 200);
  return wins.sort((a, b) => b.w * b.h - a.w * a.h)[0];
}

/**
 * Captures one window (no shadow, no sound) as JPEG, shrunk so its longest side is at most
 * `maxSide` pixels. Returns the image's size and its base64 bytes, read once and reused, so the
 * same screenshot is never re-encoded.
 */
export async function capture(win: GameWindow, file: string, maxSide: number): Promise<{ width: number; height: number; base64: string }> {
  await run("screencapture", ["-x", "-o", "-l", String(win.id), "-t", "jpg", file]);
  await run("sips", ["-Z", String(maxSide), file]);
  const { stdout } = await run("sips", ["-g", "pixelWidth", "-g", "pixelHeight", file]);
  const width = Number(/pixelWidth: (\d+)/.exec(stdout)?.[1]);
  const height = Number(/pixelHeight: (\d+)/.exec(stdout)?.[1]);
  if (!width || !height) throw new Error(`could not read the size of ${file}`);
  return { width, height, base64: (await readFile(file)).toString("base64") };
}

/**
 * Writes a smaller JPEG copy of `source` at `dest`, shrunk so its longest side is at most `maxSide`
 * pixels, and returns its base64 bytes.
 */
export async function shrink(source: string, dest: string, maxSide: number): Promise<string> {
  await run("sips", ["-Z", String(maxSide), source, "--out", dest]);
  return (await readFile(dest)).toString("base64");
}

/** The .app bundle a process runs from, e.g. "/…/Disco Elysium.app". */
export async function appPathOf(pid: number): Promise<string | undefined> {
  const { stdout } = await run("ps", ["-p", String(pid), "-o", "comm="]);
  const i = stdout.indexOf(".app/");
  return i > 0 ? stdout.slice(0, i + 4).trim() : undefined;
}

/** Brings an app to the front through LaunchServices, which macOS allows from a background process. */
export async function activate(appPath: string): Promise<void> {
  await run("open", ["-a", appPath]);
}
