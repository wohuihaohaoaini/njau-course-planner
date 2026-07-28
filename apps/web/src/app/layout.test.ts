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
  it("renders a Chinese themed workspace root", () => {
    const layout = RootLayout({ children: "content" });
    const [, body] = layout.props.children;

    expect(layout.type).toBe("html");
    expect(layout.props.lang).toBe("zh-CN");
    expect(layout.props["data-theme"]).toBe("dark");
    expect(layout.props.suppressHydrationWarning).toBe(true);
    expect(body.type).toBe("body");
    expect(body.props.className).toContain("workspace-app");
  });

  it("initializes the saved theme before the workspace body", () => {
    const layout = RootLayout({ children: "content" });
    const [head] = layout.props.children;
    const script = head.props.children;

    expect(script.props.dangerouslySetInnerHTML.__html).toContain("njau-course-planner-theme");
    expect(script.props.dangerouslySetInnerHTML.__html).toContain("prefers-color-scheme: light");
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
