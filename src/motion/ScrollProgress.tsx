import { useEffect, useRef, useState } from 'react';
import { cn } from '../utils/cn';
import './ScrollProgress.css';

export interface ScrollRailChapter {
  readonly id: string;
  readonly label: string;
}

export interface ScrollProgressProps {
  readonly chapters: readonly ScrollRailChapter[];
}

/**
 * Refined vertical desktop scroll progress rail (left: 22px, 2px × 150px, 5 markers)
 * and compact mobile top bar. Updates progress directly via DOM transform inside rAF
 * to avoid per-frame React re-renders.
 */
export function ScrollProgress({ chapters }: ScrollProgressProps) {
  const fillDesktopRef = useRef<HTMLDivElement | null>(null);
  const fillMobileRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [onDarkBg, setOnDarkBg] = useState(true);

  useEffect(() => {
    let rafId = 0;

    const update = () => {
      rafId = 0;
      const doc = document.documentElement;
      const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
      const progress = Math.max(0, Math.min(1, window.scrollY / maxScroll));

      if (fillDesktopRef.current) {
        fillDesktopRef.current.style.transform = `scaleY(${progress})`;
      }
      if (fillMobileRef.current) {
        fillMobileRef.current.style.transform = `scaleX(${progress})`;
      }

      // Compute active chapter from actual section positions
      const midY = window.scrollY + window.innerHeight * 0.42;
      let nextIdx = 0;
      for (let i = 0; i < chapters.length; i += 1) {
        const chapter = chapters[i];
        if (!chapter) continue;
        const el = document.getElementById(chapter.id);
        if (el) {
          const top = el.getBoundingClientRect().top + window.scrollY;
          if (midY >= top) {
            nextIdx = i;
          }
        }
      }
      setActiveIndex((prev) => (prev === nextIdx ? prev : nextIdx));

      // Check whether the vertical midpoint sits over a dark theme act
      const darkSections = document.querySelectorAll<HTMLElement>('[data-act-theme="night"]');
      let darkHit = false;
      const vpMid = window.innerHeight * 0.5;
      darkSections.forEach((sec) => {
        const rect = sec.getBoundingClientRect();
        if (rect.top <= vpMid && rect.bottom >= vpMid) {
          darkHit = true;
        }
      });
      setOnDarkBg((prev) => (prev === darkHit ? prev : darkHit));
    };

    const onScroll = () => {
      if (rafId === 0) {
        rafId = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [chapters]);

  const handleJump = (id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <>
      <aside
        className={cn('scroll-rail', onDarkBg && 'scroll-rail--dark')}
        aria-label="Scroll progress"
      >
        <div className="scroll-rail__track" aria-hidden="true">
          <div ref={fillDesktopRef} className="scroll-rail__fill" />
        </div>
        <nav className="scroll-rail__markers" aria-label="Jump to story act">
          {chapters.map((chapter, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={chapter.id}
                type="button"
                className={cn(
                  'scroll-rail__marker',
                  isActive && 'scroll-rail__marker--active',
                )}
                aria-current={isActive ? 'step' : undefined}
                aria-label={`Jump to ${chapter.label}`}
                data-cursor-label="VIEW"
                onClick={() => handleJump(chapter.id)}
              >
                <span className="scroll-rail__dot" aria-hidden="true" />
                <span className="scroll-rail__label">{chapter.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      <div className="scroll-bar-mobile" aria-hidden="true">
        <div ref={fillMobileRef} className="scroll-bar-mobile__fill" />
      </div>
    </>
  );
}
