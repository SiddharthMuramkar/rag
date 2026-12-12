import ActivityKit
import AppIntents
import DiversifiedShared
import SwiftUI
import WidgetKit

/// Dynamic Island, Lock Screen, StandBy, and watchOS Smart Stack (`.small`) Live Activity
/// for an active Diversified guided lesson session.
public struct DiversifiedLessonLiveActivity: Widget {
    public init() {}

    public var body: some WidgetConfiguration {
        ActivityConfiguration(for: DiversifiedLessonAttributes.self) { context in
            LockScreenBannerView(context: context)
                .widgetURL(Self.primaryDeepLink(for: context))
                .modifier(LiquidGlassActivityTintModifier())
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading, priority: 1) {
                    ExpandedLeadingView(context: context)
                }
                DynamicIslandExpandedRegion(.trailing, priority: 1) {
                    ExpandedTrailingView(state: context.state)
                }
                DynamicIslandExpandedRegion(.center) {
                    ExpandedCenterView(context: context)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    ExpandedBottomView(context: context)
                }
            } compactLeading: {
                CompactLeadingView(context: context)
            } compactTrailing: {
                CompactTrailingView(state: context.state)
            } minimal: {
                MinimalIslandView(state: context.state)
            }
            .widgetURL(Self.primaryDeepLink(for: context))
            .keylineTint(Self.accentColor(for: context.state))
            .contentMargins(.horizontal, 10, for: .expanded)
        }
        .withSmallSupplementalFamilyIfAvailable()
    }

    // MARK: - Semantic Colors & Helpers

    static let brandBlue = Color(red: 0.36, green: 0.57, blue: 1.0)
    static let lockScreenBlue = Color(red: 0.15, green: 0.35, blue: 0.85)
    static let masteryGreen = Color(red: 0.24, green: 0.84, blue: 0.55)

    static func displayLessonTitle(
        for context: ActivityViewContext<DiversifiedLessonAttributes>
    ) -> String {
        context.state.lessonTitle.isEmpty
            ? context.attributes.lessonTitle
            : context.state.lessonTitle
    }

    static func primaryDeepLink(
        for context: ActivityViewContext<DiversifiedLessonAttributes>
    ) -> URL {
        let action: DeepLinkAction
        if context.state.lessonStep == .quiz {
            action = .quickQuiz
        } else if context.state.isConfusionMode {
            action = .simplerVisual
        } else {
            action = .continueLesson
        }
        return DeepLinkRouter.customSchemeURL(
            courseSlug: context.attributes.courseSlug,
            lessonId: context.attributes.lessonId,
            stepId: context.state.activeStepId,
            action: action
        )
    }

    static func accentColor(for state: DiversifiedLessonState) -> Color {
        if state.tutorPhase == .mastered || state.lessonStep == .mastery {
            return masteryGreen
        }
        if state.isConfusionMode {
            return .orange
        }
        return brandBlue
    }

    static func lockScreenAccentColor(for state: DiversifiedLessonState) -> Color {
        if state.tutorPhase == .mastered || state.lessonStep == .mastery {
            return masteryGreen
        }
        if state.isConfusionMode {
            return .orange
        }
        return lockScreenBlue
    }

    static func leadingSymbol(for state: DiversifiedLessonState) -> String {
        state.isConfusionMode ? "lightbulb.max.fill" : state.lessonStep.sfSymbol
    }

    static func compactLeadingSymbol(for state: DiversifiedLessonState) -> String {
        if state.isConfusionMode { return "lightbulb.max.fill" }
        if state.tutorPhase.isWorking { return "waveform" }
        return state.lessonStep.sfSymbol
    }

    static func minimalSymbol(for state: DiversifiedLessonState) -> String {
        if state.tutorPhase == .mastered || state.lessonStep == .mastery {
            return "checkmark"
        }
        return state.isConfusionMode ? "lightbulb.max.fill" : state.lessonStep.sfSymbol
    }

    static func quizButtonLabel(for state: DiversifiedLessonState) -> String {
        if let answered = state.quizAnswered, let total = state.quizTotal, total > 0 {
            return "Quiz \(answered)/\(total)"
        }
        return "Quick Quiz"
    }
}

