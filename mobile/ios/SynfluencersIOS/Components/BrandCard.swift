//
//  BrandCard.swift
//  SynfluencersIOS
//
//  Card container — dark gradient surface, hairline border,
//  optional pink-glow press state when tappable.
//
//  Usage:
//      BrandCard {
//          Text("Listing title").font(.brand.titleMd)
//          Text("$50 · 3 days").font(.brand.monoMd)
//      }
//
//      // Tappable card (acts like a button)
//      BrandCard(onTap: { open(listing) }) {
//          ...
//      }
//

import SwiftUI

struct BrandCard<Content: View>: View {
    let padding: CGFloat
    let onTap: (() -> Void)?
    @ViewBuilder let content: Content

    init(
        padding: CGFloat = Space.s4,
        onTap: (() -> Void)? = nil,
        @ViewBuilder content: () -> Content
    ) {
        self.padding = padding
        self.onTap = onTap
        self.content = content()
    }

    var body: some View {
        if let onTap {
            Button(action: onTap) {
                contentBody(isPressed: false)
            }
            // PressableCardStyle inspects the configuration's
            // `isPressed` so we can swap the border + lift the card
            // without relying on private APIs.
            .buttonStyle(PressableCardStyle(padding: padding))
        } else {
            contentBody(isPressed: false)
                .padding(padding)
                .background(Color.brand.cardGradient)
                .overlay(
                    RoundedRectangle(cornerRadius: Radius.xl)
                        .stroke(Color.white.opacity(0.08), lineWidth: 1)
                )
                .clipShape(RoundedRectangle(cornerRadius: Radius.xl))
                .brandShadow(Glow.card)
        }
    }

    @ViewBuilder
    private func contentBody(isPressed: Bool) -> some View {
        VStack(alignment: .leading, spacing: Space.s2) {
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Press style that scales + glows on touch-down. Used by
/// tappable `BrandCard`s.
private struct PressableCardStyle: ButtonStyle {
    let padding: CGFloat

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .padding(padding)
            .background(Color.brand.cardGradient)
            .overlay(
                RoundedRectangle(cornerRadius: Radius.xl)
                    .stroke(
                        configuration.isPressed
                            ? Color.brand.pink.opacity(0.45)
                            : Color.white.opacity(0.08),
                        lineWidth: 1
                    )
            )
            .clipShape(RoundedRectangle(cornerRadius: Radius.xl))
            .scaleEffect(configuration.isPressed ? 0.98 : 1.0)
            .brandShadow(configuration.isPressed ? Glow.pink : Glow.card)
            .animation(.easeOut(duration: 0.18), value: configuration.isPressed)
    }
}
