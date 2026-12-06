import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { fetchDay, fetchDays } from './api';
import CommandPalette from './CommandPalette';
import ItemCard from './ItemCard';
import { copyText, useReadSet, useScramble, useTheme } from './hooks';
import type { DayMeta, DigestDay, DigestItem } from './types';

const CN_WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const CAT_ORDER = ['AI 与科技', '商业与职场', '社会与公共', '科学与文化', '生活与健康', '杂项'];
const SOURCES = [
  { k: 'all', label: '全部' },
  { k: 'bilibili', label: 'B站' },
  { k: 'zhihu', label: '知乎' },
] as const;

type SourceFilter = (typeof SOURCES)[number]['k'];

const pad = (n: number) => String(n).padStart(2, '0');
const prefersReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function fmtDate(date: string): { full: string; cn: string; week: string } {
  const d = new Date(`${date}T00:00:00+08:00`);
  if (Number.isNaN(d.getTime())) return { full: date, cn: date, week: '' };
  return {
    full: `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`,
    cn: `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`,
    week: CN_WEEK[d.getDay()],
  };
}

/* ---------- 图标 ---------- */

function DropMark() {
  return (
    <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" className="ds-mark-svg">
      <path d="M16 3.5c4.6 5.2 8.6 9.9 8.6 15.1a8.6 8.6 0 1 1-17.2 0C7.4 13.4 11.4 8.7 16 3.5Z" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M16 10.2c2.5 3 4.6 5.6 4.6 8.6a4.6 4.6 0 1 1-9.2 0c0-3 2.1-5.6 4.6-8.6Z" fill="currentColor" opacity=".18" />
      <circle cx="16" cy="19" r="2.1" fill="currentColor" />
    </svg>
  );
}

