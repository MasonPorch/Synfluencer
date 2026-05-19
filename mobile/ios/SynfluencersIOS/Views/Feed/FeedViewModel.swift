//
//  FeedViewModel.swift
//  SynfluencersIOS
//
//  Owns the feed's data + loading state. The APIClient is passed
//  in per-method instead of held as a property, which sidesteps
//  the SwiftUI @EnvironmentObject-in-init dance — the View grabs
//  the live APIClient from the environment and hands it in on
//  each call.
//
//  Design notes:
//   - `@MainActor` so every @Published mutation lands on main —
//     we never have to remember to dispatch from background tasks.
//   - Pagination is offset-based (matches API.md). `hasMore` flips
//     false when a page returns fewer rows than the page size.
//   - Optimistic like toggle — flip local state immediately, revert
//     on API error. Snappy UX on flaky networks.
//

import Foundation

@MainActor
final class FeedViewModel: ObservableObject {
    @Published private(set) var posts: [Post] = []
    @Published private(set) var isLoading = false
    @Published private(set) var isLoadingMore = false
    @Published private(set) var hasMore = true
    @Published var errorMessage: String?

    private let pageSize = 20

    /// Initial load — clears any existing posts. Use on first render
    /// + after a sign-in. For pull-to-refresh use `refresh()` so the
    /// existing list doesn't visibly empty mid-pull.
    func loadInitial(api: APIClient) async {
        guard !isLoading else { return }
        isLoading = true
        errorMessage = nil
        do {
            let page: [Post] = try await api.get("/api/posts", query: [
                "limit":  "\(pageSize)",
                "offset": "0",
            ])
            posts = page
            hasMore = page.count >= pageSize
        } catch let err as APIError {
            errorMessage = err.errorDescription
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoading = false
    }

    /// Pull-to-refresh — fetches page 1 but keeps the old list
    /// visible until the new one lands.
    func refresh(api: APIClient) async {
        do {
            let page: [Post] = try await api.get("/api/posts", query: [
                "limit":  "\(pageSize)",
                "offset": "0",
            ])
            posts = page
            hasMore = page.count >= pageSize
            errorMessage = nil
        } catch let err as APIError {
            errorMessage = err.errorDescription
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    /// Called when the last visible card scrolls into view.
    func loadMore(api: APIClient) async {
        guard hasMore, !isLoading, !isLoadingMore else { return }
        isLoadingMore = true
        defer { isLoadingMore = false }
        do {
            let page: [Post] = try await api.get("/api/posts", query: [
                "limit":  "\(pageSize)",
                "offset": "\(posts.count)",
            ])
            // De-dup by id — defensive against the rare case where a
            // new post landed between page boundaries.
            let existingIds = Set(posts.map(\.id))
            posts.append(contentsOf: page.filter { !existingIds.contains($0.id) })
            hasMore = page.count >= pageSize
        } catch let err as APIError {
            errorMessage = err.errorDescription
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    /// Toggle a like with optimistic UI: flip immediately, snap
    /// back if the server rejects.
    func toggleLike(post: Post, api: APIClient) async {
        guard let idx = posts.firstIndex(where: { $0.id == post.id }) else { return }
        let original = posts[idx]
        // Optimistic flip
        posts[idx] = Post(
            id:         original.id,
            author:     original.author,
            caption:    original.caption,
            emoji:      original.emoji,
            tag:        original.tag,
            mediaUrl:   original.mediaUrl,
            mediaType:  original.mediaType,
            likeCount:  original.likeCount + (original.liked ? -1 : 1),
            liked:      !original.liked,
            createdAt:  original.createdAt
        )

        struct LikeResp: Decodable {
            let liked: Bool
            let likeCount: Int
            enum CodingKeys: String, CodingKey {
                case liked
                case likeCount = "like_count"
            }
        }
        do {
            let resp: LikeResp = try await api.post(
                "/api/posts/\(post.id)/like",
                body: EmptyBody()
            )
            // Reconcile with server truth
            if let i = posts.firstIndex(where: { $0.id == post.id }) {
                posts[i] = Post(
                    id:         posts[i].id,
                    author:     posts[i].author,
                    caption:    posts[i].caption,
                    emoji:      posts[i].emoji,
                    tag:        posts[i].tag,
                    mediaUrl:   posts[i].mediaUrl,
                    mediaType:  posts[i].mediaType,
                    likeCount:  resp.likeCount,
                    liked:      resp.liked,
                    createdAt:  posts[i].createdAt
                )
            }
        } catch {
            // Snap back to original
            if let i = posts.firstIndex(where: { $0.id == post.id }) {
                posts[i] = original
            }
            if let apiErr = error as? APIError {
                errorMessage = apiErr.errorDescription
            }
        }
    }
}
