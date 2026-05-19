//
//  FeedView.swift
//  SynfluencersIOS
//
//  Feed of posts from /api/posts. Pull-to-refresh + infinite scroll
//  + optimistic like toggle. Read-only — posting from mobile lands
//  in v1.1.
//

import SwiftUI

struct FeedView: View {
    @EnvironmentObject private var api: APIClient
    @StateObject private var vm = FeedViewModel()

    var body: some View {
        NavigationStack {
            content
                .background(Color.brand.ink)
                .navigationTitle("Feed")
                .toolbarBackground(Color.brand.coal, for: .navigationBar)
                .toolbarColorScheme(.dark, for: .navigationBar)
        }
        .task {
            // Initial load — only on first appear.
            if vm.posts.isEmpty {
                await vm.loadInitial(api: api)
            }
        }
        .refreshable {
            await vm.refresh(api: api)
        }
    }

    @ViewBuilder
    private var content: some View {
        if vm.isLoading && vm.posts.isEmpty {
            loadingState
        } else if vm.posts.isEmpty, let err = vm.errorMessage {
            errorState(err)
        } else if vm.posts.isEmpty {
            emptyState
        } else {
            list
        }
    }

    private var loadingState: some View {
        VStack(spacing: Space.s3) {
            ProgressView().tint(Color.brand.pink)
            Text("Loading feed…")
                .font(.brand.bodyMd)
                .foregroundStyle(Color.brand.textSecondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private func errorState(_ message: String) -> some View {
        VStack(spacing: Space.s3) {
            Image(systemName: "exclamationmark.triangle")
                .font(.system(size: 32))
                .foregroundStyle(Color.brand.blood)
            Text(message)
                .font(.brand.bodyMd)
                .foregroundStyle(Color.brand.textSecondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal, Space.s5)
            PrimaryButton("Try again", systemImage: "arrow.clockwise") {
                Task { await vm.loadInitial(api: api) }
            }
            .padding(.horizontal, Space.s6)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var emptyState: some View {
        VStack(spacing: Space.s3) {
            Image(systemName: "square.stack.3d.up.slash")
                .font(.system(size: 36))
                .foregroundStyle(Color.brand.textTertiary)
            Text("No posts yet.").brandEyebrow()
            Text("Be the first to post when you create one from the web.")
                .font(.brand.bodyMd)
                .foregroundStyle(Color.brand.textSecondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal, Space.s5)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var list: some View {
        ScrollView {
            LazyVStack(spacing: Space.s4) {
                ForEach(vm.posts) { post in
                    PostCard(post: post) {
                        Task { await vm.toggleLike(post: post, api: api) }
                    }
                    // Fire loadMore when we hit the last card.
                    .onAppear {
                        if post.id == vm.posts.last?.id {
                            Task { await vm.loadMore(api: api) }
                        }
                    }
                }
                if vm.isLoadingMore {
                    ProgressView().tint(Color.brand.pink)
                        .padding(.vertical, Space.s4)
                } else if !vm.hasMore && !vm.posts.isEmpty {
                    Text("End of feed").brandEyebrow()
                        .padding(.vertical, Space.s5)
                }
            }
            .padding(.horizontal, Space.s4)
            .padding(.vertical, Space.s4)
        }
    }
}
