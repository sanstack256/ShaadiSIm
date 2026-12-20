import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import { LoadingState } from '../components';
import { LandingPage } from './LandingPage';
import { NotFoundPage } from './NotFoundPage';

const HallPage = lazy(() =>
  import('./HallPage').then((module) => ({ default: module.HallPage })),
);

const SimulatorPage = lazy(() =>
  import('./SimulatorPage').then((module) => ({ default: module.SimulatorPage })),
);

export function AppRoutes() {
  return (
    <Suspense
      fallback={
        <main className="app-loading" data-surface="app">
          <LoadingState
            title="Gupta ji is counting plates..."
            message="Loading the next ShaadiSim room."
            compact
          />
        </main>
      }
    >
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/hall" element={<HallPage />} />
        <Route path="/hall/sim" element={<SimulatorPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
