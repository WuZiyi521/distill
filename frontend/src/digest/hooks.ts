import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

/* ---------- 滚动入场：进入视口后加 data-in ---------- */

type Handler = () => void;
let io: IntersectionObserver | null = null;
const handlers = new WeakMap<Element, Handler>();

function getObserver(): IntersectionObserver | null {
  if (typeof IntersectionObserver === 'undefined') return null;
  if (!io) {
    io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          handlers.get(e.target)?.();
          io?.unobserve(e.target);
        }
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.05 },
    );
  }
  return io;
}

export function useReveal<T extends HTMLElement>(delay = 0) {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--io-delay', `${delay}ms`);
    const show: Handler = () => { el.dataset.in = '1'; };
    const o = getObserver();
    if (!o) { show(); return; }
    handlers.set(el, show);
    o.observe(el);
    return () => { o.unobserve(el); handlers.delete(el); };
  }, [delay]);
  return ref;
}

/* ---------- 数字落定：先乱码，再从左到右逐位锁定 ---------- */

const DIGITS = '0123456789';

export function useScramble(text: string, opts: { duration?: number; delay?: number; run?: boolean } = {}) {
  const { duration = 700, delay = 0, run = true } = opts;
  const [out, setOut] = useState(text);

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!run || reduce || !/\d/.test(text)) { setOut(text); return; }

    const chars = [...text];
    let raf = 0;
    const t0 = performance.now() + delay;

    const tick = (now: number) => {
      const p = now < t0 ? 0 : Math.min(1, (now - t0) / duration);
      const locked = Math.floor(p * chars.length);
      let s = '';
      for (let i = 0; i < chars.length; i++) {
        const c = chars[i];
        s += i < locked || !/\d/.test(c) ? c : DIGITS[Math.floor(Math.random() * 10)];
      }
      setOut(p >= 1 ? text : s);
      if (p < 1) raf = window.requestAnimationFrame(tick);
    };

    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [text, duration, delay, run]);

  return out;
}

/* ---------- 主题（带圆形扩散的 View Transition） ---------- */

export type Theme = 'light' | 'dark';
const THEME_KEY = 'distill:theme';

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const q = new URLSearchParams(window.location.search).get('theme');
      if (q === 'dark' || q === 'light') return q;
      return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* 隐私模式下忽略 */ }
  }, [theme]);

  const toggle = useCallback((origin?: { x: number; y: number }) => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void> };
    };
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!doc.startViewTransition || reduce) { setTheme(next); return; }

    const x = origin?.x ?? window.innerWidth - 72;
    const y = origin?.y ?? 44;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const transition = doc.startViewTransition(() => { flushSync(() => setTheme(next)); });
    void transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`],
          },
          {
            duration: 640,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)',
          },
        );
      })
      .catch(() => { /* 动画失败不影响主题切换 */ });
  }, [theme]);

  return { theme, toggle };
}

/* ---------- 已读标记（本地持久化） ---------- */

export function useReadSet(key: string) {
  const [read, setRead] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(key);
      return new Set<string>(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      return new Set<string>();
    }
  });

  const persist = (next: Set<string>) => {
    try { localStorage.setItem(key, JSON.stringify([...next])); } catch { /* ignore */ }
  };

  const toggle = useCallback((id: string) => {
    setRead((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      persist(next);
      return next;
    });
  }, []);

  const clear = useCallback(() => {
    setRead(new Set<string>());
    persist(new Set<string>());
  }, []);

  return { read, toggle, clear };
}

/* ---------- 复制到剪贴板 ---------- */

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* 退回 execCommand */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
