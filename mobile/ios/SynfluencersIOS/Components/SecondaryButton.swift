//
//  SecondaryButton.swift
//  SynfluencersIOS
//
//  Secondary action — bordered pill, mono font. Use for "Your
//  listings" / "Inbox" / "Cancel" / etc.
//

import SwiftUI

struct SecondaryButton: View {
    let title: String
    let systemImage: String?
    let action: () -> Void

    init(_ title: String, systemImage: String? = nil, action: @escaping () -> Void) {
        self.title = title
        self.systemImage = systemImage
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            HStack(spacing: Space.s2) {
                if let systemImage {
                    Image(systemName: systemImage)
                }
                Text(title)
                    .font(.brand.monoMd)
                    .kerning(0.78)   // ≈0.06em at 13pt
            }
            .padding(.vertical, Space.s3)
            .padding(.horizontal, Space.s5)
            .background(Color.white.opacity(0.04))
            .foregroundStyle(Color.brand.bone)
            .overlay(
                Capsule()
                    .strokeBorder(Color.white.opacity(0.1), lineWidth: 1)
            )
            .clipShape(Capsule())
        }
    }
}

#Preview {
    HStack {
        SecondaryButton("Your listings", systemImage: "list.bullet.clipboard") {}
        SecondaryButton("Cancel") {}
    }
    .padding()
    .background(Color.brand.ink)
}
