# NeuroCitySim

Called NeuroRacer until December 2026, hence `NR` in the code and `nr3d.` in saves; leave those.

Browser project: cars evolve neural networks that learn to drive. Three modes: **Train** (evolution lab on circuits), **Race** (player against evolved brains), **City** (taxi, robotaxis, living traffic, driving school).

## Rules that must hold

- `index.html` must work by double-clicking it (file://). So: no ES modules, no build step, no server, no CDN. Scripts are classic `<script>` tags in dependency order.
- AI, physics, sensors, traffic and routing are hand-written. Three.js is for rendering only.
- The owner likes Train and Race simple and as they are. New big features go in their own tab.
- `classic/` is the original 2D version. Never edit it. `BUILD_PLAN.md`, `DEPENDENCY_GRAPH.md` and `MODULE_REFERENCE.md` describe that old code, not this.
- Do not commit unless asked.

## Layout

- `src/core/`: the engine. Pure JS with no DOM, because it runs in the page, in a Blob worker and in Node. Every file is `NR.define(function (NR) { ... })`. `kernel.js` joins those functions' source text to build the worker, so a core module must not close over anything outside its own function.
  - Circuits: `track` (road coordinates s, d) → `vehicle` (shared physics) → `traffic`, `neat`, `pilot` → `trainer`, `race`
  - City: `city` (map, lanes, signals, routes) → `outskirts` (river, bridges, mountain road, hill station; bending lanes and heights) → `citysim` (traffic, people, drivers) → `depot` (the emergency services: stations, the fleet, the way out and home, police, arrests) → `citylife` (junctions without lights, closed streets, passengers and rides; adds to `CitySim.prototype`) → `drawbridge` (the bridge that opens, gates, ship) → `onfoot` (off-duty driving, the player on foot) → `cableway` (the cable car ring, its line of people and passengers) → `crew` (solid trees and lamps, the lamp repair crew) → `crash` (cars thrown and flipped) → `footpath` (people find a way round cars) → `emergency` (fire, and fire engines, ambulances and cranes sent by the size of the accident) → `casualty` (people hit, bystanders, medics) → `cityschool` (evolution and driving test)
  - `worker`: message loop for both the trainer and the school
- `src/view/`: `sift` (draws only the instances in view, cuts big fixed meshes into chunks), `cars`, `environment` (sky, weather), `landscape` (circuits), `view` (renderer, cameras, effects), `landmarks` (the sights), `river` (water, reflections, bridges, boats, monster), `mountain` (terrain, road, tunnel, hill station, cable car), `cableway` (cables, pylons, pier, cabins and the people who use them), `drawbridge` (its towers, leaves, gates and ship), `barriers` (bollards and rails wherever a car is stopped), `footprint` (where a person can walk, read off the models), `depot` (the four stations, posts in their gateways), `repair` (falling lamps, the crane truck and crew), `rescue` (crane trucks, ambulances and fire engines at an accident, their crews, stains), `blaze` (flames, water, debris), `pictures` (a pictogram per sight, for signs and maps), `lumen` (the mountain's floodlights; its shader part is always in the mountain's materials, switched off by a uniform), `signposts` (road signs: the way to places, warnings, chevrons), `farlights` (points of light for lamps and cars too far away to draw), `sightseeing` (clear camera spots at sights, and photos), `cityscape` (static city), `cosmetics` (what the garage sells, and closed-street props), `cityview` (adds city drawing to `View.prototype`)
- `src/ui/`: `charts`, `brainview`, `tracks`, `audio` (all synthesised), `radio` (City music), `honours` (the achievements list and what may be counted), `vault` (garage catalogue, money, achievements, signed save, `NR.lock`), `awards` (achievements window and pop-up, picture book), `shop` (the garage dialog), `keys` (the list of keys), `citymap` (corner map and big map), `citymode` (the City tab)
- `src/app.js`: settings, Train and Race screens, title screen, input, main loop
- `src/data/`: generated brains. Do not hand-edit; use the tools below.

Adding a core file means adding it to **both** `index.html` and `tools/load-core.js`.

## Conventions

- Metres, seconds, radians. Simulation (x, y, angle) maps to scene (x, 0, y) with `rotation.y = -angle`. Y points down the map, so the driver's right is angle + 90°.
- Physics always steps by `NR.DT` (1/60 s). Views interpolate from `px, py, pa`.
- City directions: 0 east, 1 south, 2 west, 3 north. Right-hand traffic.
- Brains have no rain input. In the wet `feel()` makes their speed sense read higher (`WET`), which is what slows them down.
- `CitySim.look()` is the only perception code: everyday traffic, brains and the careful driver all use it.
- City brains have 11 inputs (`NR.CITY_INPUTS`) and 2 outputs; `NR.cityGenome` upgrades older 9-input saves. Circuit brains have 14 and 2. Changing either list invalidates saved and shipped brains, so retrain.
- Everyday traffic runs on rails but its pedals come from a city brain (`teachTraffic`), behind a small hand-written emergency reflex. A brain only gets that job if it passes `School.roadTest`.
- Sights are listed in `city.js` (`SIGHTS`, with the block each one replaces) and built in `landmarks.js` (`BUILD`, +z faces the taxi stop). A new sight needs an entry in both. They sit inside existing blocks, so streets and brains are unaffected.
- A taxi bump in the live city becomes a `snapshot()`, which the driving school replays as a lesson.
- Traffic lights: `city.setLights("all" | "few" | "off")`. The school and its exam always use "all"; the live city defaults to "few". At junctions without lights `mayEnter()` hands out turns, and brains see a refusal as a stop line. Pedestrians only cross where there are lights.
- Closed streets live in `sim.shut` (lane ids) and only appear when `sim.hazards` is on. Anything that picks or plans a lane must respect `shut`, and `close()` must keep the city joined up.
- Rides are timed and priced by road distance (`NR.rideTime`, `NR.fare`). Choose stops with `spot()`, which measures by road, not in a straight line.
- Everything new lies east of the old ring road, so old lanes keep their ids. `new NR.City(7, { east: false })` is the old town alone: the school and its exam use that, which keeps brain scores comparable.
- Driving is 2D everywhere. Height is for drawing only: `city.ground(x, y)` is the road or bridge, `city.terrain(x, y)` the mountain, `view.lift(x, y, a)` height and slope of a car. `Bend` lanes answer the same calls as straight ones (`at`, `pace`, `project`). Taxis may stop only on `city.kerbs`.
- Passengers on foot are `sim.riders` (`walkOut()`, `stepRiders()`); the waiting one is drawn from `job.at`. Near misses emit `shout`, jumps emit `scare`, both with the `person`.
- Money lives in `NR.Vault` private fields and is saved signed, with a spare copy (`nr3d.city.career`, `career2`, `id`). Change it only through `ride`, `buy`, `fine`, `find`, `see`, `snap`, `note` and `wear`. Never put the vault, the sim or the view on a global, and never add a debug hook: `NR.lock()` at the end of `app.js` removes `NR.Vault` and freezes `NR` and every prototype. So nothing may assign to `NR` or a prototype after load, and an instance property may not share a method's name. This cannot stop someone who rewrites the code; only a server could.
- `sim.draw` is the opening bridge (null in the school). Its lanes have `gate`, the place to stop; `bridgeShut()` says whether to. It lifts only when `onBridge()` is empty and all gates are down. Nothing may be placed on those lanes while it is shut.
- `d.roam` means off duty: `d.job` is null, so code that reads a job must allow for that. `sim.walker` is the player on foot; their taxi is held by `d.out`.
- A wall a car can hit needs something to see there: `barriers.js` in town, the rails and fences in `mountain.js` up the hill. Mark meshes people step over with `userData.low`, terrain with `userData.land`.
- `view.walker`, `view.gaze` (the monster) and `view.sight` take over the camera in every mode, see `freeCamera()`. `cityscape.sees(a, b)` says how far a camera can go before a building.
- The cable car is `sim.cable` (null in the school). `city.cableway()` holds its shape: `place(t)` gives a cabin's spot and floor height, and both the sim and the view use only that. Cabins never stop, so a line of five clears within 20 s (tested). The player joins with `joinCable(skip)` (E, or Q to skip the line) from anywhere `cableSpot()` is true and walks there along `walker.path`; `showTip()` shows those keys. Waiting they have `walker.queue`, riding `walker.cabin`, getting out `walker.leaving`; code that moves or hits the walker must allow for those. The fine is `vault.fine()`.
- `view.passing` is the camera over the water while the ship goes through, set by `watchShip()` when the player is stopped at the gate. It ends on any driving input.
- Road signs work out their arrows with `city.plan()`, so a new sight appears on them by itself. Their posts are solid: the third list from `cityscape.posts()`.
- Where things live in the City screen: left panel is the current job only, right panel is everything about the AI (tabs `data-pane`), bottom bar opens things, `#cityMenu` holds settings. Keep the left panel that way. An element styled by id with `display` needs its own rule to stay hidden outside City.
- The monster comes up only through `river.call()`, when somebody is at the water, `river.due` has passed (5 to 7 minutes after the last time) and `clearWater()` finds no boat there. While it is up, boats stop short of it. Nothing else may start it.
- `d.gazing` stops the taxi during the monster scene and pauses the tour passenger's wait, so whatever sets it must clear it (`endGaze()`).
- `stepCar` inputs `coast` and `hand` are only set for a person in the city. Brains and races keep the physics they were trained on.
- Achievements: a new one is a line in `honours.js`; if it counts something new, call `vault.note(key)` where that happens. The vault works out what is won and pays. `news()` hands wins to the pop-up once.
- Photos are saved as `nr3d.album.<sight id>` (JPEG data URLs, checked on reading). Which places pay is in the vault (`PLACES`); a new sight needs an entry there too.
- `sim.real` switches on crash physics and casualties. Only the live city sets it; the school, exams and road test keep the simple bump, so brain scores stay comparable. A car off its rails has `c.wreck`, a person who was hit has `p.hurt`: code that moves or reads either must allow for that. `c.alarm` is the car alarm, only after a serious crash (`NR.SERIOUS`). Crash weights are tuned and tested: at 50 km/h a hit only shunts a car, rolling starts with a side hit at about 65-70 km/h. Above `WILD` (11.8 m/s of change) `launch()` makes any car tumble and slide. A shunted car sorts itself out (`mild()`, `putBack()`).
- `respond()` in `emergency.js` is the only place that sends help. It groups wrecks and hurt people into scenes and sends one to three of each truck (`sim.rescues`), which go from job to job with `nextJob()`. Order: fire engine, ambulance, crane. A crane may not reach further than `NR.ARM`; beyond that the car rides on its deck (`cargo`). A burnt car is replaced elsewhere by `renew()`, which for a taxi makes a new `d.car`.
- The emergency services are `city.depot` (null in the old town alone) and `sim.fleet`, 13 units with a bay each. A truck on a job is `unit.q`, the same object as in `sim.rescues` or `sim.crews`. It must always drive: `wayFor()` plans from where it is, `sendHome()` takes it back, `parkUnit()` is only for one that has reached its bay. Never place or remove a truck in sight. Where nobody can see it (`unseen()`, 190 m) it is a `ghost`: 34 m/s and through traffic, so help arrives in time. On the way home (`easy`) it has no siren and obeys the lights. `wreck.own` is the player's taxi rolling; nobody is sent for it.
- Lanes with `depot` (Ada Ave past the stations) have no parked cars, taxi stops or closures. Ask `city.depot.clear(x, y)` before putting anything on the pavement.
- The bridge: three `hurry` warnings 13 s apart, then `callPolice()`, `arrested()` and `NR.BRIDGE_FINE`. Only for a person driving, not the autopilot. It ends at once when they leave the bridge.
- `sim.help` false (City options, "Keep it quiet") sends nobody; `clearFar()` puts things right once `player`, `walker` and `watched` are all far away.
- Anyone who leaves their line on foot must use `footpath()`, or they walk through cars.
- On screen an accident says only "Help is on the way". The owner does not want a commentary.
- Only a person at the wheel can hurt people, above `NR.HURT` (7.5 m/s); slower, they jump clear and shout. The player's own taxi is pushed and spun; only from a change of speed above 15 m/s does it roll (`overturn()`), and it always ends on its wheels.
- A new or changed key goes in `KEYS` (`src/ui/keys.js`) and in the README tables.
- A new sight also needs a pictogram in `pictures.js`.
- Trees and lamps reach the sim from the page: `sim.setPosts(...cityscape.posts())`. The school has none (`sim.posts` null), so brains never train with them. Everything is 2D, so trees above the tunnel are left out.
- Training: `neat.care` (0 before the first lap, then up to 1) makes children more like their parents, aims drills at recent crash spots and puts a price on crashing. `neat.stride` steers towards 4 in 5 surviving. With `care` 0 evolution must behave as it always did, or hard tracks stop being solved.
- Worker frames carry `clock`; `playback()` in `app.js` shows them a moment late on an even clock. Drawing frames as they arrive makes cars stutter.
- In shaders, never give `pow` a negative base: one NaN pixel turns the whole picture black through the bloom.
- Garage items are for looks only. A new item needs an entry in `SHOP` (`vault.js`) and drawing code in `cosmetics.js`.
- Security: a Content-Security-Policy in `index.html` allows only our own script files. So no inline scripts, `on...=` attributes, `style=` attributes or `innerHTML`; build DOM nodes and use `textContent`. A new outside service must be added to the policy. `vercel.json` holds the headers a meta tag cannot set.
- Ride notes (`sim.fault`) are things somebody did, "running a red light": `NR.rideNote()` puts them in a sentence.
- A click outside a menu or dialog closes it. Dialogs get a `cancel` event first, as with Escape.
- Speed: instanced lists that are spread over the map go through `NR.sift(mesh, far)`. After that the whole list is in `mesh.full`; write there or through `setInstance`. Big fixed meshes (8,000 triangles up) are cut up by `NR.chunkAll()`, and their matrices are frozen; set `userData.moves` on one that changes. Trucks in their bays are drawn as one batch per kind (`yard()` in `rescue.js`). Keep an eye on draw calls as well as triangles: each costs the processor time. The sky is drawn last, bloom at half size. `every()` in `app.js` holds the picture to 60 fps, and to half of that behind a dialog, when paused or in "Cool and quiet".
- The radio is the only part that uses the internet, and only after the user picks something. Everything else must work offline.
- localStorage keys start with `nr3d.`; validate anything read back (`NR.validGenome`, `validDef`).
- Audio only starts after a click or key press (a browser rule). The title screen exists to collect that press.

## Commands

```bash
node --test tests/                              # engine tests, about 30 s
node tools/train.js [gens] [track] [seed]       # rivals → src/data/brains.js
node tools/train-city.js [gens] [seed] [file]   # city brains → src/data/citybrains.js; seeds vary a lot, try several
```

To check visuals, drive installed Chrome with puppeteer-core against the file:// URL with `--enable-gpu --use-angle=d3d11 --ignore-gpu-blocklist`. The page starts on the title screen: click `[data-start=train|race|city]` first. Nothing is exposed to the console, so serve a copy of `app.js` with `NR.lock();` replaced by `window.T = { view, city, vault, setMode }; NR.lock();`.

Target: 60 fps on integrated graphics (Radeon iGPU). Instance anything that repeats.
