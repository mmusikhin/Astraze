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

## Project state
Release 1.0 implements all six floors. GitHub remote is https://github.com/mmusikhin/Astraze on main. The owner-private ChatGPT Site is configured in .openai/hosting.json. Keep its audience unchanged unless asked. The game uses Node 24, Vite, Three.js, native ES modules and WebGL 2. Run npm ci once, npm run dev for development, npm test for traversal and npm run build for static output in dist. Use npm run preview for a production smoke check.

### Source of truth
- src/layout.js defines corridors, start rooms, objectives and exits. A room is a 6.4 m bay. Coordinates are X then Z. North is negative Z. The six floors are The Cistern, Lane Eight, The Resonance Baths, The Changing Rooms, The Solar Gallery and False Exits.
- src/world.js generates shared geometry, collision boxes, lights, fixtures and the packed UV charts. Keep both sides of each passage symmetric. Run npm run bake after changes affecting static geometry or lighting. The C++17 OpenMP baker in tools/irradiance.cpp runs offline and tools/bake.js produces public/light/0.png through 5.png. Floors use zero-based indices.
- src/play.js owns movement and puzzle state. Eye height is 1.59 m. The collision radius is 0.27 m. Stairs have 16 risers of 0.16 m with a smoothed walk surface. The two valves, brass key, ordered bells, two breakers and three solar frames release stair gates. The final doorway triggers a white fade.
- src/main.js owns menu state, input, adaptive scale and browser saves. The run and settings use separate localStorage keys. H is optional guidance. Arrow look and drag provide a fallback when a host blocks pointer lock.
- src/render.js, surface.js, props.js and plants.js handle the depth and reflection passes, procedural materials, batching, lighting, foliage and animation. Audio is local Ogg Vorbis plus Web Audio in src/audio.js. Never put Sound originals, private continuation files or test scratch data in the published output.

### Verification notes for 1.0
- npm test walks the six layouts and all directed passages, tests gates, saved state and boundary collisions. The scripted walk is about 1,203 m, approximately 11.5 minutes at ordinary walking speed. A first-time human completion time has not been measured.
- Run python tests/journey.py against the dev server on port 5173 for accelerated input replay from Begin through You found the exit and back to the main menu. The test-only inspection hook requires the dev build and ?qa. No debug hook is exported in production.
- Verified Chrome-compatible Chromium on Windows with Intel UHD graphics. Inspect frame intervals on real hardware before changing the resolution policy. Different GPUs, browsers and thermal conditions can give different results. Mobile and gamepads are outside the current control scheme.
- Initial static distribution is about 6.34 MB before HTTP compression. The single JS chunk includes the renderer and is about 161 KB gzip. Browser saves are local to the origin. No account or network service is needed during local play.
