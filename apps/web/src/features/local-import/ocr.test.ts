import { describe, expect, test } from "vitest";

import {
  projectOcrWordBatch,
  projectOcrWords,
  type OcrWordBox,
} from "./ocr";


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
      expect.objectContaining({ courseName: "普通生态学 Ⅰ" }),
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
        courseName: "普通生态学 Ⅰ",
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
        courseName: "植物学 Ⅱ",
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

  test.each([
    ["大学生心理健康教育", "2024-2025-1"],
    ["大学生创新创业基础", "2024-2025-2"],
  ])("fills confirmed two credits for %s when OCR misses the value", (courseName, academicTerm) => {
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
        word(courseName, 180, 70),
        word("SECRET_VALUE", 340, 70),
        word("无法确认", 430, 70),
        word(academicTerm, 560, 70),
        word("必修", 720, 70),
        word("素质拓展必修课", 880, 70),
        word("SECRET_KIND", 1020, 70),
      ],
      "COMPLETED",
    );

    expect(result.candidates[0]).toEqual(
      expect.objectContaining({ courseName, credits: 2, academicTerm }),
    );
    expect(result.warnings.map((warning) => warning.code)).toContain(
      "OCR_CONFIRMED_METADATA_APPLIED",
    );
  });

  test("uses three credits and the computer system for Python programming", () => {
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
        word("14", 40, 70),
        word("Python程序设计", 180, 70),
        word("SECRET_VALUE", 340, 70),
        word("8", 430, 70),
        word("2024-2025-2", 560, 70),
        word("必修", 720, 70),
        word("错误类别", 880, 70),
        word("SECRET_KIND", 1020, 70),
      ],
      "COMPLETED",
    );

    expect(result.candidates[0]).toEqual(
      expect.objectContaining({
        courseName: "Python程序设计",
        credits: 3,
        courseSystem: "计算机类",
      }),
    );
    expect(result.warnings.map((warning) => warning.code)).toContain(
      "OCR_CONFIRMED_METADATA_APPLIED",
    );
  });

  test("completes the truncated mathematics, physics and chemistry system", () => {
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
        word("无机及分析化学", 180, 70),
        word("SECRET_VALUE", 340, 70),
        word("5", 430, 70),
        word("2024-2025-1", 560, 70),
        word("必修", 720, 70),
        word("数学物理化", 880, 70),
        word("SECRET_KIND", 1020, 70),
      ],
      "COMPLETED",
    );

    expect(result.candidates[0]).toEqual(
      expect.objectContaining({ courseSystem: "数学物理化学" }),
    );
  });

  test("uses the confirmed system for crop seedling production technology", () => {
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
        word("45", 40, 70),
        word("作物种苗生产技术", 180, 70),
        word("SECRET_VALUE", 340, 70),
        word("1", 430, 70),
        word("2025-2026-1", 560, 70),
        word("选修", 720, 70),
        word("其他专业选修课", 880, 70),
        word("SECRET_KIND", 1020, 70),
      ],
      "COMPLETED",
    );

    expect(result.candidates[0]).toEqual(
      expect.objectContaining({
        courseName: "作物种苗生产技术",
        courseSystem: "其他专业推荐选修课",
      }),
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

  test("reuses a trusted header layout for shifted continuation screenshots", () => {
    const headed = projectOcrWordBatch(
      [
        word("序号", 40, 20),
        word("课程名称", 180, 20),
        word("成绩", 340, 20),
        word("学分", 430, 20),
        word("学年学期", 560, 20),
        word("课程属性", 720, 20),
        word("课程体系", 880, 20),
        word("考试性质", 1020, 20),
        word("26", 40, 70),
        word("体育II", 180, 70),
        word("SECRET_ONE", 340, 70),
        word("1", 430, 70),
        word("2024-2025-2", 560, 70),
        word("必修", 720, 70),
        word("军事体育类", 880, 70),
        word("SECRET_KIND", 1020, 70),
      ],
      "COMPLETED",
      0,
      0,
    );
    const shifted = (centerX: number) => centerX * 1.04 + 86;

    const continuation = projectOcrWordBatch(
      [
        word("27", shifted(40), 20),
        word("线性代数B", shifted(180), 20),
        word("SECRET_TWO", shifted(340), 20),
        word("2", shifted(430), 20),
        word("2024-2025-2", shifted(560), 20),
        word("必修", shifted(720), 20),
        word("数学物理化学", shifted(880), 20),
        word("SECRET_KIND", shifted(1020), 20),
        word("28", shifted(40), 70),
        word("畜牧概论", shifted(180), 70),
        word("SECRET_THREE", shifted(340), 70),
        word("2", shifted(430), 70),
        word("2024-2025-2", shifted(560), 70),
        word("选修", shifted(720), 70),
        word("科学探索", shifted(880), 70),
        word("SECRET_KIND", shifted(1020), 70),
      ],
      "COMPLETED",
      1,
      1,
      headed.nextLayout,
    );

    expect(headed.nextLayout).toBeDefined();
    expect(continuation.result.candidates).toEqual([
      expect.objectContaining({
        courseName: "线性代数B",
        credits: 2,
        academicTerm: "2024-2025-2",
        sourceReferences: [{ fileIndex: 1, imageIndex: 1, rowIndex: 1 }],
      }),
      expect.objectContaining({
        courseName: "畜牧概论",
        credits: 2,
        academicTerm: "2024-2025-2",
        sourceReferences: [{ fileIndex: 1, imageIndex: 1, rowIndex: 2 }],
      }),
    ]);
    expect(JSON.stringify(continuation.result)).not.toContain("SECRET_TWO");
    expect(JSON.stringify(continuation.result)).not.toContain("SECRET_THREE");
    expect(JSON.stringify(continuation.result)).not.toContain("SECRET_KIND");
  });

  test("rejects a continuation page without enough consistent row anchors", () => {
    const headed = projectOcrWordBatch(
      [
        word("序号", 40, 20),
        word("课程名称", 180, 20),
        word("成绩", 340, 20),
        word("学分", 430, 20),
        word("学年学期", 560, 20),
        word("课程属性", 720, 20),
        word("课程体系", 880, 20),
        word("考试性质", 1020, 20),
      ],
      "COMPLETED",
    );
    const continuation = projectOcrWordBatch(
      [
        word("27", 120, 20),
        word("工程制图", 260, 20),
        word("SECRET_VALUE", 420, 20),
        word("2", 510, 20),
        word("2024-2025-2", 640, 20),
      ],
      "COMPLETED",
      1,
      1,
      headed.nextLayout,
    );

    expect(continuation.result.candidates).toEqual([]);
    expect(continuation.result.warnings[0]?.code).toBe(
      "OCR_CONTINUATION_ALIGNMENT_FAILED",
    );
    expect(JSON.stringify(continuation.result)).not.toContain("SECRET_VALUE");
  });

  test("requests safe cell recovery for a small gap in trusted row numbers", () => {
    const headed = projectOcrWordBatch(
      [
        word("序号", 40, 20),
        word("课程名称", 180, 20),
        word("成绩", 340, 20),
        word("学分", 430, 20),
        word("学年学期", 560, 20),
        word("课程属性", 720, 20),
        word("课程体系", 880, 20),
        word("考试性质", 1020, 20),
      ],
      "COMPLETED",
    );
    const words: OcrWordBox[] = [];
    [
      { sequence: "17", name: "国家安全教育", centerY: 70 },
      { sequence: "20", name: "积极心理学", centerY: 220 },
      { sequence: "21", name: "进阶英语听说Ⅱ", centerY: 270 },
    ].forEach(({ sequence, name, centerY }) => {
      words.push(
        word(sequence, 40, centerY),
        word(name, 180, centerY),
        word("SECRET_VALUE", 340, centerY),
        word("2", 430, centerY),
        word("2024-2025-2", 560, centerY),
        word("必修", 720, centerY),
        word("学科基础课", 880, centerY),
        word("SECRET_KIND", 1020, centerY),
      );
    });

    const projection = projectOcrWordBatch(
      words,
      "COMPLETED",
      1,
      1,
      headed.nextLayout,
    );

    expect(projection.result.candidates).toHaveLength(3);
    expect(projection.recoveryRegions).toHaveLength(8);
    expect(projection.recoveryRegions?.map((region) => region.field)).toEqual([
      "sequence",
      "courseName",
      "credits",
      "academicTerm",
      "sequence",
      "courseName",
      "credits",
      "academicTerm",
    ]);
    expect(JSON.stringify(projection.result)).not.toContain("SECRET_VALUE");
    expect(JSON.stringify(projection.result)).not.toContain("SECRET_KIND");
  });

  test("accepts one stray OCR glyph around a numeric credit value", () => {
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
        word("29", 40, 70),
        word("有机化学", 180, 70),
        word("SECRET_VALUE", 340, 70),
        word("人4", 430, 70),
        word("2024-2025-2", 560, 70),
        word("必修", 720, 70),
        word("数学物理化学", 880, 70),
        word("SECRET_KIND", 1020, 70),
      ],
      "COMPLETED",
    );

    expect(result.candidates).toEqual([
      expect.objectContaining({ courseName: "有机化学", credits: 4 }),
    ]);
  });

  test("normalizes OCR Roman numerals but preserves legitimate Chinese words", () => {
    const names = [
      "体育工",
      "植物学工",
      "普通生态学工（个体、种群）",
      "微积分工 B",
      "进阶英语读写 工",
      "实验化 学工",
      "进阶英语听说开",
      "体育亚",
      "实验化学II",
      "体育 IV",
      "工程制图",
      "化工原理",
      "电工学",
      "人工智能",
      "开源软件",
    ];
    const words = [
      word("序号", 40, 20),
      word("课程名称", 180, 20),
      word("成绩", 340, 20),
      word("学分", 430, 20),
      word("学年学期", 560, 20),
      word("课程属性", 720, 20),
      word("课程体系", 880, 20),
      word("考试性质", 1020, 20),
    ];
    names.forEach((name, index) => {
      const centerY = 70 + index * 50;
      words.push(
        word(String(index + 1), 40, centerY),
        word(name, 180, centerY),
        word("SECRET_VALUE", 340, centerY),
        word("2", 430, centerY),
        word("2024-2025-2", 560, centerY),
        word("必修", 720, centerY),
        word("专业基础课", 880, centerY),
        word("SECRET_KIND", 1020, centerY),
      );
    });

    const result = projectOcrWords(words, "COMPLETED");

    expect(result.candidates.map((candidate) => candidate.courseName)).toEqual([
      "体育Ⅰ",
      "植物学Ⅰ",
      "普通生态学Ⅰ（个体、种群）",
      "微积分Ⅰ B",
      "进阶英语读写 Ⅰ",
      "实验化学Ⅰ",
      "进阶英语听说Ⅱ",
      "体育Ⅲ",
      "实验化学Ⅱ",
      "体育 Ⅳ",
      "工程制图",
      "化工原理",
      "电工学",
      "人工智能",
      "开源软件",
    ]);
    expect(result.candidates.every((candidate) => candidate.needsConfirmation)).toBe(true);
    expect(result.warnings.map((warning) => warning.code)).toContain(
      "OCR_ROMAN_NUMERAL_UNCERTAIN",
    );
  });

  test("corrects common OCR errors with the bundled public course-name lexicon", () => {
    const names = ["思想章德与的法治", "军事技熊训练"];
    const words = [
      word("序号", 40, 20),
      word("课程名称", 180, 20),
      word("成绩", 340, 20),
      word("学分", 430, 20),
      word("学年学期", 560, 20),
      word("课程属性", 720, 20),
      word("课程体系", 880, 20),
      word("考试性质", 1020, 20),
    ];
    names.forEach((name, index) => {
      const centerY = 70 + index * 50;
      words.push(
        word(String(index + 1), 40, centerY),
        word(name, 180, centerY),
        word("SECRET_VALUE", 340, centerY),
        word(index === 0 ? "3" : "2", 430, centerY),
        word("2024-2025-1", 560, centerY),
        word("必修", 720, centerY),
        word(index === 0 ? "思想政治理论必修课" : "军事体育类", 880, centerY),
        word("SECRET_KIND", 1020, centerY),
      );
    });

    const result = projectOcrWords(words, "COMPLETED");

    expect(result.candidates.map((candidate) => candidate.courseName)).toEqual([
      "思想道德与法治",
      "军事技能训练",
    ]);
    expect(result.warnings.map((warning) => warning.code)).toContain(
      "OCR_COURSE_NAME_CORRECTED",
    );
    expect(JSON.stringify(result)).not.toContain("SECRET_VALUE");
    expect(JSON.stringify(result)).not.toContain("SECRET_KIND");
  });

  test("keeps a wrapped long course name in one headed table row", () => {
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
        word("毛泽东思想和中国特色", 180, 61),
        word("社会主义理论体系概论", 180, 79),
        word("SECRET_VALUE", 340, 70),
        word("3", 430, 70),
        word("2025-2026-1", 560, 70),
        word("必修", 720, 70),
        word("思想政治理论必修课", 880, 70),
        word("SECRET_KIND", 1020, 70),
      ],
      "COMPLETED",
    );

    expect(result.candidates).toEqual([
      expect.objectContaining({
        courseName: "毛泽东思想和中国特色社会主义理论体系概论",
        credits: 3,
        academicTerm: "2025-2026-1",
      }),
    ]);
    expect(JSON.stringify(result)).not.toContain("SECRET_VALUE");
    expect(JSON.stringify(result)).not.toContain("SECRET_KIND");
  });
});
