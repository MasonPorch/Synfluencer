//
//  Font+Brand.swift
//  SynfluencersIOS
//
//  Typography stack. Three families:
//    display  →  Playfair Display Black Italic (titles)
//    sans     →  Inter (everything UI)
//    mono     →  JetBrains Mono (eyebrow, prices, captions)
//
//  Custom fonts get bundled into the app via the asset catalog +
//  Info.plist's UIAppFonts. If a custom face isn't bundled the
//  call falls back to the closest system family — body still
//  renders cleanly with -apple-system / system-ui.
//
//  Usage:
//      Text("Title")
//          .font(.brand.displayLg)
//      Text("$1,200")
//          .font(.brand.monoMd)
//

import SwiftUI

extension Font {
    enum brand {
        // ── Display (Playfair) ─────────────────────────────
        static let displayXl = Font.custom("PlayfairDisplay-Black", size: 56)
            .italic()
        static let displayLg = Font.custom("PlayfairDisplay-Black", size: 40)
            .italic()
        static let displayMd = Font.custom("PlayfairDisplay-Black", size: 28)
            .italic()

        // ── Title (Inter) ──────────────────────────────────
        static let titleLg   = Font.system(size: 22, weight: .bold)
        static let titleMd   = Font.system(size: 18, weight: .bold)

        // ── Body (Inter) ───────────────────────────────────
        static let bodyLg    = Font.system(size: 16, weight: .regular)
        static let bodyMd    = Font.system(size: 14, weight: .regular)
        static let bodySm    = Font.system(size: 12, weight: .regular)

        // ── Mono (JetBrains Mono) ──────────────────────────
        /// Eyebrow labels — uppercase, +0.22em letter-spacing.
        /// SwiftUI doesn't expose letter spacing here; apply
        /// `.kerning(2.4)` at the call site (≈0.22em at 11pt).
        static let eyebrow   = Font.custom("JetBrainsMono-Medium", size: 11)
        /// Prices, influence scores.
        static let monoMd    = Font.custom("JetBrainsMono-Bold",   size: 14)
        /// Timestamps, IDs.
        static let caption   = Font.custom("JetBrainsMono-Regular", size: 11)
    }
}

// MARK: - Kerning helper for eyebrow text

extension Text {
    /// Apply the brand's standard `eyebrow` treatment in one call:
    /// uppercase + +0.22em letter-spacing.
    func brandEyebrow() -> some View {
        self
            .font(.brand.eyebrow)
            .kerning(2.4)
            .textCase(.uppercase)
            .foregroundStyle(Color.brand.pinkSoft)
    }
}
