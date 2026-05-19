//
//  Post.swift
//  SynfluencersIOS
//
//  Feed item shape. Matches /api/posts response exactly.
//

import Foundation

struct Post: Codable, Identifiable, Hashable {
    let id: Int
    let author: AuthorMini
    let caption: String
    let emoji: String
    let tag: String
    let mediaUrl: String
    let mediaType: String      // "image" | "video" | ""
    let likeCount: Int
    let liked: Bool
    let createdAt: String      // human-readable relative time (server-formatted)

    enum CodingKeys: String, CodingKey {
        case id, author, caption, emoji, tag
        case mediaUrl  = "media_url"
        case mediaType = "media_type"
        case likeCount = "like_count"
        case liked
        case createdAt = "created_at"
    }
}

/// Embedded author shape inside posts / listings / inquiries.
/// Subset of UserMinimal — only fields visible on a card.
struct AuthorMini: Codable, Identifiable, Hashable {
    let id: Int
    let username: String
    let displayName: String
    let avatarUrl: String
    let avatarColor: String
    let tier: String?

    enum CodingKeys: String, CodingKey {
        case id, username
        case displayName  = "display_name"
        case avatarUrl    = "avatar_url"
        case avatarColor  = "avatar_color"
        case tier
    }
}

// MARK: - Create-post body

struct CreatePostBody: Encodable {
    let caption: String
    let emoji: String
    let tag: String
    let mediaUrl: String
    let mediaType: String
    let mediaPublicId: String

    enum CodingKeys: String, CodingKey {
        case caption, emoji, tag
        case mediaUrl       = "media_url"
        case mediaType      = "media_type"
        case mediaPublicId  = "media_public_id"
    }
}
