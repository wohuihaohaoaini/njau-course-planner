import type {
  CourseImportSource,
  ImportConfidence,
  LocalImportResult,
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

export interface OcrColumnLayout {
  columns: readonly {
    field: SafeField;
    left: number;
    right: number;
  }[];
}

export interface OcrPageProjection {
  result: Readonly<LocalImportResult>;
  layout: Readonly<OcrColumnLayout> | null;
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

  return anchors.flatMap((anchor, index) => {
    if (anchor.kind !== "safe") return [];
    const previous = anchors[index - 1];
    const next = anchors[index + 1];
    return [{
      field: anchor.field,
      left: previous ? (previous.centerX + anchor.centerX) / 2 : Number.NEGATIVE_INFINITY,
      right: next ? (anchor.centerX + next.centerX) / 2 : Number.POSITIVE_INFINITY,
    }];
  });
}


function horizontalBounds(words: readonly PositionedWord[]): { left: number; right: number } | undefined {
  if (words.length < 2) return undefined;
  const left = Math.min(...words.map((word) => word.centerX));
  const right = Math.max(...words.map((word) => word.centerX));
  return right > left ? { left, right } : undefined;
}


function normalizedLayout(
  line: WordLine,
  columns: readonly SafeColumn[],
): Readonly<OcrColumnLayout> | null {
  const bounds = horizontalBounds(line.words);
  if (!bounds) return null;
  const width = bounds.right - bounds.left;
  return Object.freeze({
    columns: Object.freeze(columns.map((column) => Object.freeze({
      field: column.field,
      left: Number.isFinite(column.left)
        ? Math.max(0, Math.min(1, (column.left - bounds.left) / width))
        : 0,
      right: Number.isFinite(column.right)
        ? Math.max(0, Math.min(1, (column.right - bounds.left) / width))
        : 1,
    }))),
  });
}


function columnsFromLayout(
  layout: Readonly<OcrColumnLayout>,
  words: readonly PositionedWord[],
): SafeColumn[] | undefined {
  const bounds = horizontalBounds(words);
  if (!bounds) return undefined;
  const width = bounds.right - bounds.left;
  return layout.columns.map((column) => ({
    field: column.field,
    left: bounds.left + column.left * width,
    right: bounds.left + column.right * width,
  }));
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


export function projectOcrPage(
  words: readonly OcrWordBox[],
  source: CourseImportSource,
  fileIndex = 0,
  imageIndex = 0,
  inheritedLayout: Readonly<OcrColumnLayout> | null = null,
): OcrPageProjection {
  const lines = groupIntoLines(words);
  const header = lines
    .slice(0, 5)
    .map((line, index) => ({ line, index, matches: matchHeaders(line.words) }))
    .find(({ matches }) =>
      matches.some((match) => match.field === "courseName") && matches.length >= 2,
    );

  const positionedWords = lines.flatMap((line) => line.words);
  let columns: SafeColumn[] | undefined;
  let dataLines: WordLine[];
  let firstRowIndex: number;
  let layout: Readonly<OcrColumnLayout> | null = inheritedLayout;
  const candidates: Record<string, unknown>[] = [];
  const warnings: LocalImportWarning[] = [];

  if (header) {
    columns = safeColumns(header.line, header.matches);
    layout = normalizedLayout(header.line, columns);
    dataLines = lines.slice(header.index + 1);
    firstRowIndex = header.index + 2;
  } else if (inheritedLayout) {
    columns = columnsFromLayout(inheritedLayout, positionedWords);
    dataLines = lines;
    firstRowIndex = 1;
    warnings.push({
      code: "OCR_LAYOUT_REUSED",
      message: "续页沿用前一张截图的安全列位置，需重点核对",
      sourceReference: { fileIndex, imageIndex },
    });
  } else {
    return {
      result: projectSafeResult({
        candidates: [],
        warnings: [{
          code: "OCR_COURSE_HEADERS_NOT_FOUND",
          message: "未识别到可信的课程名称表头，请更换清晰截图",
          sourceReference: { fileIndex, imageIndex },
        }],
        sourceCount: 1,
      }),
      layout: null,
    };
  }

  if (!columns) {
    return {
      result: projectSafeResult({
        candidates: [],
        warnings: [{
          code: "OCR_CONTENT_NOT_FOUND",
          message: "截图中未找到可识别的课程行",
          sourceReference: { fileIndex, imageIndex },
        }],
        sourceCount: 1,
      }),
      layout,
    };
  }

  dataLines.forEach((line, relativeIndex) => {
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
      rowIndex: firstRowIndex + relativeIndex,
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

  return {
    result: projectSafeResult({ candidates, warnings, sourceCount: 1 }),
    layout,
  };
}


export function projectOcrWords(
  words: readonly OcrWordBox[],
  source: CourseImportSource,
  fileIndex = 0,
  imageIndex = 0,
) {
  return projectOcrPage(words, source, fileIndex, imageIndex).result;
}
