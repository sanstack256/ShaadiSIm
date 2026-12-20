import { useRef } from 'react';
import { motion, useScroll, useTransform, type MotionValue } from 'framer-motion';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

function Word({ progress, index, count, word }: { progress: MotionValue<number>; index: number; count: number; word: string }) {
  const start = index / count * 0.8;
  const opacity = useTransform(progress, [start, start + 0.2], [0.14, 1]);
  return <motion.span style={{ opacity }}>{word}{' '}</motion.span>;
}

function ScrubWords({ words }: { words: string[] }) {
  const target = useRef<HTMLSpanElement>(null);
  const { scrollYProgress } = useScroll({ target, offset: ['start 0.85', 'start 0.35'] });
  return <span ref={target} aria-hidden="true">{words.map((word, index) =>
    <Word key={index} word={word} index={index} count={words.length} progress={scrollYProgress} />,
  )}</span>;
}

export function ScrollWords({ text }: { text: string }) {
  const reduce = usePrefersReducedMotion();
  if (reduce || typeof ResizeObserver === 'undefined') return <>{text}</>;
  return <><span className="sr-only">{text}</span><ScrubWords words={text.split(' ')} /></>;
}
