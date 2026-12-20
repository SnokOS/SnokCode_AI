---
name: code-review
description: "Use when the user types /code-review or asks to review code, a diff, a branch, a pull request or recent changes for bugs, security problems, performance and style."
---

# Code review

Review the requested code (a path, the current diff, or a branch compared with main). If nothing is specified, review `git diff` and staged changes.

For each file, read the whole changed area and its callers before judging. Look for, in this priority order:
1. **Correctness** - logic errors, off-by-one, null/undefined handling, wrong conditions, race conditions, resource leaks.
2. **Security** - injection, unsafe deserialization, path traversal, missing authorization, secrets in code, unvalidated input.
3. **Reliability** - error handling, retries, timeouts, behaviour on bad input.
4. **Performance** - needless loops or queries, blocking calls, memory growth.
5. **Maintainability** - naming, duplication, dead code, missing tests for new behaviour.

Output: a list of findings, each with severity (blocker / important / minor), file and line, what is wrong, why it matters, and a concrete fix. Do not report style nitpicks as blockers. End with a one-line verdict (approve / approve with changes / needs work) and what tests are missing. Only edit code if the user asks you to apply the fixes.
