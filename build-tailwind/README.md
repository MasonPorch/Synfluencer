# Tailwind build pipeline

This folder builds `assets/synfluencer-tailwind.css` — the
content-scanned, tree-shaken, minified Tailwind utility bundle
that `synfluencer.html`, `feed.html`, and `portal.html` load
instead of the prior CDN script.

## Why

Previously every page loaded `https://cdn.tailwindcss.com`:
- **3 MB** of unused utilities shipped to every visitor
- Render-blocking script in `<head>`
- Tailwind's own docs say the CDN build is **prototyping only**,
  not production
- Supply-chain risk (no SRI hash, mutable upstream)
- Privacy: every page-view leaked to a third-party CDN

The self-hosted build is **~21 KB**, served from the same origin,
cacheable, and contains only the classes we actually use.

## Rebuild

```bash
cd build-tailwind
npm install   # first time only
npm run build
```

The output lands at `../django-backend/assets/synfluencer-tailwind.css`.
Commit that file along with whatever HTML/JS change introduced the
new utility classes.

## When to rebuild

Any time you add a Tailwind utility class to one of these files
that isn't already used elsewhere:

- `django-backend/synfluencer.html`
- `django-backend/feed.html`
- `django-backend/profile.html`
- `django-backend/portal.html`
- `django-backend/studio.html`
- `django-backend/command.html`
- `django-backend/synfluencer.js`
- `django-backend/synfluencer-mobile.js`

The CLI tree-shakes; if a class isn't in the scanned `content`
files, it won't be in the output, and your HTML will look unstyled
for that specific class.

## CI / Auto-rebuild — TODO

Today's flow is manual. A future Railway / GitHub Actions hook
could run `npm run build` on every push that touches the scanned
files and commit the result. Not built yet.
