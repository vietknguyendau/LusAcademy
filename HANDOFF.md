## Project objective
Lu's Academy: employee training platform (Next.js 16 + Supabase). Milestone 2.2: automatic pull request checks (GitHub Actions).

## Current branch and latest commit
Working copy of main (25ff26a). No file changes made for 2.2.

## Completed functionality
Phase 1 (auth, roles) and Phase 2 (dashboard, courses, lessons, video player, progress RPCs). 2.1 setup docs and .env.example merged.

## Current work
2.2 NOT done. Creating .github/workflows/ci.yml was blocked by AgentViet's tool guard ("Automation workflows (.github/workflows) can't be changed by AgentViet").

## Recent changes
Only this HANDOFF.md.

## Tests and verification results
`npm run typecheck` passed. `npm test` passed (18 tests, 4 files). `npm run test:db` not run: no psql or Postgres in the sandbox.

## Known bugs and failed attempts
Write of .github/workflows/ci.yml rejected by the guard. Not worked around.

## Owner-approved decisions
Plan for 2.2: one workflow, runs on pull requests and pushes to main, Node 20+, npm ci, Postgres service on port 54329 with trust login, separate steps Typecheck / Unit tests / Database tests, read-only permissions, no secrets, psql installed only if missing.

## Research references
package.json scripts; tests/db/reset.sh (uses psql and TEST_DATABASE_ADMIN_URL, default postgres://postgres@127.0.0.1:54329).

## Next recommended action
Owner adds .github/workflows/ci.yml by hand (or lifts the restriction), then opens a PR to confirm three checks appear.

## Outstanding blockers
Workflow files cannot be edited by AgentViet.
