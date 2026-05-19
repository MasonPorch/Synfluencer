//
//  SynfluencersApp.swift
//  SynfluencersIOS
//
//  @main entry point. Wires up the AuthStore + APIClient as
//  environment objects so every view can read them via
//  @EnvironmentObject — no singletons, no dependency-injection
//  framework.
//
//  AppDelegate adapter bridges UIKit's notification-registration
//  callbacks (which SwiftUI's App protocol doesn't expose) to
//  PushManager.
//

import SwiftUI

@main
struct SynfluencersApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @StateObject private var auth: AuthStore
    @StateObject private var api: APIClient

    init() {
        // APIClient depends on AuthStore for the bearer token, so
        // we instantiate them in lockstep — one AuthStore, shared
        // by both. SwiftUI's default-init pattern for @StateObject
        // doesn't let one wrapper reference another, so we go
        // through the `_auth = StateObject(wrappedValue:)` form.
        let authStore = AuthStore()
        let apiClient = APIClient(auth: authStore)
        _auth = StateObject(wrappedValue: authStore)
        _api  = StateObject(wrappedValue: apiClient)
        // PushManager needs the same APIClient to POST device tokens
        // it receives from Apple. Bind here at app boot so the
        // AppDelegate-routed token callback has somewhere to land.
        PushManager.shared.bind(api: apiClient)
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
