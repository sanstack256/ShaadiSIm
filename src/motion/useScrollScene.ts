import { useLayoutEffect, type DependencyList, type RefObject } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

let scrollTriggerRegistered = false;

export function registerGsapPlugins(): void {
  if (!scrollTriggerRegistered && typeof window !== 'undefined') {
    gsap.registerPlugin(ScrollTrigger);
    scrollTriggerRegistered = true;
  }
}

export interface ScrollSceneContext {
  readonly gsap: typeof gsap;
  readonly ScrollTrigger: typeof ScrollTrigger;
  readonly scope: HTMLElement;
}

/**
 * Runs a GSAP + ScrollTrigger setup callback inside a scoped `gsap.context()`
 * and guarantees full cleanup (`ctx.revert()`) on unmount or dependency change.
 * Prevents duplicate ScrollTriggers across StrictMode and route remounts.
 */
export function useScrollScene(
  scopeRef: RefObject<HTMLElement | null>,
  setup: (ctx: ScrollSceneContext) => void,
  deps: DependencyList,
): void {
  useLayoutEffect(() => {
    const scope = scopeRef.current;
    if (!scope || typeof window === 'undefined') {
      return undefined;
    }

    registerGsapPlugins();

    const ctx = gsap.context(() => {
      setup({ gsap, ScrollTrigger, scope });
    }, scope);

    return () => {
      ctx.revert();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
