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
    const shifted = (centerX: number) => centerX * 1.03 + 72;
    const secondWords = [
      engineWord("1", shifted(40), 20),
      engineWord("普通生态学", shifted(180), 20),
      engineWord("SECRET_TWO", shifted(340), 20),
      engineWord("2", shifted(430), 20),
      engineWord("2025-2026-2", shifted(560), 20),
      engineWord("必修", shifted(720), 20),
      engineWord("专业核心课", shifted(880), 20),
      engineWord("SECRET_KIND", shifted(1020), 20),
      engineWord("2", shifted(40), 70),
      engineWord("环境规划", shifted(180), 70),
      engineWord("SECRET_THREE", shifted(340), 70),
      engineWord("1.5", shifted(430), 70),
      engineWord("2026-2027-1", shifted(560), 70),
      engineWord("选修", shifted(720), 70),
      engineWord("专业选修课", shifted(880), 70),
      engineWord("SECRET_KIND", shifted(1020), 70),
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

  test("reuses a trusted layout across separate batch calls until termination", async () => {
    const headedWords = [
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
    ];
    const continuationWords = [
      engineWord("2", 40, 20),
      engineWord("环境规划", 180, 20),
      engineWord("SECRET_TWO", 340, 20),
      engineWord("1.5", 430, 20),
      engineWord("2026-2027-1", 560, 20),
      engineWord("3", 40, 70),
      engineWord("动物生态学", 180, 70),
      engineWord("SECRET_THREE", 340, 70),
      engineWord("2", 430, 70),
      engineWord("2026-2027-1", 560, 70),
    ];
    const recognize = vi
      .fn()
      .mockResolvedValueOnce(enginePage(headedWords))
      .mockResolvedValueOnce(enginePage(continuationWords));
    const terminate = vi.fn().mockResolvedValue(undefined);
    const factory = vi.fn(async () => ({
      recognize,
      terminate,
    })) as CourseOcrEngineFactory;
    const session = await createCourseOcrSession(factory);

    await session.recognizeBatch(
      [{ image: "blob:headed", fileIndex: 0, imageIndex: 0 }],
      "COMPLETED",
    );
    const secondBatch = await session.recognizeBatch(
      [{ image: "blob:continuation", fileIndex: 1, imageIndex: 1 }],
      "COMPLETED",
    );

    expect(secondBatch.candidates[0]).toEqual(
      expect.objectContaining({
        courseName: "环境规划",
        credits: 1.5,
        academicTerm: "2026-2027-1",
        sourceReferences: [{ fileIndex: 1, imageIndex: 1, rowIndex: 1 }],
      }),
    );
    expect(JSON.stringify(secondBatch)).not.toContain("SECRET_TWO");
    expect(JSON.stringify(secondBatch)).not.toContain("SECRET_THREE");
    expect(session.hasTrustedLayout()).toBe(true);

    await session.terminate();
    expect(terminate).toHaveBeenCalledOnce();
    expect(session.hasTrustedLayout()).toBe(false);
  });

  test("clears layout synchronously and blocks an in-flight batch after termination starts", async () => {
    const headedWords = [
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
    ];
    let resolveRecognition: ((value: ReturnType<typeof enginePage>) => void) | undefined;
    const delayedRecognition = new Promise<ReturnType<typeof enginePage>>((resolve) => {
      resolveRecognition = resolve;
    });
    let resolveTermination: (() => void) | undefined;
    const delayedTermination = new Promise<void>((resolve) => {
      resolveTermination = resolve;
    });
    const recognize = vi
      .fn()
      .mockResolvedValueOnce(enginePage(headedWords))
      .mockReturnValueOnce(delayedRecognition);
    const terminate = vi.fn(() => delayedTermination);
    const factory = vi.fn(async () => ({ recognize, terminate })) as CourseOcrEngineFactory;
    const session = await createCourseOcrSession(factory);

    await session.recognizeBatch(
      [{ image: "blob:headed", fileIndex: 0, imageIndex: 0 }],
      "COMPLETED",
    );
    const inFlightBatch = session.recognizeBatch(
      [{ image: "blob:continuation", fileIndex: 1, imageIndex: 1 }],
      "COMPLETED",
    );
    const terminationPromise = session.terminate();

    expect(session.hasTrustedLayout()).toBe(false);
    expect(terminate).toHaveBeenCalledOnce();

    resolveRecognition?.(enginePage([
      engineWord("2", 40, 20),
      engineWord("环境规划", 180, 20),
      engineWord("SECRET_TWO", 340, 20),
      engineWord("1.5", 430, 20),
      engineWord("2026-2027-1", 560, 20),
    ]));
    resolveTermination?.();

    await expect(inFlightBatch).rejects.toThrow("OCR_SESSION_TERMINATED");
    await terminationPromise;
    expect(session.hasTrustedLayout()).toBe(false);
    await session.terminate();
    expect(terminate).toHaveBeenCalledOnce();
  });

  test("preserves a trusted layout through empty and failed later batches", async () => {
    const headedWords = [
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
    ];
    const recognize = vi
      .fn()
      .mockResolvedValueOnce(enginePage(headedWords))
      .mockRejectedValueOnce(new Error("OCR_FAILED"));
    const terminate = vi.fn().mockResolvedValue(undefined);
    const factory = vi.fn(async () => ({ recognize, terminate })) as CourseOcrEngineFactory;
    const session = await createCourseOcrSession(factory);

    await session.recognizeBatch(
      [{ image: "blob:headed", fileIndex: 0, imageIndex: 0 }],
      "COMPLETED",
    );
    expect(session.hasTrustedLayout()).toBe(true);

    await session.recognizeBatch([], "COMPLETED");
    expect(session.hasTrustedLayout()).toBe(true);

    await expect(
      session.recognizeBatch(
        [{ image: "blob:failed", fileIndex: 1, imageIndex: 1 }],
        "COMPLETED",
      ),
    ).rejects.toThrow("OCR_FAILED");
    expect(session.hasTrustedLayout()).toBe(true);

    await session.terminate();
  });

  test("retries only an unreadable course-name cell with cropped OCR", async () => {
    const words = [
      engineWord("序号", 40, 20),
      engineWord("课程名称", 180, 20),
      engineWord("成绩", 340, 20),
      engineWord("学分", 430, 20),
      engineWord("学年学期", 560, 20),
      engineWord("课程属性", 720, 20),
      engineWord("课程体系", 880, 20),
      engineWord("考试性质", 1020, 20),
    ];
    const names = ["中文写作", "概率论", "动物学", "自然地理学"];
    for (let index = 0; index < 5; index += 1) {
      const centerY = 70 + index * 50;
      words.push(
        engineWord(String(index + 1), 40, centerY),
        engineWord("SECRET_VALUE", 340, centerY),
        engineWord("2", 430, centerY),
        engineWord("2025-2026-1", 560, centerY),
        engineWord("必修", 720, centerY),
        engineWord("学科基础课", 880, centerY),
        engineWord("SECRET_KIND", 1020, centerY),
      );
      if (names[index]) words.push(engineWord(names[index], 180, centerY));
    }

    const recognize = vi.fn()
      .mockResolvedValueOnce(enginePage(words))
      .mockResolvedValueOnce(enginePage([
        engineWord("有机化学", 180, 270),
      ]));
    const terminate = vi.fn().mockResolvedValue(undefined);
    const factory = vi.fn(async () => ({ recognize, terminate })) as CourseOcrEngineFactory;
    const session = await createCourseOcrSession(factory);

    const result = await session.recognizeBatch(
      [{ image: "blob:transcript", fileIndex: 0, imageIndex: 0 }],
      "COMPLETED",
    );

    expect(result.candidates.map((candidate) => candidate.courseName)).toEqual([
      "中文写作",
      "概率论",
      "动物学",
      "自然地理学",
      "有机化学",
    ]);
    expect(recognize).toHaveBeenCalledTimes(2);
    expect(recognize.mock.calls[1]?.[1]).toEqual({
      rectangle: expect.objectContaining({
        left: expect.any(Number),
        top: expect.any(Number),
        width: expect.any(Number),
        height: expect.any(Number),
      }),
      tessedit_pageseg_mode: "6",
      preserve_interword_spaces: "1",
    });
    expect(JSON.stringify(result)).not.toContain("SECRET_VALUE");
    expect(JSON.stringify(result)).not.toContain("SECRET_KIND");

    await session.terminate();
  });
});
