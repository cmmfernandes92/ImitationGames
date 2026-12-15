# Disco Elysium harness (fast track, 7 December 2026)

Claude Opus plays the real Disco Elysium – The Final Cut on this Mac from screenshots. The architecture is [ADR 30](../../docs/architecture/adr/0030-outside-games-are-played-from-the-screen-through-a-harness.md), the game design is in [docs/games/disco-elysium/design.md](../../docs/games/disco-elysium/design.md), and the measurements are in [docs/models.md](../../docs/models.md).

## Run it

1. Start the game in a window (windowed or borderless is safest), on either monitor.
2. In **Terminal.app** (macOS grants permissions to the terminal app, so use the same one every time):

   ```bash
   cd ~/Documents/ImitationGames/apps/screen-harness
   npm run build:helper   # once, and after changing helper/: builds bin/macctl and bin/listen
   node src/play.ts --dry --turns 3
   ```

   The first time, macOS asks for **Screen & System Audio Recording** and **Accessibility** for Terminal. Allow both in System Settings › Privacy & Security, quit Terminal, reopen it, and run again. The dry run only takes screenshots, with no model calls and no clicks.
3. Play:

   ```bash
   node src/play.ts --budget 5
   ```

   For a cheap test run, use Haiku (about 0.05¢ a turn, against Opus's 1¢):

   ```bash
   node src/play.ts --model haiku --budget 0.5 --turns 30
   ```

   Options:
   - `--model`: `opus` (default) or `haiku`.
   - `--budget`: dollars (default 5).
   - `--turns`: cap (default 0, no cap).
   - `--effort`: default medium.
   - `--speak`: where spoken lines play. `auto` (default) uses the orb page if one is open, otherwise the Mac; also `page`, `mac` or `off`.
   - `--max-side`: screenshot pixels (default 1568, the largest every Claude vision model reads without rescaling).
   - `--history`: recent half-size screenshots sent before this turn's, oldest first (default 5; `0` turns history off; 5 small screenshots add about 2,300 uncached tokens to each turn).
   - `--save-every`: turns between quick saves (default 25).
   - `--settle`: ms after each move (default 1500).
   - `--port`: overlay server (default 7341).
   - `--continues <episode-id>`: record which earlier stream episode this run carries on from (with `--continue`, filled in automatically when that run is in the Match DB).

4. Import an already-played run into the Match DB's event log (for canon and reflection):

   ```bash
   npm run import-run -- runs/<time> [--continues <episode-id>] [--match-db data/match.db]
   ```

## What the contestant is told

The rules are in `src/prompt.ts`, in cache order:
1. **The rules,** fixed for the run:
   - It plays as itself, on its first playthrough.
   - Viewers watch and hear it, nobody sees its notes, and the Dark's words are private.
   - How turns, notes, speaking and moves work.
2. **The log,** only ever added to: each turn's note, any line it said aloud, and the move; also messages from the Dark.
3. **The current screenshot.**

**The mind:** for Opus, its `mind.md` from the Memory DB goes in right after the rules, cached with them, with the same wording every game prompt uses (`MIND_INTRO`). It's read fresh at the start of each run through `npm run notebooks -- mind opus`. `--no-mind` leaves it out. Haiku isn't a contestant, so it has none.

**Folding the log:** when the log passes `--fold-at` characters (default 80,000, about 20k tokens, roughly every 30–40 minutes of play), the contestant writes its own summary of the run, at most 400 words. The summary replaces the log except the last `--keep-last` entries (default 10). The call reads everything from the cache, and the cache is rebuilt once. `log.txt` is the log as the contestant reads it (and what `--continue` starts from); `log-full.txt` keeps every entry; `folds.jsonl` keeps each summary and its cost.

Each answer has three parts: `remember` (a private note, places in words), `say` (spoken aloud, empty on most turns, at most 30 words) and `move`.

Speech runs in this order: the game's own line finishes, then the contestant's line plays, then the move. The clip is made with ElevenLabs while the game's line is still playing.
- Opus speaks in the voice it designed in the voices test (not canon); Haiku uses an Agent Hall voice.
- The clips are in `runs/<time>/voice/`.

## While it plays

- It acts only while the game is in front. Click anywhere else and it waits; click the game and it carries on. A move decided before you interrupted is dropped, and the model looks again.
- With `--guard-mouse`, moving the mouse while the game is in front pauses it (`/resume` to carry on). It is off by default, because the game moves the cursor itself.
- **Speak as the Dark from your phone (on by default; `--no-remote` turns it off):** the harness serves the Dark's console on your home network: run status, a box to speak, and pause, resume, quick save and stop. The terminal prints its link (`http://<this Mac>:7343/?t=<secret>`). The secret lives in `dark-token.txt`; delete that file to get a new link. Nothing goes through this Mac's keyboard, so play never pauses. macOS may ask once to allow incoming connections for node.
- **Speak as the Dark in the terminal:** type a line in the terminal and press Enter. It goes into Opus's log, marked `[The Dark]`, before its next screenshot, and the game comes back to the front.
- Commands: `/pause`, `/resume`, `/stop`, `/status`, `/save` (quick save), `/budget <dollars>`. Ctrl+C stops after the current turn; twice quits at once.
- **It never cuts a spoken line short.** `bin/listen` records only the game's audio and runs Apple's sound classifier on it. A move waits until the game has been quiet for 0.7 s (`--quiet`), and never more than 30 s (`--voice-max`). Opus decides while the line plays, so only the move waits. `--no-voice` turns this off.
  - While a run is going, macOS shows "Claude · Currently Sharing" (or the terminal app you used). That indicator is the listener; leave it on.
  - `sh tools/listen-check.sh` prints what the classifier hears for 10 s.
- It pauses itself on a refusal, an error, three unusable answers in a row, the same move six times, or no cache reads on turn 2.

## The stream

- OBS: a **macOS Screen Capture** source set to the game window, and above it a **Browser Source** at `http://127.0.0.1:7341/` (the orb page, from `orb/`), 1920×1080. The orb turns to face where Opus is about to click, and toward the dialogue option it picks. Opus's screenshots are of the game window alone, so it never sees the orb.
- To set up OBS without the harness running, use `http://127.0.0.1:7342/?demo=1` from `npm run dev:orb`. The page also works at `orb/dist/` with any static server.
- Rebuild the page after changes with `npm run build:orb`.
- Orb URL params:
  - `x`, `y` (default 0.08, 0.15, top left) and `size` (default 0.16): where the orb sits and how big it is, as fractions of the frame.
  - `captions=0` hides the film captions. By default each spoken line shows beside the orb, on whichever side has more room, in captions of at most two lines, timed to the voice. The harness cuts and times them with the client's Werewolf caption code (`packages/client/src/sound/captions.ts`) and ElevenLabs' character timestamps.
  - `look` (default orange, Opus's).
  - `fps` (default 30) and `dpr` (default 1).
  - `gpu` (default `low-power`, the Intel GPU, which leaves the AMD to the game and OBS; `high` asks for the AMD).
  - `shadow=0` removes the soft shadow; `bleed` sets how far the eyes' light seeps into the stone.
  - `demo=1` plays the cycle without the harness, a spoken line included (the orb mimes it; `demoaudio=1` adds a made-up tone to hear).

## Files

- `helper/macctl.swift` → `bin/macctl`: window list, front app, clicks, keys, text recognition.
- `helper/listen.swift` → `bin/listen`: is the game speaking (its own audio only, with Apple's sound classifier). `npm run build:helper` builds both helpers.
- `src/voice.ts`: holds a move until the voice has finished.
- `src/play.ts`: the loop, the Dark's console, pauses. It knows no game.
  - Model calls go through the repo's ModelProvider port (`@ig/adapters/providers`), with the screenshot as an image block.
  - The mind comes through the NotebookReader port (`--notebook-db`, default `data/memory.db`).
  - Every model call and every episode event is recorded in the Match DB (`--match-db`, default `data/match.db`), under the episode id `outside-<game>-<run time>` (skipped on `--dry`).
- `src/import-run.ts`: imports an already-played run folder into the Match DB's event log (`npm run import-run -- <run folder>`).
- `src/game.ts` and `src/games/`: one definition per outside game (keys, window, saves, rules text). `--game` picks one; `disco-elysium` is the default.
- `src/prompt.ts`: the request in cache order, the answer form and the fold request, as provider-neutral requests.
- `src/mac.ts`, `src/stream.ts` (overlay feed and orb page server), `src/dark-server.ts` (the host's console).
- `src/cache-check.ts <image> [--model haiku] [--log <log.txt> --fold]`: a few real calls through the same port, to check caching, the answer form and a fold (under 1¢ on Haiku).
- `runs/<time>/`: `shots/` (every screenshot), `log.txt` (Opus's log), `turns.jsonl` (moves, notes, usage, cost), `thinking.jsonl` (thinking summaries; telemetry only, never shown to Opus).

## Checked so far

- Caching: call 1 wrote 1,200 tokens to the cache. Calls 2 and 3 read 1,200 and then 1,273, and each wrote only its new log line (about 70 tokens). Opus answered the form, note included, with no refusal.
