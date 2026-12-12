import Foundation
import Testing
@testable import DiversifiedShared

@Suite("CourseDTOContractTests")
struct CourseDTOContractTests {
    private struct CourseAPIResponsesFixture: Decodable {
        let catalog: CourseCatalogResponse
        let lessonDetail: LessonDetailResponse
        let answerDelta: AnswerDeltaEvent
        let lessonState: LessonStateEvent
        let answer: CourseAnswerEvent
        let adaptiveWidget: AdaptiveWidgetEvent
        let assessmentGenerate: AssessmentGenerateResponse
        let assessmentGrade: AssessmentGradeResponse
        let progressGet: ProgressResponse
        let progressPost: ProgressResponse
        let journeyGet: JourneyResponse
        let preferencesPost: PreferencesResponse

        private enum CodingKeys: String, CodingKey {
            case catalog
            case lessonDetail = "lesson_detail"
            case answerDelta = "answer_delta"
            case lessonState = "lesson_state"
            case answer
            case adaptiveWidget = "adaptive_widget"
            case assessmentGenerate = "assessment_generate"
            case assessmentGrade = "assessment_grade"
            case progressGet = "progress_get"
            case progressPost = "progress_post"
            case journeyGet = "journey_get"
            case preferencesPost = "preferences_post"
        }
    }

    private func fixtureURL() -> URL {
        URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent() // DiversifiedSharedTests
            .deletingLastPathComponent() // Tests
            .deletingLastPathComponent() // DiversifiedShared
            .deletingLastPathComponent() // Packages
            .deletingLastPathComponent() // ios
            .deletingLastPathComponent() // repo root
            .appendingPathComponent("web/src/test/fixtures/course-api-responses.json")
    }

    @Test("Decodes all 12 course endpoint fixtures from course-api-responses.json")
    func decodesAllTwelveCourseEndpointFixtures() throws {
        let data = try Data(contentsOf: fixtureURL())
        let fixture = try JSONDecoder().decode(CourseAPIResponsesFixture.self, from: data)

        // Catalog invariants (7 courses / 45 lessons / 169 steps).
        #expect(fixture.catalog.totalLessons == CurriculumConstants.totalLessonCount)
        #expect(fixture.catalog.totalSteps == CurriculumConstants.totalStepCount)
        #expect(fixture.catalog.mode == .offline)
        #expect(fixture.catalog.courses.first?.slug == "accounting")
        #expect(fixture.catalog.courses.first?.code == "ACC-101")
        #expect(WidgetName.allCases.count == 17)
        #expect(CurriculumConstants.canonicalCourseSlugs.count == CurriculumConstants.courseCount)

        // Lesson detail.
        #expect(fixture.lessonDetail.lesson.id == "fin-05-equity-and-option-basics")
        #expect(fixture.lessonDetail.lesson.steps.count == 4)
        #expect(fixture.lessonDetail.course.code == "FIN-103")
        #expect(fixture.lessonDetail.postclass.available)

        // SSE turn frames.
        #expect(!fixture.answerDelta.delta.isEmpty)
        #expect(fixture.lessonState.lessonStatus == .inProgress)
        #expect(fixture.lessonState.journey?.totalCourses == CurriculumConstants.courseCount)
        #expect(fixture.lessonState.journey?.totalLessons == CurriculumConstants.totalLessonCount)
        #expect(fixture.answer.promptVersion == "v2")
        #expect(fixture.adaptiveWidget.triggered)
        #expect(fixture.adaptiveWidget.previousWidget == .cashFlowTimelineChart)
        #expect(fixture.adaptiveWidget.widget == .compoundGrowthVisualizer)

        // Progress, Journey & Preferences.
        #expect(fixture.progressGet.storageBackend == StorageBackend.none)
        #expect(fixture.progressPost.state.lessons["fin-05-equity-and-option-basics"]?.status == .needsRemediation)
        #expect(fixture.journeyGet.journey.totalCourses == 7)
        #expect(fixture.journeyGet.journey.totalLessons == 45)
        #expect(fixture.preferencesPost.state.unlockAllMode)
        #expect(fixture.preferencesPost.journey.unlockAllMode)

        // Assessment grading.
        #expect(fixture.assessmentGrade.result.totalCount == 5)
        #expect(fixture.assessmentGrade.result.correctCount == 2)
        #expect(!fixture.assessmentGrade.result.passed)
        #expect(fixture.assessmentGrade.result.remediationStepIds.count == 3)
        #expect(fixture.assessmentGrade.persisted == false)
    }

