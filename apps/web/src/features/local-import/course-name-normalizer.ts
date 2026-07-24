import { generatedCourseNameLexicon } from "./generated-course-name-lexicon";


export interface CourseNameCorrection {
  readonly courseName: string;
  readonly corrected: boolean;
  readonly distance?: number;
}

interface IndexedCourseName {
  readonly courseName: string;
  readonly key: string;
}


function courseNameKey(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/[‐‑‒–—―]/gu, "-")
    .replace(/[（]/gu, "(")
    .replace(/[）]/gu, ")")
    .replace(/[\s,，、。:：;；'"“”‘’·•]/gu, "")
    .toLocaleLowerCase("zh-CN");
}


function editDistance(left: string, right: string): number {
  const leftCharacters = [...left];
  const rightCharacters = [...right];
  let previous = Array.from(
    { length: rightCharacters.length + 1 },
    (_value, index) => index,
  );

  for (let leftIndex = 0; leftIndex < leftCharacters.length; leftIndex += 1) {
    const current = [leftIndex + 1];
    for (let rightIndex = 0; rightIndex < rightCharacters.length; rightIndex += 1) {
      current.push(Math.min(
        current[rightIndex] + 1,
        previous[rightIndex + 1] + 1,
        previous[rightIndex] +
          (leftCharacters[leftIndex] === rightCharacters[rightIndex] ? 0 : 1),
      ));
    }
    previous = current;
  }
  return previous[rightCharacters.length];
}


function maximumSafeDistance(length: number): number {
  if (length <= 4) return 0;
  if (length <= 8) return 2;
  return Math.min(4, Math.ceil(length * 0.2));
}


function terminalCourseIndex(value: string): string | undefined {
  const match = value
    .normalize("NFKC")
    .match(/(?:^|[\s\p{Script=Han}])(IV|III|II|I)(?=\s*[A-D]?\s*(?:[（(]|$))/u);
  return match?.[1];
}


function recoverLikelyRomanGlyph(value: string): string {
  return value.replace(
    /(工|开|亚)(?=\s*(?:[A-DＡ-Ｄ]?\s*(?:[（(]|$)))/gu,
    (glyph) => glyph === "工" ? "Ⅰ" : glyph === "开" ? "Ⅱ" : "Ⅲ",
  );
}


const exactCourseNames = new Map(
  generatedCourseNameLexicon.map(
    (courseName) => [courseNameKey(courseName), courseName] as const,
  ),
);
const uniqueIndexedCourseNames: readonly IndexedCourseName[] = [...exactCourseNames]
  .map(([key, courseName]) => ({ courseName, key }));


function substringEditDistance(fragment: string, candidate: string): number {
  const fragmentCharacters = [...fragment];
  const candidateCharacters = [...candidate];
  let previous = Array.from(
    { length: candidateCharacters.length + 1 },
    () => 0,
  );

  for (let fragmentIndex = 0; fragmentIndex < fragmentCharacters.length; fragmentIndex += 1) {
    const current = [fragmentIndex + 1];
    for (let candidateIndex = 0; candidateIndex < candidateCharacters.length; candidateIndex += 1) {
      current.push(Math.min(
        current[candidateIndex] + 1,
        previous[candidateIndex + 1] + 1,
        previous[candidateIndex] +
          (
            fragmentCharacters[fragmentIndex] === candidateCharacters[candidateIndex]
              ? 0
              : 1
          ),
      ));
    }
    previous = current;
  }
  return Math.min(...previous);
}


export function correctCourseNameFromLexicon(value: string): CourseNameCorrection {
  const trimmed = value.trim();
  const recoveredRomanGlyph = recoverLikelyRomanGlyph(trimmed);
  const key = courseNameKey(recoveredRomanGlyph);
  if (!key) return { courseName: trimmed, corrected: false };

  const exact = exactCourseNames.get(key);
  if (exact) {
    if (recoveredRomanGlyph !== trimmed) {
      return {
        courseName: exact,
        corrected: true,
        distance: 0,
      };
    }
    return {
      courseName: trimmed,
      corrected: false,
      distance: 0,
    };
  }

  const maximumDistance = maximumSafeDistance([...key].length);
  if (maximumDistance === 0) {
    return { courseName: trimmed, corrected: false };
  }

  const requiredCourseIndex = terminalCourseIndex(recoveredRomanGlyph);
  const matches = uniqueIndexedCourseNames
    .filter(({ courseName }) =>
      requiredCourseIndex === undefined ||
      terminalCourseIndex(courseName) === requiredCourseIndex,
    )
    .filter(({ key: candidateKey }) =>
      Math.abs([...candidateKey].length - [...key].length) <= maximumDistance,
    )
    .map(({ courseName, key: candidateKey }) => ({
      courseName,
      distance: editDistance(key, candidateKey),
    }))
    .filter(({ distance }) => distance <= maximumDistance)
    .sort((left, right) =>
      left.distance - right.distance ||
      left.courseName.localeCompare(right.courseName, "zh-CN"),
    );

  const best = matches[0];
  const second = matches[1];
  if (!best || (second && second.distance === best.distance)) {
    const fragmentLength = [...key].length;
    if (fragmentLength < 8) {
      return { courseName: trimmed, corrected: false };
    }
    const maximumFragmentDistance = Math.min(3, Math.ceil(fragmentLength * 0.22));
    const partialMatches = uniqueIndexedCourseNames
      .filter(({ courseName }) =>
        requiredCourseIndex === undefined ||
        terminalCourseIndex(courseName) === requiredCourseIndex,
      )
      .filter(({ key: candidateKey }) => [...candidateKey].length > fragmentLength)
      .map(({ courseName, key: candidateKey }) => ({
        courseName,
        distance: substringEditDistance(key, candidateKey),
      }))
      .filter(({ distance }) => distance <= maximumFragmentDistance)
      .sort((left, right) =>
        left.distance - right.distance ||
        left.courseName.localeCompare(right.courseName, "zh-CN"),
      );
    const partialBest = partialMatches[0];
    const partialSecond = partialMatches[1];
    if (
      !partialBest ||
      (partialSecond && partialSecond.distance === partialBest.distance)
    ) {
      return { courseName: trimmed, corrected: false };
    }
    return {
      courseName: partialBest.courseName,
      corrected: true,
      distance: partialBest.distance,
    };
  }

  return {
    courseName: best.courseName,
    corrected: true,
    distance: best.distance,
  };
}
