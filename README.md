# Chysis

**Acrylic paint pouring in the browser.** Fill a cup with layered colours, flip it, tilt the board, and watch cells open through the paint. Chysis (Greek *χύσις*, "a pouring") simulates the paint as a thin flowing film on the GPU, so puddles spread and level, layers shear past each other, and silicone-loaded paint breaks into cells with lacing.

Live: https://snicker02.github.io/Chysis/

## Simple, My setup and Full

Three buttons in the top bar decide how much you see. They only hide and show things; your painting stays as it is.

- **Simple** (opens first): **Pours** (all 26 techniques and patterns as pictures, or a clean board), **Colors** (every palette as a picture; the pour runs again in it), **Pour again** (the same pour, a new result), **Surprise me** and **Pause**, with **Reset view** once you've zoomed. Five tools stay beside the board: Pour, Swipe, Blow, Torch and Tilt. If the device can't keep up, the detail goes down by itself. Save, Undo, Theme, Shelf, Fullscreen and Help are above it.
- **My setup**: your own list. It starts as a copy of Simple; **Add or remove** ticks what you want to see.
- **Full**: everything. Pour and Cup also have the pictures.

## Techniques (one tap, Pour tab)

| Technique | What it does |
|---|---|
| Flip cup | Base coat, a layered cup released at once, then the board is rocked |
| Dirty puddle | Randomly layered cup poured in one spot |
| Tree ring | Many thin layers poured with a side-to-side wiggle along a short line |
| Swirl | A split cup poured along an outward spiral |
| Puddles | Several separate puddles, then rocked together |
| Swipe | Ribbons of colour, then a thin coat of the swipe colour dragged across; cells open through it |
| Dutch bloom | A centre pour blown outward into petals |
| String pull | Stripes of colour, then folded strings laid across them and pulled out by one end |
| Spin pour | A layered puddle in the middle, then the turntable flings it into spiralling spokes |
| Pendulum | A cup swinging on a string: decaying Lissajous loops of colour |
| Colander | The cup poured through a colander: dozens of thin streams at once |
| Balloon smash | A puddle, then a balloon pressed into it in a few places: big round blooms |

**🎲 Surprise** picks a random palette, light angle and technique.

### Pattern pours

Lines and shapes instead of puddles: Stripes, Plaid grid, Waves, Chevrons, Diagonals, Lattice, Star, Heart, Flower, Spiral, Squares, Lissajous, Ribbons, Starburst. How it works:
- The cup is filled with just what the pattern needs and poured along it at an even line thickness, so every layer of the cup comes out along the way.
- Size, line width and angle are adjustable.
- It can start on a clean, base-coated board, and rock the board afterwards to spread it.

## Tools (strip on the view, keys 1–9 and 0)

- **Pour** — drag to pour from the cup (or from one palette colour). Motions: stream, tree-ring wiggle, spiral, zigzag. **Even line** pours by distance moved, like a squeeze bottle, so drawn lines stay even instead of pooling into circles where you slow down.
- **Flip** — tap where the flipped cup lands; the whole cup comes out at once.
- **Swipe** — drag a thin, cell-rich coat over the paint.
- **Blow** — hair dryer / straw: pushes the surface ahead of the nozzle.
- **Torch** — heat: cells rise and pop open under the flame (more in paint with cell agent), and the paint loosens.
- **Stir** — a stick dragged through the film.
- **String** — a real string. Draw it across the paint (loops, zigzags, folds), then drag either end to pull it: the string slides along its own curves (follow-the-leader) and drags the paint with it into feathers and chevrons. It can be dipped in a palette colour to lay a bead of paint as you draw. Esc or *Lift string* removes it.
- **Knife** — a palette knife dragged flat through the paint: it scrapes paint along with the blade.
- **Silicone** — add silicone straight onto the wet paint. *Drops* drip around the pointer and pop cells where they land; *Mist* sprays a fine layer that raises many small cells. Fresh silicone nucleates cells strongly and fades into the paint over a few seconds.
- **Tilt** — tilt the board while you hold. The Tilt tab also has a pad that stays tilted, **Rock**, device-tilt for phones, and a **turntable** (spin the board to fling paint outward).

## The cup

Up to ten colours, each with **parts** (how much), **cells** (silicone / cell agent), **heavy** (density), **metal** (metallic flakes), **irid.** (iridescent / interference) and **glaze** (transparency). Fill modes: **Layered**, **Dirty** (random order) and **Split**. The gauge on the view shows what is left, next-to-pour at the bottom. Palettes can come from the presets, the 🎲 button, the shared Iris gradient library, an image file, or an image on the shared shelf.

