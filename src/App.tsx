import { useRegisterSW } from 'virtual:pwa-register/react';
import { usePathname } from './lib/router';
import { normalizeSlug } from './lib/slug';
import { HomePage } from './pages/HomePage';
import { EditorPage } from './pages/EditorPage';
import { Sidebar } from './components/Sidebar';

export function App() {
  const pathname = usePathname();
  const slug = normalizeSlug(pathname);

  return (
    <>
      {slug ? (
        // The sidebar sits outside the keyed editor so it keeps its state across pages.
        <div className="app-shell">
          <Sidebar currentSlug={slug} />
          <main className="app-main">
            <EditorPage key={slug} slug={slug} />
          </main>
        </div>
      ) : (
        <HomePage />
      )}
      <UpdatePrompt />
    </>
  );
}

/** Announces a new cached version instead of reloading while the user is typing. */
function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  if (!needRefresh) return null;
  return (
    <div className="toast" role="status">
      <span>A new version is available.</span>
      <button className="btn btn-primary" onClick={() => updateServiceWorker(true)}>
        Update
      </button>
      <button className="btn" onClick={() => setNeedRefresh(false)}>
        Later
      </button>
    </div>
  );
}
