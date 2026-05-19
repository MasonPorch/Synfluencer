//
//  RootView.swift
//  SynfluencersIOS
//
//  Top-level shell. Two states:
//    - signed out → SignInView (full-screen)
//    - signed in  → TabView (Feed / Marketplace / Profile)
//
//  We watch `AuthStore.token` directly; transitions happen on a
//  `.transition` modifier so sign-in/out is animated.
//

import SwiftUI

struct RootView: View {
    @EnvironmentObject private var auth: AuthStore

    var body: some View {
        Group {
            if auth.isSignedIn {
                MainTabs()
                    .transition(.opacity.combined(with: .move(edge: .trailing)))
            } else {
                SignInView()
                    .transition(.opacity.combined(with: .move(edge: .leading)))
            }
        }
        .background(Color.brand.ink.ignoresSafeArea())
        .animation(.easeInOut(duration: 0.28), value: auth.isSignedIn)
    }
}

// MARK: - Signed-in tab bar

private struct MainTabs: View {
    var body: some View {
        TabView {
            FeedView()
                .tabItem {
                    Label("Feed", systemImage: "square.grid.2x2")
                }

            MarketplaceView()
                .tabItem {
                    Label("Marketplace", systemImage: "storefront")
                }

            ProfileView()
                .tabItem {
                    Label("Profile", systemImage: "person.circle")
                }
        }
        .toolbarBackground(Color.brand.coal, for: .tabBar)
        .toolbarColorScheme(.dark, for: .tabBar)
    }
}