// MARK: - iOS 18+ Supplemental Activity Family Extension

private extension WidgetConfiguration {
    @MainActor
    func withSmallSupplementalFamilyIfAvailable() -> some WidgetConfiguration {
        if #available(iOS 18.0, *) {
            return self.supplementalActivityFamilies([.small])
        } else {
            return self
        }
    }
}

// MARK: - Dynamic Island Views

private struct ExpandedLeadingView: View {
    let context: ActivityViewContext<DiversifiedLessonAttributes>

    var body: some View {
        let tint = DiversifiedLessonLiveActivity.accentColor(for: context.state)
        let stepBadge = "\(context.state.lessonStep.shortLabel) · "
            + "\(context.state.stepIndex)/\(context.attributes.totalSteps)"
        HStack(spacing: 6) {
            ZStack {
                Circle()
                    .fill(tint.opacity(0.22))
                    .frame(width: 26, height: 26)
                Image(systemName: DiversifiedLessonLiveActivity.leadingSymbol(for: context.state))
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(tint)
            }
            VStack(alignment: .leading, spacing: 1) {
                Text(context.attributes.courseCode)
                    .font(.system(size: 11, weight: .semibold, design: .monospaced))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                Text(stepBadge)
                    .font(.system(size: 11.5, weight: .semibold))
                    .foregroundStyle(.primary)
                    .lineLimit(1)
            }
        }
        .padding(.leading, 4)
    }
}

private struct ExpandedTrailingView: View {
    let state: DiversifiedLessonState

    var body: some View {
        let tint = DiversifiedLessonLiveActivity.accentColor(for: state)
        HStack(spacing: 6) {
            if state.streakCount > 0 {
                Label("\(state.streakCount)", systemImage: "flame.fill")
                    .font(.system(size: 11, weight: .semibold, design: .rounded))
                    .foregroundStyle(.orange)
                    .labelStyle(.titleAndIcon)
            }
            LiveActivityProgressRing(
                progress: Double(state.progressPct) / 100.0,
                tint: tint,
                size: 26,
                lineWidth: 3
            )
            .overlay {
                Text("\(state.progressPct)")
                    .font(.system(size: 8.5, weight: .bold, design: .monospaced))
                    .monospacedDigit()
            }
        }
        .padding(.trailing, 4)
    }
}

private struct ExpandedCenterView: View {
    let context: ActivityViewContext<DiversifiedLessonAttributes>

    var body: some View {
        VStack(spacing: 2) {
            Text(DiversifiedLessonLiveActivity.displayLessonTitle(for: context))
                .font(.system(size: 13.5, weight: .semibold))
                .lineLimit(1)
                .truncationMode(.tail)
                .foregroundStyle(.primary)

            HStack(spacing: 6) {
                LiveActivityPhasePill(state: context.state, isLuminanceReduced: false)
                if let widget = context.state.activeWidgetName, !widget.isEmpty {
                    Text("·")
                        .foregroundStyle(.tertiary)
                    Text(widget)
                        .font(.system(size: 11, weight: .medium))
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
            }
        }
        .padding(.top, 2)
    }
}

private struct ExpandedBottomView: View {
    let context: ActivityViewContext<DiversifiedLessonAttributes>

    var body: some View {
        let tint = DiversifiedLessonLiveActivity.accentColor(for: context.state)
        VStack(spacing: 8) {
            ProgressView(value: Double(context.state.progressPct), total: 100)
                .tint(tint)
                .scaleEffect(x: 1, y: 0.75, anchor: .center)

            LiveActivityActionRow(
                context: context,
                accent: tint,
                compactLabels: true
            )
        }
        .padding(.horizontal, 6)
        .padding(.bottom, 2)
    }
}

private struct CompactLeadingView: View {
    let context: ActivityViewContext<DiversifiedLessonAttributes>

    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: DiversifiedLessonLiveActivity.compactLeadingSymbol(for: context.state))
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(DiversifiedLessonLiveActivity.accentColor(for: context.state))
                .symbolEffect(.pulse, isActive: context.state.tutorPhase.isWorking)
            Text(String(context.attributes.courseCode.prefix(3)))
                .font(.system(size: 11, weight: .semibold, design: .monospaced))
                .foregroundStyle(.primary)
        }
        .padding(.leading, 2)
    }
}

