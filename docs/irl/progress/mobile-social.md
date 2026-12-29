# Mobile social progress (`mobile-social`)

Read top to bottom to continue if interrupted. Owner order: finish code first (no emulator/tests/builds yet).

## Resume state

* Session 1 started (28 Dec ~21:30). Baseline `npm run typecheck` passed. Root layout / tabs layout were still stubs (mobile-shell's).
* Verify with `npm run typecheck` and `npm run lint` in `apps/mobile` only. No prebuild/Gradle/emulator/install.

## Plan

1. `features/social/kit/*` (shared pieces), CreateSheet, i18n
2. create/{event,plan,community,going}
3. plans, plan/[id], p/[token]
4. communities, community/[city]/[slug]
5. profile tab, u/[username], profile/{edit,saved,people}
6. activity tab, inbox, inbox/[id]
7. organizer/**, o/[slug]
8. typecheck + lint, notes

## Done

(nothing committed yet)

## Notes for mobile-shell

## Contract gaps found
