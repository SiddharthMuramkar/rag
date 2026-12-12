import AppIntents
import DiversifiedShared
import SwiftUI
import UIKit
import WidgetKit

/// Home Screen (`systemSmall`, `systemMedium`) and Lock Screen (`accessoryCircular`, `accessoryRectangular`)
/// widget showing Diversified's 45-lesson mastery progress and one-tap lesson resume.
public struct MasteryProgressWidget: Widget {
    public static let kind: String = "MasteryProgressWidget"

    public init() {}

    public var body: some WidgetConfiguration {
        StaticConfiguration(kind: Self.kind, provider: ProgressTimelineProvider()) { entry in
            MasteryProgressWidgetEntryView(entry: entry)
        }
        .configurationDisplayName("Course Mastery")
        .description("Track your 7-course, 45-lesson finance mastery progress and jump right back into your lesson.")
        .supportedFamilies([
            .systemSmall,
            .systemMedium,
            .accessoryCircular,
            .accessoryRectangular,
        ])
    }
}

// MARK: - Family Switcher & Container Background

private struct MasteryProgressWidgetEntryView: View {
    let entry: MasteryProgressEntry
    @Environment(\.widgetFamily) private var family
    @Environment(\.widgetRenderingMode) private var renderingMode

    private var accentBlue: Color {
        Color(red: 0.15, green: 0.35, blue: 0.85)
    }

    private var masteryGreen: Color {
        Color(red: 0.02, green: 0.47, blue: 0.34)
    }

    private var activeTint: Color {
        entry.snapshot.masteredLessons >= entry.snapshot.totalLessons ? masteryGreen : accentBlue
    }

    var body: some View {
        content
            .widgetURL(entry.deepLinkURL)
            .containerBackground(for: .widget) {
                widgetBackground
            }
    }

    @ViewBuilder
    private var content: some View {
        switch family {
        case .systemSmall:
            SmallMasteryView(entry: entry, tint: activeTint)
        case .systemMedium:
            MediumMasteryView(entry: entry, tint: activeTint)
        case .accessoryCircular:
            AccessoryCircularMasteryView(entry: entry)
        case .accessoryRectangular:
            AccessoryRectangularMasteryView(entry: entry)
        default:
            SmallMasteryView(entry: entry, tint: activeTint)
        }
    }

    @ViewBuilder
    private var widgetBackground: some View {
        if renderingMode == .fullColor {
            LinearGradient(
                colors: [
                    Color(uiColor: .systemBackground),
                    activeTint.opacity(0.08),
                ],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
        } else {
            Color.clear
        }
    }
}

// MARK: - Home Screen: systemSmall

private struct SmallMasteryView: View {
    let entry: MasteryProgressEntry
    let tint: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .center) {
                WidgetProgressRing(
                    progress: entry.snapshot.masteryFraction,
                    tint: tint,
                    size: 40,
                    lineWidth: 4.5
                )
                .overlay {
                    Text("\(entry.snapshot.masteredLessons)")
                        .font(.system(size: 13, weight: .bold, design: .monospaced))
                        .monospacedDigit()
                }
                Spacer(minLength: 4)
                if entry.snapshot.streakCount > 0 {
                    Label("\(entry.snapshot.streakCount)", systemImage: "flame.fill")
                        .font(.system(size: 11.5, weight: .semibold, design: .rounded))
                        .foregroundStyle(.orange)
                }
            }

            Spacer(minLength: 0)

