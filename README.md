# auto-pilot

A randomizing instrument for improvising electronic music, as a phone app that works with no internet connection.

Six parts (kick, percussion, bass, chords, lead, atmosphere) share one key and chord progression. Randomize one part, one section or everything, and music theory rules keep the result in key.

## Install on an iPhone

1. Open the app's web page in Safari.
2. Wait for "Ready to install" at the top.
3. Tap Share, then Add to Home Screen.
4. Open it once from the new icon while still online. After that it works offline.

It needs iOS 16.4 or newer.

## Playing it

- **Randomize all** changes everything. The button above the sections changes only the selected part.
- **Song** measures a song file saved on your phone, and its pace, key, rhythm, energy and texture become the base for Randomize. The file never leaves the phone.
- **Limit** caps how far any randomize can go, from subtle changes to complete control.
- **Solo** plays only the parts you pick, and **Mute** silences one. Both sit above the sections.
- **Locks** keep a control, section or part as it is. Anything you edit by hand is held too.
- **Touch and hold** a control to release or reset it.
- **Arrows** beside Play undo and redo every change. **Keep**, on the Main tab, saves a result to return to, and **Release all** lets Randomize change everything you edited by hand again.
- **Timeline** sets which parts play when. Drag across a row to switch blocks on or off, or randomize the whole form.
- **Mixer** puts every volume and duck side by side. Tap a part's name for its pan, low cut, width and recovery.
- **Styles**, on the Main tab, are 22 genres that Randomize leans on. Pick two and blend between them. **Start from**, on the Song tab, builds a new track in the chosen one.
- **Moving chords**, on the Harmony tab, go from the home progression to up to three others and back, after as many bars as you choose.
- **Analog**, on the Main tab, sets how much the sound drifts, rounds off and warms up, like circuits and tape. 0 is exact and clean.
- **Dub** is an effect of its own: a dark echo and reverb that rises on every kick, with a send for each part and a dry/wet.
- **Hear**, on the Sound tab, plays one sound on its own. **Repeat** keeps it going while you change it.
- **Recordings**: under Atmosphere, on the Sound tab, set Type to Recording for 55 nature, industrial and human recordings.
- **Setups** keeps everything, sounds, effects and timeline included, under a name you choose. **Share to Ableton** sends a saved setup to the auto-pilot plugin as a file, and **Open a file from Ableton** brings one back. **Edit** opens one to work on, and its saved copy stays as it was until you save over it.
- **Send MIDI** shares the pattern as a MIDI file, for example to Ableton Live.

## What's here

These are the finished app files, ready to host as they are. There is nothing to build.

| File | What it does |
| --- | --- |
| `index.html`, `style.css`, `phone.css` | The screen and its layout |
| `app.js`, `phone.js`, `bridge.js` | Controls and touch |
| `song.js`, `songbar.js` | Measuring a reference song |
| `arrange.js` | The timeline and mixer |
| `engine.js`, `engine-worker.js`, `speaker.js` | The sound engine, compiled from C++, and playback |
| `setups.js` | Saved setups |
| `recordings.pack` | The nature, industrial and human recordings |
| `sw.js`, `manifest.webmanifest`, icons | Offline storage and the home screen icon |

The Geist Mono font is under the SIL Open Font License, in `geist-mono-OFL.txt`. The recordings are CC0 or public domain, listed in `recordings-sources.md`.
