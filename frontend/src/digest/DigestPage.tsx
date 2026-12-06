import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { fetchDay, fetchDays } from './api';
import type { DayMeta, DigestDay, DigestItem } from './types';

const CN_WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const CAT_ORDER = ['AI 与科技', '商业与职场', '社会与公共', '科学与文化', '生活与健康', '杂项'];

function fmtDate(date: string): { full: string; cn: string; week: string } {
  const d = new Date(`${date}T00:00:00+08:00`);
  if (Number.isNaN(d.getTime())) return { full: date, cn: date, week: '' };
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    full: `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`,
    cn: `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`,
    week: CN_WEEK[d.getDay()],
  };
}

function DropMark() {
  return (
    <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" className="ds-mark-svg">
      <path d="M16 3.5c4.6 5.2 8.6 9.9 8.6 15.1a8.6 8.6 0 1 1-17.2 0C7.4 13.4 11.4 8.7 16 3.5Z" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M16 10.2c2.5 3 4.6 5.6 4.6 8.6a4.6 4.6 0 1 1-9.2 0c0-3 2.1-5.6 4.6-8.6Z" fill="currentColor" opacity=".18" />
      <circle cx="16" cy="19" r="2.1" fill="currentColor" />
    </svg>
  );
}

function SourceChip({ item }: { item: DigestItem }) {
  const isBili = item.source === 'bilibili';
  return (
    <span className={`ds-src ${isBili ? 'is-bili' : 'is-zhihu'}`}>
      <i aria-hidden="true" />
      {item.source_label || (isBili ? 'B站' : '知乎')}
    </span>
  );
}

function ItemCard({ item, number, topPick }: { item: DigestItem; number: number; topPick?: string }) {
  const isTop = topPick === item.id;
  const mins = item.reading_minutes || 1;
  return (
    <article className={`ds-item${isTop ? ' is-top' : ''}`} id={`item-${number}`}>
      <div className="ds-item-index">
        <span>{String(number).padStart(2, '0')}</span>
      </div>
      <div className="ds-item-main">
        <div className="ds-item-meta">
          <SourceChip item={item} />
          <span className="ds-cat">{item.category}</span>
          {item.heat && <span className="ds-dot">{item.heat}</span>}
          {isTop && <span className="ds-top-pick">编辑首选</span>}
          <span className="ds-read">{mins} min</span>
        </div>

        <h3 className="ds-item-title">
          <a href={item.url} target="_blank" rel="noreferrer">
            {item.title}
          </a>
        </h3>

        <p className="ds-one">{item.one_liner}</p>

        <div className="ds-cols">
          <div className="ds-col">
            <h4><i aria-hidden="true" />为什么值得看</h4>
            <p>{item.why || '—'}</p>
          </div>
          <div className="ds-col">
            <h4><i aria-hidden="true" />影响分析</h4>
            <p>{item.impact || '—'}</p>
          </div>
        </div>

        {item.perspectives?.length >= 2 && (
          <div className="ds-persp">
            <h4>观点对照 <span>不同立场 · PERSPECTIVES</span></h4>
            <ul className="ds-persp-list">
              {item.perspectives.slice(0, 3).map((p, i) => (
                <li key={`${p.stance}-${i}`}>
                  <span className="ds-stance">{p.stance || '其他'}</span>
                  <p>{p.point}</p>
                </li>
              ))}
            </ul>
          </div>
        )}

        {item.hot_comment && (
          <blockquote className="ds-quote">
            <span>热评</span>
            <p>{item.hot_comment}</p>
          </blockquote>
        )}

        <div className="ds-item-foot">
          <div className="ds-tags">
            {item.tags?.slice(0, 4).map((t) => <span key={t}>{t}</span>)}
          </div>
          <a className="ds-open" href={item.url} target="_blank" rel="noreferrer">
            去原处 <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>
    </article>
  );
}

function Skeleton() {
  return (
    <div className="ds-skeleton">
      <div className="ds-skeleton-line w40" />
      <div className="ds-skeleton-line w80" />
      <div className="ds-skeleton-line w60" />
      <div className="ds-skeleton-block" />
    </div>
  );
}

