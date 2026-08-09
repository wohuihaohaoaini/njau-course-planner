"use client";

import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode, type RefObject } from "react";


type Props = {
  children: ReactNode;
  closeLabel: string;
  eyebrow: string;
  initialFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
  open: boolean;
  returnFocusRef?: RefObject<HTMLElement | null>;
  title: string;
  titleId: string;
};

export function PlannerDialog({
  children,
  closeLabel,
  eyebrow,
  initialFocusRef,
  onClose,
  open,
  returnFocusRef,
  title,
  titleId,
}: Props) {
  const onCloseRef = useRef(onClose);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    (initialFocusRef?.current ?? closeButtonRef.current)?.focus();

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onCloseRef.current();
      window.setTimeout(() => returnFocusRef?.current?.focus(), 0);
    }

    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [initialFocusRef, open, returnFocusRef]);

  function close() {
    onCloseRef.current();
    window.setTimeout(() => returnFocusRef?.current?.focus(), 0);
  }

  if (!open) return null;

  return (
    <div
      className="planner-dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section
        aria-labelledby={titleId}
        aria-modal="true"
        className="planner-dialog"
        role="dialog"
      >
        <div className="planner-dialog-header">
          <div>
            <p className="planner-dialog-eyebrow">{eyebrow}</p>
            <h2 id={titleId}>{title}</h2>
          </div>
          <button
            aria-label={closeLabel}
            className="planner-dialog-close"
            ref={closeButtonRef}
            type="button"
            onClick={close}
          >
            <X aria-hidden="true" />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
