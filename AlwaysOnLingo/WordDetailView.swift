import SwiftUI
import LingoCore

/// The full card for one word: the designed card, pronunciation, and related words.
/// Opened from the word list, the Word Widget or the Lock Screen Card.
struct WordDetailView: View {
    let conceptID: String
    let track: Track

    private let store = ContentStore.shared
    @State private var showsAllLanguages = false

    var body: some View {
        if let concept = store.concept(id: conceptID), let card = store.card(for: concept, in: track) {
            content(concept: concept, card: card)
        } else {
            ContentUnavailableView("Word not found", systemImage: "text.magnifyingglass")
        }
    }

    private func content(concept: Concept, card: WordCard) -> some View {
        List {
            Section {
                WordCardView(card: card)
                    .padding(18)
                    .frame(height: 170)
                    .background(Palette.background, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
                    .shadow(color: Palette.accent.opacity(0.15), radius: 12, y: 4)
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

            let related = store.related(to: concept)
            if !related.isEmpty {
                Section("More \(categoryTitle(concept.category))") {
                    ForEach(related) { other in
                        if let otherCard = store.card(for: other, in: track) {
                            NavigationLink(value: other.id) {
                                WordRow(card: otherCard)
                            }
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
        .navigationTitle(card.word)
        .navigationBarTitleDisplayMode(.inline)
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
