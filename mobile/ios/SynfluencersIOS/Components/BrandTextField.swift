//
//  BrandTextField.swift
//  SynfluencersIOS
//
//  Input field matching the web's form-row styling — dark fill,
//  hairline border, pink focus accent.
//
//  Usage:
//      BrandTextField("Email", text: $email, keyboard: .emailAddress)
//      BrandTextField("Password", text: $password, isSecure: true)
//

import SwiftUI
import UIKit  // UIKeyboardType / UITextContentType live in UIKit

struct BrandTextField: View {
    let placeholder: String
    @Binding var text: String
    var isSecure: Bool = false
    var keyboard: UIKeyboardType = .default
    var contentType: UITextContentType? = nil
    var autocapitalize: TextInputAutocapitalization = .never
    var submitLabel: SubmitLabel = .next
    var onSubmit: (() -> Void)? = nil
    @FocusState private var isFocused: Bool

    var body: some View {
        Group {
            if isSecure {
                SecureField(placeholder, text: $text)
            } else {
                TextField(placeholder, text: $text)
            }
        }
        .focused($isFocused)
        .keyboardType(keyboard)
        .textContentType(contentType)
        .textInputAutocapitalization(autocapitalize)
        .autocorrectionDisabled()
        .submitLabel(submitLabel)
        .onSubmit { onSubmit?() }
        .padding(.vertical, Space.s3)
        .padding(.horizontal, Space.s4)
        .background(Color.white.opacity(0.03))
        .foregroundStyle(Color.brand.textPrimary)
        .overlay(
            RoundedRectangle(cornerRadius: Radius.md)
                .stroke(
                    isFocused
                        ? Color.brand.pink.opacity(0.45)
                        : Color.white.opacity(0.1),
                    lineWidth: 1
                )
        )
        .clipShape(RoundedRectangle(cornerRadius: Radius.md))
        .animation(.easeInOut(duration: 0.18), value: isFocused)
    }
}
