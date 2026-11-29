# clatterworks

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/donto333/clatterworks/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/donto333/clatterworks/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

**Clatterworks** is a contraption yard: a physics sandbox game where you bolt planks, girders, wheels, springs, ropes, rockets, balloons and powder kegs together on a drawing board, set the yard live, watch what breaks, and build it better. It plays offline in a desktop browser from plain static files, on its own rigid-body physics engine, with no library and no build step.

![A rocket cart carrying the cargo crate, mid-flight over the gorge](screenshots/1-rocket-cart-mid-flight.jpg)

## What is in the yard

- **Fourteen parts and tools.** Pine planks that split under a hard knock, steel girders whose rivets carry far more, granite ballast, free and motor-driven wheels, rigid rivets and free pivots, coil springs, ropes, bolt-on rockets with four seconds of fuel, tethered balloons, powder kegs, crates and iron balls.
- **Joints that carry real load.** Every rivet measures the force and the twist it holds and glows from brass to red as it nears its limit; overload it and it shears. Build a truss and you can read the load path in the colours.
- **Six challenges and a free yard.** Fly cargo over a gorge, keep a tower standing through an earthquake, knock lanterns off a far tower, land a glass orb in one piece, bridge a brook for a granite wagon, and demolish a condemned tower with as few kegs as you can. Each has a budget, and spending less earns more stars.
- **Build, break, rewind.** The drawing board snaps to a grid and to beam ends, shows a costed ghost of what a click will build, and undoes any edit. One key sets the yard live; one key rewinds it to the blueprint you drew.

## How to play

| | |
| --- | --- |
| Mouse | drag to lay beams, springs and ropes; click to place parts; right-click erases; right-drag pans; wheel zooms |
| `1` to `0` | pick a part or tool; `H` hand, `Del` eraser, `Q` / `E` rotate, `Z` undo |
| `Space` | set the yard live, or rewind to the drawing board (`R` also rewinds) |
| `A` / `D` | drive the motor wheels |
| `W` | fire the rockets |
| `X` | light the kegs |
| `T` | slow motion |

While the yard is live you can grab anything with the mouse and throw it.

## How it is built

Everything under `game/` is the game; nothing is fetched and nothing is compiled. The scripts are plain (classic) scripts that `game/index.html` loads in order, so the game runs from `file://` as well as from a server.

- `game/src/physics/` is the engine: rigid bodies, SAT collision with clipped manifolds, a warm-started sequential-impulse contact solver, and weld, pivot, motor, spring and rope joints that report their load.
- `game/src/parts/` and `game/src/build/` are the part catalogue, the blueprint (the design as plain data) and the build tools.
- `game/src/yard/` assembles a blueprint into a live world and runs the machines: rockets, balloons, motors, kegs, splitting planks.
- `game/src/challenges/` holds the challenges and how each is judged.
- `game/src/render/`, `game/src/ui/` and `game/src/audio/` draw the yard, the toolbar and the HUD, and synthesise every sound.

The screenshots in `screenshots/` are frames the game itself rendered: each `?shot=` scene in `shots.json` builds a contraption through the same blueprint calls the tools make and plays the real simulation forward to its moment. `node tools/take-screenshots.mjs` renders them again in headless Chrome.

## Run it

Double-click `game/index.html`: it plays straight from disk, with no server. Or serve it:

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. To write the hand-in the way the grader does: `MAKEFUN_OUTPUT_DIR=out node main.ts`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=7hs2a1rc&utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300) · AI agents build software for cash rewards</sub>
