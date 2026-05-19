//
//  AuthStore.swift
//  SynfluencersIOS
//
//  JWT persistence + observable sign-in state.
//
//  The JWT lives in the Keychain (not UserDefaults — Keychain
//  encrypts at rest and survives app uninstall on iOS by default,
//  though we opt OUT of that with `kSecAttrAccessibleAfterFirstUnlock`
//  so a wiped + reinstalled app starts logged out).
//
//  AuthStore is the single source of truth for "is the user logged
//  in." Views observe it via `@EnvironmentObject` and re-render
//  when the token changes (e.g. on sign-out or 401).
//

import Foundation
import Security

@MainActor
final class AuthStore: ObservableObject {

    // MARK: - Published state

    @Published private(set) var token: String?
    @Published private(set) var me: UserMinimal?

    var isSignedIn: Bool { token != nil }

    // MARK: - Keychain keys

    private static let keychainService = "com.synfluencers.SynfluencersIOS"
    private static let tokenAccount    = "jwt"
    /// Cached `me` JSON — UserDefaults is fine for non-sensitive
    /// profile snapshot since the Keychain JWT is the real auth.
    private static let meDefaultsKey   = "synfluencers.me.cached"

    // MARK: - Init

    init() {
        self.token = AuthStore.loadTokenFromKeychain()
        self.me    = AuthStore.loadCachedMe()
    }

    // MARK: - Public API

    func save(token: String, me: UserMinimal) {
        AuthStore.saveTokenToKeychain(token)
        AuthStore.cacheMe(me)
        self.token = token
        self.me = me
    }

    func clear() {
        AuthStore.deleteTokenFromKeychain()
        UserDefaults.standard.removeObject(forKey: AuthStore.meDefaultsKey)
        self.token = nil
        self.me = nil
    }

    // MARK: - Keychain helpers

    private static func saveTokenToKeychain(_ token: String) {
        deleteTokenFromKeychain()
        guard let data = token.data(using: .utf8) else { return }
        let query: [String: Any] = [
            kSecClass as String:           kSecClassGenericPassword,
            kSecAttrService as String:     keychainService,
            kSecAttrAccount as String:     tokenAccount,
            kSecValueData   as String:     data,
            kSecAttrAccessible as String:  kSecAttrAccessibleAfterFirstUnlock,
        ]
        SecItemAdd(query as CFDictionary, nil)
    }

    private static func loadTokenFromKeychain() -> String? {
        let query: [String: Any] = [
            kSecClass as String:        kSecClassGenericPassword,
            kSecAttrService as String:  keychainService,
            kSecAttrAccount as String:  tokenAccount,
            kSecReturnData  as String:  true,
            kSecMatchLimit  as String:  kSecMatchLimitOne,
        ]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess,
              let data = item as? Data,
              let str  = String(data: data, encoding: .utf8) else {
            return nil
        }
        return str
    }

    private static func deleteTokenFromKeychain() {
        let query: [String: Any] = [
            kSecClass as String:        kSecClassGenericPassword,
            kSecAttrService as String:  keychainService,
            kSecAttrAccount as String:  tokenAccount,
        ]
        SecItemDelete(query as CFDictionary)
    }

    // MARK: - Cached `me` snapshot

    private static func cacheMe(_ me: UserMinimal) {
        if let data = try? JSONEncoder().encode(me) {
            UserDefaults.standard.set(data, forKey: meDefaultsKey)
        }
    }

    private static func loadCachedMe() -> UserMinimal? {
        guard let data = UserDefaults.standard.data(forKey: meDefaultsKey) else {
            return nil
        }
        return try? JSONDecoder().decode(UserMinimal.self, from: data)
    }
}
