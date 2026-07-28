import { describe, expect, test } from "vitest";

import { normalizeOcrCourseSystem } from "./course-system-normalizer";


describe("OCR course-system normalization", () => {
  test.each([
    ["数学物理化", "数学物理化学"],
    ["数学、物理、化学", "数学物理化学"],
    ["其他专业推荐选修", "其他专业推荐选修课"],
    ["教授开放研究课程", "教授开放研究课"],
    ["专业核心", "专业核心课"],
    ["专业核心课", "专业核心课"],
    ["专业基础", "专业基础课"],
    ["专业基础课", "专业基础课"],
    ["学科技术", "学科技术课"],
    ["学科技术课", "学科技术课"],
    ["学术研究类课程组", "学术研究类课程组"],
  ])("matches %s to the confirmed NJAU system %s", (input, expected) => {
    expect(normalizeOcrCourseSystem(input)).toBe(expected);
  });

  test("does not guess an ambiguous or unrelated system", () => {
    expect(normalizeOcrCourseSystem("基础课")).toBe("基础课");
    expect(normalizeOcrCourseSystem("未知分类")).toBe("未知分类");
  });
});
