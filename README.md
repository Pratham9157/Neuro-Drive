# NeuroCitySim

**Train AI drivers. Race them. Then take on the city.**

Watch a crowd of cars teach themselves to drive in a 3D city, see why they make each decision, then race the best one yourself.

Every part of the AI is written from scratch in plain JavaScript: the neural networks, the evolution, the sensors and the physics. Three.js draws the picture and does nothing else.

**[Play it in your browser](https://neurocitysim.vercel.app)**. No install, no account. It wants a computer with a keyboard.

| Mode | What you do there |
|---|---|
| **Train** | Watch 150 cars go from crashing into walls to driving full laps, and see why they steer the way they do |
| **Race** | Drive against the brains that came out of it, including your own |
| **City** | Run a taxi, let a brain drive it, see the sights, climb the mountain, wait for the bridge, ride the cable car, get out and walk |

## Start here

1. Open the game and choose **City**. The taxi is already driving itself.
2. Press `W` to take the wheel, and `T` to hand it back.
3. Press `K` at any time for the list of keys, or click **Keys** at the top.

## Run it on your computer

Download the folder and double-click `index.html`. There is nothing to install and it works offline. You need a browser with WebGL 2, such as a current Chrome, Edge or Firefox.

## Keys and shortcuts

The same list is in the game: press `K`.

**Everywhere**

| Key | Does |
|---|---|
| `K` | List of keys |
| `C` | Change the camera |
| `H` | Hide everything on screen (Train and City) |
| `[` `]` | Left and right panel (Train and City) |

**Train**

| Key | Does |
|---|---|
| `Space` | Pause or carry on |
| `N` | Skip to the next generation |
| `B` | Sensor beams |
| `M` | Corner map |

**Race**

| Key | Gamepad | Does |
|---|---|---|
| `W A S D` or arrows | Left stick, `RT`, `LT` | Steer, accelerate, brake |
| `Space` | `B` | Handbrake |
| `Shift` | `A` | Nitro |
| `R` | | Back on the road |
| `P` or `Esc` | | Pause |

**City, driving**

| Key | Does |
|---|---|
| `W A S D` or arrows | Drive. Takes the wheel from the autopilot |
| `Space` | Handbrake |
| `T` | Autopilot on or off |
| `R` | Back on the road |
| `1` `2` `3` | Take another ride request |
| `E` | Get out of the stopped taxi, or back in |
| `V` | Car vision: see what the brain sees |
| `F` | Watch the next robotaxi |
| `P` or `Esc` | Pause |

**City, on foot**

| Key | Does |
|---|---|
| `W A S D` | Walk |
| `Shift` | Run |
| Drag, scroll | Look around, closer or further away (also from the car) |
| `R` | Jump back to the taxi |
| `E` at the cable car | Join the line, or leave it again |
| `Q` at the cable car | Skip the line, which costs $100 |
| `C` in the cable car | See it from inside or from outside |

**City, windows**

| Key | Does |
|---|---|
| `M` | Big map. Click a sight to be driven there |
| `G` | Garage |
| `B` | Picture book |
| `J` / `N` | Music / next song |

## Train

150 cars start with random brains and mostly crash. The ones that get furthest have children, and driving appears. On the Harbour Ring, expect first laps after roughly 15 to 20 generations, which takes well under a minute at Max speed.

- **Evolution that grows brains.** This is NEAT: it tunes connection weights and also adds neurons and connections. Similar brains form species, shown by car colour.
- **Live brain view.** See the leader's network fire, with a plain sentence for each decision, such as "Braking hard because of a wall 31 m away ahead".
- **Sensor beams** glow orange in proportion to how much they drive the current decision.
- **Progress, species, ancestry and log** tabs show how the champion came about.
- **1× to Max speed.** Training runs in a background worker, so the picture stays smooth, and it carries on while you race.
- **Practice drills.** Between generations every brain also drives short drills from random spots, so cars meet corners they cannot reach yet. The time limit grows until a full lap fits the track.
- **More of them survive.** Once a lap works, children change less and the practice drills start just before the places where others crashed lately, so the same accident stops coming back. The left panel shows how many made it. When the lap record stands for a while, a few bolder generations look for a faster line.
- **Transfer.** Start a new track from your current champion, or export a brain to a file and import it elsewhere.

## Race

Race Rookie, Pro and Ace, which are snapshots of one evolution run at different ages, plus your own trained AI. Everyone has the same car and physics. Blue canisters on the road refill nitro; drifting, slipstreaming and near misses add a little. Your best run comes back as a ghost.

## City

A living city with 92 everyday cars, and people who wait, cross and jump clear. You run a taxi in it, and so do six robotaxis. Each one is a small evolved brain.

- **Autopilot.** A brain takes fares by itself. Steer at any moment to take the wheel, and press `T` to hand it back.
- **Pick the driver.** Newborn, Learner and Graduate are one evolution run at three ages. Let the newborn drive once.
- **Car vision.** The road shows the planned route, which turns red as the brain brakes, the line it means to stop at, and a box around each thing it has noticed. The bright box is what it is reacting to.
- **Driving school.** Evolve your own city brain in the background. Every generation's best sits a fixed driving test, scored against a hand-written careful driver. When yours improves, it takes over your taxi on the spot. Start from random brains, or from the Graduate.
- **Learning from crashes.** When a self-driving taxi bumps another car, the seconds before it are saved and replayed as a lesson for the whole class.
- **Traffic learns too.** The 92 everyday cars use an evolved brain for their pedals. Once yours beats the Graduate and passes a road test with 85 copies of itself, every car in the city switches to it.
- **Explore.** Goes off duty: no requests, drive anywhere. Stop near a sight to look at it.
- **Get out and walk.** Stop and press `E`. `W A S D` to walk, `Shift` to run, drag to look around. Walk up to the sights, along the piers or over the bridges. `R` jumps back to the taxi.
- **The cable car.** Park at the hill station, walk up to it, press `E` to join the line and ride over the cliff and the river to the old town and back. You look around from inside, other people ride along, and you get out where you got in. The line moves on within 20 seconds. Skip the line with `Q` and everybody shouts, and it costs you $100.
- **The river.** Four bridges cross it: an old stone one, an iron arch, a red suspension bridge and the Harbour Bridge, which opens in the middle for a tall ship. Its gates close, it waits until nobody is left on it, lifts, and comes down again. Do not park on it: after three warnings the police fetch you, which costs $500 and leaves you outside their station. Boats and yachts sail past, and at night the city lights reflect in the water. Drive along the river near the Monster Lookout and something may surface: your taxi stops, people point, and it roars. Something else floats near one of the bridges that fans of the original project will recognise. Spotting either pays a one-time reward.
- **The mountain.** Cross the Harbour Bridge, go through the tunnel and climb the hairpins to the hill station, 96 m up. People ask for rides up there and back down, and the Summit Viewpoint looks over the whole city.
- **People.** Passengers walk to the car, open the door and get in, then get out and walk away. Anyone you nearly hit at low speed shouts at you.
- **Rides.** While your taxi is empty you see three more requests and can swap to any of them. Some people are in a hurry and pay more, some need a stop on the way, and some change their mind half way. The time allowed for a full tip depends on the distance.
- **Traffic lights** can be everywhere, at a few busy junctions, or off. Where there are none, cars take turns. A note warns you of a red light ahead, of the opening bridge, and of a repair crew.
- **Crashes have consequences.** Cars you hit are shoved, spun or rolled over. At very high speed they tumble and slide a long way, and your own taxi rolls too before it lands on its wheels. After a serious crash help comes, one to three of each truck depending on how bad it is. Medics get people out and take them to hospital, then a crane puts the cars back on their wheels. Some cars catch fire: a fire engine comes first, pulls people out and puts it out, and the wreck is carried off. A burnt robotaxi starts again in another part of the city. Hit a person at speed and they are knocked out, which costs you four stars. If you would rather not hear sirens, choose `Keep it quiet` under Options: nobody comes, and everything is put right once you have driven away.
- **Emergency services.** The fire department, hospital, police station and maintenance yard stand side by side along Ada Ave, on the west edge of the old town. Every truck you meet comes from its own bay there and drives back to it.
- **Trees and lamps are solid.** A tree stops you. A street lamp breaks and falls over; a crew with a crane arrives from the maintenance yard, closes the road, and mends it in about 20 seconds.
- **Closed streets.** Police, roadworks and burst pipes close a street for a minute or two, and routes change to go round it.
- **Picture book.** Stop at a sight, or walk up to it, and its photo goes on a page of your book. The first photo of each of the 16 places pays. `Take me there` on an empty page sends the autopilot.
- **Achievements.** 76 of them, for rides, ratings, long runs, sights, walking, mischief, training and racing. Each pays a little taxi money. The Awards button at the top lists them.
- **Garage.** Spend your fares on paint, exhaust flames, underglow, snowfall, northern lights, or a floodlit mountain, and more. Looks only. Money and items are saved in your browser, signed, so an edited save is thrown out and the last real one comes back.
- **Music.** Press `J`. Pick a station or search for free full-length songs from [Audius](https://audius.co), paste a Spotify or YouTube link, or play your own files. Spotify only plays whole songs if this browser is logged in to Spotify Premium; otherwise it sends short samples. YouTube links work once the game is on a website, not from a double-clicked file. This is the only part that needs the internet.
- **Rides or tours.** Choose at the top of the taxi panel: normal rides, a short tour of 5 sights, or the grand tour of all 16: a waving robot statue, a rocket, a working clock tower, a stadium, hot-air balloons and more. Your passenger gets out at each one. Wait nearby until they say they are ready; drive off and you have to go back for them.
- **Finding your way.** The corner map follows the taxi. Press `M` for the big map with every street, bridge and sight named; click a sight to be driven there. Boards before junctions point to the mountain and the nearest sights.
- **Fares.** After each ride a receipt shows the fare, the tip, the time and what cost you stars. Red lights, bumps and scaring people cost stars, and stars decide the tip.

## Tracks

Three circuits, a 9 km expressway with traffic, random tracks, and a freehand editor that checks your drawing can be driven. Your tracks are saved by name and can be renamed or deleted in the track list. Time of day and rain apply everywhere. Rain cuts grip for you and the AI.

## Putting it online

The game is plain files, so any static host works: upload the folder as it is. `vercel.json` adds security headers on Vercel, and `.vercelignore` leaves out tests, tools and notes. There is no server, no account and no secret key. Progress lives in each player's own browser. The save is signed and the game hands nothing to the browser console, so editing the stored money or typing into the console does not work. Someone determined enough to rewrite the game's own code on their computer still can; only a server that keeps the score could stop that. Nothing they change can reach another player.

## How the code is laid out

```
index.html, css/app.css
src/core/      The engine. No browser code, so it runs in the page, a worker and Node.
  kernel.js      Module registry; also builds the worker, which file:// pages cannot load normally
  track.js       Closed-loop tracks, road coordinates (s, d), wall beams, track checks
  vehicle.js     Car physics and collisions
  traffic.js     Expressway traffic and lane changes
  neat.js        Genomes, mutation, crossover, species, ancestry
  pilot.js       Sensors, brain, and the "why" analysis
  trainer.js     One generation after another
  race.js        Human against brains
  city.js        City map, lanes, signals, route planning
  outskirts.js   East of the old town: river, bridges, mountain road, hill station
  drawbridge.js  The bridge that opens, its gates and its ship
  onfoot.js      Explore mode, walking
  cableway.js    The cable car, the people in line and riding in it
  crew.js        Solid trees and lamps, and the crew that mends lamps
  depot.js       The four stations, their trucks and the way there and back, the police
  crash.js       Cars thrown about and rolled over
  footpath.js    How people find their way round cars
  emergency.js   Fires, fire engines, ambulances and cranes
  casualty.js    People hit by a car, bystanders, medics
  citysim.js     City traffic, people, taxis and their brains
  citylife.js    Taking turns at junctions, closed streets, rides and tours
  cityschool.js  City evolution and the driving test
  worker.js      Message loop around the trainer and the school
src/view/      Three.js scene: car models, sky and weather, city, sights, cameras, effects
src/ui/        Money and saves (vault.js), achievements and picture book, garage, charts, brain view, track editor, sound, city music, the list of keys, the City tab
src/data/      Pre-trained brains, written by the two training tools
src/app.js     Ties it together
classic/       The original 2D version, unchanged
```

## Development

```bash
node --test tests/          # engine tests
node tools/train.js 160     # retrain the rivals (several minutes)
node tools/train-city.js    # retrain the city drivers
```

Distances are metres and the simulation always advances in steps of 1/60 s, so results do not depend on your monitor's refresh rate. Everything you save stays in your browser's local storage.

## License

MIT. Three.js is bundled in `vendor/` under its own MIT license.
