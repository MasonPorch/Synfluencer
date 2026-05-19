//
//  SignInView.swift
//  SynfluencersIOS
//
//  Sign in / sign up. Toggles between login + register modes. Both
//  call the backend, store the JWT on success, and let RootView
//  swap into the tab bar.
//

import SwiftUI

struct SignInView: View {
    @EnvironmentObject private var auth: AuthStore
    @EnvironmentObject private var api: APIClient

    enum Mode { case login, register }
    @State private var mode: Mode = .login

    @State private var email = ""
    @State private var password = ""
    @State private var displayName = ""
    @State private var isSubmitting = false
    @State private var errorMessage: String?

    @FocusState private var focused: Field?
    private enum Field { case email, password, displayName }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Space.s6) {
                header

                VStack(spacing: Space.s4) {
                    BrandTextField(
                        "Email",
                        text: $email,
                        keyboard: .emailAddress,
                        contentType: .emailAddress
                    )
                    .focused($focused, equals: .email)

                    BrandTextField(
                        "Password (8+ chars)",
                        text: $password,
                        isSecure: true,
                        contentType: mode == .login ? .password : .newPassword,
                        submitLabel: mode == .register ? .next : .go
                    )
                    .focused($focused, equals: .password)

                    if mode == .register {
                        BrandTextField(
                            "Display name (optional)",
                            text: $displayName,
                            autocapitalize: .words,
                            submitLabel: .go
                        )
                        .focused($focused, equals: .displayName)
                        .transition(.move(edge: .top).combined(with: .opacity))
                    }
                }

                if let errorMessage {
                    Text(errorMessage)
                        .font(.brand.bodySm)
                        .foregroundStyle(Color.brand.blood)
                        .frame(maxWidth: .infinity, alignment: .center)
                }

                PrimaryButton(
                    mode == .login ? "Sign in" : "Create account",
                    systemImage: mode == .login ? "arrow.right" : "sparkles",
                    isLoading: isSubmitting,
                    action: submit
                )
                .disabled(!canSubmit)

                modeToggle
            }
            .padding(Space.s5)
            .frame(maxWidth: 480, alignment: .leading)
        }
        .background(Color.brand.ink.ignoresSafeArea())
        .scrollDismissesKeyboard(.interactively)
        .animation(.easeInOut(duration: 0.2), value: mode)
        .onAppear { focused = .email }
    }

    // MARK: - Header

    private var header: some View {
        VStack(alignment: .leading, spacing: Space.s2) {
            Text("✦ Synfluencers ✦").brandEyebrow()
            Text(mode == .login ? "Welcome back." : "Create your account.")
                .font(.brand.displayMd)
                .foregroundStyle(Color.brand.bone)
            Text(mode == .login
                 ? "Sign in with the email and password you used on the site."
                 : "Use any email; password must be 8+ characters.")
                .font(.brand.bodyMd)
                .foregroundStyle(Color.brand.textSecondary)
        }
    }

    // MARK: - Mode toggle (login ↔ register)

    private var modeToggle: some View {
        HStack {
            Spacer()
            Button {
                withAnimation {
                    mode = (mode == .login) ? .register : .login
                    errorMessage = nil
                }
            } label: {
                Text(mode == .login
                     ? "No account yet? Create one"
                     : "Have an account? Sign in")
                .font(.brand.bodyMd)
                .foregroundStyle(Color.brand.pinkSoft)
                .underline()
            }
            Spacer()
        }
    }

    // MARK: - Validation + submit

    private var canSubmit: Bool {
        guard !isSubmitting else { return false }
        let emailOk = email.contains("@") && email.count > 4
        let pwOk    = password.count >= 8
        return emailOk && pwOk
    }

    private func submit() {
        guard canSubmit else { return }
        errorMessage = nil
        isSubmitting = true
        Task {
            do {
                let envelope: AuthEnvelope
                switch mode {
                case .login:
                    envelope = try await api.post(
                        "/api/auth/login",
                        body: LoginBody(email: email.lowercased(), password: password)
                    )
                case .register:
                    let handle = email
                        .split(separator: "@").first.map(String.init) ?? "user"
                    let safeHandle = handle
                        .filter { $0.isLetter || $0.isNumber || $0 == "_" }
                        .lowercased()
                        .prefix(20)
                    envelope = try await api.post(
                        "/api/auth/register",
                        body: RegisterBody(
                            email: email.lowercased(),
                            password: password,
                            username: String(safeHandle),
                            displayName: displayName.isEmpty ? nil : displayName
                        )
                    )
                }
                auth.save(token: envelope.accessToken, me: envelope.user)
                // Ask for push permission in-context (right after the
                // user just demonstrated intent by signing up / in).
                // System rule of thumb: in-context prompts convert 3-5x
                // better than cold-on-launch ones.
                await PushManager.shared.requestAuthorizationIfNeeded()
            } catch let apiError as APIError {
                errorMessage = apiError.errorDescription
            } catch {
                errorMessage = error.localizedDescription
            }
            isSubmitting = false
        }
    }
}

#Preview {
    SignInView()
        .environmentObject(AuthStore())
        .environmentObject(APIClient(auth: AuthStore()))
}
