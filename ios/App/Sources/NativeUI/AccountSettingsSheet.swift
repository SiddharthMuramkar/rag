import ActivityKit
import DiversifiedShared
import LocalAuthentication
import SwiftUI

/// Native Account & Settings sheet implementing:
/// - Face ID / biometric app lock toggle (`LocalAuthentication` + `KeychainStore`)
/// - Progress Backup / Restore JSON (`ShareExportPresenter`)
/// - Notification & Live Activity preferences (`PushNotificationManager`)
/// - Direct Offline Studio switcher
/// - Educational disclaimer & legal links
/// - App Store Guideline 5.1.1(v) 2-step permanent Account Deletion
public struct AccountSettingsSheet: View {
    @Environment(\.dismiss) private var dismiss

    public let session: AuthSessionResponse
    public let onSignInRequested: () -> Void
    public let onSignOut: () async -> Void
    public let onDeleteAccount: () async -> Result<Void, BridgeError>
    public let onOpenOfflineStudio: () -> Void
    public let onOpenLegalURL: (URL) -> Void
    public let onProgressImported: (String) -> Void

    @State private var faceIDEnabled: Bool = KeychainStore.shared.isFaceIDLockEnabled()
    @State private var notificationState: NotificationAuthorizationState = PushNotificationManager.shared.authorizationState
    @State private var statusBanner: String?
    @State private var errorBanner: String?
    @State private var showDeleteStepOneAlert = false
    @State private var showDeleteStepTwoSheet = false
    @State private var deleteConfirmationText = ""
    @State private var isBusy = false

    public init(
        session: AuthSessionResponse,
        onSignInRequested: @escaping () -> Void,
        onSignOut: @escaping () async -> Void,
        onDeleteAccount: @escaping () async -> Result<Void, BridgeError>,
        onOpenOfflineStudio: @escaping () -> Void,
        onOpenLegalURL: @escaping (URL) -> Void,
        onProgressImported: @escaping (String) -> Void
    ) {
        self.session = session
        self.onSignInRequested = onSignInRequested
        self.onSignOut = onSignOut
        self.onDeleteAccount = onDeleteAccount
        self.onOpenOfflineStudio = onOpenOfflineStudio
        self.onOpenLegalURL = onOpenLegalURL
        self.onProgressImported = onProgressImported
    }

