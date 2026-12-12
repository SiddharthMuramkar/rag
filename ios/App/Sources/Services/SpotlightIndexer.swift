import CoreSpotlight
import DiversifiedShared
import Foundation
import UniformTypeIdentifiers

// MARK: - Bundled Offline Curriculum Models & Loader

/// Extended offline step model including `guided_experiment` and `key_takeaway` bundled in `OfflineCurriculum.json`.
public struct OfflineStepSnapshot: Codable, Sendable, Equatable, Hashable, Identifiable {
    public let id: String
    public let order: Int
    public let title: String
    public let learningObjective: String
    public let targetWidget: WidgetName
    public let calculatorPreset: CalculatorPreset?
    public let guidedExperiment: String?
    public let keyTakeaway: String?

    private enum CodingKeys: String, CodingKey {
        case id
        case order
        case title
        case learningObjective = "learning_objective"
        case targetWidget = "target_widget"
        case calculatorPreset = "calculator_preset"
        case guidedExperiment = "guided_experiment"
        case keyTakeaway = "key_takeaway"
    }
}

public struct OfflineLessonSnapshot: Codable, Sendable, Equatable, Hashable, Identifiable {
    public let id: String
    public let order: Int
    public let title: String
    public let summary: String
    public let estimatedMinutes: Int
    public let level: LessonLevel
    public let prerequisites: [String]
    public let hasPostclassTests: Bool
    public let steps: [OfflineStepSnapshot]
    public let assessment: CatalogAssessment

    private enum CodingKeys: String, CodingKey {
        case id
        case order
        case title
        case summary
        case estimatedMinutes = "estimated_minutes"
        case level
        case prerequisites
        case hasPostclassTests = "has_postclass_tests"
        case steps
        case assessment
    }
}

public struct OfflineCourseSnapshot: Codable, Sendable, Equatable, Hashable, Identifiable {
    public let slug: String
    public let code: String
    public let title: String
    public let shortTitle: String
    public let trackId: TrackId
    public let tagline: String
    public let outcome: String
    public let level: LessonLevel
    public let estimatedHours: String
    public let lessons: [OfflineLessonSnapshot]

    public var id: String { slug }

    private enum CodingKeys: String, CodingKey {
        case slug
        case code
        case title
        case shortTitle = "short_title"
        case trackId = "track_id"
        case tagline
        case outcome
        case level
        case estimatedHours = "estimated_hours"
        case lessons
    }
}

public struct OfflineCurriculumDocument: Codable, Sendable, Equatable, Hashable {
    public let tracks: [CourseTrack]
    public let courses: [OfflineCourseSnapshot]
    public let totalLessons: Int
    public let totalSteps: Int
    public let mode: BackendMode

    public static let empty = OfflineCurriculumDocument(
        tracks: [],
        courses: [],
        totalLessons: 0,
        totalSteps: 0,
        mode: .offline
    )

    private enum CodingKeys: String, CodingKey {
        case tracks
        case courses
        case totalLessons = "total_lessons"
        case totalSteps = "total_steps"
        case mode
    }
}

/// Thread-safe loader for the bundled `OfflineCurriculum.json` (7 courses, 45 lessons, 169 steps)
/// shared by `OfflineStudioView`, `SpotlightIndexer`, and `AppIntents` (`LessonEntity` / `OpenCourseIntent`).
public final class OfflineCurriculumCatalog: @unchecked Sendable {
    public static let shared = OfflineCurriculumCatalog()

    private let lock = NSLock()
    private var cachedDocument: OfflineCurriculumDocument?

    public init() {}

    public func load(from bundle: Bundle = .main) -> OfflineCurriculumDocument {
        lock.withLock {
            if let cachedDocument, !cachedDocument.courses.isEmpty {
                return cachedDocument
            }
            guard let url = bundle.url(forResource: "OfflineCurriculum", withExtension: "json"),
                  let data = try? Data(contentsOf: url),
                  let decoded = try? JSONDecoder().decode(OfflineCurriculumDocument.self, from: data) else {
                return .empty
            }
            cachedDocument = decoded
            return decoded
        }
    }

    public func allCourses(in bundle: Bundle = .main) -> [OfflineCourseSnapshot] {
        load(from: bundle).courses
    }

    public func allLessonsWithCourses(in bundle: Bundle = .main) -> [(course: OfflineCourseSnapshot, lesson: OfflineLessonSnapshot)] {
        load(from: bundle).courses.flatMap { course in
            course.lessons.map { (course: course, lesson: $0) }
        }
    }

