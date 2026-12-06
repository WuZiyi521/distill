export interface Perspective {
  stance: string;
  point: string;
}

export interface DigestItem {
  id: string;
  source: string;
  source_label: string;
  title: string;
  url: string;
  author: string;
  excerpt: string;
  published_at?: string;
  duration?: number;
  heat?: string;
  category: string;
  tags: string[];
  one_liner: string;
  why: string;
  impact: string;
  perspectives: Perspective[];
  hot_comment?: string;
  reading_minutes?: number;
  degraded?: boolean;
}

export interface Failure {
  source: string;
  label: string;
  error: string;
}

export interface DigestDay {
  date: string;
  generated_at: string;
  source_mode: 'live' | 'fixtures' | 'offline-fallback';
  offline_fallback?: boolean;
  headline: string;
  overview: string;
  top_pick?: string;
  stats: {
    raw: number;
    kept: number;
    dropped?: Record<string, number>;
    sources?: Record<string, number>;
    categories?: string[];
    elapsed_sec?: number;
  };
  llm?: {
    model: string;
    degraded: number;
    usage?: { prompt_tokens?: number; completion_tokens?: number; calls?: number };
  };
  failures?: Failure[];
  items: DigestItem[];
}

export interface DayMeta {
  date: string;
  headline: string;
  item_count: number;
  generated_at: string;
  offline_fallback?: boolean;
}
