import SwiftUI
import LingoCore

/// The full card for one word: the designed card, pronunciation, and related words.
/// Opened from the word list, the Word Widget or the Lock Screen Card.
/// Tapping a related word swaps the card in place, so Back always returns to the list.
struct WordDetailView: View {
    let conceptID: String
    let track: Track

    private let store = ContentStore.shared
    @State private var currentID: String
    @State private var showsAllLanguages = false
    @State private var favorites = Favorites.shared

    private static let topID = "card"

    init(conceptID: String, track: Track) {
        self.conceptID = conceptID
        self.track = track
        _currentID = State(initialValue: conceptID)
    }

    var body: some View {
        Group {
            if let concept = store.concept(id: currentID), let card = store.card(for: concept, in: track) {
                content(concept: concept, card: card)
            } else {
                ContentUnavailableView("Word not found", systemImage: "text.magnifyingglass")
            }
        }
        // A deep link can reuse this view with a new word.
        .onChange(of: conceptID) { _, newID in currentID = newID }
        .sensoryFeedback(.selection, trigger: currentID)
    }

    private func content(concept: Concept, card: WordCard) -> some View {
        ScrollViewReader { proxy in
            List {
                Section {
                    // The outer frame keeps its identity; only the inner card is replaced, which lets it slide.
                    ZStack {
                        WordCardView(card: card)
                            .padding(18)
                            .frame(maxWidth: .infinity, maxHeight: .infinity)
                            .background(Palette.background, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
                            .id(currentID)
                            .transition(.asymmetric(
                                insertion: .move(edge: .trailing).combined(with: .opacity),
                                removal: .move(edge: .leading).combined(with: .opacity)
                            ))
                    }
                    .frame(height: 170)
                    .shadow(color: Palette.accent.opacity(0.15), radius: 12, y: 4)
                    .id(Self.topID)
                    .listRowInsets(EdgeInsets(top: 8, leading: 0, bottom: 8, trailing: 0))
                    .listRowBackground(Color.clear)

                    if let language = store.language(track.target) {
                        Button {
                            SpeechService.shared.speak(card.word, language: language)
                        } label: {
                            Label("Listen", systemImage: "speaker.wave.2.fill")
                                .font(.headline)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 6)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(Palette.accent)
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                    }
                }

                if let page = store.categoryPage(of: concept), page.concepts.count > 1 {
                    Section {
                        if let previous = page.previous {
                            pageButton("Previous", systemImage: "chevron.up", to: previous)
                        }
                        ForEach(page.concepts) { other in
                            if let otherCard = store.card(for: other, in: track) {
                                relatedRow(otherCard, isCurrent: other.id == currentID)
                            }
                        }
                        if let next = page.next {
                            pageButton("Next", systemImage: "chevron.down", to: next)
                        }
                    } header: {
                        HStack {
                            Text(categoryTitle(page.category))
                            Spacer()
                            if !page.isOnlyPage {
                                Text("\(page.startIndex + 1)–\(page.startIndex + page.concepts.count) of \(page.total)")
                                    .monospacedDigit()
                            }
                        }
                    }
                }

                Section {
                    DisclosureGroup("All languages", isExpanded: $showsAllLanguages) {
                        ForEach(store.languages) { language in
                            if let form = concept.form(in: language.code) {
                                HStack {
                                    Text(language.nativeName)
                                        .foregroundStyle(.secondary)
                                    Spacer()
                                    Text(form.text)
                                    Button {
                                        SpeechService.shared.speak(form.text, language: language)
                                    } label: {
                                        Image(systemName: "speaker.wave.2")
                                    }
                                    .buttonStyle(.borderless)
                                }
                            }
                        }
                    }
                }
            }
            .onChange(of: currentID) {
                withAnimation(.snappy) { proxy.scrollTo(Self.topID, anchor: .top) }
            }
        }
        .navigationTitle(card.word)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                let isFavorite = favorites.contains(currentID)
                Button {
                    favorites.toggle(currentID)
                } label: {
                    Image(systemName: isFavorite ? "star.fill" : "star")
                        .foregroundStyle(isFavorite ? Color.yellow : Palette.accent)
                }
                .accessibilityLabel(isFavorite ? "Remove from favorites" : "Add to favorites")
                .sensoryFeedback(.impact(weight: .light), trigger: isFavorite)
            }
        }
    }

    /// A word in the category list. The open word stays in place and is highlighted instead of hidden,
    /// so the list does not shift and it is clear which word the card shows.
    @ViewBuilder
    private func relatedRow(_ card: WordCard, isCurrent: Bool) -> some View {
        if isCurrent {
            HStack {
                WordRow(card: card)
                Image(systemName: "eye.fill")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(Palette.accent)
                    .accessibilityLabel("Showing now")
            }
            .listRowBackground(Palette.accentSoft)
        } else {
            Button {
                select(card.conceptID)
            } label: {
                HStack {
                    WordRow(card: card)
                    Image(systemName: "chevron.right")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(.tertiary)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
    }

    private func pageButton(_ title: String, systemImage: String, to concept: Concept) -> some View {
        Button {
            select(concept.id)
        } label: {
            Label(title, systemImage: systemImage)
                .font(.subheadline.weight(.medium))
                .frame(maxWidth: .infinity)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .foregroundStyle(Palette.accent)
    }

    private func select(_ id: String) {
        withAnimation(.snappy) { currentID = id }
    }

    private func categoryTitle(_ category: String?) -> String {
        (category ?? "words").capitalized
    }
}

/// One row in a word list: word and transliteration on the left, translation on the right.
struct WordRow: View {
    let card: WordCard

    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(card.word)
                    .font(.title3.weight(.semibold))
                if let transliteration = card.transliteration {
                    Text(transliteration)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            Spacer()
            Text(card.translation)
                .foregroundStyle(.tint)
        }
    }
}
