# ASTRAZE

## Standing instructions
Read this file before starting every request in this repository. Update it in the same change whenever the design, implementation, constraints, tests, release or known issues change. Keep the current facts here even across new chats. Speak Russian to the owner in chat. Write all game text, repository files, documentation, code comments and commits in English.

For each completed change request, review the diff, run relevant checks and make one logical commit with a descriptive English subject. Push that commit to the configured GitHub remote, normally origin/main, and verify the remote hash. Keep unrelated work out of the commit. Never force-push. If blocked, record what is left and report it accurately. Do not make empty commits for questions. For game UI, use the opengame-gui search_screens tool for references.

## Design contract
- ASTRAZE is an original single-player Three.js first-person browser escape game. Target 10 to 15 minutes on a blind first run. Reward observation and route choice, avoid long empty runs, compulsory waiting, combat and jump scares.
- Climb from flooded tiled vaults through swimming halls and strange interiors into a sunlit meadow maze. The atmosphere moves from cold, enclosed and reverberant to warm, overgrown and open. A bright doorway washes out the image and reveals black English text on white.
- Keep the English UI minimal. Show a cursor in menus only. Use pointer lock for mouse look, WASD, Shift, E and Escape. Restore input safely on pause, focus loss and resume.
- Target modest computers and a folder under 300 MB. Track delivery size separately from development tools. Prefer measured frame times, a scalable render resolution, precomputed diffuse light, merged static meshes, local compact assets and per-floor resource lifetimes. Avoid claims about untested hardware.

## Implementation plan
1. Establish connected original layouts, sightlines and reachable interactions. Use metres, eye height about 1.6 m, wall openings at least 1.6 m wide and stairs with supported landings. Verify the routes with collision enabled.
2. Bake static lighting for arches, tiles, columns, stairs and windows. Use a reflected camera, ripples, water absorption and animated caustics below. Move to skylights, plaster, framed art, grass and flowers above.
3. Build the exploration loop, varied environmental puzzles, audio transitions, save/resume, restrained camera movement, reactive props and the final exposure transition.
4. Inspect the actual browser frames, walk the route, check input and saves, profile and tune. Document run and build commands, deliver a static web build, publish to ChatGPT Sites when available and push to GitHub.

