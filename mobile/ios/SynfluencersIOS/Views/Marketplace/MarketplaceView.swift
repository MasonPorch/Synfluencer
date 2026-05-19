//
//  MarketplaceView.swift
//  SynfluencersIOS
//
//  Placeholder. Milestones 3 + 4 will populate browse + create
//  flows here.
//

import SwiftUI

struct MarketplaceView: View {
    var body: some View {
        NavigationStack {
            VStack(spacing: Space.s4) {
                Text("✦ Marketplace ✦").brandEyebrow()
                Text("Coming in milestone 3.")
                    .font(.brand.bodyLg)
                    .foregroundStyle(Color.brand.textSecondary)
            }
            .padding(Space.s5)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color.brand.ink)
            .navigationTitle("Marketplace")
            .toolbarBackground(Color.brand.coal, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
        }
    }
}
