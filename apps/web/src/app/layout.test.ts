import { describe, expect, it } from "vitest";

import { siteMetadata } from "./site-metadata";

describe("root metadata", () => {
  it("uses the course planner identity instead of scaffold defaults", () => {
    expect(siteMetadata.title).toBe("课程规划 | 南京农业大学个人课程助手");
    expect(siteMetadata.description).toContain("本地");
  });
});
