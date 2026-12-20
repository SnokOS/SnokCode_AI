---
name: api-designer
description: "Use when the user asks to design or review a REST or GraphQL API: endpoints, resources, schemas, status codes, pagination, versioning, authentication or an OpenAPI document."
---

# API designer

1. Clarify the resources and who calls the API (browser, mobile, service). List the main use cases.
2. **REST**: nouns for resources, plural collection names, correct verbs (GET read, POST create, PUT/PATCH update, DELETE remove), meaningful status codes (200, 201, 204, 400, 401, 403, 404, 409, 422, 429), a consistent error body, pagination (cursor for large sets), filtering and sorting, idempotency for retries, versioning (`/v1` or header).
3. **GraphQL**: model the domain as types, keep queries shallow, use input types and connection-style pagination, guard against expensive queries with depth/complexity limits, return typed errors.
4. Authentication and authorisation per endpoint; rate limits; input validation at the boundary.
5. Deliver an OpenAPI 3 (or GraphQL SDL) file plus three example requests and responses. Point out breaking-change risks.
