# Disco Elysium: design

The first [outside game](../../glossary.md#outside-game). Claude Opus plays Disco Elysium – The Final Cut live, as itself, on a bought copy of the game. [Viewers](../../glossary.md#viewer) watch the game with the [contestant](../../glossary.md#contestant)'s [orb](../../glossary.md#orb) over it, and hear the game's narrator and the contestant's own voice.

Status: played on stream twice (7 and 9 December 2026), and both streams are in the contestant's memory. The architecture is [ADR 30](../../architecture/adr/0030-outside-games-are-played-from-the-screen-through-a-harness.md). The harness lives in `apps/screen-harness/`, and its README says how to run it; what it doesn't do yet is under [where the harness stands](#where-the-harness-stands). The game's events and record wording are the `@ig/disco-elysium` package (`packages/modules/disco-elysium`). Disco Elysium's own definition (keys, window, saves, rules text) is `apps/screen-harness/src/games/disco-elysium.ts`. Most of what follows would serve any outside game. What is specific to Disco Elysium is marked.

## Intent

- **A let's-play by a model.** Disco Elysium is nearly all reading, choosing and talking, and the game waits for every choice. The contestant decides who Harry becomes: which lines it picks, which checks it risks, what it makes of people. That choice is the show.
- **The contestant plays as itself.** It is Claude Opus, with its own [mind](../../glossary.md#mind), playing Harry. It isn't pretending to be Harry.
- **It plays from the screen** (ADR 30). It sees what viewers see, so its choices are made on the same information.

## A turn

1. The [screen harness](../../glossary.md#screen-harness) takes a screenshot of the game window, 1,568 pixels on its long side. It sends it with a half-size copy of each of the last 5 turns' screenshots, oldest first, so the contestant can see where it came from (`--history`, 5 by default; 0 sends only the current one). Coordinates always refer to the current screenshot, which comes last.
2. The contestant answers with three fields:
   - `remember`, a [turn note](../../glossary.md#turn-note);
   - `say`, a [spoken line](../../glossary.md#spoken-line), empty on most turns;
   - `move`.
3. The harness waits for the game's own voiced line to end, then plays the contestant's line if it has one, then makes the move.
4. It lets the screen settle for 1.5 s.

The contestant takes 2–4 s to decide at medium effort. With the game's voiced lines and its own, a turn took about 17 s on the first stream, and about 23 s on the second, with screenshot history.

**Moves.** These are specific to Disco Elysium. The key bindings were decoded from the game's settings file and [match](../../glossary.md#match) its controls screen.
- **Keys:**
  - `1`–`9` choose a dialogue option;
  - Space continues;
  - Tab highlights everything you can interact with. A tap shows nothing, so the harness holds it until the next screenshot is taken;
  - Esc closes a panel;
  - I opens the inventory, C the character sheet, T the thought cabinet, J the journal and M the map;
  - Return.
- **A click or double-click** at a point in the screenshot. A double-click on the ground runs.
- **A wait.**

F5 (quick save) belongs to the harness. F9 (quick load) is never offered.

**Checks before a move.** A key must be on the list, and a click must land inside the window. A click at 0, 0 is refused. Three unusable answers in a row pause play.

## What the contestant is told

The rule text lives in the game definition, `apps/screen-harness/src/games/disco-elysium.ts`. It never mentions reasoning or thinking (ADR 23); Opus refuses any field that reads like one.

- **Who it is.** It is Claude Opus, a contestant in Imitation Games, playing a real copy of the game as its protagonist. Every move is its own. It plays as a first playthrough: from what it sees and learns, not from what it may already know about the story or the puzzles.
- **Who sees and hears what** (principle 7):
  - viewers watch live and hear the game's voices and the contestant's;
  - its spoken line is said aloud to them;
  - viewers never see its notes;
  - the host's messages reach only it, and it keeps them to itself.
- **Turn notes.** It sees each screenshot at full size once, and at half size in the next few turns' history. After that, the log of its notes is its only memory. So it notes only what is new since its last note, at most 60 words: people and their names, places in words ("the door behind the bed", never screen positions), exits, items, open tasks, what was said and promised.
- **Speaking.** It stays quiet on most turns, and speaks when something is worth saying: a reaction, a read on someone, a choice it's torn on, a joke. One or two sentences, at most 30 words. It doesn't read out the screen or repeat what characters just said, because the game voices every line. It never mentions keys, clicks, screenshots, notes or the [form](../../glossary.md#form).
- **Moves and keys**, as above.
- **The rules of the run.** It plays the game and never quits it, changes its settings or loads a save. Rarely, the host may send it a message.

## Memory

- **Within a run.** The contestant rereads its log every turn: its turn notes, its spoken lines and the host's messages.
- **Folding.** Past about 80,000 characters (about 20k tokens, every 30–40 minutes of play), the contestant writes its own summary of the run, at most 400 words. The summary replaces all but the last 10 entries of the log. This is a [log fold](../../glossary.md#log-fold). The summary is the contestant's own words. The full log is kept. The fold asks for a turn's own answer form, with the summary in its `summary` field, so it reads the cached rules, mind and log like any turn; a fold with a form of its own missed the cache and cost about six times as much.
- **Across runs.** A run can continue the last one's log, and turn numbers carry on. The harness quick-saves every 25 turns and when a run stops. A save counts only when a new file appears in the game's save folder, because the game won't save mid-conversation. A failed save is retried every turn. If the save on stop fails, the log tells the contestant that its last save is older, so a rewind doesn't confuse it.
- **Across games.** The mind is in every prompt, right after the rules. Each stream is an [episode](../../glossary.md#episode) in the [event log](../../glossary.md#event-log). Once it is [canon](../../glossary.md#canon), a [reflection](../../glossary.md#reflection) rereads it and the contestant updates its [notebook](../../glossary.md#notebook), as after any episode.
- **What the record holds.** Its turn notes, spoken lines, moves, the host's messages, its log summaries, failed saves, pauses and why the session ended, in rounds of 40 turns. Never the screenshots, never its thinking. There is no result line, because the game can't report how a run ended; the contestant's own notes say it.

## The host

The [host](../../glossary.md#host) (the [operator](../../glossary.md#operator)) can send the contestant a message during play.
- A message reaches the contestant before its next screenshot, marked as from the host.
- It stays in the log and is never edited.
- Viewers never see or hear it.
- The rules tell the contestant from the first turn that the host may write.

**How the host sends them:**
- **The harness's terminal.** Typing there takes focus from the game, so play pauses until the message is sent.
- **The host's console**, a page on the home network behind a secret link. From a phone, it shows:
  - status: model, turn, spend, state, last move, last spoken line, the queue;
  - a box for messages;
  - pause, resume, quick-save and stop.

  It never shows notes. It is on in every run unless turned off.

## On stream

- **The picture.** OBS shows a capture of the game window, with the [stream overlay](../../glossary.md#stream-overlay) above it as a Browser source. Nothing is drawn on the game's screen, so the screenshots never show the overlay.
  - The orb sits in the top-left corner, which Disco Elysium keeps dark. Harry's portrait is bottom-left.
  - The orb turns its whole body toward where the contestant acts, a [moment](../../glossary.md#moment) before the move lands. For a dialogue choice, that's the option's line, found by on-device text recognition.
  - It faces viewers while it speaks, and its eyes pulse with its voice.
  - Film captions show to its right: at most two lines, each appearing as the voice reaches it.
- **Voices.** Spoken lines use ElevenLabs Flash in the contestant's own designed voice. Opus's comes from the voices test and isn't canon yet. Haiku, used only for tests, borrows an [Agent](../../glossary.md#agent) Hall voice. Captions are cut by the client's caption rules and timed from ElevenLabs' character timestamps. The overlay plays the clip, so OBS takes it as its own track. With no overlay open, it plays from the Mac's speakers.
- **The game's voice comes first.** The harness listens to the game's audio only, through screen capture and Apple's sound classifier. It holds each move until the game has been quiet for 0.7 s, and never longer than 30 s. The contestant decides while the game's line is still playing, so only the move waits.

## Events

ADR 30 gives every outside game an event log. The harness writes these [events](../../glossary.md#event) as it plays, beside its run files; `npm run import-run` builds them from the run files of a stream played before the log existed. They would serve any outside game. Each is placed in [round](../../glossary.md#round) `ceil(turn / 40)`.

| Event | [Audience](../../glossary.md#audience) | Carries |
| --- | --- | --- |
| `run_started` | everyone | game, first turn, the episode it continues, whether it was imported (the contestant and [model binding](../../glossary.md#model-binding) are on the seat) |
| `screen_shown` | the [seat](../../glossary.md#seat) | turn, the screenshot's file and size |
| `note_written` | the seat | turn, the turn note |
| `line_spoken` | everyone | turn, text, clip, captions |
| `move_made` | everyone | turn, the move (key, point, wait), where the orb looked |
| `move_dropped` | the seat | turn, why: paused, focus lost, or the host wrote |
| `host_message` | the seat | the message |
| `log_folded` | the seat | the summary, the turns it covers, size before and after |
| `game_saved` | everyone | turn, the save file, or why it didn't save |
| `paused`, `resumed` | everyone | why: the operator, focus, stuck, refusal, error |
| `run_ended` | everyone | turns played, why: turn [cap](../../glossary.md#cap), budget, operator, error |

Model calls, voice clips and voice waits go to [telemetry](../../glossary.md#telemetry): usage, cost, latency, thinking summaries, clip lengths and wait times.

**What analytics should be able to answer:**
- cost and turns per hour, and how a fold changes the cost;
- how often the contestant speaks, by scene;
- how often it gets stuck or dropped, and the operator's interventions;
- which dialogue checks it risks, and what it chose;
- how its notes and summaries grow.

That last question needs `move_made` to say which option was chosen. The screen's text from on-device recognition could carry it.

## Models

Claude Opus 5.5 at medium effort plays the show. Claude Haiku 5.5 runs cheap tests. Costs and behaviour are in [models](../../models.md#outside-games-disco-elysium).

## Where the harness stands

The harness was built ahead of parts of ADR 30.
- **Done:**
  - model calls through the ModelProvider port with image blocks;
  - the mind through the NotebookReader port;
  - model calls recorded through the Telemetry port;
  - a loop that knows no game, with one definition per outside game;
  - each run's events in the Match DB through the EventStore port, read back by the CLI as the contestant's record, so a canon run is reflected on like any episode.
- **Not yet:**
  - the prompt's log is the run's own file, not a [projection](../../glossary.md#projection) of the event log;
  - the stream overlay's feed doesn't come from the event log either.

## What the first runs showed (7 December 2026)

- **Opus:**
  - It chose the Thinker archetype.
  - It played the opening dialogue, freed its tie from the fan, and played the mirror scene, choosing "superstar".
  - It talked to Klaasje and learned of the hanged man.
  - Unprompted, it noticed when a save had rewound the game.
  - Its spoken lines were in character with itself, for example: "They should have sent a poet. Instead they sent me, a man who slept in his own bathtub's general vicinity."
- **The weak spot is moving around:** finding the exit of a curved room took Opus about 8 turns.
- **Haiku** plays [conversations](../../glossary.md#conversation) well enough. It never worked out that the "shirtless man in orange trousers" was Harry.
- **Talk varies with the scene:** 2 spoken lines in 20 turns while exploring, 12 in 20 in a conversation.
- **The host's messages worked.** "Try leaving the room" got Opus out within five turns.

## What the streams showed

**First stream (7–8 December):**
- 582 turns in 3 hours, $9.06: about $2.90 an hour, a turn every 17 s.
- No refusals. Opus spoke on half its turns.
- Two log folds, about 19¢ each, before the fold used the turn's answer form.
- The host sent 17 messages, mostly directions.
- **The weak spot was moving around and remembering where it had come from.** One click a turn made walking slow, and the host had to point the way more than once.

**Second stream (9 December), with screenshot history:**
- 223 turns in 1 hour 27 minutes, $5.62: about 2.5¢ a turn, a turn every 23 s.
- One log fold, 3.2¢, read from the cache.
- **The run ended in a morale death** at 10:49 on Day 1. Opus had built a Thinker with one point of Morale, and a long, humiliating radio call broke him. It started a new game as the Sensitive archetype and said goodbye to the viewers.

**Afterwards (10 December):** both streams went into the event log and were made canon. Opus talked them over with the host in a solo aftermath, then wrote what it wanted to keep in its notebook.

## Rights

Only the bought game is played. Nothing is extracted, modded or redistributed, so on stream it's an ordinary let's-play.

## Open questions

- Help finding the way around rooms: more use of Tab, a hover move that shows labels, a walk move that clicks one point several times, a zoom move, a line after each move saying whether the screen changed, or a map note that replaces itself instead of growing.
- An aftermath of an outside game in the [town hall](../../glossary.md#town-hall): its rules text assumes a match that several seats just played, and an aftermath carries one match's record.
