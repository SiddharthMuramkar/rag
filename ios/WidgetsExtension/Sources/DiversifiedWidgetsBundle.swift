import SwiftUI
import WidgetKit

/// Entrypoint for Diversified's WidgetKit & ActivityKit extension (`com.diversified.app.widgets`).
/// Exposes both the Dynamic Island / Lock Screen Live Activity and the Home / Lock Screen Mastery Progress widgets.
@main
struct DiversifiedWidgetsBundle: WidgetBundle {
    var body: some Widget {
        MasteryProgressWidget()
        DiversifiedLessonLiveActivity()
    }
}