function ThemeIcon({ theme }: { theme: 'light' | 'dark' }) {
  return theme === 'dark' ? (
    <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
      <circle cx="10" cy="10" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M10 2.4v2M10 15.6v2M2.4 10h2M15.6 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  ) : (
    <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
      <path d="M15.6 12.4A6.4 6.4 0 0 1 7.6 4.4a6.4 6.4 0 1 0 8 8Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
      <circle cx="8.6" cy="8.6" r="5.4" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M13 13l4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function ListIcon() {
  return (
    <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
      <path d="M3 5.5h1.6M3 10h1.6M3 14.5h1.6M7 5.5h10M7 10h10M7 14.5h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function UpIcon() {
  return (
    <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
      <path d="M10 15.5V5M5.5 9.2 10 4.7l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Skeleton() {
  return (
    <div className="ds-skeleton" aria-busy="true" aria-label="正在读取日报">
      <div className="ds-skeleton-line w40" />
      <div className="ds-skeleton-line w80" />
      <div className="ds-skeleton-line w60" />
      <div className="ds-skeleton-block" />
    </div>
  );
}

/* ---------- 页面 ---------- */

export default function DigestPage() {
  const [day, setDay] = useState<DigestDay | null>(null);
  const [days, setDays] = useState<DayMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState('');
  const [currentCat, setCurrentCat] = useState('');
  const [activeId, setActiveId] = useState('');
  const [stuck, setStuck] = useState(false);
  const [source, setSource] = useState<SourceFilter>('all');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [hoverReason, setHoverReason] = useState('');
  const [showFab, setShowFab] = useState(false);
  const [landed, setLanded] = useState<number | null>(null);

  const { theme, toggle: toggleTheme } = useTheme();
  const { read, toggle: toggleRead, clear: clearRead } = useReadSet('distill:read');

  const progressRef = useRef<HTMLSpanElement>(null);
  const datePickerRef = useRef<HTMLDetailsElement>(null);
  const filtersRef = useRef<HTMLDivElement>(null);
  const indicatorRef = useRef<HTMLElement>(null);
  const railRef = useRef<HTMLElement>(null);

  /* 数据加载 */
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [d, list] = await Promise.all([fetchDay(), fetchDays()]);
        if (!alive) return;
        setDay(d.day);
        setOffline(d.offline);
        setDays(list);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  const switchDay = useCallback(async (date: string) => {
    if (date === day?.date) return;
    setLoading(true);
    setCurrentCat('');
    setActiveId('');
    try {
      const d = await fetchDay(date);
      setDay(d.day);
      setOffline(d.offline);
      window.scrollTo({ top: 0, behavior: prefersReduced() ? 'auto' : 'smooth' });
    } finally {
      setLoading(false);
    }
  }, [day?.date]);

  /* 排序与分组 */
  const ordered = useMemo(() => {
    if (!day) return [] as DigestItem[];
    const seen: string[] = [];
    for (const it of day.items) if (!seen.includes(it.category)) seen.push(it.category);
    const sorted = [...seen].sort((a, b) => {
      const ia = CAT_ORDER.indexOf(a);
      const ib = CAT_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    const topCat = day.items.find((it) => it.id === day.top_pick)?.category;
    const names = topCat && sorted.includes(topCat)
      ? [topCat, ...sorted.filter((c) => c !== topCat)]
      : sorted;
    return names.flatMap((name) => day.items.filter((it) => it.category === name));
  }, [day]);

  const indexById = useMemo(() => new Map(ordered.map((it, i) => [it.id, i + 1])), [ordered]);

  const visible = useMemo(
    () => (source === 'all' ? ordered : ordered.filter((it) => it.source === source)),
    [ordered, source],
  );

  const groups = useMemo(() => {
    const names: string[] = [];
    for (const it of visible) if (!names.includes(it.category)) names.push(it.category);
    return names.map((name, gi) => ({
      name,
      gi,
      items: visible.filter((it) => it.category === name),
    }));
  }, [visible]);

  /* 滚动监听：吸顶、分类高亮、当前条目、阅读进度 */
  useEffect(() => {
    if (!day) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const y = window.scrollY;
      setStuck(y > 2);
      setShowFab(y > window.innerHeight * 0.6);

      const probe = y + 140;
      let cat = groups[0]?.name ?? '';
      for (const g of groups) {
        const el = document.getElementById(`group-${g.gi}`);
        if (el && el.getBoundingClientRect().top + y <= probe) cat = g.name;
      }
      setCurrentCat(cat);

      const line = window.innerHeight * 0.4;
      let active = visible[0]?.id ?? '';
      for (const it of visible) {
        const n = indexById.get(it.id);
        const el = n ? document.getElementById(`item-${n}`) : null;
        if (el && el.getBoundingClientRect().top <= line) active = it.id;
      }
      setActiveId(active);

      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const ratio = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
      if (progressRef.current) progressRef.current.style.transform = `scaleX(${ratio})`;
    };
    const onScroll = () => { if (!raf) raf = window.requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [day, groups, visible, indexById]);

  /* 分类栏：滑块指示器 + 当前项居中 */
  useEffect(() => {
    const bar = filtersRef.current;
    const ind = indicatorRef.current;
    if (!bar || !ind) return;
    const place = () => {
      const el = bar.querySelector<HTMLElement>('.is-active');
      if (!el) { ind.style.opacity = '0'; return; }
      ind.style.opacity = '1';
      ind.style.width = `${el.offsetWidth}px`;
      ind.style.transform = `translateX(${el.offsetLeft}px)`;
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [currentCat, groups]);

  useEffect(() => {
    const bar = filtersRef.current;
    const el = bar?.querySelector<HTMLElement>('.is-active');
    if (!bar || !el || bar.scrollWidth <= bar.clientWidth + 4) return;
    const left = el.offsetLeft - bar.clientWidth / 2 + el.clientWidth / 2;
    bar.scrollTo({ left: Math.max(0, left), behavior: prefersReduced() ? 'auto' : 'smooth' });
  }, [currentCat]);

  /* 左栏：当前条目自动滚到可见位置 */
  useEffect(() => {
    const rail = railRef.current;
    const el = rail?.querySelector<HTMLElement>('.ds-index li.is-active a');
    if (!rail || !el) return;
    const top = el.offsetTop;
    const h = el.offsetHeight;
    if (top < rail.scrollTop + 48 || top + h > rail.scrollTop + rail.clientHeight - 48) {
      rail.scrollTo({ top: Math.max(0, top - rail.clientHeight / 2 + h / 2), behavior: prefersReduced() ? 'auto' : 'smooth' });
    }
  }, [activeId]);

  /* 弹层打开时锁滚动 */
  useEffect(() => {
    document.body.classList.toggle('modal-open', paletteOpen || sheetOpen);
    return () => document.body.classList.remove('modal-open');
  }, [paletteOpen, sheetOpen]);

  const jumpToGroup = useCallback((name: string, gi: number) => {
    const el = document.getElementById(`group-${gi}`);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 58;
    window.scrollTo({ top, behavior: prefersReduced() ? 'auto' : 'smooth' });
    setCurrentCat(name);
    // 锚点落位：到位后分类标题的重线伸开，停留片刻再收回
    setLanded(gi);
    window.setTimeout(() => setLanded((cur) => (cur === gi ? null : cur)), 1500);
  }, []);

  const jumpToItem = useCallback((id: string, n: number) => {
    const el = document.getElementById(`item-${n}`);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 62;
    window.scrollTo({ top, behavior: prefersReduced() ? 'auto' : 'smooth' });
    setActiveId(id);
  }, []);

  const scrollTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: prefersReduced() ? 'auto' : 'smooth' });
  }, []);

  const step = useCallback((dir: 1 | -1) => {
    if (!visible.length) return;
    const i = visible.findIndex((it) => it.id === activeId);
    const next = visible[Math.min(visible.length - 1, Math.max(0, (i < 0 ? 0 : i) + dir))];
    if (!next) return;
    jumpToItem(next.id, indexById.get(next.id) ?? 1);
  }, [visible, activeId, indexById, jumpToItem]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 1800);
  }, []);

  const handleCopy = useCallback((item: DigestItem) => {
    void copyText(item.url).then((ok) => showToast(ok ? '链接已复制' : '复制失败'));
  }, [showToast]);

  const activeItem = useMemo(() => visible.find((it) => it.id === activeId), [visible, activeId]);

  /* 全局快捷键 */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (paletteOpen || typing) return;
      const k = e.key.toLowerCase();
      if (k === '/') { e.preventDefault(); setPaletteOpen(true); }
      else if (k === 'j') { e.preventDefault(); step(1); }
      else if (k === 'k') { e.preventDefault(); step(-1); }
      else if (k === 'd') { e.preventDefault(); toggleTheme(); }
      else if (k === 't') { e.preventDefault(); scrollTop(); }
      else if (e.key === 'Enter' && activeItem && t?.tagName !== 'A' && t?.tagName !== 'BUTTON') {
        window.open(activeItem.url, '_blank', 'noopener');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paletteOpen, step, toggleTheme, scrollTop, activeItem]);

  /* 统计 */
  const total = day?.items.length ?? 0;
  const meta = day ? fmtDate(day.date) : null;
  const sourceCounts = day?.stats.sources ?? {};
  const raw = day?.stats.raw ?? 0;
  const kept = day?.stats.kept ?? total;
  const dropEntries = Object.entries(day?.stats.dropped ?? {})
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]);
  const dropped = dropEntries.reduce((a, [, v]) => a + v, 0);
  const pct = (n: number) => (raw > 0 ? Math.max(0, Math.min(100, (n / raw) * 100)) : 0);
  const keepRate = raw > 0 ? Math.round((kept / raw) * 100) : 0;
  const isLive = !offline && day?.source_mode === 'live';
  const readCount = useMemo(
    () => (day ? day.items.reduce((a, it) => a + (read.has(it.id) ? 1 : 0), 0) : 0),
    [day, read],
  );

  const rawN = useScramble(String(raw), { delay: 460 });
  const dropN = useScramble(String(dropped), { delay: 540 });
  const keptN = useScramble(String(kept), { delay: 620 });
  const rateN = useScramble(String(keepRate), { delay: 500 });
  const elapsedN = useScramble(day?.stats.elapsed_sec != null ? day.stats.elapsed_sec.toFixed(1) : '—', { delay: 700 });

  const renderIndex = (inSheet = false): ReactNode => (    <div className="ds-index">
      {groups.map((g) => (
        <div className="ds-index-group" key={g.name}>
          <h4>{g.name}<span>{pad(g.items.length)}</span></h4>
          <ol>
            {g.items.map((it) => {
              const n = indexById.get(it.id) ?? 0;
              return (
                <li
                  key={it.id}
                  className={`${it.id === activeId ? 'is-active' : ''}${read.has(it.id) ? ' is-read' : ''}`}
                >
                  <a
                    href={`#item-${n}`}
                    aria-current={it.id === activeId ? 'true' : undefined}
                    onClick={(e) => {
                      e.preventDefault();
                      jumpToItem(it.id, n);
                      if (inSheet) setSheetOpen(false);
                    }}
                  >
                    <span>{pad(n)}</span>
                    <em>{it.title}</em>
                  </a>
                </li>
              );
            })}
          </ol>
        </div>
      ))}
    </div>
  );

  return (
    <div className={`ds${loading && day ? ' is-switching' : ''}`} id="top">
      {loading && !day ? (
        <Skeleton />
      ) : error && !day ? (
        <div className="ds-empty">
          <h2>还没有日报</h2>
          <p>{error}</p>
          <code>python run_daily.py --fixtures</code>
        </div>
      ) : day && (
        <>
          {/* ============ 封面 ============ */}
          <header className="ds-hero">
            <svg className="ds-hero-art" viewBox="0 0 640 640" aria-hidden="true">
              <defs>
                <linearGradient id="ds-drop-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="currentColor" stopOpacity="0.16" />
                  <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
                </linearGradient>
              </defs>
              <circle cx="320" cy="320" r="300" fill="none" stroke="currentColor" strokeWidth="1" opacity="0.16" />
              <circle cx="320" cy="320" r="226" fill="none" stroke="currentColor" strokeWidth="1" opacity="0.13" />
              <path
                d="M320 108c82 92 154 176 154 270a154 154 0 1 1-308 0c0-94 72-178 154-270Z"
                fill="url(#ds-drop-fill)"
                stroke="currentColor"
                strokeWidth="1.2"
                opacity="0.42"
              />
            </svg>
            <div className="ds-hero-inner">
              <div className="ds-hero-top ds-in is-come" style={{ '--delay': '0ms' } as CSSProperties}>
                <a className="ds-hero-brand" href="#top" aria-label="回到顶部">
                  <span className="ds-mark"><DropMark /></span>
                  <span className="ds-brand-text">
                    <strong>情报蒸馏</strong>
                    <small>DISTILL · DAILY INTELLIGENCE</small>
                  </span>
                </a>
                <div className="ds-hero-meta">
                  <details className="ds-date-picker" ref={datePickerRef}>
                    <summary aria-label="切换日期">{day.date.slice(5).replace('-', '.')}</summary>
                    <div className="ds-date-pop">
                      <span className="ds-date-pop-title">切换日期</span>
                      {days.map((d) => (
                        <button
                          key={d.date}
                          type="button"
                          className={d.date === day.date ? 'is-active' : ''}
                          onClick={() => {
                            void switchDay(d.date);
                            datePickerRef.current?.removeAttribute('open');
                          }}
                        >
                          {d.date}
                        </button>
                      ))}
                      {days.length === 0 && <span className="ds-date-pop-empty">暂无往期</span>}
                    </div>
                  </details>
                  {meta && <span className="ds-no">NO.{meta.full.replaceAll('.', '')}</span>}
                  {!isLive && <span className="ds-hero-status">样例数据</span>}
                  <button
                    type="button"
                    className="ds-theme-btn"
                    onClick={(e) => toggleTheme({ x: e.clientX, y: e.clientY })}
                    aria-label={theme === 'dark' ? '切换到浅色' : '切换到深色'}
                    title={theme === 'dark' ? '浅色纸面 (D)' : '深色夜读 (D)'}
                  >
                    <ThemeIcon theme={theme} />
                  </button>
                </div>
              </div>

              <div className="ds-kicker ds-in is-come" style={{ '--delay': '90ms' } as CSSProperties}>
                <span className="ds-slogan">把一天的信息，蒸馏成十分钟</span>
                <i />
                <span>{meta ? `${meta.full} · ${meta.week} · ${total} 条` : '正在读取…'}</span>
              </div>

              <h1 className="ds-in is-drive" style={{ '--delay': '170ms' } as CSSProperties}>{day.headline}</h1>

              <p className="ds-overview ds-in is-come" style={{ '--delay': '330ms' } as CSSProperties}>
                <span className="ds-lead-tag">今日综述</span>
                {day.overview}
              </p>

              <div className="ds-hero-foot ds-in is-power" style={{ '--delay': '450ms' } as CSSProperties}>
                <div className="ds-funnel">
                  <div className="ds-funnel-head">
                    <span className="ds-funnel-caption">蒸馏漏斗</span>
                    <span className="ds-funnel-rate">留存率 <b>{rateN}%</b></span>
                  </div>
                  <div className="ds-funnel-inline">
                    <span className="is-raw"><b>{rawN}</b>原始</span>
                    <span className="is-drop"><b>{dropN}</b>过滤</span>
                    <span className="is-kept"><b>{keptN}</b>保留</span>
                  </div>
                  <div className="ds-funnel-track" aria-hidden="true">
                    {dropped > 0 && (
                      <div className="ds-funnel-bar is-drop" style={{ width: `${pct(dropped)}%` }}>
                        {dropEntries.map(([reason, v], i) => (
                          <span
                            key={reason}
                            className={`ds-seg s${i % 3}${hoverReason === reason ? ' is-hot' : ''}`}
                            style={{ width: `${(v / dropped) * 100}%` }}
                            onMouseEnter={() => setHoverReason(reason)}
                            onMouseLeave={() => setHoverReason('')}
                          />
                        ))}
                      </div>
                    )}
                    <div className="ds-funnel-bar is-kept" style={{ width: `${pct(kept)}%` }} />
                  </div>
                  {dropEntries.length > 0 && (
                    <div className="ds-funnel-reasons">
                      {dropEntries.map(([reason, v], i) => (
                        <span
                          key={reason}
                          className={hoverReason === reason ? 'is-hot' : ''}
                          onMouseEnter={() => setHoverReason(reason)}
                          onMouseLeave={() => setHoverReason('')}
                        >
                          <i className={`s${i % 3}`} />{reason} {v}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="ds-hero-side">
                  <div className="ds-fact">
                    <b>{day.stats.elapsed_sec != null ? elapsedN : '—'}<em>s</em></b>
                    <span>蒸馏耗时</span>
                  </div>
                  <div className="ds-sources">
                    {Object.entries(sourceCounts).map(([k, v]) => (
                      <span key={k}>{k === 'bilibili' ? 'B站' : k === 'zhihu' ? '知乎' : k} {v}</span>
                    ))}
                    <span className="ds-model">{day.llm?.model ?? 'LLM'}</span>
                  </div>
                </div>
              </div>
            </div>
          </header>

          {/* ============ 吸顶分类栏 ============ */}
          <nav className={`ds-nav${stuck ? ' is-stuck' : ''}`}>
            <div className="ds-filters" ref={filtersRef} role="navigation" aria-label="分类导航">
              {groups.map((g) => (
                <button
                  key={g.name}
                  type="button"
                  className={currentCat === g.name ? 'is-active' : ''}
                  aria-current={currentCat === g.name ? 'true' : undefined}
                  onClick={() => jumpToGroup(g.name, g.gi)}
                >
                  {g.name}<span>{g.items.length}</span>
                </button>
              ))}
              <i className="ds-nav-indicator" ref={indicatorRef} aria-hidden="true" />
            </div>

            <div className="ds-nav-right">
              <div className="ds-seg" role="group" aria-label="按信源筛选">
                {SOURCES.map((s) => (
                  <button
                    key={s.k}
                    type="button"
                    className={source === s.k ? 'is-active' : ''}
                    onClick={() => setSource(s.k)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <button type="button" className="ds-cmd" onClick={() => setPaletteOpen(true)}>
                <SearchIcon /><span>搜索</span><kbd>⌘K</kbd>
              </button>
            </div>
            <span ref={progressRef} className="ds-progress" aria-hidden="true" />
          </nav>

          {/* ============ 正文 ============ */}
          <div className="ds-layout">
            <aside className="ds-rail" ref={railRef}>
              <section className="ds-rail-block">
                <div className="ds-rail-head">
                  <h3>今日速览 <span>INDEX</span></h3>
                  <em>{readCount}/{total} 已读</em>
                </div>
                {renderIndex()}
                <p className="ds-rail-foot">
                  <kbd>J</kbd><kbd>K</kbd> 上下移动 · <kbd>D</kbd> 夜读 · <kbd>⌘K</kbd> 搜索
                </p>
              </section>
            </aside>

            <div className="ds-feed">
              {groups.map((g) => (
                <section className={`ds-group${landed === g.gi ? ' is-landed' : ''}`} key={g.name} id={`group-${g.gi}`}>
                  <div className="ds-group-head">
                    <span className="ds-group-no">{pad(g.gi + 1)}<i>/{pad(groups.length)}</i></span>
                    <h2>{g.name}</h2>
                    <span className="ds-group-line" />
                    <em>{pad(g.items.length)} 条</em>
                  </div>
                  {g.items.map((it) => (
                    <ItemCard
                      key={it.id}
                      item={it}
                      number={indexById.get(it.id) ?? 0}
                      isTop={day.top_pick === it.id}
                      isRead={read.has(it.id)}
                      isActive={activeId === it.id}
                      onToggleRead={toggleRead}
                      onCopy={handleCopy}
                    />
                  ))}
                </section>
              ))}
              {groups.length === 0 && (
                <p className="ds-muted pad">这个筛选下没有内容，换个信源试试。</p>
              )}
            </div>
          </div>

          {/* ============ 页底 ============ */}
          <div className="ds-bottom">
            <div className="ds-bottom-grid">
              <section className="ds-log-block">
                <div className="ds-rail-head">
                  <h3>蒸馏记录 <span>LOG</span></h3>
                  <em>{day.date}</em>
                </div>
                <dl className="ds-log">
                  <div><dt>原始信息</dt><dd>{day.stats.raw} 条</dd></div>
                  <div><dt>保留</dt><dd>{day.stats.kept} 条</dd></div>
                  <div><dt>过滤</dt><dd>{dropped} 条</dd></div>
                  <div><dt>留存率</dt><dd>{keepRate}%</dd></div>
                  <div><dt>模型</dt><dd>{day.llm?.model ?? '—'}</dd></div>
                  <div><dt>调用</dt><dd>{day.llm?.usage?.calls ?? '—'} 次</dd></div>
                </dl>
                {day.failures && day.failures.length > 0 && (
                  <div className="ds-fail">
                    <strong>信源异常，已自动绕过</strong>
                    {day.failures.map((f) => (
                      <p key={`${f.source}-${f.error.slice(0, 8)}`}><span>{f.label}</span>{f.error}</p>
                    ))}
                  </div>
                )}
                {day.offline_fallback && <p className="ds-note">本次使用离线样例，演示不依赖网络。</p>}
              </section>

              <section className="ds-howto">
                <div className="ds-rail-head">
                  <h3>怎么读 <span>HOW TO READ</span></h3>
                </div>
                <p>先读「一句话」，再决定要不要看「为什么值得看」。</p>
                <p>「影响分析」是编辑判断，不是事实；「观点对照」只抽取原文里的不同立场，材料里没有分歧就不显示。</p>
                <p className="ds-howto-keys">
                  <kbd>J</kbd><kbd>K</kbd> 条目间移动　<kbd>D</kbd> 深色夜读　<kbd>⌘K</kbd> 搜索与跳转
                </p>
              </section>
            </div>

            <section className="ds-pipe-h">
              <div className="ds-rail-head">
                <h3>蒸馏管线 <span>PIPELINE</span></h3>
                <em>一条命令，一天一份</em>
              </div>
              <ol>
                <li><b>01</b><div><strong>采集</strong><span>B站稍后再看 · 知乎热榜</span></div></li>
                <li><b>02</b><div><strong>清洗</strong><span>去重 · 去广告 · 过短过滤 · 分类</span></div></li>
                <li><b>03</b><div><strong>提炼</strong><span>一句话 · 值得看 · 影响 · 观点对照</span></div></li>
                <li><b>04</b><div><strong>成报</strong><span>按天归档，一页读完</span></div></li>
              </ol>
            </section>
          </div>
        </>
      )}

      <footer className="ds-footer">
        <span>情报蒸馏 · DISTILL</span>
        <span>个人自用 Demo · 数据来自 B站稍后再看与知乎热榜 · 生成于 {day?.generated_at?.replace('T', ' ').slice(0, 16) ?? '—'}</span>
        <span>知乎黑客松 S3 · AI × 知识与探索</span>
      </footer>

      {/* ============ 浮动操作 ============ */}
      <div className={`ds-fab${showFab ? ' is-on' : ''}`}>
        <button type="button" className="ds-fab-btn is-index" onClick={() => setSheetOpen(true)} aria-label="打开目录">
          <ListIcon /><span>目录</span>
        </button>
        <button type="button" className="ds-fab-btn" onClick={scrollTop} aria-label="回到顶部">
          <UpIcon />
        </button>
      </div>

      {/* ============ 移动端目录 ============ */}
      {sheetOpen && (
        <div className="ds-sheet-layer" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setSheetOpen(false); }}>
          <div className="ds-sheet" role="dialog" aria-modal="true" aria-label="今日速览">
            <div className="ds-sheet-head">
              <h3>今日速览 <span>{readCount}/{total} 已读</span></h3>
              <button type="button" onClick={() => setSheetOpen(false)}>关闭</button>
            </div>
            <div className="ds-seg is-sheet" role="group" aria-label="按信源筛选">
              {SOURCES.map((s) => (
                <button
                  key={s.k}
                  type="button"
                  className={source === s.k ? 'is-active' : ''}
                  onClick={() => setSource(s.k)}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <div className="ds-sheet-body">{renderIndex(true)}</div>
          </div>
        </div>
      )}

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        items={ordered.map((item) => ({ item, n: indexById.get(item.id) ?? 0 }))}
        days={days}
        currentDate={day?.date}
        theme={theme}
        onJump={(n) => {
          const target = ordered[n - 1];
          if (target) jumpToItem(target.id, n);
        }}
        onSwitchDay={(d) => { void switchDay(d); }}
        onToggleTheme={() => toggleTheme()}
        onClearRead={() => { clearRead(); showToast('已清空已读标记'); }}
        onScrollTop={scrollTop}
      />

      {toast && <div className="ds-toast" role="status">{toast}</div>}
    </div>
  );
}
