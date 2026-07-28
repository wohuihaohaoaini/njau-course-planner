import type {
  CourseImportSource,
  ImportConfidence,
  LocalImportResult,
  LocalImportWarning,
} from "./contracts";
import {
  correctCourseNameFromLexicon,
  getConfirmedCourseMetadata,
} from "./course-name-normalizer";
import { normalizeOcrCourseSystem } from "./course-system-normalizer";
import { projectSafeResult } from "./privacy";


type SafeField =
  | "courseName"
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

export interface TrustedOcrLayout {
  readonly columns: readonly Readonly<SafeColumn>[];
  readonly sequenceX: number;
  readonly academicTermX: number;
}

export interface OcrBatchProjection {
  readonly result: Readonly<LocalImportResult>;
  readonly nextLayout?: TrustedOcrLayout;
  readonly recoveryRegions?: readonly OcrRecoveryRegion[];
}

export interface OcrRecoveryRegion {
  readonly field: "sequence" | "courseName" | "credits" | "academicTerm";
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly rowIndex: number;
}

type GuardField = "sequence" | "performance" | "examNature";

interface GuardMatch {
  field: GuardField;
  centerX: number;
}

type ColumnAnchor =
  | { kind: "safe"; centerX: number; field: SafeField }
  | { kind: "anonymous"; centerX: number };

interface TrustedHeader {
  line: WordLine;
  index: number;
  matches: readonly HeaderMatch[];
}

interface ContinuationAnchor {
  lineIndex: number;
  line: WordLine;
  sequence: PositionedWord;
  sequenceValue: number;
  academicTerm: PositionedWord;
  scale: number;
  offset: number;
}

interface ContinuationAlignment {
  scale: number;
  offset: number;
}

interface AlignedRowsProjection {
  readonly result: Readonly<LocalImportResult>;
  readonly recoveryRegions: readonly OcrRecoveryRegion[];
}

