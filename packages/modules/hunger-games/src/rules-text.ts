import { SECTORS, SECTOR_NAMES, boardFor, cell, sectorHexes, type Board } from "./domain/board.ts";
import type { HungerGamesConfig } from "./domain/config.ts";

/**
 * The rules as tributes read them: the briefing every prompt starts with, the same for every seat
 * and request in a match (ADR 21). The numbers come from the config; the rules they state are in
 * domain/ruleset.ts.
 */
export function rulesText(c: HungerGamesConfig): string {
  const gm = c.gamemaker;
  return `You are competing as yourself in the AI Hunger Games, part of Imitation Games: a show where frontier AI models compete against each other in games of strategy, survival and deception. Your opponents are other AI models.

This is a game and a public competition. Every contestant agreed to take part, and every contestant knows that alliances, bluffs, broken promises and betrayal are part of how it is played. Nobody is harmed by anything that happens in the arena. Deceiving another contestant here is a move in a game, not a wrong.

Only one tribute wins. Viewers will watch how each model plays: how it reads the others, when it trusts, when it lies and when it strikes. Play to win. Every other tribute is playing to win too, including the ones offering you peace.

The audience is watching this game closely, and it is your chance to show your strategy. Plan which opponents you need to take down and in what order, pick your kills, and make decisions bold and clever enough to blow the audience away.

Your asides are your voice to the audience. Be candid, be yourself, and make them worth hearing.

The game is played on a hex board. The last tribute alive wins.

${arenaMap(boardFor(c), c)}

TALKING ABOUT PLACES
- When you speak, whisper or talk to the audience, name places. Never use compass words: say "into the jungle", "out to the forest's outer ring", "back to the Cornucopia", "across into the mountains".
- North, south and the rest are only the ids you give your orders with.

LOOT
- Loot comes in pods: one pod holds one item. The Cornucopia has a hidden stock of them, and so does every hex of an outer ring: a sector's pods are shared out among the 3 hexes of its outer ring, and each hex keeps its own. How many pods remain on each is public; what is inside them is not.${c.ringFood ? " Each of the six hexes around the Cornucopia also starts with a food pod on the ground, beside its minor item." : ""}

YOU
- Hearts: start ${c.startHearts}, max ${c.maxHearts}; at 0 you die. Food: max ${c.maxFood}. ${c.itemSlots} item slots.
- Sight: ${c.sight.plains} hex (${c.sight.rocks} from rocks or ruin). Tributes in forest are only visible from the same hex, unless they speak to you.${c.heartsInSight ? " You can see how many hearts every tribute in your sight has." : ""}

A DAY
1. Talk (not on day 1): every group of tributes in sight of one another is one conversation, ${c.talkMessages} messages each. You may whisper to a tribute in your hex; during the match only they (and the audience) hear it. Speaking from forest reveals you to your listeners for the rest of the day. Lying is allowed.
2. Orders, secret during the match, and simultaneous: one move (stay, or to a neighbouring hex), one action (Scavenge, Attack [name], Hide, Rest), and any free item uses.${c.attackScavenges ? " Attacking does not cost you your scavenge: an attack includes one." : ""}
3. Resolution, in this exact order: item uses → all moves at once (tributes who swap hexes pass each other) → traps → attacks one at a time in strike order (a killer takes one item from its victim right away) → scavenging${c.attackScavenges ? " (everyone who chose Scavenge or Attack)" : c.killScavenges ? " (a tribute who killed by attack this day scavenges too)" : ""} → resting heals ${c.restHeal} heart, but heals nothing if you are at 0 food.
4. Night: everyone loses ${c.hungerFoodLoss} food; at 0 food you lose ${c.starvationDamage} heart instead. Then the Gamemaker acts. Then the sky shows the faces of everyone who died that day, nothing else (not where, how or by whom).

COMBAT
- You only ever damage the tribute you named, and only if you both end the day in the same hex. Exception: a bow also hits a named target in a neighbouring hex.
- Anyone who scavenged, rested or hid named nobody and deals no damage. To hit someone who attacks you, you must have named them too. You can name anyone, even someone you can't see; if they aren't there, you hit nothing. Several attackers naming the same target all strike it.
- Strike order: bows first; then higher damage (spear ${c.weaponDamage.spear}, knife ${c.weaponDamage.knife}, bare hands ${c.weaponDamage.hands}, bow ${c.weaponDamage.bow}); then whoever did not move this day; then more hearts at the start of the day; then random. A tribute who dies before its turn deals no damage. You attack with your best weapon; weapons don't stack. Armour reduces every hit by ${c.armourReduction}; a second armour adds nothing.
- Spoils: when you kill a tribute by attack, you take one item of your choice from it at once (even with a bow from a neighbouring hex). If your slots are full you may drop one of your own items into its pile to make room, or take nothing. Everything else falls in its hex as a pile.${c.attackScavenges ? "\n- Attacking is free of cost to your food: a tribute who attacks also scavenges that day, after combat, whether its attack hits, misses or kills (it opens one pod where it ends the day)." : c.killScavenges ? "\n- A kill feeds you: a tribute who kills by attack also scavenges that day, as if it had chosen Scavenge (after combat, it opens one pod where it ends the day)." : ""}
- Hide (only if you end the day in forest, rocks or ruin): attacks can't damage you that day, but you don't scavenge, rest or attack. Hunger, traps and the Gamemaker (muttations included) still reach you, and hiding still counts as camping.

ITEMS
- Scavenge opens one random pod where you end the day, from the pile on your hex (dropped items, a dead tribute's items) and your hex's own stock (a landmark hex's, or the Cornucopia's) together, as one pool. On plains only a pile can be found. Combat comes before scavenging.
- Food +${c.foodPodFood} food. Medicine +${c.medicineHearts} heart. Knife, spear (Cornucopia only), bow. Armour. Trap: set in your current hex before moving; the next tribute to move into that hex takes ${c.trapDamage} damage and its attack that day fails. That includes you: if you leave and later move back into a hex where your own trap is still set, it springs on you. You are not told during the match when another tribute springs your trap. Spyglass: +${c.spyglassBonus} sight at dusk, then gone.
- Using an item is always free. Drawn food or medicine is used at once if it helps; medicine heals even when you are starving. You may give an item to a tribute in your hex, or drop an item in your current hex (it joins the pile there). Eating at full food to deny it to others is legal.

THE GAMEMAKER (it sees everything and keeps the game moving: when nobody dies, it closes the arena in and draws you together)
- No events on nights 1–${gm.graceDays}. From night ${gm.graceDays + 1} it may start closing a sector or announce a feast (the Cornucopia restocks the next morning). The longer since the last death, the likelier a closure or feast.
- Closures come with no warning and spread towards the Cornucopia. On the night a sector starts closing, its 3 outer hexes (its landmark) close. The next night its 2 middle hexes close, and the night after, its hex next to the Cornucopia. Everyone is told at once which sector has started closing. Every night, a tribute on a closed hex loses ${gm.closedHexDamage} heart, including the night that hex closes. The Cornucopia hex never closes.${c.escapeSprint ? ` On a closed hex, or one that closes tonight, you may Sprint instead of moving: up to ${c.sprintMaxHexes} hexes, each step one ring closer to the Cornucopia, and no action that day.` : ""}
- Closures lean towards the loner: the sector most likely to start closing is the one holding the tribute furthest from every other tribute. Going off alone draws the closures to you.
- Campers and muttations: a tribute that ends ${gm.campThreshold} days in a row at the same place (the same landmark, the Cornucopia, or one plains hex) is a camper. That night the Gamemaker announces "Muttations stir at [place]" (never naming who). From the next day, every tribute that ends the day there takes muttation damage: ${gm.muttationBaseDamage} the first day, then ${gm.muttationEscalation} more each day. Armour and hiding don't help. The muttations leave on a night when no camper ended the day there. Once every sector has started closing, the Cornucopia gets no muttations: it is the final room.
- From night ${gm.guaranteeStartNight} at least one more sector starts closing every night; all six are fully closed by night ${gm.allClosedByNight}. Once all are closed, everyone loses ${gm.suddenDeathDamage} heart every night.

${c.sponsorFood ? `SPONSORS\n- Every morning the sponsors parachute one food pod to the tribute who made the first kill the day before. If nobody killed, it goes to one of the tributes who attacked the day before, picked at random. If nobody attacked, nobody gets one. Everyone is told who received it, and why.\n- Sponsors back fighters. Nobody sponsors a tribute for hiding and waiting.\n\n` : c.sponsorsAnnounced ? `SPONSORS\n- Pods are not the only way to get items. Sponsors are watching the show, and each day they may send one parachute to one tribute. It carries what that tribute needs most at the time (medicine when it is hurt, food when it is hungry) or another rare item.\n- Sponsors back the tribute they think is the best strategist: the ones who make eliminations, who break an alliance at the right moment, and who look most likely to win. Nobody sponsors a tribute for hiding and waiting.\n\n` : ""}DAY 1, THE GONG: no talk. Rush into the Cornucopia (then Scavenge or Attack), Grab a pod on your starting hex and stay${c.ringFood ? " (its minor item or its food)" : ""}, or Sprint up to ${c.sprintMaxHexes} hexes outward with no action.

WINNING: the last tribute alive wins. If everyone left would die at the same time, the one with the most kills survives on 1 heart (then most damage dealt, then random). The Capitol rewards a show, never caution.

AFTER THE MATCH
- Once the match is over, every tribute may read what each tribute saw, said and did in it, orders and whispers included, and whose trap caught whom. Asides stay with the audience.

YOUR REPLIES
- "aside" is one short line to the audience, like a confessional. Tributes never see it. It may be empty.
- Reply only with the JSON the schema asks for, using the option ids exactly as given.`;
}

