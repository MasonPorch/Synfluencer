//
//  PushManager.swift
//  SynfluencersIOS
//
//  APNs push registration + tap-handling.
//
//  Flow on first launch after sign-in:
//    1. requestAuthorization() asks for the system prompt
//    2. On user grant, UIApplication.registerForRemoteNotifications()
//       triggers `application(_:didRegisterForRemoteNotificationsWithDeviceToken:)`
//    3. We POST the token to /api/me/device-tokens so the backend
//       can fan-out pushes to this device.
//
//  iOS gives us the token as raw bytes; we encode to a lowercase
//  hex string before sending — that's the format APNs expects when
//  the backend signs + sends.
//
//  ⚠️ Note: requires the "Push Notifications" capability + the
//  "Remote notifications" Background Mode in Xcode → Signing &
//  Capabilities (see mobile/ios/README.md step 4).
//

import Foundation
import UIKit
import UserNotifications

@MainActor
final class PushManager: NSObject, ObservableObject {

    static let shared = PushManager()

    @Published private(set) var authorizationStatus: UNAuthorizationStatus = .notDetermined
    @Published private(set) var deviceToken: String?

    private weak var api: APIClient?

    private override init() {
        super.init()
        UNUserNotificationCenter.current().delegate = self
        Task { await refreshAuthorizationStatus() }
    }

    /// Bind the API client so the manager can POST the token when
    /// Apple hands it to us. Called from SynfluencersApp.init().
    func bind(api: APIClient) {
        self.api = api
    }

    // MARK: - Authorization

    func refreshAuthorizationStatus() async {
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        authorizationStatus = settings.authorizationStatus
    }

    /// Triggers the system prompt if status is .notDetermined.
    /// No-op otherwise. Safe to call multiple times.
    func requestAuthorizationIfNeeded() async {
        await refreshAuthorizationStatus()
        switch authorizationStatus {
        case .notDetermined:
            do {
                _ = try await UNUserNotificationCenter.current()
                    .requestAuthorization(options: [.alert, .badge, .sound])
                await refreshAuthorizationStatus()
                if authorizationStatus == .authorized {
                    UIApplication.shared.registerForRemoteNotifications()
                }
            } catch {
                // User declined — fine, push is opt-in.
            }
        case .authorized, .provisional, .ephemeral:
            // Already granted — ensure we re-register (token can rotate)
            UIApplication.shared.registerForRemoteNotifications()
        case .denied:
            break
        @unknown default:
            break
        }
    }

    // MARK: - Token delivery (called from AppDelegate)

    /// Apple hands us the device token as Data; we hex-encode and
    /// POST to the backend.
    func handleDeviceTokenData(_ data: Data) {
        let hex = data.map { String(format: "%02x", $0) }.joined()
        deviceToken = hex
        Task { await postTokenToBackend(hex) }
    }

    func handleRegistrationFailure(_ error: Error) {
        // Common in Simulator (no APNs connection) — log and move on.
        print("[Push] register failed: \(error.localizedDescription)")
    }

    private func postTokenToBackend(_ token: String) async {
        guard let api = api else { return }
        struct Body: Encodable {
            let token: String
            let platform: String
            let appBuild: String
            let apnsEnv: String
            enum CodingKeys: String, CodingKey {
                case token, platform
                case appBuild = "app_build"
                case apnsEnv  = "apns_env"
            }
        }
        let buildVer = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "dev"
        // Debug builds use the sandbox APNs; release builds the
        // production one. This matches Xcode's signing-config split.
        #if DEBUG
        let apnsEnv = "sandbox"
        #else
        let apnsEnv = "production"
        #endif
        struct RegistrationResp: Decodable { let id: Int }
        do {
            let _: RegistrationResp = try await api.post(
                "/api/me/device-tokens",
                body: Body(
                    token: token,
                    platform: "ios",
                    appBuild: buildVer,
                    apnsEnv: apnsEnv
                )
            )
        } catch {
            // Best-effort. If the user isn't signed in yet, this
            // 401s — the next sign-in re-triggers registration.
        }
    }

    /// Tear down on sign-out. Tells the backend to stop sending us
    /// pushes for this token + clears local state.
    func unregisterOnSignOut() async {
        guard let api = api, let token = deviceToken else { return }
        try? await api.delete("/api/me/device-tokens/\(token)")
        deviceToken = nil
    }
}

// MARK: - Foreground delegate

extension PushManager: UNUserNotificationCenterDelegate {

    /// Banner + sound when a push lands while the app is open.
    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        return [.banner, .sound, .badge, .list]
    }

    /// User tapped a notification → route them to the right tab.
    /// For the v1 inquiry notifications, deep-link to the inquiry
    /// inbox (will land in v1.1; for now we just open the app).
    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse
    ) async {
        let userInfo = response.notification.request.content.userInfo
        // userInfo["data"] carries our custom payload from core/push.py
        if let data = userInfo["data"] as? [String: Any],
           let type = data["type"] as? String {
            print("[Push] tap → type=\(type) data=\(data)")
            // TODO v1.1: post a NotificationCenter event that
            // MainTabs listens for + switches to the marketplace
            // tab with the inquiries drawer open.
        }
    }
}
