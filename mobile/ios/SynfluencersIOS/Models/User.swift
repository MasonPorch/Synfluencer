//
//  User.swift
//  SynfluencersIOS
//
//  Two User shapes that match the backend exactly:
//    UserMinimal  →  /api/auth/{register,login}, embedded in cards
//    UserDetail   →  /api/auth/me
//
//  See /mobile/API.md for the canonical schema.
//

import Foundation

/// Compact user payload. Auth endpoints return this plus
/// `access_token` at the top level — see AuthEnvelope below for
/// the unwrapping helper.
struct UserMinimal: Codable, Identifiable, Hashable {
    let userId: Int
    let id: Int
    let username: String
    let displayName: String
    let avatarColor: String
    let tier: String
    let influenceScore: Int
    let isAdmin: Bool

    /// Memberwise init — needed because `AuthEnvelope`'s custom
    /// decoder constructs a UserMinimal field-by-field. Struct
    /// memberwise inits are internal by default; explicitly
    /// declaring it here makes the contract obvious.
    init(
        userId: Int, id: Int, username: String,
        displayName: String, avatarColor: String,
        tier: String, influenceScore: Int, isAdmin: Bool
    ) {
        self.userId = userId
        self.id = id
        self.username = username
        self.displayName = displayName
        self.avatarColor = avatarColor
        self.tier = tier
        self.influenceScore = influenceScore
        self.isAdmin = isAdmin
    }

    enum CodingKeys: String, CodingKey {
        case userId         = "user_id"
        case id             = "id"
        case username
        case displayName    = "display_name"
        case avatarColor    = "avatar_color"
        case tier
        case influenceScore = "influence_score"
        case isAdmin        = "is_admin"
    }
}

/// Full user profile from /api/auth/me. Strict superset of
/// UserMinimal fields.
struct UserDetail: Codable, Identifiable, Hashable {
    let id: Int
    let username: String
    let displayName: String
    let email: String
    let avatarColor: String
    let avatarUrl: String
    let bio: String
    let interests: String
    let bioLinks: String
    let tier: String
    let influenceScore: Int
    let isAdmin: Bool
    let createdAt: String?

    enum CodingKeys: String, CodingKey {
        case id, username
        case displayName    = "display_name"
        case email
        case avatarColor    = "avatar_color"
        case avatarUrl      = "avatar_url"
        case bio, interests
        case bioLinks       = "bio_links"
        case tier
        case influenceScore = "influence_score"
        case isAdmin        = "is_admin"
        case createdAt      = "created_at"
    }
}

/// Backend returns user fields inlined alongside `access_token` at
/// the top level (UserMinimalSerializer + token). This envelope
/// decodes that exact shape.
struct AuthEnvelope: Decodable {
    let user: UserMinimal
    let accessToken: String

    private enum CodingKeys: String, CodingKey {
        case userId         = "user_id"
        case id             = "id"
        case username
        case displayName    = "display_name"
        case avatarColor    = "avatar_color"
        case tier
        case influenceScore = "influence_score"
        case isAdmin        = "is_admin"
        case accessToken    = "access_token"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.accessToken = try c.decode(String.self, forKey: .accessToken)
        // Reconstruct UserMinimal from the keyed container — same
        // payload, just without access_token. This is more reliable
        // than calling singleValueContainer().decode twice (the
        // protocol doesn't guarantee that pattern works on every
        // decoder backend).
        self.user = UserMinimal(
            userId:         try c.decode(Int.self,    forKey: .userId),
            id:             try c.decode(Int.self,    forKey: .id),
            username:       try c.decode(String.self, forKey: .username),
            displayName:    try c.decode(String.self, forKey: .displayName),
            avatarColor:    try c.decode(String.self, forKey: .avatarColor),
            tier:           try c.decode(String.self, forKey: .tier),
            influenceScore: try c.decode(Int.self,    forKey: .influenceScore),
            isAdmin:        try c.decode(Bool.self,   forKey: .isAdmin)
        )
    }
}

/// Request bodies — keep them next to the response models so the
/// shape contract is visible in one file.

struct RegisterBody: Encodable {
    let email: String
    let password: String
    let username: String?
    let displayName: String?

    enum CodingKeys: String, CodingKey {
        case email, password, username
        case displayName = "display_name"
    }
}

struct LoginBody: Encodable {
    let email: String
    let password: String
}