private struct CompactTrailingView: View {
    let state: DiversifiedLessonState

    var body: some View {
        if state.lessonStep == .quiz,
           let answered = state.quizAnswered,
           let total = state.quizTotal,
           total > 0 {
            Text("Q\(answered)/\(total)")
                .font(.system(size: 11.5, weight: .bold, design: .monospaced))
                .monospacedDigit()
                .foregroundStyle(DiversifiedLessonLiveActivity.masteryGreen)
                .padding(.trailing, 2)
        } else {
            HStack(spacing: 4) {
                Text("\(state.progressPct)%")
                    .font(.system(size: 11.5, weight: .semibold, design: .monospaced))
                    .monospacedDigit()
                    .foregroundStyle(.primary)
                LiveActivityProgressRing(
                    progress: Double(state.progressPct) / 100.0,
                    tint: DiversifiedLessonLiveActivity.accentColor(for: state),
                    size: 14,
                    lineWidth: 2.2
                )
            }
            .padding(.trailing, 2)
        }
    }
}

private struct MinimalIslandView: View {
    let state: DiversifiedLessonState

    var body: some View {
        let tint = DiversifiedLessonLiveActivity.accentColor(for: state)
        LiveActivityProgressRing(
            progress: Double(state.progressPct) / 100.0,
            tint: tint,
            size: 18,
            lineWidth: 2.5
        )
        .overlay {
            Image(systemName: DiversifiedLessonLiveActivity.minimalSymbol(for: state))
                .font(.system(size: 8.5, weight: .bold))
                .foregroundStyle(tint)
        }
    }
}

// MARK: - Lock Screen, StandBy & Watch `.small` Banner (<= 138pt Height)

private struct LockScreenBannerView: View {
    let context: ActivityViewContext<DiversifiedLessonAttributes>
    @Environment(\.isLuminanceReduced) private var isLuminanceReduced
    @Environment(\.widgetRenderingMode) private var renderingMode

    var body: some View {
        if #available(iOS 18.0, *) {
            AdaptiveFamilyLockScreenBanner(
                context: context,
                isLuminanceReduced: isLuminanceReduced,
                renderingMode: renderingMode
            )
        } else {
            FullLockScreenBanner(
                context: context,
                isLuminanceReduced: isLuminanceReduced,
                renderingMode: renderingMode
            )
        }
    }
}

@available(iOS 18.0, *)
private struct AdaptiveFamilyLockScreenBanner: View {
    let context: ActivityViewContext<DiversifiedLessonAttributes>
    let isLuminanceReduced: Bool
    let renderingMode: WidgetRenderingMode
    @Environment(\.activityFamily) private var activityFamily

