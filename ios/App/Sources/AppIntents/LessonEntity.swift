import AppIntents
import DiversifiedShared
import Foundation

// MARK: - Lesson AppEntity (45 Lessons, Spotlight IndexedEntity on iOS 18+)

/// Siri, Shortcuts, and iOS 18+ Spotlight entity representing any of Diversified's 45 lessons.
public struct LessonEntity: AppEntity, Identifiable, Sendable, Hashable {
    public static let typeDisplayRepresentation = TypeDisplayRepresentation(
        name: "Lesson",
        numericFormat: "\(placeholder: .int) lessons"
    )
    public static let defaultQuery = LessonEntityQuery()

    public let id: String
    public let courseSlug: String
    public let courseTitle: String
    public let title: String
    public let summary: String
    public let estimatedMinutes: Int

    public init(
        id: String,
        courseSlug: String,
        courseTitle: String,
        title: String,
        summary: String,
        estimatedMinutes: Int
    ) {
        self.id = id
        self.courseSlug = courseSlug
        self.courseTitle = courseTitle
        self.title = title
        self.summary = summary
        self.estimatedMinutes = estimatedMinutes
    }

    public var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(
            title: "\(title)",
            subtitle: "\(courseTitle) · \(estimatedMinutes) min",
            image: .init(systemName: "book.pages.fill")
        )
    }
}

@available(iOS 18.0, *)
extension LessonEntity: IndexedEntity {}

public struct LessonEntityQuery: EntityStringQuery, Sendable {
    public init() {}

    public func entities(for identifiers: [String]) async throws -> [LessonEntity] {
        let idSet = Set(identifiers)
        return OfflineCurriculumCatalog.shared.allLessonsWithCourses()
            .filter { idSet.contains($0.lesson.id) }
            .map { pair in
                LessonEntity(
                    id: pair.lesson.id,
                    courseSlug: pair.course.slug,
                    courseTitle: pair.course.title,
                    title: pair.lesson.title,
                    summary: pair.lesson.summary,
                    estimatedMinutes: pair.lesson.estimatedMinutes
                )
            }
    }

    public func entities(matching string: String) async throws -> [LessonEntity] {
        let query = string.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !query.isEmpty else {
            return try await suggestedEntities()
        }
        return OfflineCurriculumCatalog.shared.allLessonsWithCourses()
            .filter { pair in
                pair.lesson.title.lowercased().contains(query)
                    || pair.lesson.summary.lowercased().contains(query)
                    || pair.course.title.lowercased().contains(query)
            }
            .prefix(15)
            .map { pair in
                LessonEntity(
                    id: pair.lesson.id,
                    courseSlug: pair.course.slug,
                    courseTitle: pair.course.title,
                    title: pair.lesson.title,
                    summary: pair.lesson.summary,
                    estimatedMinutes: pair.lesson.estimatedMinutes
                )
            }
    }

    public func suggestedEntities() async throws -> [LessonEntity] {
        OfflineCurriculumCatalog.shared.allLessonsWithCourses()
            .prefix(10)
            .map { pair in
                LessonEntity(
                    id: pair.lesson.id,
                    courseSlug: pair.course.slug,
                    courseTitle: pair.course.title,
                    title: pair.lesson.title,
                    summary: pair.lesson.summary,
                    estimatedMinutes: pair.lesson.estimatedMinutes
                )
            }
    }
}

// MARK: - Course AppEntity (All 7 Courses)

/// Parameterized Siri & Shortcuts entity representing each of Diversified's 7 Damodaran courses.
public struct CourseEntity: AppEntity, Identifiable, Sendable, Hashable {
    public static let typeDisplayRepresentation = TypeDisplayRepresentation(
        name: "Course",
        numericFormat: "\(placeholder: .int) courses"
    )
    public static let defaultQuery = CourseEntityQuery()

    public let id: String
    public let title: String
    public let tagline: String
    public let lessonCount: Int

    public var slug: String { id }

    public init(id: String, title: String, tagline: String, lessonCount: Int) {
        self.id = id
        self.title = title
        self.tagline = tagline
        self.lessonCount = lessonCount
    }

    public var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(
            title: "\(title)",
            subtitle: "\(lessonCount) lessons",
            image: .init(systemName: "graduationcap.fill")
        )
    }
}

@available(iOS 18.0, *)
extension CourseEntity: IndexedEntity {}

public struct CourseEntityQuery: EntityStringQuery, Sendable {
    public init() {}

    public func entities(for identifiers: [String]) async throws -> [CourseEntity] {
        let idSet = Set(identifiers)
        return OfflineCurriculumCatalog.shared.allCourses()
            .filter { idSet.contains($0.slug) }
            .map {
                CourseEntity(
                    id: $0.slug,
                    title: $0.title,
                    tagline: $0.tagline,
                    lessonCount: $0.lessons.count
                )
            }
    }

    public func entities(matching string: String) async throws -> [CourseEntity] {
        let query = string.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let courses = OfflineCurriculumCatalog.shared.allCourses()
        let matched = query.isEmpty ? courses : courses.filter {
            $0.title.lowercased().contains(query) || $0.tagline.lowercased().contains(query)
        }
        return matched.map {
            CourseEntity(
                id: $0.slug,
                title: $0.title,
                tagline: $0.tagline,
                lessonCount: $0.lessons.count
            )
        }
    }

    public func suggestedEntities() async throws -> [CourseEntity] {
        OfflineCurriculumCatalog.shared.allCourses().map {
            CourseEntity(
                id: $0.slug,
                title: $0.title,
                tagline: $0.tagline,
                lessonCount: $0.lessons.count
            )
        }
    }
}
