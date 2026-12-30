# ASTRAZE credits

The architecture, floor layouts, props, wall drawings, geometric flower petals, illustrations and shaders were made for ASTRAZE. The sound recordings and original score were generated with Sound. The game uses [Three.js](public/three-license.txt).

## Photographic materials

The turf colour and surface normals in `ground.webp` and `groundNormal.webp` use [Grass 004 by ambientCG](https://ambientcg.com/view?id=Grass004), a procedural CC0 material. The remaining WebP textures come from [Poly Haven CC0 assets](https://polyhaven.com/en/license). Cutouts combine the original diffuse and opacity maps. The geometry is built in the game.

| Local map in public/material | Source | Contributors |
| --- | --- | --- |
| metal.webp | [Green Metal Rust](https://polyhaven.com/a/green_metal_rust) | Rob Tuytel |
| tiles.webp | [Dirty Tiles](https://polyhaven.com/a/dirty_tiles) | Matterfield and Jenelle van Heerden |
| paint.webp | [Peeling Painted Wall](https://polyhaven.com/a/peeling_painted_wall) | Dimitrios Savva |
| rosette.webp | [Weed Plant 02](https://polyhaven.com/a/weed_plant_02) | Rob Tuytel and Rico Cilliers |
| grass.webp | [Grass Medium 01](https://polyhaven.com/a/grass_medium_01) | Rob Tuytel and Rico Cilliers |
| daisy.webp | [Flower Gazania](https://polyhaven.com/a/flower_gazania) | James Ray Cock and Jenelle van Heerden |
| leaves.webp and bark.webp | [Tree Small 02](https://polyhaven.com/a/tree_small_02) | Rico Cilliers |

The diffuse atlases and room reflection probes in `public/light/` were traced from the game's architecture. The water illumination map in `public/material/caustic.png` comes from the periodic wave simulation in `tools/caustics.js`.

## Visual and engineering references

- [Poolrooms at Level 37](https://backrooms-pantheon.wikidot.com/level-37) and [Liminalcore](https://store.steampowered.com/app/3107900/Liminalcore/) were visual references for the submerged arches, tiled surfaces and overhead light.
- [WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices) informed the use of merged draws and reduced-resolution buffers.

- [Thomas Ricouard's Afterlight walkthrough](https://x.com/Dimillian/status/2131676819099361417/video/1) and [technical write-up](https://developers.openai.com/showcase/afterlight) informed the relationship between light, material colour, roughness and reflections.
- [AstralPool ladder catalogue](https://www.fluidra.rs/pdfs/AstralPool_2020_EN.pdf#page=44) and [Penco locker catalogue](https://www.pencoproducts.com/media/1094/lockercatalog_web.pdf#page=18) informed the proportions of the fittings.

No reference-game code, art or recordings are bundled.