    var body: some View {
        switch activityFamily {
        case .small:
            HStack(spacing: 8) {
                LiveActivityProgressRing(
                    progress: Double(context.state.progressPct) / 100.0,
                    tint: DiversifiedLessonLiveActivity.accentColor(for: context.state),
                    size: 28,
                    lineWidth: 3.2
                )
                .overlay {
                    Text("\(context.state.progressPct)")
                        .font(.system(size: 8.5, weight: .bold, design: .monospaced))
                        .monospacedDigit()
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text(DiversifiedLessonLiveActivity.displayLessonTitle(for: context))
                        .font(.caption.weight(.semibold))
                        .lineLimit(1)
                    Text(context.state.isConfusionMode ? "Simpler view" : context.state.tutorPhase.statusCopy)
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
        default:
            FullLockScreenBanner(
                context: context,
                isLuminanceReduced: isLuminanceReduced,
                renderingMode: renderingMode
            )
        }
    }
}

private struct FullLockScreenBanner: View {
    let context: ActivityViewContext<DiversifiedLessonAttributes>
    let isLuminanceReduced: Bool
    let renderingMode: WidgetRenderingMode

    private var accent: Color {
        DiversifiedLessonLiveActivity.lockScreenAccentColor(for: context.state)
    }

    private var canShowElapsedTimer: Bool {
        !isLuminanceReduced
            && context.state.tutorPhase != .mastered
            && context.state.sessionStartedAtEpoch > 0
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            headerRow
            titleRow
            ProgressView(value: Double(context.state.progressPct), total: 100)
                .tint(isLuminanceReduced ? .secondary : accent)
            LiveActivityActionRow(context: context, accent: accent, compactLabels: false)
                .opacity(isLuminanceReduced ? 0.65 : 1.0)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .frame(maxHeight: 138)
    }

    private var headerRow: some View {
        let badgeAlpha = renderingMode == .fullColor ? (isLuminanceReduced ? 0.14 : 0.22) : 0.14
        return HStack(alignment: .center, spacing: 6) {
            Text(context.attributes.courseCode)
                .font(.system(size: 11, weight: .bold, design: .monospaced))
                .padding(.horizontal, 6)
                .padding(.vertical, 2)
                .background(accent.opacity(badgeAlpha), in: Capsule())
                .foregroundStyle(accent)

            if !context.state.courseTitle.isEmpty {
                Text(context.state.courseTitle)
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }

            Spacer(minLength: 4)

            if canShowElapsedTimer {
                Text(context.state.sessionStartedAt, style: .timer)
                    .font(.system(size: 11.5, weight: .medium, design: .monospaced))
                    .monospacedDigit()
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.trailing)
                    .frame(width: 46, alignment: .trailing)
            }

            if context.state.streakCount > 0 {
                Label("\(context.state.streakCount)d", systemImage: "flame.fill")
                    .font(.system(size: 11.5, weight: .semibold))
                    .foregroundStyle(isLuminanceReduced ? .secondary : .orange)
            }
        }
    }

    private var titleRow: some View {
        HStack(alignment: .center, spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text(DiversifiedLessonLiveActivity.displayLessonTitle(for: context))
                    .font(.system(size: 14.5, weight: .semibold))
                    .lineLimit(1)
                    .foregroundStyle(.primary)

                HStack(spacing: 5) {
                    LiveActivityPhasePill(state: context.state, isLuminanceReduced: isLuminanceReduced)
                    if let widget = context.state.activeWidgetName, !widget.isEmpty {
                        Text("· \(widget)")
                            .font(.system(size: 11.5, weight: .medium))
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                    }
                }
            }
            Spacer(minLength: 6)
            VStack(alignment: .trailing, spacing: 1) {
                if context.state.lessonStep == .quiz,
                   let answered = context.state.quizAnswered,
                   let total = context.state.quizTotal,
                   total > 0 {
                    Text("Q\(answered)/\(total)")
                        .font(.system(size: 15, weight: .bold, design: .monospaced))
                        .monospacedDigit()
                        .foregroundStyle(DiversifiedLessonLiveActivity.masteryGreen)
                } else {
                    Text("\(context.state.progressPct)%")
                        .font(.system(size: 15, weight: .bold, design: .monospaced))
                        .monospacedDigit()
                }
                Text("Step \(context.state.stepIndex)/\(context.attributes.totalSteps)")
                    .font(.system(size: 10.5, weight: .medium, design: .monospaced))
                    .foregroundStyle(.secondary)
            }
        }
    }
}

// MARK: - Interactive LiveActivityIntent Buttons

private struct LiveActivityActionRow: View {
    let context: ActivityViewContext<DiversifiedLessonAttributes>
    let accent: Color
    let compactLabels: Bool

