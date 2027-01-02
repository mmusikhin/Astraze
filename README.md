# ASTRAZE

![The flooded arcade in ASTRAZE](docs/title.jpg)

A first-person escape game for desktop browsers. Wade through a submerged building, follow the occasional hand-painted arrow and find a way up through six floors. Near the roof, wildflowers grow where the water used to be.

[Play ASTRAZE](https://astraze.tiledpearl256.chatgpt.site/) in a desktop browser. Anyone with the link can play without signing in.

## Play

Use a WebGL 2 browser with hardware acceleration, a keyboard and a mouse. Select **Begin** to capture the pointer and start audio. Headphones help you hear the change in acoustics from room to room.

| Control | Action |
| --- | --- |
| W A S D | Walk |
| Mouse or arrows | Look around |
| Shift | Run |
| H | Briefly show the next direction |
| Esc | Pause and release the pointer |

Open [Settings](docs/settings.jpg) from the start or pause menu. **Look smoothing** eases into a turn, even during a fast mouse sweep. When you stop moving the mouse, the camera slows to a stop at the exact angle you aimed for. At 100% this takes up to 135 ms. The horizon stays level. Set it to 0% for direct mouse look.

**Walking motion** controls the rise and fall of each step, the sideways shift between feet and a slight change in field of view when running. The motion is stronger when running and softer in water. Set it to 0% for a steady view. Both controls default to **100%** unless your system requests reduced motion, in which case both start at zero. **Reset defaults** leaves your saved run untouched.

Graphics quality starts on **High**. **Auto** displays the active tier and resolution scale. Each slider shows its current value. Use the arrow keys to make small adjustments.

The only goal is to find the exit. Every staircase is open in both directions. Take as many detours as you like. The direct walk takes about eight minutes if you already know the way. A first visit may take longer.

The game saves your position in this browser while you walk and when you pause. Continue restores your position, including on a staircase. A new game replaces that browser's saved run. Finishing clears the run and preserves preferences.

![The Cistern](docs/cistern.jpg)

## Run locally

Use Node.js 24 and npm. The checked-in lightmaps and sound files are ready to use.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. To test the static production build, run the following commands.

```sh
npm test
npm run build
npm run preview
```

For a self-contained offline copy, run `npm run portable` and open `outputs/ASTRAZE.html` in a browser. Saves are local to the browser and location.

Serve the contents of `dist/` over HTTP. Assets are relative to the game and can also be hosted under a subpath. No game server or external media endpoints are required.

## Rendering and sound

- Three.js renders the architecture in metres. A custom offline ray tracer calculates area lighting, skylight shadows and diffuse bounces. Each floor uses one diffuse atlas and one compact set of room reflections. The cistern is tiled up to the ceiling. Three recessed light wells cast shafts across the submerged steps. Glazed edges and brushed metal react to the viewing direction. Both sides of each stair landing have a live view. A shared coordinate transform preserves the camera, stride and speed when walking in either direction. Some fluorescent fixtures switch off and restart on their own schedules.
- A reflected camera and the main depth buffer drive the water. The sky in each indoor light well stops at the upper rim. Near the pool wall, wave distortion tapers with the depth of the submerged surface. The return pipe sits below the water and appears only through refraction. Light refracted through a simulated wave field makes moving patterns on the floor and walls. Footsteps push water sideways, leaving spray and a broken wake. The foam and droplets respond to local light. Floating rings drift under contact. The water stays at a fixed depth on each floor. In the Drainage Hall, two shallow steps separate the flooded bays from the dry deck.
- Short turf with surface relief, curved blades, seed stalks and broad leaves share the floor lighting. A contact map shades the base of each plant. Daisies have separate bent petals around a raised centre. The renderer reuses geometry and [local materials](CREDITS.md) throughout each floor. Plants keep their roots and height as you move. The renderer follows sightlines through openings to skip occluded rooms in both the main view and its reflection. It updates the index buffers only when the visible set changes. Grass covers the changing rooms, the gallery and the roof. The lower meadow has short grass and small pale flowers. Spires of purple flowers and taller stems give way to poppies in the sun. Auto quality adjusts resolution according to recent frame intervals. Performance mode sets a fixed lower internal resolution.
- The original ambient score, pool and garden soundscapes, and footstep recordings were made with Sound. Web Audio handles loop crossfades, filtering, room reverb and footsteps. Separate recordings cover wading, grass and dry tile. Sound starts after a user gesture.

![The Solar Gallery](docs/gallery.jpg)

![The rooftop meadow](docs/roof.jpg)

<details>
<summary>The Changing Rooms</summary>

![A grassy corridor with a handwritten exit arrow](docs/meadow.jpg)

![Looking down at the flowers beside the lockers](docs/flowers.jpg)

</details>

<details>
<summary>The last passage (ending spoiler)</summary>

![A bare concrete passage at the edge of the meadow](docs/passage.jpg)

Walk toward the light. The exposure follows your position. Until the last few steps you can turn back and explore again.

</details>

## Changing levels

Read [AGENTS.md](AGENTS.md) first. Edit the graph in `src/layout.js` and the geometry in `src/world.js`. After changing static surfaces, light positions, atlas packing or baked materials, rebuild the affected lightmaps and reflection probes.

```sh
npm run bake
npm run bake -- 1 4
```

The second command rebuilds only the second and fifth floors. Run `node tools/caustics.js` separately to regenerate the water texture. Baking requires MSVC with the C++ desktop workload on Windows or g++ with OpenMP on Linux. Building or playing the checked-in game does not require C++.

The Node tests check directed passages, matching doorway widths, collision boundaries, direction signs, stair routes, legacy saves, wall joints, atlas dimensions, skylight geometry and stable plant placement. The optional browser run uses Python with Playwright and its Chromium installation. With Vite running on port 5173, run `python tests/journey.py` from the project root. It accelerates the game clock and drives the real movement and camera handlers. It crosses each staircase in both directions. It is unsuitable for performance measurement. Run `python tests/revisit.py` to check a legacy save, lights with the camera still, saving after a descent, resuming on the stairs and backing away from the final light.

Run `python tests/settings.py` to check the controls, keyboard focus, persistence, reduced motion and pointer-locked turns. The Node tests compare turn speed and stopping behaviour across frame rates and check how the camera moves with each step.

Run `python tests/reflections.py` to check two short sprints through the cistern for white flashes along the waterline. It also checks the skylight, the clearance above the submerged return pipe and the brightness of a running footstep in shadow.

Run `python tests/frame_times.py` for a short High preset sample of the six starts at 1366 x 768. It prints frame interval percentiles in milliseconds, draw calls and submitted triangles. Compare runs at the same refresh rate. These are browser animation timings and include neither cold startup nor a full traversal.

See [credits and material sources](CREDITS.md). Three.js is distributed under the [MIT license](public/three-license.txt). All screenshots in this document come from the browser game.
