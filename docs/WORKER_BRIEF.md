# Worker brief (read after ARCHITECTURE.md)

## The product

Serenity Stream is a meditative river game. You drift downstream in a small wooden boat,
steer between rocks and banks, sweep a net to catch butterflies, pick up lotuses, and use
"stillness" to slow the world. The day turns from dawn to night as you travel, and the
weather changes. The original is a 2D top-down Flutter game in `../serenity_stream`
(read-only; `lib/game/*_painter.dart` shows what each thing looked like and is a good
source of design intent). This project is the 3D remake. The owner asked for a AAA
experience: an excellent, coherent art style, hyper-realistic water, a boat that feels like
real wood, and wildlife and plants that are "very, very beautiful".

Art direction: naturalistic and painterly, a Japanese river valley. Believable materials and
light, slightly idealised shapes and colour. No cartoon outlines, no flat low-poly look,
no placeholder primitives left visible. Everything is procedural (geometry, canvas or
shader textures): there are no model or image assets and no network access at runtime.
Do not add npm dependencies.

## Working rules

- Project root: `P:/workshop/Windows_Worshop/oira666/river_mobile/serenity_stream_3d`.
- Edit only the files your task names as yours. Other people are editing the rest right now.
  The lead is still tuning `src/engine/**`; if something there breaks for a minute, retry.
  If you need an engine change, call `message_lead_agent` with the exact request and keep working.
- Never run a shell command without a timeout. Temporary files go in `tmp/` under the project
  root; delete them when done. Do not create or edit any `AGENTS.md`. Do not start a git repo.
- A Vite dev server is already running at `http://127.0.0.1:5173/`. Do not start another one.
  If it is really down (`curl` fails), start it detached from the project root:
  `(nohup npm run dev > tmp/vite.log 2>&1 &)` and tell the lead.
- Files are split by you as you like under your own folder; keep each file focused and under
  about 700 lines. Plain JavaScript ES modules, JSDoc where it helps. No TypeScript.

## Verifying your work (required)

Look at it. Open your own browser tab with `browser_create_tab` on a URL that isolates your
module, for example:

`http://127.0.0.1:5173/?debug=1&autostart=endless&autopilot=1&cam=chase&only=terrain,<yours>`

Then use `browser_get_screenshot` and `browser_get_console_logs` (levels error and warn).
Check at least: day (`phase=1`), golden hour (`phase=2.2`), night (`phase=4`), one rough
weather (`weather=rain:0.7` or `wind`), first-person (`cam=first`) and chase cameras.
`speed=4` fast-forwards, `d=4000` starts near the first bridge, `autostart=journey:3` runs a
journey. The page hot-reloads on every save (yours or anyone's), so re-take screenshots.
`only=` keeps other people's unfinished modules out of your view; also do one final check
with everything loaded (no `only`). Close your tab when you finish.

Read the debug overlay (bottom left): keep your module inside the draw-call and triangle
budget from ARCHITECTURE.md, and make sure the frame rate does not drop when your module loads.

Iterate until it looks right. A module that runs without errors but looks like a prototype
is not done. Compare your screenshot against what the real thing looks like and fix the
largest difference, repeatedly.

## Report format

When finished, reply with: files written; the API your module returns (if any); what you
verified and how (URLs); measured draw calls / triangles; known limitations or anything you
want the lead to look at. Plain and short.
