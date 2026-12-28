import { useEffect, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Building2,
  Download,
  MessageSquareCode,
  Search,
  Trash2,
} from 'lucide-react';
import { researchCompany } from '../../lib/api';
import {
  deleteCompanyReport,
  saveCompanyReport,
  toggleCompanySaved,
} from '../../lib/db';
import { exportCompanyReportPdf } from '../../lib/pdfExport';
import type { CompanyReport } from '../../types/career';
import {
  EmptyState,
  ExternalSourceLink,
  InlineError,
  LoadingState,
  MetaRow,
  SectionHeader,
  Surface,
} from '../ui/Primitives';

interface CompaniesViewProps {
  uid: string;
  reports: CompanyReport[];
  prefillCompany: string | null;
  onClearPrefill: () => void;
  onReportsChange: (next: CompanyReport[]) => void;
  onOpenInterviews: (company: string) => void;
  geminiConfigured: boolean;
}

export function CompaniesView({
  uid,
  reports,
  prefillCompany,
  onClearPrefill,
  onReportsChange,
  onOpenInterviews,
  geminiConfigured,
}: CompaniesViewProps) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<CompanyReport | null>(reports[0] || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (prefillCompany) {
      setQuery(prefillCompany);
      onClearPrefill();
    }
  }, [prefillCompany, onClearPrefill]);

  const handleResearch = async () => {
    const name = query.trim();
    if (name.length < 2) {
      setError('Enter a company name to research.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await researchCompany(name);
      const saved = await saveCompanyReport(uid, {
        ...data,
        isSaved: true,
      });
      onReportsChange([saved, ...reports]);
      setSelected(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Company research failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleSave = async (report: CompanyReport) => {
    try {
      const nextSaved = !report.isSaved;
      await toggleCompanySaved(uid, report.id, nextSaved);
      const updated = reports.map((r) => (r.id === report.id ? { ...r, isSaved: nextSaved } : r));
      onReportsChange(updated);
      if (selected?.id === report.id) setSelected({ ...report, isSaved: nextSaved });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update saved state.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteCompanyReport(uid, id);
      const next = reports.filter((r) => r.id !== id);
      onReportsChange(next);
      if (selected?.id === id) setSelected(next[0] || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete report.');
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="AI Company Research Agent"
        description="Generate grounded dossiers covering business models, revenue streams, financial facts vs. estimates, AI strategy, recent news, and SWOT analysis."
        actions={
          selected && (
            <>
              <button
                onClick={() => onOpenInterviews(selected.companyName)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <MessageSquareCode className="w-3.5 h-3.5" />
                Interview Intel
              </button>
              <button
                onClick={() => exportCompanyReportPdf(selected)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Export PDF
              </button>
            </>
          )
        }
      />

      {!geminiConfigured && (
        <InlineError message="GEMINI_API_KEY is not configured. Add it in Settings > Secrets to run company research." />
      )}

      <Surface className="p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleResearch();
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Enter company name (e.g. Stripe, Razorpay, Atlassian, NVIDIA, Zoho)..."
            className="flex-1 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Search className="w-4 h-4" />
            {loading ? 'Researching...' : 'Research Company'}
          </button>
        </form>
      </Surface>

      {error && <InlineError message={error} onRetry={handleResearch} />}

      {loading ? (
        <LoadingState
          label={`Researching ${query || 'company'} across live web sources...`}
          detail="Collecting leadership, revenue model, publicly reported financials, AI initiatives, recent news, and citations."
        />
      ) : !selected ? (
        <EmptyState
          icon={<Building2 className="w-5 h-5" />}
          title="No company reports yet"
          description="Enter any company above to generate a source-cited intelligence report you can save, compare, and export as PDF."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* History sidebar */}
          {reports.length > 0 && (
            <Surface className="lg:col-span-3 p-4 space-y-1.5 h-fit">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 px-2 mb-2">
                Research Library ({reports.length})
              </p>
              {reports.map((r) => (
                <div
                  key={r.id}
                  onClick={() => setSelected(r)}
                  className={`flex items-start justify-between gap-2 rounded-lg p-2.5 cursor-pointer transition-colors ${
                    selected.id === r.id
                      ? 'bg-blue-600/10 text-blue-700 dark:text-blue-300'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{r.companyName}</p>
                    <MetaRow items={[r.industry, r.researchDate]} />
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete ${r.companyName} report`}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDelete(r.id);
                    }}
                    className="text-slate-400 hover:text-red-500 shrink-0 mt-0.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </Surface>
          )}

          {/* Main Report */}
          <div className={`${reports.length > 0 ? 'lg:col-span-9' : 'lg:col-span-12'} space-y-6`}>
            <Surface className="p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div>
                  <h3 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                    {selected.companyName}
                  </h3>
                  <MetaRow
                    items={[
                      selected.industry,
                      selected.headquarters,
                      `Researched ${selected.researchDate}`,
                    ]}
                  />
                  {selected.website && (
                    <div className="mt-2">
                      <ExternalSourceLink url={selected.website} label={selected.website} />
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleSave(selected)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  {selected.isSaved ? (
                    <BookmarkCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Bookmark className="w-3.5 h-3.5" />
                  )}
                  {selected.isSaved ? 'Saved' : 'Save Company'}
                </button>
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {selected.overview}
              </p>
            </Surface>

            {/* Business Model & Financials */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Surface className="p-6 space-y-4">
                <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Business Model &amp; Revenue
                </h4>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {selected.businessModel}
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {selected.howItMakesMoney}
                </p>
                {selected.revenueSources.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                      Revenue Sources
                    </p>
                    <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-400 list-disc pl-4">
                      {selected.revenueSources.map((src, idx) => (
                        <li key={idx}>{src}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </Surface>

              <Surface className="p-6 space-y-4">
                <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Financial Performance
                </h4>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {selected.financialPerformance}
                </p>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 text-xs text-slate-600 dark:text-slate-400">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    Facts vs. Estimates:{' '}
                  </span>
                  {selected.factVsEstimateNote}
                </div>
              </Surface>
            </div>

            {/* Leadership, Products, Competitors */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <Surface className="p-5 space-y-3">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Founders &amp; Leadership
                </h4>
                <div className="space-y-2.5 text-xs">
                  {selected.leadership.length === 0 ? (
                    <p className="text-slate-500">Not disclosed.</p>
                  ) : (
                    selected.leadership.map((l, idx) => (
                      <div key={idx}>
                        <p className="font-semibold text-slate-800 dark:text-slate-200">{l.name}</p>
                        <p className="text-slate-500 dark:text-slate-400">{l.role}</p>
                      </div>
                    ))
                  )}
                </div>
              </Surface>

              <Surface className="p-5 space-y-3">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Products &amp; Services
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 list-disc pl-4">
                  {selected.productsServices.map((p, idx) => (
                    <li key={idx}>{p}</li>
                  ))}
                </ul>
              </Surface>

              <Surface className="p-5 space-y-3">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Industry Competitors
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {selected.competitors.length > 0
                    ? selected.competitors.join(' · ')
                    : 'Not specified.'}
                </p>
              </Surface>
            </div>

            {/* Tech / AI & Growth */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Surface className="p-6 space-y-3">
                <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Technology &amp; AI Initiatives
                </h4>
                <ul className="space-y-1.5 text-sm text-slate-600 dark:text-slate-400 list-disc pl-4">
                  {selected.techAndAiInitiatives.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </Surface>
              <Surface className="p-6 space-y-3">
                <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Growth Opportunities
                </h4>
                <ul className="space-y-1.5 text-sm text-slate-600 dark:text-slate-400 list-disc pl-4">
                  {selected.growthOpportunities.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </Surface>
            </div>

            {/* SWOT Matrix */}
            <Surface className="p-6">
              <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-4">
                SWOT Analysis
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {[
                  { title: 'Strengths', items: selected.swot?.strengths || [], tone: 'text-emerald-700 dark:text-emerald-400' },
                  { title: 'Weaknesses', items: selected.swot?.weaknesses || [], tone: 'text-amber-700 dark:text-amber-400' },
                  { title: 'Opportunities', items: selected.swot?.opportunities || [], tone: 'text-blue-700 dark:text-blue-400' },
                  { title: 'Threats', items: selected.swot?.threats || [], tone: 'text-red-700 dark:text-red-400' },
                ].map((quad) => (
                  <div key={quad.title} className="pt-3 border-t border-slate-200 dark:border-slate-800">
                    <p className={`text-xs font-semibold mb-2 ${quad.tone}`}>{quad.title}</p>
                    <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-400 list-disc pl-4">
                      {quad.items.length > 0 ? (
                        quad.items.map((item, idx) => <li key={idx}>{item}</li>)
                      ) : (
                        <li>None identified</li>
                      )}
                    </ul>
                  </div>
                ))}
              </div>
            </Surface>

            {/* Recent News */}
            {selected.recentNews.length > 0 && (
              <Surface className="p-6 space-y-4">
                <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Recent News
                </h4>
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {selected.recentNews.map((n, idx) => (
                    <div key={idx} className={idx > 0 ? 'pt-3.5 mt-3.5' : ''}>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {n.title}
                        </p>
                        <span className="text-xs text-slate-500 font-mono tabular-nums">
                          {n.date}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {n.summary}
                      </p>
                      {n.url && (
                        <div className="mt-1.5">
                          <ExternalSourceLink url={n.url} label="Read article" />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </Surface>
            )}

            {/* Sources */}
            {selected.sources.length > 0 && (
              <Surface className="p-5">
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
                  Research Sources ({selected.sources.length})
                </h4>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {selected.sources.map((s) => (
                    <ExternalSourceLink
                      key={s.url}
                      url={s.url}
                      label={s.title || s.sourceName || 'Source'}
                    />
                  ))}
                </div>
              </Surface>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
