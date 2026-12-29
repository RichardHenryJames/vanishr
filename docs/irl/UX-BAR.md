# IRL Around: UX quality bar (mobile and web)

The owner's bar: a big-brand, Meta-level product. Premium, fast, alive, addictive in the good sense (people come back because it is useful and social, not because of dark patterns).
Every screen must meet this document before it is called done. Reviewers look at screenshots and a screen recording, and the metrics below are measured, not assumed.

## 1. Principles

1. **Every touch answers within 100 ms** (visual change, haptic, or both). Nothing waits for the network to look responsive: optimistic updates with rollback on failure.
2. **Motion explains.** It shows where something came from and where it went (shared-element transitions, sheets, lists reordering), never decoration for its own sake.
3. **Physical.** Springs, not linear tweens. Things have mass, snap, overshoot slightly and settle.
4. **Calm by default, delight on success.** Quiet UI; the celebratory moments (going to a place, finalising a plan, joining a community) get the big animation.
5. **Content first.** Photography and place art lead; chrome recedes; large type; generous spacing.
6. **Always alive, never janky.** 60 fps on a mid-range Android phone, no layout shift, skeletons that resolve into content with a cross-fade.
7. **Accessible.** Reduced motion replaces movement with fades; every gesture has a button equivalent; screen readers get labels and live-region updates.

## 2. Motion language (shared tokens)

| Token | Value | Use |
|---|---|---|
| `duration.fast` | 120 ms | press feedback, toggles |
| `duration.base` | 220 ms | fades, small moves |
| `duration.slow` | 360 ms | sheets, page transitions |
| `duration.hero` | 520 ms | shared-element, celebration |
| `spring.snappy` | damping 20, stiffness 260, mass 0.9 | buttons, chips, tab indicator |
| `spring.gentle` | damping 22, stiffness 140, mass 1 | sheets, cards entering, carousels |
| `spring.bouncy` | damping 12, stiffness 190, mass 0.8 | save/going bursts, counters |
| `easing.standard` | cubic-bezier(0.2, 0, 0, 1) | web transitions |
| `stagger` | 40 ms per item, first 8 items only, once per screen visit | list and rail entrance |
| `pressScale` | 0.97 (cards), 0.94 (small controls) | press-in with `spring.snappy`, release with `spring.bouncy` |

Mobile: Reanimated worklets on the UI thread and Gesture Handler for anything driven by a finger; Skia or Lottie only for particles and illustrations. Web: the `motion` library for gestures/springs, CSS scroll-snap for rails, the View Transitions API for route changes, `prefers-reduced-motion` honoured everywhere.

## 3. Signature interactions (each must exist and be reviewed)

