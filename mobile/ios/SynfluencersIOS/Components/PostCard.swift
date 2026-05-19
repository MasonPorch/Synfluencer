//
//  PostCard.swift
//  SynfluencersIOS
//
//  Single feed post — author row, media, caption, like button.
//  Stateless: gets the Post + an onLike callback from the parent.
//  Parent (FeedView/VM) owns the optimistic flip.
//

import SwiftUI

struct PostCard: View {
    let post: Post
    let onLike: () -> Void

    var body: some View {
        BrandCard(padding: Space.s4) {
            authorRow
            captionRow
            if !post.mediaUrl.isEmpty {
                mediaRow
            }
            footerRow
        }
    }

    // MARK: - Author row

    private var authorRow: some View {
        HStack(spacing: Space.s3) {
            avatar
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: Space.s2) {
                    Text(post.author.displayName)
                        .font(.brand.titleMd)
                        .foregroundStyle(Color.brand.bone)
                    if let tier = post.author.tier, !tier.isEmpty {
                        Text(tier)
                            .font(.brand.caption)
                            .kerning(1.0)
                            .textCase(.uppercase)
                            .foregroundStyle(Color.brand.pinkSoft)
                            .padding(.vertical, 2)
                            .padding(.horizontal, Space.s2)
                            .background(Color.brand.pink.opacity(0.12))
                            .clipShape(Capsule())
                    }
                }
                Text("@\(post.author.username)")
                    .font(.brand.bodySm)
                    .foregroundStyle(Color.brand.textTertiary)
            }
            Spacer()
            Text(post.createdAt)
                .font(.brand.caption)
                .foregroundStyle(Color.brand.textMuted)
        }
    }

    @ViewBuilder
    private var avatar: some View {
        if !post.author.avatarUrl.isEmpty, let url = URL(string: post.author.avatarUrl) {
            AsyncImage(url: url) { phase in
                switch phase {
                case .success(let img):
                    img.resizable().scaledToFill()
                default:
                    monogramAvatar
                }
            }
            .frame(width: 40, height: 40)
            .clipShape(Circle())
        } else {
            monogramAvatar
        }
    }

    private var monogramAvatar: some View {
        Circle()
            .fill(Color(hex: parseHex(post.author.avatarColor) ?? 0xff3cac))
            .frame(width: 40, height: 40)
            .overlay(
                Text(String(post.author.displayName.prefix(1)).uppercased())
                    .font(.system(size: 18, weight: .black, design: .serif))
                    .foregroundStyle(Color.brand.ink)
            )
    }

    // MARK: - Caption + media + footer

    private var captionRow: some View {
        HStack(alignment: .top, spacing: Space.s2) {
            if !post.emoji.isEmpty {
                Text(post.emoji).font(.brand.bodyLg)
            }
            Text(post.caption)
                .font(.brand.bodyLg)
                .foregroundStyle(Color.brand.bone)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    @ViewBuilder
    private var mediaRow: some View {
        if let url = URL(string: post.mediaUrl) {
            AsyncImage(url: url) { phase in
                switch phase {
                case .empty:
                    Rectangle()
                        .fill(Color.brand.hairline)
                        .overlay(ProgressView().tint(Color.brand.pinkSoft))
                case .success(let img):
                    img.resizable().scaledToFit()
                case .failure:
                    Rectangle()
                        .fill(Color.brand.hairline)
                        .overlay(
                            Image(systemName: post.mediaType == "video" ? "play.rectangle" : "photo")
                                .foregroundStyle(Color.brand.textTertiary)
                        )
                @unknown default:
                    EmptyView()
                }
            }
            .frame(maxWidth: .infinity)
            .frame(maxHeight: 400)
            .clipShape(RoundedRectangle(cornerRadius: Radius.lg))
        }
    }

    private var footerRow: some View {
        HStack(spacing: Space.s4) {
            Button(action: onLike) {
                HStack(spacing: Space.s1) {
                    Image(systemName: post.liked ? "heart.fill" : "heart")
                        .symbolEffect(.bounce, value: post.liked)
                    Text("\(post.likeCount)")
                        .font(.brand.monoMd)
                }
                .foregroundStyle(post.liked ? Color.brand.pink : Color.brand.textSecondary)
            }
            .buttonStyle(.plain)

            if !post.tag.isEmpty {
                Spacer()
                Text("#\(post.tag)")
                    .font(.brand.caption)
                    .foregroundStyle(Color.brand.textTertiary)
            }
        }
    }

    // MARK: - Hex parser shared w/ ProfileView

    private func parseHex(_ s: String) -> UInt32? {
        var hex = s.uppercased()
        if hex.hasPrefix("#") { hex.removeFirst() }
        guard hex.count == 6 else { return nil }
        return UInt32(hex, radix: 16)
    }
}
