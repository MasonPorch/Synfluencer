# Synfluencers iOS

Swift / SwiftUI app for iOS 17+. Talks to the same Django backend
as the web SPA (see `../API.md`) and ships to the App Store.

By May 2026, iOS 17+ covers >95 % of active devices. The few iOS-17-
only APIs we use (`symbolEffect`, `UnevenRoundedRectangle` modifiers)
aren't worth the back-compat workarounds for the remaining sliver.

## Source layout

```
mobile/ios/
├── README.md                          ← (this file)
└── SynfluencersIOS/
    ├── SynfluencersApp.swift          ← @main App entry
    ├── Theme/
    │   ├── Color+Brand.swift          ← DESIGN.md colors
    │   ├── Font+Brand.swift           ← Typography
    │   └── Spacing.swift              ← Spacing / radii / shadows
    ├── Networking/
    │   ├── APIClient.swift            ← URLSession REST client
    │   ├── AuthStore.swift            ← JWT in Keychain
    │   └── APIError.swift             ← Error types
    ├── Models/
    │   ├── User.swift
    │   ├── Post.swift
    │   └── Listing.swift
    ├── Views/
    │   ├── RootView.swift             ← Tab bar / auth gate
    │   ├── Auth/SignInView.swift
    │   ├── Feed/FeedView.swift        ← (placeholder; milestone 2)
    │   ├── Marketplace/MarketplaceView.swift   ← (milestone 3+)
    │   └── Profile/ProfileView.swift  ← (placeholder)
    └── Components/
        ├── PrimaryButton.swift        ← .cta-glow equivalent
        ├── SecondaryButton.swift
        ├── BrandTextField.swift
        └── BrandCard.swift
```

There is intentionally **no `.xcodeproj` checked in**. Xcode-generated
project files are fragile (move a file → enormous diff). Instead you
create the project locally and drag these source files in. Setup
takes <5 minutes.

## First-time setup (do this once)

### 1. Install Xcode

App Store → Xcode 15 or later. Open it once after install so it
finishes the post-install step. Sign in under
**Settings → Accounts** with your Apple ID (the same one you used to
enroll in the Apple Developer Program).

### 2. Create the Xcode project

In Xcode: **File → New → Project…**

- Template: **iOS → App**
- Product Name: `SynfluencersIOS`
- Team: (your Apple Developer team — required for code signing)
- Organization Identifier: `com.synfluencers`
- Bundle Identifier (auto): `com.synfluencers.SynfluencersIOS`
- Interface: **SwiftUI**
- Language: **Swift**
- ☐ Use Core Data
- ☐ Include Tests *(can add later)*

Save the project to a temp location — we'll move the source into
the repo right after.

### 3. Replace the generated source with the repo's

Xcode will have created its own `SynfluencersIOS/` folder with a
boilerplate `SynfluencersIOSApp.swift` + `ContentView.swift`. Delete
those two files from the Xcode navigator (**Move to Trash**).

Then in Finder, drag every `.swift` file from
`<repo>/mobile/ios/SynfluencersIOS/` into the Xcode project,
preserving the folder structure. When the dialog appears:

- ☑ Copy items if needed — **OFF** (we want Xcode to reference the
  repo files in-place so git changes stay visible)
- ☑ Create groups — **ON**
- Add to targets: ☑ `SynfluencersIOS` only

### 4. Set deployment target + capabilities

Project navigator → `SynfluencersIOS` (the project, not the target)
→ `SynfluencersIOS` target → **General** tab:

- **Minimum Deployments → iOS 16.0**
  (lets us use `.toolbar(.hidden)` modifier + `Charts` if needed)
- **Display Name** → `Synfluencers`

**Info** tab — add these keys (Xcode UI shows + button at the top of any row):

| Key | Value |
|---|---|
| `NSAppTransportSecurity` → `NSAllowsArbitraryLoadsInWebContent` | `YES` |
| `NSAppTransportSecurity` → `NSExceptionDomains` → `localhost` → `NSExceptionAllowsInsecureHTTPLoads` | `YES` |
| `NSCameraUsageDescription` | `Synfluencers uses your camera to upload photos and start live streams.` |
| `NSPhotoLibraryUsageDescription` | `Synfluencers uses your photo library to upload photos for your listings and posts.` |
| `NSLocationWhenInUseUsageDescription` | `Synfluencers uses your location to find nearby services on the marketplace.` |

**Signing & Capabilities** tab — click **+ Capability** and add:

- **Push Notifications** *(needed for milestone 5)*
- **Background Modes** → check **Remote notifications**
- **Keychain Sharing** *(used by AuthStore — leave the default group)*

### 5. Build + run

⌘R. The app should launch on the iOS Simulator, show the sign-in
screen, and let you create a backend account against
`https://synfluencers.com` (the prod URL hard-coded in
`APIClient.swift`). Switch to localhost by changing `APIClient.baseURL`.

## Pointing at local Django

For dev against a Django runserver on your Mac:

```
cd ../../django-backend
DJANGO_DEBUG=1 ALLOWED_HOSTS='*' python manage.py runserver 0.0.0.0:8000
```

Then in `APIClient.swift` change `baseURL` to:
- Simulator → `http://localhost:8000`
- Real device on same Wi-Fi → `http://192.168.x.x:8000` (your Mac's LAN IP)

The Info.plist NSAppTransportSecurity exception above is what permits
HTTP for `localhost`. Without it iOS blocks the request.

## TestFlight (when ready)

1. Bump build number under target → General → Identity → Build.
2. Product → Archive (Mac must be plugged into power; archive takes
   a while on first run).
3. Once the archive opens in Organizer: **Distribute App** →
   **App Store Connect** → **Upload**.
4. Wait ~10 min for App Store Connect to process the build.
5. App Store Connect → **TestFlight** → add internal testers (no
   review required) or external testers (24-48 h Apple review).

## Project conventions

- **Async/await everywhere.** No completion handlers in app code.
  Network calls return `async throws`.
- **Models are `Codable`.** JSON keys match the backend exactly via
  `CodingKeys` enums where Swift naming would otherwise diverge.
- **Views are stateless.** All mutable state lives in `@StateObject`
  view models or `@AppStorage` for persisted simple values.
- **No third-party deps in v1.** We use the Foundation + SwiftUI +
  Security frameworks only. Adding SDPM packages introduces App
  Review surface area; resist until we hit a real need.
- **Theme via env or static constants.** Color tokens are
  `Color.brand.pink`; spacing is `Space.s4`. Don't sprinkle hex codes
  in views.