const headerAliases: Record<SafeField, readonly string[]> = {
  courseName: ["课程名称", "课程名"],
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

const romanNumerals: Readonly<Record<string, string>> = Object.freeze({
  I: "Ⅰ",
  II: "Ⅱ",
  III: "Ⅲ",
  IV: "Ⅳ",
});

const romanCourseStems = [
  "生涯规划与职业发展",
  "资源环境分析系列实验",
  "生态学认知实习",
  "进阶英语听说",
  "进阶英语读写",
  "作物栽培学实验",
  "作物育种学实验",
  "环境工程实验",
  "Python程序设计",
  "普通生态学",
  "实验化学",
  "国际经济学",
  "基础日语",
  "中级日语",
  "高级日语",
  "综合英语",
  "植物学",
  "微积分",
  "体育",
  "刑法",
] as const;

const escapedRomanCourseStems = romanCourseStems
  .map((stem) => [...stem]
    .map((character) => character.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"))
    .join("\\s*"))
  .join("|");
const misreadRomanPattern = new RegExp(
  `((?:${escapedRomanCourseStems})\\s*)(工|开|亚)(?=\\s*(?:[A-DＡ-Ｄ](?=\\s*(?:[（(]|$))|[（(）)]|$))`,
  "gu",
);
const recognizedRomanPattern =
  /(^|[\s\p{Script=Han}])(ＩＶ|ＩＩＩ|ＩＩ|Ｉ|IV|III|II|I|Ⅳ|Ⅲ|Ⅱ|Ⅰ)(?=\s*(?:[A-DＡ-Ｄ](?=\s*(?:[（(]|$))|[（(）)]|$))/gu;
const academicTermPattern = /^\d{4}-\d{4}-[12]$/u;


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
          .filter((candidate) => candidate.distance <= 1)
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


function trustedHeader(lines: readonly WordLine[]): TrustedHeader | undefined {
  return lines
    .slice(0, 5)
    .map((line, index) => ({ line, index, matches: matchHeaders(line.words) }))
    .find(({ line, matches }) => isTrustedHeader(line, matches));
}


function layoutFromHeader(header: TrustedHeader): TrustedOcrLayout {
  const guards = new Map(
    matchGuardHeaders(header.line.words).map((match) => [match.field, match.centerX]),
  );
  const safe = new Map(header.matches.map((match) => [match.field, match.centerX]));
  const columns = safeColumns(header.line, header.matches).map((column) =>
    Object.freeze({ ...column }),
  );
  return Object.freeze({
    columns: Object.freeze(columns),
    sequenceX: guards.get("sequence") as number,
    academicTermX: safe.get("academicTerm") as number,
  });
}


function assembleSafeWords(words: readonly PositionedWord[]): string | undefined {
  const rows: PositionedWord[][] = [];
  for (const word of [...words].sort(
    (left, right) => left.centerY - right.centerY || left.centerX - right.centerX,
  )) {
    const row = rows.find((candidate) =>
      Math.abs(candidate[0].centerY - word.centerY) <= Math.max(6, word.height * 0.45),
    );
    if (row) row.push(word);
    else rows.push([word]);
  }
  if (rows.length === 0) return undefined;
  return rows
    .map((row) => {
      const ordered = row.sort((left, right) => left.centerX - right.centerX);
      let value = ordered[0].text.trim();
      for (let index = 1; index < ordered.length; index += 1) {
        const previous = ordered[index - 1];
        const current = ordered[index];
        const gap = current.bbox.x0 - previous.bbox.x1;
        const separator = gap > Math.max(
          7,
          Math.min(previous.height, current.height) * 0.4,
        ) ? " " : "";
        value += `${separator}${current.text.trim()}`;
      }
      return value;
    })
    .join("") || undefined;
}


interface NormalizedOcrCourseName {
  readonly courseName: string;
  readonly romanNumeralCorrected: boolean;
  readonly lexiconCorrected: boolean;
}


function normalizeOcrCourseName(
  value: string,
  context: { credits?: number; academicTerm?: string },
): NormalizedOcrCourseName {
  const correctedRomanNumeral = value.replace(
    misreadRomanPattern,
    (_match, prefix: string, glyph: string) =>
      `${prefix}${glyph === "工" ? "Ⅰ" : glyph === "开" ? "Ⅱ" : "Ⅲ"}`,
  ).replace(
    recognizedRomanPattern,
    (_match, prefix: string, token: string) => {
      const normalized = token.normalize("NFKC");
      return `${prefix}${romanNumerals[normalized] ?? token}`;
    },
  );
  const lexiconResult = correctCourseNameFromLexicon(correctedRomanNumeral, context);
  return {
    courseName: lexiconResult.courseName,
    romanNumeralCorrected: correctedRomanNumeral !== value,
    lexiconCorrected: lexiconResult.corrected,
  };
}


function normalizedAcademicTerm(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/[‐‑‒–—―]/gu, "-")
    .replace(/\s+/gu, "");
}


function isAcademicTerm(value: string | undefined): value is string {
  return value !== undefined && academicTermPattern.test(normalizedAcademicTerm(value));
}


function parseCredits(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const normalized = value.normalize("NFKC").replace(/\s+/gu, "");
  const match = normalized.match(/^[^\d.]{0,1}(\d+(?:\.\d+)?)[^\d.]{0,1}$/u);
  if (!match) return undefined;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 30 ? parsed : undefined;
}


function confidenceFor(words: readonly PositionedWord[]): ImportConfidence {
  const minimum = Math.min(...words.map((word) => word.confidence));
  return minimum >= 75 ? "MEDIUM" : "LOW";
}


function fieldsForWords(
  words: readonly PositionedWord[],
  columns: readonly Readonly<SafeColumn>[],
): Map<SafeField, PositionedWord[]> {
  const byField = new Map<SafeField, PositionedWord[]>();
  for (const word of words) {
    const column = columns.find(
      (candidate) => word.centerX > candidate.left && word.centerX < candidate.right,
    );
    if (!column) continue;
    const items = byField.get(column.field) ?? [];
    items.push(word);
    byField.set(column.field, items);
  }
  return byField;
}


function appendProjectedCandidate(
  byField: Map<SafeField, PositionedWord[]>,
  source: CourseImportSource,
  reference: { fileIndex: number; imageIndex: number; rowIndex: number },
  candidates: Record<string, unknown>[],
  warnings: LocalImportWarning[],
  requireCompleteStructure = false,
): boolean {
  const rawCourseName = assembleSafeWords(byField.get("courseName") ?? []);
  if (!rawCourseName) return false;
  const creditText = assembleSafeWords(byField.get("credits") ?? []);
  const parsedCredits = parseCredits(creditText);
  const academicTerm = assembleSafeWords(byField.get("academicTerm") ?? []);
  const normalizedCourseName = normalizeOcrCourseName(rawCourseName, {
    credits: parsedCredits,
    academicTerm,
  });
  const courseName = normalizedCourseName.courseName;
  const confirmedMetadata = getConfirmedCourseMetadata(courseName);
  const confirmedCredits = confirmedMetadata?.credits ?? parsedCredits;
  if (
    requireCompleteStructure &&
    (confirmedCredits === undefined || !isAcademicTerm(academicTerm))
  ) {
    return false;
  }
  const safeWords = [...byField.values()].flat();
  const confidence = confidenceFor(safeWords);

  warnings.push({
    code: "OCR_CONFIRMATION_REQUIRED",
    message: "截图识别内容需要逐项确认",
    sourceReference: reference,
  });
  if (normalizedCourseName.romanNumeralCorrected) {
    warnings.push({
      code: "OCR_ROMAN_NUMERAL_UNCERTAIN",
      message: "课程名中的罗马数字已自动规范化，请核对序号",
      sourceReference: reference,
    });
  }
  if (normalizedCourseName.lexiconCorrected) {
    warnings.push({
      code: "OCR_COURSE_NAME_CORRECTED",
      message: "课程名称已根据公开培养方案词表纠正，请在最终确认时核对",
      sourceReference: reference,
    });
  }
  if (
    confirmedMetadata &&
    (
      confirmedMetadata.credits !== undefined ||
      confirmedMetadata.courseSystem !== undefined
    )
  ) {
    warnings.push({
      code: "OCR_CONFIRMED_METADATA_APPLIED",
      message: "已按学校确认的课程信息补全学分或课程体系，请在最终确认时核对",
      sourceReference: reference,
    });
  }
  if (confidence === "LOW") {
    warnings.push({
      code: "OCR_UNCERTAIN_CONTENT",
      message: "部分课程字段识别不清晰",
      sourceReference: reference,
    });
  }
  if (creditText && confirmedCredits === undefined) {
    warnings.push({
      code: "OCR_CREDITS_UNCERTAIN",
      message: "学分无法可靠识别，未自动填写",
      sourceReference: reference,
    });
  }

  candidates.push({
    source,
    courseName,
    credits: confirmedCredits,
    academicTerm,
    courseAttribute: assembleSafeWords(byField.get("courseAttribute") ?? []),
    courseSystem: confirmedMetadata?.courseSystem ?? normalizeOcrCourseSystem(
      assembleSafeWords(byField.get("courseSystem") ?? []),
    ),
    confidence,
    needsConfirmation: true,
    sourceReferences: [reference],
  });
  return true;
}


function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}


function continuationAnchors(
  lines: readonly WordLine[],
  layout: TrustedOcrLayout,
): ContinuationAlignment | undefined {
  const referenceSpan = layout.academicTermX - layout.sequenceX;
  if (!Number.isFinite(referenceSpan) || referenceSpan <= 0) return undefined;

  const anchors = lines.flatMap((line, lineIndex): ContinuationAnchor[] => {
    const termWords = line.words.filter((word) => isAcademicTerm(word.text));
    if (termWords.length !== 1) return [];
    const academicTerm = termWords[0];
    const sequenceWords = line.words
      .filter((word) => /^\d{1,3}$/u.test(word.text.normalize("NFKC")))
      .filter((word) => word.centerX < academicTerm.centerX)
      .sort((left, right) => left.centerX - right.centerX);
    const sequence = sequenceWords[0];
    if (!sequence) return [];
    const scale = (academicTerm.centerX - sequence.centerX) / referenceSpan;
    return [{
      lineIndex,
      line,
      sequence,
      sequenceValue: Number(sequence.text.normalize("NFKC")),
      academicTerm,
      scale,
      offset: sequence.centerX - layout.sequenceX * scale,
    }];
  });

  if (anchors.length < 2) return undefined;
  if (
    anchors.some((anchor, index) =>
      index > 0 && anchor.sequenceValue <= anchors[index - 1].sequenceValue,
    )
  ) {
    return undefined;
  }
  const scale = median(anchors.map((anchor) => anchor.scale));
  const offset = median(anchors.map((anchor) => anchor.offset));
  if (scale < 0.75 || scale > 1.35) return undefined;
  if (anchors.some((anchor) => Math.abs(anchor.scale - scale) > 0.06)) {
    return undefined;
  }
  const offsetTolerance = Math.max(18, referenceSpan * scale * 0.035);
  if (anchors.some((anchor) => Math.abs(anchor.offset - offset) > offsetTolerance)) {
    return undefined;
  }
  return { scale, offset };
}


function alignedRowAnchors(
  lines: readonly WordLine[],
  layout: TrustedOcrLayout,
  scale: number,
  offset: number,
): ContinuationAnchor[] | undefined {
  const words = lines.flatMap((line) => line.words);
  const terms = words
    .filter((word) => isAcademicTerm(word.text))
    .sort((left, right) => left.centerY - right.centerY);
  if (terms.length < 1) return undefined;
  const expectedSequenceX = layout.sequenceX * scale + offset;
  const sequenceTolerance = Math.max(
    18,
    (layout.academicTermX - layout.sequenceX) * scale * 0.04,
  );
  const anchors: ContinuationAnchor[] = [];

  for (let index = 0; index < terms.length; index += 1) {
    const term = terms[index];
    const previous = terms[index - 1];
    const next = terms[index + 1];
    const top = previous
      ? (previous.centerY + term.centerY) / 2
      : term.centerY - ((next?.centerY ?? term.centerY + 40) - term.centerY) / 2;
    const bottom = next
      ? (term.centerY + next.centerY) / 2
      : term.centerY + (term.centerY - (previous?.centerY ?? term.centerY - 40)) / 2;
    const sequence = words
      .filter((word) => /^\d{1,3}$/u.test(word.text.normalize("NFKC")))
      .filter((word) => word.centerY >= top - 4 && word.centerY < bottom + 4)
      .filter((word) => Math.abs(word.centerX - expectedSequenceX) <= sequenceTolerance)
      .sort(
        (left, right) =>
          Math.abs(left.centerX - expectedSequenceX) * 2 +
          Math.abs(left.centerY - term.centerY) -
          (Math.abs(right.centerX - expectedSequenceX) * 2 +
            Math.abs(right.centerY - term.centerY)),
      )[0];
    if (!sequence) return undefined;
    const lineIndex = lines.findIndex((line) => line.words.includes(term));
    if (lineIndex < 0) return undefined;
    anchors.push({
      lineIndex,
      line: lines[lineIndex],
      sequence,
      sequenceValue: Number(sequence.text.normalize("NFKC")),
      academicTerm: term,
      scale: (term.centerX - sequence.centerX) /
        (layout.academicTermX - layout.sequenceX),
      offset: sequence.centerX - layout.sequenceX * scale,
    });
  }

  if (
    anchors.length < 1 ||
    anchors.some((anchor, index) =>
      index > 0 && anchor.sequenceValue <= anchors[index - 1].sequenceValue,
    )
  ) {
    return undefined;
  }
  return anchors;
}


function transformedColumns(
  layout: TrustedOcrLayout,
  scale: number,
  offset: number,
): readonly SafeColumn[] {
  return layout.columns.map((column) => ({
    field: column.field,
    left: Number.isFinite(column.left) ? column.left * scale + offset : column.left,
    right: Number.isFinite(column.right) ? column.right * scale + offset : column.right,
  }));
}


function continuationResult(
  lines: readonly WordLine[],
  layout: TrustedOcrLayout,
  source: CourseImportSource,
  fileIndex: number,
  imageIndex: number,
): AlignedRowsProjection | undefined {
  const alignment = continuationAnchors(lines, layout);
  if (!alignment) return undefined;
  return alignedRowsResult(
    lines,
    layout,
    alignment.scale,
    alignment.offset,
    source,
    fileIndex,
    imageIndex,
    true,
  );
}


function alignedRowBounds(
  anchors: readonly ContinuationAnchor[],
  index: number,
): { top: number; bottom: number } {
  const anchor = anchors[index];
  const previous = anchors[index - 1];
  const next = anchors[index + 1];
  return {
    top: previous
      ? (previous.line.centerY + anchor.line.centerY) / 2
      : anchor.line.centerY -
        ((next?.line.centerY ?? anchor.line.centerY + 40) - anchor.line.centerY) / 2,
    bottom: next
      ? (anchor.line.centerY + next.line.centerY) / 2
      : anchor.line.centerY +
        (anchor.line.centerY - (previous?.line.centerY ?? anchor.line.centerY - 40)) / 2,
  };
}


function recoveryRegion(
  column: Readonly<SafeColumn>,
  field: OcrRecoveryRegion["field"],
  top: number,
  bottom: number,
  rowIndex: number,
): OcrRecoveryRegion {
  const horizontalMargin = field === "courseName"
    ? Math.min(28, (column.right - column.left) * 0.2)
    : 2;
  const left = Math.max(0, Math.floor(column.left - horizontalMargin));
  const right = Math.max(left + 1, Math.ceil(column.right + horizontalMargin));
  const safeTop = Math.max(0, Math.floor(top - 5));
  const safeBottom = Math.max(safeTop + 1, Math.ceil(bottom + 5));
  return {
    field,
    left,
    top: safeTop,
    width: right - left,
    height: safeBottom - safeTop,
    rowIndex,
  };
}


function alignedRowsResult(
  lines: readonly WordLine[],
  layout: TrustedOcrLayout,
  scale: number,
  offset: number,
  source: CourseImportSource,
  fileIndex: number,
  imageIndex: number,
  continuation: boolean,
): AlignedRowsProjection | undefined {
  const anchors = alignedRowAnchors(lines, layout, scale, offset);
  if (!anchors) return undefined;
  const columns = transformedColumns(layout, scale, offset);
  const candidates: Record<string, unknown>[] = [];
  const warnings: LocalImportWarning[] = [];
  let skippedRows = 0;

  for (let index = 0; index < anchors.length; index += 1) {
    const anchor = anchors[index];
    const { top, bottom } = alignedRowBounds(anchors, index);
    const rowWords = lines
      .flatMap((line) => line.words)
      .filter((word) => word.centerY >= top && word.centerY < bottom);
    const byField = fieldsForWords(rowWords, columns);
    const projectedTerm = assembleSafeWords(byField.get("academicTerm") ?? []);
    const termMatches =
      isAcademicTerm(projectedTerm) &&
      normalizedAcademicTerm(projectedTerm) ===
        normalizedAcademicTerm(anchor.academicTerm.text);
    const accepted = termMatches && appendProjectedCandidate(
      byField,
      source,
      { fileIndex, imageIndex, rowIndex: anchor.lineIndex + 1 },
      candidates,
      warnings,
      true,
    );
    if (!accepted) {
      skippedRows += 1;
      warnings.push({
        code: continuation ? "OCR_CONTINUATION_ROW_SKIPPED" : "OCR_ROW_SKIPPED",
        message: continuation
          ? `第 ${imageIndex + 1} 张截图中的序号 ${anchor.sequenceValue} 无法可靠识别，未自动导入`
          : `截图中的序号 ${anchor.sequenceValue} 无法可靠识别，未自动导入`,
        sourceReference: { fileIndex, imageIndex, rowIndex: anchor.lineIndex + 1 },
      });
    }
  }

  const minimumCandidates = continuation ? 2 : 1;
  if (candidates.length < minimumCandidates || skippedRows / anchors.length > 0.25) {
    return undefined;
  }
  const result = projectSafeResult({ candidates, warnings, sourceCount: 1 });
  const courseNameColumn = columns.find((column) => column.field === "courseName");
  const recoveryRegions = courseNameColumn
    ? anchors.flatMap((anchor, index): OcrRecoveryRegion[] => {
      const rowIndex = anchor.lineIndex + 1;
      const candidate = result.candidates.find((item) =>
        item.sourceReferences.some((reference) =>
          reference.fileIndex === fileIndex &&
          reference.imageIndex === imageIndex &&
          reference.rowIndex === rowIndex,
        ),
      );
      if (candidate) return [];
      const { top, bottom } = alignedRowBounds(anchors, index);
      return [recoveryRegion(
        courseNameColumn,
        "courseName",
        top,
        bottom,
        rowIndex,
      )];
    })
    : [];
  const sequenceColumn: SafeColumn = {
    field: "courseName",
    left: layout.sequenceX * scale + offset - 24,
    right: layout.sequenceX * scale + offset + 24,
  };
  const missingAnchorRegions = anchors.flatMap(
    (anchor, index): OcrRecoveryRegion[] => {
      const next = anchors[index + 1];
      if (!next) return [];
      const sequenceGap = next.sequenceValue - anchor.sequenceValue;
      if (sequenceGap <= 1 || sequenceGap > 4) return [];
      const rowStep = (next.line.centerY - anchor.line.centerY) / sequenceGap;
      if (rowStep < 20 || rowStep > 80) return [];

      const missingRegions: OcrRecoveryRegion[] = [];
      for (let offsetIndex = 1; offsetIndex < sequenceGap; offsetIndex += 1) {
        const centerY = anchor.line.centerY + rowStep * offsetIndex;
        const top = centerY - rowStep / 2;
        const bottom = centerY + rowStep / 2;
        const rowIndex = anchor.lineIndex + offsetIndex + 1;
        const recoveryColumns: ReadonlyArray<readonly [
          OcrRecoveryRegion["field"],
          Readonly<SafeColumn> | undefined,
        ]> = [
          ["sequence", sequenceColumn],
          ["courseName", courseNameColumn],
          ["credits", columns.find((column) => column.field === "credits")],
          ["academicTerm", columns.find((column) => column.field === "academicTerm")],
        ];
        for (const [field, column] of recoveryColumns) {
          if (column) {
            missingRegions.push(recoveryRegion(column, field, top, bottom, rowIndex));
          }
        }
      }
      return missingRegions;
    },
  );
  return {
    result,
    recoveryRegions: Object.freeze([
      ...recoveryRegions,
      ...missingAnchorRegions,
    ]),
  };
}


function unreadableSequenceRowRecoveryRegions(
  lines: readonly WordLine[],
  layout: TrustedOcrLayout,
  result: Readonly<LocalImportResult>,
  fileIndex: number,
  imageIndex: number,
): readonly OcrRecoveryRegion[] {
  // A row number can survive OCR even when all importable cells on that row do not.
  const words = lines.flatMap((line) => line.words);
  const sequenceTolerance = Math.max(
    18,
    (layout.academicTermX - layout.sequenceX) * 0.04,
  );
  const sequenceWords = words
    .filter((word) => /^\d{1,3}$/u.test(word.text.normalize("NFKC")))
    .filter((word) => Math.abs(word.centerX - layout.sequenceX) <= sequenceTolerance)
    .map((word) => ({
      word,
      value: Number(word.text.normalize("NFKC")),
    }))
    .sort((left, right) => left.word.centerY - right.word.centerY);
  return sequenceWords.flatMap(({ word }, index): OcrRecoveryRegion[] => {
    const lineIndex = lines.findIndex((line) => line.words.includes(word));
    if (lineIndex < 0) return [];
    const rowIndex = lineIndex + 1;
    const alreadyImported = result.candidates.some((candidate) =>
      candidate.sourceReferences.some((reference) =>
        reference.fileIndex === fileIndex &&
        reference.imageIndex === imageIndex &&
        reference.rowIndex === rowIndex,
      ),
    );
    if (alreadyImported) return [];
    const previous = sequenceWords[index - 1]?.word;
    const next = sequenceWords[index + 1]?.word;
    const top = previous
      ? (previous.centerY + word.centerY) / 2
      : word.centerY - ((next?.centerY ?? word.centerY + 40) - word.centerY) / 2;
    const bottom = next
      ? (word.centerY + next.centerY) / 2
      : word.centerY + (word.centerY - (previous?.centerY ?? word.centerY - 40)) / 2;
    const recoveryColumns: ReadonlyArray<readonly [
      OcrRecoveryRegion["field"],
      Readonly<SafeColumn> | undefined,
    ]> = [
      ["courseName", layout.columns.find((column) => column.field === "courseName")],
      ["credits", layout.columns.find((column) => column.field === "credits")],
      ["academicTerm", layout.columns.find((column) => column.field === "academicTerm")],
    ];
    return recoveryColumns.flatMap(([field, column]) => {
      if (!column) return [];
      return [recoveryRegion(column, field, top, bottom, rowIndex)];
    });
  });
}


function hasSequenceRowRecovery(
  regions: readonly OcrRecoveryRegion[],
): boolean {
  return regions.some((region) => region.field === "courseName");
}


function projectionWithSequenceRowRecovery(
  result: Readonly<LocalImportResult>,
  lines: readonly WordLine[],
  layout: TrustedOcrLayout,
  fileIndex: number,
  imageIndex: number,
): OcrBatchProjection {
  const recoveryRegions = unreadableSequenceRowRecoveryRegions(
    lines,
    layout,
    result,
    fileIndex,
    imageIndex,
  );
  return {
    result,
    nextLayout: layout,
    recoveryRegions: hasSequenceRowRecovery(recoveryRegions)
      ? recoveryRegions
      : undefined,
  };
}


function rejectedResult(
  code: "OCR_COURSE_HEADERS_NOT_FOUND" | "OCR_CONTINUATION_ALIGNMENT_FAILED",
  message: string,
  fileIndex: number,
  imageIndex: number,
): Readonly<LocalImportResult> {
  return projectSafeResult({
    candidates: [],
    warnings: [{
      code,
      message,
      sourceReference: { fileIndex, imageIndex },
    }],
    sourceCount: 1,
  });
}


export function projectOcrWordBatch(
  words: readonly OcrWordBox[],
  source: CourseImportSource,
  fileIndex = 0,
  imageIndex = 0,
  previousLayout?: TrustedOcrLayout,
): OcrBatchProjection {
  const lines = groupIntoLines(words);
  const header = trustedHeader(lines);
  if (!header) {
    if (!previousLayout) {
      return {
        result: rejectedResult(
          "OCR_COURSE_HEADERS_NOT_FOUND",
          "未识别到完整可信的课程表头；批量导入时请将含完整表头的截图放在第一张",
          fileIndex,
          imageIndex,
        ),
      };
    }
    const projected = continuationResult(
      lines,
      previousLayout,
      source,
      fileIndex,
      imageIndex,
    );
    return {
      result: projected?.result ?? rejectedResult(
          "OCR_CONTINUATION_ALIGNMENT_FAILED",
          "该续页无法与首张表格可靠对齐，请重新截图或单独导入含表头的页面",
          fileIndex,
          imageIndex,
        ),
      nextLayout: previousLayout,
      recoveryRegions: projected?.recoveryRegions,
    };
  }

  const layout = layoutFromHeader(header);
  const aligned = alignedRowsResult(
    lines,
    layout,
    1,
    0,
    source,
    fileIndex,
    imageIndex,
    false,
  );
  if (aligned) {
    return {
      result: aligned.result,
      nextLayout: layout,
      recoveryRegions: aligned.recoveryRegions,
    };
  }
  const candidates: Record<string, unknown>[] = [];
  const warnings: LocalImportWarning[] = [];
  lines.slice(header.index + 1).forEach((line, relativeIndex) => {
    appendProjectedCandidate(
      fieldsForWords(line.words, layout.columns),
      source,
      {
        fileIndex,
        imageIndex,
        rowIndex: header.index + relativeIndex + 2,
      },
      candidates,
      warnings,
    );
  });
  return projectionWithSequenceRowRecovery(
    projectSafeResult({ candidates, warnings, sourceCount: 1 }),
    lines,
    layout,
    fileIndex,
    imageIndex,
  );
}


export function projectOcrWords(
  words: readonly OcrWordBox[],
  source: CourseImportSource,
  fileIndex = 0,
  imageIndex = 0,
) {
  return projectOcrWordBatch(words, source, fileIndex, imageIndex).result;
}