    @Test("Assessment generate payload has zero answer-key leak")
    func assessmentGenerateHasZeroAnswerKeyLeak() throws {
        let data = try Data(contentsOf: fixtureURL())
        let rootObject = try #require(
            try JSONSerialization.jsonObject(with: data) as? [String: Any]
        )
        let rawGenerate = try #require(rootObject["assessment_generate"])
        let rawGenerateData = try JSONSerialization.data(withJSONObject: rawGenerate)
        let rawGenerateText = String(decoding: rawGenerateData, as: UTF8.self)

        // Mirror `web/src/test/course-dtos.contract.test.ts:75` zero-answer-key-leak assertion.
        #expect(!rawGenerateText.contains("correct_option_id"))
        #expect(!rawGenerateText.contains("expected_numeric"))
        #expect(!rawGenerateText.contains("\"explanation\""))

        // Decode into Swift DTO and re-encode to confirm Swift model never carries answer-key fields.
        let decoded = try JSONDecoder().decode(AssessmentGenerateResponse.self, from: rawGenerateData)
        #expect(decoded.assessment.questions.count == 5)
        #expect(abs(decoded.assessment.passThreshold - 0.75) <= 1e-12)
        #expect(decoded.sourceChunks.count == 1)

        let reencoded = try JSONEncoder().encode(decoded.assessment)
        let reencodedText = String(decoding: reencoded, as: UTF8.self)
        #expect(!reencodedText.contains("correct_option_id"))
        #expect(!reencodedText.contains("expected_numeric"))
        #expect(!reencodedText.contains("\"explanation\""))
    }

    @Test("Decodes assessment history and last_attempt_at from commit a5b4a9d")
    func decodesAssessmentHistoryAndLastAttemptAt() throws {
        let historyJSON = Data(
            """
            {
              "lessons": [
                {
                  "lesson_id": "acc-01-financial-statements-overview",
                  "title": "Financial Statements: The Language of Business",
                  "started": true,
                  "finished": true,
                  "mastered": true,
                  "attempts": 2,
                  "best_score": 1.0,
                  "last_score": 0.8
                }
              ],
              "attempts": [
                {
                  "lesson_id": "acc-01-financial-statements-overview",
                  "title": "Financial Statements: The Language of Business",
                  "assessment_id": "acc-01-attempt-1",
                  "submitted_at": "2026-12-12T10:30:00+00:00",
                  "score": 0.8,
                  "max_score": 1.0,
                  "passed": true
                }
              ],
              "next_offset": null
            }
            """.utf8
        )

        let history = try JSONDecoder().decode(CourseHistoryResponse.self, from: historyJSON)
        #expect(history.lessons.count == 1)
        #expect(history.attempts.count == 1)
        #expect(history.attempts.first?.passed == true)
        #expect(history.nextOffset == nil)

        let progress = LessonProgress(
            lessonId: "acc-01-financial-statements-overview",
            status: .passed,
            attempts: 2,
            bestScore: 1.0,
            lastScore: 0.8,
            lastAttemptAt: "2026-12-12T10:30:00+00:00",
            mastered: true
        )
        let encoded = try JSONEncoder().encode(progress)
        let decoded = try JSONDecoder().decode(LessonProgress.self, from: encoded)
        #expect(decoded == progress)
    }
}
