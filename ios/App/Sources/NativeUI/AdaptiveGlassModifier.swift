import SwiftUI

/// Brand semantic palette synchronized with `web/src/app/globals.css`.
public enum DiversifiedPalette {
    public static let brandBlueLight = Color(red: 0.145, green: 0.345, blue: 0.847) // #2558D8
    public static let brandBlueDark = Color(red: 0.478, green: 0.667, blue: 1.000)  // #7AAAFF
    public static let masteryGreenLight = Color(red: 0.016, green: 0.471, blue: 0.341) // #047857
    public static let masteryGreenDark = Color(red: 0.239, green: 0.839, blue: 0.549)  // #3DD68C
    public static let amberAccent = Color(red: 0.851, green: 0.467, blue: 0.024)       // #D97706

    public static func brandBlue(for scheme: ColorScheme) -> Color {
        scheme == .dark ? brandBlueDark : brandBlueLight
    }

    public static func masteryGreen(for scheme: ColorScheme) -> Color {
        scheme == .dark ? masteryGreenDark : masteryGreenLight
    }
}

/// Adaptive Liquid Glass surface modifier supporting iOS 26 `.glassEffect()` with
/// `.ultraThinMaterial` fallback on iOS 17–18 and solid high-legibility surfaces when
/// Reduce Transparency is enabled.
public struct AdaptiveGlassModifier<S: InsettableShape>: ViewModifier {
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency

    private let shape: S
    private let interactive: Bool

    public init(in shape: S, interactive: Bool = false) {
        self.shape = shape
        self.interactive = interactive
    }

    public func body(content: Content) -> some View {
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) {
            if reduceTransparency {
                solidSurface(content)
            } else if interactive {
                content.glassEffect(.regular.interactive(), in: shape)
            } else {
                content.glassEffect(.regular, in: shape)
            }
        } else {
            fallbackSurface(content)
        }
        #else
        fallbackSurface(content)
        #endif
    }

    @ViewBuilder
    private func fallbackSurface(_ content: Content) -> some View {
        if reduceTransparency {
            solidSurface(content)
        } else {
            content
                .background(.ultraThinMaterial, in: shape)
                .overlay(
                    shape.strokeBorder(Color.primary.opacity(0.12), lineWidth: 0.75)
                )
        }
    }

    @ViewBuilder
    private func solidSurface(_ content: Content) -> some View {
        content
            .background(Color(.secondarySystemBackground), in: shape)
            .overlay(
                shape.strokeBorder(Color.primary.opacity(0.16), lineWidth: 1)
            )
    }
}

public extension View {
    /// Applies iOS 26 native Liquid Glass when built with Xcode 26+ on iOS 26+,
    /// falling back gracefully to `.ultraThinMaterial` on iOS 17–18.
    func adaptiveGlass<S: InsettableShape>(
        in shape: S = RoundedRectangle(cornerRadius: 20, style: .continuous),
        interactive: Bool = false
    ) -> some View {
        modifier(AdaptiveGlassModifier(in: shape, interactive: interactive))
    }
}
