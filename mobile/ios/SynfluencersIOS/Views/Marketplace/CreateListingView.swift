//
//  CreateListingView.swift
//  SynfluencersIOS
//
//  "List a service" form. Multi-photo upload via PhotosPicker
//  (iOS 16+ system photo browser), validation, POST.
//

import SwiftUI
import PhotosUI

struct CreateListingView: View {
    @EnvironmentObject private var api: APIClient
    @StateObject private var vm = CreateListingViewModel()
    @Environment(\.dismiss) private var dismiss

    /// Optional callback for parent to refresh its list after a
    /// successful publish.
    let onDidPublish: (() -> Void)?

    init(onDidPublish: (() -> Void)? = nil) {
        self.onDidPublish = onDidPublish
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: Space.s5) {
                    header
                    titleField
                    photoSection
                    categoryAndPrice
                    deliveryField
                    descriptionField
                    locationSection
                    activeToggle
                    if let err = vm.submitError {
                        Text(err)
                            .font(.brand.bodySm)
                            .foregroundStyle(Color.brand.blood)
                    }
                    PrimaryButton(
                        "Publish listing",
                        systemImage: "rocket.fill",
                        isLoading: vm.isSubmitting
                    ) {
                        Task { await vm.submit(api: api) }
                    }
                    .padding(.top, Space.s3)
                }
                .padding(Space.s5)
            }
            .background(Color.brand.ink)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Cancel") { dismiss() }
                        .foregroundStyle(Color.brand.textSecondary)
                }
            }
            .toolbarBackground(Color.brand.coal, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .navigationBarTitleDisplayMode(.inline)
        }
        .onChange(of: vm.didFinish) { _, finished in
            if finished {
                onDidPublish?()
                dismiss()
            }
        }
        .onChange(of: vm.photos.count) { _, _ in
            // Kick uploads for any newly added photos.
            Task { await vm.uploadPendingPhotos(api: api) }
        }
    }

    // MARK: - Sections

    private var header: some View {
        VStack(alignment: .leading, spacing: Space.s2) {
            Text("✦ List a service ✦").brandEyebrow()
            Text("Productize what you do.")
                .font(.brand.displayMd)
                .foregroundStyle(Color.brand.bone)
            Text("Buyers will see this as a card on the marketplace.")
                .font(.brand.bodyMd)
                .foregroundStyle(Color.brand.textSecondary)
        }
    }

    private var titleField: some View {
        VStack(alignment: .leading, spacing: Space.s2) {
            label("Title", hint: "max 120 chars")
            BrandTextField(
                "e.g. \"1-day photoshoot in Miami\"",
                text: $vm.title,
                autocapitalize: .sentences
            )
        }
    }

    private var photoSection: some View {
        VStack(alignment: .leading, spacing: Space.s2) {
            label("Photos", hint: "up to \(CreateListingViewModel.maxPhotos), JPG/PNG ≤10MB each")
            PhotosPicker(
                selection: $vm.pickerSelection,
                maxSelectionCount: CreateListingViewModel.maxPhotos,
                selectionBehavior: .ordered,
                matching: .images
            ) {
                HStack(spacing: Space.s2) {
                    Image(systemName: "photo.on.rectangle.angled")
                    Text("Pick from library")
                        .font(.brand.monoMd)
                        .kerning(0.78)
                }
                .padding(.vertical, Space.s3)
                .padding(.horizontal, Space.s5)
                .background(Color.white.opacity(0.04))
                .foregroundStyle(Color.brand.bone)
                .overlay(
                    Capsule().strokeBorder(Color.white.opacity(0.1), lineWidth: 1)
                )
                .clipShape(Capsule())
            }
            if !vm.photos.isEmpty {
                photoStrip
            }
        }
    }

    private var photoStrip: some View {
        LazyVGrid(
            columns: [GridItem(.adaptive(minimum: 96, maximum: 140), spacing: Space.s2)],
            spacing: Space.s2
        ) {
            ForEach(vm.photos) { photo in
                photoThumb(photo)
            }
        }
    }

    private func photoThumb(_ photo: CreateListingViewModel.Photo) -> some View {
        ZStack(alignment: .topTrailing) {
            ZStack {
                if let data = photo.imageData, let img = UIImage(data: data) {
                    Image(uiImage: img)
                        .resizable()
                        .scaledToFill()
                } else if let url = photo.previewURL {
                    AsyncImage(url: url) { phase in
                        if case .success(let img) = phase {
                            img.resizable().scaledToFill()
                        } else {
                            Color.brand.hairline
                        }
                    }
                } else {
                    Color.brand.hairline
                        .overlay(ProgressView().tint(Color.brand.pink))
                }
                if photo.isUploading {
                    Color.black.opacity(0.4)
                    ProgressView().tint(Color.brand.pinkSoft)
                }
                if let _ = photo.error {
                    Color.brand.blood.opacity(0.55)
                    Image(systemName: "exclamationmark.triangle.fill")
                        .foregroundStyle(Color.brand.bone)
                }
            }
            .frame(maxWidth: .infinity)
            .aspectRatio(1, contentMode: .fill)
            .clipShape(RoundedRectangle(cornerRadius: Radius.md))

            Button {
                vm.remove(photo: photo)
            } label: {
                Image(systemName: "xmark.circle.fill")
                    .font(.system(size: 20))
                    .foregroundStyle(Color.brand.bone, Color.black.opacity(0.65))
            }
            .padding(Space.s1)
        }
    }

    private var categoryAndPrice: some View {
        HStack(alignment: .top, spacing: Space.s3) {
            VStack(alignment: .leading, spacing: Space.s2) {
                label("Category", hint: nil)
                Picker("Category", selection: $vm.category) {
                    Text("Social Media Shoutout").tag("shoutout")
                    Text("Photo Shoot").tag("photoshoot")
                    Text("Video Shoot").tag("videoshoot")
                    Text("Live Stream Appearance").tag("livestream")
                    Text("Brand Collab").tag("collab")
                    Text("Event Hosting").tag("event")
                    Text("Modeling").tag("modeling")
                    Text("Music / DJ / Performance").tag("music")
                    Text("Coaching / Mentoring").tag("coaching")
                    Text("Other").tag("other")
                }
                .pickerStyle(.menu)
                .tint(Color.brand.pinkSoft)
                .padding(.vertical, Space.s2)
                .padding(.horizontal, Space.s3)
                .background(Color.white.opacity(0.03))
                .overlay(
                    RoundedRectangle(cornerRadius: Radius.md)
                        .stroke(Color.white.opacity(0.1), lineWidth: 1)
                )
                .clipShape(RoundedRectangle(cornerRadius: Radius.md))
            }
            VStack(alignment: .leading, spacing: Space.s2) {
                label("Price (USD)", hint: nil)
                BrandTextField(
                    "500",
                    text: $vm.price,
                    keyboard: .numberPad
                )
            }
            .frame(width: 130)
        }
    }

    private var deliveryField: some View {
        VStack(alignment: .leading, spacing: Space.s2) {
            HStack {
                label("Delivery", hint: "days from booking")
                Spacer()
                Text("\(vm.deliveryDays) day\(vm.deliveryDays == 1 ? "" : "s")")
                    .font(.brand.monoMd)
                    .foregroundStyle(Color.brand.pinkSoft)
            }
            Stepper("", value: $vm.deliveryDays, in: 1...90)
                .labelsHidden()
                .tint(Color.brand.pink)
        }
    }

    private var descriptionField: some View {
        VStack(alignment: .leading, spacing: Space.s2) {
            label("Description", hint: "max 4000 chars")
            TextEditor(text: $vm.description)
                .frame(minHeight: 120, maxHeight: 240)
                .foregroundStyle(Color.brand.bone)
                .scrollContentBackground(.hidden)
                .padding(Space.s2)
                .background(Color.white.opacity(0.03))
                .overlay(
                    RoundedRectangle(cornerRadius: Radius.md)
                        .stroke(Color.white.opacity(0.1), lineWidth: 1)
                )
                .clipShape(RoundedRectangle(cornerRadius: Radius.md))
        }
    }

    private var locationSection: some View {
        VStack(alignment: .leading, spacing: Space.s2) {
            label("Location", hint: "optional — enables map view (v1.1)")
            BrandTextField(
                "e.g. \"Miami, FL\"",
                text: $vm.locationLabel,
                autocapitalize: .words
            )
            HStack(spacing: Space.s3) {
                BrandTextField(
                    "Lat (optional)",
                    text: $vm.locationLat,
                    keyboard: .decimalPad
                )
                BrandTextField(
                    "Lng (optional)",
                    text: $vm.locationLng,
                    keyboard: .decimalPad
                )
            }
        }
    }

    private var activeToggle: some View {
        Toggle(isOn: $vm.isActive) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Publish immediately")
                    .font(.brand.bodyMd)
                    .foregroundStyle(Color.brand.bone)
                Text("Uncheck to save as a paused draft.")
                    .font(.brand.bodySm)
                    .foregroundStyle(Color.brand.textTertiary)
            }
        }
        .tint(Color.brand.pink)
    }

    private func label(_ text: String, hint: String?) -> some View {
        HStack(spacing: Space.s2) {
            Text(text)
                .font(.brand.bodyMd)
                .foregroundStyle(Color.brand.bone)
            if let hint {
                Text(hint)
                    .font(.brand.caption)
                    .foregroundStyle(Color.brand.textTertiary)
            }
        }
    }
}
