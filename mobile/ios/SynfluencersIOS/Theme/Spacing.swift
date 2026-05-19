//
//  Spacing.swift
//  SynfluencersIOS
//
//  Spacing scale, corner radii, and shadow tokens. Pulled from
//  /mobile/DESIGN.md so iOS / Android / web stay in lockstep.
//
//  Usage:
//      VStack(spacing: Space.s4) { ... }
//          .padding(Space.s5)
//
//      RoundedRectangle(cornerRadius: Radius.xl)
//

import SwiftUI

/// 4-step spacing scale. Use these named constants instead of raw
/// numbers in views so a future scale change is one file.
enum Space {
    static let s1: CGFloat = 4
    static let s2: CGFloat = 8
    static let s3: CGFloat = 12
    static let s4: CGFloat = 16
    static let s5: CGFloat = 20
    static let s6: CGFloat = 24
    static let s8: CGFloat = 32
    static let s10: CGFloat = 40
    static let s12: CGFloat = 48
    static let s16: CGFloat = 64
}

/// Corner radii. Components use these named constants.
enum Radius {
    static let sm: CGFloat = 8
    static let md: CGFloat = 12
    static let lg: CGFloat = 14
    static let xl: CGFloat = 18
    /// Pill — apply on small dimension to avoid clipping artifacts.
    static let pill: CGFloat = 999
}

/// Branded shadows + glows. SwiftUI's `.shadow` is the closest
/// equivalent to CSS box-shadow; the `y` offset + `radius` match
/// the web tokens within rounding error.
struct Glow {
    /// Pink CTA / hover state.
    static let pink = ShadowSpec(
        color: Color.brand.pink.opacity(0.45),
        radius: 20, x: 0, y: 16
    )
    /// Blood-red destructive CTA.
    static let blood = ShadowSpec(
        color: Color.brand.blood.opacity(0.6),
        radius: 18, x: 0, y: 14
    )
    /// Static card lift.
    static let card = ShadowSpec(
        color: Color.black.opacity(0.3),
        radius: 6, x: 0, y: 4
    )
}

/// Bundle for `.shadow(color:radius:x:y:)` modifier args. Lets us
/// pass a glow as a single value: `.brandShadow(Glow.pink)`.
struct ShadowSpec {
    let color: Color
    let radius: CGFloat
    let x: CGFloat
    let y: CGFloat
}

extension View {
    /// Apply a brand shadow with one call.
    func brandShadow(_ spec: ShadowSpec) -> some View {
        self.shadow(color: spec.color, radius: spec.radius, x: spec.x, y: spec.y)
    }
}
