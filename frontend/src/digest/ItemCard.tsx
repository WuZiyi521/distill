import { useReveal } from './hooks';
import type { DigestItem } from './types';

interface Props {
  item: DigestItem;
  number: number;
  isTop?: boolean;
  isRead?: boolean;
  isActive?: boolean;
  onToggleRead: (id: string) => void;
  onCopy: (item: DigestItem) => void;
}

const STANCE_TONE = ['s0', 's1', 's2'] as const;

export function SourceChip({ item }: { item: DigestItem }) {
  const isBili = item.source === 'bilibili';
  return (
    <span className={`ds-src ${isBili ? 'is-bili' : 'is-zhihu'}`}>
      <i aria-hidden="true" />
      {item.source_label || (isBili ? 'B站' : '知乎')}
    </span>
  );
}

function ClockIcon() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <path d="M8 4.6V8l2.4 1.6" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

export default function ItemCard({ item, number, isTop, isRead, isActive, onToggleRead, onCopy }: Props) {
  const ref = useReveal<HTMLElement>((number % 4) * 40);
  const mins = item.reading_minutes || 1;
  const persp = item.perspectives?.length >= 2 ? item.perspectives.slice(0, 3) : [];

  return (
    <article
      ref={ref}
      className={`ds-item ds-io${isTop ? ' is-top' : ''}${isRead ? ' is-read' : ''}${isActive ? ' is-active' : ''}`}
      id={`item-${number}`}
      data-n={number}
    >
      <div className="ds-item-index" aria-hidden="true">
        <span>{String(number).padStart(2, '0')}</span>
      </div>

      <div className="ds-item-main">
        <header className="ds-item-meta">
          <SourceChip item={item} />
          <span className="ds-cat">{item.category}</span>
          {item.heat && <span className="ds-heat">{item.heat}</span>}
          {isTop && <span className="ds-top-pick">编辑首选</span>}
          <span className="ds-read"><ClockIcon />{mins} min</span>
        </header>

        <h3 className="ds-item-title">
          <a href={item.url} target="_blank" rel="noreferrer">{item.title}</a>
        </h3>

        <p className="ds-one">{item.one_liner}</p>

        <div className="ds-cols">
          <section className="ds-col">
            <h4><i aria-hidden="true" />为什么值得看</h4>
            <p>{item.why || '—'}</p>
          </section>
          <section className="ds-col">
            <h4><i aria-hidden="true" />影响分析</h4>
            <p>{item.impact || '—'}</p>
          </section>
        </div>

        {persp.length > 0 && (
          <div className="ds-persp">
            <h4>
              观点对照
              <span>{persp.length} 种立场 · PERSPECTIVES</span>
            </h4>
            <ul className="ds-persp-list">
              {persp.map((p, i) => (
                <li key={`${p.stance}-${i}`} className={STANCE_TONE[i % 3]}>
                  <span className="ds-stance"><i aria-hidden="true" />{p.stance || '其他'}</span>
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

        <footer className="ds-item-foot">
          <div className="ds-tags">
            {item.tags?.slice(0, 4).map((t) => <span key={t}>{t}</span>)}
          </div>
          <div className="ds-actions">
            <button type="button" className="ds-act" onClick={() => onCopy(item)}>
              复制链接
            </button>
            <button
              type="button"
              className={`ds-act${isRead ? ' is-on' : ''}`}
              onClick={() => onToggleRead(item.id)}
              aria-pressed={isRead}
            >
              <i aria-hidden="true" />
              {isRead ? '已读' : '标记已读'}
            </button>
            <a className="ds-open" href={item.url} target="_blank" rel="noreferrer">
              去原处 <span aria-hidden="true">↗</span>
            </a>
          </div>
        </footer>
      </div>
    </article>
  );
}
