//
//  ListingCard.swift
//  SynfluencersIOS
//
//  Marketplace card. Mirrors web's `.market-card` — photo on top,
//  seller + category meta, title, foot row with price + delivery
//  + optional location.
//

import SwiftUI

struct ListingCard: View {
    let listing: Listing
    let onTap: () -> Void

    var body: some View {
        BrandCard(padding: 0, onTap: onTap) {
            photo
            VStack(alignment: .leading, spacing: Space.s2) {
                metaRow
                Text(listing.title)
                    .font(.brand.titleMd)
                    .foregroundStyle(Color.brand.bone)
                    .lineLimit(2)
                if !listing.description.isEmpty {
                    Text(listing.description)
                        .font(.brand.bodySm)
                        .foregroundStyle(Color.brand.textTertiary)
                        .lineLimit(2)
                }
                Divider().overlay(Color.brand.hairline)
                footRow
            }
            .padding(Space.s4)
        }
    }

    @ViewBuilder
    private var photo: some View {
        let url = listing.photo.flatMap { URL(string: $0) }
        Group {
            if let url {
                AsyncImage(url: url) { phase in
                    switch phase {
                    case .success(let img):
                        img.resizable().scaledToFill()
                    default:
                        photoPlaceholder
                    }
                }
            } else {
                photoPlaceholder
            }
        }
        .frame(maxWidth: .infinity)
        .frame(height: 160)
        .clipped()
        .clipShape(
            UnevenRoundedRectangle(
                topLeadingRadius: Radius.xl,
                bottomLeadingRadius: 0,
                bottomTrailingRadius: 0,
                topTrailingRadius: Radius.xl
            )
        )
    }

    private var photoPlaceholder: some View {
        Rectangle()
            .fill(Color.brand.hairline)
            .overlay(
                Image(systemName: "camera")
                    .font(.system(size: 28))
                    .foregroundStyle(Color.brand.textMuted)
            )
    }

    private var metaRow: some View {
        HStack(spacing: Space.s2) {
            sellerAvatar
            VStack(alignment: .leading, spacing: 0) {
                Text(listing.seller.displayName)
                    .font(.brand.bodySm)
                    .fontWeight(.semibold)
                    .foregroundStyle(Color.brand.bone)
                    .lineLimit(1)
                Text(listing.categoryLabel)
                    .font(.brand.caption)
                    .kerning(0.8)
                    .textCase(.uppercase)
                    .foregroundStyle(Color.brand.textTertiary)
            }
            Spacer(minLength: 0)
        }
    }

    @ViewBuilder
    private var sellerAvatar: some View {
        if !listing.seller.avatarUrl.isEmpty,
           let url = URL(string: listing.seller.avatarUrl) {
            AsyncImage(url: url) { phase in
                if case .success(let img) = phase {
                    img.resizable().scaledToFill()
                } else {
                    sellerMonogram
                }
            }
            .frame(width: 28, height: 28)
            .clipShape(Circle())
        } else {
            sellerMonogram
        }
    }

    private var sellerMonogram: some View {
        Circle()
            .fill(Color(hex: parseHex(listing.seller.avatarColor) ?? 0xff3cac))
            .frame(width: 28, height: 28)
            .overlay(
                Text(String(listing.seller.displayName.prefix(1)).uppercased())
                    .font(.system(size: 13, weight: .black, design: .serif))
                    .foregroundStyle(Color.brand.ink)
            )
    }

    private var footRow: some View {
        HStack(spacing: Space.s3) {
            Text(listing.displayPrice)
                .font(.brand.monoMd)
                .foregroundStyle(Color.brand.pinkSoft)
            HStack(spacing: 3) {
                Image(systemName: "clock")
                Text("\(listing.deliveryDays)d")
            }
            .font(.brand.bodySm)
            .foregroundStyle(Color.brand.textSecondary)
            Spacer(minLength: 0)
            if !listing.locationLabel.isEmpty {
                HStack(spacing: 3) {
                    Image(systemName: "location")
                    Text(listing.locationLabel)
                        .lineLimit(1)
                }
                .font(.brand.bodySm)
                .foregroundStyle(Color.brand.textTertiary)
            }
        }
    }

    private func parseHex(_ s: String) -> UInt32? {
        var hex = s.uppercased()
        if hex.hasPrefix("#") { hex.removeFirst() }
        guard hex.count == 6 else { return nil }
        return UInt32(hex, radix: 16)
    }
}
