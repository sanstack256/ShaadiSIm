import { Link, useNavigate } from 'react-router-dom';
import { CharacterFigure } from '../characters';
import { AppNav, Button } from '../components';

export function NotFoundPage() {
  const navigate = useNavigate();

  return (
    <div data-surface="app" className="app-not-found">
      <AppNav variant="app" activeStage="story" />
      <main className="app-not-found__content">
        <CharacterFigure characterId="chintu" expression="worried" size="sm" reduceMotion />
        <h1>Chintu hid this page behind the balloons.</h1>
        <p>The route you requested does not exist. Head back to the Story or open the Hall seating workspace.</p>
        <div className="app-not-found__actions">
          <Button onClick={() => navigate('/hall')}>Back to the Hall</Button>
          <Link to="/">Return home</Link>
          <a href="/" onClick={(event) => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); navigate(-1); } }}>
            Go back to previous page
          </a>
        </div>
      </main>
    </div>
  );
}
