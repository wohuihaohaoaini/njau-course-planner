"use client";

import { Moon, Sun } from "lucide-react";

type Theme = "dark" | "light";

const storageKey = "njau-course-planner-theme";

function currentTheme(): Theme {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

export function ThemeToggle() {
  function toggleTheme() {
    const nextTheme = currentTheme() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = nextTheme;
    document.documentElement.style.colorScheme = nextTheme;
    localStorage.setItem(storageKey, nextTheme);
  }

  return (
    <button
      aria-label="切换浅色或深色模式"
      className="planner-theme-toggle"
      title="切换浅色或深色模式"
      type="button"
      onClick={toggleTheme}
    >
      <Sun aria-hidden="true" className="planner-theme-icon planner-theme-icon-light" />
      <Moon aria-hidden="true" className="planner-theme-icon planner-theme-icon-dark" />
    </button>
  );
}
