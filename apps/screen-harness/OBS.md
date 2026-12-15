# Putting the run into OBS

1. **Install OBS** from obsproject.com. On first launch, allow its Screen Recording permission. Skip the auto-configuration wizard, or let it optimise for streaming.
2. **Settings › Video:** base and output resolution 1920×1080, 30 fps. **Settings › Output:** encoder *Apple VT H264 Hardware*, which keeps the load off the CPU and GPU the game and the orb share.
3. **The game:** Sources › **+** › *macOS Screen Capture*.
   - Method: **Window Capture**. Window: **Disco Elysium**.
   - Untick *Show cursor* if you'd rather the orb's turn be the only pointer.
   - Right-click the source › Transform › **Fit to screen** (⌘F). The game is 16:9, so it fills the canvas exactly. Don't crop it.
4. **The orb:** Sources › **+** › *Browser*, placed above the game in the list.
   - URL: `http://127.0.0.1:7341/`. By default the orb sits in the top-left corner, which the game keeps dark, and its captions show to its right. To move it, add `?x=…&y=…&size=…`, for example `?x=0.92&y=0.15` for top right (the captions then go to its left). `?captions=0` turns the captions off.
   - Width **1920**, height **1080**.
   - Tick **Control audio via OBS**, so Opus's voice is its own track in the mixer.
   - Move or resize the orb only through `x`, `y` and `size` in the URL, never by dragging the source, or its turns will point at the wrong spots.
5. **Game sound:** Sources › **+** › *macOS Audio Capture* › Application: **Disco Elysium**. Balance it against the Browser source in the Audio Mixer.
6. **Run the harness** (`node src/play.ts …`). The orb page only answers while a run is going. After a restart it reconnects by itself; if it stays dormant, right-click the Browser source › Refresh.
7. **Try it first:** *Start Recording* and play back a few minutes. Then **Settings › Stream** (service and key), and *Start Streaming*.

To place the orb with no run going: `npm run dev:orb`, then point the Browser source at `http://127.0.0.1:7342/?demo=1&x=…&y=…`.
