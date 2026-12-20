import { motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { motionEase } from '../../../design-system';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

interface Props {
  text: string;
  by?: 'word' | 'char' | 'line';
  as?: 'h1' | 'h2' | 'h3' | 'p' | 'span';
  stagger?: number;
  delay?: number;
  duration?: number;
  trigger?: 'mount' | 'inView';
  className?: string;
  id?: string;
  accent?: string;
}

export function SplitText({ text, by = 'word', as = 'span', stagger = 0.06, delay = 0,
  duration = 0.9, trigger = 'inView', className, id, accent }: Props) {
  const reduce = usePrefersReducedMotion();
  const root = useRef<HTMLElement | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const Parent = motion[as];
  const words = text.split(' ');
  useEffect(() => {
    if (by !== 'line' || reduce || !root.current) return;
    const element = root.current;
    let timer = 0;
    let disposed = false;
    const measure = () => {
      if (disposed) return;
      const style = getComputedStyle(element);
      const probe = document.createElement('span');
      probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;pointer-events:none';
      element.append(probe);
      const result: string[] = [];
      let line = '';
      for (const word of text.split(' ')) {
        const next = line ? `${line} ${word}` : word;
        probe.textContent = next;
        if (line && probe.getBoundingClientRect().width > parseFloat(style.width)) {
          result.push(line);
          line = word;
        } else line = next;
      }
      if (line) result.push(line);
      probe.remove();
      setLines(result);
    };
    const resize = () => { clearTimeout(timer); timer = window.setTimeout(measure, 150); };
    measure();
    void document.fonts?.ready.then(measure);
    window.addEventListener('resize', resize);
    return () => { disposed = true; clearTimeout(timer); window.removeEventListener('resize', resize); };
  }, [by, reduce, text]);

  const enabled = typeof IntersectionObserver !== 'undefined' || trigger === 'mount';
  const active = enabled ? 'show' : undefined;
  const parentMotion = {
    initial: enabled ? 'hide' : false as const,
    animate: trigger === 'mount' ? active : undefined,
    whileInView: trigger === 'inView' ? active : undefined,
    viewport: { amount: 0.6, once: true },
  };
  let letterIndex = 0;
  return <Parent ref={(node) => { root.current = node; }} id={id} aria-label={text} className={className} {...parentMotion}
    variants={reduce ? { hide: { opacity: 0 }, show: { opacity: 1, transition: { duration: 0.2 } } } : undefined}>
    {reduce ? text : <span aria-hidden="true">
      {(by === 'line' && lines.length ? lines : words).map((word, index) => (
        <span key={index} className={by === 'line' ? 'landing-split-line' : 'landing-split-word'}>
          <motion.span className="landing-split-inner" variants={{
            hide: { y: '110%', rotate: 4 },
            show: { y: '0%', rotate: 0, transition: { duration, delay: delay + index * stagger, ease: motionEase.expo } },
          }}>
            <span className={word === accent ? 'landing-split-accent' : undefined}>
              {by === 'char' ? Array.from(word, (letter) => <span key={letterIndex++} className="landing-letter">{letter}</span>) : word}
            </span>
          </motion.span>
        </span>
      )).reduce<React.ReactNode[]>((items, word, i) => [...items, i > 0 ? ' ' : null, word], [])}
    </span>}
  </Parent>;
}
