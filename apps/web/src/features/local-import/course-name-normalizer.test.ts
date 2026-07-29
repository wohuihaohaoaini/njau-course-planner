import { describe, expect, test } from "vitest";

import {
  correctCourseNameFromLexicon,
  getConfirmedCourseMetadata,
} from "./course-name-normalizer";


describe("OCR course-name lexicon correction", () => {
  test.each([
    ["思想章德与的法治", "思想道德与法治"],
    ["思想道德与法法治", "思想道德与法治"],
    ["军事技熊训练", "军事技能训练"],
    ["微积分RB", "微积分ⅠB"],
    ["杀菌剂作用机理与抗药", "杀菌剂作用机理与抗药性"],
    [
      "毛泽东思想和中国特包社会主义理论体条概论",
      "毛泽东思想和中国特色社会主义理论体系概论",
    ],
    [
      "0东思想和中国特色社会",
      "毛泽东思想和中国特色社会主义理论体系概论",
    ],
    [
      "新人时代中国特色社会",
      "习近平新时代中国特色社会主义思想概论",
    ],
    [
      "通生态学工(个体、种群",
      "普通生态学Ⅰ（个体、种群）",
    ],
    ["樟物学开", "植物学Ⅱ"],
  ])("corrects a distinctive OCR error in %s", (input, expected) => {
    expect(correctCourseNameFromLexicon(input)).toEqual(
      expect.objectContaining({
        courseName: expected,
        corrected: true,
      }),
    );
  });

  test("preserves punctuation and spacing for an exact normalized match", () => {
    expect(correctCourseNameFromLexicon("普通生态学Ⅱ (群落、生态系统)")).toEqual({
      courseName: "普通生态学Ⅱ (群落、生态系统)",
      corrected: false,
      distance: 0,
    });
  });

  test("removes an OCR space inserted between Chinese course-name characters", () => {
    expect(correctCourseNameFromLexicon("基础微生物 学实验")).toEqual({
      courseName: "基础微生物学实验",
      corrected: true,
      distance: 0,
    });
  });

  test("does not guess short or unrelated names", () => {
    expect(correctCourseNameFromLexicon("生态字")).toEqual({
      courseName: "生态字",
      corrected: false,
    });
    expect(correctCourseNameFromLexicon("完全无关的临时课程名称")).toEqual({
      courseName: "完全无关的临时课程名称",
      corrected: false,
    });
  });

  test.each([
    [
      "工",
      { credits: 0.5, academicTerm: "2024-2025-2" },
      "生涯规划与职业发展Ⅰ",
    ],
    [
      "实验化 学Ⅰ",
      { credits: 1.5, academicTerm: "2024-2025-2" },
      "实验化学Ⅰ",
    ],
    [
      "实验化 学Ⅰ",
      { credits: 1, academicTerm: "2025-2026-1" },
      "实验化学Ⅱ",
    ],
    [
      "和工 (人和",
      { credits: 1, academicTerm: "2025-2026-1" },
      "生态学认知实习Ⅰ（人文和环境）",
    ],
    [
      "0和党",
      { credits: 2, academicTerm: "2025-2026-2" },
      "普通生态学Ⅱ（群落、生态系统）",
    ],
    [
      "和 和",
      { credits: 1, academicTerm: "2025-2026-2" },
      "生态学认知实习Ⅱ（动植物识别）",
    ],
    [
      "楂物生态学",
      { credits: 2, academicTerm: "2025-2026-2" },
      "植物生态学",
    ],
    [
      "基础微生物 学实验",
      { credits: 0.5, academicTerm: "2024-2025-2" },
      "基础微生物学实验",
    ],
  ])("uses verified transcript context for %s", (input, context, expected) => {
    expect(correctCourseNameFromLexicon(input, context)).toEqual({
      courseName: expected,
      corrected: true,
      distance: 0,
    });
  });

  test("normalizes spacing in verified transcript term context", () => {
    expect(correctCourseNameFromLexicon(
      "基础微生物 学实验",
      { credits: 0.5, academicTerm: "2024 - 2025 - 2" },
    )).toEqual({
      courseName: "基础微生物学实验",
      corrected: true,
      distance: 0,
    });
  });

  test.each([
    ["大学生心理健康教育", { credits: 2 }],
    ["大学生创新创业基础", { credits: 2 }],
    ["Python程序设计", { credits: 3, courseSystem: "计算机类" }],
    ["作物种苗生产技术", { courseSystem: "其他专业推荐选修课" }],
  ])("returns confirmed metadata for %s", (courseName, expected) => {
    expect(getConfirmedCourseMetadata(courseName)).toEqual(expected);
  });
});
