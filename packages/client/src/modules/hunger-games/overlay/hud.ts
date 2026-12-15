import type { SeatId } from "@ig/core/domain";
import { Fragment, h, type ComponentChild } from "preact";
import { useRef } from "preact/hooks";
import type { ModuleOverlayProps } from "../../presentation.ts";
import type { HungerGamesEffect } from "../beats.ts";
import type { HungerGamesScreen, Tribute } from "../state.ts";
import { applyHudEffects } from "./effects.ts";
import "./hud.css";
import { ITEM_CARDS } from "./items.ts";
import { HungerGamesMinimap } from "./minimap.ts";

/**
 * The Hunger Games' standing broadcast overlay: day & phase bar and one card per tribute (portrait, name,
 * kills, hearts, food, and inventory slots). Updates only on beats/commits, never per frame.
 */

const PHASES = ["morning", "talk", "orders", "resolution", "night"] as const;

function HeartIcon(): ComponentChild {
  return h(
    "svg",
    { viewBox: "0 0 24 22" },
    h("path", { d: "M12 20.5C4.5 14.6 1.5 11.2 1.5 7.1 1.5 4 3.9 1.6 6.9 1.6c2 0 3.9 1 5.1 2.7 1.2-1.7 3.1-2.7 5.1-2.7 3 0 5.4 2.4 5.4 5.5 0 4.1-3 7.5-10.5 13.4z" }),
  );
}

function WheatIcon(): ComponentChild {
  return h(
    "svg",
    { viewBox: "0 0 24 24" },
    h("path", { d: "M5 21 15 9" }),
    h("path", { d: "M15 9c-.4-3 .6-5.2 3.6-6.6.6 3.2-.4 5.4-3.6 6.6z" }),
    h("path", { d: "M11.5 13.2c-2.7-.9-3.9-2.9-3.5-6 2.9.8 4.2 2.8 3.5 6z" }),
    h("path", { d: "M11.5 13.2c1.4 2.5 3.6 3.3 6.5 2.3-1.3-2.8-3.5-3.5-6.5-2.3z" }),
    h("path", { d: "M8 17.4c-2.5-.7-3.6-2.4-3.4-5.2 2.7.6 3.9 2.4 3.4 5.2z" }),
    h("path", { d: "M8 17.4c1.2 2.2 3.2 2.9 5.8 2.1-1.1-2.5-3.1-3.2-5.8-2.1z" }),
  );
}

function KillsMark(): ComponentChild {
  return h(
    "svg",
    { viewBox: "0 0 24 24" },
    h("circle", { cx: 12, cy: 12, r: 6.5 }),
    h("path", { d: "M12 2v6M12 16v6M2 12h6M16 12h6" }),
  );
}

function pips(Icon: () => ComponentChild, lit: number, of: number): ComponentChild[] {
  return Array.from({ length: of }, (_, i) => h("i", { key: i, class: i < lit ? "on" : "off" }, h(Icon, null)));
}

function snapshotKey(t: Tribute): string {
  return `${t.alive ? 1 : 0}:${t.hearts}:${t.food}:${t.kills}:${t.items.map((x) => x.kind).join(",")}`;
}

/** Preact overlay component for the Hunger Games: day/phase header and per-tribute status cards. */
export function HungerGamesOverlay({
  state,
  effects,
  line,
  cinematic,
  cast,
  portraits,
  view,
}: ModuleOverlayProps<HungerGamesScreen, HungerGamesEffect>): ComponentChild {
  if (!state) return null;
  const display = applyHudEffects(state, effects);
  const seen = useRef<Map<SeatId, { sig: string; pulse: number }>>(new Map());
  const accents = new Map<SeatId, string>(cast.map((c) => [c.seat.seatId, c.look.eyes.color]));
  const litSeats = new Set<SeatId>([line?.seat, line?.to].filter((id): id is SeatId => Boolean(id)));
  const away = cinematic || display.order.length === 0;
  const inRoom = (view?.()?.place ?? (display.night.room ? "room" : "arena")) === "room";

  return h(
    Fragment,
    null,
    h(
      "div",
      { class: away ? "hud away" : "hud" },
    h(
      "div",
      { class: "hud-day" },
      h("b", null, `Day ${display.day}`),
      PHASES.map((phase) => h("span", { key: phase, class: phase === display.phase ? "on" : "" }, h("i", null), phase)),
    ),
    h(
      "div",
      { class: "hud-cards" },
      display.order.map((id) => {
        const t = display.tributes[id];
        if (!t) return null;
        const sig = snapshotKey(t);
        const prev = seen.current.get(id);
        let pulse = prev?.pulse ?? 0;
        if (!prev) {
          seen.current.set(id, { sig, pulse: 0 });
        } else if (prev.sig !== sig) {
          pulse += 1;
          seen.current.set(id, { sig, pulse });
        }
        const classes = ["hud-card"];
        if (litSeats.has(id)) classes.push("lit");
        if (!t.alive) classes.push("dead");
        if (pulse > 0) classes.push("changed");
        const portrait = portraits[id];
        const accent = accents.get(id) ?? "#e6b455";
        return h(
          "div",
          { key: id, class: classes.join(" "), "data-seat": id },
          h(
            "div",
            { key: `photo-${pulse}`, class: "hud-photo", style: { "--accent": accent } as Record<string, string> },
            portrait ? h("img", { src: portrait, alt: "" }) : null,
            h("b", { class: "hud-name" }, t.name),
            t.kills > 0 ? h("span", { class: "hud-kills" }, h(KillsMark, null), h("em", null, String(t.kills))) : null,
            h(
              "span",
              { class: "hud-vitals" },
              h("span", { class: "hud-hearts" }, pips(HeartIcon, t.hearts, display.limits.hearts)),
              h("span", { class: "hud-food" }, pips(WheatIcon, t.food, display.limits.food)),
            ),
          ),
          h(
            "div",
            { class: "hud-slots" },
            Array.from({ length: display.limits.items }, (_, idx) => {
              const item = t.items[idx];
              const src = item ? ITEM_CARDS[item.kind] : ITEM_CARDS.empty;
              return h("span", {
                key: idx,
                class: item ? "hud-slot" : "hud-slot empty",
                style: { backgroundImage: `url('${src}')` },
                title: item ? item.kind : "",
              });
            }),
          ),
        );
      }),
    ),
    ),
    h(HungerGamesMinimap, { view, away: away || inRoom }),
  );
}
