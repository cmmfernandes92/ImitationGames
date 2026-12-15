/**
 * Hunger Games v1 as code. Each rule has an ID (HG1-…) that the code and tests cite. The numbers each
 * rule uses live in config.ts; what players read is the briefing (rules-text.ts), written to match
 * these. Why the rules are as they are: docs/games/hunger-games/design.md.
 */
export const RULESET_VERSION = "hunger-games-v2";

export interface Rule {
  readonly id: string;
  readonly text: string;
}

export const RULES = [
  // ---- the arena and setup
  { id: "HG1-BOARD-1", text: "The arena is 37 hexes: the Cornucopia at the centre and six sectors round it, each with one hex by the Cornucopia, two middle hexes and three outer-ring hexes. A sector's outer ring has its own terrain; every other hex is plains." },
  { id: "HG1-SLOT-1", text: "Every hex has seven slots (a centre and a ring of six) and six corners. A tribute arriving takes the centre if it is free, otherwise the ring slot facing the side it came from or the nearest free one; with no side, the lowest free number. The Cornucopia's centre is never free." },
  { id: "HG1-SLOT-2", text: "A tribute that stays keeps its slot; nobody is reshuffled when a centre empties. Tributes arriving on one hex in the same step are placed in seat order." },
  { id: "HG1-SETUP-1", text: "A match has 2 to 6 tributes. Each starts alone on a random hex by the Cornucopia, in its centre slot, with the configured hearts and food and no items." },
  { id: "HG1-SETUP-2", text: "The Cornucopia gets its stock. Each landmark's stock is shuffled and dealt across its outer-ring hexes, one pod to each in turn; each hex keeps its own." },
  { id: "HG1-SETUP-3", text: "Each starting hex gets a pile of one random minor item, plus the configured food pods." },
  { id: "HG1-LOOT-1", text: "A tribute draws from the pile on its hex and from its hex's own stock (the Cornucopia's, or a landmark hex's) as one pool. Plains keep no stock." },
  { id: "HG1-SIGHT-1", text: "A tribute sees tributes and piles within its sight range, set by its own terrain. A tribute on concealing terrain is seen only from its own hex, unless it has spoken to the observer today. Piles are known only on hexes in sight." },

  // ---- a day
  { id: "HG1-DAY-1", text: "A day is morning, talk (not on day 1 unless configured), orders, resolution and night." },
  { id: "HG1-MORNING-1", text: "A feast announced last night restocks the Cornucopia in the morning; everyone learns how many pods it added." },
  { id: "HG1-MORNING-2", text: "From day 2, the sponsors parachute one food pod to the tribute who made the first kill the day before; if nobody killed, to a random one of the day's attackers; if nobody attacked, to nobody. It is eaten if the tribute is below full food, kept if a slot is free, otherwise lost. Everyone is told who got it and why." },
  { id: "HG1-MORNING-3", text: "Every living tribute gets a sighting each morning." },
  { id: "HG1-TALK-1", text: "Two tributes are linked if either can see the other; each connected group of two or more holds one conversation. Each member sends the configured number of messages, one a round, in an order drawn at random for every round before anyone speaks; whoever spoke last in a round never opens the next." },
  { id: "HG1-TALK-2", text: "A tribute may whisper to one member on its own hex instead of speaking out loud. Nobody else learns during the match that a whisper happened." },
  { id: "HG1-TALK-3", text: "Speaking out loud reveals a concealed speaker, for the rest of the day, to every listener in range who couldn't see it. Listeners out of range hear it but don't learn where it is." },
  { id: "HG1-TALK-4", text: "An empty message is silence. A message still invalid after a repair is skipped." },
  { id: "HG1-ORDERS-1", text: "Orders are secret during the match, and simultaneous: one move, one action allowed with that move, and any free item uses, each item at most once. The engine lists every legal option." },
  { id: "HG1-ORDERS-2", text: "Day 1 is the gong: Rush into the Cornucopia then scavenge or attack; Grab and stay, scavenging the starting hex; or Sprint up to the configured hexes outward, each step one ring further out, with no action." },
  { id: "HG1-ORDERS-3", text: "On a closed hex, or one that closes tonight, a tribute may Sprint up to the configured hexes toward the Cornucopia, each step one ring in, with no action." },
  { id: "HG1-ORDERS-4", text: "Orders still invalid after a repair become the safe default: stay and hide where hiding is allowed, otherwise stay and rest; on day 1, grab and stay." },

  // ---- resolution
  { id: "HG1-RES-1", text: "Resolution runs in this order: item uses, all moves at once, traps, attacks one at a time in strike order, scavenging, resting, then the dusk sighting of anyone who used a spyglass." },
  { id: "HG1-RES-2", text: "Item uses come first, then gifts, all from the items held at the start of the day. Eating and medicine take effect at once; a trap is set on the hex where the day starts; a dropped item joins that hex's pile, seen by whoever sees the tribute. A gift fails if the receiver is dead, on another hex, or has no free slot." },
  { id: "HG1-RES-3", text: "Every move happens at once; tributes who swap hexes pass each other without interacting." },
  { id: "HG1-RES-4", text: "A trap springs on a tribute who moved into its hex this day, its setter included; several traps on one hex take different entrants at random. It deals the trap damage (armour doesn't help), its victim's attack fails, and only the victim learns of it during the match. A setter isn't told during the match that another tribute sprang its trap." },
  { id: "HG1-RES-5", text: "Attacks land in strike order: bows first, then higher weapon damage, then whoever did not move, then more hearts at the start of the day, then at random. Each attack uses the attacker's best weapon (a bow against a neighbouring hex). An attack whose attacker died or was trapped, whose target is dead, or whose target is out of reach does nothing but keeps its place." },
  { id: "HG1-RES-6", text: "A hit only lands on a named target on the same hex (or a neighbouring hex, by bow) that is not hiding. Armour takes its reduction off every hit; a second armour adds nothing. Damage dealt is the hearts actually removed." },
  { id: "HG1-RES-7", text: "Hiding is allowed only where the tribute ends the day on hiding terrain; no attack can damage it that day." },
  { id: "HG1-SPOILS-1", text: "A tribute who kills by attack takes one item of its choice from the victim at once (food or medicine that helps is used at once). With no free slot it may drop one of its own items into the victim's pile to make room, or take nothing. Still invalid after a repair, it takes nothing. The rest falls as a pile. A kill that ends the match has no spoils." },
  { id: "HG1-RES-8", text: "Surviving scavengers draw in random order, one pod each from their hex's pool. When configured, attackers and killers scavenge too. Food or medicine that helps is used at once; anything else is kept if a slot is free, otherwise left on the pile." },
  { id: "HG1-RES-9", text: "Resting heals the configured hearts, unless the tribute is at 0 food after the day's eating and drawing." },
  { id: "HG1-RES-10", text: "A tribute that used a spyglass today gets a second sighting at dusk, with the spyglass's extra range." },
  { id: "HG1-WITNESS-1", text: "During the match, an attack is known to its attacker, its target and anyone who can see the target; one that finds nobody, only to its attacker. A death is known to the victim, its killer and anyone who sees it fall, with the killer of an attack but not the cause otherwise; they see its items fall as a number of closed pods, and any spoils taken. Only a hit's target learns the hearts it has left." },

  // ---- night and the Gamemaker
  { id: "HG1-NIGHT-1", text: "Each night counts the days in a row every tribute has ended at the same place: one landmark, the Cornucopia, or one plains hex. A tribute at the camp threshold is a camper." },
  { id: "HG1-NIGHT-2", text: "Every night costs each tribute the configured food; a tribute at 0 food loses the starvation damage in hearts instead." },
  { id: "HG1-NIGHT-3", text: "Muttations strike everyone who ended the day at their place, harder each night, while a camper keeps ending its days there. With no camper left, or once the Cornucopia is the final room, they leave before striking. Armour and hiding don't help; nobody is credited with the kill." },
  { id: "HG1-NIGHT-4", text: "Closures spread one ring a night toward the Cornucopia. After the grace nights the Gamemaker picks a closure, a feast or nothing, closures and feasts likelier the longer nobody dies; a closure starts on a random open sector's outer ring, leaning toward the sector of the tribute furthest from all others. From the guarantee night at least one sector starts closing every night, and every sector is closed by the deadline night. The Cornucopia never closes." },
  { id: "HG1-NIGHT-5", text: "Every night a tribute on a closed hex loses the closed-hex damage, the night it closes included." },
  { id: "HG1-NIGHT-6", text: "From the night every sector is closed, everyone loses the sudden-death damage every night." },
  { id: "HG1-NIGHT-7", text: "After the grace nights, muttations stir at every place with a camper, never naming who. Once every sector is closing or closed, the Cornucopia is the final room and gets none." },
  { id: "HG1-NIGHT-8", text: "The night sky shows, once a day, the faces of everyone who died that day, in random order, and nothing else." },

  // ---- the end
  { id: "HG1-END-1", text: "The match ends as soon as one tribute is left, after the step that killed the others: it is the victor." },
  { id: "HG1-END-2", text: "If everyone left dies in the same step, the tie rule picks the victor among them: most kills, then most damage dealt, then at random. It lives on with 1 heart." },
  { id: "HG1-END-3", text: "A match that reaches the configured day cap is aborted as a rules bug; the tie rule's pick among the living is recorded." },
  { id: "HG1-END-4", text: "Once the match is over, what any tribute saw, said or did in it opens to every tribute, orders and whispers included, and so does whose trap caught whom. The briefings, asides, the hidden stocks and the Gamemaker's notes never open." },
] as const satisfies readonly Rule[];

export type RuleId = (typeof RULES)[number]["id"];
