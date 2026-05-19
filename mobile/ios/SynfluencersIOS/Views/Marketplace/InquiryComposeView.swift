//
//  InquiryComposeView.swift
//  SynfluencersIOS
//
//  Bottom-sheet form for sending an inquiry on a listing. Posts to
//  /api/listings/<id>/inquire and dismisses on success.
//

import SwiftUI

struct InquiryComposeView: View {
    let listing: Listing
    @EnvironmentObject private var api: APIClient
    @EnvironmentObject private var marketVM: MarketplaceViewModel
    @Environment(\.dismiss) private var dismiss

    @State private var message = ""
    @State private var contactHint = ""
    @State private var isSubmitting = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: Space.s5) {
                    header
                    BrandTextField(
                        "Hi! I'd love to book you for…",
                        text: $message,
                        keyboard: .default,
                        autocapitalize: .sentences,
                        submitLabel: .next
                    )
                    BrandTextField(
                        "Best way to reach you (optional)",
                        text: $contactHint,
                        keyboard: .default,
                        autocapitalize: .never,
                        submitLabel: .send
                    ) {
                        Task { await submit() }
                    }
                    if let err = errorMessage {
                        Text(err)
                            .font(.brand.bodySm)
                            .foregroundStyle(Color.brand.blood)
                    }
                    PrimaryButton(
                        "Send inquiry",
                        systemImage: "paperplane.fill",
                        isLoading: isSubmitting
                    ) {
                        Task { await submit() }
                    }
                    .disabled(!canSubmit)
                }
                .padding(Space.s5)
            }
            .background(Color.brand.ink)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Cancel") { dismiss() }
                        .foregroundStyle(Color.brand.textSecondary)
                }
            }
            .toolbarBackground(Color.brand.coal, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .navigationBarTitleDisplayMode(.inline)
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: Space.s2) {
            Text("✦ Send inquiry ✦").brandEyebrow()
            Text("Reach out to \(listing.seller.displayName)")
                .font(.brand.displayMd)
                .foregroundStyle(Color.brand.bone)
            Text("About “\(listing.title)”")
                .font(.brand.bodyMd)
                .foregroundStyle(Color.brand.textSecondary)
        }
    }

    private var canSubmit: Bool {
        !isSubmitting && message.trimmingCharacters(in: .whitespacesAndNewlines).count >= 4
    }

    private func submit() async {
        guard canSubmit else { return }
        isSubmitting = true
        errorMessage = nil
        let ok = await marketVM.sendInquiry(
            listingId: listing.id,
            message: message.trimmingCharacters(in: .whitespacesAndNewlines),
            contactHint: contactHint.trimmingCharacters(in: .whitespacesAndNewlines),
            api: api
        )
        isSubmitting = false
        if ok {
            dismiss()
        } else {
            errorMessage = marketVM.errorMessage ?? "Couldn't send inquiry."
        }
    }
}
