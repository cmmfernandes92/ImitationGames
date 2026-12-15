import type { HostRequest, SeatId } from "@ig/core/domain";
import type { FeedMessage, Host, ImageBlock } from "@ig/core/ports";

/** Maximum base64 length accepted for a host picture (5 MB). */
export const MAX_PICTURE_CHARS = 5 * 1024 * 1024;

export interface HostChannelPictureOptions {
  /** AI seats that will be shown a picture on their next turn. */
  readonly seats: readonly SeatId[];
  /** Optional callback when a picture is accepted (for server logging). */
  readonly onPicture?: (picture: ImageBlock) => void;
}

export interface HostChannelOptions {
  /** Present when this run accepts pictures from the host's page; absent refuses any picture. */
  readonly pictures?: HostChannelPictureOptions;
}

/**
 * The host channel (ADR 28): the `Host` port over the host's page. It holds the one request the phase is
 * waiting on, tells the page about it, checks each answer against the request's schema (an invalid one is
 * refused back to the page, and the phase keeps waiting), and queues the commands the page sends unprompted.
 * The transport attaches the host's socket; a page that reconnects is told again what is waiting.
 */
export interface HostChannel extends Host {
  /** The host's page connected or reconnected: from now on it is sent the channel's messages. Clears `ready` until the new page sends `host_ready`. */
  attach(send: (message: FeedMessage) => void): void;
  detach(): void;
  readonly attached: boolean;
  /** Whether the attached host's page has finished preparing its places and pressed START (`host_ready`). */
  readonly ready: boolean;
  /** Resolves once the host's page has sent `host_ready` (at once if it already has): the Game Server starts a town hall only then. */
  whenReady(): Promise<void>;
  /** Sets or updates the seats that receive pictures from the host (used when seats are known after channel creation). */
  setPictures(pictures: HostChannelPictureOptions): void;
  /** Returns the pending picture for `seat`, if any, clearing it for that seat only. */
  takePicture(seat: SeatId): ImageBlock | undefined;
  /** A message the host's page sent: `host_ready`, an answer to the waiting request (with optional picture), or a command. */
  receive(message: unknown): void;
}

interface Waiting {
  readonly request: HostRequest;
  resolve(answer: unknown): void;
  reject(reason: unknown): void;
}

export function createHostChannel(options?: HostChannelOptions): HostChannel {
  let send: ((message: FeedMessage) => void) | undefined;
  let ready = false;
  let waiting: Waiting | undefined;
  let pictureConfig: HostChannelPictureOptions | undefined = options?.pictures;
  const pendingPictures = new Map<SeatId, ImageBlock>();
  const commands: unknown[] = [];
  const readyWaiters: (() => void)[] = [];

  const tell = (message: FeedMessage) => send?.(message);
  const announce = () => tell(waiting ? { type: "host_waiting", requestId: waiting.request.requestId, kind: waiting.request.kind, options: waiting.request.options } : { type: "host_idle" });

  return {
    get attached() {
      return send !== undefined;
    },
    get ready() {
      return ready;
    },
    attach(next) {
      send = next;
      ready = false;
      announce();
    },
    whenReady: () => (ready ? Promise.resolve() : new Promise<void>((resolve) => readyWaiters.push(resolve))),
    detach() {
      send = undefined;
      ready = false;
    },
    decide(request, options) {
      if (waiting) return Promise.reject(new Error(`the host is already being asked (${waiting.request.requestId})`));
      return new Promise((resolve, reject) => {
        const signal = options?.signal;
        const done = () => {
          waiting = undefined;
          announce();
        };
        waiting = {
          request,
          resolve: (answer) => {
            done();
            resolve(answer);
          },
          reject: (reason) => {
            done();
            reject(reason);
          },
        };
        if (signal?.aborted) return waiting.reject(signal.reason);
        const onAbort = () => waiting?.request === request && waiting.reject(signal!.reason);
        signal?.addEventListener("abort", onAbort, { once: true });
        // the listener goes with the request, so a long town hall doesn't pile them up on one signal
        const settle = waiting;
        const release = () => signal?.removeEventListener("abort", onAbort);
        waiting = { request, resolve: (a) => (release(), settle.resolve(a)), reject: (r) => (release(), settle.reject(r)) };
        announce();
      });
    },
    takeCommand: () => commands.shift(),
    setPictures(pictures) {
      pictureConfig = pictures;
      pendingPictures.clear();
    },
    takePicture(seat) {
      const picture = pendingPictures.get(seat);
      if (!picture) return undefined;
      pendingPictures.delete(seat);
      return picture;
    },
    receive(message) {
      const m = message as { type?: unknown; requestId?: unknown; answer?: unknown; command?: unknown; picture?: unknown } | null;
      if (m?.type === "host_ready") {
        ready = true;
        for (const resolve of readyWaiters.splice(0)) resolve();
        return;
      }
      if (m?.type === "host_command") {
        if (m.command && typeof m.command === "object") commands.push(m.command);
        else tell({ type: "host_error", message: "a command must be an object" });
        return;
      }
      if (m?.type !== "host_answer") return tell({ type: "host_error", message: "unknown message" });
      if (!waiting || m.requestId !== waiting.request.requestId) return tell({ type: "host_error", message: "nothing is waiting for that answer" });
      const parsed = waiting.request.schema.safeParse(m.answer);
      if (!parsed.success) return tell({ type: "host_error", message: `that answer isn't valid: ${describe(parsed.error)}` });
      if (m.picture !== undefined) {
        if (!pictureConfig) return tell({ type: "host_error", message: "this run doesn't take pictures" });
        const action = (parsed.data as { do?: unknown } | null)?.do;
        if (action !== "say" && action !== "floor") {
          return tell({ type: "host_error", message: "pictures can only be sent with a line or TALK, not Close" });
        }
        const checked = validatePicture(m.picture);
        if ("error" in checked) return tell({ type: "host_error", message: checked.error });
        for (const seat of pictureConfig.seats) pendingPictures.set(seat, checked.picture);
        pictureConfig.onPicture?.(checked.picture);
      }
      waiting.resolve(parsed.data);
    },
  };
}

function validatePicture(input: unknown): { readonly picture: ImageBlock } | { readonly error: string } {
  if (!input || typeof input !== "object") return { error: "picture must be an object with mediaType and data" };
  const p = input as { mediaType?: unknown; data?: unknown };
  if (p.mediaType !== "image/jpeg" && p.mediaType !== "image/png") {
    return { error: "picture mediaType must be image/jpeg or image/png" };
  }
  if (typeof p.data !== "string" || !p.data.length) return { error: "picture data must be a non-empty base64 string" };
  if (p.data.length > MAX_PICTURE_CHARS) return { error: "picture is too large (at most 5 MB)" };
  if (p.data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(p.data)) {
    return { error: "picture data must be valid base64" };
  }
  return { picture: { mediaType: p.mediaType, data: p.data } };
}

function describe(error: unknown): string {
  if (error && typeof error === "object" && "issues" in error && Array.isArray(error.issues)) {
    return error.issues.map((i: { path?: unknown[]; message?: string }) => `${(i.path ?? []).join(".") || "answer"}: ${i.message}`).join("; ");
  }
  return error instanceof Error ? error.message : String(error);
}
