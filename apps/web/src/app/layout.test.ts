import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => ({
  Geist: () => ({ variable: "--font-geist-sans" }),
  Geist_Mono: () => ({ variable: "--font-geist-mono" }),
}));

import RootLayout from "./layout";
import { siteMetadata } from "./site-metadata";

describe("root metadata", () => {
  it("uses the course planner identity instead of scaffold defaults", () => {
    expect(siteMetadata.title).toBe("课程规划 | 南京农业大学个人课程助手");
    expect(siteMetadata.description).toContain("本地");
  });
});

describe("root layout", () => {
  it("renders a Chinese dark workspace root", () => {
    const layout = RootLayout({ children: "content" });
    const body = layout.props.children;

    expect(layout.type).toBe("html");
    expect(layout.props.lang).toBe("zh-CN");
    expect(body.type).toBe("body");
    expect(body.props.className).toContain("workspace-app");
  });

  it("does not include a theme toggle or light-mode branch", () => {
    const layout = RootLayout({ children: "content" });
    const body = layout.props.children;

    expect(JSON.stringify(layout)).not.toMatch(/theme|light-mode|data-theme/i);
    expect(body.props.className).not.toMatch(/light|theme/i);
  });

  it("keeps workspace actions at a fixed non-wrapping height", () => {
    const stylesheet = readFileSync("src/app/globals.css", "utf8");
    const actionBlock = stylesheet.match(
      /\.workspace-primary-action,\s*\.workspace-secondary-action\s*\{([\s\S]*?)\}/,
    )?.[1];

    expect(actionBlock).toContain("height: 40px;");
    expect(actionBlock).toContain("white-space: nowrap;");
  });
});
