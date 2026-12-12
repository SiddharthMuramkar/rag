import AuthenticationServices
import DiversifiedShared
import SwiftUI
import UIKit

/// Native first-launch onboarding sheet compliant with App Store Guideline 4.8:
/// Official `SignInWithAppleButton` (`ASAuthorizationAppleIDButton`) placed ABOVE
/// Google and Email sign-in with equal width, height, and visual prominence.
public struct OnboardingSheetView: View {
    @Environment(\.colorScheme) private var colorScheme

    public let onSignInWithApple: () async -> String?
    public let onSignInWithGoogle: () async -> String?
    public let onContinueWithEmail: () -> Void
    public let onExploreOffline: () -> Void

    @State private var isAuthenticating = false
    @State private var errorMessage: String?

    public init(
        onSignInWithApple: @escaping () async -> String?,
        onSignInWithGoogle: @escaping () async -> String?,
        onContinueWithEmail: @escaping () -> Void,
        onExploreOffline: @escaping () -> Void
    ) {
        self.onSignInWithApple = onSignInWithApple
        self.onSignInWithGoogle = onSignInWithGoogle
        self.onContinueWithEmail = onContinueWithEmail
        self.onExploreOffline = onExploreOffline
    }

    public var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 24) {
                    heroHeader

                    featureHighlights

                    if let errorMessage {
                        Text(errorMessage)
                            .font(.footnote)
                            .foregroundStyle(.red)
                            .multilineTextAlignment(.center)
                            .padding(.horizontal, 12)
                    }

                    authButtonStack
                }
                .padding(.horizontal, 20)
                .padding(.top, 20)
                .padding(.bottom, 28)
            }
            .background(Color(.systemGroupedBackground))
            .navigationBarTitleDisplayMode(.inline)
        }
        .interactiveDismissDisabled(isAuthenticating)
        .accessibilityIdentifier("diversified.onboarding.sheet")
    }

    private var heroHeader: some View {
        let accent = DiversifiedPalette.brandBlue(for: colorScheme)
        return VStack(spacing: 12) {
            ZStack {
                RoundedRectangle(cornerRadius: 22, style: .continuous)
                    .fill(accent.opacity(0.14))
                    .frame(width: 72, height: 72)
                Image(systemName: "chart.line.uptrend.xyaxis")
                    .font(.system(size: 32, weight: .semibold))
                    .foregroundStyle(accent)
            }

            Text("Welcome to Diversified")
                .font(.title2.weight(.bold))
                .multilineTextAlignment(.center)

            Text("Master Aswath Damodaran’s 7-course finance curriculum with interactive models, Dynamic Island study telemetry, and offline valuation tools.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
        }
    }

    private var featureHighlights: some View {
        VStack(alignment: .leading, spacing: 14) {
            featureRow(
                symbol: "book.pages.fill",
                title: "7 Courses · 45 Interactive Lessons",
                detail: "Structured progression from Accounting to Valuation and the Corporate Life Cycle."
            )
            featureRow(
                symbol: "waveform.path.ecg",
                title: "Dynamic Island & Home Screen Widgets",
                detail: "Live study progress, quiz counters, and one-tap lesson resume."
            )
            featureRow(
                symbol: "function",
                title: "Airplane-Mode Curriculum & Calculator",
                detail: "Browse all 45 lessons and run 8 valuation models completely offline."
            )
        }
        .padding(16)
        .adaptiveGlass(in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    }

    private func featureRow(symbol: String, title: String, detail: String) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: symbol)
                .font(.headline)
                .foregroundStyle(DiversifiedPalette.brandBlue(for: colorScheme))
                .frame(width: 28, height: 28)
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.subheadline.weight(.semibold))
                Text(detail)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
        }
    }

    private var authButtonStack: some View {
        VStack(spacing: 12) {
            // App Store Guideline 4.8: Official Sign in with Apple button placed ABOVE Google & Email.
            NativeSignInWithAppleButton(
                style: colorScheme == .dark ? .white : .black,
                isEnabled: !isAuthenticating
            ) {
                runAuth(onSignInWithApple)
            }
            .frame(maxWidth: .infinity)
            .frame(height: 50)
            .accessibilityIdentifier("diversified.onboarding.appleButton")

            Button {
                runAuth(onSignInWithGoogle)
            } label: {
                HStack(spacing: 8) {
                    Image(systemName: "globe")
                        .font(.body.weight(.semibold))
                    Text("Continue with Google")
                        .font(.body.weight(.semibold))
                }
                .frame(maxWidth: .infinity)
                .frame(height: 50)
                .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .strokeBorder(Color.primary.opacity(0.16), lineWidth: 1)
                )
            }
            .buttonStyle(.plain)
            .disabled(isAuthenticating)
            .accessibilityIdentifier("diversified.onboarding.googleButton")

            Button {
                HapticsEngine.shared.selection()
                onContinueWithEmail()
            } label: {
                HStack(spacing: 8) {
                    Image(systemName: "envelope.fill")
                        .font(.subheadline.weight(.semibold))
                    Text("Continue with Email Code")
                        .font(.subheadline.weight(.semibold))
                }
                .frame(maxWidth: .infinity)
                .frame(height: 48)
            }
            .buttonStyle(.bordered)
            .disabled(isAuthenticating)
            .accessibilityIdentifier("diversified.onboarding.emailButton")

            Button {
                HapticsEngine.shared.selection()
                onExploreOffline()
            } label: {
                Text("Explore Offline Studio First")
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity)
                    .frame(minHeight: 44)
            }
            .buttonStyle(.plain)
            .disabled(isAuthenticating)
            .accessibilityIdentifier("diversified.onboarding.exploreOfflineButton")

            if isAuthenticating {
                ProgressView("Signing in…")
                    .font(.caption)
                    .padding(.top, 4)
            }
        }
    }

    private func runAuth(_ action: @escaping () async -> String?) {
        guard !isAuthenticating else { return }
        errorMessage = nil
        isAuthenticating = true
        HapticsEngine.shared.impact(style: .light)
        Task {
            let err = await action()
            isAuthenticating = false
            errorMessage = err
        }
    }
}

/// Official Apple `ASAuthorizationAppleIDButton` (`SignInWithAppleButton` HIG equivalent)
/// routing taps into WorkOS `AppleOAuth` PKCE via `ASWebAuthenticationSession`.
private struct NativeSignInWithAppleButton: UIViewRepresentable {
    let style: ASAuthorizationAppleIDButton.Style
    let isEnabled: Bool
    let action: () -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(action: action)
    }

    func makeUIView(context: Context) -> ASAuthorizationAppleIDButton {
        let button = ASAuthorizationAppleIDButton(type: .continue, style: style)
        button.cornerRadius = 12
        button.addTarget(
            context.coordinator,
            action: #selector(Coordinator.handleTap),
            for: .touchUpInside
        )
        return button
    }

    func updateUIView(_ uiView: ASAuthorizationAppleIDButton, context: Context) {
        context.coordinator.action = action
        uiView.isEnabled = isEnabled
        uiView.alpha = isEnabled ? 1.0 : 0.6
    }

    @MainActor
    final class Coordinator: NSObject {
        var action: () -> Void
        init(action: @escaping () -> Void) { self.action = action }
        @objc func handleTap() { action() }
    }
}
