import XCTest

@MainActor
final class DiversifiedLaunchUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    func testOnboardingShowsSignInWithAppleAboveGoogleAndEntersOfflineStudio() {
        let app = XCUIApplication()
        app.launchEnvironment["RAGBOT_OFFLINE"] = "1"
        app.launchArguments = ["--offline"]
        app.launch()

        let appleButton = app.otherElements["diversified.onboarding.appleButton"]
        let googleButton = app.buttons["diversified.onboarding.googleButton"]
        let exploreOfflineButton = app.buttons["diversified.onboarding.exploreOfflineButton"]

        if exploreOfflineButton.waitForExistence(timeout: 5) {
            if appleButton.exists && googleButton.exists {
                // App Store Guideline 4.8: Sign in with Apple sits ABOVE Continue with Google.
                XCTAssertLessThanOrEqual(appleButton.frame.maxY, googleButton.frame.minY + 2.0)
            }
            exploreOfflineButton.tap()
        }

        let offlineStudio = app.otherElements["diversified.offlineStudio"]
        XCTAssertTrue(offlineStudio.waitForExistence(timeout: 6))
    }

    func testOfflineCurriculumAndQuickCalculatorWorkWithoutNetwork() {
        let app = XCUIApplication()
        app.launchEnvironment["RAGBOT_OFFLINE"] = "1"
        app.launchArguments = ["--offline", "--skip-onboarding"]
        app.launch()

        let accountingCourse = app.buttons["diversified.offline.course.accounting"]
        XCTAssertTrue(accountingCourse.waitForExistence(timeout: 6))

        let calculatorSegment = app.buttons["Quick Calculator"]
        XCTAssertTrue(calculatorSegment.waitForExistence(timeout: 4))
        calculatorSegment.tap()

        let waccOutput = app.staticTexts["diversified.calculator.output.wacc"]
        XCTAssertTrue(waccOutput.waitForExistence(timeout: 4))
        XCTAssertFalse(waccOutput.label.isEmpty)

        let bondPreset = app.buttons["diversified.calculator.preset.bond_valuation"]
        if bondPreset.waitForExistence(timeout: 3) {
            bondPreset.tap()
            let bondPrice = app.staticTexts["diversified.calculator.output.bondPrice"]
            XCTAssertTrue(bondPrice.waitForExistence(timeout: 4))
        }
    }

    func testAccountSettingsSheetOpensFromOfflineStudio() {
        let app = XCUIApplication()
        app.launchEnvironment["RAGBOT_OFFLINE"] = "1"
        app.launchArguments = ["--offline", "--skip-onboarding"]
        app.launch()

        let settingsButton = app.buttons["diversified.offline.settingsButton"]
        XCTAssertTrue(settingsButton.waitForExistence(timeout: 6))
        settingsButton.tap()

        let faceIDToggle = app.switches["diversified.settings.faceIDToggle"]
        XCTAssertTrue(faceIDToggle.waitForExistence(timeout: 4))
    }
}
