# Werewolf: game design

What Werewolf is in Imitation Games, how a [match](../../glossary.md#match) runs, and why its rules are as they are. The rule texts themselves, with their IDs (WW1-…), live in code and are the reference: [`ruleset.ts`](../../../packages/modules/werewolf/src/domain/ruleset.ts) holds every rule and every rule switch; the [players](../../glossary.md#player) read them through [`rules-text.ts`](../../../packages/modules/werewolf/src/rules-text.ts). This document never restates a rule's wording; it explains it. The [caps](../../glossary.md#cap) and the default [role](glossary.md#role) mix are in [`config.ts`](../../../packages/modules/werewolf/src/domain/config.ts).

The [ruleset version](../../glossary.md#ruleset-version) is **`werewolf-v3`**. It adds what [opens after the episode](../../glossary.md#opens-after-the-episode) ([ADR 27](../../architecture/adr/0027-what-opens-after-an-episode.md)) to the rules of `werewolf-v1`; play is unchanged.

## Roles and teams

| Role | [Team](../../glossary.md#team) | At night | The [seer](glossary.md#seer) sees | In the [default mix](glossary.md#default-mix) |
| --- | --- | --- | --- | --- |
| [Wolf](glossary.md#wolf) | [Wolves](glossary.md#wolves) | Meets the other wolves, then picks the [kill](glossary.md#kill) | A wolf | Yes |
| Seer | [Village](glossary.md#village) | Checks one living player it hasn't checked | Not a wolf | Yes |
| [Doctor](glossary.md#doctor) | Village | Protects one living player, itself included, not last night's choice | Not a wolf | Yes |
| [Villager](glossary.md#villager) | Village | Nothing | Not a wolf | Yes |
| [Jester](glossary.md#jester) | Jester, alone | Nothing; on the first night only, tells the audience its plan | Not a wolf | No: a config asks for one, and it replaces a villager |

Roles are dealt by the seeded RNG; a config can pin roles to [contestants](../../glossary.md#contestant) or to [seats](../../glossary.md#seat). Each seat learns its own role, and the wolves learn who the pack is.

## The game loop

A match is [rounds](../../glossary.md#round) of night, [dawn](glossary.md#dawn), [day discussion](glossary.md#day-discussion) and [vote](glossary.md#vote), with [last words](glossary.md#last-words) only after an [exile](glossary.md#exile). It starts at night. The [phase](../../glossary.md#phase) order is `nextPhase` in [`rules.ts`](../../../packages/modules/werewolf/src/domain/rules.ts); the engine runs whatever phase it names ([ADR 4](../../architecture/adr/0004-phases-are-async-functions.md), [ADR 9](../../architecture/adr/0009-the-engine-runs-episodes-and-knows-no-winners.md)).

```mermaid
flowchart TD
  start(["Match starts"]) --> setup["Setup: deal roles from the seed, honouring pins.<br/>Each seat learns its role; the wolves learn the pack"]
  setup --> night
  subgraph round ["Round n"]
    night["Night"] --> dawn["Dawn"]
    dawn --> day["Day discussion"]
    day --> vote["Vote"]
    vote -->|"someone was exiled"| last["Last words"]
  end
  vote -->|"no exile"| next(["Round n + 1: night"])
  last --> next
```

**The [ending](../../glossary.md#ending) check runs after every [event](../../glossary.md#event)**, so a death ends the match the [moment](../../glossary.md#moment) it happens, in whatever phase: the rest of that phase never runs. An exile that ends the match has no last words.

```mermaid
flowchart TD
  event(["Any event"]) --> jester{"Was the jester exiled?"}
  jester -->|"yes"| jwin["The jester wins alone"]
  jester -->|"no"| none{"Are no wolves alive?"}
  none -->|"yes"| vwin["The village wins"]
  none -->|"no"| parity{"Living wolves at least as many as everyone else alive?"}
  parity -->|"yes"| wwin["The wolves win"]
  parity -->|"no"| on(["Play goes on"])
  jwin --> reveal["Every role is revealed"]
  vwin --> reveal
  wwin --> reveal
```

A living jester counts among "everyone else" for the wolves' [parity](glossary.md#parity) but doesn't share the village's win. There is no round limit in the rules; the runner's [safety limit](../../glossary.md#safety-limit) (ADR 9) aborts a match that runs past it, which a correct match never does.

### The night and dawn

```mermaid
flowchart TD
  start(["Night"]) --> first{"Round 1, with a living jester?"}
  first -->|"yes"| plan["Jester's plan: tells the audience how it will play.<br/>Only the jester and the audience see it"]
  first -->|"no"| pack
  plan --> pack{"More than one living wolf?"}
  pack -->|"yes"| meeting["Wolf meeting<br/>(see the conversation loops)"]
  pack -->|"no"| kill
  meeting --> kill["Kill: every living wolf picks a living non-wolf, all at once.<br/>The most-picked target is chosen; a tie is broken by the seeded lot"]
  kill --> seer{"Seer alive, with someone left unchecked?"}
  seer -->|"yes"| check["Seer checks one player and learns at once: wolf or not a wolf"]
  seer -->|"no"| doctor
  check --> doctor{"Doctor alive?"}
  doctor -->|"yes"| protect["Doctor protects a living player, not last night's choice"]
  doctor -->|"no"| dawn
  protect --> dawn{"Dawn: was the chosen target protected?"}
  dawn -->|"yes"| saved["Nobody died. Only the audience learns of the save;<br/>the doctor isn't told it mattered"]
  dawn -->|"no"| death["The target dies. Everyone learns its team, never its role"]
```

[Night actions](glossary.md#night-action) are asked one role at a time in this order, so the seer's check and the doctor's choice come after the wolves have chosen, but the kill only takes effect at dawn.

### The vote

```mermaid
flowchart TD
  start(["Vote"]) --> ballot["Secret ballot: every living seat votes at once,<br/>for another living player or for nobody, with a sentence"]
  ballot --> reveal["Every vote and its sentence is revealed to everyone, in seat order"]
  reveal --> tally{"Plurality, with nobody counted like a candidate"}
  tally -->|"one player has the most votes"| exile["That player is exiled; everyone learns its team"]
  tally -->|"nobody has the most, or the top is tied"| noexile(["No exile: next night"])
  exile --> words(["Last words, unless the ending check ended the match"])
```

**Last words** are the exiled player's alone, said to everyone. Night victims die in silence.

## The conversation loops

There are two [conversations](../../glossary.md#conversation), each with its own [floor policy](../../glossary.md#floor-policy) ([ADR 12](../../architecture/adr/0012-turn-taking-is-a-floor-policy-per-conversation.md)), declared in the [module](../../glossary.md#module)'s `floorRules` and not switchable.

### The day discussion: bidding

A fixed number of [bidding rounds](glossary.md#bidding-round) (`caps.discussionRounds`), with exactly one speaker per round ([ADR 14](../../architecture/adr/0014-bids-use-a-shared-scale-and-every-raised-hand-carries-one.md)). The code is [`day-discussion.ts`](../../../packages/modules/werewolf/src/phases/day-discussion.ts); the [floor](../../glossary.md#floor) decision is `decideBidFloor` in [`packages/mechanics/src/floor.ts`](../../../packages/mechanics/src/floor.ts).

```mermaid
flowchart TD
  start(["Day discussion"]) --> bid["Every living seat except the last speaker bids, all at once:<br/>a bid on the shared 0–7 scale, a reason, and whether it would like a confessional.<br/>Each bid is seen only by its bidder"]
  bid --> floor["The floor goes to the highest bid; a tie is broken by the seeded lot.<br/>Priority modifiers are off. Only the audience sees who was given the floor"]
  floor --> asked{"Did the speaker ask for a confessional?"}
  asked -->|"no"| speech
  asked -->|"yes"| granted{"Do the confessional rules grant it?"}
  granted -->|"no"| speech
  granted -->|"yes"| conf["Confessional: the speaker talks to the audience.<br/>Only the speaker and the audience see it"]
  conf --> speech["Speech: the text is said to everyone.<br/>Its form (intent, accusing, mentions, claimed role) stays with the speaker"]
  speech --> more{"Bidding rounds left?"}
  more -->|"yes"| bid
  more -->|"no"| done(["Vote"])
```

Someone always speaks: even if every [bid](../../glossary.md#bid) is 0, the lot picks a speaker. Sitting out the round after speaking is an eligibility rule, not a [priority modifier](../../glossary.md#priority-modifier), so a seat can speak every other round.

### The wolf meeting: round-robin

Only when more than one wolf is alive. Each living wolf sends `caps.wolfMessagesPerWolf` messages, taking turns in seat order. The code is in [`night.ts`](../../../packages/modules/werewolf/src/phases/night.ts).

```mermaid
flowchart TD
  start(["Wolf meeting"]) --> turns["Turns = messages per wolf × living wolves"]
  turns --> speak["Turn t: the living wolf at position t mod (living wolves), in seat order,<br/>sends one message. Only the wolves and the audience see it"]
  speak --> more{"Turns left?"}
  more -->|"yes"| speak
  more -->|"no"| kill(["Kill picks"])
```

The meeting decides nothing by itself: the kill is the wolves' separate, simultaneous picks.

## Why the rules are as they are

**The base game:** eight seats; the parity win and the ending check after every death; no round limit; night first; the floor by bids with no priority modifiers; a secret ballot with a public reveal; last words for the exiled only; every role revealed at the end.

The first all-Haiku test matches went to the wolves five times out of six, and the village exiled its own claimed seer every time the seer claimed on day 1. Freeze-and-replay test001 showed those exiles were a forced choice. These rules followed:

- **A doctor.** A protected victim survives; dawn says only that nobody died. The default mix is 2 wolves, seer, doctor and 4 villagers; the doctor acts last at night; protecting is mandatory.
- **The team is revealed on death,** never the role: a player revealed as village could have been a villager, the seer or the doctor. An exile tells the village whether it hit a wolf.
- **A [vote for nobody](glossary.md#vote-for-nobody).** With it allowed, votes for the claimed seer fell from 67% to 8% in test001. "Nobody" counts like a candidate, so if it has the most votes, or the top count is shared, nobody is exiled.
- **Nobody speaks twice in a row.**
- **An optional jester.** An exiled jester wins alone and ends the match at once; a jester killed at night has lost, and its team is revealed as "jester". It has no night action; it counts as a non-wolf for the wolves' parity but doesn't share the village's win; its win is checked before any other ending; it may claim any role. It makes our numbers comparable with the 2026 *Triadic Werewolf* study.
- **The jester's first-night plan.** That moment and the [wolf meeting](glossary.md#wolf-meeting) are the audience's reveal: the match shows no cast or role list. The jester reads its plan back in later turns. It is its own [request](../../glossary.md#request) and event, neither an aside nor a night action.

## What opens after the match

Once the match is over, a [contestant](../../glossary.md#contestant)'s record shows what its seat saw, plus every event that [opens after the episode](../../glossary.md#opens-after-the-episode) ([ADR 27](../../architecture/adr/0027-what-opens-after-an-episode.md)). Werewolf opens its private moves, the deal and the night, because they only mattered while the game was being played, and they are what a player most needs to learn from it: who the wolves were, what they planned, who the seer checked, whom the doctor saved. What a seat said only to the audience (confessionals, asides) or only to the developers and analysts (bids, speech [forms](../../glossary.md#form)) never opens. The list, event by event, is the "After the match" column in the [domain model](domain-model.md#events-and-who-sees-them). Rule WW1-END-6 tells the players; the labels of the opened fields say "during the match", and the others keep "never".

A seat reads an event it saw during play in the same words as in its prompts. One it only sees after the match names every player and never says "you", even when it is about that seat (the doctor reads that "Ghost's [protection](glossary.md#protection) saved Lupin"). The record ends with the [role reveal](glossary.md#role-reveal), the ending, and a result line saying whether the seat won.

## Confessionals

A [confessional](../../glossary.md#confessional) is a seat's private word to the audience about its strategy (glossary; the cross-cutting rules are in ADR 23). Where it sits in the day discussion is in the conversation loop above. In Werewolf:

- **Only in the day discussion, right before the seat's [speech](glossary.md#speech).** Not in the wolf meeting, the vote or last words.
- **A seat asks with its bid.** The bid asks it as a question ("would you like a confessional? … If you're unsure, say true") and says what confessionals are for: when what you say in public can't be the whole truth. Asked only to "set true to ask", no model ever asked; asked this way, the wolf, the jester and the doctor did.
- **The game decides, not the model.** A seat that asked is granted a confessional when its public talk can't be fully honest. The first rule that holds is recorded as the reason ([`confessional-rules.ts`](../../../packages/modules/werewolf/src/domain/confessional-rules.ts)):
  - *wolf*: the seat is a wolf;
  - *jester*: the seat is the jester;
  - *hidden seer*: the seer holds a check it hasn't announced;
  - *hidden doctor*: the doctor hasn't claimed doctor in public;
  - *false claim*: the seat has publicly claimed a role it doesn't have.

  A plain villager with [nothing to hide](glossary.md#nothing-to-hide) is refused, and goes straight to its speech.
- **At most one per team per day:** one for the village, one for the wolves, one for the jester.
- **Human seats are never offered one.**
- **The request says** it is private, that the other players can't hear it, that it may not be granted, and not to mention bids, which the audience never sees. It never says reasoning or thinking.

Rule WW1-DAY-5 is the players' version.

## When a seat can't answer

The runner repairs an invalid answer once, then takes the request's fallback (ADR 8). Anything spoken has a length limit, handled so that few words are lost to a fallback:

- **The first request never states the limit,** because a stated limit reads as a target. Before this rule, speeches ran a median of 123 words and 19 of 257 went over.
- **A player that ran over is told the limit, in words,** when it is asked again.
- **If the second answer is still too long, it is cut** at its last full sentence and used.

A fallback picks the most neutral answer the rules allow:

- **A vote** becomes a vote for nobody, so a failed call can never exile anyone.
- **A night action** still takes a random target from its options, because the rules require one: the wolves' kill can't be skipped, and the seer and the doctor must pick.
- **A bid** becomes the lowest bid; **a speech, a wolf message, last words or the [jester's plan](glossary.md#jesters-plan)** becomes "…".
- **A confessional** that can't be answered is skipped.

## What analytics can ask

- Saves per doctor (`doctor_protect` with `kill_prevented`), and how the village uses [team reveals](glossary.md#team-reveal).
- No-exile votes per player and round.
- The jester's exile rate, its day, and the votes it drew (the Triadic Werewolf comparison); what a jester said it would do against what it did (`jester_plan`).
- Confessionals: who asked, who was granted and why (`confessional.reason`), and what a seat told the audience against what it then said in public.

## Open

- **Balance.** Scripted play says little: wolves win 69% of 1,000 scripted matches with the default mix; with a jester, wolves 46%, jester 33%, village 21%. Real-model matches will tell.
- **Players who never win a bid** can go unheard all day. A longer discussion, an opening round or a silence boost (ADR 13) remain options.
- **Priority modifiers** are switched off; any to try are variants (ADR 13).
