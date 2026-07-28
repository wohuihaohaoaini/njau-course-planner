"use client";

import { ChevronDown, LockKeyhole } from "lucide-react";
import { useEffect, useRef, useState, type FocusEvent } from "react";

import { ThemeToggle } from "./ThemeToggle";

export type StudentFlowStep = "SETUP" | "IMPORT" | "REVIEW" | "ANALYZING" | "RESULT";

type MenuKey = "training" | "analysis";

type MenuDefinition = {
  key: MenuKey;
  label: string;
  menuId: string;
  left: readonly string[];
  right: readonly string[];
};

const menus: readonly MenuDefinition[] = [
  {
    key: "training",
    label: "培养方案",
    menuId: "planner-navigation-training-menu",
    left: ["方案导入", "课程体系", "毕业要求"],
    right: ["通识教育要求", "培养方案建议修读"],
  },
  {
    key: "analysis",
    label: "课程分析",
    menuId: "planner-navigation-analysis-menu",
    left: ["导入成绩截图", "统一检查课程", "生成选课建议"],
    right: ["公共课程目录", "专业选修课", "规则说明"],
  },
];

const stepLabels: readonly [StudentFlowStep, string][] = [
  ["SETUP", "设置"],
  ["IMPORT", "导入"],
  ["REVIEW", "确认状态"],
  ["ANALYZING", "课程规划检查"],
  ["RESULT", "结果"],
];

function MenuColumn({ items }: { items: readonly string[] }) {
  return (
    <div className="planner-dropdown-column">
      {items.map((item) => (
        <button className="planner-dropdown-item" key={item} type="button">
          {item}
        </button>
      ))}
    </div>
  );
}

export function PlannerNavigation({ step }: { step: StudentFlowStep }) {
  const [persistentMenu, setPersistentMenu] = useState<MenuKey | null>(null);
  const [hoveredMenu, setHoveredMenu] = useState<MenuKey | null>(null);
  const openMenu = hoveredMenu ?? persistentMenu;
  const navigationRef = useRef<HTMLElement>(null);
  const trainingTriggerRef = useRef<HTMLButtonElement>(null);
  const analysisTriggerRef = useRef<HTMLButtonElement>(null);
  const suppressFocusOpenRef = useRef(false);
  const pointerActivationRef = useRef<{ menu: MenuKey; wasPersistent: boolean } | null>(null);

  useEffect(() => {
    function closeWhenOutside(event: Event) {
      if (event.target instanceof Node && !navigationRef.current?.contains(event.target)) {
        setPersistentMenu(null);
        setHoveredMenu(null);
      }
    }

    document.addEventListener("pointerdown", closeWhenOutside);
    document.addEventListener("focusin", closeWhenOutside);
    return () => {
      document.removeEventListener("pointerdown", closeWhenOutside);
      document.removeEventListener("focusin", closeWhenOutside);
    };
  }, []);

  function triggerRef(menu: MenuKey) {
    return menu === "training" ? trainingTriggerRef : analysisTriggerRef;
  }

  function handleFocus(event: FocusEvent<HTMLLIElement>, menu: MenuKey) {
    if (suppressFocusOpenRef.current) return;
    if (event.currentTarget.contains(event.target)) setPersistentMenu(menu);
  }

  function handleBlur(event: FocusEvent<HTMLLIElement>, menu: MenuKey) {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
    setPersistentMenu((current) => current === menu ? null : current);
    setHoveredMenu((current) => current === menu ? null : current);
  }

  function handleTriggerClick(event: React.MouseEvent<HTMLButtonElement>, menu: MenuKey) {
    const pointerActivation = event.detail > 0 && pointerActivationRef.current?.menu === menu
      ? pointerActivationRef.current
      : null;
    const wasPersistent = pointerActivation?.wasPersistent ?? persistentMenu === menu;
    pointerActivationRef.current = null;
    setHoveredMenu(null);
    setPersistentMenu(wasPersistent ? null : menu);
  }

  function handleEscape(event: React.KeyboardEvent<HTMLElement>) {
    if (event.key !== "Escape" || openMenu === null) return;
    event.preventDefault();
    event.stopPropagation();
    const trigger = triggerRef(openMenu).current;
    suppressFocusOpenRef.current = true;
    setPersistentMenu(null);
    setHoveredMenu(null);
    trigger?.focus({ preventScroll: true });
    suppressFocusOpenRef.current = false;
  }

  return (
    <nav
      aria-label="课程规划步骤"
      className="planner-navigation"
      ref={navigationRef}
      onKeyDown={handleEscape}
    >
      <div className="planner-navigation-primary">
        <div className="planner-navigation-brand">
          <p className="planner-navigation-brand-name">南农课程指南</p>
          <p className="planner-navigation-brand-caption">NJAU COURSE PLANNER</p>
        </div>

        <ul className="planner-navigation-menu">
          {menus.map((menu) => {
            const isOpen = openMenu === menu.key;
            return (
              <li
                className="planner-navigation-menu-group"
                data-menu={menu.key}
                key={menu.key}
                onBlurCapture={(event) => handleBlur(event, menu.key)}
                onFocusCapture={(event) => handleFocus(event, menu.key)}
                onMouseEnter={() => setHoveredMenu(menu.key)}
                onMouseLeave={() => setHoveredMenu((current) => current === menu.key ? null : current)}
              >
                <button
                  aria-controls={menu.menuId}
                  aria-expanded={isOpen}
                  className="planner-navigation-trigger"
                  ref={triggerRef(menu.key)}
                  type="button"
                  onClick={(event) => handleTriggerClick(event, menu.key)}
                  onPointerDown={() => {
                    pointerActivationRef.current = {
                      menu: menu.key,
                      wasPersistent: persistentMenu === menu.key,
                    };
                  }}
                >
                  <span>{menu.label}</span>
                  <ChevronDown aria-hidden="true" className="planner-navigation-chevron" data-open={isOpen} />
                </button>
                {isOpen ? (
                  <div
                    aria-label={`${menu.label}选项`}
                    className="planner-dropdown-panel"
                    data-align="end"
                    id={menu.menuId}
                    role="group"
                  >
                    <MenuColumn items={menu.left} />
                    <MenuColumn items={menu.right} />
                  </div>
                ) : null}
              </li>
            );
          })}
          <li className="planner-navigation-menu-group">
            <button className="planner-navigation-simple" type="button">使用说明</button>
          </li>
        </ul>

        <ThemeToggle />
        <span
          aria-label="课程数据仅在当前浏览器中处理"
          className="planner-navigation-lock"
          role="img"
          title="课程数据仅在当前浏览器中处理"
        >
          <LockKeyhole aria-hidden="true" />
        </span>
      </div>

      <ol aria-label="当前规划进度" className="planner-navigation-steps">
        {stepLabels.map(([value, label], index) => (
          <li className="planner-navigation-step" key={value}>
            {index > 0 ? <span aria-hidden="true" className="planner-navigation-step-separator">/</span> : null}
            <span aria-current={step === value ? "step" : undefined}>{label}</span>
          </li>
        ))}
      </ol>
    </nav>
  );
}
