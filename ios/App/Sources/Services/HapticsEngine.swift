import CoreHaptics
import DiversifiedShared
import Foundation
import UIKit

/// Injectable protocol for native tactile feedback, enabling deterministic unit testing.
@MainActor
public protocol HapticsPlaying: AnyObject {
    var supportsCoreHaptics: Bool { get }
    func impact(style: HapticImpactStyle, intensity: Double?)
    func selection()
    func notification(type: HapticNotificationType)
    func playPattern(_ preset: HapticPatternPreset)
    func trigger(rawPattern: String)
}

/// CoreHaptics tactile engine with custom financial curves (`baseline_snap`, `optimal_star`,
/// `credit_cliff`, `doubling_milestone`, `quiz_correct`, `quiz_wrong`, `mastery_celebration`),
/// automatic engine recovery, and `UIFeedbackGenerator` fallback for unsupported hardware/simulators.
@MainActor
public final class HapticsEngine: HapticsPlaying {
    public static let shared = HapticsEngine()

    public var supportsCoreHaptics: Bool {
        CHHapticEngine.capabilitiesForHardware().supportsHaptics
    }

    private var engine: CHHapticEngine?
    private let selectionGenerator = UISelectionFeedbackGenerator()
    private let notificationGenerator = UINotificationFeedbackGenerator()

    public init() {
        prepareEngineIfSupported()
    }

    // MARK: - Basic UIFeedbackGenerator Methods

    public func impact(style: HapticImpactStyle, intensity: Double? = nil) {
        let uiStyle: UIImpactFeedbackGenerator.FeedbackStyle
        switch style {
        case .light: uiStyle = .light
        case .medium: uiStyle = .medium
        case .heavy: uiStyle = .heavy
        case .soft: uiStyle = .soft
        case .rigid: uiStyle = .rigid
        }

        let generator = UIImpactFeedbackGenerator(style: uiStyle)
        generator.prepare()
        if let intensity {
            generator.impactOccurred(intensity: CGFloat(min(1.0, max(0.0, intensity))))
        } else {
            generator.impactOccurred()
        }
    }

    public func selection() {
        selectionGenerator.prepare()
        selectionGenerator.selectionChanged()
    }

    public func notification(type: HapticNotificationType) {
        let uiType: UINotificationFeedbackGenerator.FeedbackType
        switch type {
        case .success: uiType = .success
        case .warning: uiType = .warning
        case .error: uiType = .error
        }
        notificationGenerator.prepare()
        notificationGenerator.notificationOccurred(uiType)
    }

    // MARK: - Unified Web Trigger (`haptics.trigger`)

    /// Handles all 14 `HapticPattern` strings emitted by `web/src/lib/ios/haptics.ts`.
    public func trigger(rawPattern: String) {
        if let preset = HapticPatternPreset(rawValue: rawPattern) {
            playPattern(preset)
            return
        }

        switch rawPattern {
        case "selection":
            selection()
        case "impact_light":
            impact(style: .light)
        case "impact_medium":
            impact(style: .medium)
        case "impact_heavy":
            impact(style: .heavy)
        case "success":
            notification(type: .success)
        case "warning":
            notification(type: .warning)
        case "error":
            notification(type: .error)
        default:
            selection()
        }
    }

    // MARK: - CoreHaptics Financial Curves

    public func playPattern(_ preset: HapticPatternPreset) {
        guard supportsCoreHaptics else {
            playFallback(for: preset)
            return
        }

        if engine == nil {
            prepareEngineIfSupported()
        }

        guard let engine else {
            playFallback(for: preset)
            return
        }

        do {
            try engine.start()
            let pattern = try buildPattern(for: preset)
            let player = try engine.makePlayer(with: pattern)
            try player.start(atTime: CHHapticTimeImmediate)
        } catch {
            playFallback(for: preset)
        }
    }

    // MARK: - Engine Lifecycle & Pattern Construction

    private func prepareEngineIfSupported() {
        guard supportsCoreHaptics else { return }
        do {
            let hapticEngine = try CHHapticEngine()
            hapticEngine.playsHapticsOnly = true
            hapticEngine.isAutoShutdownEnabled = true

            hapticEngine.resetHandler = { [weak self] in
                Task { @MainActor [weak self] in
                    try? self?.engine?.start()
                }
            }

            hapticEngine.stoppedHandler = { [weak self] _ in
                Task { @MainActor [weak self] in
                    self?.engine = nil
                }
            }

            try hapticEngine.start()
            self.engine = hapticEngine
        } catch {
            self.engine = nil
        }
    }

