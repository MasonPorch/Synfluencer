//
//  FeedView.swift
//  SynfluencersIOS
//
//  Placeholder. Milestone 2 will load /api/posts and render a
//  vertical scroll of post cards.
//

import SwiftUI

struct FeedView: View {
    var body: some View {
        NavigationStack {
            VStack(spacing: Space.s4) {
                Text("✦ Feed ✦").brandEyebrow()
                Text("Coming in milestone 2.")
                    .font(.brand.bodyLg)
                    .foregroundStyle(Color.brand.textSecondary)
            }
            .padding(Space.s5)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color.brand.ink)
            .navigationTitle("Feed")
            .toolbarBackground(Color.brand.coal, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
        }
    }
}