## How it works

All fields live in floating-point textures (WebGL1, `OES_texture_float` or half-float):

- **Thickness** flows by thin-film (lubrication) physics: mobility grows with thickness², self-levelling pulls high paint down, tilt adds a body force, and a Bingham yield makes thin paint stop, so edges hold. The thickness update is a conservative upwind flux, so paint is never created or lost except where it runs off the board.
- **Colour** is two layers: the surface, which moves faster than the film's mean (1.5× for gravity flow, 2× for surface-tension flow), and the paint lower in the film, which lags. Both are advected with MacCormack correction and a limiter, so pour boundaries stay crisp.
- **Cells**: silicone-loaded paint nucleates surfactant spots where a different colour lies beneath it, in patches, with heavy-tailed sizes. The surface-tension gradient (Marangoni flow) pushes the top layer outward, opening a circle of the lower colour, while the compressed rim becomes lacing. Surfactant dilutes as the cell stretches, so cells stop growing on their own; the torch makes more of them.
- **Pigment mixing**: colour is stored as optical density (−ln reflectance), so every blend — advection, pours, cells — mixes subtractively like pigment: blue and yellow make green, complements make browns, red and white make pink. A **glaze** adds its density to the paint beneath (a multiply), so transparent paints tint what they cover.
- **Density**: each colour has a density (estimated from the pigment, editable). Heavy paint on top of lighter paint slowly sinks (the layers swap), and above all it is where cells open: the lighter paint rises through as a cell while the heavy paint takes its place underneath.
- **Air bubbles** stirred into the paint rise and pop; late pops in thick paint leave small craters, while the torch pops them cleanly.
- **Turntable**: spinning adds an outward force that grows with radius, plus a swirl as the board turns under the paint.
- **Look**: relief from thickness, a wet gloss that can be dried down, lacing, light angle. **Metallic flakes line up with the flow**: the sheen and the flakes are stretched along the colour streaks the flow left behind. **Iridescent** paint carries a thin-film colour that shifts with the light angle and the surface.

Physics constants are tuned at 768 px and rescaled for other detail settings, so a pour looks about the same at any resolution (higher detail is just finer and slower).

## Export

- **PNG** of the board at 1–4× the simulation size (round boards export with transparent corners).
- **Video**: **MP4** (native recorder or H.264 via WebCodecs) and **WebM**. Records the board as you see it.
- Files are named `Chysis YYMMDDHHmm.ext` by the shared `snicker-ui.js`.
- **Shelf**: send the painting to any other snicker02 app; an image loaded here becomes the palette.
- Settings (not the painting) save and load as JSON.

## Controls

| | Mouse / keys | Touch |
|---|---|---|
| Use tool | left-drag | one finger |
| Zoom | wheel | pinch |
| Pan | right- or middle-drag | two-finger drag |
| Fit | F or ⤢ | ⤢ |
| Pause | Space | ⏸ |
| Undo | Ctrl/⌘+Z | ↶ |
| Clear / Base coat / Surprise / PNG / Refill | C / B / S / P / R | buttons |
| Reset everything to defaults | ⟲ Reset all | ⟲ Reset all |

On phones the view stays docked at the top with the panel sections as tabs underneath.

## Files

```
index.html      page + panel markup
styles.css      layout (desktop and docked phone layout)
main.js         app: settings, input, tools, director, exports
engine/
  shaders.js    GLSL ES 1.00: flow, MacCormack colour advection, cells, renderer
  sim.js        WebGL1 simulation driver, undo snapshots, export readback
  cup.js        palettes, the cup, scripted techniques
  string.js     the pull string: follow-the-leader rope + velocity-field rasteriser
  recorder.js   WebM / MP4 recording (WebCodecs H.264 + small MP4 muxer)
ui/kit-glue.js  desktop + phone controls on snicker-kit (its own copy in kit/) and the three setups
ui/simple.js    the bar, the galleries of pictures (thumbs/, made by tools/thumbs.py)
snicker-ui.js   shared themes + export naming (canonical copy from snicker02.github.io)
tests/          headless checks (shader validation, layouts, exports, physics snapshots)
```

No build step and no external dependencies (the shared shelf and gradient scripts load from snicker02.github.io when available).

## Tests

