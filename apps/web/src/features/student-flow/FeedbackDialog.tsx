"use client";

import { Copy, ExternalLink } from "lucide-react";
import { useRef, type RefObject } from "react";

import { PlannerDialog } from "./PlannerDialog";


const feedbackEmail = "duibuqiqinaide@gmail.com";
const feedbackSubject = "南农选课辅助指南反馈";

function legacyCopy(text: string) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.readOnly = true;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  textarea.setSelectionRange(0, text.length);

  try {
    return document.execCommand?.("copy") ?? false;
  } finally {
    textarea.remove();
  }
}

type Props = {
  onClose: () => void;
  onCopyResult: (copied: boolean) => void;
  open: boolean;
  returnFocusRef: RefObject<HTMLElement | null>;
};

export function FeedbackDialog({ onClose, onCopyResult, open, returnFocusRef }: Props) {
  const emailInputRef = useRef<HTMLInputElement>(null);

  async function copyEmail() {
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(feedbackEmail);
        copied = true;
      }
    } catch {
      // Clipboard writes often fail on HTTP; the legacy path still works there.
    }

    if (!copied) copied = legacyCopy(feedbackEmail);
    if (!copied) {
      emailInputRef.current?.focus();
      emailInputRef.current?.select();
    }
    onCopyResult(copied);
  }

  return (
    <PlannerDialog
      closeLabel="关闭反馈窗口"
      eyebrow="联系开发者"
      initialFocusRef={emailInputRef}
      onClose={onClose}
      open={open}
      returnFocusRef={returnFocusRef}
      title="提交反馈或 Bug"
      titleId="feedback-dialog-title"
    >
      <p className="planner-dialog-description">
        请在邮件中说明遇到的页面、操作步骤和问题现象。不要发送教务系统密码或身份证等敏感信息。
      </p>
      <label className="planner-dialog-field">
        反馈邮箱
        <input
          aria-label="反馈邮箱"
          readOnly
          ref={emailInputRef}
          value={feedbackEmail}
          onClick={(event) => event.currentTarget.select()}
          onFocus={(event) => event.currentTarget.select()}
        />
      </label>
      <div className="planner-dialog-actions">
        <button type="button" onClick={() => void copyEmail()}>
          <Copy aria-hidden="true" />
          复制邮箱
        </button>
        <a href={`mailto:${feedbackEmail}?subject=${encodeURIComponent(feedbackSubject)}`}>
          <ExternalLink aria-hidden="true" />
          打开邮箱应用
        </a>
      </div>
    </PlannerDialog>
  );
}
