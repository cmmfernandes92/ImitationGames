// Film captions for the contestant's spoken lines, beside the orb. One caption at a time, two lines at
// most, switched when the voice reaches it (the harness times each caption from ElevenLabs' character
// timestamps). The box sits next to the orb's canvas, never over it: on this Mac, text that changes over
// the WebGL canvas next to a translucent rounded element has crashed Chrome's GPU process. So the box has
// square corners, no backdrop filter, and its text changes only when a new caption starts.

export interface Caption {
  readonly text: string;
  /** Seconds into the clip at which the voice reaches this caption. */
  readonly start: number;
}

export interface Captions {
  /** A new line: its captions, shown from its start. */
  set(captions: readonly Caption[]): void;
  /** Once a frame: the clip's clock and whether it is still speaking. */
  update(time: number, speaking: boolean): void;
  /** Where the box goes: beside the orb (its centre and radius in pixels), on the side with more room. */
  place(orb: { x: number; y: number; radius: number }, frame: { width: number; height: number }): void;
}

export function makeCaptions(enabled: boolean): Captions {
  const box = document.createElement("div");
  box.className = "caption";
  if (enabled) document.body.append(box);

  let list: readonly Caption[] = [];
  let shown = -1;

  /** Shrinks the box to its widest line (balanced wrapping alone leaves the box at its full width). Runs only when the caption changes. */
  const fit = (): void => {
    box.style.width = "";
    const range = document.createRange();
    range.selectNodeContents(box);
    let widest = 0;
    for (const line of range.getClientRects()) widest = Math.max(widest, line.width);
    const s = getComputedStyle(box);
    const frame = parseFloat(s.paddingLeft) + parseFloat(s.paddingRight) + parseFloat(s.borderLeftWidth) + parseFloat(s.borderRightWidth);
    if (widest > 0) box.style.width = `${Math.ceil(widest + frame + 1)}px`;
  };

  const hide = (): void => {
    if (shown === -1) return;
    shown = -1;
    box.classList.remove("on");
  };

  return {
    set(captions) {
      list = captions.filter((c) => c.text.trim() !== "");
      hide();
    },
    update(time, speaking) {
      if (!speaking || list.length === 0) {
        if (!speaking) list = [];
        hide();
        return;
      }
      let at = 0;
      for (let i = 0; i < list.length; i++) if (time >= (list[i] as Caption).start) at = i;
      if (at === shown) return;
      shown = at;
      box.textContent = (list[at] as Caption).text;
      fit();
      box.classList.add("on");
    },
    place(orb, frame) {
      const gap = Math.round(orb.radius * 0.3);
      box.style.top = `${Math.round(orb.y)}px`;
      if (frame.width - orb.x >= orb.x) {
        box.style.left = `${Math.round(orb.x + orb.radius + gap)}px`;
        box.style.right = "";
        box.classList.remove("toward-left");
      } else {
        box.style.left = "";
        box.style.right = `${Math.round(frame.width - orb.x + orb.radius + gap)}px`;
        box.classList.add("toward-left");
      }
    },
  };
}
