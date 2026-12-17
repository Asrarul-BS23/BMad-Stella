<!-- Powered by Stella AI Team -->

# Backend Security Checklist

Execute this checklist against the backend files in the audit scope (the files the spec changed).

[[LLM: INITIALIZATION INSTRUCTIONS - BACKEND SECURITY AUDIT

You are auditing backend files scoped to an implementation plan. Mark each item [PASS], [FAIL], or [N/A].

- [PASS] only after reading the code and confirming the condition is met — never assume
- [FAIL] requires: file path, line number, exact offending snippet, severity (CRITICAL / HIGH / MEDIUM / LOW), and required fix
- [N/A] requires a one-sentence reason why the item structurally cannot apply to the scoped files — do not use N/A to avoid difficult checks
- Every item carries **[Must]** or **[Should]**. A [Must] item is evaluated on every change. A [Should] item is evaluated when the scoped files contain the kind of code it names; when they do not, it is [N/A] with the one-sentence reason

Work through each section in order. No item may be left unevaluated.]]

## 1. AUTHORIZATION COVERAGE

[[LLM: Check every endpoint, handler, and CQRS request declaration in scope. Look for an explicit permission or role gate — not just an authentication marker with no role or permission attached.]]

- [ ] Every endpoint and handler has an explicit permission or role check — authentication-only (e.g., `[Authorize]` with no role/permission) does not satisfy this for privileged operations.
- [ ] No endpoint or handler has its authorization attribute commented out.
- [ ] Every intentionally public endpoint has an explicit anonymous-access marker with a documented reason — no silent unauthenticated access.
- [ ] No CQRS handler or equivalent request object performing a privileged operation is missing a permission or role attribute — absence of an attribute must not mean open access.

---

## 2. ROLE & PERMISSION CORRECTNESS

