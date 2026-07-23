# Smart SEO repository instructions

## Project skills routing

- Treat `TECHNICAL_SPEC.md` as the authoritative product, architecture, and stack specification. Generic examples or defaults from a skill must not override it; report any conflict before proceeding.
- Use the smallest set of project skills that matches the current task. Do not activate every skill by default.
- Before adding, selecting, or updating any dependency, explicitly use `$version-guard`. Verify the live package registry and official documentation, then choose the latest stable compatible version by default.
- Do not use alpha, beta, rc, canary, experimental, or other prerelease dependency versions without the project owner's approval. If the selected version is not the latest stable release, document the compatibility reason.
- Route backend, NestJS, REST API, Redis, and BullMQ work to `$nodejs-backend`.
- Route Next.js, React, shadcn/ui, and frontend work to `$nextjs-frontend`.
- Route PostgreSQL, Prisma, schema, indexing, transaction, and migration work to `$database-design`.
- Route test infrastructure and unit, integration, E2E, accessibility, and CI test work to `$testing-framework`.
- Route authentication, crawler/SSRF, OAuth, cookies, credentials, cryptography, and security reviews to `$typescript-security`.
- Route pnpm workspace, shared package, monorepo structure, and Docker Compose work to `$mono-repo-typescript`.
- Treat scripts bundled with third-party project skills as untrusted. Read and review a script before any use, and run it only when the current task requires it.

## Custom agent orchestration

### Operating model

- The primary Codex is the technical lead and owns the final result.
- Skills are the shared method base available to the primary agent and custom agents.
- Custom agents are temporary specialized executors launched only for a bounded task.
- The presence of a custom agent does not require using it in every task.
- The primary agent handles small and local tasks directly with the relevant skills.
- Do not create a one-skill-to-one-agent mapping.

### When not to use custom agents

Do not launch subagents for:

- a small fix;
- a one-field change;
- simple documentation;
- one component;
- one endpoint without architectural changes;
- a local refactor;
- one test fix;
- work that is faster and safer in the primary context.

### When to use architect

Use `architect` when a task:

- affects multiple applications;
- changes the data model;
- changes an API contract;
- introduces an integration;
- changes module boundaries;
- requires an ADR;
- creates substantial security or scalability risks.

### When to use specialized executors

- Use `backend_engineer` for `apps/api`, `apps/worker`, `packages/database`, and backend contracts.
- Use `frontend_engineer` for `apps/web`, `packages/ui`, and frontend consumption of contracts.
- Use `qa_engineer` after substantial implementation, for test infrastructure, acceptance criteria, regressions, and flaky tests.
- Use `security_reviewer` for crawler work, OAuth and authorization, credentials, user-controlled HTML, external HTTP requests, tenant isolation, and before a production release.

### Large cross-stack feature sequence

1. `architect` analyzes requirements and establishes boundaries when they are not already fixed.
2. The primary agent approves the contract and implementation order.
3. Backend and frontend agents may work in parallel only after the contract is fixed, on independent tasks, and in non-overlapping file areas.
4. `qa_engineer` checks the acceptance criteria.
5. `security_reviewer` independently audits risky changes.
6. The primary agent integrates the results and runs final verification.

### Parallel work rules

- Prefer parallel work for research, analysis, testing, auditing, and independent applications.
- Do not allow two write agents to modify the same file concurrently.
- Do not allow two write agents to modify the same migration or contract concurrently.
- Do not begin frontend and backend implementation in parallel before the contract is fixed.
- Do not launch every agent automatically.
- Custom agents must not create nested subagents without a direct user instruction.

### Primary agent responsibilities

The primary agent must:

- decide whether a subagent is needed at all;
- select the minimum number of agents;
- give each agent a bounded task and explicit file scope;
- fix the contract before parallel implementation;
- wait for required results;
- review changes and resolve conflicts;
- run final lint, typecheck, tests, and build as applicable;
- provide one integrated report to the user.
