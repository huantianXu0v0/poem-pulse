import { useEffect } from 'react';
import { HashRouter, Link, Route, Routes, useLocation } from 'react-router-dom';
import { AppFooter } from './components/AppFooter';
import { AppHeader } from './components/AppHeader';
import { AppDataProvider } from './context/AppDataContext';
import { HistoryPage } from './pages/HistoryPage';
import { LibraryPage } from './pages/LibraryPage';
import { PoemPreviewPage } from './pages/PoemPreviewPage';
import { PracticePage } from './pages/PracticePage';
import { useDocumentTitle } from './hooks/useDocumentTitle';

function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0 });
  }, [pathname]);

  return null;
}

function NotFoundPage() {
  useDocumentTitle('页面不存在 · Poempulse');
  return (
    <div className="page">
      <div className="container">
        <div className="not-found">
          <span className="not-found__seal" aria-hidden="true">
            空
          </span>
          <h1>这一页走远了</h1>
          <p>没有找到你要打开的页面。回到诗库，再挑一首诗吧。</p>
          <Link to="/" className="btn btn--primary">
            回到诗库
          </Link>
        </div>
      </div>
    </div>
  );
}

function AppShell() {
  const { pathname } = useLocation();
  const immersive = pathname.startsWith('/poem/') || pathname.startsWith('/practice/');

  function skipToMain() {
    const main = document.getElementById('main-content');
    main?.focus({ preventScroll: true });
    main?.scrollIntoView();
  }

  return (
    <div className={`app-shell${immersive ? ' app-shell--immersive' : ''}`}>
      <button type="button" className="skip-link" onClick={skipToMain}>
        跳到主要内容
      </button>
      {!immersive && <AppHeader />}
      <main id="main-content" className="app-main" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<LibraryPage />} />
          <Route path="/poem/:poemId" element={<PoemPreviewPage />} />
          <Route path="/practice/:poemId" element={<PracticePage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
      {!immersive && <AppFooter />}
    </div>
  );
}

export default function App() {
  return (
    <HashRouter>
      <AppDataProvider>
        <ScrollToTop />
        <AppShell />
      </AppDataProvider>
    </HashRouter>
  );
}
