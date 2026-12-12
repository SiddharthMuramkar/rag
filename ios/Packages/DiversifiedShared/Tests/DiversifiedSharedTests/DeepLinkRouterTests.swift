import Foundation
import Testing
@testable import DiversifiedShared

@Suite("DeepLinkRouterTests")
struct DeepLinkRouterTests {
    private let router = DeepLinkRouter.production

    @Test("Parses custom-scheme lesson URLs and all four interactive actions")
    func parsesCustomSchemeLessonsAndAllFourActions() throws {
        let cases: [(rawAction: String, expected: DeepLinkAction)] = [
            ("continue_lesson", .continueLesson),
            ("continue", .continueLesson),
            ("quick_quiz", .quickQuiz),
            ("next_widget", .nextWidget),
            ("simpler_visual", .simplerVisual),
        ]

        for (rawAction, expectedAction) in cases {
            let url = try #require(
                URL(
                    string: "diversified://learn/accounting?lesson=acc-01-financial-statements-overview&step=acc-01-financial-statements-overview--s2&action=\(rawAction)"
                )
            )
            let result = router.parse(url)
            #expect(
                result
                    == .route(
                        .lesson(
                            courseSlug: "accounting",
                            lessonId: "acc-01-financial-statements-overview",
                            stepId: "acc-01-financial-statements-overview--s2",
                            action: expectedAction
                        )
                    )
            )
            #expect(
                result.route?.webPath
                    == "/learn/accounting?lesson=acc-01-financial-statements-overview&step=acc-01-financial-statements-overview--s2&action=\(expectedAction.rawValue)"
            )
        }
    }

    @Test("Parses custom-scheme top-level and auth callback routes")
    func parsesCustomSchemeTopLevelAndAuthCallbackRoutes() throws {
        #expect(router.parse(try #require(URL(string: "diversified://learn"))) == .route(.journey(mode: nil)))
        #expect(router.route(for: try #require(URL(string: "diversified://learn?mode=qa")))?.webPath == "/learn?mode=qa")
        #expect(
            router.parse(try #require(URL(string: "diversified://curriculum/foundations")))
                == .route(.curriculum(section: "foundations"))
        )
        #expect(router.parse(try #require(URL(string: "diversified://history"))) == .route(.history))
        #expect(router.parse(try #require(URL(string: "diversified://how-it-works"))) == .route(.howItWorks))
        #expect(router.parse(try #require(URL(string: "diversified://login"))) == .route(.login))

        let callback = router.parse(try #require(URL(string: "diversified://auth/callback?code=wos_code&state=pkce_state")))
        #expect(callback == .route(.authCallback(code: "wos_code", state: "pkce_state", error: nil)))
        #expect(callback.route?.webPath == nil)
    }

    @Test("Parses Universal Links and honors AASA inclusions")
    func parsesUniversalLinksAndHonorsAASAInclusions() throws {
        let lessonURL = try #require(
            URL(string: "https://diversified.app/learn/valuation?lesson=val-03-terminal-value&action=simpler_visual")
        )
        let parsed = router.parse(lessonURL)
        #expect(
            parsed
                == .route(
                    .lesson(
                        courseSlug: "valuation",
                        lessonId: "val-03-terminal-value",
                        stepId: nil,
                        action: .simplerVisual
                    )
                )
        )
        #expect(parsed.route?.webPath == "/learn/valuation?lesson=val-03-terminal-value&action=simpler_visual")

        #expect(router.parse(try #require(URL(string: "https://www.diversified.app/history"))) == .route(.history))
        #expect(
            router.parse(try #require(URL(string: "https://diversified.app/auth/ios-callback?code=c1&state=s1")))
                == .route(.authCallback(code: "c1", state: "s1", error: nil))
        )
    }

    @Test("Rejects /api/*, /auth/callback, legal/auth exclusions, and #no_universal_links")
    func rejectsExcludedAASAPathsAndNoUniversalLinksFragment() throws {
        let excludedURLs = [
            "https://diversified.app/api/rag/health",
            "https://diversified.app/api/auth/google",
            "https://diversified.app/auth/callback?code=abc",
            "https://diversified.app/sign-in",
            "https://diversified.app/sign-up",
            "https://diversified.app/privacy",
            "https://diversified.app/terms",
            "diversified://api/course/catalog",
        ]
        for raw in excludedURLs {
            let url = try #require(URL(string: raw))
            #expect(router.parse(url) == .rejected(.excludedPath), "Expected excludedPath for \(raw)")
        }

        #expect(
            router.parse(try #require(URL(string: "https://diversified.app/learn/accounting#no_universal_links")))
                == .rejected(.excludedFragment)
        )
        #expect(
            router.parse(try #require(URL(string: "diversified://learn/accounting#no_universal_links")))
                == .rejected(.excludedFragment)
        )
        #expect(
            router.parse(try #require(URL(string: "https://diversified.app/")))
                == .rejected(.unsupportedRoute)
        )
    }

    @Test("Rejects open redirects, untrusted hosts, traversal, and invalid identifiers")
    func rejectsOpenRedirectsUntrustedHostsTraversalAndInvalidActions() throws {
        #expect(router.parse(try #require(URL(string: "https://evil.com/learn/accounting"))) == .rejected(.untrustedOrigin))
        #expect(router.parse(try #require(URL(string: "https://evil-diversified.app/learn/accounting"))) == .rejected(.untrustedOrigin))
        #expect(router.parse(try #require(URL(string: "http://diversified.app/learn/accounting"))) == .rejected(.untrustedOrigin))
        #expect(router.parse(try #require(URL(string: "javascript:alert(1)"))) == .rejected(.unsupportedScheme))
        #expect(
            router.parse(try #require(URL(string: "https://diversified.app/learn/%2e%2e/api/rag/health")))
                == .rejected(.invalidPath)
        )
        #expect(
            router.parse(try #require(URL(string: "diversified://learn/accounting?action=delete_all")))
                == .rejected(.invalidIdentifier)
        )
        #expect(
            router.parse(try #require(URL(string: "diversified://learn/accounting?lesson=acc-01;drop")))
                == .rejected(.invalidIdentifier)
        )
    }

    @Test("Relative path sanitizer blocks open redirects and auth loops")
    func sanitizeRelativePathMatchesWebReturnToGuards() {
        #expect(DeepLinkRouter.sanitizeRelativePath("/learn/accounting?lesson=acc-01") == "/learn/accounting?lesson=acc-01")
        #expect(DeepLinkRouter.sanitizeRelativePath("/history") == "/history")
        #expect(DeepLinkRouter.sanitizeRelativePath(nil) == "/learn")
        #expect(DeepLinkRouter.sanitizeRelativePath("") == "/learn")
        #expect(DeepLinkRouter.sanitizeRelativePath("https://evil.com") == "/learn")
        #expect(DeepLinkRouter.sanitizeRelativePath("//evil.com/learn") == "/learn")
        #expect(DeepLinkRouter.sanitizeRelativePath("/\\evil.com") == "/learn")
        #expect(DeepLinkRouter.sanitizeRelativePath("/learn/../api/rag") == "/learn")
        #expect(DeepLinkRouter.sanitizeRelativePath("/api/rag/health") == "/learn")
        #expect(DeepLinkRouter.sanitizeRelativePath("/auth/callback") == "/learn")
        #expect(DeepLinkRouter.sanitizeRelativePath("/login") == "/learn")
        #expect(DeepLinkRouter.sanitizeRelativePath("/sign-in") == "/learn")
        #expect(DeepLinkRouter.sanitizeRelativePath("/sign-up") == "/learn")
        #expect(DeepLinkRouter.sanitizeRelativePath("/learn/accounting#no_universal_links") == "/learn")
        #expect(DeepLinkRouter.sanitizeRelativePath("/learn\r\nSet-Cookie: a=b") == "/learn")
    }
}
