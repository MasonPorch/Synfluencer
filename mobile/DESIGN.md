# Synfluencers Mobile — Design System

This is the shared visual language for iOS + Android. Every token
below has an iOS Swift constant + an Android Compose theme entry so
the apps look identical pixel-for-pixel.

When the web (`/synfluencer.css`) changes a brand color or typography
stack, this doc + both apps need updating. Treat web as the source of
truth — these constants are derived from the existing pink + blood-red
luxury palette.

---

## Brand voice (just so design decisions stay consistent)

- **Luxury, not loud.** Restraint over flash. Negative space matters.
- **Editorial, not corporate.** Display fonts. Italic emphasis.
- **Sharp, not soft.** 12-14px corner radii on cards, 999px (pill) on chips.
- **Dark mode first.** The brand IS dark. There is no light mode in v1.
- **Pink (`#ff0088`) is the accent, not the base.** Reserve for CTAs, prices, active states.
- **Blood-red (`#ff0033`) is the secondary accent.** Reserve for warnings, alerts, hot CTAs.

---

## Color palette

Pure values — no semantic names like "primary" / "secondary". Use the
brand names directly so designers + devs talk the same language.

### Base (background + surface)
| Token | Hex | Use |
|---|---|---|
| `ink` | `#050505` | Root background. Below everything. |
| `coal` | `#0a0a0a` | Surface gradient top stop. Tab bars. |
| `hairline` | `#1f1f23` | Dividers, card borders. |
| `bone` | `#f5f5f5` | Default text. Off-white, never pure white. |

### Accent (pink)
| Token | Hex | Use |
|---|---|---|
| `pink` | `#ff0088` | Primary CTA. Active chip. Price text. |
| `pinkHot` | `#e11d8a` | Pressed / hover state of `pink`. Gradient bottom stop. |
| `pinkSoft` | `#ff5cb8` | Eyebrow text. Secondary highlights. Map markers. |

### Accent (blood)
| Token | Hex | Use |
|---|---|---|
| `blood` | `#ff0033` | Warning. Destructive CTA. Hot badge. |
| `ember` | `#ff1744` | Pressed state of `blood`. |
| `wine` | `#7a0019` | Deepest red. Borders on `blood`-themed cards. |

### Text on dark
| Token | Hex / rgba | Use |
|---|---|---|
| `text-primary` | `#f5f5f5` (`bone`) | Body copy. Headings. |
| `text-secondary` | `rgba(245,245,245,0.7)` | Subheadings. Card meta. |
| `text-tertiary` | `rgba(245,245,245,0.5)` | Inline labels. Timestamps. |
| `text-muted` | `rgba(245,245,245,0.4)` | Placeholders. Disabled. |

WCAG AA notes:
- `rgba(245,245,245,0.4)` on `#050505` = 3.5:1 — **fails AA** for body text but passes for inline labels / metadata only.
- For any user-facing copy, use `text-primary` or `text-secondary`.

---

## Typography

Three font stacks. Both apps ship them as system bundles + remote
fallbacks.

| Stack | Family | iOS Name | Android Resource | Use |
|---|---|---|---|---|
| `display` | Playfair Display | `PlayfairDisplay-Black-Italic` | `R.font.playfair_display_black_italic` | Section titles. Hero copy. Always italic + black weight. |
| `sans` | Inter | `Inter` (system fallback `-apple-system`) | `R.font.inter_regular` | Body. Buttons. UI chrome. |
| `mono` | JetBrains Mono | `JetBrainsMono-Regular` | `R.font.jetbrains_mono_regular` | Eyebrow text. Prices. Tags. Anything that should feel "data". |

### Type scale

Px values; both apps convert to platform-native units (iOS pt, Android sp).
Line-height ratios derived (×1.0 to ×1.6 depending on size).

| Token | Size | Weight | Family | Use |
|---|---|---|---|---|
| `display-xl` | 56 | 900 italic | display | Landing hero. Section openers. |
| `display-lg` | 40 | 900 italic | display | View titles. |
| `display-md` | 28 | 900 italic | display | Modal titles. Card cluster headers. |
| `title-lg` | 22 | 700 | sans | Card group titles. |
| `title-md` | 18 | 700 | sans | List section headers. |
| `body-lg` | 16 | 400 | sans | Primary copy. |
| `body-md` | 14 | 400 | sans | Card descriptions. Default UI. |
| `body-sm` | 12 | 400 | sans | Metadata. Labels. |
| `eyebrow` | 11 | 500 | mono, uppercase, +0.22em letter-spacing | "✦ Section · Two ✦" labels. |
| `mono-md` | 14 | 700 | mono | Prices ($1.2k). Influence scores. |
| `caption` | 11 | 400 | mono | Timestamps. ID-like data. |

---

## Spacing scale

Multiples of 4. Use the named tokens, not raw numbers, in code.

| Token | Value |
|---|---|
| `space-1` | 4 |
| `space-2` | 8 |
| `space-3` | 12 |
| `space-4` | 16 |
| `space-5` | 20 |
| `space-6` | 24 |
| `space-8` | 32 |
| `space-10` | 40 |
| `space-12` | 48 |
| `space-16` | 64 |

Padding / margin defaults:
- Screen edge padding: `space-5` (20) on phone, `space-8` (32) on tablet.
- Card internal padding: `space-4` (16).
- Stack gap between sections: `space-8` (32).
- Stack gap between list rows: `space-3` (12).

