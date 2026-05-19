//
//  Listing.swift
//  SynfluencersIOS
//
//  Marketplace data shapes. Matches /api/listings + /api/me/inquiries
//  responses exactly.
//

import Foundation

struct Listing: Codable, Identifiable, Hashable {
    let id: Int
    let title: String
    let category: String
    let categoryLabel: String
    let priceCents: Int
    let currency: String
    let deliveryDays: Int
    /// Card view returns a single `photo`; detail view returns the
    /// full `photos` array. Both fields decode optionally to keep
    /// one struct usable in both contexts.
    let photo: String?
    let photos: [String]?
    let description: String
    let locationLabel: String
    let locationLat: Double
    let locationLng: Double
    let viewCount: Int
    let inquiryCount: Int
    let isActive: Bool
    let createdAt: String
    let seller: AuthorMini

    enum CodingKeys: String, CodingKey {
        case id, title, category
        case categoryLabel = "category_label"
        case priceCents    = "price_cents"
        case currency
        case deliveryDays  = "delivery_days"
        case photo, photos, description
        case locationLabel = "location_label"
        case locationLat   = "location_lat"
        case locationLng   = "location_lng"
        case viewCount     = "view_count"
        case inquiryCount  = "inquiry_count"
        case isActive      = "is_active"
        case createdAt     = "created_at"
        case seller
    }

    /// All photo URLs for this listing — detail-view `photos` if
    /// present, else single-photo `photo` if any, else empty.
    var allPhotos: [String] {
        if let ps = photos, !ps.isEmpty { return ps }
        if let p = photo, !p.isEmpty { return [p] }
        return []
    }

    /// Formatted display price (e.g. "$50", "$1.2k").
    var displayPrice: String {
        let dollars = priceCents / 100
        let sym = (currency == "EUR") ? "€" : (currency == "GBP") ? "£" : "$"
        if dollars >= 1000 {
            return String(format: "%@%.1fk", sym, Double(dollars) / 1000.0)
        }
        return "\(sym)\(dollars)"
    }
}

// MARK: - Inquiry

struct Inquiry: Codable, Identifiable, Hashable {
    let id: Int
    let listingId: Int
    let listingTitle: String
    let message: String
    let contactHint: String
    let status: String          // "new" | "replied" | "closed"
    let createdAt: String
    let other: AuthorMini

    enum CodingKeys: String, CodingKey {
        case id
        case listingId    = "listing_id"
        case listingTitle = "listing_title"
        case message
        case contactHint  = "contact_hint"
        case status
        case createdAt    = "created_at"
        case other
    }
}

// MARK: - Categories

struct ListingCategory: Codable, Identifiable, Hashable {
    /// Use slug as the SwiftUI `Identifiable` id since slugs are unique.
    var id: String { slug }
    let slug: String
    let label: String
}

// MARK: - Create / edit / inquire bodies

struct CreateListingBody: Encodable {
    let title: String
    let description: String
    let category: String
    let priceCents: Int
    let currency: String
    let deliveryDays: Int
    let photos: [String]
    let locationLabel: String
    let locationLat: Double
    let locationLng: Double
    let isActive: Bool

    enum CodingKeys: String, CodingKey {
        case title, description, category
        case priceCents    = "price_cents"
        case currency
        case deliveryDays  = "delivery_days"
        case photos
        case locationLabel = "location_label"
        case locationLat   = "location_lat"
        case locationLng   = "location_lng"
        case isActive      = "is_active"
    }
}

struct InquireBody: Encodable {
    let message: String
    let contactHint: String

    enum CodingKeys: String, CodingKey {
        case message
        case contactHint = "contact_hint"
    }
}

// MARK: - Upload response

struct UploadResponse: Decodable {
    let url: String
    let publicId: String
    let type: String

    enum CodingKeys: String, CodingKey {
        case url
        case publicId = "public_id"
        case type
    }
}