    public var body: some View {
        NavigationStack {
            List {
                accountSection
                securityAndNotificationsSection
                offlineAndBackupSection
                legalSection
                if session.authenticated {
                    dangerZoneSection
                }
            }
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { dismiss() }
                        .disabled(isBusy)
                }
            }
            .task {
                notificationState = await PushNotificationManager.shared.refreshAuthorizationStatus()
            }
            .alert("Permanently Delete Account?", isPresented: $showDeleteStepOneAlert) {
                Button("Cancel", role: .cancel) {}
                Button("Continue", role: .destructive) {
                    deleteConfirmationText = ""
                    showDeleteStepTwoSheet = true
                }
            } message: {
                Text("This permanently erases your Diversified account, 7-course progress, mastery exams, and push tokens. This cannot be undone.")
            }
            .sheet(isPresented: $showDeleteStepTwoSheet) {
                deleteConfirmationStepTwoSheet
            }
        }
        .accessibilityIdentifier("diversified.settings.sheet")
    }

    // MARK: - Sections

    private var accountSection: some View {
        Section("Account") {
            if session.authenticated, let user = session.user {
                VStack(alignment: .leading, spacing: 4) {
                    Text(displayName(for: user))
                        .font(.headline)
                    Text(user.email)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
                .padding(.vertical, 4)

                Button("Sign Out") {
                    isBusy = true
                    Task {
                        await onSignOut()
                        isBusy = false
                        dismiss()
                    }
                }
                .disabled(isBusy)
            } else {
                Button {
                    dismiss()
                    onSignInRequested()
                } label: {
                    Label("Sign In to Sync Progress", systemImage: "person.badge.key.fill")
                }
            }

            if let statusBanner {
                Text(statusBanner)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            if let errorBanner {
                Text(errorBanner)
                    .font(.caption)
                    .foregroundStyle(.red)
            }
        }
    }

    private var securityAndNotificationsSection: some View {
        Section("Security & Notifications") {
            Toggle(
                isOn: Binding(
                    get: { faceIDEnabled },
                    set: { desired in
                        Task { await updateFaceIDPreference(desired) }
                    }
                )
            ) {
                Label("Require Face ID Lock", systemImage: "faceid")
            }
            .accessibilityIdentifier("diversified.settings.faceIDToggle")

            HStack {
                Label("Live Activities", systemImage: "waveform.path.ecg")
                Spacer()
                Text(ActivityAuthorizationInfo().areActivitiesEnabled ? "Enabled" : "Off in iOS Settings")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }

            HStack {
                Label("Study Notifications", systemImage: "bell.badge")
                Spacer()
                if notificationState == .authorized || notificationState == .provisional {
                    Text("Enabled")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                } else {
                    Button("Enable") {
                        Task {
                            let resp = await PushNotificationManager.shared.requestPermission(provisional: false)
                            notificationState = resp.status
                            statusBanner = resp.status == .authorized
                                ? "Push notifications enabled."
                                : "Enable notifications in iOS Settings if previously denied."
                        }
                    }
                    .font(.subheadline.weight(.semibold))
                }
            }
        }
    }

    private var offlineAndBackupSection: some View {
        Section("Offline & Progress Backup") {
            Button {
                dismiss()
                onOpenOfflineStudio()
            } label: {
                Label("Open Offline Curriculum & Calculator", systemImage: "airplane.circle")
            }
            .accessibilityIdentifier("diversified.settings.openOfflineButton")

            Button {
                Task { await exportLocalSnapshotBackup() }
            } label: {
                Label("Export Progress Backup (JSON)", systemImage: "square.and.arrow.up")
            }
            .disabled(isBusy)

            Button {
                Task { await importBackupJSON() }
            } label: {
                Label("Restore Progress Backup (JSON)", systemImage: "square.and.arrow.down")
            }
            .disabled(isBusy)
        }
    }

    private var legalSection: some View {
        Section("About & Legal") {
            if let privacyURL = URL(string: "https://diversified.app/privacy") {
                Button {
                    onOpenLegalURL(privacyURL)
                } label: {
                    Label("Privacy Policy", systemImage: "hand.raised")
                }
            }
            if let termsURL = URL(string: "https://diversified.app/terms") {
                Button {
                    onOpenLegalURL(termsURL)
                } label: {
                    Label("Terms of Service", systemImage: "doc.text")
                }
            }
            Text("Diversified is an educational study companion based on Aswath Damodaran’s public NYU Stern lectures. Nothing in this app constitutes personalized investment, legal, or tax advice.")
                .font(.caption)
                .foregroundStyle(.secondary)
        }
    }

    private var dangerZoneSection: some View {
        Section {
            Button(role: .destructive) {
                showDeleteStepOneAlert = true
            } label: {
                Label("Delete Account Permanently", systemImage: "trash")
            }
            .disabled(isBusy)
            .accessibilityIdentifier("diversified.settings.deleteAccountButton")
        } footer: {
            Text("Permanent deletion immediately revokes your sessions, removes Sign in with Apple credentials if connected, and erases all server and on-device learning history.")
        }
    }

    // MARK: - Step 2 Confirmation Sheet (Guideline 5.1.1(v))

    private var deleteConfirmationStepTwoSheet: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 18) {
                Text("Confirm Permanent Account Deletion")
                    .font(.title3.weight(.bold))

                Text("Type DELETE below to permanently erase your account, all 7 courses of progress, and mastery test attempts.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)

                TextField("Type DELETE", text: $deleteConfirmationText)
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                    .padding(12)
                    .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                    .accessibilityIdentifier("diversified.settings.deleteConfirmField")

                if let errorBanner {
                    Text(errorBanner)
                        .font(.footnote)
                        .foregroundStyle(.red)
                }

                Button(role: .destructive) {
                    Task { await performPermanentDeletion() }
                } label: {
                    if isBusy {
                        ProgressView()
                            .frame(maxWidth: .infinity)
                            .frame(height: 46)
                    } else {
                        Text("Permanently Delete My Account")
                            .font(.body.weight(.semibold))
                            .frame(maxWidth: .infinity)
                            .frame(height: 46)
                    }
                }
                .buttonStyle(.borderedProminent)
                .tint(.red)
                .disabled(isBusy || deleteConfirmationText.trimmingCharacters(in: .whitespacesAndNewlines) != "DELETE")
                .accessibilityIdentifier("diversified.settings.confirmDeleteFinalButton")

                Spacer()
            }
            .padding(20)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Cancel") { showDeleteStepTwoSheet = false }
                        .disabled(isBusy)
                }
            }
        }
    }

    // MARK: - Actions

    private func updateFaceIDPreference(_ desired: Bool) async {
        errorBanner = nil
        let context = LAContext()
        var authError: NSError?
        guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &authError) else {
            faceIDEnabled = false
            KeychainStore.shared.setFaceIDLockEnabled(false)
            errorBanner = authError?.localizedDescription ?? "Face ID / Touch ID is unavailable on this device."
            return
        }

        do {
            let reason = desired
                ? "Authenticate to lock Diversified with biometrics."
                : "Authenticate to disable biometric lock."
            let ok = try await context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: reason)
            if ok {
                faceIDEnabled = desired
                KeychainStore.shared.setFaceIDLockEnabled(desired)
                statusBanner = desired ? "Face ID lock enabled." : "Face ID lock disabled."
            }
        } catch {
            errorBanner = "Biometric verification did not complete."
        }
    }

    private func exportLocalSnapshotBackup() async {
        errorBanner = nil
        statusBanner = nil
        let snapshot = AppGroupStore.shared.loadWidgetSnapshot() ?? WidgetProgressSnapshot(masteredLessons: 0)
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        guard let data = try? encoder.encode(snapshot),
              let json = String(data: data, encoding: .utf8) else {
            errorBanner = "Unable to serialize progress backup."
            return
        }

        do {
            let response = try await ShareExportPresenter.shared.presentJsonExport(
                ShareJsonExportPayload(
                    filename: "diversified-progress-backup.json",
                    json: json,
                    title: "Diversified Progress Backup"
                )
            )
            if response.completed {
                statusBanner = "Progress backup shared."
            }
        } catch {
            errorBanner = error.localizedDescription
        }
    }

    private func importBackupJSON() async {
        errorBanner = nil
        statusBanner = nil
        do {
            let response = try await ShareExportPresenter.shared.presentJsonImport(maxBytes: 1_048_576)
            if !response.cancelled, let json = response.json {
                onProgressImported(json)
                statusBanner = "Imported \(response.filename ?? "backup file")."
            }
        } catch {
            errorBanner = error.localizedDescription
        }
    }

    private func performPermanentDeletion() async {
        isBusy = true
        errorBanner = nil
        let result = await onDeleteAccount()
        isBusy = false
        switch result {
        case .success:
            showDeleteStepTwoSheet = false
            dismiss()
        case .failure(let error):
            errorBanner = error.message
        }
    }

    private func displayName(for user: AuthUserPayload) -> String {
        let parts = [user.firstName, user.lastName]
            .compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        return parts.isEmpty ? "Diversified Learner" : parts.joined(separator: " ")
    }
}
