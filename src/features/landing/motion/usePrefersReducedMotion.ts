import { useMedia } from './media';

export function usePrefersReducedMotion() {
  return useMedia('(prefers-reduced-motion: reduce)');
}