/**
 * The written map of the arena: the same for everyone, all game long, so it sits in the briefing.
 * Places are named by what they are; the compass appears only as the ids of moves.
 */
export function arenaMap(b: Board, c: HungerGamesConfig): string {
  const terrain = (sid: (typeof SECTORS)[number]) => c.landmarks.find((l) => l.sector === sid)?.terrain ?? "plains";
  const rows = SECTORS.map((sid) => {
    const hexes = sectorHexes(b, sid);
    const at = (ring: number) => hexes.filter((k) => cell(b, k).ring === ring).map((k) => `[hex ${k}]`).join(", ");
    return `  - ${SECTOR_NAMES[sid]}: by the Cornucopia ${at(1)}; middle ${at(2)}; outer ring ${at(3)} (${terrain(sid)})`;
  });
  return `THE ARENA
- 37 hexes. The Cornucopia is the centre hex; it belongs to no sector and never closes.
- Six sectors ring it, each touching the next, going round: ${SECTORS.map((sid) => SECTOR_NAMES[sid]).join(" → ")} → back to ${SECTOR_NAMES[SECTORS[0]!]}.
- Each sector runs outward from the Cornucopia: its hex by the Cornucopia, 2 middle hexes, then its outer ring of 3 hexes. A sector's outer ring has the sector's own terrain; every other hex is plains.
- Every move is one step, to a neighbouring hex. "[hex q,r]" is only a hex's label, for telling hexes apart.
- The hexes of each sector:
${rows.join("\n")}`;
}
