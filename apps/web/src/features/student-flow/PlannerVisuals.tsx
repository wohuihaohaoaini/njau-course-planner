import {
  BookOpen,
  BookOpenCheck,
  CloudUpload,
  Compass,
  FileText,
  Leaf,
  Megaphone,
} from "lucide-react";

type MotionGlyphProps = {
  variant: "notice" | "upload" | "complete";
};

const motionIcons = {
  notice: Megaphone,
  upload: CloudUpload,
  complete: BookOpenCheck,
} as const;

export function MotionGlyph({ variant }: MotionGlyphProps) {
  const Icon = motionIcons[variant];
  return (
    <span aria-hidden="true" className="planner-motion-glyph" data-variant={variant}>
      <Icon />
    </span>
  );
}

type LineArtProps = {
  variant: "path" | "transcript" | "general";
};

export function PlannerLineArt({ variant }: LineArtProps) {
  if (variant === "transcript") {
    return (
      <span aria-hidden="true" className="planner-line-art" data-variant={variant}>
        <FileText className="planner-line-art-primary" />
        <BookOpenCheck className="planner-line-art-secondary" />
      </span>
    );
  }

  if (variant === "general") {
    return (
      <span aria-hidden="true" className="planner-line-art" data-variant={variant}>
        <BookOpen className="planner-line-art-primary" />
        <Compass className="planner-line-art-secondary" />
      </span>
    );
  }

  return (
    <span aria-hidden="true" className="planner-line-art" data-variant={variant}>
      <Compass className="planner-line-art-primary" />
      <Leaf className="planner-line-art-secondary" />
    </span>
  );
}
