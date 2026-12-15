import { signal } from "@preact/signals";
import { h, render } from "preact";
import type { HostMessage, ImageBlock } from "@ig/core/ports";
import type { Line } from "../director/beat.ts";

/** Longest side (px) and JPEG quality used when shrinking a picture on the host's page. */
export const MAX_PICTURE_SIDE = 1568;
export const PICTURE_QUALITY = 0.85;

/** Scales image dimensions so the long side is at most `maxSide`, never upscaling. */
export function scaledSize(width: number, height: number, maxSide = MAX_PICTURE_SIDE): { readonly width: number; readonly height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide || longest <= 0) return { width, height };
  const scale = maxSide / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

interface HeldPicture {
  readonly picture: ImageBlock;
  readonly previewUrl: string;
}

/** Scales an image blob so its long side is at most 1568 px and encodes it as JPEG (quality 0.85). */
async function encodePicture(file: Blob): Promise<HeldPicture> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("couldn't decode image"));
      el.src = objectUrl;
    });
    const { width, height } = scaledSize(img.naturalWidth, img.naturalHeight, MAX_PICTURE_SIDE);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas unavailable");
    // White backdrop so transparent PNGs don't turn black when encoded as JPEG.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", PICTURE_QUALITY);
    const prefix = "data:image/jpeg;base64,";
    const data = dataUrl.startsWith(prefix) ? dataUrl.slice(prefix.length) : dataUrl.replace(/^data:[^;]+;base64,/, "");
    return { picture: { mediaType: "image/jpeg", data }, previewUrl: dataUrl };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function firstImageFile(list: FileList | DataTransferItemList | null | undefined): File | undefined {
  if (!list) return undefined;
  if ("length" in list) {
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (!item) continue;
      if ("getAsFile" in item) {
        if (item.kind === "file" && item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) return f;
        }
      } else if (item.type.startsWith("image/")) {
        return item;
      }
    }
  }
  return undefined;
}

/** What the phase is waiting for the host to answer (ADR 28). */
export interface HostWaiting {
  readonly requestId: string;
  readonly kind: string;
  readonly options: readonly string[];
}

/** The slice of the Director that host playback control needs, kept testable without a DOM. */
export interface HostDirectorLike {
  readonly started: boolean;
  readonly idle: boolean;
  start(): void;
  skip(onLine?: (line: Line) => void, until?: number): void;
}

/** Whether a host's screen is currently behind the received log (and should offer Skip to now). */
export function isHostBehind(director: Pick<HostDirectorLike, "started" | "idle"> | undefined): boolean {
  return Boolean(director?.started && !director.idle);
}

/**
 * Starts playback for a host's page: never skips a backlog automatically (the host hears what it
 * missed in order), and returns `skipToNow()` for the Skip to now button.
 */
export function startHostPlayback(
  director: HostDirectorLike,
  remember: (line: Line) => void,
  onSync?: () => void,
): { readonly skipToNow: () => void } {
  director.start();
  onSync?.();
  return {
    skipToNow() {
      director.skip(remember);
      onSync?.();
    },
  };
}

/**
 * The host's page (ADR 28), over the picture, for `?viewer=host`: TALK under each orb, a box for the host's own
 * lines, Close, "Switch to moderated", "Skip to now" while behind, and a chat history that can be switched on and off.
 * The box and TALK are live only while the phase waits on the host *and* the screen has shown everything received, so
 * the host has read the last line before answering (ADR 24: received is not presented). Close and Switch are always live.
 * Labels are square and opaque: see-through rounded DOM over the WebGL canvas has crashed Chrome's GPU process.
 */
export interface HostPage {
  waiting(next: HostWaiting | null): void;
  error(message: string | null): void;
  /** The screen has presented everything received (true), or is still catching up (false). */
  caughtUp(idle: boolean): void;
  /** Whether the screen is behind the live log: shows "Skip to now" only while true. */
  behind(yes: boolean): void;
  /** A line the screen showed (or skipped while catching up), for the history. */
  remember(line: Line): void;
  /** Where each seat's orb stands on screen, in CSS pixels, and who sits there. */
  anchors(points: ReadonlyMap<string, { readonly x: number; readonly y: number }>): void;
  names(lookup: (seat: string) => string): void;
  /** How the floor is given now: Switch is offered only while everyone speaks in turn. */
  policy(name: string | null): void;
  /** Confirmation prompt shown when the host clicks Close (from the active module's presentation). */
  closeConfirm(text: string | undefined): void;
  reset(): void;
}

const DEFAULT_CLOSE_CONFIRM = "End this session for everyone?";

