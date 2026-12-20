import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Cloud } from 'lucide-react';
import { AppNav, Button } from '../components';
import {
  CustomCursor,
  ScrollProgress,
  type ScrollRailChapter,
} from '../motion';
import { Act01Hero } from '../features/landing/Act01Hero';
import { Act02KineticNumbers } from '../features/landing/Act02KineticNumbers';
import { Act03FamilyDrama } from '../features/landing/Act03FamilyDrama';
import { Act04FiveRules } from '../features/landing/Act04FiveRules';
import { Act05HorizontalScroll } from '../features/landing/Act05HorizontalScroll';
import { Act06IntelligenceReveal } from '../features/landing/Act06IntelligenceReveal';
import { Act07ChaosTransition } from '../features/landing/Act07ChaosTransition';
import { Act08FinalCta } from '../features/landing/Act08FinalCta';
import { ArchitectureModal } from '../features/landing/ArchitectureModal';
import './LandingPage.css';

const RAIL_CHAPTERS: readonly ScrollRailChapter[] = [
  { id: 'act-hero', label: '01 · Opening' },
  { id: 'act-numbers', label: '02 · Scale' },
  { id: 'act-rules', label: '04 · Five Rules' },
  { id: 'act-horizontal', label: '05 · Engine' },
  { id: 'act-chaos', label: '07 · Chaos' },
];

/**
 * ShaadiSim Experimental Kinetic Typography Homepage (/)
 * 8 continuous GSAP + ScrollTrigger Acts. Strictly character-free editorial storytelling.
 */
export function LandingPage() {
  const navigate = useNavigate();
  const [architectureOpen, setArchitectureOpen] = useState(false);

  const openHall = useCallback(() => navigate('/hall'), [navigate]);
  const openDemo = useCallback(() => navigate('/hall?demo=1'), [navigate]);
  const openSimulator = useCallback(() => navigate('/hall/sim'), [navigate]);

  return (
    <div className="landing" data-landing-mode="kinetic-experimental">
      <a href="#main-content" className="sr-only landing-skip-link">
        Skip to main content
      </a>

      <CustomCursor />
      <ScrollProgress chapters={RAIL_CHAPTERS} />

      <AppNav
        activeStage="story"
        transparentAtTop
        heroDark
        rightSlot={
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<Cloud size={15} aria-hidden="true" />}
            onClick={() => setArchitectureOpen(true)}
          >
            AWS Stack
          </Button>
        }
      />

      <main id="main-content" className="landing-main">
        {/* ACT 01 — HERO: TYPOGRAPHIC EXPLOSION */}
        <Act01Hero onOpenHall={openHall} onOpenDemo={openDemo} />

        {/* ACT 02 — KINETIC NUMBERS (220vh pinned desktop) */}
        <Act02KineticNumbers />

        {/* ACT 03 — FAMILY DRAMA / TEXT COLLISION */}
        <Act03FamilyDrama />

        {/* ACT 04 — THE FIVE RULES (500vh pinned desktop) */}
        <Act04FiveRules />

        {/* ACT 05 — HORIZONTAL SCROLL TRANSFORMATION (300vw desktop / vertical mobile) */}
        <Act05HorizontalScroll onOpenHall={openHall} onOpenDemo={openDemo} />

        {/* ACT 06 — THE INTELLIGENCE REVEAL & AWS ARCHITECTURE */}
        <Act06IntelligenceReveal
          onOpenArchitecture={() => setArchitectureOpen(true)}
        />

        {/* ACT 07 — CHAOS TRANSITION */}
        <Act07ChaosTransition onOpenSimulator={openSimulator} />

        {/* ACT 08 — FINAL CTA */}
        <Act08FinalCta
          onOpenHall={openHall}
          onOpenDemo={openDemo}
          onOpenSimulator={openSimulator}
        />
      </main>

      <ArchitectureModal
        open={architectureOpen}
        onClose={() => setArchitectureOpen(false)}
      />
    </div>
  );
}
