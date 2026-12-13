## Project objective
Lu's Academy: employee training platform (Next.js 16 + Supabase). Milestone 2.1: fix setup docs, add env template.

## Current branch and latest commit
Working copy of main (base 23b92f4). Changes uncommitted; AgentViet handles the branch.

## Completed functionality
Phase 1 (auth, roles) and Phase 2 (dashboard, courses, lessons, video player, progress RPCs in migration 0800).

## Current work
2.1 done: docs and env template.

## Recent changes
- SETUP.md step 3 list now ends with `0800_progress`.
- Added `.env.example` (four names, empty values, comments).
- Added `.gitignore` (ignores .env*, keeps .env.example; node_modules, .next).
- README roadmap: Phase 2 marked done.
- New `src/lib/setup-docs.test.ts`: checks .env.example and that SETUP.md mentions every migration.

## Tests and verification results
`npm run typecheck` passed. `npm test` passed (18 tests). `npm run test:db` not run (no throwaway Postgres).

## Known bugs and failed attempts
None. SETUP.md title and step 9 still say "Phase 1".

## Owner-approved decisions
Plan for 2.1 as approved.

## Research references
SETUP.md, README.md, src/lib/env.ts.

## Next recommended action
Update SETUP.md step 9 acceptance test with Phase 2 checks, then run test:db.

## Outstanding blockers
None.
