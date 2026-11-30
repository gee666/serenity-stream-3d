# Worker brief, round 2 (read after ARCHITECTURE.md)

## The product

Serenity Stream is a meditative river game. You drift downstream in a small wooden boat,
steer between rocks and banks, sweep a net to catch butterflies, pick up lotuses, and use
"stillness" to slow the world. The day turns from dawn to night as you travel, and the
weather changes. The 2D Flutter original is in `../serenity_stream` (read-only).

Round 1 built a working 3D game. It runs, and the water, the boat and the grass look good.
The owner now asks for it to be "much more beautiful, detailed and fun to play".
The lead has already added new gameplay to the sim: spirit lights, close passes, leaping koi,
bridge bells, swift water and intentions. Read "Gameplay extras" in ARCHITECTURE.md.
Your task is one slice of the second round.

Art direction: naturalistic and painterly, a Japanese river valley. Believable materials and
light, slightly idealised shapes and colour. No cartoon outlines, no flat low-poly look,
no placeholder primitives left visible. Everything is procedural (geometry, canvas or
shader textures). There are no model or image assets and no network access at runtime.
Do not add npm dependencies.

## Working rules

- Project root: `P:/workshop/Windows_Worshop/oira666/river_mobile/serenity_stream_3d`.
- Edit only the files your task names as yours. Five other people are editing the rest
  right now. If you need a change in someone else's file or in the sim, call
  `message_lead_agent` with the exact request and keep working.
- The project is a git repository now. Do not run git commands that change anything
  (no commit, add, stash, checkout, restore, reset). `git diff` and `git log` are fine.
  The lead commits.
- Never run a shell command without a timeout. Temporary files go in `tmp/` under the project
  root. Delete yours when done. Do not create or edit any `AGENTS.md`.
- A Vite dev server is already running at `http://127.0.0.1:5173/`. Do not start another one.
  If it is really down (`curl` fails), start it detached from the project root:
  `(nohup npm run dev > tmp/vite.log 2>&1 &)` and tell the lead.
- Keep each file focused and under about 700 lines. Plain JavaScript ES modules, JSDoc where
  it helps. No TypeScript.
- `npm test` must stay green (it only covers `src/sim`).
- Python is not installed. Use node for scripts.

## Verifying your work (required)

Look at it. Open your own browser tab with `browser_create_tab` (pass `active: true`) on a
URL that shows your work, for example:

`http://127.0.0.1:5173/?debug=1&nopause=1&autostart=endless&autopilot=1&cam=chase&phase=1`

Then use `browser_get_screenshot` and `browser_get_console_logs` (levels error and warn).
The page only animates while its tab is in front. Other workers share the same browser
window, so before each screenshot call `browser_switch_tab` on your tab, then wait for
`#boot` to be detached if you just navigated, then take the screenshot. If a screenshot is
black or shows the `s e r e n i t y` boot text, switch to your tab and try again.
`browser_run_js` cannot run arbitrary page code. Use URL parameters and the debug overlay.

Check at least: day (`phase=1`), golden hour (`phase=2.2`), night (`phase=4`), one rough
weather (`weather=rain:0.7`), first-person (`cam=first`) and chase cameras.
`speed=4` fast-forwards, `d=4000` starts near the first bridge (at 4200),
`autostart=journey:3` runs a journey. `only=terrain,<yours>` keeps other modules out of view
while you work. Do one final check with everything loaded. The page hot-reloads on every
save, yours or anyone's, so a broken frame may be someone else's half-saved file. Wait and
retry before you conclude anything. Close your tab when you finish.

Read the debug overlay (bottom left). At `high` the whole game now draws about 200 calls and
1.9 million triangles per frame, which is already too many triangles. Do not make it worse:
if you add geometry, find savings in your own module (LOD, fewer segments far away,
tighter culling). The frame rate must not drop when your work loads.

Iterate until it looks right. A module that runs without errors but looks like a prototype
is not done. Compare your screenshot against what the real thing looks like and fix the
largest difference, repeatedly.

## Report format

When finished, reply with: files written or changed, the API your module returns if it
changed, what you verified and how (URLs), measured draw calls and triangles before and
after, known limitations, and anything you want the lead to look at. Plain and short.
