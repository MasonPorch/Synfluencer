//
//  MarketplaceView.swift
//  SynfluencersIOS
//
//  Browse listings — chip filter row + search field + sort picker
//  + grid of ListingCards. Tap a card → ListingDetailView sheet.
//

import SwiftUI

struct MarketplaceView: View {
    @EnvironmentObject private var api: APIClient
    @StateObject private var vm = MarketplaceViewModel()
    @State private var selectedListing: Listing?
    @State private var isLoadingDetail = false
    @State private var showingCreate = false

    private let columns = [
        GridItem(.adaptive(minimum: 160, maximum: 240), spacing: Space.s3),
    ]

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                filterRow
                Divider().overlay(Color.brand.hairline)
                gridArea
            }
            .background(Color.brand.ink)
            .navigationTitle("Marketplace")
            .toolbarBackground(Color.brand.coal, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button {
                        showingCreate = true
                    } label: {
                        Image(systemName: "plus.circle.fill")
                            .foregroundStyle(Color.brand.pink)
                    }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    sortMenu
                }
            }
        }
        .task {
            await vm.loadCategoriesIfNeeded(api: api)
            if vm.listings.isEmpty {
                await vm.loadInitial(api: api)
            }
        }
        .refreshable {
            await vm.refresh(api: api)
        }
        .onChange(of: vm.selectedCategory) { _, _ in
            Task { await vm.loadInitial(api: api) }
        }
        .onChange(of: vm.sort) { _, _ in
            Task { await vm.loadInitial(api: api) }
        }
        .sheet(item: $selectedListing) { listing in
            ListingDetailView(listing: listing)
                .environmentObject(vm)
        }
        .sheet(isPresented: $showingCreate) {
            CreateListingView {
                // After successful publish: refresh the grid so the
                // new listing appears at the top of the recent feed.
                Task { await vm.loadInitial(api: api) }
            }
        }
        .environmentObject(vm)
    }

    // MARK: - Filter chips + search

    private var filterRow: some View {
        VStack(spacing: Space.s3) {
            // Search field
            HStack(spacing: Space.s2) {
                Image(systemName: "magnifyingglass")
                    .foregroundStyle(Color.brand.textTertiary)
                TextField(
                    "",
                    text: $vm.searchText,
                    prompt: Text("Search services…")
                        .foregroundStyle(Color.brand.textMuted)
                )
                .submitLabel(.search)
                .autocorrectionDisabled()
                .textInputAutocapitalization(.never)
                .foregroundStyle(Color.brand.bone)
                .onSubmit { Task { await vm.loadInitial(api: api) } }
                if !vm.searchText.isEmpty {
                    Button {
                        vm.searchText = ""
                        Task { await vm.loadInitial(api: api) }
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                            .foregroundStyle(Color.brand.textMuted)
                    }
                }
            }
            .padding(.vertical, Space.s2)
            .padding(.horizontal, Space.s3)
            .background(Color.white.opacity(0.03))
            .overlay(
                RoundedRectangle(cornerRadius: Radius.md)
                    .stroke(Color.white.opacity(0.1), lineWidth: 1)
            )
            .clipShape(RoundedRectangle(cornerRadius: Radius.md))

            // Chips
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: Space.s2) {
                    chip(label: "All", isActive: vm.selectedCategory == nil) {
                        vm.selectedCategory = nil
                    }
                    ForEach(chipsToRender) { cat in
                        chip(label: cat.label, isActive: vm.selectedCategory == cat.slug) {
                            vm.selectedCategory = cat.slug
                        }
                    }
                }
                .padding(.vertical, Space.s1)
            }
        }
        .padding(.horizontal, Space.s5)
        .padding(.top, Space.s3)
        .padding(.bottom, Space.s3)
    }

    /// Use the API-fetched categories when available; fall back to a
    /// hard-coded list (matches Listing.CATEGORY_CHOICES on backend)
    /// so the chip row renders even if the categories request fails.
    private var chipsToRender: [ListingCategory] {
        if !vm.categories.isEmpty { return vm.categories }
        return [
            ListingCategory(slug: "shoutout",   label: "Shoutouts"),
            ListingCategory(slug: "photoshoot", label: "Photo"),
            ListingCategory(slug: "videoshoot", label: "Video"),
            ListingCategory(slug: "livestream", label: "Live"),
            ListingCategory(slug: "collab",     label: "Collab"),
            ListingCategory(slug: "event",      label: "Events"),
            ListingCategory(slug: "modeling",   label: "Modeling"),
            ListingCategory(slug: "music",      label: "Music"),
            ListingCategory(slug: "coaching",   label: "Coaching"),
            ListingCategory(slug: "other",      label: "Other"),
        ]
    }

    private func chip(label: String, isActive: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label)
                .font(.brand.bodySm)
                .fontWeight(isActive ? .semibold : .regular)
                .padding(.vertical, Space.s2)
                .padding(.horizontal, Space.s4)
                .background(
                    isActive
                        ? AnyShapeStyle(Color.brand.pinkCtaGradient)
                        : AnyShapeStyle(Color.white.opacity(0.03))
                )
                .foregroundStyle(isActive ? Color.brand.bone : Color.brand.textSecondary)
                .overlay(
                    Capsule().stroke(
                        isActive ? Color.clear : Color.white.opacity(0.08),
                        lineWidth: 1
                    )
                )
                .clipShape(Capsule())
        }
        .buttonStyle(.plain)
    }

    // MARK: - Sort menu

    private var sortMenu: some View {
        Menu {
            ForEach(MarketplaceViewModel.SortOption.allCases) { opt in
                Button {
                    vm.sort = opt
                } label: {
                    HStack {
                        Text(opt.label)
                        if vm.sort == opt {
                            Image(systemName: "checkmark")
                        }
                    }
                }
            }
        } label: {
            Image(systemName: "arrow.up.arrow.down")
                .foregroundStyle(Color.brand.pinkSoft)
        }
    }

    // MARK: - Grid

    @ViewBuilder
    private var gridArea: some View {
        if vm.isLoading && vm.listings.isEmpty {
            loadingState
        } else if vm.listings.isEmpty, let err = vm.errorMessage {
            errorState(err)
        } else if vm.listings.isEmpty {
            emptyState
        } else {
            ScrollView {
                LazyVGrid(columns: columns, spacing: Space.s3) {
                    ForEach(vm.listings) { listing in
                        ListingCard(listing: listing) {
                            openDetail(listing)
                        }
                        .onAppear {
                            if listing.id == vm.listings.last?.id {
                                Task { await vm.loadMore(api: api) }
                            }
                        }
                    }
                }
                .padding(.horizontal, Space.s4)
                .padding(.vertical, Space.s3)
                if vm.isLoading && !vm.listings.isEmpty {
                    ProgressView().tint(Color.brand.pink)
                        .padding(.vertical, Space.s4)
                } else if !vm.hasMore && !vm.listings.isEmpty {
                    Text("End of marketplace").brandEyebrow()
                        .padding(.vertical, Space.s5)
                }
            }
        }
    }

    private var loadingState: some View {
        VStack(spacing: Space.s3) {
            ProgressView().tint(Color.brand.pink)
            Text("Loading services…")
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
            Image(systemName: "storefront")
                .font(.system(size: 36))
                .foregroundStyle(Color.brand.textTertiary)
            Text("No services yet.").brandEyebrow()
            Text("Be the first — tap the + tab to list one.")
                .font(.brand.bodyMd)
                .foregroundStyle(Color.brand.textSecondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal, Space.s5)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    // MARK: - Detail opening

    private func openDetail(_ stub: Listing) {
        // The card has the trimmed `description` + single `photo`.
        // Fetch the full record (incl. all photos) before showing
        // the sheet so the gallery is correct.
        isLoadingDetail = true
        Task {
            if let full = await vm.loadDetail(id: stub.id, api: api) {
                selectedListing = full
            } else {
                // If the fetch fails, fall back to the card data so
                // the sheet still opens — better UX than silently
                // doing nothing.
                selectedListing = stub
            }
            isLoadingDetail = false
        }
    }
}
