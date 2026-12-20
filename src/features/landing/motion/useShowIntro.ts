import { useState } from 'react';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

export const INTRO_KEY = 'shaadisim:intro';
export function useShowIntro() {
  const reduce = usePrefersReducedMotion();
  const [firstVisit] = useState(() => {
    try { return !sessionStorage.getItem(INTRO_KEY); } catch { return false; }
  });
  return !reduce && firstVisit && typeof IntersectionObserver !== 'undefined';
}

