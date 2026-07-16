import * as XLSX from "xlsx";
import { describe, expect, test } from "vitest";

import { parseCourseWorkbook } from "./spreadsheet";


function workbook(rows: unknown[][], type: "xlsx" | "xls" = "xlsx"): ArrayBuffer {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "课程");
  return XLSX.write(book, { bookType: type, type: "array" }) as ArrayBuffer;
}


describe("local course spreadsheet parsing", () => {
  test("finds NJAU headers and ignores course codes and excluded fields", () => {
    const data = workbook([
      ["个人课程记录"],
      ["课程代码", "课程名称", "学分", "学年学期", "课程属性", "课程体系", "成绩", "考试性质"],
      [101, "普通生态学 I", 2, "2025-2026-2", "必修", "专业核心课", "SECRET_VALUE", "正常考试"],
    ]);

    const result = parseCourseWorkbook(data, "COMPLETED", 2);

    expect(result.candidates).toEqual([
      expect.objectContaining({
        source: "COMPLETED",
        courseName: "普通生态学 I",
        credits: 2,
        academicTerm: "2025-2026-2",
        courseAttribute: "必修",
        courseSystem: "专业核心课",
        needsConfirmation: false,
        sourceReferences: [{ fileIndex: 2, rowIndex: 3 }],
      }),
    ]);
    expect(result.candidates[0]?.courseCode).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain("101");
    expect(JSON.stringify(result)).not.toContain("SECRET_VALUE");
    expect(JSON.stringify(result)).not.toContain("正常考试");
  });

  test("keeps current selections distinct and parses legacy XLS", () => {
    const result = parseCourseWorkbook(
      workbook([["课程名称", "学分"], ["环境规划", "1.5"]], "xls"),
      "CURRENT_SELECTION",
    );

    expect(result.candidates[0]).toEqual(
      expect.objectContaining({ source: "CURRENT_SELECTION", credits: 1.5 }),
    );
  });

  test("marks rows for confirmation when safe headers are missing", () => {
    const result = parseCourseWorkbook(
      workbook([["课程名称"], ["环境规划"]]),
      "CURRENT_SELECTION",
    );

    expect(result.candidates[0]).toEqual(
      expect.objectContaining({
        courseName: "环境规划",
        confidence: "MEDIUM",
        needsConfirmation: true,
      }),
    );
    expect(result.warnings.map((warning) => warning.code)).toContain(
      "MISSING_SAFE_HEADER",
    );
  });

  test("treats whitespace-only safe cells as missing values", () => {
    const result = parseCourseWorkbook(
      workbook([
        ["课程名称", "学分", "学年学期", "课程属性", "课程体系"],
        ["环境规划", 2, "   ", "\t", " "],
      ]),
      "CURRENT_SELECTION",
    );

    expect(result.candidates[0]).toEqual(
      expect.objectContaining({ confidence: "MEDIUM", needsConfirmation: true }),
    );
    expect(result.warnings.map((warning) => warning.code)).toContain(
      "MISSING_SAFE_VALUE",
    );
  });

  test("warns instead of guessing when headers are absent or too late", () => {
    const absent = parseCourseWorkbook(workbook([["说明", "内容"]]), "COMPLETED");
    const late = parseCourseWorkbook(
      workbook([...Array.from({ length: 10 }, () => []), ["课程名称", "学分"], ["生态工程", 2]]),
      "COMPLETED",
    );

    expect(absent.candidates).toEqual([]);
    expect(absent.warnings[0]?.code).toBe("COURSE_HEADERS_NOT_FOUND");
    expect(late.candidates).toEqual([]);
    expect(late.warnings[0]?.code).toBe("COURSE_HEADERS_NOT_FOUND");
  });

  test("reports missing names and invalid optional values without inventing data", () => {
    const result = parseCourseWorkbook(
      workbook([["课程名称", "学分", "学年学期"], [null, 2, "2025-2026-1"], ["植物学", "not-a-number", null]]),
      "COMPLETED",
    );

    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]).toEqual(
      expect.objectContaining({
        courseName: "植物学",
        credits: undefined,
        needsConfirmation: true,
        confidence: "MEDIUM",
      }),
    );
    expect(result.warnings.map((warning) => warning.code)).toEqual(
      expect.arrayContaining(["MISSING_COURSE_NAME", "INVALID_CREDITS"]),
    );
  });

  test("does not use a formula cell as imported course data", () => {
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([["课程名称", "学分"], ["土壤学", null]]);
    sheet.B2 = { t: "n", f: "1+1", v: 2 };
    XLSX.utils.book_append_sheet(book, sheet, "课程");
    const data = XLSX.write(book, { bookType: "xlsx", type: "array" }) as ArrayBuffer;

    const result = parseCourseWorkbook(data, "COMPLETED");

    expect(result.candidates[0]?.credits).toBeUndefined();
    expect(result.warnings.map((warning) => warning.code)).toContain(
      "FORMULA_CELL_IGNORED",
    );
  });

  test("does not use an array-formula spill value as imported credits", () => {
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([
      ["课程名称", "学分", "成绩"],
      ["普通生态学", null, 3.8],
      ["环境规划", null, 4],
    ]);
    XLSX.utils.sheet_set_array_formula(sheet, "B2:B3", "C2:C3", true);
    sheet.B2.v = 3.8;
    sheet.B3.v = 4;
    XLSX.utils.book_append_sheet(book, sheet, "课程");
    const data = XLSX.write(book, { bookType: "xlsx", type: "array" }) as ArrayBuffer;

    const result = parseCourseWorkbook(data, "COMPLETED");

    expect(result.candidates.map((candidate) => candidate.credits)).toEqual([
      undefined,
      undefined,
    ]);
    expect(JSON.stringify(result)).not.toContain("3.8");
    expect(result.warnings.map((warning) => warning.code)).toContain(
      "FORMULA_CELL_IGNORED",
    );
  });
});
