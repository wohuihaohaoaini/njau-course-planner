import { createWorker } from "tesseract.js";

import type { CourseImportSource, LocalImportResult } from "./contracts";
import { mergeLocalImportResults } from "./merge-results";
import {
  projectOcrWordBatch,
  projectOcrWords,
  type OcrRecoveryRegion,
  type OcrWordBox,
  type TrustedOcrLayout,
} from "./ocr";


interface EngineWord {
  text: string;
  confidence: number;
  bbox: OcrWordBox["bbox"];
}

interface EnginePage {
  blocks: readonly {
    paragraphs: readonly {
      lines: readonly {
        words: readonly EngineWord[];
      }[];
    }[];
  }[] | null;
}

interface StructureOutput {
  blocks: boolean;
  text: boolean;
  layoutBlocks: boolean;
  hocr: boolean;
  tsv: boolean;
  box: boolean;
  unlv: boolean;
  osd: boolean;
  pdf: boolean;
  imageColor: boolean;
  imageGrey: boolean;
  imageBinary: boolean;
  debug: boolean;
}

interface RecognitionOptions {
  rectangle?: {
    left: number;
    top: number;
    width: number;
    height: number;
  };
  tessedit_pageseg_mode?: "6" | "7";
  preserve_interword_spaces?: "1";
}

export interface CourseOcrEngine {
  recognize(
    image: Blob | string,
    options: RecognitionOptions,
    output: StructureOutput,
  ): Promise<{ data: EnginePage }>;
  terminate(): Promise<unknown>;
}

export interface CourseOcrEngineConfiguration {
  languages: readonly string[];
  cacheMethod: "none";
}

export type CourseOcrEngineFactory = (
  configuration: CourseOcrEngineConfiguration,
) => Promise<CourseOcrEngine>;

export interface CourseOcrSession {
  recognize(
    image: Blob | string,
    source: CourseImportSource,
    fileIndex?: number,
    imageIndex?: number,
  ): Promise<Readonly<LocalImportResult>>;
  recognizeBatch(
    images: readonly {
      image: Blob | string;
      fileIndex: number;
      imageIndex: number;
    }[],
    source: CourseImportSource,
  ): Promise<Readonly<LocalImportResult>>;
  hasTrustedLayout(): boolean;
  terminate(): Promise<void>;
}

const structureOnlyOutput: StructureOutput = Object.freeze({
  blocks: true,
  text: false,
  layoutBlocks: false,
  hocr: false,
  tsv: false,
  box: false,
  unlv: false,
  osd: false,
  pdf: false,
  imageColor: false,
  imageGrey: false,
  imageBinary: false,
  debug: false,
});


const defaultEngineFactory: CourseOcrEngineFactory = async (configuration) => {
  const worker = await createWorker(configuration.languages.join("+"), undefined, {
    cacheMethod: configuration.cacheMethod,
  });
  return worker as unknown as CourseOcrEngine;
};


function collectWords(page: EnginePage): OcrWordBox[] {
  const words: OcrWordBox[] = [];
  for (const block of page.blocks ?? []) {
    for (const paragraph of block.paragraphs) {
      for (const line of paragraph.lines) {
        for (const word of line.words) {
          words.push({
            text: word.text,
            confidence: word.confidence,
            bbox: { ...word.bbox },
          });
        }
      }
    }
  }
  return words;
}


function wordCenter(word: OcrWordBox): { x: number; y: number } {
  return {
    x: (word.bbox.x0 + word.bbox.x1) / 2,
    y: (word.bbox.y0 + word.bbox.y1) / 2,
  };
}


function wordInsideRegion(word: OcrWordBox, region: OcrRecoveryRegion): boolean {
  const center = wordCenter(word);
  return center.x >= region.left &&
    center.x <= region.left + region.width &&
    center.y >= region.top &&
    center.y <= region.top + region.height;
}


function placeRecoveredWords(
  words: readonly OcrWordBox[],
  region: OcrRecoveryRegion,
): OcrWordBox[] {
  const usesLocalCoordinates = words.length > 0 && words.every((word) =>
    word.bbox.x0 >= -2 &&
    word.bbox.y0 >= -2 &&
    word.bbox.x1 <= region.width + 2 &&
    word.bbox.y1 <= region.height + 2,
  );
  if (!usesLocalCoordinates) return words.map((word) => ({ ...word, bbox: { ...word.bbox } }));
  return words.map((word) => ({
    ...word,
    bbox: {
      x0: word.bbox.x0 + region.left,
      y0: word.bbox.y0 + region.top,
      x1: word.bbox.x1 + region.left,
      y1: word.bbox.y1 + region.top,
    },
  }));
}


