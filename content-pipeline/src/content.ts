// The content file format the app reads (LingoCore `Content`).
// Keep in sync with LingoCore/Sources/LingoCore/Services/ContentStore.swift.

export interface LanguageJSON {
  code: string;
  nativeName: string;
  englishName: string;
  isRightToLeft: boolean;
  speechLocale: string;
}

export interface FormJSON {
  text: string;
  transliterations?: Record<string, string>;
}

export interface ConceptJSON {
  id: string;
  rank: number;
  level?: number;
  category?: string | null;
  forms: Record<string, FormJSON>;
}

export interface ContentJSON {
  version: number;
  defaultTrack?: { target: string; helper: string };
  languages: LanguageJSON[];
  concepts: ConceptJSON[];
}

/** Throws with a readable message when the content would break the app. */
export function validate(content: ContentJSON): void {
  const problems: string[] = [];
  const languageCodes = new Set(content.languages.map((l) => l.code));

  if (content.languages.length < 2) problems.push('need at least two languages');
  if (content.concepts.length === 0) problems.push('no concepts');

  const ids = new Set<string>();
  for (const concept of content.concepts) {
    if (ids.has(concept.id)) problems.push(`duplicate concept id ${concept.id}`);
    ids.add(concept.id);
    if (Object.keys(concept.forms).length < 2) problems.push(`${concept.id} has fewer than two forms`);
    for (const [code, form] of Object.entries(concept.forms)) {
      if (!languageCodes.has(code)) problems.push(`${concept.id} uses unknown language ${code}`);
      if (!form.text.trim()) problems.push(`${concept.id} has an empty ${code} form`);
    }
  }

  const track = content.defaultTrack;
  if (track) {
    if (!languageCodes.has(track.target) || !languageCodes.has(track.helper)) problems.push('defaultTrack uses an unknown language');
    if (track.target === track.helper) problems.push('defaultTrack target and helper are the same');
  }

  if (problems.length > 0) {
    throw new Error(`Content is invalid:\n  ${problems.slice(0, 50).join('\n  ')}`);
  }
}
