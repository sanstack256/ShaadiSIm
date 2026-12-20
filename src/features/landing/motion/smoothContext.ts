import { createContext, useContext } from 'react';
import type Lenis from 'lenis';

export const SmoothContext = createContext<Lenis | null>(null);
export const useLenis = () => useContext(SmoothContext);