1. **Home hero slider.** Full-bleed snap pager (4/5 on phones, 16/9 on desktop). Image parallax at 0.3x of finger speed, bottom scrim, title/date/venue/price over the scrim, elastic pagination dots that stretch toward the next one, auto-advance every 6 s that stops on touch and on reduced motion, a light haptic tick on snap, big Save and Going buttons on the slide. Keyboard, pause button and ARIA carousel semantics on web.
2. **Rails (horizontal sliders).** Snap-to-card with the next card peeking, edge fade, overscroll with rubber band, press scale, staggered first entrance, "See all" arrow that nudges on pointer hover (web). Lists virtualise.
3. **Card to detail shared-element transition.** The cover expands into the detail hero (mobile: shared transition; web: View Transitions), title and chips cross-fade, the rest of the page slides up. Back reverses it. Android predictive back supported.
4. **Save, Interested, Going.** Optimistic; the icon morphs (outline to filled) with a particle burst (Lottie or Skia, under 30 KB), the count ticks like an odometer, a success haptic; rolling back on error shows a toast with Retry.
5. **"I'm going" date strip.** A snapping horizontal strip of date chips (today highlighted, weekend tinted) each with a stacked-avatar badge and a count that springs in. Choosing a date slides the "who's going" panel with a layout animation; friends first with a lime ring; a primary button "I'm going" becomes a confirmed state with a check that draws itself; below it "Make it a plan" prefilled with the venue and the date. Visibility chooser as a sheet with plain-language explanations (Followers / Public / Only me).
6. **Bottom sheets.** Snap points (peek, half, full), rubber banding, backdrop blur and dim that follow the drag, drag handle, keyboard aware, swipe down to dismiss, focus trap on web.
7. **Tab bar.** An active pill that slides between tabs, icon fill morph, a light haptic; Create is a lime circle that rotates to a cross and expands into a quick-action sheet (Event, Squad Plan, Community, Going).
8. **Skeleton to content.** Shimmer skeletons shaped like the final layout; content cross-fades in; images blur-up from the dominant colour.
9. **Pull to refresh.** Custom brand-ring pull indicator with a haptic at the threshold.
10. **Squad Plan voting.** Option bars fill with a spring as votes arrive; voter avatars fly into the option; finalising triggers confetti (once) and a success haptic; status chip morphs between Voting, Finalized, Cancelled.
11. **Map.** Pins pop in with a stagger, the selected pin scales with a pulse ring, the preview card slides up with a spring and follows pin selection with a horizontal pager, clustering animates splits and merges, map and list switch with a shared transition.
12. **Onboarding.** City choice over a softly animated map/gradient backdrop; interest chips pop with a staggered spring and fill lime on select with a haptic; a progress bar that morphs between steps.
13. **Empty and error states.** A small Lottie or SVG illustration (calm loop, under 30 KB), a clear sentence saying what will appear and what to do, and a primary action. Never a blank screen.
14. **Theme change.** Cross-fade between light and dark (no flash), Ivory and Midnight surfaces, lime accent constant.
15. **Chat.** Messages slide and fade in, optimistic send with a tiny sending to sent tick, typing-free polling that feels live (new messages animate in), long-press reactions are out of scope.

## 4. Measured gates

| Gate | Target | How measured |
|---|---|---|
| Scroll smoothness (home, explore, a rail) | under 5% janky frames, 95th percentile frame time under 20 ms | `adb shell dumpsys gfxinfo <package> reset` then scroll then `framestats`, on the emulator AND a throttled profile (`-cpu-throttle` or 4x slowdown in dev tools on web) |
| Interaction response | under 100 ms to first visual change | a performance trace on the press handlers, plus a screen recording reviewed frame by frame |
| Cold start (mobile) | under 2.5 s to first meaningful content on the test emulator, splash held until fonts and city are ready | `adb shell am start -W` |
| Web vitals | LCP under 2.5 s, CLS under 0.05, INP under 200 ms (mobile profile) | Lighthouse and `web-vitals` in Playwright |
| Layout | zero layout shift while images load (fixed aspect ratios) | CLS metric and visual diff |
| Small screens | usable and unbroken at 360 x 640 and with 200% font scale | screenshots, no clipped text |
| Reduced motion | every signature interaction has a calm equivalent | automated test with `prefers-reduced-motion` / the Android animation scale set to 0 |
| Dark mode | every screen reviewed in both themes | screenshots |

## 5. Visual details that separate "good" from "big brand"

* An 8 pt grid; type scale from `tokens.ts` only; large display titles with tight tracking; consistent corner radii (cards 16, controls 12).
* Elevation by tonal change and soft shadows, not borders; hairlines only where needed.
* Photography is edge to edge with a considered scrim; places without their own photo show a representative one of their type, labelled as such; the type-coloured art card (gradient, big icon, subtle pattern) covers load failures.
* Real micro-copy in English and Hindi (natural, warm, short); numbers localised; dates relative (Today, Tomorrow, Saturday).
* Haptics map: light (tap, snap), medium (toggle), success (commit), warning/error (rejected). Respect the system setting.
* A recognisable brand moment: the splash ring animation, the pull-to-refresh ring, the Create button's lime bloom.
* Nothing ever looks unfinished: every screen has loading, empty, error and offline versions, all designed.

## 6. Review checklist before a screen is done

Screenshots at 360 x 640, 390 x 844 and a tablet/desktop width, light and dark, English and Hindi; a screen recording of the signature interaction; the measured gates above; keyboard and screen-reader pass; reduced-motion pass; no hard-coded colours; no dead buttons.
