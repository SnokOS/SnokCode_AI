---
name: workflow-authoring
description: "Use when the user types /workflow-authoring or asks to design a multi-step or multi-agent workflow for a task too large for one conversation: plan the stages, split work across sub-agents, run steps in sequence or in parallel."
---

# Workflow authoring

Turn a large task into a workflow of small, checkable stages. Sub-agents are launched with the Task tool.

Building blocks:
- **agent** - one sub-agent with one focused instruction and a clear deliverable (a single Task call).
- **pipeline** - stages in order, each receiving the previous stage's result (sequential Task calls).
- **parallel** - independent stages at the same time (several Task calls in the same message).

Steps:
1. Restate the goal and the final deliverable. List the stages, and mark which depend on which.
2. For every stage write its instruction, its input, and its expected output format, so results can be combined without guessing.
3. Put independent stages in parallel; keep anything that edits the same files sequential, never parallel.
4. Add a **review** stage at the end that checks the combined result against the goal.
5. Show the workflow as a short diagram (text) and ask for approval before running when it will modify files.
6. Run it, collect results, resolve conflicts, and report stage by stage what happened.

Keep each sub-agent's task small enough to finish in one go, and never hand a sub-agent secrets it does not need.
