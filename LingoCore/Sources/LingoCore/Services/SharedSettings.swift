import Foundation

/// Settings shared by the app and the widget extension through an App Group.
/// The app writes them; the Word Widget and the Lock Screen Card both read them,
/// so every surface uses the same track and the same interval.
public enum SharedSettings {
    /// The App Group of the running variant. The Dev build (run from Xcode) has its own group,
    /// so it never touches the settings of the TestFlight build. Set per build configuration
    /// through `LingoAppGroupID` in Info.plist; tests and previews fall back to the production group.
    public static let appGroupID: String =
        Bundle.main.object(forInfoDictionaryKey: "LingoAppGroupID") as? String ?? "group.com.mannukremer.AlwaysOnLingo"

    public static let targetKey = "target"
    public static let helperKey = "helper"
    public static let intervalKey = "interval"

    /// The App Group store. Falls back to the process's own store when the group is unavailable,
    /// in which case the app and the widget no longer see each other's settings.
    public static var defaults: UserDefaults {
        UserDefaults(suiteName: appGroupID) ?? .standard
    }

    /// True when the App Group container exists, i.e. the app and widget really share settings.
    public static var isShared: Bool {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupID) != nil
    }

    public static var track: Track {
        let fallback = ContentStore.shared.defaultTrack
        let target = defaults.string(forKey: targetKey).map(LanguageCode.init(rawValue:)) ?? fallback.target
        let helper = defaults.string(forKey: helperKey).map(LanguageCode.init(rawValue:)) ?? fallback.helper
        return Track(target: target, helper: helper) ?? fallback
    }

    /// The level is remembered per target language, so switching languages brings back that language's level.
    public static func levelKey(for target: LanguageCode) -> String {
        "level.\(target.rawValue)"
    }

    public static func level(for target: LanguageCode) -> LevelFilter {
        LevelFilter(rawValue: defaults.integer(forKey: levelKey(for: target))) ?? .all
    }

    public static func setLevel(_ level: LevelFilter, for target: LanguageCode) {
        defaults.set(level.rawValue, forKey: levelKey(for: target))
    }

    /// The level for the current track's target language.
    public static var level: LevelFilter {
        level(for: track.target)
    }

    // MARK: Favorites

    public static let favoritesKey = "favorites"
    public static let favoritesOnlyKey = "favoritesOnly"

    /// Concept ids the user starred. Kept per concept, so a word starred in one track is starred in every track that has it.
    public static var favorites: Set<String> {
        Set(defaults.stringArray(forKey: favoritesKey) ?? [])
    }

    public static func setFavorites(_ ids: Set<String>) {
        defaults.set(ids.sorted(), forKey: favoritesKey)
    }

    /// True when the widget and the card should rotate through favorites only.
    public static var favoritesOnly: Bool {
        defaults.bool(forKey: favoritesOnlyKey)
    }

    /// The favorites to rotate through, or nil when the user rotates through every word of the level.
    public static var rotationFavorites: Set<String>? {
        favoritesOnly ? favorites : nil
    }

    public static var rotation: WordRotation {
        let seconds = defaults.double(forKey: intervalKey)
        return seconds > 0 ? WordRotation(slotLength: seconds) : .standard
    }
}
