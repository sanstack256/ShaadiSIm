import { MotionConfig } from 'framer-motion';
import { AppErrorBoundary, ToastProvider } from './components';
import { AppRoutes } from './routes/AppRoutes';

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AppErrorBoundary>
        <ToastProvider>
          <AppRoutes />
        </ToastProvider>
      </AppErrorBoundary>
    </MotionConfig>
  );
}

export default App;
