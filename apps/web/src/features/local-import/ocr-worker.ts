import { createWorker } from "tesseract.js";

import type { CourseImportSource, LocalImportResult } from "./contracts";
import { mergeLocalImportResults } from "./merge-results";
import {
  projectOcrWordBatch,
  projectOcrWords,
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

export interface CourseOcrEngine {
  recognize(
    image: Blob | string,
    options: Record<string, never>,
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
          const projection = projectOcrWordBatch(
            words,
            source,
            item.fileIndex,
            item.imageIndex,
            trustedLayout,
          );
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
