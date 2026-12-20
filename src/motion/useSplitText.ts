import { useMemo } from 'react';

export type SplitMode = 'words' | 'chars';

export interface SplitToken {
  readonly id: string;
  readonly text: string;
  readonly isSpace: boolean;
}

/**
 * Deterministically splits text into word or character tokens for GSAP timelines.
 * Consumers should apply `aria-label={text}` to the parent element and
 * `aria-hidden="true"` to visual token wrappers so screen readers read full phrases.
 */
export function useSplitText(text: string, mode: SplitMode = 'words'): readonly SplitToken[] {
  return useMemo(() => {
    if (mode === 'chars') {
      return Array.from(text).map((char, index) => ({
        id: `c-${index}-${char}`,
        text: char === ' ' ? '\u00A0' : char,
        isSpace: char === ' ',
      }));
    }

    const parts = text.split(/(\s+)/).filter((part) => part.length > 0);
    return parts.map((part, index) => ({
      id: `w-${index}-${part}`,
      text: part,
      isSpace: /^\s+$/.test(part),
    }));
  }, [text, mode]);
}