export default function DigestPage() {
  const [day, setDay] = useState<DigestDay | null>(null);
  const [days, setDays] = useState<DayMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState('');
  const [currentCat, setCurrentCat] = useState('');
  const [activeId, setActiveId] = useState('');
  const [stuck, setStuck] = useState(false);
  const progressRef = useRef<HTMLSpanElement>(null);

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

  const switchDay = async (date: string) => {
    if (date === day?.date) return;
    setLoading(true);
    setCurrentCat('');
    setActiveId('');
    try {
      const d = await fetchDay(date);
      setDay(d.day);
      setOffline(d.offline);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setLoading(false);
    }
  };

  const groups = useMemo(() => {
    if (!day) return [] as { name: string; gi: number; items: DigestItem[] }[];
    const seen: string[] = [];
    for (const it of day.items) if (!seen.includes(it.category)) seen.push(it.category);
    const sorted = seen.sort((a, b) => {
      const ia = CAT_ORDER.indexOf(a); const ib = CAT_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    const topCat = day.items.find((it) => it.id === day.top_pick)?.category;
    const names = topCat && sorted.includes(topCat)
      ? [topCat, ...sorted.filter((c) => c !== topCat)]
      : sorted;
    return names.map((name, gi) => ({
      name,
      gi,
      items: day.items.filter((it) => it.category === name),
    }));
  }, [day]);

  const orderedItems = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const indexById = useMemo(
    () => new Map(orderedItems.map((it, i) => [it.id, i + 1])),
    [orderedItems],
  );

  useEffect(() => {
    if (!day) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const toolbar = document.querySelector('.ds-toolbar');
      setStuck(Boolean(toolbar && toolbar.getBoundingClientRect().top <= 0));

      const probe = window.scrollY + 140;
      let cat = groups[0]?.name ?? '';
      for (const g of groups) {
        const el = document.getElementById(`group-${g.gi}`);
        if (el && el.getBoundingClientRect().top + window.scrollY <= probe) cat = g.name;
      }
      setCurrentCat(cat);

      const line = window.innerHeight * 0.42;
      let active = orderedItems[0]?.id ?? '';
      for (const it of orderedItems) {
        const n = indexById.get(it.id);
        const el = n ? document.getElementById(`item-${n}`) : null;
        if (el && el.getBoundingClientRect().top <= line) active = it.id;
      }
      setActiveId(active);

      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      if (progressRef.current) progressRef.current.style.transform = `scaleX(${ratio})`;
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [day, groups, orderedItems, indexById]);

  const prefersReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    const bar = document.querySelector('.ds-filters') as HTMLElement | null;
    const el = bar?.querySelector('.is-active') as HTMLElement | null;
    if (!bar || !el) return;
    const left = el.getBoundingClientRect().left - bar.getBoundingClientRect().left + bar.scrollLeft;
    const target = Math.max(0, left - bar.clientWidth / 2 + el.clientWidth / 2);
    bar.scrollTo({ left: target, behavior: prefersReduced() ? 'auto' : 'smooth' });
  }, [currentCat]);

  const jumpToGroup = (name: string, gi: number) => {
    const el = document.getElementById(`group-${gi}`);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 62;
    window.scrollTo({ top, behavior: prefersReduced() ? 'auto' : 'smooth' });
    setCurrentCat(name);
  };

  const jumpToItem = (id: string, n: number) => {
    const el = document.getElementById(`item-${n}`);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 72;
    window.scrollTo({ top, behavior: prefersReduced() ? 'auto' : 'smooth' });
    setActiveId(id);
  };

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
  const isLive = !offline && day?.source_mode === 'live';

  return (
    <div className="ds">
      <header className="ds-masthead">
        <div className="ds-brand">
          <span className="ds-mark"><DropMark /></span>
          <span className="ds-brand-text">
            <strong>情报蒸馏</strong>
            <small>DISTILL · DAILY INTELLIGENCE</small>
          </span>
        </div>
        <div className="ds-masthead-mid">
          {meta ? (
            <>
              <span className="ds-edition">{meta.cn}</span>
              <span className="ds-week">{meta.week}</span>
            </>
          ) : <span className="ds-edition">正在读取…</span>}
        </div>
        <div className="ds-masthead-right">
          <span className="ds-issue">NO.{meta ? meta.full.replaceAll('.', '') : '——'}</span>
          <span
            className={`ds-status ${!day || isLive ? '' : 'is-offline'}`}
            title={day ? (isLive ? '本次为实时抓取' : '本次读取的是缓存样例') : undefined}
          >
            <i aria-hidden="true" />
            {!day ? '读取中' : isLive ? '实时' : '样例数据'}
          </span>
        </div>
      </header>

      <div className="ds-datebar">
        <span className="ds-datebar-label">ARCHIVE</span>
        <div className="ds-dates">
          {days.map((d) => (
            <button
              key={d.date}
              type="button"
              className={d.date === day?.date ? 'is-active' : ''}
              onClick={() => void switchDay(d.date)}
            >
              {d.date.slice(5).replace('-', '.')}
            </button>
          ))}
          {days.length === 0 && <span className="ds-muted">暂无归档</span>}
        </div>
        <span className="ds-datebar-tail">把一天的信息，蒸馏成十分钟</span>
      </div>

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
          <section className="ds-hero">
            <div className="ds-hero-watermark" aria-hidden="true">DISTILL</div>
            <div className="ds-hero-inner">
              <div className="ds-kicker">
                <span>TODAY'S DISTILLATION</span>
                <i />
                <span>{meta?.full} · {total} 条</span>
              </div>
              <h1 className="ds-reveal" style={{ '--delay': '60ms' } as CSSProperties}>{day.headline}</h1>
              <p className="ds-overview ds-reveal" style={{ '--delay': '140ms' } as CSSProperties}>{day.overview}</p>
              <div className="ds-hero-foot">
                <div className="ds-funnel ds-reveal" style={{ '--delay': '220ms' } as CSSProperties}>
                  <div className="ds-funnel-head">
                    <span>蒸馏漏斗</span>
                    <em>{raw} → {kept}</em>
                  </div>
                  <div className="ds-funnel-inline">
                    <span className="is-raw"><b>{raw}</b>原始</span>
                    <span className="is-drop"><b>{dropped}</b>过滤</span>
                    <span className="is-kept"><b>{kept}</b>保留</span>
                  </div>
                  <div className="ds-funnel-track" aria-hidden="true">
                    {dropped > 0 && (
                      <div className="ds-funnel-bar is-drop" style={{ width: `${pct(dropped)}%` }}>
                        {dropEntries.map(([reason, v], i) => (
                          <span
                            key={reason}
                            className={`ds-seg s${i % 3}`}
                            style={{ width: `${(v / dropped) * 100}%` }}
                            title={`${reason} ${v}`}
                          />
                        ))}
                      </div>
                    )}
                    <div className="ds-funnel-bar is-kept" style={{ width: `${pct(kept)}%` }} />
                  </div>
                  {dropEntries.length > 0 && (
                    <div className="ds-funnel-reasons">
                      {dropEntries.map(([reason, v], i) => (
                        <span key={reason}><i className={`s${i % 3}`} />{reason} {v}</span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="ds-hero-side ds-reveal" style={{ '--delay': '300ms' } as CSSProperties}>
                  <div className="ds-fact">
                    <b>{day.stats.elapsed_sec ?? '—'}<em>s</em></b>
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
          </section>

          <div className={`ds-toolbar${stuck ? ' is-stuck' : ''}`}>
            <span ref={progressRef} className="ds-progress" aria-hidden="true" />
            <div className="ds-filters" role="navigation" aria-label="分类导航">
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
            </div>
            <span className="ds-toolbar-note">观点对照仅当材料有分歧时出现</span>
          </div>

          <div className="ds-layout">
            <aside className="ds-rail">
              <section className="ds-rail-block ds-index-block">
                <div className="ds-rail-head">
                  <h3>今日速览 <span>INDEX</span></h3>
                  <em>{total} 条</em>
                </div>
                <ol className="ds-index-list">
                  {orderedItems.map((it, i) => (
                    <li key={it.id} className={it.id === activeId ? 'is-active' : ''}>
                      <a
                        href={`#item-${i + 1}`}
                        aria-current={it.id === activeId ? 'true' : undefined}
                        onClick={(e) => { e.preventDefault(); jumpToItem(it.id, i + 1); }}
                      >
                        <span>{String(i + 1).padStart(2, '0')}</span>
                        <em>{it.title}</em>
                      </a>
                    </li>
                  ))}
                </ol>
                <p className="ds-rail-foot">点击标题跳到条目；原文链接在每条末尾。</p>
              </section>
            </aside>

            <div className="ds-feed">
              {groups.map((g) => (
                <section className="ds-group" key={g.name} id={`group-${g.gi}`}>
                  <div className="ds-group-head">
                    <h2>{g.name}</h2>
                    <span className="ds-group-line" />
                    <em>{String(g.items.length).padStart(2, '0')} 条</em>
                  </div>
                  {g.items.map((it) => (
                    <ItemCard key={it.id} item={it} number={indexById.get(it.id) ?? 0} topPick={day.top_pick} />
                  ))}
                </section>
              ))}
              {groups.length === 0 && <p className="ds-muted pad">今天没有可读的内容。</p>}
            </div>
          </div>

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
                  <div><dt>信源</dt><dd>{Object.entries(sourceCounts).map(([k, v]) => `${k === 'bilibili' ? 'B站' : k === 'zhihu' ? '知乎' : k} ${v}`).join(' · ') || '—'}</dd></div>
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
                <h3>怎么读 <span>HOW TO READ</span></h3>
                <p>先读「一句话」，再决定要不要看「为什么值得看」。</p>
                <p>「影响分析」是编辑判断，不是事实；「观点对照」只抽取原文里的不同立场，材料里没有分歧就不显示。</p>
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
    </div>
  );
}
