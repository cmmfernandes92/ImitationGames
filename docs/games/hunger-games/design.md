# Hunger Games: game design

What the Hunger Games is in Imitation Games, how a [match](../../glossary.md#match) runs, and why its rules are as they are. The rules themselves, with their IDs (HG1-…), live in code and are the reference: [`ruleset.ts`](../../../packages/modules/hunger-games/src/domain/ruleset.ts). Every number they use is in [`config.ts`](../../../packages/modules/hunger-games/src/domain/config.ts), and the [tributes](glossary.md#tribute) read the rules as the briefing in [`rules-text.ts`](../../../packages/modules/hunger-games/src/rules-text.ts). This document never restates a rule's wording; it explains it.

The [ruleset version](../../glossary.md#ruleset-version) is **`hunger-games-v2`**. It adds what [opens after the episode](../../glossary.md#opens-after-the-episode) ([ADR 27](../../architecture/adr/0027-what-opens-after-an-episode.md)) to the rules of `hunger-games-v1`; play is unchanged.

## What it is

Up to six tributes in a hex [arena](glossary.md#arena); the last one alive is the [victor](glossary.md#victor). Each [day](glossary.md#day) they talk to whoever they can see, then give secret orders all at once; the engine carries the orders out in a fixed order, and the night brings hunger and the [Gamemaker](glossary.md#gamemaker). Every rule serves at least one of four pillars:

1. **Every day is a trust question.** The core decision is always "what will they do?"
2. **No safe place lasts.** Hunger and the Gamemaker push everyone toward each other.
3. **Information is currency.** A tribute knows its own surroundings; everything else is hearsay.
4. **An audience can follow it.** Few numbers, named places, dramatic reveals.

Three practices follow from them: luck decides what you find, never whether an attack lands; every safe choice has a cost; and rules are chosen so that interesting behaviour falls out on its own.

## The arena

Thirty-seven [hexes](glossary.md#hex): the [Cornucopia](glossary.md#cornucopia) at the centre and six [sectors](glossary.md#sector) round it (HG1-BOARD-1). Each sector runs outward: one hex by the Cornucopia, two middle hexes, then its [outer ring](glossary.md#outer-ring) of three, which carries the sector's [terrain](glossary.md#terrain) and a [stock](glossary.md#stock) of [pods](glossary.md#pod) on each hex. Everything else is plains.

| Sector | Outer-ring terrain | What the terrain does |
| --- | --- | --- |
| The forest | forest | Conceals: a tribute there is seen only from its own hex until it speaks. Hiding allowed |
| The mountains | rocks | [Sight](glossary.md#sight) 2. Hiding allowed |
| The lagoon | water | The richest [food](glossary.md#food) stock |
| The jungle | plains | No terrain effect |
| The ruins | ruin | Sight 2. Hiding allowed |
| The pond | rocks | Sight 2. Hiding allowed |

[Players](../../glossary.md#player) are told places by name ("the forest's outer ring", "the jungle, middle [ring](glossary.md#ring)", "back to the Cornucopia"), never by compass: compass words are only the ids of [moves](glossary.md#move), and a hex's key `[hex q,r]` only tells hexes apart. The board's geometry is in [`board.ts`](../../../packages/modules/hunger-games/src/domain/board.ts).

Every hex has seven [slots](glossary.md#slot) and six corners (HG1-SLOT-1, HG1-SLOT-2): the engine records the slot of every placement and move, so the screen stands each orb where the engine put it, and nobody is shuffled about. The corners never hold a tribute; the screen puts pods there.

## The game loop

A match is days of [morning](glossary.md#morning), [talk](glossary.md#talk) (not on day 1), [orders](glossary.md#orders), [resolution](glossary.md#resolution) and [night](glossary.md#night). The order is `nextPhase` in [`rules.ts`](../../../packages/modules/hunger-games/src/domain/rules.ts); the engine runs whatever [phase](../../glossary.md#phase) it names ([ADR 4](../../architecture/adr/0004-phases-are-async-functions.md), [ADR 9](../../architecture/adr/0009-the-engine-runs-episodes-and-knows-no-winners.md)). One day is one [round](../../glossary.md#round).

```mermaid
flowchart TD
  start(["Match starts"]) --> setup["Setup: the arena opens; each tribute is placed alone<br/>on a random hex by the Cornucopia; stocks are dealt;<br/>each starting hex gets a minor item and food"]
  setup --> morning
  subgraph day ["Day n"]
    morning["Morning: feast restock, sponsor parachute, sightings"] --> first{"Day 1?"}
    first -->|"no"| talk["Talk"]
    first -->|"yes: the gong"| orders
    talk --> orders["Orders: secret and simultaneous"]
    orders --> resolution["Resolution"]
    resolution --> night["Night"]
  end
  night --> next(["Day n + 1: morning"])
```

**The match ends after the step that leaves one tribute alive** (HG1-END-1): a trap, an attack, hunger, muttations, a closed hex or sudden death. If that step killed everyone left, the [tie rule](glossary.md#tie-rule) picks the victor among them and brings it back with 1 heart (HG1-END-2). The rest of the phase never runs. A configured day [cap](../../glossary.md#cap) stops a match that never ends; reaching it is a rules bug, so the match is aborted, with the tie rule's pick on record (HG1-END-3). The runner's own [safety limit](../../glossary.md#safety-limit) defaults to 20 rounds, under the day cap, so every composition root that runs the Hunger Games sets it one day past the cap.

### Resolution

Every order is carried out in this exact order (HG1-RES-1), in [`resolution.ts`](../../../packages/modules/hunger-games/src/phases/resolution.ts):

```mermaid
flowchart TD
  start(["Resolution"]) --> items["Item uses, then gifts, from the items held at dawn:<br/>eat, medicine, set a trap, spyglass, drop, give"]
  items --> moves["All moves at once; tributes who swap hexes pass each other.<br/>Stayers keep their slots; arrivals get slots in seat order"]
  moves --> traps["Traps spring on tributes who moved in, the setter too"]
  traps --> end1{"One tribute left?"}
  end1 -->|"yes"| over(["Game over"])
  end1 -->|"no"| attacks["Attacks, one at a time, in strike order.<br/>A kill takes its spoils at once"]
  attacks --> end2{"One tribute left?"}
  end2 -->|"yes"| over
  end2 -->|"no"| scavenge["Scavenging, in random order: one pod each from the hex's pile and stock"]
  scavenge --> rest["Resting heals, unless at 0 food"]
  rest --> dusk["Dusk sightings for spyglass users"]
  dusk --> done(["Night"])
```

**Combat** (HG1-RES-5 to HG1-RES-7, HG1-SPOILS-1). A tribute only ever damages the tribute it named, and only if they end the day on the same hex, or a neighbouring one by bow. Nobody who scavenged, rested or hid deals damage, so to hit back you must have named your attacker too. [Strike order](glossary.md#strike-order) puts bows first, then higher damage, then whoever held its ground, then more [hearts](glossary.md#hearts) at dawn, then the lot; a tribute that dies before its turn deals nothing. Armour takes one off every hit. A [hide](glossary.md#hide) blocks every attack that day but costs the [action](glossary.md#action). A killer takes one [item](glossary.md#item) of its choice at once, the loot [request](../../glossary.md#request); the rest falls as a [pile](glossary.md#pile).

**Who knows what** (HG1-WITNESS-1). An attack is known to its attacker, its target and anyone who can see the target; one that finds nobody, only to its attacker. A death is known to whoever sees it fall, with its killer if it was an attack, but not how a trap or the Gamemaker did it; they see the pile drop as a number of closed pods, and the [spoils](glossary.md#spoils) taken. Only a hit's target learns the hearts it has left. Everyone else learns of a death only from the [night sky](glossary.md#night-sky).

### The night

In [`night.ts`](../../../packages/modules/hunger-games/src/phases/night.ts):

```mermaid
flowchart TD
  start(["Night"]) --> camp["Camp counts: days in a row at the same place"]
  camp --> hunger["Hunger: −1 food; at 0 food, −1 heart instead"]
  hunger --> e1{"One tribute left?"}
  e1 -->|"no"| mutt["Muttations strike every tribute at their place while a camper stays;<br/>with no camper left, they leave"]
  mutt --> e2{"One tribute left?"}
  e2 -->|"no"| spread["Closures spread one ring inward"]
  spread --> pick{"After the grace nights:<br/>closure, feast or nothing?"}
  pick --> guarantee["The guarantee and the deadline may start more closures"]
  guarantee --> closed["Every tribute on a closed hex loses a heart"]
  closed --> e3{"One tribute left?"}
  e3 -->|"no"| sudden{"Every sector closed?"}
  sudden -->|"yes"| sd["Sudden death: everyone loses a heart"]
  sudden -->|"no"| stir
  sd --> e4{"One tribute left?"}
  e4 -->|"no"| stir["Muttations stir where a camper is"]
  e4 -->|"yes"| over
  stir --> sky["The night sky: who died today"]
  sky --> done(["Day n + 1"])
  e1 -->|"yes"| over(["Game over"])
  e2 -->|"yes"| over
  e3 -->|"yes"| over
```

**The Gamemaker** (HG1-NIGHT-3 to HG1-NIGHT-7). After the grace nights it picks a [closure](glossary.md#closure), a [feast](glossary.md#feast) or nothing each night, with closures and feasts growing likelier for every night without a death. A closure gives no warning: the sector's outer ring closes that night, its middle hexes the next, its hex by the Cornucopia the night after, and a tribute on a [closed hex](glossary.md#closed-hex) loses a heart every night, the closing night included. A tribute on a closed hex, or one that closes tonight, may [sprint](glossary.md#sprint) back toward the Cornucopia. From the guarantee night at least one more sector starts closing every night, so every sector is closed by the deadline night and [sudden death](glossary.md#sudden-death) follows. Closures lean toward the sector of the tribute furthest from everyone else; [muttations](glossary.md#muttation) come for [campers](glossary.md#camper), never naming who.

## The conversation loop: talk

Every group of tributes in sight of one another holds one [conversation](../../glossary.md#conversation) (HG1-TALK-1). The [floor policy](../../glossary.md#floor-policy) is round-robin, declared in the [module](../../glossary.md#module)'s `floorRules` and not switchable ([ADR 12](../../architecture/adr/0012-turn-taking-is-a-floor-policy-per-conversation.md)); the speaking order is drawn afresh for every round, except that whoever spoke last in a round never opens the next: two turns in a row read like a mistake, and nobody could answer in between. (With two tributes the turns simply alternate.) All the orders are drawn before anyone speaks, so conversations can run side by side and every draw still comes from the seed. The code is [`talk.ts`](../../../packages/modules/hunger-games/src/phases/talk.ts).

```mermaid
flowchart TD
  start(["Talk"]) --> groups["Link every two tributes where either can see the other;<br/>each connected group of two or more is one conversation"]
  groups --> any{"Any conversation?"}
  any -->|"no"| quiet(["Everyone is told: no conversations today"])
  any -->|"yes"| draw["For each conversation, draw a speaking order per round<br/>(talkMessages rounds)"]
  draw --> turn["The next member in the order: floor granted, then briefed and asked to talk"]
  turn --> what{"Its answer?"}
  what -->|"empty"| silent["Silence"]
  what -->|"whisper"| whisper["Only the tribute it whispers to hears it"]
  what -->|"out loud"| speech["Every member hears it; a concealed speaker<br/>is revealed to listeners in range"]
  silent --> more{"Turns left?"}
  whisper --> more
  speech --> more
  more -->|"yes"| turn
  more -->|"no"| done(["Orders"])
```

Whispers stay secret during the match: nobody else learns one happened (HG1-TALK-2). Speaking from the forest gives away where the speaker is, for the rest of the day, to every listener in range (HG1-TALK-3).

## Briefings: what a tribute knows when it is asked

Every request is preceded by a [briefing](glossary.md#briefing): an [event](../../glossary.md#event) only that tribute sees, holding its status (hearts, food, items, where it is, its traps as it believes them, how long it has camped), who and what it sees, the public news (sectors, feasts, muttations, pods left in every stock, the night skies), and its legal options. The engine works it out from the whole state, which no [agent](../../glossary.md#agent) ever sees ([`view.ts`](../../../packages/modules/hunger-games/src/domain/view.ts), [`legal.ts`](../../../packages/modules/hunger-games/src/domain/legal.ts)). The [prompt kit](../../glossary.md#prompt-kit) and the scripted agents both read the briefing, so an AI [seat](../../glossary.md#seat) and a scripted one decide from the same facts, and the log records exactly what each tribute was offered.

A tribute's log is everything it saw, one line an event, worded from its point of view. The briefing itself never becomes a log line: each request shows the latest one, so the log only grows and providers' prompt caches keep matching ([ADR 21](../../architecture/adr/0021-model-port-prompt-kits-and-structured-answers.md)).

## What opens after the match

Once the match is over, a [contestant](../../glossary.md#contestant)'s record shows what its tribute saw, plus every event that [opens after the episode](../../glossary.md#opens-after-the-episode) ([ADR 27](../../architecture/adr/0027-what-opens-after-an-episode.md)). The Hunger Games opens everything a tribute saw, said or did in the arena: orders, whispers and conversations, [sightings](glossary.md#sighting), moves, attacks, deaths and spoils, and whose trap caught whom. Secrecy is what makes the orders a guess and the whispers a side deal, but it only matters while the match is played; afterwards the record is how a contestant learns who lied to it and who was coming for it.

Never opened: the briefings, which are a tribute's private state at the moment it was asked; asides, which are for the audience; and what only the Gamemaker knows: the hidden stocks, the camp counts, its notes, and the causes of death beyond what the opened events show. The list, event by event, is the "After the match" column in the [domain model](domain-model.md#events-and-who-sees-them). Rule HG1-END-4 says it in the rules and the briefing; the labels of the opened fields say "during the match", and the aside's keeps "never".

A tribute reads an event it saw during play in the same words as in its prompts. One it only sees after the match names every tribute and never says "you", and another conversation's lines carry its number, since conversations run side by side. The record ends with the night sky, the game's end, and a result line saying whether the tribute won.

## Why the rules are as they are

- **Simultaneous secret orders, then a fixed resolution order.** Nobody moves first, so there is no first-player advantage, and every attack is a guess about where its target will end the day: the trust question of pillar 1.
- **Damage only to the tribute you named.** It makes fights a matter of reading each other, not of standing in the wrong place, and it makes ganging up a plan rather than an accident.
- **Strike order instead of dice.** Luck decides what a tribute finds, never whether its attack lands. Bows strike first so that a ranged weapon is worth carrying against the spear.
- **Visible hearts in sight, and attacks that cost nothing.** A tribute sees the hearts of everyone in its sight, and attacking includes a [scavenge](glossary.md#scavenge), so a weakened rival is a visible chance and attacking never starves you. In freeze-and-replay testing, these were the only changes that turned a passed-up kill into an attack.
- **The [sponsor parachute](glossary.md#sponsor-parachute).** One food a morning to the first killer of the day before, or else to an attacker, so aggression is fed and waiting is not.
- **No safe place.** Every passive strategy has a counter:

  | Strategy | What stops it |
  | --- | --- |
  | Hide forever | Hunger, closures, muttations (hiding counts as camping) |
  | Camp at the lagoon's outer ring | Muttations after two days; its stock runs out |
  | Rest through starvation | Rest heals nothing at 0 food |
  | Rush, take the spear, dominate | Ganging up; armour; bows strike first |
  | Everyone allies against one | Only one wins; whispers make side deals |
  | Never attack, wait | Sudden death; the tie rule rewards [kills](glossary.md#kills); a kill feeds you |
  | Stall in the final hex | Sudden death |

- **Closures with no warning, spreading inward, leaning toward the loner.** Muttations deal with campers; closures pull loners back in. Spreading ring by ring gives a tribute in a closing sector a night or two to get out, and the escape sprint a way to.
- **Your own trap catches you.** The rule is stated, and a move back into your trapped hex carries a warning; it is never blocked.
- **Plain place names.** An audience has enough to follow without lore, so the sectors are named by what they are, as the 3D arena shows them.

## When a tribute can't answer

The runner repairs an invalid answer once, then takes the request's fallback (ADR 8), always the most neutral answer the rules allow:

- **Talk** becomes silence.
- **Orders** become the safe default: stay and hide where hiding is allowed, otherwise stay and rest; on day 1, grab and stay (HG1-ORDERS-4).
- **Loot** becomes taking nothing.

## Presentation

How the web client shows a Hunger Games match ([ADR 24](../../architecture/adr/0024-presentation.md)). The code lives under [`packages/client/src/modules/hunger-games/`](../../../packages/client/src/modules/hunger-games/) and runs on the shared [stage](../../glossary.md#stage) using the client's [cast record](../../glossary.md#cast-record): every tribute is its contestant's [orb](../../glossary.md#orb) and [Look](../../glossary.md#look), with the Look's eye colour carried as the tribute's accent on subtitles, tags, cards and hex markers. The show is silent (no arena [ambience](../../glossary.md#ambience) and no voices).

### Places and cuts

A match plays across two 3D [places](../../glossary.md#place):

- **The arena** ([`places/arena/`](../../../packages/client/src/modules/hunger-games/places/arena/)): the full-size 37-hex board under a geodesic dome with four photographed time-of-day skies, a marble apron, the [Cornucopia](glossary.md#cornucopia)'s plinth and horn at the centre, gold hex borders, and the six six-hex [sectors](glossary.md#sector) — forest, mountains, lagoon, jungle, ruins and pond. Each living tribute stands on the [slot](glossary.md#slot) the engine recorded; closed [pods](glossary.md#pod) sit in hex corners, dead tributes' dropped items close into ground heaps, readied items appear beside an orb, [tracker jackers](glossary.md#tracker-jacker) swarm targeted tributes, and raymarched [closure fog](glossary.md#closure-fog) advances ring by ring across closing sectors. Lighting follows the day across four hours: morning light for [morning](glossary.md#morning) and [talk](glossary.md#talk), day light for [orders](glossary.md#orders), dusk for [resolution](glossary.md#resolution) and night light for [night](glossary.md#night).
- **The [Gamemakers' room](glossary.md#gamemakers-room)** ([`places/room/`](../../../packages/client/src/modules/hunger-games/places/room/)): a stone hall with polished marble underfoot and a hexagonal tabletop model of the arena, holding tribute miniatures, the Cornucopia horn, sector [landmarks](glossary.md#landmark) and the Gamemakers' tabletop effects for closing rings and dispatching muttations.

The whole day plays in the arena. At night, if the Gamemaker closes hexes or stirs muttations, the show makes an [instant cut](../../glossary.md#instant-cut) (no covering veil) to the Gamemakers' room — showing the room whole first, then each closing ring or swarm dispatch on the table — and cuts back to the arena when muttations strike and for the morning-after reveal (or for a tie-rule revival or the match's end). Cuts between the arena and the room are always instant.

### How a day is filmed

The [presenter](../../glossary.md#presenter) ([`presenter.ts`](../../../packages/client/src/modules/hunger-games/presenter.ts), [`resolution.ts`](../../../packages/client/src/modules/hunger-games/resolution.ts), [`night.ts`](../../../packages/client/src/modules/hunger-games/night.ts)) folds each event into the presented state and emits [beats](../../glossary.md#beat) in watching order:

- **Simultaneous moves and split facts.** Individual `moved` events are held and played together from above right before the next visible event, so every move in a round reads as one scatter before traps, attacks, scavenging and rest unfold in resolution order. Facts the engine splits across different audiences (a sponsor drop and what it did, a trap springing and whose it was, a strike and the hearts it left, a death and its cause, a dead tribute's pile and its pods) are joined so each moment plays once with full context.
- **[Cinematographer](../../glossary.md#cinematographer) and [coverage](../../glossary.md#coverage).** Conversational and orders [moments](../../glossary.md#moment) — an aside, a talk turn, a [whisper](glossary.md#whisper), secret orders and a two-tribute framing — are filmed by the shared cinematographer following the module's coverage ([`coverage.ts`](../../../packages/client/src/modules/hunger-games/shots/coverage.ts)). Each coverage sets the roles, opening and closing compositions, camera motion (push, arc or orbit) and continuity rules: keeping the side of the line between recent speakers, avoiding near-duplicate cuts or repeated angles on the same subject, and carrying smoothly between linked moments (such as an aside into the talk or orders that follow). The solver searches a fixed try count rather than a wall-clock budget, so slower machines film the same. The arena's world adapter ([`world.ts`](../../../packages/client/src/modules/hunger-games/places/arena/world.ts)) keeps the camera clear of the ground, the dome, the Cornucopia horn, closure fog, scenery, pods and orbs. If a coverage cannot find a clean path, it steps down through its secondary coverage (`else`) and then to a guarded named framing (`fallback`).
- **Named framings and focus.** Overviews (arena, horn, ring), sponsor parachute drops (which track the chute down to the landing pod), pod openings, combat (bow aim followed by the incoming arrow; close-quarters duels), traps, fog choking and swarms use guarded named [shots](../../glossary.md#shot) ([`arena-shots.ts`](../../../packages/client/src/modules/hunger-games/shots/arena-shots.ts)) with smooth spring glides and slow drifts. Focused moments — asides, whispers and orders — engage the stage's [named focus](../../glossary.md#named-focus) to soften the background around the tribute and its listener, target or destination hex. During [cinematic beats](../../glossary.md#cinematic-beat) (phase transitions, drops, combat, deaths, night harm and the Gamemakers' room), the standing overlay steps aside so the frame stays clear.

### What the audience is told and what it isn't

The screen reads only what its [viewer](../../glossary.md#viewer)'s [projection](../../glossary.md#projection) sends ([ADR 5](../../architecture/adr/0005-visibility-is-per-event-through-an-audience.md), [ADR 24](../../architecture/adr/0024-presentation.md)). When spectating, briefings, sightings, camp counts, Gamemaker notes, private reasoning and internal [floor](../../glossary.md#floor) bookkeeping produce no beats on screen.

- **Cards, minimap, tags and subtitles.** Over the arena sits a day-and-phase bar, one [tribute card](glossary.md#tribute-card) per tribute (photographed orb portrait, name, kills, hearts, food and item slots, updated in step with each beat's effects), and a square parchment [minimap](glossary.md#minimap) in the corner showing the 37 hexes and the camera's position and view wedge (hidden during cinematic beats and in the Gamemakers' room). Instead of the kit's [nameplate](../../glossary.md#nameplate), tributes wear the module's own in-scene [tribute tags](glossary.md#tribute-tag) ([`tags.ts`](../../../packages/client/src/modules/hunger-games/tags/tags.ts)): a crisp name sprite with the tribute's accent diamond whenever an orb is small on screen (and always over tabletop miniatures), plus a brief hearts bar whenever a tribute is hurt or healed. Subtitles use the module's own broadcast style ([`subtitle.ts`](../../../packages/client/src/modules/hunger-games/overlay/subtitle.ts)), quoting speech, italicising asides and whispers (naming whom a whisper is to) and marking orders and narration.
- **Asides.** Every non-empty aside in the spectator log airs in recording order, framed close with the tribute turning to the camera, right before the answer it accompanied — or before the next visible beat if the tribute stayed silent on its turn. Nothing filters or curates asides.
- **The night.** Hunger, night damage, night deaths and dead tributes' dropped items are held during the night phase instead of interrupting the Gamemakers' room. Once the room finishes (if anything happened there), the show cuts back to the arena and plays the night's toll in order: hunger updates and incoming closure fog first, then each tribute's night harm (with a death immediately after that tribute's last harm, or after harmed tributes if hunger killed it), and finally any newly gathering tracker jacker swarms. If the night triggers a tie-rule revival or ends the match, any held night deaths are shown before the revival or the victor's [ending](../../glossary.md#ending).

### Catch-up

Opening a [rewatch](../../glossary.md#rewatch) at a later day (`?from=<day>`), skipping ahead, reconnecting or cutting between places never replays skipped animations. The module's pure `settle` function ([`settle.ts`](../../../packages/client/src/modules/hunger-games/settle.ts)) turns the folded presented state into the minimal effects that put either place straight into that state at once: time of day, living and fallen tribute positions, out seats, hearts and food, board pods and dead-tribute heaps, closure fog ages, active swarms and readied items in the arena; or tabletop miniatures, closed hexes and muttations markers in the Gamemakers' room. Before cutting to a place, the shared stage [arranges](../../glossary.md#arrange) and compiles it offscreen so switching places does not stall; during initial preparation, the arena also rehearses its transient effects once round the horn ([`rehearsal.ts`](../../../packages/client/src/modules/hunger-games/places/arena/rehearsal.ts)) so shaders are compiled and kept before play starts. For development review, `?timeline` mounts the temporary [preview timeline](../../glossary.md#preview-timeline) over the [Director](../../glossary.md#director)'s public interface.

### Baked assets

Procedural textures (shared kit detail surfaces, foliage atlases, ivy sheets) and all six arena sectors' static geometry — terrain, water, plants, rocks, masonry, merged plot bins and pure derived data such as the pond's surround mirror map — come from [bake recipes](../../glossary.md#bake-recipe) read through the [asset store](../../glossary.md#asset-store) ([ADR 31](../../architecture/adr/0031-generated-assets-are-baked-from-recipes.md)). Materials, lighting, Capitol stone paving, dynamic weather and life (swaying canopy shade, fish, vapour, shafts, glow-worms, flower lures) and height queries are assembled at load; any missing or stale entry falls back to running its recipe. The four 4k photographed skies are checked-in static HDR files under `packages/client/src/modules/hunger-games/assets/skies/`.

## What analytics can ask

- Every option a tribute had, against what it chose: each `orders_briefing` holds the legal orders and the tribute's view, and `orders_submitted` the choice, whether it was a fallback, and the request id that joins it to [telemetry](../../glossary.md#telemetry).
- Attacks per tribute and day, how many found their target, and why the others missed (`strike.outcome`).
- What tributes said against what they then did: speeches and whispers against the same day's orders.
- Deaths by cause, and how the Gamemaker steered each night (`gamemaker_note`, `hexes_closed`, `muttations_stir`).
- Asides against actions.

## Open

- **What each landmark's stock holds.** The stock contents in `config.ts` are placeholders to tune.
- **Terrain against the 3D looks.** The jungle's outer ring is plains and the pond's is rocks, while the 3D arena shows a jungle and water.
- **Hex keys in prompts.** Tributes still see `[hex q,r]` beside place names; whether they need them is untested.
- **The briefing is written by hand.** Unlike Werewolf's rules text, it isn't generated from `ruleset.ts`, so the two can drift. Principle 7's generated field labels are pending in every module.
- **Sponsors beyond the food parachute.** With the food parachute switched off, the briefing instead announces parachutes carrying what a tribute needs, and nothing is sent; only the food parachute is built.
- **Parallel conversations and replay.** Conversations run side by side, so when models answer at different speeds their events, and the request ids, are recorded in a different order. The [outcome](../../glossary.md#outcome) is the same, but a [re-run](../../glossary.md#re-run) that hands recorded answers back by request id could give them to the wrong tribute. Running conversations one after another would fix it and make talk slower.
- **Answers without enums.** The answer schema no longer lists the legal ids, so a model can name an illegal one; it is repaired once, then falls back. Watch the fallback rate in real matches.
- **Balance.** Scripted play only shows that every match ends: 200 scripted matches last 11 days on average, 16% of them settled by the tie rule. Real-model matches will tell.
