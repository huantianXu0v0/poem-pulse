import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  LayoutGrid,
  List,
  Search,
  SearchX,
  Shuffle,
  Sun,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { PoemCard } from '../components/PoemCard';
import { useAppData } from '../context/AppDataContext';
import { formatPoemMeta, poems } from '../data/poems';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { countPoemChars, getOpening } from '../lib/hints';
import { getLibraryStats, pickFeaturedPoem } from '../lib/progress';
import { getPoemStatus } from '../lib/storage';
import { normalizeForSearch } from '../lib/text';
import '../styles/library.css';

type Filter = 'all' | 'new' | 'practicing' | 'mastered';

const PAGE_SIZE = 18;
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const SCENES = [0, 1, 2, 3, 4];

function pickScene(previous?: number) {
  const choices = SCENES.filter((scene) => scene !== previous);
  return choices[Math.floor(Math.random() * choices.length)];
}

export function LibraryPage() {
  useDocumentTitle('Poempulse · 口述背古诗');
  const { data } = useAppData();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [listView, setListView] = useState(false);
  const [featured, setFeatured] = useState(() => pickFeaturedPoem(data));
  const [scene, setScene] = useState(() => pickScene());
  const [coverOffset] = useState(() => pickScene());
  const stats = useMemo(() => getLibraryStats(data), [data]);
  const featuredMinutes = Math.max(5, Math.ceil(countPoemChars(featured) / 6));
  const now = new Date();

  const normalizedQuery = normalizeForSearch(query);
  const searchIndex = useMemo(
    () =>
      new Map(
        poems.map((poem) => [
          poem.id,
          normalizeForSearch(
            [poem.title, poem.author, poem.dynasty, ...poem.lines.map((line) => line.text)].join(''),
          ),
        ]),
      ),
    [],
  );
  const poemOrder = useMemo(() => new Map(poems.map((poem, index) => [poem.id, index])), []);

  const filteredPoems = useMemo(
    () =>
      poems.filter((poem) => {
        if (
          filter !== 'all' &&
          getPoemStatus(data.progress[poem.id]) !== filter
        ) {
          return false;
        }
        if (normalizedQuery && !searchIndex.get(poem.id)?.includes(normalizedQuery)) {
          return false;
        }
        return true;
      }),
    [data.progress, filter, normalizedQuery, searchIndex],
  );

  useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
  }, [normalizedQuery, filter]);

  const visiblePoems = filteredPoems.slice(0, visibleLimit);
  const hasMore = filteredPoems.length > visibleLimit;
  const isFiltering = normalizedQuery.length > 0 || filter !== 'all';

  const filters: Array<{ id: Filter; label: string; count: number }> = [
    { id: 'all', label: '全部', count: stats.total },
    { id: 'new', label: '未开始', count: stats.notStarted },
    { id: 'practicing', label: '练习中', count: stats.practicing },
    { id: 'mastered', label: '已掌握', count: stats.mastered },
  ];

  function resetFilters() {
    setQuery('');
    setFilter('all');
  }

  function shuffleFeatured() {
    setFeatured(pickFeaturedPoem(data, Math.random, featured.id));
    setScene(pickScene(scene));
  }

  return (
    <div className="page home-page">
      <div className="container">
        <section className="featured" aria-labelledby="featured-title">
          <img key={scene} src={`./scenes/${scene}.webp`} className="featured__art" alt="" />
          <div className="featured__content">
            <div className="featured__label">
              <Sun size={18} aria-hidden="true" /> 今日推荐
              <span>{now.getMonth() + 1}月{now.getDate()}日 · {WEEKDAYS[now.getDay()]}</span>
            </div>
            <div aria-live="polite" aria-atomic="true">
              <h1 id="featured-title" className={featured.title.length > 7 ? 'is-long' : ''}>
                {featured.title}
              </h1>
              <p className="featured__author">{formatPoemMeta(featured)}</p>
              <p className="featured__opening">{getOpening(featured)}</p>
            </div>
            <div className="featured__actions">
              <Link to={`/poem/${featured.id}`} className="btn btn--primary">
                开始学习 <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <button type="button" className="btn btn--secondary" onClick={shuffleFeatured}>
                <Shuffle size={16} aria-hidden="true" /> 换一首
              </button>
            </div>
          </div>
          <span className="featured__duration">
            {featured.lines.length} 句 · 约 {featuredMinutes} 分钟
          </span>
        </section>
      </div>

      <section id="library" className="library-section" aria-labelledby="library-title">
        <div className="container">
          <div className="library-head">
            <h2 id="library-title">
              诗库
              <span aria-live="polite">{isFiltering ? '找到 ' : '共 '}{filteredPoems.length} 首</span>
            </h2>

            <label className="search-box">
              <Search size={19} aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜诗题、作者或诗句"
                aria-label="搜索诗题、作者或诗句"
                enterKeyHint="search"
                autoComplete="off"
              />
              {query && (
                <button
                  type="button"
                  className="search-box__clear"
                  onClick={() => setQuery('')}
                  aria-label="清空搜索"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </label>
          </div>

          <div className="library-toolbar">
            <div className="library-filters segmented" role="group" aria-label="按学习状态筛选">
              {filters.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={filter === item.id}
                  onClick={() => setFilter(item.id)}
                >
                  {item.label}
                  <span>{item.count}</span>
                </button>
              ))}
            </div>

            <div className="view-switch segmented" role="group" aria-label="显示方式">
              <button type="button" aria-label="卡片视图" aria-pressed={!listView} onClick={() => setListView(false)}>
                <LayoutGrid size={16} />
              </button>
              <button type="button" aria-label="列表视图" aria-pressed={listView} onClick={() => setListView(true)}>
                <List size={18} />
              </button>
            </div>
          </div>

          {filteredPoems.length > 0 ? (
            <>
              <div className={listView ? 'poem-list' : 'poem-grid'}>
                {visiblePoems.map((poem) => (
                  <PoemCard
                    key={poem.id}
                    poem={poem}
                    scene={SCENES[((poemOrder.get(poem.id) ?? 0) + coverOffset) % SCENES.length]}
                    progress={data.progress[poem.id]}
                  />
                ))}
              </div>

              {hasMore ? (
                <div className="library-more">
                  <button
                    type="button"
                    className="btn btn--secondary library-more__button"
                    onClick={() => setVisibleLimit((limit) => limit + PAGE_SIZE)}
                  >
                    再展开 {Math.min(PAGE_SIZE, filteredPoems.length - visibleLimit)} 首
                    <ChevronDown size={17} aria-hidden="true" />
                  </button>
                  <span>
                    已显示 {visiblePoems.length} / {filteredPoems.length} 首
                  </span>
                </div>
              ) : (
                <p className="library-end">共 {filteredPoems.length} 首 · 已全部展开</p>
              )}
            </>
          ) : (
            <div className="library-empty">
              <span className="library-empty__icon" aria-hidden="true">
                <SearchX size={28} />
              </span>
              <h3>没有找到相符的诗</h3>
              <p>换个短一点的关键词，或者清空搜索和筛选条件再看看。</p>
              <button type="button" className="btn btn--primary" onClick={resetFilters}>
                清空搜索和筛选
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
