import * as XLSX from "xlsx";

import type { CourseImportSource, LocalImportWarning } from "./contracts";
import { projectSafeResult } from "./privacy";


type Field = "courseName" | "courseCode" | "credits" | "academicTerm" | "courseAttribute" | "courseSystem";

const aliases: Record<Field, ReadonlySet<string>> = {
  courseName: new Set(["课程名称", "课程名"]),
  courseCode: new Set(["课程代码", "课程编码", "课号"]),
  credits: new Set(["学分"]),
  academicTerm: new Set(["学年学期", "开课学期", "学期"]),
  courseAttribute: new Set(["课程属性", "课程性质"]),
  courseSystem: new Set(["课程体系", "课程类别"]),
};

const requiredAnalysisFields: readonly Field[] = [
  "credits",
  "academicTerm",
  "courseAttribute",
  "courseSystem",
];

const fieldLabels: Record<Field, string> = {
  courseName: "课程名称",
  courseCode: "课程代码",
  credits: "学分",
  academicTerm: "学期",
  courseAttribute: "课程属性",
  courseSystem: "课程体系",
};


function text(value: unknown): string | undefined {
  if (typeof value === "string") return value.trim() || undefined;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}


function headerText(value: unknown): string | undefined {
  return text(value)?.replace(/\s+/g, "");
}


function cell(sheet: XLSX.WorkSheet, row: number, column: number): XLSX.CellObject | undefined {
  return sheet[XLSX.utils.encode_cell({ r: row, c: column })] as XLSX.CellObject | undefined;
}


function findColumns(sheet: XLSX.WorkSheet, range: XLSX.Range): { row: number; columns: Partial<Record<Field, number>> } | undefined {
  const finalHeaderRow = Math.min(range.e.r, 9);
  for (let row = range.s.r; row <= finalHeaderRow; row += 1) {
    const columns: Partial<Record<Field, number>> = {};
    for (let column = range.s.c; column <= range.e.c; column += 1) {
      const header = headerText(cell(sheet, row, column)?.v);
      if (!header) continue;
      for (const [field, names] of Object.entries(aliases) as [Field, ReadonlySet<string>][]) {
        if (names.has(header) && columns[field] === undefined) columns[field] = column;
      }
    }
    if (columns.courseName !== undefined) return { row, columns };
  }
  return undefined;
}


function valueAt(sheet: XLSX.WorkSheet, row: number, column: number | undefined): { value?: unknown; formula: boolean } {
  if (column === undefined) return { formula: false };
  const item = cell(sheet, row, column);
  if (!item) return { formula: false };
  if (item.f || item.F) return { formula: true };
  return { value: item.v, formula: false };
}


function credits(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return undefined;
}


export function parseCourseWorkbook(
  data: ArrayBuffer,
  source: CourseImportSource,
  fileIndex = 0,
) {
  const book = XLSX.read(data, { type: "array", cellFormula: true, cellHTML: false });
  const candidates: Record<string, unknown>[] = [];
  const warnings: LocalImportWarning[] = [];
  let recognizedSheet = false;

  for (const sheetName of book.SheetNames) {
    const sheet = book.Sheets[sheetName];
    if (!sheet?.["!ref"]) continue;
    const range = XLSX.utils.decode_range(sheet["!ref"]);
    const header = findColumns(sheet, range);
    if (!header) continue;
    recognizedSheet = true;
    const missingHeaders = requiredAnalysisFields.filter(
      (field) => header.columns[field] === undefined,
    );
    for (const field of missingHeaders) {
      warnings.push({
        code: "MISSING_SAFE_HEADER",
        message: `${fieldLabels[field]}表头缺失，相关课程需人工确认`,
        sourceReference: { fileIndex, rowIndex: header.row + 1 },
      });
    }

    for (let row = header.row + 1; row <= range.e.r; row += 1) {
      const reference = { fileIndex, rowIndex: row + 1 };
      const nameCell = valueAt(sheet, row, header.columns.courseName);
      const name = nameCell.formula ? undefined : text(nameCell.value);
      const rowHasContent = Object.values(header.columns).some((column) => cell(sheet, row, column)?.v != null);
      if (!rowHasContent) continue;
      if (!name) {
        warnings.push({ code: "MISSING_COURSE_NAME", message: "课程名称缺失，已跳过该行", sourceReference: reference });
        continue;
      }

      const creditCell = valueAt(sheet, row, header.columns.credits);
      const parsedCredits = creditCell.formula ? undefined : credits(creditCell.value);
      let needsConfirmation = missingHeaders.length > 0;
      if (creditCell.formula) {
        needsConfirmation = true;
        warnings.push({ code: "FORMULA_CELL_IGNORED", message: "公式单元格未作为课程数据读取", sourceReference: reference });
      } else if (header.columns.credits !== undefined && creditCell.value == null) {
        needsConfirmation = true;
        warnings.push({ code: "MISSING_SAFE_VALUE", message: "学分缺失，需人工确认", sourceReference: reference });
      } else if (creditCell.value != null && parsedCredits === undefined) {
        needsConfirmation = true;
        warnings.push({ code: "INVALID_CREDITS", message: "学分无法确认", sourceReference: reference });
      }

      const safeText = (field: Field) => {
        const item = valueAt(sheet, row, header.columns[field]);
        if (item.formula) {
          needsConfirmation = true;
          warnings.push({ code: "FORMULA_CELL_IGNORED", message: "公式单元格未作为课程数据读取", sourceReference: reference });
          return undefined;
        }
        const safeValue = text(item.value);
        if (
          field !== "courseCode" &&
          header.columns[field] !== undefined &&
          safeValue === undefined
        ) {
          needsConfirmation = true;
          warnings.push({
            code: "MISSING_SAFE_VALUE",
            message: `${fieldLabels[field]}缺失，需人工确认`,
            sourceReference: reference,
          });
        }
        return safeValue;
      };

      candidates.push({
        source,
        courseName: name,
        courseCode: safeText("courseCode"),
        credits: parsedCredits,
        academicTerm: safeText("academicTerm"),
        courseAttribute: safeText("courseAttribute"),
        courseSystem: safeText("courseSystem"),
        confidence: needsConfirmation ? "MEDIUM" : "HIGH",
        needsConfirmation,
        sourceReferences: [reference],
      });
    }
  }

  if (!recognizedSheet) {
    warnings.push({ code: "COURSE_HEADERS_NOT_FOUND", message: "前十行中未找到课程名称表头" });
  }
  return projectSafeResult({ candidates, warnings, sourceCount: 1 });
}
