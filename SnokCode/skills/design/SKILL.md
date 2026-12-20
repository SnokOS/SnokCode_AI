---
name: design
description: "Use when the user types /design or asks for a user-interface prototype, mockup, screen, landing page or visual layout."
---

# Design

Create a UI prototype the user can open immediately.

1. Ask at most one question if the purpose is unclear (who uses it, what the main action is); otherwise state your assumption.
2. If the `snok-designer-v1` skill is enabled, read it and follow its design system for colours, shapes and layout. Otherwise choose one coherent palette, one type scale and consistent spacing.
3. Build a **single self-contained HTML file** (inline CSS and a little JavaScript, no external requests) in the workspace, for example `prototype.html`. Make it responsive and usable in light and dark mode.
4. Include realistic content, not lorem ipsum; show hover, focus, empty and error states for key components.
5. Check accessibility basics: contrast, labels on inputs, keyboard focus, sensible heading order.
6. Tell the user the file name and how to open it, list the design decisions in three bullets, and offer variations.
