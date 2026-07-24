import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";

import { ThemeToggle } from "./ThemeToggle";

beforeEach(() => {
  document.documentElement.dataset.theme = "dark";
  localStorage.clear();
});

afterEach(() => {
  cleanup();
});

test("switches themes and remembers the latest choice", () => {
  render(<ThemeToggle />);

  const toggle = screen.getByRole("button", { name: "切换浅色或深色模式" });
  fireEvent.click(toggle);

  expect(document.documentElement.dataset.theme).toBe("light");
  expect(document.documentElement.style.colorScheme).toBe("light");
  expect(localStorage.getItem("njau-course-planner-theme")).toBe("light");

  fireEvent.click(toggle);
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(localStorage.getItem("njau-course-planner-theme")).toBe("dark");
});
