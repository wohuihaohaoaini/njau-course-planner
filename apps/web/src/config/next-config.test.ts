import { describe, expect, test } from "vitest";

import nextConfig from "../../next.config";

describe("production Next.js configuration", () => {
  test("builds a standalone monorepo image", () => {
    expect(nextConfig.output).toBe("standalone");
    expect(nextConfig.outputFileTracingRoot).toBeTruthy();
  });
});