            VStack(alignment: .leading, spacing: 2) {
                Text("\(entry.snapshot.masteredLessons)/\(entry.snapshot.totalLessons) lessons")
                    .font(.system(size: 12, weight: .semibold, design: .monospaced))
                    .foregroundStyle(tint)
                Text(entry.resumeLessonTitle)
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(.primary)
                    .lineLimit(2)
                Text(entry.resumeCourseTitle)
                    .font(.system(size: 11, weight: .medium))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

// MARK: - Home Screen: systemMedium (with Interactive DiversifiedLiveActionIntent Continue Button)

private struct MediumMasteryView: View {
    let entry: MasteryProgressEntry
    let tint: Color

    private var pct: Int {
        Int((entry.snapshot.masteryFraction * 100.0).rounded())
    }

    var body: some View {
        HStack(spacing: 14) {
            // Left mastery ring summary
            VStack(spacing: 6) {
                WidgetProgressRing(
                    progress: entry.snapshot.masteryFraction,
                    tint: tint,
                    size: 62,
                    lineWidth: 6
                )
                .overlay {
                    VStack(spacing: 0) {
                        Text("\(pct)%")
                            .font(.system(size: 14, weight: .bold, design: .monospaced))
                            .monospacedDigit()
                        Text("\(entry.snapshot.masteredLessons)/\(entry.snapshot.totalLessons)")
                            .font(.system(size: 9.5, weight: .medium, design: .monospaced))
                            .foregroundStyle(.secondary)
                    }
                }

                Text("\(entry.snapshot.completedCourses)/\(entry.snapshot.totalCourses) courses")
                    .font(.system(size: 10.5, weight: .medium))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
            .frame(width: 82)

            // Right resume details + interactive Continue button
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 6) {
                    Text(entry.resumeCourseTitle.uppercased())
                        .font(.system(size: 10, weight: .bold, design: .monospaced))
                        .foregroundStyle(tint)
                        .lineLimit(1)
                    Spacer(minLength: 4)
                    if entry.snapshot.streakCount > 0 {
                        Label("\(entry.snapshot.streakCount)d", systemImage: "flame.fill")
                            .font(.system(size: 11, weight: .semibold, design: .rounded))
                            .foregroundStyle(.orange)
                    }
                }

                Text(entry.resumeLessonTitle)
                    .font(.system(size: 14.5, weight: .semibold))
                    .foregroundStyle(.primary)
                    .lineLimit(2)

                if let lessonPct = entry.snapshot.currentLessonPercent, lessonPct > 0 {
                    ProgressView(value: Double(lessonPct), total: 100)
                        .tint(tint)
                }

                Spacer(minLength: 0)

                Button(
                    intent: DiversifiedLiveActionIntent(
                        courseSlug: entry.resumeCourseSlug,
                        lessonId: entry.resumeLessonId,
                        stepId: entry.resumeStepId,
                        action: .continueLesson
                    )
                ) {
                    Label("Continue", systemImage: "play.fill")
                        .font(.system(size: 12, weight: .semibold))
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(tint)
                .controlSize(.small)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

// MARK: - Lock Screen: accessoryCircular

private struct AccessoryCircularMasteryView: View {
    let entry: MasteryProgressEntry

    var body: some View {
        Gauge(
            value: Double(entry.snapshot.masteredLessons),
            in: 0...Double(max(1, entry.snapshot.totalLessons))
        ) {
            Image(systemName: "graduationcap.fill")
        } currentValueLabel: {
            Text("\(entry.snapshot.masteredLessons)")
                .font(.system(size: 14, weight: .bold, design: .monospaced))
                .monospacedDigit()
        }
        .gaugeStyle(.accessoryCircular)
        .widgetAccentable()
    }
}

// MARK: - Lock Screen: accessoryRectangular

private struct AccessoryRectangularMasteryView: View {
    let entry: MasteryProgressEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 4) {
                Image(systemName: "graduationcap.fill")
                    .font(.caption2.weight(.semibold))
                Text("DIVERSIFIED · \(entry.snapshot.masteredLessons)/\(entry.snapshot.totalLessons)")
                    .font(.caption2.weight(.bold))
                    .monospacedDigit()
                    .lineLimit(1)
            }
            .widgetAccentable()

            Text(entry.resumeLessonTitle)
                .font(.caption.weight(.semibold))
                .lineLimit(1)

            ProgressView(
                value: Double(entry.snapshot.masteredLessons),
                total: Double(max(1, entry.snapshot.totalLessons))
            )
            .progressViewStyle(.linear)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Reusable Ring Graphic

private struct WidgetProgressRing: View {
    let progress: Double
    let tint: Color
    let size: CGFloat
    let lineWidth: CGFloat

    var body: some View {
        ZStack {
            Circle()
                .stroke(tint.opacity(0.20), lineWidth: lineWidth)
            Circle()
                .trim(from: 0, to: min(1.0, max(0.02, progress)))
                .stroke(tint, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                .rotationEffect(.degrees(-90))
        }
        .frame(width: size, height: size)
    }
}
