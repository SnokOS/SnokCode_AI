---
name: performance-optimizer
description: "Use when the user asks to speed up code, reduce memory or load time, profile a slow function, optimise queries or find a performance bottleneck."
---

# Performance optimizer

Measure first, change second.

1. Define the metric (latency, throughput, memory, bundle size) and a repeatable benchmark. Record the baseline number.
2. Profile to find the real hotspot (language profiler, timing logs, `EXPLAIN` for queries). Do not optimise by guesswork.
3. Fix the biggest cost first: algorithmic complexity, repeated work that can be cached, N+1 queries, unnecessary allocations, blocking I/O, oversized assets.
4. Change one thing at a time and re-measure. Keep a change only if the number improves meaningfully and the tests still pass.
5. Report a before/after table and the trade-offs (complexity, memory, readability). Leave readable code over micro-optimisations that gain nothing measurable.
