import { describe, expect, test } from "vitest";

import { correctCourseNameFromLexicon } from "./course-name-normalizer";


describe("OCR course-name lexicon correction", () => {
  test.each([
    ["思想章德与的法治", "思想道德与法治"],
    ["思想道德与法法治", "思想道德与法治"],
    ["军事技熊训练", "军事技能训练"],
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
});