[[LLM: For each auth attribute in scope, verify the permission or role value exists in the project's registry, enum, or role store. Evaluate AND vs. OR logic and ownership enforcement against the operation type.]]

- [ ] Privileged role checks use a strongly-typed value, enum constant, or explicit policy name — not substring or naming convention matching (e.g., `role.Contains("Admin")`).
- [ ] Read operations accessing other users' records require a broader or distinct permission from write operations on own records.
- [ ] Write, update, and delete operations on user-owned resources enforce ownership verification in addition to the permission check.
- [ ] AND vs. OR logic in multi-permission combinations matches the business rule — OR where any single permission suffices, AND where all are required.
- [ ] Every permission or role value referenced in the scoped files exists in the project's permission registry, enum, or role store.

---

## 3. AUTH PIPELINE INTEGRITY

[[LLM: Trace the auth execution path for each handler in scope. Check for direct service or repository calls that bypass the auth gate, multiple auth systems, and how auth exceptions are mapped in the global error handler.]]

- [ ] Every execution path to sensitive business logic or data access passes through the centralized auth gate — no direct service or repository call bypasses it.
- [ ] If multiple auth systems coexist, both read from the same permission source and evaluate permissions with identical logic — a permission granted in one system is not denied in another.
- [ ] Authorization failures return HTTP 403 Forbidden — they are not caught by a generic exception handler and surfaced as HTTP 500.

---

## 4. AUTH CONTEXT INTEGRITY

[[LLM: Inspect all code in scope that extracts user identity, roles, or permissions from a token, session, or header. Check for null/missing-value guards and for session or token invalidation logic.]]

- [ ] Every auth context value extracted from a token, session, or header (user ID, tenant ID, role, etc.) is guarded against null or missing values — a missing value must fail authorization, not silently default to zero, empty, or anonymous.
- [ ] Permission and role changes are reflected within a bounded session window — the auth context (token, session, or cache) has an explicit expiry or invalidation mechanism and does not persist stale access indefinitely.

---

## 5. INPUT AND INJECTION

[[LLM: Take every value in scope that comes from the request — route, query string, body, header, cookie, uploaded file name — and follow it to where it is used. An item fails where the value reaches the sink with nothing between it and the sink that stops it being read as syntax.]]

- [ ] **[Must]** Every SQL, ORM-raw, NoSQL or LDAP query in scope passes request values as bound parameters — no request value is concatenated or interpolated into query text (`FromSqlRaw($"... {id}")`, `ExecuteSqlRaw`, a string-built `WHERE`, a template literal in a driver call).
- [ ] **[Must]** No request value becomes part of an OS command, shell line or process start (`Process.Start`, `exec`, `spawn`, `system`). Where a request value must be passed, it is a separate argument, never inside the command string.
- [ ] **[Must]** A request value that selects a column, table, sort field, sort direction or query fragment is matched against a fixed allowlist of permitted values first — it is never used as the identifier directly.
- [ ] **[Must]** Every request field the code binds is one the caller may set: the handler binds a request-specific DTO, or explicitly ignores the server-owned fields (`Id`, `Role`, `OwnerId`, `TenantId`, `Price`, `Status`, `IsApproved`). A domain entity or database model is never bound straight from the request body.
- [ ] **[Must]** Every request string written to a log line, response header, email header or generated file name has newlines and control characters stripped or encoded.
- [ ] **[Should]** Request data is deserialized into a fixed target type, with no type chosen by the payload (no `TypeNameHandling.All` or `Auto`, no `BinaryFormatter`, no `yaml.load` or `pickle` on untrusted input).
- [ ] **[Should]** Every regular expression applied to a request value either has no nested or overlapping quantifier over attacker-chosen text, or runs with an explicit timeout.

---

## 6. UNTRUSTED PATHS, URLS AND FILES

[[LLM: Only for scoped files that build a file path, fetch a URL, accept an upload or return a redirect. Check the order of operations: a check that runs before decoding, joining or resolving does not protect the value that is finally used.]]

- [ ] **[Must]** A file path built from a request value is resolved to its full path and then verified to stay inside the intended folder — not merely joined with `Path.Combine`, `path.join` or concatenation.
- [ ] **[Must]** An uploaded file is stored under a server-generated name; the caller's file name is never used as the stored path, and the caller's declared content type is not trusted to decide how the file is stored or served.
- [ ] **[Should]** Every upload enforces a maximum size and an allowlist of permitted extensions or content types on the server, not only in the client.
- [ ] **[Should]** A URL taken from the request and then fetched by the server is checked against an allowlist of hosts or schemes before the call, and redirects from that call are not followed without the same check (SSRF).
- [ ] **[Should]** Every redirect target returned to the caller is a relative path or an allowlisted absolute URL — never the raw value of a `returnUrl`-style parameter.

---

## 7. DATA EXPOSURE

[[LLM: For each thing the scoped code returns, logs, caches or sends to a third party, name its fields and ask who may read that place. An item fails where a field is secret, personal or another user's and the audience is wider than those who may see it.]]

- [ ] **[Must]** Responses are built from a response DTO with named fields — a domain entity, ORM model or full database row is never returned directly.
- [ ] **[Must]** No response, log line or exception message in scope carries a password, password hash, token, API key, connection string, full card number or other secret.
- [ ] **[Must]** An error returned to the caller carries a generic message and an identifier — no stack trace, SQL text, file system path or inner exception detail.
- [ ] **[Must]** No secret (connection string, API key, token, password, signing key) is a string literal in the scoped files; secrets are read from configuration or a secret store.
- [ ] **[Must]** Every query reading user-owned or tenant-owned data filters by the owner or tenant taken from the auth context — lists, searches, exports, counts and reports are filtered the same way as a single-record read.
- [ ] **[Should]** A cache key, memoized value or shared static holding user- or tenant-specific data includes the user or tenant identifier.

---

## 8. FAILURE BEHAVIOR AND LIMITS

[[LLM: For each protection on the changed path, ask what happens when it throws, times out or meets a missing value. An item fails where that path ends in allow, continue or a default value instead of deny.]]

- [ ] **[Must]** Every `catch` around an authorization, validation, signature, token or payment check denies or re-throws — it never logs and continues, returns a default, or treats the failure as success.
- [ ] **[Must]** A permission, role, ownership or token lookup that returns null, empty or an unknown value denies the request.
- [ ] **[Should]** Every endpoint returning a list clamps the page size to a server-side maximum, whatever the caller asks for.
- [ ] **[Should]** A new unauthenticated or public endpoint (sign-in, token, password reset, search, upload, export) has rate limiting or lockout applied.
- [ ] **[Should]** A change to money, stock, status or a one-time token is made inside a transaction or with an atomic conditional update, so two concurrent requests cannot both pass the check.
- [ ] **[Should]** An operation that can arrive twice (payment, order, webhook, retry) is guarded by an idempotency key or a unique constraint.

---

## 9. SESSION, CSRF AND CRYPTOGRAPHY

[[LLM: Only for scoped files that set cookies, issue or verify tokens, hash passwords, or call a cryptographic API. Judge the algorithm and the source of randomness, not the naming.]]

- [ ] **[Must]** A cookie-authenticated state-changing endpoint (POST, PUT, PATCH, DELETE) requires an anti-forgery token, or its cookie is `SameSite=Strict` or `Lax` and the endpoint cannot be reached cross-site.
- [ ] **[Must]** Every auth or session cookie set in scope has `HttpOnly`, `Secure` and an explicit `SameSite` value.
- [ ] **[Should]** Passwords are hashed with a slow, salted algorithm (Argon2, bcrypt, scrypt, or PBKDF2 at a current iteration count) — never MD5, SHA-1, or a bare SHA-256.
- [ ] **[Should]** Tokens, reset codes and identifiers that must be unguessable come from a cryptographic generator (`RandomNumberGenerator`, `crypto.randomBytes`), not `Random` or `Math.random`, and secret values are compared with a fixed-time comparison.
- [ ] **[Should]** No code in scope disables TLS certificate validation or accepts any certificate.

---

## Final Assessment

[[LLM: FINAL SECURITY AUDIT SUMMARY

After completing all checklist items:

1. Count totals: PASS, FAIL, N/A across all 9 sections
2. List every FAIL grouped by section with severity, location, and required fix
3. State the highest severity level found (CRITICAL / HIGH / MEDIUM / LOW / NONE)
4. Confirm: "All checklist items evaluated. No item skipped."
5. Do not write to the plan file — the task will handle that

Every PASS must be based on having read the code, not assumed.]]

- [ ] I, the Security Agent, confirm that every checklist item above has been evaluated against the scoped files, no item has been silently skipped, and every FAIL includes an exact file:line location and severity classification.
