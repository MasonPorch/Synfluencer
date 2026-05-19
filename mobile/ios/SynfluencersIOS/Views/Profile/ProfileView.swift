//
//  ProfileView.swift
//  SynfluencersIOS
//
//  Minimal profile screen — shows the cached `me` snapshot from
//  AuthStore + a Sign Out button. The fuller profile (avatar
//  upload, bio editing, listings overview) lands in v1.1.
//

import SwiftUI

struct ProfileView: View {
    @EnvironmentObject private var auth: AuthStore

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: Space.s5) {
                    if let me = auth.me {
                        header(me: me)
                    } else {
                        Text("Loading…")
                            .font(.brand.bodyLg)
                            .foregroundStyle(Color.brand.textSecondary)
                    }

                    Divider().overlay(Color.brand.hairline)

                    PrimaryButton("Sign out", systemImage: "rectangle.portrait.and.arrow.right") {
                        Task {
                            // Tell the backend to stop pushing to this device
                            // BEFORE clearing the JWT (the request needs auth).
                            await PushManager.shared.unregisterOnSignOut()
                            auth.clear()
                        }
                    }
                }
                .padding(Space.s5)
            }
            .background(Color.brand.ink)
            .navigationTitle("Profile")
            .toolbarBackground(Color.brand.coal, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
        }
    }

    @ViewBuilder
    private func header(me: UserMinimal) -> some View {
        VStack(alignment: .leading, spacing: Space.s2) {
            HStack(spacing: Space.s4) {
                // Monogram avatar — circle with first letter on the
                // user's avatar_color. Real avatar_url lands in v1.1.
                Circle()
                    .fill(Color(hex: parseHex(me.avatarColor) ?? 0xff3cac))
                    .frame(width: 64, height: 64)
                    .overlay(
                        Text(String(me.displayName.prefix(1)).uppercased())
                            .font(.system(size: 28, weight: .black, design: .serif))
                            .foregroundStyle(Color.brand.ink)
                    )
                VStack(alignment: .leading, spacing: Space.s1) {
                    Text(me.displayName)
                        .font(.brand.titleLg)
                        .foregroundStyle(Color.brand.bone)
                    Text("@\(me.username)")
                        .font(.brand.bodyMd)
                        .foregroundStyle(Color.brand.textSecondary)
                }
            }
            HStack(spacing: Space.s4) {
                statTile(label: "Tier", value: me.tier)
                statTile(label: "Score", value: "\(me.influenceScore)")
            }
        }
    }

    private func statTile(label: String, value: String) -> some View {
        BrandCard(padding: Space.s4) {
            Text(label).brandEyebrow()
            Text(value)
                .font(.brand.monoMd)
                .foregroundStyle(Color.brand.bone)
        }
    }

    /// Parse "#rrggbb" → UInt32. nil on bad input.
    private func parseHex(_ s: String) -> UInt32? {
        var hex = s.uppercased()
        if hex.hasPrefix("#") { hex.removeFirst() }
        guard hex.count == 6 else { return nil }
        return UInt32(hex, radix: 16)
    }
}
