---
name: deep-research
description: "Use when the user types /deep-research or asks for thorough, sourced research on a topic: several search angles, cross-checked sources and a written report with citations."
---

# Deep research

Produce a verified report, not a summary of the first result.

1. **Frame** - Restate the question, the scope and what a good answer contains. Split it into three to six angles (definitions, current state, numbers, opposing views, recent changes, primary sources).
2. **Search** - Run WebSearch for each angle with different wording. Independent angles may be given to parallel sub-agents (Task tool). Prefer primary sources (official sites, papers, standards) over aggregators.
3. **Read** - Open the best pages with WebFetch; do not rely on search snippets for facts or numbers.
4. **Cross-check** - A claim counts as established only when two independent sources agree. Record disagreements and dates; flag anything older than two years on a fast-moving topic.
5. **Write** - Report with: short answer first, key findings, evidence table (claim, source, URL, date), open questions, and confidence for each conclusion. Cite every fact; never invent a source or quote.
6. Keep quotations short and attribute them. If sources are thin or conflicting, say so.