    public func course(forSlug slug: String, in bundle: Bundle = .main) -> OfflineCourseSnapshot? {
        load(from: bundle).courses.first { $0.slug == slug }
    }

    public func lesson(forId lessonId: String, in bundle: Bundle = .main) -> (course: OfflineCourseSnapshot, lesson: OfflineLessonSnapshot)? {
        for course in load(from: bundle).courses {
            if let matched = course.lessons.first(where: { $0.id == lessonId }) {
                return (course, matched)
            }
        }
        return nil
    }
}

// MARK: - CoreSpotlight Indexer

/// Indexes all 7 courses and 45 lessons from `OfflineCurriculum.json` into `CSSearchableIndex`
/// so learners can launch directly into any Damodaran lesson from iOS Spotlight.
public final class SpotlightIndexer: Sendable {
    public static let shared = SpotlightIndexer()

    public static let domainIdentifier = "com.diversified.curriculum"
    public static let courseIdentifierPrefix = "com.diversified.course."
    public static let lessonIdentifierPrefix = "com.diversified.lesson."

    private let catalog: OfflineCurriculumCatalog

    public init(catalog: OfflineCurriculumCatalog = .shared) {
        self.catalog = catalog
    }

    public func indexAllCoursesAndLessons(bundle: Bundle = .main) async {
        let document = catalog.load(from: bundle)
        guard !document.courses.isEmpty else { return }

        var items: [CSSearchableItem] = []
        items.reserveCapacity(document.courses.count + document.totalLessons)

        for course in document.courses {
            let courseAttributes = CSSearchableItemAttributeSet(contentType: .content)
            courseAttributes.title = course.title
            courseAttributes.contentDescription = course.tagline
            courseAttributes.keywords = [
                "Diversified",
                "Damodaran",
                "Finance",
                course.title,
                course.code,
                course.level.rawValue,
            ]
            courseAttributes.url = DeepLinkRouter.customSchemeURL(courseSlug: course.slug)

            let courseItem = CSSearchableItem(
                uniqueIdentifier: Self.courseIdentifierPrefix + course.slug,
                domainIdentifier: Self.domainIdentifier,
                attributeSet: courseAttributes
            )
            items.append(courseItem)

            for lesson in course.lessons {
                let lessonAttributes = CSSearchableItemAttributeSet(contentType: .content)
                lessonAttributes.title = lesson.title
                lessonAttributes.contentDescription = "\(course.title) · \(lesson.summary)"
                lessonAttributes.keywords = [
                    "Diversified",
                    "Damodaran",
                    course.title,
                    course.shortTitle,
                    lesson.title,
                    lesson.level.rawValue,
                ] + lesson.steps.map(\.title)
                lessonAttributes.url = DeepLinkRouter.customSchemeURL(
                    courseSlug: course.slug,
                    lessonId: lesson.id,
                    action: .continueLesson
                )

                let lessonItem = CSSearchableItem(
                    uniqueIdentifier: Self.lessonIdentifierPrefix + lesson.id,
                    domainIdentifier: Self.domainIdentifier,
                    attributeSet: lessonAttributes
                )
                items.append(lessonItem)
            }
        }

        try? await CSSearchableIndex.default().indexSearchableItems(items)
    }

    public func clearIndex() async {
        try? await CSSearchableIndex.default().deleteSearchableItems(
            withDomainIdentifiers: [Self.domainIdentifier]
        )
    }

    /// Maps a CoreSpotlight `CSSearchableItemActivityIdentifier` back to a `diversified://` deep-link URL.
    public func deepLinkURL(forSpotlightIdentifier identifier: String, bundle: Bundle = .main) -> URL? {
        if identifier.hasPrefix(Self.lessonIdentifierPrefix) {
            let lessonId = String(identifier.dropFirst(Self.lessonIdentifierPrefix.count))
            if let match = catalog.lesson(forId: lessonId, in: bundle) {
                return DeepLinkRouter.customSchemeURL(
                    courseSlug: match.course.slug,
                    lessonId: match.lesson.id,
                    action: .continueLesson
                )
            }
        } else if identifier.hasPrefix(Self.courseIdentifierPrefix) {
            let slug = String(identifier.dropFirst(Self.courseIdentifierPrefix.count))
            if catalog.course(forSlug: slug, in: bundle) != nil {
                return DeepLinkRouter.customSchemeURL(courseSlug: slug)
            }
        }
        return nil
    }
}
