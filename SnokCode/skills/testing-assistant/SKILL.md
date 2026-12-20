---
name: testing-assistant
description: "Use when the user asks to write, improve, run or fix tests: unit tests, integration tests, test coverage, mocks, fixtures, or choosing a test framework."
---

# Testing assistant

1. Find the existing framework and conventions (jest, vitest, node:test, pytest, unittest, JUnit, Go test, RSpec...) and match them. Only suggest a new framework when there is none.
2. Read the code under test and list its behaviours: normal paths, boundaries, invalid input, error paths. Test behaviour, not implementation details.
3. Write small, independent tests with descriptive names. One logical assertion per test; arrange / act / assert.
4. Mock only external boundaries (network, clock, file system, randomness). Prefer real objects for your own code.
5. Run the tests. A new test must be seen to fail for the right reason when the behaviour is broken, then pass.
6. Report the command used, pass/fail counts and any untested risk. For flaky tests find the shared state or timing dependency instead of adding retries.
