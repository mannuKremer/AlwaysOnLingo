import Foundation

/// Settings shared by the app and the widget extension through an App Group.
/// The app writes them; the Word Widget and the Lock Screen Card both read them,
/// so every surface uses the same track and the same interval.
public enum SharedSettings {
    public static let appGroupID = "group.com.mannukremer.AlwaysOnLingo"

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

    public static var rotation: WordRotation {
        let seconds = defaults.double(forKey: intervalKey)
        return seconds > 0 ? WordRotation(slotLength: seconds) : .standard
    }
}
