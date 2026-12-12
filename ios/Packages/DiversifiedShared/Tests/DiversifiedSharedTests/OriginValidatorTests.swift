import Foundation
import Testing
@testable import DiversifiedShared

@Suite("OriginValidatorTests")
struct OriginValidatorTests {
    @Test("Allows production apex and subdomains on main frame")
    func allowsProductionApexAndSubdomainsOnMainFrame() {
        let validator = OriginValidator.production

        #expect(validator.validate(url: URL(string: "https://diversified.app/learn"), isMainFrame: true) == .allowed)
        #expect(validator.validate(url: URL(string: "https://www.diversified.app/learn/accounting"), isMainFrame: true) == .allowed)
        #expect(validator.validate(url: URL(string: "https://STUDIO.DIVERSIFIED.APP/curriculum"), isMainFrame: true) == .allowed)
        #expect(validator.bridgeError(for: URL(string: "https://diversified.app/learn"), isMainFrame: true) == nil)
    }

    @Test("Rejects subframes even for trusted origins")
    func rejectsSubframesEvenForTrustedOrigins() {
        let validator = OriginValidator.debug

        #expect(
            validator.validate(url: URL(string: "https://diversified.app/learn"), isMainFrame: false)
                == .rejected(.nonMainFrame)
        )
        #expect(
            validator.validate(url: URL(string: "http://127.0.0.1:3001/learn"), isMainFrame: false)
                == .rejected(.nonMainFrame)
        )
        let bridgeError = validator.bridgeError(for: URL(string: "https://diversified.app/learn"), isMainFrame: false)
        #expect(bridgeError?.code == .unauthorizedOrigin)
    }

    @Test("Rejects youtube-nocookie.com and external origins")
    func rejectsYouTubeNoCookieAndExternalOrigins() {
        let validator = OriginValidator.debug

        #expect(
            validator.validate(url: URL(string: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"), isMainFrame: false)
                == .rejected(.nonMainFrame)
        )
        #expect(
            validator.validate(url: URL(string: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"), isMainFrame: true)
                == .rejected(.disallowedHost)
        )
        #expect(
            validator.validate(url: URL(string: "https://youtube-nocookie.com/"), isMainFrame: true)
                == .rejected(.disallowedHost)
        )
    }

    @Test("Rejects spoofed suffix domains and credential injection")
    func rejectsSpoofedSuffixesAndLookalikeDomains() {
        let validator = OriginValidator.production

        let spoofed = [
            "https://evil-diversified.app/learn",
            "https://notdiversified.app/learn",
            "https://diversified.app.evil.com/learn",
            "https://diversified.app@evil.com/learn",
            "https://user:pass@diversified.app/learn",
        ]
        for raw in spoofed {
            #expect(!validator.isAllowed(url: URL(string: raw), isMainFrame: true), "Expected rejection for \(raw)")
        }

        #expect(validator.validate(scheme: "https", host: ".diversified.app", isMainFrame: true) == .rejected(.disallowedHost))
        #expect(validator.validate(scheme: "https", host: "..diversified.app", isMainFrame: true) == .rejected(.disallowedHost))
        #expect(validator.validate(scheme: "https", host: "diversified.app.", isMainFrame: true) == .rejected(.disallowedHost))
    }

    @Test("Rejects file://, javascript:, about:blank, and plaintext production HTTP")
    func rejectsDangerousSchemesAndPlaintextProductionHTTP() {
        let prod = OriginValidator.production

        #expect(prod.validate(url: URL(string: "http://diversified.app/learn"), isMainFrame: true) == .rejected(.disallowedScheme))
        #expect(prod.validate(url: URL(string: "file:///Users/test/index.html"), isMainFrame: true) == .rejected(.disallowedScheme))
        #expect(prod.validate(url: URL(string: "javascript:alert(1)"), isMainFrame: true) == .rejected(.disallowedScheme))
        #expect(prod.validate(url: URL(string: "about:blank"), isMainFrame: true) == .rejected(.disallowedScheme))
        #expect(prod.validate(url: nil, isMainFrame: true) == .rejected(.missingURL))
    }

    @Test("Allows localhost HTTP only when allowLocalhost is enabled")
    func localhostAllowedOnlyWhenExplicitlyEnabled() {
        let prod = OriginValidator.production
        let debug = OriginValidator.debug

        #expect(prod.validate(url: URL(string: "http://127.0.0.1:3001/learn"), isMainFrame: true) == .rejected(.disallowedHost))
        #expect(prod.validate(url: URL(string: "http://localhost:3000/learn"), isMainFrame: true) == .rejected(.disallowedHost))
        #expect(debug.validate(url: URL(string: "http://127.0.0.1:3001/learn"), isMainFrame: true) == .allowed)
        #expect(debug.validate(url: URL(string: "http://localhost:3000/learn"), isMainFrame: true) == .allowed)
        #expect(debug.validate(url: URL(string: "http://diversified.app/learn"), isMainFrame: true) == .rejected(.disallowedScheme))
    }

    @Test("Allows Vercel preview host only when explicitly configured")
    func vercelPreviewHostRequiresExplicitOptIn() throws {
        let prod = OriginValidator.production
        let previewURL = try #require(URL(string: "https://ragbot-pr-48-preview.vercel.app/learn"))
        let unrelatedPreview = try #require(URL(string: "https://other-project.vercel.app/learn"))

        #expect(!prod.isAllowed(url: previewURL, isMainFrame: true))

        let staging = OriginValidator(allowVercelPreviewHosts: true)
        #expect(staging.isAllowed(url: previewURL, isMainFrame: true))
        #expect(!staging.isAllowed(url: unrelatedPreview, isMainFrame: true))

        let pinnedHost = OriginValidator(allowedExactHosts: ["custom-staging.vercel.app"])
        #expect(pinnedHost.isAllowed(url: URL(string: "https://custom-staging.vercel.app/learn"), isMainFrame: true))
        #expect(!pinnedHost.isAllowed(url: previewURL, isMainFrame: true))
    }
}
