import { describe, expect, test } from "vitest";

import { projectOcrWords, type OcrWordBox } from "./ocr";


function word(
  text: string,
  centerX: number,
  centerY: number,
  confidence = 95,
  width = Math.max(18, text.length * 12),
): OcrWordBox {
  return {
    text,
    confidence,
    bbox: {
      x0: centerX - width / 2,
      y0: centerY - 10,
      x1: centerX + width / 2,
      y1: centerY + 10,
    },
  };
}


describe("browser-local OCR row projection", () => {
  test("ignores course-code columns in transcript screenshots", () => {
    const result = projectOcrWords(
      [
        word("序号", 40, 20),
        word("课程代码", 115, 20),
        word("课程名称", 230, 20),
        word("成绩", 370, 20),
        word("学分", 450, 20),
        word("学年学期", 570, 20),
        word("课程属性", 710, 20),
        word("课程体系", 850, 20),
        word("考试性质", 990, 20),
        word("1", 40, 70),
        word("ECO-101", 115, 70),
        word("普通生态学", 230, 70),
        word("90", 370, 70),
        word("2", 450, 70),
        word("2025-2026-2", 570, 70),
        word("必修", 710, 70),
        word("专业核心课", 850, 70),
        word("正常考试", 990, 70),
      ],
      "COMPLETED",
    );

    expect(result.candidates[0]).toEqual(
      expect.objectContaining({
        courseName: "普通生态学",
        credits: 2,
        academicTerm: "2025-2026-2",
        courseAttribute: "必修",
        courseSystem: "专业核心课",
      }),
    );
    expect(result.candidates[0]?.courseCode).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain("ECO-101");
  });

  test("keeps a normally spaced Roman numeral in a legitimate course name", () => {
    const result = projectOcrWords(
      [
        word("序号", 40, 20),
        word("课程名称", 230, 20),
        word("成绩", 370, 20),
        word("学分", 450, 20),
        word("学年学期", 570, 20),
        word("课程属性", 710, 20),
        word("课程体系", 850, 20),
        word("考试性质", 990, 20),
        word("1", 40, 70),
        word("普通生态学", 200, 70),
        word("I", 250, 70),
        word("90", 370, 70),
        word("2", 450, 70),
        word("2025-2026-2", 570, 70),
        word("必修", 710, 70),
        word("专业核心课", 850, 70),
        word("正常考试", 990, 70),
      ],
      "COMPLETED",
    );

    expect(result.candidates[0]).toEqual(
      expect.objectContaining({ courseName: "普通生态学 I" }),
    );
  });

  test("assembles only approved columns and drops anonymous column values", () => {
    const words = [
      word("序号", 40, 20),
      word("课程名称", 180, 20),
      word("成绩", 340, 20),
      word("学分", 430, 20),
      word("学年学期", 560, 20),
      word("课程属性", 720, 20),
      word("课程体系", 880, 20),
      word("考试性质", 1020, 20),
      word("1", 40, 70),
      word("普通生态学 I", 180, 70),
      word("SECRET_VALUE", 340, 70),
      word("2", 430, 70),
      word("2025-2026-2", 560, 70),
      word("必修", 720, 70),
      word("专业核心课", 880, 70),
      word("SECRET_KIND", 1020, 70),
    ];

    const result = projectOcrWords(words, "COMPLETED", 3, 1);

    expect(result.candidates).toEqual([
      expect.objectContaining({
        source: "COMPLETED",
        courseName: "普通生态学 I",
        credits: 2,
        academicTerm: "2025-2026-2",
        courseAttribute: "必修",
        courseSystem: "专业核心课",
        confidence: "MEDIUM",
        needsConfirmation: true,
        sourceReferences: [{ fileIndex: 3, imageIndex: 1, rowIndex: 2 }],
      }),
    ]);
    expect(JSON.stringify(result)).not.toContain("SECRET_VALUE");
    expect(JSON.stringify(result)).not.toContain("SECRET_KIND");
    expect(result.warnings.map((warning) => warning.code)).toContain(
      "OCR_CONFIRMATION_REQUIRED",
    );
  });

  test("rejects partial headers before excluded values can enter safe state", () => {
    const result = projectOcrWords(
      [
        word("课程名称", 180, 20),
        word("课程属性", 430, 20),
        word("普通生态学", 180, 70),
        word("95", 300, 70),
        word("必修", 430, 70),
      ],
      "COMPLETED",
    );

    expect(result.candidates).toEqual([]);
    expect(JSON.stringify(result)).not.toContain("95");
    expect(result.warnings[0]?.code).toBe("OCR_COURSE_HEADERS_NOT_FOUND");
  });

  test("rejects a table when the performance-column boundary is missing", () => {
    const result = projectOcrWords(
      [
        word("序号", 40, 20),
        word("课程名称", 180, 20),
        word("学分", 430, 20),
        word("学年学期", 560, 20),
        word("课程属性", 720, 20),
        word("课程体系", 880, 20),
        word("考试性质", 1020, 20),
        word("1", 40, 70),
        word("普通生态学", 180, 70),
        word("3.8", 395, 70, 95, 36),
        word("2", 430, 70),
        word("2025-2026-2", 560, 70),
        word("必修", 720, 70),
        word("专业核心课", 880, 70),
        word("正常考试", 1020, 70),
      ],
      "COMPLETED",
    );

    expect(result.candidates).toEqual([]);
    expect(JSON.stringify(result)).not.toContain("3.8");
    expect(result.warnings[0]?.code).toBe("OCR_COURSE_HEADERS_NOT_FOUND");
  });

  test("does not absorb unrecognized columns beside trusted safe headers", () => {
    const result = projectOcrWords(
      [
        word("序号", 40, 20),
        word("课程名称", 180, 20),
        word("成绩", 340, 20),
        word("学分", 430, 20),
        word("学年学期", 560, 20),
        word("课程属性", 720, 20),
        word("课程体系", 880, 20),
        word("考试性质", 1020, 20),
        word("1", 40, 70),
        word("普通生态学", 180, 70),
        word("95", 340, 70),
        word("3.8", 395, 70, 95, 36),
        word("2", 430, 70),
        word("2025-2026-2", 560, 70),
        word("必修", 720, 70),
        word("专业核心课", 880, 70),
        word("1", 940, 70),
        word("正常考试", 1020, 70),
      ],
      "COMPLETED",
    );

    expect(result.candidates[0]).toEqual(
      expect.objectContaining({ credits: 2, courseSystem: "专业核心课" }),
    );
    expect(JSON.stringify(result)).not.toContain("3.8");
  });

  test("recognizes fragmented safe headers and joins nearby course-name words", () => {
    const result = projectOcrWords(
      [
        word("序号", 40, 20),
        word("课程", 140, 20, 96, 44),
        word("名称", 184, 20, 96, 38),
        word("成绩", 300, 20),
        word("学", 390, 20, 96, 18),
        word("分", 410, 20, 96, 18),
        word("学年学期", 520, 20),
        word("课程属性", 650, 20),
        word("课程体系", 780, 20),
        word("考试性质", 920, 20),
        word("1", 40, 70),
        word("植物", 145, 70, 92, 44),
        word("学 II", 187, 70, 92, 38),
        word("A", 300, 70, 92),
        word("2", 400, 70, 92),
      ],
      "CURRENT_SELECTION",
    );

    expect(result.candidates[0]).toEqual(
      expect.objectContaining({
        source: "CURRENT_SELECTION",
        courseName: "植物学 II",
        credits: 2,
        needsConfirmation: true,
      }),
    );
  });

  test("accepts one-character OCR errors only within same-length safe headers", () => {
    const result = projectOcrWords(
      [
        word("序号", 40, 20),
        word("课程名称", 170, 20),
        word("成绩", 320, 20),
        word("学", 405, 20, 92, 18),
        word("份", 425, 20, 92, 18),
        word("学年", 520, 20, 92, 38),
        word("学其", 560, 20, 92, 38),
        word("课程属", 690, 20, 92, 56),
        word("住", 730, 20, 92, 18),
        word("课程体系", 850, 20),
        word("考试性质", 980, 20),
        word("1", 40, 70),
        word("环境规划", 170, 70),
        word("SECRET_VALUE", 320, 70),
        word("2", 415, 70),
        word("2026-2027-1", 540, 70),
        word("选修", 710, 70),
        word("专业选修课", 850, 70),
        word("SECRET_KIND", 980, 70),
      ],
      "CURRENT_SELECTION",
    );

    expect(result.candidates[0]).toEqual(
      expect.objectContaining({
        courseName: "环境规划",
        credits: 2,
        academicTerm: "2026-2027-1",
        courseAttribute: "选修",
        courseSystem: "专业选修课",
      }),
    );
    expect(JSON.stringify(result)).not.toContain("SECRET_VALUE");
    expect(JSON.stringify(result)).not.toContain("SECRET_KIND");
  });

  test("marks uncertain safe content as low confidence without inventing credits", () => {
    const result = projectOcrWords(
      [
        word("序号", 40, 20),
        word("课程名称", 150, 20),
        word("成绩", 300, 20),
        word("学分", 400, 20),
        word("学年学期", 520, 20),
        word("课程属性", 650, 20),
        word("课程体系", 780, 20),
        word("考试性质", 920, 20),
        word("1", 40, 70),
        word("环境规划", 150, 70, 61),
        word("90", 300, 70, 61),
        word("无法确认", 400, 70, 61),
      ],
      "COMPLETED",
    );

    expect(result.candidates[0]).toEqual(
      expect.objectContaining({
        courseName: "环境规划",
        credits: undefined,
        confidence: "LOW",
        needsConfirmation: true,
      }),
    );
    expect(result.warnings.map((warning) => warning.code)).toEqual(
      expect.arrayContaining(["OCR_UNCERTAIN_CONTENT", "OCR_CREDITS_UNCERTAIN"]),
    );
  });

  test("rejects output without a trustworthy safe header row", () => {
    const result = projectOcrWords(
      [word("课程名称", 150, 20), word("普通生态学", 150, 70)],
      "COMPLETED",
    );

    expect(result.candidates).toEqual([]);
    expect(result.warnings[0]?.code).toBe("OCR_COURSE_HEADERS_NOT_FOUND");
  });

  test("rejects headerless continuation images instead of reusing geometry", () => {
    const continuation = projectOcrWords(
      [
        word("1", 140, 20),
        word("普通生态学", 280, 20),
        word("SECRET_TWO", 440, 20),
        word("2", 530, 20),
        word("2025-2026-2", 660, 20),
        word("必修", 820, 20),
        word("专业核心课", 980, 20),
        word("SECRET_KIND", 1120, 20),
        word("2", 140, 70),
        word("环境规划", 280, 70),
        word("SECRET_THREE", 440, 70),
        word("1.5", 530, 70),
        word("2026-2027-1", 660, 70),
        word("选修", 820, 70),
        word("专业选修课", 980, 70),
        word("SECRET_KIND", 1120, 70),
      ],
      "COMPLETED",
      1,
      1,
    );

    expect(continuation.candidates).toEqual([]);
    expect(continuation.warnings[0]?.code).toBe("OCR_COURSE_HEADERS_NOT_FOUND");
    expect(JSON.stringify(continuation)).not.toContain("SECRET_TWO");
    expect(JSON.stringify(continuation)).not.toContain("SECRET_THREE");
  });
});
