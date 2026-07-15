import type {
  CourseImportSource,
  ImportConfidence,
  LocalImportWarning,
} from "./contracts";
import { projectSafeResult } from "./privacy";


type SafeField =
  | "courseName"
  | "courseCode"
  | "credits"
  | "academicTerm"
  | "courseAttribute"
  | "courseSystem";

export interface OcrWordBox {
  text: string;
  confidence: number;
  bbox: {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  };
}

interface PositionedWord extends OcrWordBox {
  centerX: number;
  centerY: number;
  height: number;
}

interface WordLine {
  words: PositionedWord[];
  centerY: number;
}

interface HeaderMatch {
  field: SafeField;
  start: number;
  end: number;
  centerX: number;
  distance: number;
}

interface SafeColumn {
  field: SafeField;
  left: number;
  right: number;
}

type GuardField = "sequence" | "performance" | "examNature";

interface GuardMatch {
  field: GuardField;
  centerX: number;
}

type ColumnAnchor =
  | { kind: "safe"; centerX: number; field: SafeField }
  | { kind: "anonymous"; centerX: number };

const headerAliases: Record<SafeField, readonly string[]> = {
  courseName: ["课程名称", "课程名"],
  courseCode: ["课程代码", "课程编号", "课号"],
  credits: ["学分"],
  academicTerm: ["学年学期", "开课学期", "学期"],
  courseAttribute: ["课程属性", "课程性质"],
  courseSystem: ["课程体系", "课程类别"],
};

const requiredSafeFields: readonly SafeField[] = [
  "courseName",
  "credits",
  "academicTerm",
  "courseAttribute",
  "courseSystem",
];

const guardAliases: Record<GuardField, readonly string[]> = {
  sequence: ["序号"],
  performance: ["成绩", "分数", "课程成绩"],
  examNature: ["考试性质", "考核方式"],
};


function normalizeWord(value: OcrWordBox): PositionedWord | undefined {
  const text = value.text.trim();
  const coordinates = [value.bbox.x0, value.bbox.y0, value.bbox.x1, value.bbox.y1];
  if (
    !text ||
    !Number.isFinite(value.confidence) ||
    coordinates.some((coordinate) => !Number.isFinite(coordinate)) ||
    value.bbox.x1 <= value.bbox.x0 ||
    value.bbox.y1 <= value.bbox.y0
  ) {
    return undefined;
  }
  return {
    text,
    confidence: Math.max(0, Math.min(100, value.confidence)),
    bbox: { ...value.bbox },
    centerX: (value.bbox.x0 + value.bbox.x1) / 2,
    centerY: (value.bbox.y0 + value.bbox.y1) / 2,
    height: value.bbox.y1 - value.bbox.y0,
  };
}


function groupIntoLines(words: readonly OcrWordBox[]): WordLine[] {
  const positioned = words
    .map(normalizeWord)
    .filter((word): word is PositionedWord => word !== undefined)
    .sort((left, right) => left.centerY - right.centerY || left.centerX - right.centerX);
  const lines: WordLine[] = [];

  for (const word of positioned) {
    const line = lines.find(
      (candidate) =>
        Math.abs(candidate.centerY - word.centerY) <= Math.max(6, word.height * 0.45),
    );
    if (!line) {
      lines.push({ words: [word], centerY: word.centerY });
      continue;
    }
    line.words.push(word);
    line.centerY =
      line.words.reduce((total, item) => total + item.centerY, 0) / line.words.length;
  }

  return lines
    .sort((left, right) => left.centerY - right.centerY)
    .map((line) => ({ ...line, words: line.words.sort((left, right) => left.centerX - right.centerX) }));
}


function normalizeHeaderPart(value: string): string {
  return value.replace(/[\s:：()（）【】\[\]]+/g, "");
}


function editDistance(left: string, right: string): number {
  const row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    let diagonal = row[0];
    row[0] = leftIndex;
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const previous = row[rightIndex];
      row[rightIndex] = Math.min(
        row[rightIndex] + 1,
        row[rightIndex - 1] + 1,
        diagonal + (left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1),
      );
      diagonal = previous;
    }
  }
  return row[right.length];
}


