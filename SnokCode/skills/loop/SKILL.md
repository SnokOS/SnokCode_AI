---
name: loop
description: "Use when the user types /loop or wants a task repeated until a condition is met, such as run the tests and fix failures until they all pass, or retry until the build is green."
---

# Loop

Repeat a cycle until a stated condition is true, with hard limits.

1. Agree the **goal condition** (for example "all tests pass" or "build exits with code 0") and a **maximum number of iterations** (default 8).
2. Each iteration: run the check, read the output, decide the smallest change that moves toward the goal, apply it, run the check again.
3. After each iteration write one line: iteration number, what failed, what you changed, new result.
4. Stop immediately when the goal is met, when the same failure repeats three times with no progress, or at the limit. Never loop on a failure you do not understand; explain it and ask.
5. Final report: iterations used, final status, files changed, anything still failing.

Do not weaken the check (skipping tests, loosening assertions) just to reach the goal.
