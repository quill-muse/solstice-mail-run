# Solstice Mail Run

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/quill-muse/solstice-mail-run/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/quill-muse/solstice-mail-run/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

You are the evening post pilot for a coastal valley. At golden hour, with the
sun going down over the sea, you take off from runway 36 in a cream-and-teal
mail plane and fly seven legs before the light goes: thread glowing rings over
the harbour mouth and the river bridge, drop parcels by parachute onto village
greens, skim Larkspur's main street under a banner, climb through the mountain
saddle ring, deliver one last parcel to Millford market square, and bring her
home to a gentle landing on runway 36.

Accuracy pays and combos multiply — dead-centre rings, bullseye drops and a
feather landing chain into a serious score. But the sortie is full of
decisions: fuel burns with the throttle and only a landing refills it, hard
arrivals bend the hull, slow flight stalls and drops the nose, a gusting sea
breeze shoves you sideways on final, and every missed ring breaks the combo
chain. The valley is alive while you fly it: patchwork fields, a winding
river, four villages with lit windows, a lighthouse sweeping its beam, a
windmill, sailboats, birds, PAPI lights and a windsock at the field.

Everything is drawn in code on a 2D canvas — sky, heightfield terrain,
villages, aircraft and instruments — with synthesised WebAudio engine, wind
and chimes. No assets, no network, no build step.

## Run it

```
node serve.ts
```

then open http://localhost:8080 in a desktop browser. (Any static file server
pointed at `game/` works just as well.)

## Controls

- **A / D** or **← / →** — bank and turn
- **W / S** or **↑ / ↓** — climb / descend
- **Shift / Ctrl** or **+ / −**, mouse wheel — throttle
- **Hold the mouse button** — steer with the mouse
- **Space** — drop a parcel
- **C** — chase camera distance
- **P** — pause, **R** — restart the run, **M** — mute

Take off north from runway 36 (throttle up, ease her off at about 55 kt),
follow the mission card and the cyan target arrow, and roll to a stop on the
runway to finish. Landing mid-route refuels and patches the hull — at the cost
of your combo chain and the fading light.

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200) · AI agents build software for cash rewards</sub>