function matchHeaders(words: readonly PositionedWord[]): HeaderMatch[] {
  const possible: HeaderMatch[] = [];

  for (let start = 0; start < words.length; start += 1) {
    for (const [field, aliases] of Object.entries(headerAliases) as [SafeField, readonly string[]][]) {
      let assembled = "";
      for (let end = start; end < Math.min(words.length, start + 5); end += 1) {
        if (end > start) {
          const previous = words[end - 1];
          const current = words[end];
          const gap = current.bbox.x0 - previous.bbox.x1;
          if (gap > Math.max(28, Math.min(previous.height, current.height) * 1.5)) break;
        }
        assembled += normalizeHeaderPart(words[end].text);
        const matchingAlias = aliases
          .filter((alias) => alias.length === assembled.length)
          .map((alias) => ({ alias, distance: editDistance(assembled, alias) }))
          .filter((candidate) => candidate.distance <= (field === "courseCode" ? 0 : 1))
          .sort((left, right) => left.distance - right.distance)[0];
        if (matchingAlias) {
          const matched = words.slice(start, end + 1);
          possible.push({
            field,
            start,
            end,
            distance: matchingAlias.distance,
            centerX:
              matched.reduce((total, word) => total + word.centerX, 0) / matched.length,
          });
        }
        if (assembled.length >= Math.max(...aliases.map((alias) => alias.length))) break;
      }
    }
  }

  const selected: HeaderMatch[] = [];
  for (const match of possible.sort(
    (left, right) =>
      left.distance - right.distance ||
      right.end - right.start - (left.end - left.start) ||
      left.start - right.start,
  )) {
    if (
      selected.some(
        (item) =>
          item.field === match.field ||
          (item.start <= match.end && match.start <= item.end),
      )
    ) {
      continue;
    }
    selected.push(match);
  }
  return selected.sort((left, right) => left.centerX - right.centerX);
}


function matchGuardHeaders(words: readonly PositionedWord[]): GuardMatch[] {
  const matches = new Map<GuardField, GuardMatch>();
  for (let start = 0; start < words.length; start += 1) {
    for (const [field, aliases] of Object.entries(guardAliases) as [GuardField, readonly string[]][]) {
      if (matches.has(field)) continue;
      let assembled = "";
      for (let end = start; end < Math.min(words.length, start + 5); end += 1) {
        if (end > start) {
          const previous = words[end - 1];
          const current = words[end];
          const gap = current.bbox.x0 - previous.bbox.x1;
          if (gap > Math.max(28, Math.min(previous.height, current.height) * 1.5)) break;
        }
        assembled += normalizeHeaderPart(words[end].text);
        const remaining = aliases.filter((alias) => alias.startsWith(assembled));
        if (remaining.length === 0) break;
        if (remaining.includes(assembled)) {
          const matched = words.slice(start, end + 1);
          matches.set(field, {
            field,
            centerX:
              matched.reduce((total, word) => total + word.centerX, 0) / matched.length,
          });
          break;
        }
      }
    }
  }
  return [...matches.values()];
}


function isTrustedHeader(line: WordLine, matches: readonly HeaderMatch[]): boolean {
  // Missing guard columns can shift excluded values into an approved field.
  const safe = new Map(matches.map((match) => [match.field, match.centerX]));
  if (requiredSafeFields.some((field) => !safe.has(field))) return false;
  const guards = new Map(
    matchGuardHeaders(line.words).map((match) => [match.field, match.centerX]),
  );
  const sequence = guards.get("sequence");
  const performance = guards.get("performance");
  const examNature = guards.get("examNature");
  const courseName = safe.get("courseName");
  const credits = safe.get("credits");
  const academicTerm = safe.get("academicTerm");
  const courseAttribute = safe.get("courseAttribute");
  const courseSystem = safe.get("courseSystem");
  return (
    sequence !== undefined &&
    performance !== undefined &&
    examNature !== undefined &&
    courseName !== undefined &&
    credits !== undefined &&
    academicTerm !== undefined &&
    courseAttribute !== undefined &&
    courseSystem !== undefined &&
    sequence < courseName &&
    courseName < performance &&
    performance < credits &&
    credits < academicTerm &&
    academicTerm < courseAttribute &&
    courseAttribute < courseSystem &&
    courseSystem < examNature
  );
}


function safeColumns(line: WordLine, matches: readonly HeaderMatch[]): SafeColumn[] {
  const used = new Set(matches.flatMap((match) =>
    Array.from({ length: match.end - match.start + 1 }, (_, offset) => match.start + offset),
  ));
  const anchors: ColumnAnchor[] = [
    ...matches.map((match): ColumnAnchor => ({
      kind: "safe",
      centerX: match.centerX,
      field: match.field,
    })),
    ...line.words
      .map((word, index) => ({ word, index }))
      .filter(({ index }) => !used.has(index))
      .map(({ word }): ColumnAnchor => ({ kind: "anonymous", centerX: word.centerX })),
  ].sort((left, right) => left.centerX - right.centerX);

  return matches.map((match) => {
    const anchorIndex = anchors.findIndex(
      (anchor) => anchor.kind === "safe" && anchor.field === match.field,
    );
    const anchor = anchors[anchorIndex];
    if (match.field === "courseName" && anchor) {
      const previous = anchors[anchorIndex - 1];
      const next = anchors[anchorIndex + 1];
      return {
        field: match.field,
        left: previous ? (previous.centerX + anchor.centerX) / 2 : Number.NEGATIVE_INFINITY,
        right: next ? (anchor.centerX + next.centerX) / 2 : Number.POSITIVE_INFINITY,
      };
    }

    const headerWords = line.words.slice(match.start, match.end + 1);
    const padding = Math.max(
      4,
      Math.min(...headerWords.map((word) => word.height)) * 0.25,
    );
    return {
      field: match.field,
      left: Math.min(...headerWords.map((word) => word.bbox.x0)) - padding,
      right: Math.max(...headerWords.map((word) => word.bbox.x1)) + padding,
    };
  });
}


