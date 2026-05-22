/**
 * Tailwind config — produces synfluencer-tailwind.css.
 *
 * Replaces the prior `<script src="https://cdn.tailwindcss.com">`
 * runtime build (which Tailwind's own docs say is for prototyping
 * only and which shipped ~3MB of unused utilities + leaked every
 * visit to a third-party CDN).
 *
 * Build:
 *   cd build-tailwind && npm run build
 * Output:
 *   ../django-backend/assets/synfluencer-tailwind.css
 *
 * The output is content-scanned, tree-shaken to ONLY the utility
 * classes actually used in our HTML + JS, and minified. Bump
 * tailwindcss in package.json if you need a v4 feature.
 *
 * NB: any future utility class that isn't already present in
 * synfluencer.html / .js will require a rebuild before it
 * renders. Catch this in code review.
 */
module.exports = {
  content: [
    "../django-backend/synfluencer.html",
    "../django-backend/feed.html",
    "../django-backend/profile.html",
    "../django-backend/portal.html",
    "../django-backend/studio.html",
    "../django-backend/command.html",
    "../django-backend/synfluencer.js",
    "../django-backend/synfluencer-mobile.js",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans:    ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Playfair Display"', 'serif'],
        mono:    ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        ink:      '#050505',
        coal:     '#0a0a0a',
        hairline: '#1f1f23',
        blood:    '#ff0033',
        ember:    '#ff1744',
        wine:     '#7a0019',
        pink:     '#ff0088',
        pinkHot:  '#e11d8a',
        pinkSoft: '#ff5cb8',
        bone:     '#f5f5f5',
      },
    },
  },
  plugins: [],
};
