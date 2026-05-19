//
//  Color+Brand.swift
//  SynfluencersIOS
//
//  Brand color palette. Values mirror /mobile/DESIGN.md exactly —
//  when web's synfluencer.css changes a token, this file must be
//  updated in lockstep so iOS / web / Android stay visually
//  identical.
//
//  Usage:
//      Text("Hello").foregroundStyle(Color.brand.pink)
//      Rectangle().fill(Color.brand.coal)
//

import SwiftUI

extension Color {
    /// The brand palette. Namespaced so call sites read
    /// `.brand.pink` (clear) instead of `.pink` (clashes with
    /// SwiftUI's stock `Color.pink`).
    enum brand {
        // ── Base ────────────────────────────────────────────
        /// Root background. `#050505`.
        static let ink     = Color(hex: 0x050505)
        /// Surface gradient top stop. `#0a0a0a`.
        static let coal    = Color(hex: 0x0a0a0a)
        /// Dividers / card borders. `#1f1f23`.
        static let hairline = Color(hex: 0x1f1f23)
        /// Default text. Off-white, never pure white. `#f5f5f5`.
        static let bone    = Color(hex: 0xf5f5f5)

        // ── Pink accent (primary) ──────────────────────────
        static let pink     = Color(hex: 0xff0088)
        static let pinkHot  = Color(hex: 0xe11d8a)
        static let pinkSoft = Color(hex: 0xff5cb8)

        // ── Blood accent (secondary / destructive) ─────────
        static let blood    = Color(hex: 0xff0033)
        static let ember    = Color(hex: 0xff1744)
        static let wine     = Color(hex: 0x7a0019)

        // ── Text-on-dark opacity tiers ─────────────────────
        /// Body copy. `.bone` at full opacity.
        static let textPrimary   = Color(hex: 0xf5f5f5)
        /// Subheadings, card meta. 70% bone.
        static let textSecondary = Color(white: 0.96, opacity: 0.7)
        /// Inline labels, timestamps. 50% bone.
        static let textTertiary  = Color(white: 0.96, opacity: 0.5)
        /// Placeholders, disabled. 40% bone — fails WCAG AA for
        /// body copy, restrict to metadata.
        static let textMuted     = Color(white: 0.96, opacity: 0.4)

        // ── Convenience gradients ──────────────────────────
        /// Pink CTA gradient — top→bottom `pink → pinkHot`.
        static let pinkCtaGradient = LinearGradient(
            colors: [pink, pinkHot],
            startPoint: .top, endPoint: .bottom
        )
        /// Card surface gradient — top→bottom `#111 → coal`.
        static let cardGradient = LinearGradient(
            colors: [Color(hex: 0x111111), coal],
            startPoint: .top, endPoint: .bottom
        )
    }
}

// MARK: - Hex init

extension Color {
    /// Construct a Color from a 24-bit RGB hex (e.g. `0xff0088`).
    /// Alpha is always 1.0 — use `.opacity(_:)` for transparency.
    init(hex: UInt32) {
        let r = Double((hex >> 16) & 0xff) / 255.0
        let g = Double((hex >>  8) & 0xff) / 255.0
        let b = Double( hex        & 0xff) / 255.0
        self.init(.sRGB, red: r, green: g, blue: b, opacity: 1.0)
    }
}
