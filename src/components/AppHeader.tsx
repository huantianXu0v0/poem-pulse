import { BookOpen, History } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { useAppData } from '../context/AppDataContext';
import { getLibraryStats } from '../lib/progress';

export function AppHeader() {
  const { data } = useAppData();
  const { mastered, total } = getLibraryStats(data);

  return (
    <header className="app-header">
      <div className="container app-header__inner">
        <Link to="/" className="brand" aria-label="Poempulse，返回诗库">
          <img src="./favicon.png" width="32" height="32" alt="" />
          Poempulse
        </Link>
        <nav className="app-nav segmented" aria-label="主导航">
          <NavLink to="/" end>
            <BookOpen size={17} aria-hidden="true" />
            诗库
          </NavLink>
          <NavLink to="/history">
            <History size={17} aria-hidden="true" />
            <span><span className="nav-detail">练习</span>记录</span>
          </NavLink>
        </nav>
        <div className="mastery">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" strokeWidth="3.3" aria-hidden="true">
            <circle cx="12" cy="12" r="9" stroke="var(--line)" />
            <circle cx="12" cy="12" r="9" stroke="var(--jade-600)" pathLength="100"
              strokeDasharray={`${mastered / total * 100} 100`} transform="rotate(-90 12 12)" />
          </svg>
          已掌握 <strong>{mastered}</strong> / {total} 首
        </div>
      </div>
    </header>
  );
}
