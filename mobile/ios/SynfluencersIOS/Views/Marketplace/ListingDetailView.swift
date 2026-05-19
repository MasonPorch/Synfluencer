//
//  ListingDetailView.swift
//  SynfluencersIOS
//
//  Sheet shown when tapping a marketplace card. Gallery on top,
//  seller info, full description, and a "Send inquiry" CTA that
//  opens InquiryComposeView below.
//

import SwiftUI

struct ListingDetailView: View {
    let listing: Listing
    @State private var showingInquiry = false
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: Space.s5) {
                    gallery
                    headerBlock
                    Divider().overlay(Color.brand.hairline)
                    metaBlock
                    descriptionBlock
                    if !listing.locationLabel.isEmpty {
                        locationBlock
                    }
                    Spacer(minLength: Space.s4)
                }
                .padding(.horizontal, Space.s5)
                .padding(.vertical, Space.s4)
            }
            .background(Color.brand.ink)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        dismiss()
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                            .foregroundStyle(Color.brand.textSecondary)
                            .imageScale(.large)
                    }
                }
            }
            .toolbarBackground(Color.brand.coal, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .navigationBarTitleDisplayMode(.inline)
            .safeAreaInset(edge: .bottom) {
                ctaBar
            }
        }
        .sheet(isPresented: $showingInquiry) {
            InquiryComposeView(listing: listing)
        }
    }

    // MARK: - Sections

    @ViewBuilder
    private var gallery: some View {
        let photos = listing.allPhotos
        if photos.isEmpty {
            Rectangle()
                .fill(Color.brand.hairline)
                .overlay(
                    Image(systemName: "camera")
                        .font(.system(size: 32))
                        .foregroundStyle(Color.brand.textMuted)
                )
                .frame(height: 240)
                .clipShape(RoundedRectangle(cornerRadius: Radius.lg))
        } else {
            TabView {
                ForEach(photos, id: \.self) { url in
                    AsyncImage(url: URL(string: url)) { phase in
                        switch phase {
                        case .success(let img):
                            img.resizable().scaledToFill()
                        default:
                            Color.brand.hairline
                        }
                    }
                    .frame(maxWidth: .infinity)
                    .frame(height: 280)
                    .clipped()
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .automatic))
            .frame(height: 280)
            .clipShape(RoundedRectangle(cornerRadius: Radius.lg))
        }
    }

    private var headerBlock: some View {
        VStack(alignment: .leading, spacing: Space.s2) {
            Text(listing.categoryLabel).brandEyebrow()
            Text(listing.title)
                .font(.brand.displayMd)
                .foregroundStyle(Color.brand.bone)
        }
    }

    private var metaBlock: some View {
        HStack(spacing: Space.s3) {
            sellerAvatar
                .frame(width: 42, height: 42)
            VStack(alignment: .leading, spacing: 2) {
                Text(listing.seller.displayName)
                    .font(.brand.titleMd)
                    .foregroundStyle(Color.brand.bone)
                Text((listing.seller.tier?.isEmpty == false) ? listing.seller.tier! : "Scout")
                    .font(.brand.caption)
                    .kerning(0.8)
                    .textCase(.uppercase)
                    .foregroundStyle(Color.brand.textTertiary)
            }
            Spacer()
            VStack(alignment: .trailing, spacing: 2) {
                Text(listing.displayPrice)
                    .font(.brand.monoMd)
                    .foregroundStyle(Color.brand.pinkSoft)
                HStack(spacing: 3) {
                    Image(systemName: "clock")
                    Text("\(listing.deliveryDays)d delivery")
                }
                .font(.brand.bodySm)
                .foregroundStyle(Color.brand.textSecondary)
            }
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
                    Circle().fill(Color.brand.hairline)
                }
            }
            .clipShape(Circle())
        } else {
            Circle()
                .fill(Color(hex: parseHex(listing.seller.avatarColor) ?? 0xff3cac))
                .overlay(
                    Text(String(listing.seller.displayName.prefix(1)).uppercased())
                        .font(.system(size: 20, weight: .black, design: .serif))
                        .foregroundStyle(Color.brand.ink)
                )
        }
    }

    @ViewBuilder
    private var descriptionBlock: some View {
        if !listing.description.isEmpty {
            Text(listing.description)
                .font(.brand.bodyLg)
                .foregroundStyle(Color.brand.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var locationBlock: some View {
        HStack(spacing: Space.s2) {
            Image(systemName: "location.fill")
                .foregroundStyle(Color.brand.pink)
            Text(listing.locationLabel)
                .font(.brand.bodyMd)
                .foregroundStyle(Color.brand.textSecondary)
        }
    }

    private var ctaBar: some View {
        HStack {
            PrimaryButton("Send inquiry", systemImage: "paperplane.fill") {
                showingInquiry = true
            }
        }
        .padding(.horizontal, Space.s5)
        .padding(.vertical, Space.s3)
        .background(.ultraThinMaterial)
    }

    private func parseHex(_ s: String) -> UInt32? {
        var hex = s.uppercased()
        if hex.hasPrefix("#") { hex.removeFirst() }
        guard hex.count == 6 else { return nil }
        return UInt32(hex, radix: 16)
    }
}
