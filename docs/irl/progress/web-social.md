# Progress: web social, create and admin (`web-social`)

Brief: `docs/irl/briefs/web-social.md`. If you resume, read this, `git log --oneline -- apps/web` and continue at the first unchecked item.
Owner order: write the code completely first; run tests/emulator later. Verify with `npx --no-install tsc --noEmit -p .` and `npm run lint` in `apps/web`.

## Checklist

- [x] 1. Strings `social.*` (en, hi) and shared blocks (`src/features/social/{lib,ui,chat}`): drafts, upload + crop, report, share, people picker, entity search, confetti, chat thread.
- [x] 2. Squad Plans: `/plans`, `/plans/[id]`, `/p/[token]`.
- [x] 3. Communities: `/communities`, `/[city]/communities/[slug]`.
- [x] 4. Profiles: `/u/[username]` (+ followers/following), `/profile/**`, `/o/[slug]`.
- [x] 5. Create: event (+ `?edit=`), plan (prefill from venue/date/event), community, "I'm going"; map pin picker; drafts.
- [ ] 6. Activity and inbox: `/activity`, `/inbox`, `/inbox/[id]`; shell nav entries.
- [ ] 7. Organiser tools: `/organizer/**`.
- [ ] 8. Admin: `/admin/**` (strings `admin.*`).
- [ ] 9. Final typecheck, lint, unit tests, report.

## Changes to shared foundation files (small, additive)

- `src/lib/routes.ts`: community, plan, user, organizer pages are now available; `routes.plan(id)`; `NAV` entries for plans, communities, inbox, organizer, admin.
- `src/components/cards/SocialCards.tsx`: `PlanCard` links to the plan.
- `src/components/shell/{create-actions,CreateSheet}`: every action is built (no "soon" badges); unused `create.soonBody/planFor/planSoonBody` strings removed.
