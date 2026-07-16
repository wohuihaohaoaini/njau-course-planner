import { describe, expect, test, vi } from "vitest";

import { createCourseOcrSession, type CourseOcrEngineFactory } from "./ocr-worker";


function engineWord(text: string, centerX: number, centerY: number) {
  return {
    text,
    confidence: 94,
    bbox: {
      x0: centerX - 20,
      y0: centerY - 10,
      x1: centerX + 20,
      y1: centerY + 10,
    },
  };
}


function enginePage(words: ReturnType<typeof engineWord>[]) {
  return {
    data: {
      blocks: [{ paragraphs: [{ lines: [{ words }] }] }],
    },
  };
}


describe("browser OCR worker boundary", () => {
  test("disables caching and returns only projected course candidates", async () => {
    const recognize = vi.fn().mockResolvedValue({
      data: {
        text: "SECRET_PAGE_TEXT",
        blocks: [
          {
            paragraphs: [
              {
                lines: [
                  {
                    words: [
                      engineWord("序号", 40, 20),
                      engineWord("课程名称", 150, 20),
                      engineWord("成绩", 300, 20),
                      engineWord("学分", 420, 20),
                      engineWord("学年学期", 540, 20),
                      engineWord("课程属性", 680, 20),
                      engineWord("课程体系", 820, 20),
                      engineWord("考试性质", 960, 20),
                      engineWord("1", 40, 70),
                      engineWord("普通生态学", 150, 70),
                      engineWord("SECRET_CELL", 300, 70),
                      engineWord("2", 420, 70),
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    });
    const terminate = vi.fn().mockResolvedValue(undefined);
    const factory = vi.fn(async () => ({ recognize, terminate })) as CourseOcrEngineFactory;

    const session = await createCourseOcrSession(factory);
    const result = await session.recognize(
      new Blob(["image"], { type: "image/png" }),
      "COMPLETED",
      2,
      4,
    );

    expect(factory).toHaveBeenCalledWith({
      languages: ["chi_sim"],
      cacheMethod: "none",
    });
    expect(recognize.mock.calls[0]?.[2]).toEqual(
      expect.objectContaining({ blocks: true, text: false, tsv: false, hocr: false }),
    );
    expect(result.candidates[0]).toEqual(
      expect.objectContaining({
        courseName: "普通生态学",
        credits: 2,
        sourceReferences: [{ fileIndex: 2, imageIndex: 4, rowIndex: 2 }],
      }),
    );
    expect(JSON.stringify(result)).not.toContain("SECRET_PAGE_TEXT");
    expect(JSON.stringify(result)).not.toContain("SECRET_CELL");

    await session.terminate();
    expect(terminate).toHaveBeenCalledOnce();
  });

  test("uses one session and deduplicates overlapping headed images", async () => {
    const firstWords = [
      engineWord("序号", 40, 20),
      engineWord("课程名称", 180, 20),
      engineWord("成绩", 340, 20),
      engineWord("学分", 430, 20),
      engineWord("学年学期", 560, 20),
      engineWord("课程属性", 720, 20),
      engineWord("课程体系", 880, 20),
      engineWord("考试性质", 1020, 20),
      engineWord("1", 40, 70),
      engineWord("普通生态学", 180, 70),
      engineWord("SECRET_ONE", 340, 70),
      engineWord("2", 430, 70),
      engineWord("2025-2026-2", 560, 70),
      engineWord("必修", 720, 70),
      engineWord("专业核心课", 880, 70),
      engineWord("SECRET_KIND", 1020, 70),
    ];
    const secondWords = [
      engineWord("序号", 40, 20),
      engineWord("课程名称", 180, 20),
      engineWord("成绩", 340, 20),
      engineWord("学分", 430, 20),
      engineWord("学年学期", 560, 20),
      engineWord("课程属性", 720, 20),
      engineWord("课程体系", 880, 20),
      engineWord("考试性质", 1020, 20),
      engineWord("1", 40, 70),
      engineWord("普通生态学", 180, 70),
      engineWord("SECRET_TWO", 340, 70),
      engineWord("2", 430, 70),
      engineWord("2025-2026-2", 560, 70),
      engineWord("必修", 720, 70),
      engineWord("专业核心课", 880, 70),
      engineWord("SECRET_KIND", 1020, 70),
      engineWord("2", 40, 120),
      engineWord("环境规划", 180, 120),
      engineWord("SECRET_THREE", 340, 120),
      engineWord("1.5", 430, 120),
      engineWord("2026-2027-1", 560, 120),
      engineWord("选修", 720, 120),
      engineWord("专业选修课", 880, 120),
      engineWord("SECRET_KIND", 1020, 120),
    ];
    const recognize = vi
      .fn()
      .mockResolvedValueOnce(enginePage(firstWords))
      .mockResolvedValueOnce(enginePage(secondWords));
    const terminate = vi.fn().mockResolvedValue(undefined);
    const factory = vi.fn(async () => ({ recognize, terminate })) as CourseOcrEngineFactory;
    const session = await createCourseOcrSession(factory);

    const result = await session.recognizeBatch(
      [
        { image: "blob:first", fileIndex: 0, imageIndex: 0 },
        { image: "blob:second", fileIndex: 1, imageIndex: 1 },
      ],
      "COMPLETED",
    );

    expect(result.candidates.map((candidate) => ({
      courseName: candidate.courseName,
      courseCode: candidate.courseCode,
      credits: candidate.credits,
      academicTerm: candidate.academicTerm,
      courseAttribute: candidate.courseAttribute,
      courseSystem: candidate.courseSystem,
    }))).toEqual([
      {
        courseName: "普通生态学",
        courseCode: undefined,
        credits: 2,
        academicTerm: "2025-2026-2",
        courseAttribute: "必修",
        courseSystem: "专业核心课",
      },
      {
        courseName: "环境规划",
        courseCode: undefined,
        credits: 1.5,
        academicTerm: "2026-2027-1",
        courseAttribute: "选修",
        courseSystem: "专业选修课",
      },
    ]);
    expect(result.candidates[0]?.sourceReferences).toHaveLength(2);
    expect(result.sourceCount).toBe(2);
    expect(JSON.stringify(result)).not.toContain("SECRET_ONE");
    expect(JSON.stringify(result)).not.toContain("SECRET_TWO");
    expect(JSON.stringify(result)).not.toContain("SECRET_THREE");
  });
});
