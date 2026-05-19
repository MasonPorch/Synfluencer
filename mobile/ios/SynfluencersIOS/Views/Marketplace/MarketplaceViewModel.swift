//
//  MarketplaceViewModel.swift
//  SynfluencersIOS
//
//  Owns the marketplace state: current filters, fetched listings,
//  loading/empty/error flags, categories cache, and the inquiry
//  flow. APIClient passed per-method, same as FeedViewModel.
//

import Foundation

@MainActor
final class MarketplaceViewModel: ObservableObject {

    // MARK: - State

    @Published private(set) var listings: [Listing] = []
    @Published private(set) var categories: [ListingCategory] = []
    @Published private(set) var isLoading = false
    @Published private(set) var hasMore = true
    @Published var errorMessage: String?

    // Filters / sort — published so the UI can two-way bind via $vm.…
    @Published var selectedCategory: String? = nil      // nil = "All"
    @Published var searchText: String = ""
    @Published var sort: SortOption = .recent

    enum SortOption: String, CaseIterable, Identifiable {
        case recent     = "recent"
        case priceAsc   = "price_asc"
        case priceDesc  = "price_desc"
        case popular    = "popular"
        var id: String { rawValue }
        var label: String {
            switch self {
            case .recent:    return "Most recent"
            case .priceAsc:  return "Price: low → high"
            case .priceDesc: return "Price: high → low"
            case .popular:   return "Most viewed"
            }
        }
    }

    private let pageSize = 24

    // MARK: - Categories (cached for the session)

    func loadCategoriesIfNeeded(api: APIClient) async {
        guard categories.isEmpty else { return }
        do {
            let cats: [ListingCategory] = try await api.get("/api/listings/categories")
            categories = cats
        } catch {
            // Non-fatal — the chip row falls back to a baked-in list.
        }
    }

    // MARK: - Browse

    func loadInitial(api: APIClient) async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            let page: [Listing] = try await api.get("/api/listings", query: buildQuery(offset: 0))
            listings = page
            hasMore = page.count >= pageSize
        } catch let err as APIError {
            errorMessage = err.errorDescription
            listings = []
        } catch {
            errorMessage = error.localizedDescription
            listings = []
        }
    }

    func refresh(api: APIClient) async {
        await loadInitial(api: api)
    }

    func loadMore(api: APIClient) async {
        guard hasMore, !isLoading else { return }
        isLoading = true
        defer { isLoading = false }
        do {
            let page: [Listing] = try await api.get(
                "/api/listings",
                query: buildQuery(offset: listings.count)
            )
            let existing = Set(listings.map(\.id))
            listings.append(contentsOf: page.filter { !existing.contains($0.id) })
            hasMore = page.count >= pageSize
        } catch let err as APIError {
            errorMessage = err.errorDescription
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    // MARK: - Detail + inquiry

    /// Fetch the full detail for a listing (returns `photos: [...]`
    /// + untruncated description). View opens a sheet bound to the
    /// returned listing.
    func loadDetail(id: Int, api: APIClient) async -> Listing? {
        do {
            let l: Listing = try await api.get("/api/listings/\(id)")
            return l
        } catch let err as APIError {
            errorMessage = err.errorDescription
            return nil
        } catch {
            errorMessage = error.localizedDescription
            return nil
        }
    }

    /// Send an inquiry. Returns true on success; false (with
    /// errorMessage set) on failure.
    @discardableResult
    func sendInquiry(
        listingId: Int,
        message: String,
        contactHint: String,
        api: APIClient
    ) async -> Bool {
        do {
            let _: Inquiry = try await api.post(
                "/api/listings/\(listingId)/inquire",
                body: InquireBody(message: message, contactHint: contactHint)
            )
            return true
        } catch let err as APIError {
            errorMessage = err.errorDescription
            return false
        } catch {
            errorMessage = error.localizedDescription
            return false
        }
    }

    // MARK: - Helpers

    private func buildQuery(offset: Int) -> [String: String] {
        var q: [String: String] = [
            "limit":  "\(pageSize)",
            "offset": "\(offset)",
            "sort":   sort.rawValue,
        ]
        if let cat = selectedCategory { q["category"] = cat }
        let trimmed = searchText.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmed.isEmpty { q["q"] = trimmed }
        return q
    }
}
