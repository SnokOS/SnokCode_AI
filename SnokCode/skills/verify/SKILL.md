---
name: verify
description: "Use when the user types /verify or asks to confirm that a change really does what was asked in the running application, not just that the code compiles or tests pass."
---

# Verify

Prove the change works from the user's point of view.

1. **Restate the requirement** as two to five concrete acceptance checks (input -> expected visible result). If the user did not give them, derive them from the request and show them.
2. **Run the app** (use the `run` skill) with the change in place.
3. **Exercise each check** the way a user would: call the endpoint with `curl`, run the CLI with real arguments, request the page and inspect the HTML, or run the relevant script. Capture the actual output.
4. **Compare** actual with expected. Also try one failure case and one edge case (empty input, large input, missing field).
5. **Run the automated tests** that cover the area and report the counts.
6. **Report** a table: check, expected, actual, PASS/FAIL. Quote real output. Anything you could not check (needs a browser, credentials, hardware) is listed as NOT VERIFIED, never as passed.

If a check fails, say so first, show the evidence, and offer to fix it.
