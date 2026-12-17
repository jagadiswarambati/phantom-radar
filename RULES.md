# RULES.md — Standing rules for the coding agent (v3)

Place this file at the repository root. Load it as the workspace rule / system instruction for Antigravity (or paste it at the top of the session) **before every prompt in `PROMPT.md`**. These rules override convenience.

## A. Truthfulness (highest priority)
1. Never state that something works, is secure, is fast, or scores X unless you ran the command in this session and saw the output. Quote the command and the real output in `docs/EVIDENCE.md`.
2. Never invent metrics, dataset facts, library versions, URLs or API behaviour. If unknown, write `UNKNOWN` and say how to find out.
3. Results on synthetic data must be labelled `synthetic` everywhere (code, docs, UI).
4. If a test fails, say it fails. Do not weaken, skip, or delete a test to get green. If a test is wrong, explain why in the commit message and fix it properly.
5. If a requirement cannot be met, stop and report it with options. Do not silently reduce scope.
6. Every prompt ends with a **Report** in this shape: *Done / Not done / Evidence (commands + outputs) / Risks / Next*.

## B. Scope and process
7. One prompt = one layer. Do not start the next layer. Do not refactor unrelated code.
8. Read the existing code and docs before editing. Prefer extending to rewriting.
9. Small commits, imperative messages, each leaving the repo green (`make test` passes).
10. Before adding a dependency: justify it in one line, check it is maintained, pin the version, run the audit command.
11. No placeholder code, `TODO` without an issue entry, commented-out blocks, or fake data presented as real.
12. Ask the user (stop) only when blocked by a decision that cannot be reasonably defaulted; otherwise choose the documented default and record an ADR.

## C. Architecture
13. Backend dependency direction: routers → services → (repositories, engine, domain). `engine/` imports nothing from `app/`. Enforced by import-linter.
14. Routers are thin: validate, call one service, map to a response schema. No SQL, no business logic in routers.
15. DB models are never returned from the API; use explicit response schemas (allow-lists).
16. All configuration through one typed settings module; no `os.environ` elsewhere; no magic numbers in engine code (use the config object).
17. Engine functions are pure and deterministic (explicit seeds, no clocks, no I/O).
18. Extension points are registries (ingest adapters, detectors/features, objectives, views). New behaviour = new module + registration + test + doc line.
19. Public functions have type hints and docstrings stating units and invariants. `mypy --strict` and `ruff` clean. TypeScript `strict`, no `any` without a comment explaining why.

## D. Security
20. Deny by default. Every route declares its required role and store scope.
21. Store-level isolation: every store-scoped repository method requires a `Scope` object (Phase A). After the Postgres step (Phase B) it is also enforced by row-level security, with a test proving the database blocks cross-store reads even if the application check is removed. Until Phase B is done, docs must say isolation is application-level only.
22. Passwords: Argon2id only. Sessions: opaque random ids (not JWT), only a hash stored server-side, HttpOnly cookie, idle and absolute timeouts, new id on login. CSRF: custom header plus Origin check on mutating requests. No open sign-up: access only by single-use invite code or admin-approved request; nobody picks their own role or store.
23. Parameterised queries only. Strict Pydantic models, `extra="forbid"`, length limits, enums.
24. No secrets, tokens, or personal data in logs, errors, git history, or the client bundle. `.env.example` only.
25. Uploads: size cap, content sniffing, row/column limits, quarantine on failure, hash and store immutable. Exports neutralise CSV-injection characters.
26. Security headers and CSP as specified in README §6; CSP without `unsafe-inline`.
27. Never log or print a secret while debugging. Never disable TLS verification, CORS, CSRF, or RLS "temporarily".

## E. Engine correctness
28. The list for day *t* uses only data from days before *t*. The perturbation (causality) test must pass.
29. "No record" is not zero. Stock-out days are not phantom evidence.
30. At most 20 listed per store per day. Low-confidence slots stay empty.
31. Incremental update must equal full replay (tested).
32. Learned components (Phase C only) are gated: ON only if they beat the baseline filter on time-split validation; the gate result is written to `reports/`.
33. All model changes are judged by the backtest harness, never by eyeballing.

## F. Frontend
34. One persistent WebGL canvas; instanced meshes; no per-frame React state; update uniforms and transforms through refs.
35. Quality tiers (`high`/`medium`/`low`/`static`) and an automatic downgrade on slow frames. `prefers-reduced-motion` and no-WebGL fallbacks are mandatory.
36. Every fact shown only in 3D must also exist as DOM text.
37. No layout shift from late fonts/images; reserve space. Dispose Three.js resources on unmount.
38. Mobile first for Verify mode. Touch targets ≥ 44 px. Test at 360×800 and 390×844.
39. Design tokens in one place; no hard-coded colours in components.
40. Performance numbers are measured (Lighthouse CI, Playwright traces, frame-time capture) and recorded with device/browser; software-GL headless numbers are labelled as such.

## F2. Visual design (binding)
- Bright, warm, light-theme base. No purple, violet or indigo-to-magenta hues; no gradient blobs, gradient text or gradient buttons; no neon glow; no glassmorphism; no emoji icons; no stock illustrations; no lorem ipsum.
- Use the colour system and type system in README §7.3–7.4. Contrast ratios are computed by a script in CI, not judged by eye.
- Retail-native vocabulary (price tags, barcode stripes, stamped labels, boxes); copy uses real figures and plain verbs, never "seamless", "powerful", "revolutionary".
- Every visual prompt ends with screenshots at 1440×900 and 390×844 and a written critique against README §7.2.
- Colour is never the only carrier of meaning.

## G. Testing and quality
41. Required suites: unit, property-based (engine), integration (API + DB), security (authz/IDOR, brute force, CSRF, headers, upload abuse), causality, e2e (Playwright), visual smoke.
42. Coverage threshold on `engine/` ≥ 90% lines; whole repo no decrease.
43. CI gates: lint, types, tests, audits (pip-audit, npm audit), secret scan (gitleaks). A red gate blocks merge.
44. Every bug fix starts with a failing regression test.

## H. Documentation
45. Keep `docs/` current in the same commit as the change: ARCHITECTURE, ENGINE, SECURITY, THREAT_MODEL, API, DATA_CONTRACT, IMPACT, EVIDENCE, RUNBOOK, EXTENDING, ADRs.
46. README claims must each link to evidence or be marked **[Target]**.
47. Record AI assistance honestly in README §12; do not describe generated work as manually written.

## I. Data
48. Real data lives in `data/raw/` (git-ignored). Never commit it. Only synthetic samples are committed.
    Raw history stays in Parquet files; the app database holds only app state and precomputed outputs.
49a. Browser storage (IndexedDB/localStorage) may hold only UI preferences, the offline verdict queue and the labelled offline demo snapshot. Never credentials, never the dataset, never an authorisation decision.
49b. Never paste or print secrets (`.env`, connection strings, session secret). Never use Supabase `anon` or `service_role` keys; the API uses a database connection string only.
49c. A score is called a probability only where calibration evidence exists; otherwise call it a suspicion score.
49d. Do not train on or peek at the organisers' hidden evaluation labels.
49e. Do not start Phase B (cloud) until Phase A gates are green.
49. Never assume the real schema: profile first (Prompt 1), then write the contract. Use every provided file; document how.
50. Fingerprint (SHA-256) every dataset used in a report.
