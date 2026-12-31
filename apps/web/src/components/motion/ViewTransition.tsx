'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, type ComponentProps, type MouseEvent } from 'react';
import { prefersReducedMotion } from './useReducedMotion';

type VtDocument = Document & { startViewTransition?: (update: () => Promise<void> | void) => { finished: Promise<void>; ready: Promise<void> } };

let pending: (() => void) | null = null;
let lastShared: string | null = null;

export const sharedElementName = (id: string) => `cover-${id.replace(/[^a-zA-Z0-9_-]/g, '')}`;

export function supportsViewTransitions(): boolean {
  return typeof document !== 'undefined' && typeof (document as VtDocument).startViewTransition === 'function' && !prefersReducedMotion();
}

/** The id whose cover was last tapped. A list names that card's cover again when the visitor comes back, so Back reverses the move. */
export function lastSharedId(): string | null {
  return lastShared;
}

/**
 * Runs a navigation inside a View Transition. `navigate` starts the route change; the transition waits for `NavigationSignal`
 * (mounted once in the layout) to say the new route has rendered. Browsers without the API, and visitors who prefer reduced
 * motion, just navigate.
 */
export function transitionTo(navigate: () => void, shared?: { id: string; element: HTMLElement | null }): void {
  const doc = document as VtDocument;
  if (!supportsViewTransitions() || !doc.startViewTransition) {
    navigate();
    return;
  }
  if (shared?.element) {
    shared.element.style.viewTransitionName = sharedElementName(shared.id);
    lastShared = shared.id;
  }
  const transition = doc.startViewTransition(
    () =>
      new Promise<void>((resolve) => {
        const timeout = setTimeout(resolve, 1500);
        pending = () => {
          clearTimeout(timeout);
          resolve();
        };
        navigate();
      }),
  );
  transition.finished.finally(() => {
    if (shared?.element) shared.element.style.viewTransitionName = '';
  });
}

/** Mount once. Tells a pending view transition that the route changed and the new page is in the DOM. */
export function NavigationSignal() {
  const pathname = usePathname();
  useEffect(() => {
    if (!pending) return;
    const done = pending;
    pending = null;
    // Two frames: let React commit the new tree and the browser lay it out before the "after" snapshot is taken.
    requestAnimationFrame(() => requestAnimationFrame(done));
  }, [pathname]);
  return null;
}

type LinkProps = ComponentProps<typeof Link>;

/**
 * A `next/link` whose click morphs the tapped cover into the destination's hero. Put `data-vt-cover` on the cover element and give
 * the destination hero `viewTransitionName={sharedElementName(id)}`. Modified clicks (new tab) and unsupported browsers behave normally.
 */
export function TransitionLink({ sharedId, onClick, href, ...props }: LinkProps & { sharedId?: string }) {
  const router = useRouter();
  const handle = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      onClick?.(event);
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || props.target === '_blank') return;
      if (!supportsViewTransitions()) return;
      event.preventDefault();
      const target = typeof href === 'string' ? href : (href.pathname ?? '/');
      const card = event.currentTarget.closest<HTMLElement>('[data-vt-card]') ?? event.currentTarget;
      const cover = sharedId ? card.querySelector<HTMLElement>('[data-vt-cover]') : null;
      transitionTo(() => router.push(target), sharedId ? { id: sharedId, element: cover } : undefined);
    },
    [href, onClick, props.target, router, sharedId],
  );
  // No prefetch: detail pages are dynamic, so it would only fetch a loading shell for every card on screen.
  return <Link prefetch={false} href={href} onClick={handle} {...props} />;
}

/** `router.back()` inside the same transition, so a detail page's hero flies back into its card. */
export function useTransitionBack(): () => void {
  const router = useRouter();
  return useCallback(() => transitionTo(() => router.back()), [router]);
}
