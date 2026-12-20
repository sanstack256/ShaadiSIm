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
  preferredLines?: readonly string[];
}

export function SplitText({ text, by = 'word', as = 'span', stagger = 0.06, delay = 0,
  duration = 0.9, trigger = 'inView', className, id, accent, preferredLines }: Props) {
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
      const probe = document.createElement('span');
      probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none';
      probe.style.width = `${element.clientWidth}px`;
      const nodes = text.split(' ').map((word, index) => {
        const node = document.createElement('span');
        node.style.display = 'inline-block';
        node.textContent = word;
        if (index > 0) probe.append(' ');
        probe.append(node);
        return node;
      });
      element.append(probe);
      const result: string[] = [];
      let top = -1;
      let line = '';
      nodes.forEach((node) => {
        const nextTop = node.offsetTop;
        if (line && nextTop !== top) {
          result.push(line);
          line = '';
        }
        line = line ? `${line} ${node.textContent}` : node.textContent ?? '';
        top = nextTop;
      });
      if (line) result.push(line);
      probe.remove();
      setLines(result);
    };
    const resize = () => { clearTimeout(timer); timer = window.setTimeout(measure, 150); };
    const start = () => {
      if (document.fonts) void document.fonts.ready.then(measure);
      else measure();
      window.addEventListener('resize', resize);
    };
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer?.disconnect();
      start();
    }, { rootMargin: '280px' });
    if (observer) observer.observe(element);
    else start();
    return () => {
      disposed = true;
      observer?.disconnect();
      clearTimeout(timer);
      window.removeEventListener('resize', resize);
    };
  }, [by, reduce, text]);

  const enabled = typeof IntersectionObserver !== 'undefined' || trigger === 'mount';
  const active = enabled ? 'show' : undefined;
  const parentMotion = {
    initial: enabled ? 'hide' : false as const,
    animate: trigger === 'mount' ? active : undefined,
    whileInView: trigger === 'inView' ? active : undefined,
    viewport: { amount: 0.6, once: true },
  };
  let wordIndex = 0;
  const renderWords = (parts: string[]) => parts.map((word, i) => {
    const index = wordIndex++;
    return <span key={i}>
      {i > 0 && ' '}
      <span className={by === 'line' ? 'landing-split-line' : 'landing-split-word'}>
        <motion.span className="landing-split-inner" variants={{
          hide: { y: '110%', rotate: 4 },
          show: { y: '0%', rotate: 0, transition: { duration, delay: delay + index * stagger, ease: motionEase.expo } },
        }}>
          <span className={word === accent ? 'landing-split-accent' : undefined}>
            {by === 'char' ? Array.from(word, (letter, j) => <span key={j} className="landing-letter">{letter}</span>) : word}
          </span>
        </motion.span>
      </span>
    </span>;
  });
  return <Parent ref={(node) => { root.current = node; }} id={id} aria-label={text} className={className} {...parentMotion}
    variants={reduce ? { hide: { opacity: 0 }, show: { opacity: 1, transition: { duration: 0.2 } } } : undefined}>
    {reduce ? text : <span aria-hidden="true">
      {preferredLines ? preferredLines.map((line, i) => <span className="landing-preferred-line" key={line}>
        {i > 0 && ' '}{renderWords(line.split(' '))}
      </span>) : renderWords(by === 'line' && lines.length ? lines : words)}
    </span>}
  </Parent>;
}
