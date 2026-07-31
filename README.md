# Glungy! — Desktop Edition

Deep inside the Glungworks, a cheerfully overworked sorting machine flings **glungs** — fat,
glossy, jelly-cube creatures — down a five-lane conveyor at whoever is standing at the end of
it. That's you, wearing the **Glungmitt**: a spring-loaded catcher tray you slide across the
lanes to snatch glungs out of the air. Whatever you catch you stack; whatever you stack you
drop into the **Glungbin** below, where three or more matching glungs in a line — across, down
or slantwise — burst into goo and pay out.

Miss three glungs and the foreman pulls the plug. Survive twelve escalating shifts and you have
**mastered the machine**.

![Glungy! mid-shift](screenshots/gameplay.png)

![A two-step cascade paying out](screenshots/cascade.png)

---

## Run it

The game is static files with **zero build step**. It uses ES modules, so it needs to be served
over HTTP rather than opened from `file://`:

```bash
cd games/glungy-desktop
python3 -m http.server 8341
# then open http://localhost:8341/
```

Any static server works (`npx serve`, `php -S`, nginx…). There is nothing to install, no
dependencies, and no network access at runtime.

**Built for a landscape desktop window** (900 × 520 CSS px or larger). A mobile-first edition is
a separate build.

---

## Controls

| Input | Action |
|---|---|
| `←` `→` or `A` `D` | Move the Glungmitt one lane (hold to repeat) |
| `↓` or `Space` | Drop the front glung into the column below you |
| `P` or `Esc` | Pause / resume |
| `Enter` or `Space` | Start · restart · confirm |
| `R` | Restart (from pause, game over or victory) |
| `M` | Mute / unmute all audio |
| `H` or `?` | Open / close How to Play |
| `Tab` / `Shift`+`Tab`, then `Enter` | Move between on-screen buttons and activate them |
| Mouse | All on-screen buttons |

Every listed control does something — there are no documented no-ops.

---

## How it plays

1. **Catch.** Glungs ride five lanes toward you, growing as they approach. Get in the right
   lane; catching is automatic. The right-hand panel shows the next four glungs and their lanes.
2. **Stack.** The tray holds **five**. The front glung wears a pulsing marker — that's the one
   that drops next. A full tray means the next glung arrives with nowhere to go, and that's a
   fumble.
3. **Drop.** `↓` sends the front glung into the column beneath you. **Lane 3 always lands in
   column 3** — the chute's near end is exactly as wide as the bin, so the mapping is literal.
4. **Match.** Three or more of one colour in a row, column **or diagonal** clears. Diagonals
   score double. Everything above collapses, and new matches formed by the collapse **cascade**
   for a rising multiplier.

**Colour is never the only channel.** Every glung carries a distinct matte core glyph — circle,
triangle, diamond, square, star — so the game is fully playable in greyscale.

### Special glungs

| | Name | Effect |
|---|---|---|
| iridescent, chevron core | **Prism Glung** | Wild — counts as any hue. Can complete at most one line per scan. |
| dull grey-lilac, cracked | **Chunk Glung** | Inert. Never matches, clogs the bin. Shatters when any clear happens next to it. |
| cyan bolt badge | **Charge** | Any clear containing it scores **×2**. |
| gold rosette badge | **Mend** | Any clear containing it restores **one fumble light**. |

### Scoring

| Event | Points |
|---|---|
| Line of 3 / 4 / 5 | 100 / 250 / 600 |
| Diagonal line | ×2 |
| Line containing a Charge badge | ×2 |
| Chunk shattered | 75 |
| Shift cleared | 500 + 250 per remaining fumble light |

Each resolution step is then multiplied by the **cascade step** (1–6) and by the **number of
lines** cleared in that step. Clearing on three consecutive drops lights a **HOT STREAK**.

### Fairness

The only way to lose is to fumble three glungs, and every fumble is preceded by a fully visible
glung travelling a lane for at least 1.35 seconds — with its lane shown in the NEXT queue before
it even spawns. Dropping into a full column is **blocked, not punished**: it bonks, nothing is
consumed, and no fumble light is spent.

---

## Shifts

Twelve authored shifts, then endless. Traversal time falls from 3.20 s to 1.35 s, the spawn gap
from 1.70 s to 0.76 s, colours rise from three to five, and Chunk Glungs enter at shift 5 and
climb to 9 %. Objectives cycle through four kinds: make N glungs, make N **diagonal** glungs,
make N **big** glungs (4+ in a line), and catch N glungs.

Clearing shift 12 is the win — **MACHINE MASTERED** — after which you can continue into Endless.
The whole ramp lives in [`data/waves.json`](data/waves.json) and is not duplicated in code.

---

## Accessibility

- Distinct core glyph per hue; fully playable without colour.
- All buttons are real focusable elements in DOM order with a 3 px Volt Cyan focus ring.
- An `aria-live` region announces shift changes, shift completion, fumbles remaining, mend
  pickups and the end of a run.
- No flashing above 3 Hz. Screen shake is capped at 8 px and decays within 300 ms.
- One documented key (`M`) silences all audio, and the choice persists.

---

## Under the hood

- **Single-page HTML5 canvas**, ES modules, no bundler, no dependencies, no build.
- Fixed **1536 × 864** design space, letterboxed to fit; offscreen caches are allocated in
  *device* pixels and pre-scaled by DPR, so nothing resamples per frame.
- The conveyor's one-point perspective is computed in code, not baked into art, and a boot
  assertion proves lane *i* lands over column *i* (currently exact to 0.000 px).
- Every sprite crop is derived from that asset's own `pipeline-meta.json` — no frame count,
  cell size or grid shape is hardcoded, so regenerated art needs no code change.
- All audio is **WebAudio-synthesised at runtime**; zero audio files ship with the game.
- Entity, FX and particle **pools** are pre-sized; the hot loop allocates nothing and the
  particle cap (260) is enforced by the pool itself.
- The match/cascade engine is pure and headless-testable:
  `node .forge/bin-selftest.mjs` runs 52 assertions plus 2 000 randomised boards.
- The playtest driver is real Chromium, not a mock: `node .forge/playtest.mjs`.

```
index.html          src/            data/waves.json     assets/manifest.json
                    ├── main.js     ├── tuning.js       ├── glungs/  catcher/
                    ├── assets.js   ├── input.js        ├── bin/     lanes/
                    ├── audio.js    ├── state/          ├── fx/      ui/
                    └── render/     └── ...             └── scenes/
```

---

## Originality

Glungy! is inspired by the *tile-catching-and-line-making* gameplay concept popularised by Klax,
in the way a platformer is inspired by Mario. Every name, character, colour, sound, shape, rule
number, wave layout, screen and line of copy here is original to Glungy!. No Klax artwork,
audio, terminology, trade dress, layout or branding is copied, referenced or reproduced anywhere
in this project, and none appears in any prompt used to generate its art.

---

## Credits

Art generated with agent-sprite-forge skills via OpenAI Codex; design & code by Claude Fable 5 (Claude Code)
