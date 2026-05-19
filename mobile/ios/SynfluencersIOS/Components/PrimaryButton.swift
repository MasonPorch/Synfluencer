//
//  PrimaryButton.swift
//  SynfluencersIOS
//
//  Pink-gradient CTA — mirrors web's `.cta-glow`. Use for the
//  single most important action on a screen (Sign in, Publish,
//  Send inquiry).
//
//  Usage:
//      PrimaryButton("Send inquiry", systemImage: "paperplane.fill") {
//          // action
//      }
//
//  Disabled state mutes the gradient + drops the shadow + ignores
//  the action. Loading state shows a spinner inline.
//

import SwiftUI

struct PrimaryButton: View {
    let title: String
    let systemImage: String?
    let isLoading: Bool
    let action: () -> Void
    @Environment(\.isEnabled) private var isEnabled

    init(
        _ title: String,
        systemImage: String? = nil,
        isLoading: Bool = false,
        action: @escaping () -> Void
    ) {
        self.title = title
        self.systemImage = systemImage
        self.isLoading = isLoading
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            HStack(spacing: Space.s2) {
                if isLoading {
                    ProgressView()
                        .tint(Color.brand.bone)
                } else if let systemImage {
                    Image(systemName: systemImage)
                }
                Text(title)
                    .font(.system(size: 14, weight: .bold))
                    .kerning(0.4)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, Space.s3)
            .padding(.horizontal, Space.s6)
            .background(
                isEnabled
                    ? AnyShapeStyle(Color.brand.pinkCtaGradient)
                    : AnyShapeStyle(Color.brand.hairline)
            )
            .foregroundStyle(Color.brand.bone)
            .clipShape(Capsule())
            .brandShadow(isEnabled ? Glow.pink : Glow.card)
            .opacity(isLoading ? 0.85 : 1.0)
        }
        .disabled(isLoading)
        .animation(.easeInOut(duration: 0.18), value: isLoading)
    }
}

#Preview {
    VStack(spacing: Space.s4) {
        PrimaryButton("Send inquiry", systemImage: "paperplane.fill") {}
        PrimaryButton("Loading…", isLoading: true) {}
        PrimaryButton("Disabled") {}.disabled(true)
    }
    .padding()
    .background(Color.brand.ink)
}
