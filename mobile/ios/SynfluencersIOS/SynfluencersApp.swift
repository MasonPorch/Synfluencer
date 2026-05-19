//
//  SynfluencersApp.swift
//  SynfluencersIOS
//
//  @main entry point. Wires up the AuthStore + APIClient as
//  environment objects so every view can read them via
//  @EnvironmentObject — no singletons, no dependency-injection
//  framework.
//

import SwiftUI

@main
struct SynfluencersApp: App {
    @StateObject private var auth: AuthStore
    @StateObject private var api: APIClient

    init() {
        // APIClient depends on AuthStore for the bearer token, so
        // we instantiate them in lockstep — one AuthStore, shared
        // by both. SwiftUI's default-init pattern for @StateObject
        // doesn't let one wrapper reference another, so we go
        // through the `_auth = StateObject(wrappedValue:)` form.
        let authStore = AuthStore()
        _auth = StateObject(wrappedValue: authStore)
        _api  = StateObject(wrappedValue: APIClient(auth: authStore))
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(auth)
                .environmentObject(api)
                .preferredColorScheme(.dark)
                .tint(Color.brand.pink)
        }
    }
}