    private func buildPattern(for preset: HapticPatternPreset) throws -> CHHapticPattern {
        let events: [CHHapticEvent]
        switch preset {
        case .baselineSnap:
            // Soft magnetic detent snap at textbook baseline / skewness == 0.
            events = [
                transientEvent(intensity: 0.55, sharpness: 0.45, relativeTime: 0.0),
                transientEvent(intensity: 0.30, sharpness: 0.70, relativeTime: 0.045),
            ]

        case .optimalStar:
            // Crisp rising double chime when landing on optimal WACC / capital structure minimum.
            events = [
                transientEvent(intensity: 0.60, sharpness: 0.65, relativeTime: 0.0),
                transientEvent(intensity: 0.90, sharpness: 0.92, relativeTime: 0.09),
            ]

        case .creditCliff:
            // Sharp double warning thud when crossing credit rating downgrade / distress cliff.
            events = [
                transientEvent(intensity: 0.95, sharpness: 0.85, relativeTime: 0.0),
                continuousEvent(intensity: 0.75, sharpness: 0.30, relativeTime: 0.06, duration: 0.12),
                transientEvent(intensity: 0.85, sharpness: 0.90, relativeTime: 0.20),
            ]

        case .doublingMilestone:
            // Clean rhythmic tap marking Rule-of-72 2x / 4x / 8x compounding milestones.
            events = [
                transientEvent(intensity: 0.50, sharpness: 0.55, relativeTime: 0.0),
                transientEvent(intensity: 0.72, sharpness: 0.78, relativeTime: 0.075),
            ]

        case .quizCorrect:
            // Warm affirmative two-step confirmation.
            events = [
                transientEvent(intensity: 0.55, sharpness: 0.55, relativeTime: 0.0),
                transientEvent(intensity: 0.85, sharpness: 0.82, relativeTime: 0.085),
            ]

        case .quizWrong:
            // Low damped buzz indicating an incorrect answer or invalid bound.
            events = [
                continuousEvent(intensity: 0.65, sharpness: 0.25, relativeTime: 0.0, duration: 0.11),
                continuousEvent(intensity: 0.55, sharpness: 0.20, relativeTime: 0.14, duration: 0.11),
            ]

        case .masteryCelebration:
            // 3-beat ascending crescendo synced to Mastery Test pass & CourseCompletionModal.
            events = [
                transientEvent(intensity: 0.55, sharpness: 0.50, relativeTime: 0.0),
                transientEvent(intensity: 0.75, sharpness: 0.72, relativeTime: 0.11),
                transientEvent(intensity: 1.00, sharpness: 0.95, relativeTime: 0.23),
                continuousEvent(intensity: 0.60, sharpness: 0.65, relativeTime: 0.25, duration: 0.18),
            ]
        }

        return try CHHapticPattern(events: events, parameters: [])
    }

    private func transientEvent(
        intensity: Float,
        sharpness: Float,
        relativeTime: TimeInterval
    ) -> CHHapticEvent {
        CHHapticEvent(
            eventType: .hapticTransient,
            parameters: [
                CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
                CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness),
            ],
            relativeTime: relativeTime
        )
    }

    private func continuousEvent(
        intensity: Float,
        sharpness: Float,
        relativeTime: TimeInterval,
        duration: TimeInterval
    ) -> CHHapticEvent {
        CHHapticEvent(
            eventType: .hapticContinuous,
            parameters: [
                CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
                CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness),
            ],
            relativeTime: relativeTime,
            duration: duration
        )
    }

    private func playFallback(for preset: HapticPatternPreset) {
        switch preset {
        case .baselineSnap:
            impact(style: .soft, intensity: 0.7)
        case .optimalStar, .doublingMilestone:
            impact(style: .rigid, intensity: 0.85)
        case .creditCliff:
            notification(type: .warning)
        case .quizCorrect, .masteryCelebration:
            notification(type: .success)
        case .quizWrong:
            notification(type: .error)
        }
    }
}
