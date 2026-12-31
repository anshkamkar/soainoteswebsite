# Third-party assets

All files below are stored in this repository. The site loads them from its own
`/assets/...` paths and does not hotlink to any third-party host at runtime.

## Central spine model — `models/human-spine.glb`

- **Title:** Human Spine (High Detail, Light variant)
- **Source:** https://grab3d.com/models/anatomy/human-spine
- **Author / publisher:** Grab3D
- **Licence:** CC0 1.0 Universal (public domain dedication)
  — https://creativecommons.org/publicdomain/zero/1.0/
- **Original format:** GLB (binary glTF 2.0), light variant, 357,725 triangles
- **Origin note (from the publisher):** AI-assisted base mesh and textures
  (Meshy), then cleaned up, scaled and checked in Blender.
- **Changes made for this site:** welded and simplified to 160,972 triangles
  with meshoptimizer (gltf-transform), textures and UVs removed, re-materialled
  as polished chrome in Three.js. Geometry is unchanged in proportion and
  orientation.
- **Local licence copy:** `models/human-spine-LICENSE.txt`

## Studio HDRI — `env/studio_small_09_2k.hdr`, `env/studio_small_09_1k.hdr`

- **Title:** Studio Small 09
- **Source:** https://polyhaven.com/a/studio_small_09
- **Author / publisher:** Poly Haven
- **Licence:** CC0 1.0 Universal (public domain dedication)
  — https://creativecommons.org/publicdomain/zero/1.0/
- **Original format:** Radiance HDR (equirectangular), 2K and 1K versions used
  as downloaded and filtered through Three.js PMREM at runtime.