---

## Corner radii

| Token | Value | Use |
|---|---|---|
| `radius-sm` | 8 | Inputs, small chips. |
| `radius-md` | 12 | Form fields. Compact cards. |
| `radius-lg` | 14 | Card photos. App badges. |
| `radius-xl` | 18 | Listing cards. Modal panels. |
| `radius-full` | 999 | Pills. Avatars. Chip filters. |

---

## Shadows / glows

Native shadows are expensive on Android. Use these tokens sparingly —
mostly on CTAs and hover-equivalent states.

| Token | Definition | Use |
|---|---|---|
| `glow-pink` | `0 16px 40px -14px rgba(255, 0, 136, 0.45)` | Hover state of cards. Pink CTA press. |
| `glow-blood` | `0 14px 36px -12px rgba(255, 0, 51, 0.6)` | Destructive CTAs. Live badges. |
| `shadow-card` | `0 4px 12px rgba(0, 0, 0, 0.3)` | Static card lift. |

---

## Iconography

- **Font Awesome 6 Pro** on web (`<i class="fa-solid fa-…">`).
- iOS: **SF Symbols** preferred; fall back to a bundled FontAwesome subset for icons SF doesn't cover (TikTok, X logo, etc.).
- Android: **Material Icons** preferred; fall back to a bundled FontAwesome subset.

Don't ship every FA glyph — bundle only the ones in `mobile/icons.txt`
(to be created when we know which icons we use).

---

## Component primitives

Both apps implement these as reusable components with the EXACT tokens
above. Keep their visual treatment in sync.

### Primary CTA (`.cta-glow` on web)
- Background: `linear-gradient(180deg, pink 0%, pinkHot 100%)`
- Text: `bone`
- Padding: `space-3` vertical, `space-6` horizontal
- Radius: `radius-full`
- Shadow on press: `glow-pink`
- Font: `sans`, 14, 700, +0.04em letter-spacing

### Secondary CTA
- Background: `rgba(255, 255, 255, 0.04)`
- Border: 1px `rgba(255, 255, 255, 0.1)`
- Text: `bone`
- Padding: `space-3` vertical, `space-5` horizontal
- Radius: `radius-full`
- Font: `mono`, 13, +0.06em letter-spacing

### Card
- Background: `linear-gradient(180deg, #111 0%, coal 100%)`
- Border: 1px `rgba(255, 255, 255, 0.08)`
- Radius: `radius-xl`
- Padding: `space-4` (16)
- Hover/press: border becomes `rgba(255, 0, 136, 0.45)`, lifts 3px, `glow-pink`

### Chip (filter)
- Inactive: `rgba(255, 255, 255, 0.03)` bg, `rgba(255, 255, 255, 0.08)` border, `text-secondary` text
- Active: `linear-gradient(180deg, pink 0%, pinkHot 100%)` bg, no border, `bone` text, `glow-pink`
- Padding: `space-2` vertical, `space-4` horizontal
- Radius: `radius-full`
- Font: `sans`, 13, +0.04em letter-spacing

### Input field
- Background: `rgba(255, 255, 255, 0.03)`
- Border: 1px `rgba(255, 255, 255, 0.1)`
- Focus border: `rgba(255, 0, 136, 0.45)`
- Padding: `space-3` (12) all sides
- Radius: `radius-md`
- Text: `text-primary`, placeholder `text-muted`

### Modal / sheet
- Background: `linear-gradient(180deg, #0a0a0a 0%, #050505 100%)`
- Border: 1px `rgba(255, 255, 255, 0.06)`
- Radius: `radius-xl` (or platform default sheet radius — bottom sheets stay platform-native)
- Backdrop: `rgba(0, 0, 0, 0.6)` blur 12px
- Close button: top-right `xmark`, 24×24 hit target ≥44

---

## Animation

- Standard timing function: `cubic-bezier(0.22, 1, 0.36, 1)` — "smooth-out".
- Durations: hover 250ms, press 120ms, sheet present 280ms, page transition 320ms.
- Respect `prefers-reduced-motion` / Android's reduce-motion setting — skip non-essential animations.

---

## Asset references

Both apps copy these from `/assets`:

| File | Use |
|---|---|
| `sinfluencer-icon.png` | 1024×1024 base app icon. Both stores need this generated at platform sizes. |
| `sinfluencer-logo.png` | Header logos. ~6:1 aspect ratio. |
| `sinfluencer-favicon.svg` | Tab bar / nav glyphs. Single color (`bone`). |
| `sinfluencer-mark.svg` | Loading / splash hero. |

---

## Platform-specific deviations

A few places where iOS and Android intentionally differ:

- **Navigation chrome.** iOS uses a translucent blur navigation bar; Android uses a Material 3 top app bar (solid `coal`).
- **Tab bar position.** iOS bottom; Android bottom. Same content, both with `bone` icons on `coal` background.
- **Sheets.** iOS modal sheets use the native iOS 16+ detents (medium + large). Android uses Material 3 bottom sheets.
- **Pull-to-refresh.** Both platforms use their native refresh control (system-tinted to `pink`).
- **Back gesture.** Both. Don't fight the platform.
- **Status bar.** Always light icons (because we're always dark).

When in doubt: match the platform's native feel; only override when the
brand really demands it.