async function enhancedRegionImage(
  image: Blob | string,
  region: OcrRecoveryRegion,
): Promise<Blob | undefined> {
  // Upscale only the approved course-name cell; the grade column never enters this canvas.
  let sourceImage: Blob;
  if (image instanceof Blob) {
    sourceImage = image;
  } else {
    try {
      const response = await fetch(image);
      if (!response.ok) return undefined;
      sourceImage = await response.blob();
    } catch {
      return undefined;
    }
  }
  if (
    typeof createImageBitmap !== "function" ||
    typeof OffscreenCanvas !== "function"
  ) {
    return undefined;
  }
  const bitmap = await createImageBitmap(
    sourceImage,
    region.left,
    region.top,
    region.width,
    region.height,
  );
  try {
    const scale = 3;
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(region.width * scale)),
      Math.max(1, Math.round(region.height * scale)),
    );
    const context = canvas.getContext("2d");
    if (!context) return undefined;
    context.imageSmoothingEnabled = true;
    context.filter = "grayscale(1) contrast(1.45)";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.convertToBlob({ type: "image/png" });
  } finally {
    bitmap.close();
  }
}


async function recoverCourseNameWords(
  engine: CourseOcrEngine,
  image: Blob | string,
  words: readonly OcrWordBox[],
  regions: readonly OcrRecoveryRegion[],
): Promise<OcrWordBox[]> {
  let recoveredPageWords = words.map((word) => ({ ...word, bbox: { ...word.bbox } }));
  for (const region of regions) {
    const recognitionOptions: RecognitionOptions = {
        rectangle: {
          left: region.left,
          top: region.top,
          width: region.width,
          height: region.height,
        },
        tessedit_pageseg_mode: "7",
        preserve_interword_spaces: "1",
    };
    let croppedWords: OcrWordBox[] = [];
    if (region.field === "courseName") {
      const enhancedImage = await enhancedRegionImage(image, region);
      if (enhancedImage) {
        const enhancedRecognition = await engine.recognize(
          enhancedImage,
          {
            tessedit_pageseg_mode: "6",
            preserve_interword_spaces: "1",
          },
          structureOnlyOutput,
        );
        croppedWords = collectWords(enhancedRecognition.data).map((word) => ({
          ...word,
          bbox: {
            x0: word.bbox.x0 / 3,
            y0: word.bbox.y0 / 3,
            x1: word.bbox.x1 / 3,
            y1: word.bbox.y1 / 3,
          },
        }));
      }
    }
    if (croppedWords.length === 0) {
      const recognized = await engine.recognize(
        image,
        {
          ...recognitionOptions,
          tessedit_pageseg_mode: region.field === "courseName" ? "6" : "7",
        },
        structureOnlyOutput,
      );
      croppedWords = collectWords(recognized.data);
    }
    if (croppedWords.length === 0) continue;
    recoveredPageWords = recoveredPageWords
      .filter((word) => !wordInsideRegion(word, region))
      .concat(placeRecoveredWords(croppedWords, region));
    croppedWords.length = 0;
  }
  return recoveredPageWords;
}


export async function createCourseOcrSession(
  factory: CourseOcrEngineFactory = defaultEngineFactory,
): Promise<CourseOcrSession> {
  const engine = await factory({
    languages: ["chi_sim"],
    cacheMethod: "none",
  });
  let termination: Promise<void> | undefined;
  let terminationStarted = false;
  let trustedLayout: TrustedOcrLayout | undefined;

  return {
    async recognize(image, source, fileIndex = 0, imageIndex = 0) {
      if (termination) throw new Error("OCR_SESSION_TERMINATED");
      let words: OcrWordBox[] = [];
      try {
        const result = await engine.recognize(image, {}, structureOnlyOutput);
        words = collectWords(result.data);
        return projectOcrWords(words, source, fileIndex, imageIndex);
      } finally {
        words.length = 0;
      }
    },
    async recognizeBatch(images, source) {
      if (terminationStarted) throw new Error("OCR_SESSION_TERMINATED");
      const results: LocalImportResult[] = [];
      for (const item of images) {
        let words: OcrWordBox[] = [];
        try {
          const recognized = await engine.recognize(item.image, {}, structureOnlyOutput);
          if (terminationStarted) throw new Error("OCR_SESSION_TERMINATED");
          words = collectWords(recognized.data);
          let projection = projectOcrWordBatch(
            words,
            source,
            item.fileIndex,
            item.imageIndex,
            trustedLayout,
          );
          if (projection.recoveryRegions?.length) {
            const initialProjection = projection;
            const recoveryLayout = projection.nextLayout ?? trustedLayout;
            const recoveredWords = await recoverCourseNameWords(
              engine,
              item.image,
              words,
              projection.recoveryRegions,
            );
            words.length = 0;
            words = recoveredWords;
            const recoveredProjection = projectOcrWordBatch(
              words,
              source,
              item.fileIndex,
              item.imageIndex,
              recoveryLayout,
            );
            const mergedRecoveryResult = mergeLocalImportResults([
              initialProjection.result,
              recoveredProjection.result,
            ]);
            projection = {
              result: {
                ...mergedRecoveryResult,
                sourceCount: initialProjection.result.sourceCount,
              },
              nextLayout:
                recoveredProjection.nextLayout ??
                initialProjection.nextLayout ??
                recoveryLayout,
            };
          }
          trustedLayout = projection.nextLayout;
          results.push(projection.result);
        } finally {
          words.length = 0;
        }
      }
      return mergeLocalImportResults(results);
    },
    hasTrustedLayout() {
      return trustedLayout !== undefined;
    },
    async terminate() {
      terminationStarted = true;
      trustedLayout = undefined;
      termination ??= engine.terminate().then(() => undefined);
      await termination;
    },
  };
}
