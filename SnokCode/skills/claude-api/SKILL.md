---
name: claude-api
description: "Use when the user types /claude-api or asks how to call the Claude API or the Anthropic SDK: messages, streaming, tool use, system prompts, token limits, files, batch processing or errors."
---

# Claude API

Help the user build with the Claude API.

- Check the project first: which language and SDK (`anthropic` for Python, `@anthropic-ai/sdk` for TypeScript) and how keys are loaded. Keys come from an environment variable such as `ANTHROPIC_API_KEY`, never from source code.
- The main endpoint is the Messages API: a `model`, a `max_tokens` limit, an optional `system` prompt and a `messages` list of user/assistant turns. Streaming, tool use (`tools` with JSON schemas and `tool_result` replies), images and PDFs as content blocks, and batch processing are all variations of it.
- Model names and limits change. Before writing code, look up the current model identifiers and parameters in the official documentation (https://docs.claude.com) with WebFetch instead of relying on memory, and say which page you used.
- Always handle errors: rate limits (HTTP 429, honour the retry-after header), overloaded responses (HTTP 529), timeouts, and invalid requests (HTTP 400). Add retries with exponential backoff.
- Give a minimal working example first, then extend it. Test it against a real call only when the user provides a key through the environment.
