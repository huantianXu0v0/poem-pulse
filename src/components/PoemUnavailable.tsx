import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function PoemUnavailable() {
  useDocumentTitle('没有找到这首诗 · Poempulse');

  return (
    <div className="poem-unavailable">
      <div className="not-found">
        <span className="not-found__seal" aria-hidden="true">
          空
        </span>
        <h1>这首诗暂时找不到</h1>
        <p>可能是链接写错了。回到诗库，重新挑一首吧。</p>
        <Link to="/" className="btn btn--primary">
          回到诗库
        </Link>
      </div>
    </div>
  );
}