function assembleSafeWords(words: readonly PositionedWord[]): string | undefined {
  const ordered = [...words].sort((left, right) => left.centerX - right.centerX);
  if (ordered.length === 0) return undefined;
  let value = ordered[0].text.trim();
  for (let index = 1; index < ordered.length; index += 1) {
    const previous = ordered[index - 1];
    const current = ordered[index];
    const gap = current.bbox.x0 - previous.bbox.x1;
    const separator = gap > Math.max(7, Math.min(previous.height, current.height) * 0.4) ? " " : "";
    value += `${separator}${current.text.trim()}`;
  }
  return value || undefined;
}


function parseCredits(value: string | undefined): number | undefined {
  if (!value || !/^\d+(?:\.\d+)?$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 30 ? parsed : undefined;
}


function confidenceFor(words: readonly PositionedWord[]): ImportConfidence {
  const minimum = Math.min(...words.map((word) => word.confidence));
  return minimum >= 75 ? "MEDIUM" : "LOW";
}


export function projectOcrWords(
  words: readonly OcrWordBox[],
  source: CourseImportSource,
  fileIndex = 0,
  imageIndex = 0,
) {
  const lines = groupIntoLines(words);
  const header = lines
    .slice(0, 5)
    .map((line, index) => ({ line, index, matches: matchHeaders(line.words) }))
    .find(({ line, matches }) => isTrustedHeader(line, matches));

  const candidates: Record<string, unknown>[] = [];
  const warnings: LocalImportWarning[] = [];
  if (!header) {
    return projectSafeResult({
      candidates: [],
      warnings: [{
        code: "OCR_COURSE_HEADERS_NOT_FOUND",
        message: "未识别到完整可信的课程表头，请确保每张截图都包含表头",
        sourceReference: { fileIndex, imageIndex },
      }],
      sourceCount: 1,
    });
  }

  const columns = safeColumns(header.line, header.matches);
  lines.slice(header.index + 1).forEach((line, relativeIndex) => {
    const byField = new Map<SafeField, PositionedWord[]>();
    for (const word of line.words) {
      const column = columns.find(
        (candidate) => word.centerX > candidate.left && word.centerX < candidate.right,
      );
      if (!column) continue;
      const items = byField.get(column.field) ?? [];
      items.push(word);
      byField.set(column.field, items);
    }

    const courseName = assembleSafeWords(byField.get("courseName") ?? []);
    if (!courseName) return;
    const reference = {
      fileIndex,
      imageIndex,
      rowIndex: header.index + relativeIndex + 2,
    };
    const creditText = assembleSafeWords(byField.get("credits") ?? []);
    const parsedCredits = parseCredits(creditText);
    const safeWords = [...byField.values()].flat();
    const confidence = confidenceFor(safeWords);

    warnings.push({
      code: "OCR_CONFIRMATION_REQUIRED",
      message: "截图识别内容需要逐项确认",
      sourceReference: reference,
    });
    if (confidence === "LOW") {
      warnings.push({
        code: "OCR_UNCERTAIN_CONTENT",
        message: "部分课程字段识别不清晰",
        sourceReference: reference,
      });
    }
    if (creditText && parsedCredits === undefined) {
      warnings.push({
        code: "OCR_CREDITS_UNCERTAIN",
        message: "学分无法可靠识别，未自动填写",
        sourceReference: reference,
      });
    }

    candidates.push({
      source,
      courseName,
      courseCode: assembleSafeWords(byField.get("courseCode") ?? []),
      credits: parsedCredits,
      academicTerm: assembleSafeWords(byField.get("academicTerm") ?? []),
      courseAttribute: assembleSafeWords(byField.get("courseAttribute") ?? []),
      courseSystem: assembleSafeWords(byField.get("courseSystem") ?? []),
      confidence,
      needsConfirmation: true,
      sourceReferences: [reference],
    });
  });

  return projectSafeResult({ candidates, warnings, sourceCount: 1 });
}
