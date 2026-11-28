# Werewolf glossary

Werewolf's own vocabulary. Terms every [module](../../glossary.md#module) shares ([seat](../../glossary.md#seat), [episode](../../glossary.md#episode), [phase](../../glossary.md#phase), [request](../../glossary.md#request), [bid](../../glossary.md#bid), [confessional](../../glossary.md#confessional)…) are in the [system glossary](../../glossary.md). How a [match](../../glossary.md#match) runs is in the [Werewolf design](design.md); the structure is in the [Werewolf domain model](domain-model.md).

## Roles and teams

### Role

What a [seat](../../glossary.md#seat) is dealt at setup: [wolf](#wolf), [seer](#seer), [doctor](#doctor), [jester](#jester) or [villager](#villager). It decides the seat's [team](../../glossary.md#team) and [abilities](../../glossary.md#ability), and is never revealed until the [match](../../glossary.md#match) ends.

### Village

The [team](../../glossary.md#team) of the [seer](#seer), the [doctor](#doctor) and the [villagers](#villager). It wins when no [wolves](#wolves) are alive.

### Wolves

The [team](../../glossary.md#team) of the wolves. It wins when the living wolves are at least as many as everyone else alive.

### Wolf

A [role](#role) on the [wolves](#wolves)' [team](../../glossary.md#team). Wolves know each other, meet at night and pick the [kill](#kill).

### Wolf pack

The [wolves](#wolves) of a [match](../../glossary.md#match), as each [wolf](#wolf) learns them at setup.

### Seer

A [village](#village) [role](#role) that checks one living [player](../../glossary.md#player) each night and learns at once whether that player is a [wolf](#wolf).

### Doctor

A [village](#village) [role](#role) that protects one living [player](../../glossary.md#player) each night, itself included, but not the same player two nights running.

### Villager

A [village](#village) [role](#role) with no [ability](../../glossary.md#ability).

### Jester

An optional [role](#role), alone on its own [team](../../glossary.md#team). It wins alone if it is exiled; killed at night, it has lost. The [seer](#seer) sees it as not a [wolf](#wolf).

### Default mix

The [roles](#role) dealt when a config names none: 2 [wolves](#wolves), a [seer](#seer), a [doctor](#doctor) and 4 [villagers](#villager). A [jester](#jester) replaces a villager.

## The night

### Night action

An [action](../../glossary.md#action) that uses a [seat](../../glossary.md#seat)'s [ability](../../glossary.md#ability) at night: the [wolves](#wolves)' [kill](#kill), the [seer](#seer)'s check, the [doctor](#doctor)'s [protection](#protection). Its effect on who lives comes at [dawn](#dawn); what it reveals, such as the seer's result, comes at once. The [wolf meeting](#wolf-meeting)'s messages are a [conversation](../../glossary.md#conversation), not night actions.

### Jester's plan

On the first night of a [match](../../glossary.md#match) with a [jester](#jester), before the [wolf meeting](#wolf-meeting), the jester tells the audience how it plans to play. Only the jester and the spectator see it. It isn't a [night action](#night-action): it uses no [ability](../../glossary.md#ability) and changes nothing in play.

### Wolf meeting

The [wolves](#wolves)' [conversation](../../glossary.md#conversation) at night, before the [kill](#kill): round-robin turns, seen only by the wolves and the spectator. Held only when more than one [wolf](#wolf) is alive.

### Kill

The [wolves](#wolves)' [night action](#night-action). Every living [wolf](#wolf) picks a living non-wolf at once (a **wolf pick**); the most-picked target is the **wolf choice**, with a tie broken by lot.

### Pending kill

The [wolf choice](#kill), waiting for [dawn](#dawn).

### Check

The [seer](#seer)'s [night action](#night-action): one living [player](../../glossary.md#player) it hasn't checked yet. Its **result** ([wolf](#wolf) or not a wolf) comes at once, seen only by the seer and the spectator.

### Protection

The [doctor](#doctor)'s [night action](#night-action). A protected target of the [kill](#kill) survives.

### Save

A [kill](#kill) that a [protection](#protection) stopped. Only the spectator learns of it; [dawn](#dawn) tells everyone only that nobody died.

### Dawn

The [phase](../../glossary.md#phase) where the night's [kill](#kill) takes effect, or doesn't.

## The day

### Day discussion

The day's [conversation](../../glossary.md#conversation): [bidding rounds](#bidding-round) with one speaker each, given the [floor](../../glossary.md#floor) by [bids](../../glossary.md#bid).

### Bidding round

One turn of the [day discussion](#day-discussion): every living [seat](../../glossary.md#seat) except the last speaker [bids](../../glossary.md#bid) at once, and the highest bid speaks.

### Speech

What the speaker says in a [bidding round](#bidding-round): its text, heard by everyone, and its **speech form**, kept by the speaker: intent, accusing, mentions and claimed [role](#role).

### Claim

A [role](#role) a [seat](../../glossary.md#seat) says in a [speech](#speech) that it has. A claim may be false.

## The vote

### Vote

The day's secret ballot: every living [seat](../../glossary.md#seat) votes at once for another living [player](../../glossary.md#player) or for nobody, with a sentence. Every vote is then revealed.

### Vote for nobody

A [vote](#vote) for no [exile](#exile), offered in every vote as the option `nobody`. It counts like a candidate: if it has the most votes, or the top count is shared, nobody is exiled.

### Exile

The [vote](#vote)'s result when one [player](../../glossary.md#player) has the most votes: that player dies, and everyone learns its [team](../../glossary.md#team).

### Last words

The exiled [player](../../glossary.md#player)'s final [speech](#speech), heard by everyone. Night victims have none.

## Endings

### Parity

The [wolves](#wolves)' win: the living wolves are at least as many as everyone else alive. A living [jester](#jester) counts among everyone else.

### Team reveal

What a death tells everyone: the dead [player](../../glossary.md#player)'s [team](../../glossary.md#team), never its [role](#role). A player revealed as [village](#village) could have been a [villager](#villager), the [seer](#seer) or the [doctor](#doctor).

### Role reveal

Every [seat](../../glossary.md#seat)'s [role](#role), shown to everyone once the [match](../../glossary.md#match) has ended.

## Confessionals

### Granting rule

A condition under which a [seat](../../glossary.md#seat) that asked for a [confessional](../../glossary.md#confessional) is granted one, because its public talk can't be fully honest. The first that holds is recorded as the **reason**: *[wolf](#wolf)*, *[jester](#jester)*, *hidden [seer](#seer)* (the seer holds a check made since its last public seer claim), *hidden [doctor](#doctor)* (the doctor has never claimed doctor) or *false claim* (the seat has claimed a [role](#role) it doesn't have).

### Nothing to hide

Why a [seat](../../glossary.md#seat) that asked is refused a [confessional](../../glossary.md#confessional) when no [granting rule](#granting-rule) holds, as for a plain [villager](#villager). The other refusal is that its [team](../../glossary.md#team) already had one that day.