## Research and references
- [OpenAI game development workflow](https://developers.openai.com/blog/how-to-build-games-with-astra) for reference-led iteration, custom water and browser checks.
- [Three.js batching](https://threejs.org/manual/pages/optimize-lots-of-objects.html) and [shadow cost](https://threejs.org/manual/pages/shadows.html) for the rendering budget.
- [Astra Games](https://astra-games.ycombinator.com/) and [Afterlight](https://afterlight-piscine-des-ormes.openai.chatgpt.site/) for the target level of atmosphere and exploration. Use the owner's ten reference images for visual direction. Keep all layouts and assets original or appropriately licensed.
- [DICE on first-person motion](https://www.ea.com/amp/news/the-world-from-faiths-perspective) and [Xbox Accessibility Guideline 117](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/117) inform the walking camera and the option to disable motion.

## Project state
Release 1.2 implements all six floors, two-way stairways and the second realism revision. GitHub remote is https://github.com/mmusikhin/Astraze on main. The owner-private ChatGPT Site is configured in .openai/hosting.json. Keep its audience unchanged unless asked. The game uses Node 24, Vite, Three.js, native ES modules and WebGL 2. Run npm ci once, npm run dev for development, npm test for traversal and npm run build for static output in dist. Use npm run preview for a production smoke check. Run npm run portable to rebuild outputs/ASTRAZE.html for offline play.

### Source of truth
- src/layout.js defines corridors, start rooms, objectives and exits. A room is a 6.4 m bay. Coordinates are X then Z. North is negative Z. The six floors are The Cistern, Lane Eight, The Drainage Hall, The Changing Rooms, The Solar Gallery and False Exits.
- src/world.js generates shared geometry, collision boxes, lights, fixtures and the packed UV charts. Keep both sides of each passage symmetric. Run npm run bake after changes affecting static geometry or lighting. The C++17 OpenMP baker in tools/irradiance.cpp runs offline and tools/bake.js produces public/light/0.png through 5.png. Floors use zero-based indices.
- src/play.js owns movement and puzzle state. Eye height is 1.59 m. The collision radius is 0.27 m. Stairs have 16 risers of 0.16 m with a smoothed walk surface. The two valves, brass key, three drainage pumps, two breakers and three rotating landscapes release stair gates. The final double doors open into a walkable garden. Exposure increases with distance through the doorway.
- src/main.js owns menu state, input, adaptive scale and browser saves. The run and settings use separate localStorage keys. H is optional guidance. Arrow look and drag provide a fallback when a host blocks pointer lock.
- src/render.js, surface.js, props.js and plants.js handle the depth and reflection passes, procedural materials, batching, lighting, foliage and animation. Audio is local Ogg Vorbis plus Web Audio in src/audio.js. Never put Sound originals, private continuation files or test scratch data in the published output.

### Changes in 1.2
- All five stairways work in both directions. The active floor and its two neighbors can share one WebGL renderer. Keep the cross transform in src/play.js identical for the player's movement and the preview camera. Lane Eight and the Drainage Hall have raised dry entry treads. Their water must not extend into the stairwell.
- A run now includes a per-floor table of completed actions and frame turns. Old saves treat earlier floors as solved. The Drainage Hall reuses the three progress bits from the former bell puzzle as three independent pump circuits. Each started pump reduces the water level by a third. The last pump releases the flood lock. Dry rings settle on the floor.
- Use the drawn key trail and numbered float to signpost the Lane Eight objective. Press H for a heading. The contextual E prompt and objective get a short, dark backing. Keep handwritten arrows, eyes and other ink directly on the walls in src/ink.js, separate from the framed art in src/prints.js.
- src/finish.js handles hardware reflections, paint wear and the view through the windows. The cistern glazing uses a panoramic photograph with an approximate parallax offset. It has no explorable exterior. src/materials.js loads shared local maps. See [CREDITS.md](CREDITS.md) for all nine maps, the [Afterlight technical reference](https://developers.openai.com/showcase/afterlight) and product references.
- The six lighting atlases were rebuilt. Surface charts share irradiance at arch and pier edges. The skylight shafts use the alpha channel in the reduced-resolution bloom pass. Lamp highlights use stationary room coordinates. Faulty diffusers and local illumination run on the game clock. Wading produces alternating directional wakes, foam and short ballistic sprays. Tile sounds use just the first impact from each clip.
- The roof has full-width openings at garden junctions. Vegetation uses fixed roots with no camera-driven height changes. src/visibility.js clips lines of sight through connected rooms to skip hidden foliage and fittings. Tree trunks, bent leaves, grass clumps and flower heads use photographs with procedural geometry. Keep over-wall treetops visible.
- Keep owner-only hosting on the existing Site. Its separate build wrapper pins the exact public GitHub revision. Update that pin when publishing a release. Never commit hosting credentials.

### Verification notes for 1.2
- Run npm test for the 17 Node tests. They cover every directed connection and full solution, atlas sizes, gates, save state, geometry, movement, collision, buoyancy, dry landings, both directions of travel, all six pump orders and visibility. The scripted solution is approximately 1,210 m or 11.5 minutes at ordinary walking speed. Blind human completion time has not been measured.
- With npm run dev serving port 5173, run python tests/journey.py for the real menu, input and end-to-end replay, including descending and returning up all five staircases. Run python tests/revisit.py to test the previous save format, stationary lamp cycle, saving after a descent, resuming with the key and wading. The inspection hook is only available in development with ?qa.
- Chromium on Windows with Intel UHD graphics passed the route replay and offline launch checks. At High, 1366 x 768, one short headless movement sample per floor averaged 37 to 55 FPS during loading on a 60 Hz session. Median frame intervals were around 17 ms. Longer frames still occur during shader compilation and buffer uploads. Timing varies substantially with hardware and browser conditions. Auto and Performance are available for slower systems. Mobile and gamepads are outside the current control scheme.
- The static distribution is around 8.36 MB before HTTP compression. The self-contained HTML is around 10.92 MB. The JS chunk includes Three.js and is around 190 KB gzip. Browser saves are local to the origin. No external runtime service is required.
