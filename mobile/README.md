# Synfluencers Mobile

Native iOS (Swift / SwiftUI) + Android (Kotlin / Jetpack Compose)
apps that consume the same Django backend as the web SPA.

## Repo layout

```
mobile/
├── API.md          ← Backend API contract — read first
├── DESIGN.md       ← Shared visual system (colors, type, components)
├── README.md       ← (this file)
├── ios/            ← Swift / SwiftUI app
│   ├── README.md
│   └── … (Xcode project)
└── android/        ← Kotlin / Compose app
    ├── README.md
    └── … (Gradle project)
```

## v1 scope (locked)

Four user flows must work for both platforms before the App Store /
Play Store submission:

1. **Auth** — sign in / sign up (JWT, reused from web)
2. **Feed (read-only)** — view posts from the Django `/api/posts` endpoint
3. **Marketplace** — browse + create listings + send inquiries (`/api/listings*`)
4. **Push notifications** — APNs (iOS) + FCM (Android) on new inquiries, likes, follows

Everything else (DM, live streaming, posting from mobile, settings,
profile editing) is v1.1+.

## Why native + not Expo?

Trade-off accepted: 3-4 months of work vs Expo's ~3-4 weeks, in exchange
for max-quality look + feel, full platform integration (LiveActivities,
Widgets, etc.), and the credibility a real native app carries on a
luxury brand. If we hit a scope crisis we can re-evaluate.

## Backend dependency

Both apps point at the same Django backend served at:
- Production: `https://synfluencers.com`
- Local dev: `http://localhost:8000` (or your machine's LAN IP for device testing)

No mobile-specific backend changes are required for v1 — the existing
endpoints already accept JWT bearer auth and return JSON shapes the
apps consume directly. See `API.md` for the contract.

## Setting up locally

You need:
- macOS with Xcode 15+ (iOS dev)
- Android Studio Hedgehog (2023.1)+ with API 34 SDK installed
- Apple Developer Program membership ($99/yr) — required to ship to TestFlight
- Google Play Console account ($25 one-time) — required to ship to Play Internal Testing

Then follow the per-platform READMEs in `ios/` and `android/`.

## Branding assets

Source assets live at the repo root in `/assets/`:
- `sinfluencer-icon.png` (1024×1024 base — both stores need this resized)
- `sinfluencer-logo.png` (header logo)
- `sinfluencer-mark.svg` (loading / splash)

For app icons specifically, both platforms need an icon set generated
from the 1024×1024 base:
- iOS: AppIcon.appiconset (20+ sizes for various device + UI contexts)
- Android: adaptive icon (foreground + background layers)

Use **Bakery** (Xcode) and **Icon Kitchen** (web) respectively, or
ImageMagick scripts in `mobile/scripts/` (TBD).