```
node tests/glsl.mjs                      # every shader through glslangValidator
node tests/string.mjs                    # string: length kept, follow-the-leader, rasteriser
python3 -m http.server 8765 &            # then, with Playwright + Chrome:
python3 tests/func.py                    # tools, undo, round board, resize
python3 tests/stringpull.py              # draw a string with the mouse, pull it, measure the drag
python3 tests/tooltest.py drops          # cells under a tool vs control (control|torch|drops|mist)
python3 tests/patterns.py out.png 256    # pour every pattern, montage
python3 tests/export.py                  # PNG / MP4 / WebM and file names
python3 tests/shot.py out.png 390 844 'Flip cup' 8 384 touch   # layout screenshots
sh tests/techs.sh techniques.png 256 12  # every technique, montage
```

## Changelog

- **2.1.0** — **Simple, My setup and Full**: a plain view with a handful of buttons and five tools, one you put together yourself, and everything. New: **Pours** and **Colors** show every technique, pattern and palette as a real poured picture, and **Pour again** repeats a pour with a new result.
- **2.0.2** — survives GPU context loss: the painting is copied to memory whenever the page is hidden, and the simulation is rebuilt and the painting put back when the browser restores the context (common on phones after switching apps). Devices that can't read float textures back restart with an empty board.
- **2.0.1** — the tool strip and the cup gauge move to the right side of the board, so the palettes (which open on the left) no longer cover them.
- **2.0.0** — Desktop runs on snicker-kit, the shared snicker02 control system loaded from snicker02.github.io: a section rail on the left, each panel section is a floating palette beside the artwork (compact scrub fields, starred settings, search), and a standard top bar (Theme, Open, Export, Undo/Redo, Random, Reset, app buttons, Shelf, Fullscreen, Help). Export saves any width × height or a size preset as PNG, JPG or WebP. Phones use the kit's docked view with tabs, which replaces the app's own phone tabs. The paint list in Cup keeps its own rows; Pause, Clear, Base coat and Rec sit in the top bar, and Undo uses the board's own history.
- **1.3.0** — **Silicone** tool (key 0): drops or mist, applied straight onto the wet paint to pop cells where it lands. **Pattern pours**: 14 patterns poured from the cup at an even line thickness. **Even line** option for the Pour tool. Tests: `tests/tooltest.py` (control / torch / silicone drops / mist) replaces `tests/torch.py`; `tests/patterns.py` renders every pattern.
- **1.2.0** — more real paint:
  - **density per colour**: heavy over light sinks, and drives where cells open
  - **subtractive pigment mixing** (optical density)
  - **metallic flakes aligned with the flow**
  - **iridescent** paints
  - **glazes** (transparent paints)
  - **turntable** spin
  - **Knife** tool (key 9)
  - four new techniques: **Spin pour**, **Pendulum**, **Colander** and **Balloon smash**
  - **air bubbles** that pop, leaving craters when they pop late
  - new palettes: Opal, Stained glass and Copper patina
  - saved palettes get sensible densities automatically
- **1.1.0** — new **String** tool (key 7; Tilt moves to 8). Draw a string on the paint, then drag either end to pull it: it slides along its own path like a real string, dragging the paint into feathers and chevrons. Optional dip colour lays a bead of paint where it lies. The **String pull** technique now uses real strings. The string's velocity is rasterised on the CPU into a half-resolution field each frame (`engine/string.js`), so a long, looping string costs the GPU nothing extra.
- **1.0.3** — more natural cells. They now open only where silicone-loaded paint has a *different* colour beneath it (the lower paint rising through), come up in patches rather than evenly, and have heavy-tailed sizes (many small, a few large; big seeds push harder). Cells are a surface effect, so they no longer dimple the film into glossy bubbles, and they open more gently. The torch is tuned to raise a crowd of cells instead of one blown-out patch. Default cell push lowered (2 → 1.2). Credit line added.
- **1.0.2** — the torch now works: heat nucleates cells on its own (more in paint with cell agent) and torched cells open wider; before, it only multiplied the normal cell rate, which is tiny, so it did almost nothing. A ring under the pointer shows each tool's reach (bright while torching). Exports never include the ring.
- **1.0.1** — fix: once cells formed, the paint could break up into grey cross-hatched noise that kept spreading (most visible at detail 768+). The cell (Marangoni) push was a surface-tension diffusion with no explicit-step limit; it is now bounded, surfactant is capped, and the self-levelling limit is safe at puddle edges. Stable with every slider at its maximum. New **⟲ Reset all** button (top bar, and Export tab) returns the board, palette, cup, tilt, view and every setting to the defaults.
- **1.0.0** — first release: thin-film flow, two-layer colour with MacCormack advection, Marangoni cells and lacing, eight techniques, seven tools, cup editor, Iris and shelf palettes, PNG / MP4 / WebM export, docked phone layout, themes.

## License

MIT © 2026 Brad Stefanov (snicker02)

---

Created with help from Claude AI
