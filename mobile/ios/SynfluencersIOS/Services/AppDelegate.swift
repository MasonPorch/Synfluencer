//
//  AppDelegate.swift
//  SynfluencersIOS
//
//  Bridge from UIKit's UIApplicationDelegate to SwiftUI's @main App.
//  SwiftUI's App protocol doesn't expose the
//  `application(_:didRegisterForRemoteNotificationsWithDeviceToken:)`
//  callback we need to receive APNs tokens — we attach this class
//  via `@UIApplicationDelegateAdaptor` in SynfluencersApp and the
//  system routes the call here.
//
//  Everything else (state, env objects) still flows through SwiftUI;
//  this class exists purely as a router for the two notification
//  registration callbacks.
//

import UIKit

final class AppDelegate: NSObject, UIApplicationDelegate {

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        // Set the UNUserNotificationCenter delegate up-front so any
        // notification that arrives before SwiftUI views appear still
        // gets routed. PushManager.shared is constructed lazily on
        // first access, which sets the delegate in its `init`.
        _ = PushManager.shared
        return true
    }

    // Apple hands us the device token here — forward to PushManager
    // which hex-encodes + POSTs to /api/me/device-tokens.
    func application(
        _ application: UIApplication,
        didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
    ) {
        Task { @MainActor in
            PushManager.shared.handleDeviceTokenData(deviceToken)
        }
    }

    func application(
        _ application: UIApplication,
        didFailToRegisterForRemoteNotificationsWithError error: Error
    ) {
        Task { @MainActor in
            PushManager.shared.handleRegistrationFailure(error)
        }
    }
}
