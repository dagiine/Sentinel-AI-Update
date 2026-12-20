import React, { useEffect, useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, Loader2, Search } from 'lucide-react';
import { useLang } from '../lib/i18n';

interface ModelMetric {
  model: string;
  dataset: string;
  frames: number;
  roc_auc: number;
  pr_auc_normal: number;
  eer: number;
  details: string;
}

interface ResearchMetricsPayload {
  positive_class: string;
  evaluation: string;
  note: string;
  dataset: {
    train_json: number;
    train_segments: number;
    test_json: number;
    test_segments: number;
    evaluated_frames: number;
    normal_frames: number;
    abnormal_frames: number;
    pose_coverage_pct: number;
    segment_length: number;
    keypoints: number;
  };
  models: ModelMetric[];
  knowledge_documents: number;
  rag_evaluation?: {
    total: number;
    correct: number;
    accuracy_percent: number;
  } | null;
}

interface RetrievedSource {
  id: string;
  source: string;
  text: string;
  score: number;
}

export const ResearchMetricsSection: React.FC = () => {
  const { lang } = useLang();
  const [open, setOpen] = useState(false);
  const [metrics, setMetrics] = useState<ResearchMetricsPayload | null>(null);
  const [loadingMetrics, setLoadingMetrics] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [sources, setSources] = useState<RetrievedSource[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  useEffect(() => {
    if (!open || metrics) return;
    let active = true;
    setLoadingMetrics(true);
    void fetch('/api/research/metrics')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ResearchMetricsPayload | null) => {
        if (active && data) setMetrics(data);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoadingMetrics(false);
      });
    return () => {
      active = false;
    };
  }, [open, metrics]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q || searching) return;
    setSearching(true);
    setHasSearched(true);
    try {
      const res = await fetch('/api/research/retrieve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q }),
      });
      if (res.ok) {
        const data = (await res.json()) as { sources?: RetrievedSource[] };
        setSources(Array.isArray(data.sources) ? data.sources : []);
      } else {
        setSources([]);
      }
    } catch {
      setSources([]);
    } finally {
      setSearching(false);
    }
  };

  return (
    <section
      aria-label={lang === 'en' ? 'PoseLift Research Metrics & Knowledge Base' : 'PoseLift судалгааны үзүүлэлт ба мэдлэгийн сан'}
      className="no-print rounded-[20px] border border-[#d7d3ca] dark:border-[#302f2f] bg-[#ffffff] dark:bg-[#111110] overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#f7f5f0]/70 dark:hover:bg-[#161616]/70 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <BookOpen className="w-4 h-4 text-[#65635e] dark:text-[#8e8c87] shrink-0" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#161616] dark:text-[#efece6] truncate">
              {lang === 'en'
                ? 'PoseLift Research Metrics & Knowledge Base'
                : 'PoseLift судалгааны үзүүлэлт ба мэдлэгийн сан'}
            </h2>
            <p className="text-[11px] text-[#65635e] dark:text-[#8e8c87] truncate">
              {lang === 'en'
                ? 'STG-NF vs Isolation Forest benchmark · 10 knowledge docs'
                : 'STG-NF ба Isolation Forest харьцуулалт · 10 баримтын мэдлэгийн сан'}
            </p>
          </div>
        </div>
        {open ? (
          <ChevronUp className="w-4 h-4 text-[#65635e] dark:text-[#8e8c87] shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-[#65635e] dark:text-[#8e8c87] shrink-0" />
        )}
      </button>

      {open && (
        <div className="border-t border-[#e7e4de] dark:border-[#262523] p-5 space-y-5">
          {loadingMetrics ? (
            <div className="flex items-center gap-2 text-xs text-[#65635e] dark:text-[#8e8c87] py-4">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{lang === 'en' ? 'Loading metrics…' : 'Үзүүлэлт ачаалж байна…'}</span>
            </div>
          ) : metrics ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="rounded-[12px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] px-3 py-2.5">
                  <div className="text-[10.5px] text-[#65635e] dark:text-[#8e8c87]">Train / Test JSON</div>
                  <div className="mt-0.5 font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
                    {metrics.dataset.train_json} / {metrics.dataset.test_json}
                  </div>
                </div>
                <div className="rounded-[12px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] px-3 py-2.5">
                  <div className="text-[10.5px] text-[#65635e] dark:text-[#8e8c87]">
                    {lang === 'en' ? 'Evaluated frames' : 'Үнэлсэн кадр'}
                  </div>
                  <div className="mt-0.5 font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
                    {metrics.dataset.evaluated_frames.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-[12px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] px-3 py-2.5">
                  <div className="text-[10.5px] text-[#65635e] dark:text-[#8e8c87]">Pose coverage</div>
                  <div className="mt-0.5 font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
                    {metrics.dataset.pose_coverage_pct.toFixed(2)}%
                  </div>
                </div>
                {metrics.rag_evaluation && (
                  <div className="rounded-[12px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] px-3 py-2.5">
                    <div className="text-[10.5px] text-[#65635e] dark:text-[#8e8c87]">
                      {lang === 'en' ? 'RAG Eval (20 Qs)' : 'RAG үнэлгээ (20)'}
                    </div>
                    <div className="mt-0.5 font-mono-tabular font-semibold text-[#237a4b] dark:text-[#5fb477]">
                      {metrics.rag_evaluation.correct}/{metrics.rag_evaluation.total} ({metrics.rag_evaluation.accuracy_percent}%)
                    </div>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#e7e4de] dark:border-[#262523] text-[#65635e] dark:text-[#8e8c87]">
                      <th className="py-2 pr-3 font-medium">{lang === 'en' ? 'Model' : 'Загвар'}</th>
                      <th className="py-2 pr-3 font-medium">ROC-AUC</th>
                      <th className="py-2 pr-3 font-medium">PR-AUC (Normal)</th>
                      <th className="py-2 pr-3 font-medium">EER</th>
                      <th className="py-2 font-medium">{lang === 'en' ? 'Setup' : 'Тохиргоо'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {metrics.models.map((m) => (
                      <tr key={m.model} className="border-b border-[#e7e4de]/70 dark:border-[#262523]/70 last:border-b-0">
                        <td className="py-2.5 pr-3 font-semibold text-[#161616] dark:text-[#efece6]">
                          {m.model}
                        </td>
                        <td className="py-2.5 pr-3 font-mono-tabular">{(m.roc_auc * 100).toFixed(2)}%</td>
                        <td className="py-2.5 pr-3 font-mono-tabular">{(m.pr_auc_normal * 100).toFixed(2)}%</td>
                        <td className="py-2.5 pr-3 font-mono-tabular">{m.eer.toFixed(4)}</td>
                        <td className="py-2.5 text-[11px] text-[#65635e] dark:text-[#8e8c87]">{m.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <p className="text-[11px] text-[#65635e] dark:text-[#8e8c87]">
                {lang === 'en'
                  ? 'Note: Offline academic benchmark on 4,846 PoseLift test frames (positive class = Normal). PR-AUC Normal is not classification accuracy.'
                  : metrics.note}
              </p>
            </>
          ) : null}

          <div className="pt-4 border-t border-[#e7e4de] dark:border-[#262523] space-y-3">
            <form onSubmit={(e) => void handleSearch(e)} className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[#65635e] dark:text-[#8e8c87] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    lang === 'en'
                      ? 'Search knowledge base (e.g. ROC-AUC, safety, limitations)…'
                      : 'Мэдлэгийн сангаас хайх (ж: ROC-AUC, аюулгүй байдал, хязгаарлалт)…'
                  }
                  className="w-full pl-9 pr-3 py-2 text-xs border border-[#d7d3ca] dark:border-[#302f2f] rounded-full bg-[#f7f5f0] dark:bg-[#161616] text-[#161616] dark:text-[#efece6]"
                />
              </div>
              <button
                type="submit"
                disabled={!query.trim() || searching}
                className="rounded-full bg-[#161616] text-[#efece6] dark:bg-[#efece6] dark:text-[#161616] hover:bg-[#2a2926] dark:hover:bg-white disabled:opacity-45 py-2 px-4 text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                {searching
                  ? lang === 'en'
                    ? 'Searching…'
                    : 'Хайж байна…'
                  : lang === 'en'
                    ? 'Search'
                    : 'Хайх'}
              </button>
            </form>

            {sources.length > 0 && (
              <div className="space-y-2">
                {sources.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-[12px] border border-[#e7e4de] dark:border-[#262523] bg-[#f7f5f0] dark:bg-[#161616] p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10.5px] text-[#65635e] dark:text-[#8e8c87]">
                      <span className="font-mono-tabular font-semibold text-[#161616] dark:text-[#efece6]">
                        [{s.id}] · {s.source}
                      </span>
                      <span className="font-mono-tabular">{s.score.toFixed(3)}</span>
                    </div>
                    <p className="text-[#3e3d39] dark:text-[#d5d2cc] leading-relaxed">{s.text}</p>
                  </div>
                ))}
              </div>
            )}

            {hasSearched && !searching && sources.length === 0 && (
              <p className="text-xs text-[#65635e] dark:text-[#8e8c87]">
                {lang === 'en'
                  ? 'No matching documents found.'
                  : 'Тохирох баримт олдсонгүй.'}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
