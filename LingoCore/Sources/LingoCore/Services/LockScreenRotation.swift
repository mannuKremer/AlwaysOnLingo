import Foundation

extension ContentStore {
    /// The cards of a saved list, in its order and its own languages. Built from the list's own copy of
    /// each word, so a word the model generated (not in the catalog) is shown too.
    public func cards(for list: LockScreenList) -> [WordCard] {
        let target = language(list.target)
        let helper = language(list.helper)
        return list.words.enumerated().map { index, word in
            WordCard(
                // A generated word has no concept; its id is still unique, and opening it finds no word.
                conceptID: word.conceptID ?? "list.\(list.id).\(index)",
                word: word.word,
                translation: word.translation,
                transliteration: word.transliteration,
                category: word.conceptID.flatMap { concept(id: $0)?.category },
                targetLanguageName: target?.nativeName ?? list.target.rawValue,
                helperLanguageName: helper?.nativeName ?? list.helper.rawValue,
                isTargetRightToLeft: target?.isRightToLeft ?? false,
                isHelperRightToLeft: helper?.isRightToLeft ?? false
            )
        }
    }

    /// What every surface rotates through. The list on the Lock Screen wins when there is one: what the
    /// user chose on the site is what the phone shows, in that list's languages. Otherwise the catalog,
    /// by the track, level and favorites, exactly as before.
    public func lockScreenCards(
        list: LockScreenList?,
        track: Track,
        level: LevelFilter = .all,
        favorites: Set<String>? = nil
    ) -> [WordCard] {
        if let list {
            let cards = cards(for: list)
            if !cards.isEmpty { return cards }
        }
        return rotationCards(in: track, level: level, favorites: favorites)
    }

    /// The card shown at a moment, with the list on the Lock Screen taken into account.
    public func lockScreenCard(
        at date: Date,
        list: LockScreenList?,
        track: Track,
        rotation: WordRotation,
        level: LevelFilter = .all,
        favorites: Set<String>? = nil
    ) -> WordCard? {
        let available = lockScreenCards(list: list, track: track, level: level, favorites: favorites)
        guard !available.isEmpty else { return nil }
        return available[rotation.index(for: date, count: available.count)]
    }
}

extension SharedSettings {
    /// The list on the Lock Screen, as the app last downloaded it. Nil when signed out or none is chosen.
    public static var lockScreenList: LockScreenList? {
        LockScreenListCache.shared?.load()
    }
}
