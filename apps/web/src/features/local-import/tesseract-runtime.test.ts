import Module, { createRequire } from "node:module";

import { expect, test, vi } from "vitest";

interface WorkerLike {
  onerror?: (event: { message: string }) => void;
}

interface WorkerPacket {
  workerId: string;
  jobId: string;
  action: string;
}

interface WorkerMessage extends WorkerPacket {
  status: "resolve";
  data: object;
}

type WorkerMessageHandler = (message: WorkerMessage) => void;
type InternalModuleLoader = (
  request: string,
  parent: { filename?: string } | null,
  isMain: boolean,
) => unknown;

interface TesseractClient {
  recognize(image: Uint8Array): Promise<unknown>;
}

test("rejects all active recognitions when the Tesseract worker crashes", async () => {
  const localRequire = createRequire(import.meta.url);
  const moduleApi = Module as unknown as { _load: InternalModuleLoader };
  const originalLoad = moduleApi._load;
  const worker: WorkerLike = {};
  const terminateWorker = vi.fn();
  let onMessage: WorkerMessageHandler | undefined;
  let recognitionStartCount = 0;
  let markRecognitionsStarted: (() => void) | undefined;
  const recognitionsStarted = new Promise<void>((resolve) => {
    markRecognitionsStarted = resolve;
  });

  const fakeWorkerApi = {
    defaultOptions: {},
    spawnWorker: () => worker,
    terminateWorker,
    onMessage: (_worker: WorkerLike, handler: WorkerMessageHandler) => {
      onMessage = handler;
    },
    loadImage: async (image: Uint8Array) => image,
    send: (_worker: WorkerLike, packet: WorkerPacket) => {
      if (packet.action === "recognize") {
        recognitionStartCount += 1;
        if (recognitionStartCount === 2) {
          markRecognitionsStarted?.();
        }
        return;
      }

      queueMicrotask(() => {
        onMessage?.({ ...packet, status: "resolve", data: {} });
      });
    },
  };

  // Tesseract's CommonJS worker adapter is replaced so this test can drive
  // worker.onerror deterministically without starting a child process.
  moduleApi._load = (request, parent, isMain) => {
    if (request === "./worker/node" && parent?.filename?.endsWith("createWorker.js")) {
      return fakeWorkerApi;
    }
    return Reflect.apply(originalLoad, moduleApi, [request, parent, isMain]);
  };

  const createWorkerPath = localRequire.resolve("tesseract.js/src/createWorker");
  delete localRequire.cache[createWorkerPath];

  try {
    const createWorker = localRequire(createWorkerPath) as () => Promise<TesseractClient>;
    const client = await createWorker();
    const recognitions = [
      client.recognize(new Uint8Array([1])),
      client.recognize(new Uint8Array([2])),
    ];
    await recognitionsStarted;

    worker.onerror?.({ message: "worker runtime crash" });

    const outcomes = await Promise.all(
      recognitions.map((recognition) => Promise.race([
        recognition.then(
          () => ({ status: "resolved" as const }),
          (reason: unknown) => ({ status: "rejected" as const, reason }),
        ),
        new Promise<{ status: "timeout" }>((resolve) => {
          setTimeout(() => resolve({ status: "timeout" }), 200);
        }),
      ])),
    );

    expect(outcomes).toEqual([
      { status: "rejected", reason: "worker runtime crash" },
      { status: "rejected", reason: "worker runtime crash" },
    ]);
    expect(terminateWorker).toHaveBeenCalledWith(worker);
  } finally {
    moduleApi._load = originalLoad;
    delete localRequire.cache[createWorkerPath];
  }
});