export function createHostPage(root: HTMLElement, send: (message: HostMessage) => void, onSkip?: () => void): HostPage {
  const waiting = signal<HostWaiting | null>(null);
  const error = signal<string | null>(null);
  const idle = signal(false);
  const isBehind = signal(false);
  const heldPicture = signal<HeldPicture | null>(null);
  const history = signal<readonly Line[]>([]);
  const showHistory = signal(false);
  const points = signal<readonly { seat: string; x: number; y: number }[]>([]);
  const draft = signal("");
  const floorPolicy = signal<string | null>(null);
  let nameOf: (seat: string) => string = (seat) => seat;
  let closeConfirmText = DEFAULT_CLOSE_CONFIRM;
  /** The requestId a picture was sent with, cleared once the request moves on (accepted) or errors (kept). */
  let sentPictureRequestId: string | null = null;
  let pickSeq = 0;

  const live = () => waiting.value?.kind === "next" && idle.value;
  const clearPicture = () => {
    pickSeq += 1;
    heldPicture.value = null;
    sentPictureRequestId = null;
  };
  const pickFile = (file: Blob) => {
    const seq = ++pickSeq;
    error.value = null;
    void encodePicture(file)
      .then((encoded) => {
        if (seq !== pickSeq) return;
        heldPicture.value = encoded;
        sentPictureRequestId = null;
      })
      .catch(() => {
        if (seq !== pickSeq) return;
        error.value = "couldn't read that picture";
      });
  };
  const openPicker = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) pickFile(file);
    };
    input.click();
  };
  window.addEventListener("dragover", (e: DragEvent) => {
    if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
  });
  window.addEventListener("drop", (e: DragEvent) => {
    const file = firstImageFile(e.dataTransfer?.files);
    if (!file) return;
    e.preventDefault();
    pickFile(file);
  });

  const answer = (value: unknown, includePicture = false) => {
    const w = waiting.value;
    if (!w) return;
    error.value = null;
    const held = includePicture ? heldPicture.value : null;
    if (held) sentPictureRequestId = w.requestId;
    send({ type: "host_answer", requestId: w.requestId, answer: value, ...(held ? { picture: held.picture } : {}) });
  };
  const say = () => {
    const text = draft.value.trim();
    if (!text || !live()) return;
    answer({ do: "say", text }, true);
    draft.value = "";
  };
  const close = () => {
    // One click beside Send ends it for everyone, with no way back: ask first. Close never carries a picture.
    if (!window.confirm(closeConfirmText)) return;
    if (waiting.value) answer({ do: "close" }, false);
    else send({ type: "host_command", command: { do: "close" } });
  };
  const switchFloor = () => send({ type: "host_command", command: { do: "switch", to: "moderated" } });

  function Labels() {
    return h(
      "div",
      { class: "host-labels" },
      points.value.map((p, i) =>
        h(
          "div",
          { class: "host-label", style: { left: `${p.x}px`, top: `${p.y + 8 + (i % 2) * 46}px` } },
          h("span", null, nameOf(p.seat)),
          h("button", { class: "host-talk", disabled: !live(), onClick: () => answer({ do: "floor", seat: p.seat }, true) }, "TALK"),
        ),
      ),
    );
  }

  function History() {
    if (!showHistory.value) return null;
    return h(
      "div",
      { class: "host-history" },
      history.value.map((line, i) =>
        h("div", { key: i, class: `host-history-line host-history-${line.kind}` }, line.seat || line.speaker ? h("b", null, `${line.seat ? nameOf(line.seat) : line.speaker}: `) : null, line.text),
      ),
    );
  }

  function Bar() {
    return h(
      "div",
      { class: "host-bar" },
      heldPicture.value
        ? h(
            "div",
            { class: "host-picture-chip" },
            h("img", { class: "host-picture-thumb", src: heldPicture.value.previewUrl, alt: "Attached picture" }),
            h("span", null, "everyone gets this with their next turn"),
            h("button", { class: "host-picture-remove", type: "button", title: "Remove picture", onClick: clearPicture }, "✕"),
          )
        : null,
      h("textarea", {
        class: "host-box",
        rows: 2,
        placeholder: live() ? "Say something, or give someone the floor with TALK" : waiting.value ? "Wait for the screen to catch up…" : "Someone is speaking…",
        value: draft.value,
        disabled: !live(),
        onInput: (e: Event) => (draft.value = (e.target as HTMLTextAreaElement).value),
        onPaste: (e: ClipboardEvent) => {
          const file = firstImageFile(e.clipboardData?.items) ?? firstImageFile(e.clipboardData?.files);
          if (!file) return;
          e.preventDefault();
          pickFile(file);
        },
        onKeyDown: (e: KeyboardEvent) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            say();
          }
        },
      }),
      h("button", { class: "host-send", disabled: !live() || !draft.value.trim(), onClick: say }, "Send"),
      h("button", { class: "host-picture", type: "button", onClick: openPicker }, "Picture"),
      isBehind.value ? h("button", { class: "host-skip", onClick: () => onSkip?.() }, "Skip to now") : null,
      h("button", { class: "host-close", onClick: close }, "Close"),
      floorPolicy.value === "round-robin" ? h("button", { class: "host-switch", onClick: switchFloor }, "Switch to moderated") : null,
      h("button", { class: `host-toggle${showHistory.value ? " on" : ""}`, onClick: () => (showHistory.value = !showHistory.value) }, "History"),
      error.value ? h("div", { class: "host-error" }, error.value) : null,
    );
  }

  render(h("div", { class: "host" }, h(Labels, null), h(History, null), h(Bar, null)), root);

  return {
    waiting(next) {
      if (sentPictureRequestId !== null && next?.requestId !== sentPictureRequestId) {
        heldPicture.value = null;
        sentPictureRequestId = null;
      }
      waiting.value = next;
    },
    error(message) {
      if (message) sentPictureRequestId = null;
      error.value = message;
    },
    caughtUp(next) {
      if (idle.value !== next) idle.value = next;
    },
    behind(yes) {
      if (isBehind.value !== yes) isBehind.value = yes;
    },
    remember(line) {
      history.value = [...history.value, line];
    },
    anchors(map) {
      const next = [...map].map(([seat, p]) => ({ seat, x: Math.round(p.x), y: Math.round(p.y) }));
      const same = next.length === points.value.length && next.every((p, i) => p.seat === points.value[i]?.seat && p.x === points.value[i]?.x && p.y === points.value[i]?.y);
      if (!same) points.value = next;
    },
    names(lookup) {
      nameOf = lookup;
    },
    policy(name) {
      floorPolicy.value = name;
    },
    closeConfirm(text) {
      closeConfirmText = text ?? DEFAULT_CLOSE_CONFIRM;
    },
    reset() {
      waiting.value = null;
      error.value = null;
      isBehind.value = false;
      clearPicture();
      history.value = [];
      points.value = [];
      floorPolicy.value = null;
    },
  };
}
