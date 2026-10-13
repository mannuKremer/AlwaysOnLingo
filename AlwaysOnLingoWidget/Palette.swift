import SwiftUI

/// Fixed colors for the card. The card is always white, in light and dark mode,
/// so the colors are explicit rather than semantic.
enum Palette {
    static let background = Color.white
    static let ink = Color(red: 0.09, green: 0.10, blue: 0.20)
    static let muted = Color(red: 0.54, green: 0.55, blue: 0.64)
    #if DEBUG
    /// Orange in the Dev app (run from Xcode), so it is never mistaken for the TestFlight app.
    static let accent = Color(red: 0.93, green: 0.45, blue: 0.20)
    #else
    static let accent = Color(red: 0.36, green: 0.31, blue: 0.95)
    #endif
    static let accentSoft = Color(red: 0.93, green: 0.93, blue: 1.0)
    /// Second gradient stop, matching the app icon (violet to magenta).
    static let accentWarm = Color(red: 0.77, green: 0.31, blue: 0.85)
    static let gradient = LinearGradient(colors: [accent, accentWarm], startPoint: .topLeading, endPoint: .bottomTrailing)
    /// Accent that stays readable on the black Dynamic Island.
    static let accentOnDark = Color(red: 0.62, green: 0.60, blue: 1.0)
}
