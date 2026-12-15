# Hunger Games: domain model

The Hunger Games as its own bounded context: its state, its [events](../../glossary.md#event) and who sees each, its [requests](../../glossary.md#request), and the invariants the code keeps. How a [match](../../glossary.md#match) runs and why is in the [Hunger Games design](design.md); the terms are in the [Hunger Games glossary](glossary.md). The code is [`packages/modules/hunger-games/src/domain/`](../../../packages/modules/hunger-games/src/domain/).

## Where it sits

The Hunger Games is a [game module](../../glossary.md#game-module). It conforms to the Play context's [module](../../glossary.md#module) contract and publishes a types-only contract for its presentation ([domain model](../../architecture/domain-model.md), [ADR 9](../../architecture/adr/0009-the-engine-runs-episodes-and-knows-no-winners.md), [ADR 24](../../architecture/adr/0024-presentation.md)). Its [presenter](../../glossary.md#presenter) and 3D places are *planned*: the client cannot show a Hunger Games match yet.

```mermaid
flowchart LR
  Play["Play: episode runner, event log, audiences"] -->|"runs phases; folds events with apply; asks checkEnd after every event"| HG["Hunger Games module"]
  HG -->|"conformist: the module contract"| Play
  HG -->|"uses: round-robin floor"| Mechanics["Mechanics"]
  HG -->|"published language: its event catalog, through its contract"| Presentation["Presentation (planned)"]
  HG -->|"its words for AI seats"| Kit["Prompt kit"]
```

The core never sees a [tribute](glossary.md#tribute)'s [hearts](glossary.md#hearts), a [hex](glossary.md#hex) or the [victor](glossary.md#victor): those are the module's ([principle 1](../../architecture/principles.md)). The [outcome](../../glossary.md#outcome) the core stores, the victor and why, is opaque to it.

## State

The match state is a fold over the [event log](../../glossary.md#event-log): only `apply` builds it ([ADR 3](../../architecture/adr/0003-episode-state-is-a-fold-over-an-append-only-event-log.md); [`state.ts`](../../../packages/modules/hunger-games/src/domain/state.ts)). It holds everything, hidden [stocks](glossary.md#stock) included, so only engine code reads it: the [phases](../../glossary.md#phase), the [ending](../../glossary.md#ending) check and the [briefings](glossary.md#briefing), never a prompt directly.

```mermaid
classDiagram
  direction LR
  class HungerGamesState {
    config
    day, phase
    order
    stocks, piles, traps
    sectors, muttations, camp
    orders, attackers, killers
    sky, over
  }
  class TributeState {
    alive, hex, slot
    hearts, food, items
    kills, damageDealt, death
  }
  class SectorState {
    status: open, closing, closed
    front
  }
  HungerGamesState --> "2..6" TributeState : tributes
  HungerGamesState --> "6" SectorState : sectors
```

| Field | Set by | Cleared or changed by |
| --- | --- | --- |
| `config` | `arena_opened` | never |
| `day`, `phase` | `phase_started` | the next `phase_started` |
| `tributes[t].hex`, `.slot` | `placed` | `moved` |
| `tributes[t].hearts` | `arena_opened` | `item_used`, `trap_triggered`, `struck`, `pod_used`, `drew`, `healed`, `hunger`, `damaged`, `died` (to 0), `revived` |
| `tributes[t].food` | `arena_opened` | `parachute_opened`, `item_used`, `pod_used`, `drew`, `hunger` |
| `tributes[t].items` | `arena_opened` (none) | `parachute_opened`, `item_used`, `trap_set`, `spyglass_used`, `item_given`, `item_dropped`, `pod_taken`, `items_dropped`, `drew` |
| `tributes[t].alive` | `arena_opened` | `died`, `revived` |
| `tributes[t].death` (when, how, by whom) | `death_cause` | `revived` |
| `tributes[t].kills` | `arena_opened` | `died` (its killer) |
| `tributes[t].damageDealt` | `arena_opened` | `strike` (a hit) |
| `stocks` | `stock_seeded` | `cornucopia_restocked`, `drew` (from a stock) |
| `piles` | `pile_added` | `item_dropped`, `pod_taken` (a dropped [item](glossary.md#item)), `items_dropped`, `drew` |
| `traps`, `ownTraps` | `trap_set` | `trap_sprung` (a setter crosses off only a trap it sprang itself) |
| `sectors` | open from the start | `hexes_closed`, `sector_closed` |
| `feastRestockDay` | `feast_announced` | `cornucopia_restocked` |
| `camp` | `camp_count` | the next `camp_count` |
| `muttations` | `muttations_stir` | `muttations_attack` (level), `muttations_leave` |
| `flags` (hearts at dawn, moved, trapped, spyglass, revealed) | a new [day](glossary.md#day)'s `phase_started` | `moved`, `trap_triggered`, `spyglass_used`, `revealed` |
| `orders` | `orders_submitted` | a new day's `phase_started` |
| `attackers`, `killers` | the [resolution](glossary.md#resolution)'s `phase_started` | `died` (an attack adds its killer) |
| `diedToday` | `died` | a new day's `phase_started`; `revived` |
| `lastDeathDay` | `died` | never |
| `sky` | `night_sky` | never |
| `over` (how it ended, the victor, why) | `game_over` | never |

## Events and who sees them

Every event carries its audience, chosen where it is emitted ([ADR 5](../../architecture/adr/0005-visibility-is-per-event-through-an-audience.md)). Where parts of one fact have different audiences, the fact is split: a strike and the hearts it left; a death and its cause; a dead tribute's [pile](glossary.md#pile) and what is in it; a parachute and what it did; a trap springing and whose it was; [spoils](glossary.md#spoils) and what they did for the killer. The spectator sees every event except the briefings and private reasoning; each tribute's view is what its prompt is built from, and nothing else reaches it. The audience also says whether an event [opens after the episode](../../glossary.md#opens-after-the-episode): once the match is over, every [contestant](../../glossary.md#contestant) may see it ([ADR 27](../../architecture/adr/0027-what-opens-after-an-episode.md)). Events are closed by default; the "After the match" column below lists the choice, why is in the [design](design.md#what-opens-after-the-match), and a test keeps the list and the code in step.

```mermaid
flowchart LR
  phase["A phase emits an event"] --> aud["with its audience:<br/>everyone, some tributes, one tribute, or the spectator only"]
  aud --> seat["Each tribute's view"]
  aud --> spec["The spectator view"]
  seat --> prompt["That tribute's prompt: its log, plus the latest briefing"]
  spec --> screen["The screen and the txt log"]
```

```mermaid
flowchart LR
  subgraph hidden ["Spectator only"]
    h1["arena_opened, stock_seeded, pile_added"]
    h2["cornucopia_restocked, camp_count"]
    h3["muttations_attack, gamemaker_note"]
    h4["trap_sprung, death_cause, items_dropped"]
  end
  subgraph own ["Its tribute"]
    o1["placed, sighting, orders_submitted"]
    o2["item_used, trap_set, spyglass_used, moved"]
    o3["trap_triggered, drew, scavenged_nothing, healed"]
    o4["hunger, damaged, gift_failed"]
    o5["struck, pod_used, parachute_opened"]
  end
  subgraph brief ["Its tribute, no spectator"]
    b1["talk_briefing, orders_briefing, loot_briefing"]
  end
  subgraph some ["Involved or watching"]
    s1["conversation, speech, revealed, whisper"]
    s2["strike, died, pile_fell, pod_taken, pod_declined"]
    s3["item_dropped, item_given"]
  end
  subgraph all ["Everyone"]
    a1["feast_held, sponsor_food, no_conversations"]
    a2["hexes_closed, sector_closed, feast_announced"]
    a3["muttations_stir, muttations_leave, night_sky"]
    a4["revived, game_over"]
  end
```

| Event | Seen by | What it says | After the match |
| --- | --- | --- | --- |
| `arena_opened` | spectator | The match's config: the fold and the screen need it; tributes must not see the stock contents | Never |
| `placed` | the tribute | Its starting hex and [slot](glossary.md#slot) | Opens |
| `stock_seeded` | spectator | One stock's items: the [Cornucopia](glossary.md#cornucopia)'s or a [landmark](glossary.md#landmark) hex's | Never |
| `pile_added` | spectator | [Pods](glossary.md#pod) put on a starting hex | Never |
| `cornucopia_restocked` | spectator | The [feast](glossary.md#feast)'s items | Never |
| `feast_held` | everyone | That the feast restocked the Cornucopia, and with how many pods | (public) |
| `sponsor_food` | everyone | Who got the parachute and why | (public) |
| `parachute_opened` | its tribute | What the parachute's [food](glossary.md#food) did for it: eaten, kept or lost | Opens |
| `sighting` | the tribute | What it saw, from where | Opens |
| `no_conversations` | everyone | Nobody is in [sight](glossary.md#sight) of anyone today | (public) |
| `conversation` | its members | Who is talking together | Opens |
| `floor_granted` | the [conversation](../../glossary.md#conversation)'s members | Whose turn it is (a shared [floor](../../glossary.md#floor) event) | Opens |
| `speech` | the speaker and its listeners | What was said out loud | Opens |
| `revealed` | the speaker and the listeners it was hidden from | A concealed speaker can now be seen | Opens |
| `whisper` | the speaker and the one it whispered to | What was whispered | Opens |
| `talk_briefing`, `orders_briefing`, `loot_briefing` | the tribute only | What it knows and may answer now | Never |
| `orders_submitted` | the tribute | Its [orders](glossary.md#orders), as carried out, and whether they were a fallback | Opens |
| `item_used`, `trap_set`, `spyglass_used` | the tribute | An item used | Opens |
| `item_given` | giver and receiver | A gift made | Opens |
| `gift_failed` | the giver | A gift that failed, and why | Opens |
| `item_dropped` | the tribute and whoever sees it | An item dropped on its hex | Opens |
| `moved` | the tribute | Where it went, and its new slot | Opens |
| `trap_sprung` | spectator | Which trap sprang on whom, and whose it was: during the match neither the victim nor the setter learns the other | Opens |
| `trap_triggered` | the victim | A trap sprang on it, and its hearts left | Opens |
| `strike` | attacker, target and witnesses; a strike that found nobody, the attacker only | One attack, in [strike order](glossary.md#strike-order): the weapon, how it went, and the damage | Opens |
| `struck` | the target | The hearts a hit left it with | Opens |
| `died` | the victim, its killer and witnesses | Who fell, where, and the killer of an attack | Opens |
| `death_cause` | spectator | How it died: the cause, the weapon, a trap's setter | Never |
| `pod_taken`, `pod_declined` | the death's audience | The spoils | Opens |
| `pod_used` | the killer | Spoils of food or medicine used at once: its food and hearts | Opens |
| `items_dropped` | spectator | What is in a dead tribute's pile | Never |
| `pile_fell` | the death's audience | A dead tribute's pile: how many pods | Opens |
| `drew`, `scavenged_nothing` | the tribute | What scavenging found | Opens |
| `healed` | the tribute | What resting healed | Opens |
| `camp_count` | spectator | Days in a row at one place | Never |
| `hunger`, `damaged` | the tribute | Food and hearts lost at [night](glossary.md#night) | Opens |
| `hexes_closed`, `sector_closed` | everyone | A [closure](glossary.md#closure) starts, spreads or completes | (public) |
| `feast_announced` | everyone | A feast tomorrow | (public) |
| `muttations_stir`, `muttations_leave` | everyone | [Muttations](glossary.md#muttation) come to or leave a place | (public) |
| `muttations_attack` | spectator | How hard they strike tonight | Never |
| `gamemaker_note` | spectator | Why the [Gamemaker](glossary.md#gamemaker) did what it did | Never |
| `night_sky` | everyone | Who died today | (public) |
| `revived` | everyone | The [tie rule](glossary.md#tie-rule)'s victor lives on | (public) |
| `game_over` | everyone | How the match ended (last alive, tie rule or the day [cap](../../glossary.md#cap), which aborts it), the victor and why | (public) |

The core's `reasoning` (scripted and human [seats](../../glossary.md#seat) only, ADR 23) goes to its seat alone, and every `aside` to the spectator alone: no tribute rereads its own asides. Neither ever opens.

## Requests

| Kind | Asked of | Answer | Checked against |
| --- | --- | --- | --- |
| `talk` | each conversation member on its turn | `speech` (empty is silence), `whisperTo` (a name or null), `aside` | `whisperTo` must name a member on its hex |
| `orders` | every living tribute, all at once | `move`, `action`, `itemUses`, `aside` | the briefing's legal orders: the [move](glossary.md#move) offered, an [action](glossary.md#action) it allows, each item once |
| `loot` | a tribute that just killed by attack | `choice`, `aside` | the briefing's loot options |

Every event an answer produces (`speech`, `whisper`, `orders_submitted`, `pod_taken`, `pod_declined`) carries the request id, so it joins to [telemetry](../../glossary.md#telemetry). Each answer shape is fixed for the match; today's legality is checked on top, and a rejected answer is repaired once with the reason, then falls back ([`requests.ts`](../../../packages/modules/hunger-games/src/domain/requests.ts)). Every request follows a briefing of its kind for the same tribute, and the [agent](../../glossary.md#agent) answers from that briefing.

## Invariants

The tests in [`packages/modules/hunger-games/test/`](../../../packages/modules/hunger-games/test/) check these:

- The state is the fold of the log, and the same seed with the same answers plays the same match.
- Every match ends with exactly one living victor, or is aborted at the day cap.
- A tribute that never answers validly gets repaired once, then the fallback, and the match still ends.
- Two seeds' whole txt logs are pinned as golden files: any change to the rules, the phases or scripted play shows as a diff.
- No tribute's view holds another tribute's briefing, [sighting](glossary.md#sighting), orders or own-only events; a [whisper](glossary.md#whisper) only reaches its two tributes; the spectator-only events reach no tribute.
- Field by field, with hearts in sight off: no tribute's view holds another tribute's hearts or food, a trap's setter, or what is inside a pile.
- No two living tributes share a slot on a hex between phases.
- Every rule ID the code cites exists, and every rule is cited by the code that carries it out.
