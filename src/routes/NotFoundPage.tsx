import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Home } from 'lucide-react';
import { AppNav, Button, ErrorState } from '../components';

export function NotFoundPage() {
  const navigate = useNavigate();

  return (
    <div data-surface="app" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <AppNav variant="app" activeStage="story" />
      <main className="container" style={{ flex: 1 }}>
        <ErrorState
          characterId="chintu"
          title="Chintu hid this page behind the balloons."
          message="The route you requested does not exist. Head back to the Story or open the Hall seating workspace."
          actionLabel="Back to the Hall"
          onAction={() => navigate('/hall')}
          secondaryAction={
            <Button
              variant="secondary"
              leftIcon={<Home size={16} aria-hidden="true" />}
              onClick={() => navigate('/')}
            >
              Return Home
            </Button>
          }
        />
        <div style={{ textAlign: 'center', marginBottom: 'var(--space-8)' }}>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<ArrowLeft size={15} aria-hidden="true" />}
            onClick={() => navigate(-1)}
          >
            Go back to previous page
          </Button>
        </div>
      </main>
    </div>
  );
}
