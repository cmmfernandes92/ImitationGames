# Hunger Games glossary

The Hunger Games' own vocabulary. Terms every [module](../../glossary.md#module) shares ([seat](../../glossary.md#seat), [episode](../../glossary.md#episode), [phase](../../glossary.md#phase), [round](../../glossary.md#round), [request](../../glossary.md#request), [conversation](../../glossary.md#conversation), [aside](../../glossary.md#action)…) are in the [system glossary](../../glossary.md). How a [match](../../glossary.md#match) runs is in the [Hunger Games design](design.md); the structure is in the [Hunger Games domain model](domain-model.md).

## Tributes

### Tribute

A [seat](../../glossary.md#seat) in a Hunger Games [match](../../glossary.md#match): one [orb](../../glossary.md#orb) in the [arena](#arena). It has [hearts](#hearts), [food](#food), a few [items](#item), a [hex](#hex) and a [slot](#slot) on it. The last tribute alive is the [victor](#victor).

### Hearts

A [tribute](#tribute)'s life, up to a set maximum; at 0 it dies.

### Food

What keeps a [tribute](#tribute) from starving. Every [night](#night) costs some; a tribute out of food loses a [heart](#hearts) instead, and resting heals nothing.

### Item

What a [tribute](#tribute) carries in one of its [slots](#slot): [food](#food), medicine, knife, spear, bow, armour, trap or spyglass. Every item starts inside a [pod](#pod).

### Kills

How many [tributes](#tribute) a tribute has killed by attack. The [tie rule](#tie-rule) looks at it first.

### Victor

The last [tribute](#tribute) alive: the [match](../../glossary.md#match)'s [outcome](../../glossary.md#outcome).

### Tie rule

How a [victor](#victor) is picked when everyone left dies in the same step, starting from the most [kills](#kills); the victor lives on (HG1-END-2).

## The arena

### Arena

The board: 37 [hexes](#hex) in three [rings](#ring) [round](../../glossary.md#round) the [Cornucopia](#cornucopia), split into six [sectors](#sector).

### Hex

One cell of the [arena](#arena). It has a [terrain](#terrain), a [ring](#ring), a [sector](#sector) (none for the [Cornucopia](#cornucopia)), seven [slots](#slot) and six corners. Its key `q,r` is an axial coordinate, kept for engine use and for telling hexes apart; [players](../../glossary.md#player) are told places by name.

### Ring

How many steps a [hex](#hex) is from the [Cornucopia](#cornucopia): 1 (by the Cornucopia), 2 (the middle ring) or 3 (the [outer ring](#outer-ring)).

### Sector

One of six wedges of the [arena](#arena), named by what it is: the forest, the mountains, the lagoon, the jungle, the ruins and the pond. Each holds one [hex](#hex) by the [Cornucopia](#cornucopia), two middle hexes and its [outer ring](#outer-ring). Its compass id (N, NE, SE, S, SW, NW) is for engine use and [move](#move) ids only.

### Outer ring

A [sector](#sector)'s three [hexes](#hex) at [ring](#ring) 3: the sector's [landmark](#landmark). They carry the sector's [terrain](#terrain) and each keeps its own [stock](#stock). Every other hex outside the [Cornucopia](#cornucopia) is plains.

### Landmark

A [sector](#sector)'s [outer ring](#outer-ring), as the engine calls it: its [hexes](#hex) share the sector's [terrain](#terrain), each keeps a [stock](#stock), and the whole landmark counts as one place for [camping](#camper). It has no name of its own ("the forest's outer ring").

### Terrain

What a [hex](#hex) is: plains, forest, rocks, ruin or water, or the [Cornucopia](#cornucopia). It decides how far a [tribute](#tribute) there can see, whether it can [hide](#hide), and whether it is concealed.

### Cornucopia

The centre [hex](#hex). It belongs to no [sector](#sector), never [closes](#closure), and keeps the richest [stock](#stock).

### Slot

Where on its [hex](#hex) a [tribute](#tribute) stands: the centre (0) or one of six [ring](#ring) slots (1–6), each facing a neighbouring hex. The engine records it on every placement and [move](#move); the screen stands the [orb](../../glossary.md#orb) there. The six corners between slots never hold a tribute; the screen places [pods](#pod) in them.

### Sight

How far a [tribute](#tribute) sees, in steps, from its [terrain](#terrain). Tributes in forest are seen only from the same [hex](#hex), unless they speak.

## Loot

### Pod

A closed container holding one [item](#item). What lies on a [hex](#hex) is known as a number of pods; what is inside them is not.

### Stock

The hidden [pods](#pod) kept on a [hex](#hex) that has one: the [Cornucopia](#cornucopia)'s, and each [outer ring](#outer-ring) hex's own. How many each holds is public.

### Pile

[Pods](#pod) lying on the ground of a [hex](#hex): a starting hex's minor [item](#item) and [food](#food), dropped items, a dead [tribute](#tribute)'s items. Known only on hexes in [sight](#sight).

### Spoils

The one [item](#item) a killer takes from its victim at once, by choice (the loot [request](../../glossary.md#request)). The rest falls as a [pile](#pile).

### Sponsor parachute

One [food](#food) [pod](#pod) sent each [morning](#morning) to the [tribute](#tribute) who made the first kill the [day](#day) before, or else to one of the day's attackers, picked at random.

### Feast

A [Gamemaker](#gamemaker) [event](../../glossary.md#event): the [Cornucopia](#cornucopia) restocks the next [morning](#morning), and everyone is told how many [pods](#pod) it got.

## A day

### Day

One [round](../../glossary.md#round): [morning](#morning), [talk](#talk) (not on day 1), [orders](#orders), [resolution](#resolution), [night](#night).

### Morning

The [phase](../../glossary.md#phase) that opens a [day](#day): a [feast](#feast) restock if one was announced, the [sponsor parachute](#sponsor-parachute), and every [tribute](#tribute)'s morning [sighting](#sighting).

### Sighting

What one [tribute](#tribute) sees at a [moment](../../glossary.md#moment): the tributes and [piles](#pile) in its [sight](#sight). Each tribute gets one every [morning](#morning), and one at dusk if it used a spyglass.

### Talk

The [phase](../../glossary.md#phase) in which every group of [tributes](#tribute) in [sight](#sight) of one another holds one [conversation](../../glossary.md#conversation), a fixed number of messages each, in an order drawn at random for each [round](../../glossary.md#round); nobody speaks twice in a row.

### Whisper

A message to one [tribute](#tribute) on the same [hex](#hex) in the same [conversation](../../glossary.md#conversation). Nobody else learns during the [match](../../glossary.md#match) that it happened; it [opens after the episode](../../glossary.md#opens-after-the-episode).

### Orders

The [phase](../../glossary.md#phase), secret during the [match](../../glossary.md#match) and simultaneous, in which every living [tribute](#tribute) gives one [move](#move), one [action](#action) and any free [item](#item) uses.

### Move

Where a [tribute](#tribute) goes: stay, or one step to a neighbouring [hex](#hex). On [day](#day) 1 the moves are Rush, Grab and the gong [sprint](#sprint).

### Action

What a [tribute](#tribute) does where it ends the [day](#day): [scavenge](#scavenge), attack one named tribute, [hide](#hide), rest, or nothing (a [sprint](#sprint) only).

### Scavenge

Open one random [pod](#pod) where the [tribute](#tribute) ends the [day](#day), from that [hex](#hex)'s [pile](#pile) and [stock](#stock) as one pool.

### Hide

An [action](#action) on forest, rocks or ruin: no attack can damage the [tribute](#tribute) that [day](#day).

### Sprint

A [move](#move) of a few [hexes](#hex) with no [action](#action): outward on [day](#day) 1 (the gong), or toward the [Cornucopia](#cornucopia) from a [closed hex](#closed-hex) or one that closes tonight (the escape sprint).

### Briefing

What a [tribute](#tribute) knows when it is asked something, and what it may answer: its status, what it sees, the public news and its legal options. The engine works it out from the whole state and records it as an [event](../../glossary.md#event) only that tribute sees, so the prompt and the scripted [agent](../../glossary.md#agent) read the same facts.

### Resolution

The [phase](../../glossary.md#phase) that carries out every order, in a fixed order: [item](#item) uses, all [moves](#move) at once, traps, attacks in [strike order](#strike-order), scavenging, resting.

### Strike order

The order attacks land in, one at a time, bows first (HG1-RES-5). A [tribute](#tribute) that dies before its turn deals no damage.

### Night

The [phase](../../glossary.md#phase) that closes a [day](#day): hunger, the [Gamemaker](#gamemaker), then the [night sky](#night-sky).

### Night sky

The faces of everyone who died that [day](#day), shown to all, with nothing about where, how or by whom.

## The Gamemaker

### Gamemaker

The engine's own hand at [night](#night): it keeps the game moving when nobody dies, by [closures](#closure), [feasts](#feast) and [muttations](#muttation).

### Closure

A [sector](#sector) closing, from its [outer ring](#outer-ring) inward, one [ring](#ring) a [night](#night), with no warning. It leans toward the sector of the [tribute](#tribute) furthest from all others. All six are closed by a set night.

### Closed hex

A [hex](#hex) a [closure](#closure) has reached. Every [night](#night) a [tribute](#tribute) on one loses [hearts](#hearts).

### Sudden death

From the [night](#night) every [sector](#sector) is closed, every [tribute](#tribute) loses [hearts](#hearts) each night.

### Camper

A [tribute](#tribute) that has ended a set number of days in a row at the same place: one [landmark](#landmark), the [Cornucopia](#cornucopia), or one plains [hex](#hex).

### Muttation

Creatures the [Gamemaker](#gamemaker) sends to a place with a [camper](#camper). Announced the [night](#night) they stir; from the next night they strike everyone who ended the [day](#day) there, harder each night, until no camper stays.

## Presentation

### Gamemakers' room

The second 3D [place](../../glossary.md#place) of a Hunger Games [match](../../glossary.md#match): a stone hall holding a hexagonal tabletop model of the [arena](#arena), [tribute](#tribute) miniatures and the [Gamemaker](#gamemaker)'s [closure](#closure) and [muttation](#muttation) controls.

### Tribute tag

The in-scene sprite drawn above a [tribute](#tribute)'s [orb](../../glossary.md#orb) in place of a [nameplate](../../glossary.md#nameplate): its name with its accent diamond when the orb is small on screen (and always over tabletop miniatures), plus a brief [hearts](#hearts) bar whenever it takes damage or heals.

### Tribute card

One [tribute](#tribute)'s standing overlay panel in the Hunger Games HUD: its photographed [orb](../../glossary.md#orb) portrait, name, [kills](#kills), [hearts](#hearts), [food](#food) and [item](#item) [slots](#slot), updated in step with each [beat](../../glossary.md#beat).

### Minimap

The square parchment map in the corner of the Hunger Games [arena](#arena), showing all 37 [hexes](#hex), the [Cornucopia](#cornucopia) and the camera's position and view wedge; hidden in [cinematic beats](../../glossary.md#cinematic-beat) and in the [Gamemakers' room](#gamemakers-room).

### Tracker jacker

The winged swarm the 3D [arena](#arena) draws for [muttations](#muttation): gathering round targeted [tributes](#tribute) when they stir and stinging them at [night](#night).

### Closure fog

The raymarched volumetric wall of fog that advances inward across each closing [sector](#sector) [ring](#ring) by ring at [night](#night), ageing each night a [hex](#hex) stays [closed](#closed-hex).
