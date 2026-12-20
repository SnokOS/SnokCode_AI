---
name: debug
description: "Use when the user types /debug or reports a bug, an error message, a stack trace, a crash, a failing test or unexpected behaviour and wants the cause found and fixed."
---

# Debug

Find the root cause, not just the symptom.

1. **Reproduce** - Get the exact error, stack trace and the command that triggers it. Run it yourself when possible. If it cannot be reproduced, say what is missing.
2. **Isolate** - Read the code at the top of the stack trace and its callers. Form two or three hypotheses ranked by likelihood.
3. **Test hypotheses** - Check each cheaply: read values, add a temporary log or assertion, run a smaller case, bisect with `git log` / `git bisect` for regressions. Change one thing at a time.
4. **Fix** - Make the smallest change that removes the cause. Add or update a test that fails before the fix and passes after.
5. **Confirm** - Re-run the original reproduction and the related tests. Remove temporary logging.

Explain the root cause in two or three sentences, show the fix, and state how you verified it. If several causes are plausible and you cannot tell which is right, list them and ask for the missing information instead of guessing.
