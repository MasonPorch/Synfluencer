# Synfluencer 3D Landing Page

Cinematic Next.js landing page with React Three Fiber, GSAP, and post-processing.

## Setup

```bash
cd synfluencer-3d
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

## Stack
- **Next.js 14** (App Router)
- **React Three Fiber** + **@react-three/drei** + **@react-three/postprocessing**
- **GSAP** for cinematic animation timelines
- **Framer Motion** for UI transitions
- **Zustand** for animation phase state
- **Tailwind CSS** for layout/UI

## Animation Sequence
| Time     | Phase      | Description                                      |
|----------|------------|--------------------------------------------------|
| 0–0.4s   | Loading    | Loader screen with progress bar                  |
| 0.4–2.5s | Pole       | Red metallic pole rises with sparks + scan beam  |
| 2.5–5s   | DNA        | Double helix strand emerges from pole            |
| 5–12s    | Characters | 6 team cards enter with energy bursts            |
| 12s+     | Text       | "THE PORTAL FOR INFLUENCERS" letter-by-letter    |

## Adding Real Character Photos / GLB Models
- Drop `.glb` files into `public/models/`
- Replace `CharCard` in `character-group.tsx` with `<useGLTF>` loader
- Assign `mixer.clipAction(animations[0]).play()` for idle

## Adding Real Profile Photos for Syndicate
- Place photos in `public/photos/` (aubrey.jpg, adam.jpg, etc.)
- In `syndicate-scene.tsx`, use `useTexture('/photos/aubrey.jpg')` 
  and apply as `map` on the `OrbitalProfile` circle mesh material

## Deployment
```bash
npm run build
npm start
```
Compatible with Vercel, Railway, or any Node host.
