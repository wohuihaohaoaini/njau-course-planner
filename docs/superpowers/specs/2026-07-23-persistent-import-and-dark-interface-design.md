# Persistent Import And Dark Interface Design

## Status

Approved on 2026-07-23. This document replaces the previously explored multi-palette theme direction.

## Goals

- Let a student import transcript screenshots over several separate file selections while reusing the trusted table layout learned from the first screenshot.
- Treat every imported transcript row as a completed course. Remove the current-term-selected path.
- Delay ordinary course correction until one final review step.
- Restyle the application as a dark-only, Claude-inspired student work surface.
- Add restrained navigation motion, state micro-animations, and static line illustrations without distracting from course data.

## Non-Goals

- Do not analyze grades or use grade values in recommendations.
- Do not require or infer course codes because NJAU transcript screenshots do not contain them.
- Do not include university-mandated internship content in this phase.
- Do not claim that a curriculum-plan semester proves that a course is actually offered in the selected semester.
- Do not add multiple color palettes, a light theme, or a theme switcher.
- Do not persist transcript images, OCR text, or personal course data on the server.

## Import Session

The first screenshot containing a valid NJAU table header establishes a trusted OCR layout. The browser keeps that layout inside one local import session. Later file selections may contain continuation screenshots without a header and are projected with the saved layout.

An import session begins when the user selects the first file. It ends when the user clears the import, confirms the final imported candidates, leaves the import component, or the component unmounts. OCR worker resources and the trusted layout are released together.

A failed later screenshot does not erase a previously trusted layout. If the first usable screenshot has no recognizable header, the UI shows a blocking message asking for a screenshot containing the full header. The user can then add a correct first page without reloading the site.

The OCR session interface owns layout continuity. React components do not serialize OCR coordinates or duplicate projection logic. The session exposes a method that appends images to its current layout context and returns only the result for that selection.

## Import Interface

The import panel has one source: completed courses. The `本学期已选` control and source selector are removed.

The panel reports:

- how many screenshots were added;
- how many course rows were recognized;
- whether a trusted header has been established;
- which files failed in a blocking or actionable way.

Ordinary low-confidence fields do not create a long list of repeated warning banners. Imported rows proceed to one final review screen. Duplicate rows are merged before review, with source references retained.

The primary command is `完成导入，统一检查`. The reset command is `清空重新导入`. The upload area changes from `添加成绩截图` to `继续添加成绩截图` after the first successful selection.

## Final Review

The existing review step remains the only normal human-review gate. It lets the student edit:

- course name;
- credits;
- academic term;
- course attribute;
- course system.

Courses requiring attention are grouped first, but every row remains editable. Course code and grade controls are absent. The user confirms once, and analysis starts only after this confirmation.

## Privacy

The interface explains that files are processed on the current device and are not stored by the website. Image objects, OCR word arrays, and worker state are released when the session ends. No transcript file is uploaded to the API.

## Dark Visual System

The application is dark-only. Core tokens:

- page background: `#171715`;
- raised surface: `#1C1C1A`;
- menu surface: `#222220`;
- primary text: `#F1F0EB`;
- secondary text: `#A09E97`;
- muted text: `#79776F`;
- divider: `#393833`;
- primary button background: `#E8E4DC`;
- primary button text: `#1B1B19`.

Editorial headings use a Chinese-capable serif stack. Interface copy and controls use the existing sans-serif stack. Letter spacing remains `0`. Controls use restrained radii of 6-8px and thin borders. Data sections are unframed bands or divided columns rather than nested cards.

## Navigation

The top navigation provides a small set of student-oriented groups such as `培养方案`, `课程分析`, and `使用说明`. Desktop dropdowns open on hover and keyboard focus. Each dropdown:

- uses two columns with a vertical divider;
- fades in while moving down approximately 8px;
- rotates the chevron to indicate the open state;
- uses a subtle shadow and thin border;
- stays open while focus remains inside it.

Mobile navigation uses explicit buttons and click-to-expand behavior. Hover is never required to reach a destination.

## Motion

Motion communicates state rather than decorating continuously:

- page sections rise and fade in once on step changes;
- dropdown opacity and position transition over roughly 360-520ms;
- an announcement icon tilts once when an important notice appears;
- an upload cloud rises once when a file selection starts or succeeds;
- an open-book/check icon completes once when analysis is ready.

All motion is disabled or reduced under `prefers-reduced-motion: reduce`. Layout dimensions remain stable throughout animations.

## Static Illustrations

Three or four monochrome line illustrations occupy genuine blank space:

- an ecology motif combining a leaf, soil layers, and a water drop near the main introduction;
- stacked transcript pages in the import empty state;
- an open book, path, and compass near analysis results;
- a six-part academic motif near general-education progress when space permits.

Illustrations use gray-white strokes with low contrast, are marked `aria-hidden="true"`, and disappear on narrow screens where they would compete with course data. They are never placed behind tables or controls.

## Offering Language

Curriculum-derived output uses language such as `培养方案建议修读`. Only imported and versioned course-catalog data may produce `已确认本学期开设`. When current offering data is unavailable, the interface says so directly and continues to provide curriculum guidance without implying live availability.

## Testing

- Unit-test OCR layout reuse across separate append calls and reset/termination behavior.
- Component-test repeated file selections, removal of the current-selection source, blocking first-page errors, reset, and final confirmation.
- Component-test keyboard and pointer navigation behavior.
- Verify dark tokens, stable responsive layout, reduced-motion behavior, and absence of horizontal overflow.
- Run the complete web test suite, lint, production build, and browser screenshots at desktop and mobile widths.

