# WRECKWRIGHT — Build it. Break it.

![make.fun bounty](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)
![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/fhrianata-muse/wreckwright-physics-sandbox/rank.svg)
![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/fhrianata-muse/wreckwright-physics-sandbox/reward.svg)

An original 3D physics sandbox game for the make.fun bounty
[Make the best physics sandbox game](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300).

Build a tower from timber beams, concrete crates, ropes and wheels in a
golden-hour construction yard — then break your own work with the wrecking
ball swinging from the crane, a planted bomb, or a ground quake. Beams show
their strain live (green → yellow → red) and snap at the overloaded joint,
so the tower fails the way a real frame fails: piece by piece, never all at
once. Score is the height you built minus the height left standing.

## Play

Open `game/index.html` from any static file server. No build step, no network.

- Place parts: click in BUILD (beams: click twice, anchor then far end)
- Parts: Beam 2m (1), Beam 1m (2), Crate (3), Rope (4), Wheel (5)
- Test: T or the TEST button — then drag the wrecking ball to aim and
  release it to swing (6), plant a bomb on a beam (7), or shake the
  ground (8)
- Camera: right-drag to orbit, wheel to zoom, arrow keys to look around
- Back to BUILD restores the tower; RESET clears the yard; DEMO TOWER
  loads a braced reference tower

## How it works

A verlet node-and-beam solver drives everything: tower beams, crate
frames, rope links, wheel spokes and the ball's chain are all distance
constraints in one simulation (fixed 1/60 s step, seeded RNG, so staged
frames are byte-identical between runs). Beams carry strain and break
past their limit; dust lingers and debris stays on the ground so the
wreck reads in a still frame.

## Layout

- `game/` — the game itself (three.js r149 vendored under `game/vendor/`)
- `screenshots/` — four renders of the game, taken from its own code
- `main.ts` — hands the entry in: copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json`
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged

MIT licensed.