    var body: some View {
        HStack(spacing: 8) {
            Button(
                intent: DiversifiedLiveActionIntent(
                    courseSlug: context.attributes.courseSlug,
                    lessonId: context.attributes.lessonId,
                    stepId: context.state.activeStepId,
                    action: .continueLesson
                )
            ) {
                Label(
                    compactLabels ? "Continue" : "Continue Lesson",
                    systemImage: compactLabels ? "play.fill" : "arrow.right.circle.fill"
                )
                .font(.system(size: 12, weight: .semibold))
                .lineLimit(1)
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .tint(accent)
            .controlSize(.small)

            secondaryActionButton
        }
    }

    @ViewBuilder
    private var secondaryActionButton: some View {
        if context.state.tutorPhase == .mastered || context.state.lessonStep == .mastery {
            Button(intent: DismissDiversifiedActivityIntent(lessonId: context.attributes.lessonId)) {
                Label("Done", systemImage: "checkmark.circle")
                    .font(.system(size: 12, weight: .semibold))
                    .lineLimit(1)
                    .frame(maxWidth: compactLabels ? .infinity : nil)
            }
            .buttonStyle(.bordered)
            .tint(DiversifiedLessonLiveActivity.masteryGreen)
            .controlSize(.small)
        } else if context.state.examUnlocked || context.state.lessonStep == .quiz {
            Button(
                intent: DiversifiedLiveActionIntent(
                    courseSlug: context.attributes.courseSlug,
                    lessonId: context.attributes.lessonId,
                    stepId: context.state.activeStepId,
                    action: .quickQuiz
                )
            ) {
                Label(
                    DiversifiedLessonLiveActivity.quizButtonLabel(for: context.state),
                    systemImage: "checkmark.seal.fill"
                )
                .font(.system(size: 12, weight: .semibold))
                .lineLimit(1)
                .frame(maxWidth: compactLabels ? .infinity : nil)
            }
            .buttonStyle(.bordered)
            .tint(DiversifiedLessonLiveActivity.masteryGreen)
            .controlSize(.small)
        } else {
            Button(
                intent: DiversifiedLiveActionIntent(
                    courseSlug: context.attributes.courseSlug,
                    lessonId: context.attributes.lessonId,
                    stepId: context.state.activeStepId,
                    action: context.state.isConfusionMode ? .simplerVisual : .nextWidget
                )
            ) {
                Label(
                    context.state.isConfusionMode ? "Simpler" : "Next Widget",
                    systemImage: context.state.isConfusionMode ? "sparkles" : "square.grid.2x2.fill"
                )
                .font(.system(size: 12, weight: .semibold))
                .lineLimit(1)
                .frame(maxWidth: compactLabels ? .infinity : nil)
            }
            .buttonStyle(.bordered)
            .controlSize(.small)
        }
    }
}

// MARK: - Supporting Micro-Views

private struct LiveActivityPhasePill: View {
    let state: DiversifiedLessonState
    let isLuminanceReduced: Bool

    private var dotColor: Color {
        if isLuminanceReduced { return .secondary }
        if state.isConfusionMode { return .orange }
        if state.tutorPhase == .mastered || state.lessonStep == .mastery {
            return DiversifiedLessonLiveActivity.masteryGreen
        }
        return DiversifiedLessonLiveActivity.brandBlue
    }

    var body: some View {
        HStack(spacing: 4) {
            Circle()
                .fill(dotColor)
                .frame(width: 6, height: 6)
            Text(state.isConfusionMode ? "Simpler view" : state.tutorPhase.statusCopy)
                .font(.system(size: 11.5, weight: .medium))
                .foregroundStyle(.secondary)
                .lineLimit(1)
        }
    }
}

private struct LiveActivityProgressRing: View {
    let progress: Double
    let tint: Color
    let size: CGFloat
    let lineWidth: CGFloat

    var body: some View {
        ZStack {
            Circle()
                .stroke(tint.opacity(0.24), lineWidth: lineWidth)
            Circle()
                .trim(from: 0, to: min(1.0, max(0.02, progress)))
                .stroke(tint, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                .rotationEffect(.degrees(-90))
        }
        .frame(width: size, height: size)
    }
}

// MARK: - iOS 26 Liquid Glass vs. iOS 17-18 Translucent Dark Activity Tint

private struct LiquidGlassActivityTintModifier: ViewModifier {
    func body(content: Content) -> some View {
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) {
            content
                .activityBackgroundTint(.clear)
                .activitySystemActionForegroundColor(.primary)
        } else {
            content
                .activityBackgroundTint(Color(red: 0.08, green: 0.10, blue: 0.12).opacity(0.84))
                .activitySystemActionForegroundColor(.white)
        }
        #else
        content
            .activityBackgroundTint(Color(red: 0.08, green: 0.10, blue: 0.12).opacity(0.84))
            .activitySystemActionForegroundColor(.white)
        #endif
    }
}
