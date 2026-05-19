//
//  CreateListingViewModel.swift
//  SynfluencersIOS
//
//  Drives the "List a service" form. Tracks form fields, the
//  pending PhotoSelection items being uploaded, and the final
//  submit POST. Up to 5 photos per listing.
//

import Foundation
import SwiftUI
import PhotosUI

@MainActor
final class CreateListingViewModel: ObservableObject {

    // MARK: - Form state

    @Published var title         = ""
    @Published var description   = ""
    @Published var category      = "shoutout"
    @Published var price         = ""          // dollars, as typed
    @Published var deliveryDays  = 7
    @Published var locationLabel = ""
    @Published var locationLat   = ""          // optional
    @Published var locationLng   = ""          // optional
    @Published var isActive      = true

    // MARK: - Photo selection + upload state

    /// Each entry tracks one photo through pick → upload → settled URL.
    struct Photo: Identifiable {
        let id = UUID()
        /// The item delivered by PhotosPicker (nil for already-uploaded
        /// photos when editing an existing listing).
        var pickerItem: PhotosPickerItem?
        /// The encoded image bytes (set once the picker's load completes).
        var imageData: Data?
        /// Final Cloudinary URL after a successful POST /api/upload.
        var uploadedURL: String?
        /// Per-photo failure message if upload failed.
        var error: String?
        /// Active upload flag.
        var isUploading: Bool = false

        /// SwiftUI preview from the local image bytes; the listing's
        /// already-saved URL fallback when editing.
        var previewURL: URL? {
            uploadedURL.flatMap { URL(string: $0) }
        }
        var hasImage: Bool { imageData != nil || uploadedURL != nil }
    }

    @Published var photos: [Photo] = []
    static let maxPhotos = 5

    /// Picker-item bindings — when these change, the VM loads their
    /// transferable bytes + kicks off an upload.
    @Published var pickerSelection: [PhotosPickerItem] = [] {
        didSet { Task { await handlePickerChange() } }
    }

    // MARK: - Submit

    @Published var isSubmitting = false
    @Published var submitError: String?
    @Published var didFinish = false      // view dismisses when true

    private func handlePickerChange() async {
        // PhotosPickerItem doesn't fire didSet on .selection changes if
        // you ignore them; this handler turns each new item into a
        // Photo + an upload task. We dedup by stable identity via
        // `itemIdentifier` so re-renders don't double-add.
        let existing = Set(photos.compactMap { $0.pickerItem?.itemIdentifier })
        for item in pickerSelection where !existing.contains(item.itemIdentifier) {
            guard photos.count < CreateListingViewModel.maxPhotos else { break }
            photos.append(Photo(pickerItem: item))
        }
        // Drop items the user removed (any photo whose pickerItem is no
        // longer in pickerSelection and which never finished uploading).
        let kept = Set(pickerSelection.map(\.itemIdentifier))
        photos.removeAll { p in
            guard let it = p.pickerItem else { return false }       // already uploaded
            return !kept.contains(it.itemIdentifier) && p.uploadedURL == nil
        }
    }

    /// Per-photo upload — called once we have an APIClient in scope
    /// (View triggers via .onChange on photo count).
    func uploadPendingPhotos(api: APIClient) async {
        for idx in photos.indices {
            // Skip already-uploaded + currently uploading
            if photos[idx].uploadedURL != nil || photos[idx].isUploading { continue }
            guard let item = photos[idx].pickerItem else { continue }
            photos[idx].isUploading = true
            photos[idx].error = nil
            do {
                guard let data = try await item.loadTransferable(type: Data.self) else {
                    photos[idx].error = "Couldn't read photo"
                    photos[idx].isUploading = false
                    continue
                }
                photos[idx].imageData = data
                let resp: UploadResponse = try await api.upload(
                    "/api/upload",
                    fileFieldName: "file",
                    fileName: "photo-\(photos[idx].id).jpg",
                    mimeType: "image/jpeg",
                    data: data
                )
                photos[idx].uploadedURL = resp.url
            } catch let err as APIError {
                photos[idx].error = err.errorDescription
            } catch {
                photos[idx].error = error.localizedDescription
            }
            photos[idx].isUploading = false
        }
    }

    func remove(photo: Photo) {
        photos.removeAll { $0.id == photo.id }
        if let it = photo.pickerItem {
            pickerSelection.removeAll { $0.itemIdentifier == it.itemIdentifier }
        }
    }

    /// Validates the form + POSTs. `didFinish` flips true on success
    /// so the parent view dismisses itself.
    func submit(api: APIClient) async {
        guard !isSubmitting else { return }
        // Validation
        let titleTrim = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !titleTrim.isEmpty, titleTrim.count <= 120 else {
            submitError = "Title is required (max 120 chars)."
            return
        }
        let descTrim = description.trimmingCharacters(in: .whitespacesAndNewlines)
        guard descTrim.count <= 4000 else {
            submitError = "Description too long (max 4000 chars)."
            return
        }
        guard let dollars = Int(price), dollars >= 0, dollars <= 1_000_000 else {
            submitError = "Enter a price between $0 and $1,000,000."
            return
        }
        let stillUploading = photos.contains { $0.isUploading }
        if stillUploading {
            submitError = "Wait for photos to finish uploading."
            return
        }
        // Collect successful uploads, surface a warning if any failed.
        let urls = photos.compactMap(\.uploadedURL)
        if urls.isEmpty && !photos.isEmpty {
            submitError = "Photo uploads failed. Remove the failed photos or try again."
            return
        }

        isSubmitting = true
        submitError = nil
        defer { isSubmitting = false }

        let lat = Double(locationLat) ?? 0
        let lng = Double(locationLng) ?? 0
        let body = CreateListingBody(
            title: titleTrim,
            description: descTrim,
            category: category,
            priceCents: dollars * 100,
            currency: "USD",
            deliveryDays: deliveryDays,
            photos: urls,
            locationLabel: locationLabel.trimmingCharacters(in: .whitespacesAndNewlines),
            locationLat: lat,
            locationLng: lng,
            isActive: isActive
        )
        do {
            let _: Listing = try await api.post("/api/listings", body: body)
            didFinish = true
        } catch let err as APIError {
            submitError = err.errorDescription
        } catch {
            submitError = error.localizedDescription
        }
    }
}
