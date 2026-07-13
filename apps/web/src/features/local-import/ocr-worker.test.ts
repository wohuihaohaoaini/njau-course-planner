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
                      engineWord("课程名称", 150, 20),
                      engineWord("忽略列", 300, 20),
                      engineWord("学分", 420, 20),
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
      languages: ["chi_sim", "eng"],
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
});
