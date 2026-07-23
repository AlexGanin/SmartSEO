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
