import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import type { DayMeta, DigestItem } from './types';

interface Props {
  open: boolean;
  onClose: () => void;
  items: { item: DigestItem; n: number }[];
  days: DayMeta[];
  currentDate?: string;
  theme: 'light' | 'dark';
  onJump: (n: number) => void;
  onSwitchDay: (date: string) => void;
  onToggleTheme: () => void;
  onClearRead: () => void;
  onScrollTop: () => void;
}

interface Row {
  key: string;
  group: string;
  label: string;
  hint?: string;
  run: () => void;
}

function Highlight({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

export default function CommandPalette({
  open, onClose, items, days, currentDate, theme, onJump, onSwitchDay, onToggleTheme, onClearRead, onScrollTop,
}: Props) {
  const [q, setQ] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQ('');
      setCursor(0);
      const t = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(t);
    }
  }, [open]);

  const rows = useMemo<Row[]>(() => {
    const all: Row[] = [
      ...items.map(({ item, n }) => ({
        key: `i-${item.id}`,
        group: '条目',
        label: item.title,
        hint: `${String(n).padStart(2, '0')} · ${item.category} · ${item.source_label}`,
        run: () => onJump(n),
      })),
      ...days.map((d) => ({
        key: `d-${d.date}`,
        group: '日期',
        label: d.date,
        hint: d.date === currentDate ? '当前' : `${d.item_count} 条`,
        run: () => onSwitchDay(d.date),
      })),
      { key: 'a-theme', group: '操作', label: theme === 'dark' ? '切换到浅色纸面' : '切换到深色夜读', hint: 'D', run: onToggleTheme },
      { key: 'a-top', group: '操作', label: '回到顶部', hint: 'T', run: onScrollTop },
      { key: 'a-clear', group: '操作', label: '清空已读标记', run: onClearRead },
    ];
    const kw = q.trim().toLowerCase();
    if (!kw) return all;
    return all.filter((r) => `${r.label} ${r.hint ?? ''} ${r.group}`.toLowerCase().includes(kw));
  }, [items, days, currentDate, theme, q, onJump, onSwitchDay, onToggleTheme, onClearRead, onScrollTop]);

  useEffect(() => { setCursor(0); }, [q]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-row="${cursor}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  if (!open) return null;

  const groups: { name: string; rows: Row[]; offset: number }[] = [];
  rows.forEach((r, i) => {
    const last = groups[groups.length - 1];
    if (last && last.name === r.group) last.rows.push(r);
    else groups.push({ name: r.group, rows: [r], offset: i });
  });

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
    if (e.key === 'ArrowDown' || (e.key === 'n' && e.ctrlKey)) {
      e.preventDefault();
      setCursor((c) => (rows.length ? (c + 1) % rows.length : 0));
    } else if (e.key === 'ArrowUp' || (e.key === 'p' && e.ctrlKey)) {
      e.preventDefault();
      setCursor((c) => (rows.length ? (c - 1 + rows.length) % rows.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const row = rows[cursor];
      if (row) { onClose(); row.run(); }
    }
  };

  return (
    <div className="ds-pal-layer" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="ds-pal" role="dialog" aria-modal="true" aria-label="搜索与命令" onKeyDown={onKeyDown}>
        <div className="ds-pal-input">
          <svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true">
            <circle cx="8.6" cy="8.6" r="5.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M13 13l4.2 4.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索标题、标签、分类，或输入日期…"
            aria-label="搜索"
          />
          <kbd>ESC</kbd>
        </div>

        <div className="ds-pal-list" ref={listRef}>
          {groups.map((g) => (
            <div className="ds-pal-group" key={g.name}>
              <div className="ds-pal-group-head">{g.name}<span>{g.rows.length}</span></div>
              {g.rows.map((r, i) => {
                const idx = g.offset + i;
                return (
                  <button
                    key={r.key}
                    type="button"
                    data-row={idx}
                    style={{ '--row-i': idx } as CSSProperties}
                    className={`ds-pal-row${idx === cursor ? ' is-cursor' : ''}`}
                    onMouseMove={() => setCursor(idx)}
                    onClick={() => { onClose(); r.run(); }}
                  >
                    <span className="ds-pal-label"><Highlight text={r.label} q={q.trim()} /></span>
                    {r.hint && <span className="ds-pal-hint">{r.hint}</span>}
                  </button>
                );
              })}
            </div>
          ))}
          {rows.length === 0 && <p className="ds-pal-empty">没有匹配「{q}」的内容</p>}
        </div>

        <div className="ds-pal-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
          <span><kbd>↵</kbd> 打开</span>
          <span><kbd>J</kbd><kbd>K</kbd> 条目间移动</span>
        </div>
      </div>
    </div>
  );
}
