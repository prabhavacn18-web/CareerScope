import { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Download,
  GraduationCap,
  MessageSquareCode,
  Search,
} from 'lucide-react';
import { researchInterviews } from '../../lib/api';
import { saveInterviewItem, saveInterviewReport } from '../../lib/db';
import { exportInterviewReportPdf } from '../../lib/pdfExport';
import type {
  InterviewItem,
  InterviewQuestion,
  InterviewReport,
} from '../../types/career';
import {
  EmptyState,
  ExternalSourceLink,
  InlineError,
  LoadingState,
  MetaRow,
  SectionHeader,
  Surface,
} from '../ui/Primitives';

interface InterviewsViewProps {
  uid: string;
  reports: InterviewReport[];
  savedItems: InterviewItem[];
  prefill: { company: string; role: string } | null;
  onClearPrefill: () => void;
  onReportsChange: (next: InterviewReport[]) => void;
  onItemSaved: (item: InterviewItem) => void;
  onOpenPrep: (company: string, role: string) => void;
  geminiConfigured: boolean;
}

export function InterviewsView({
  uid,
  reports,
  savedItems,
  prefill,
  onClearPrefill,
  onReportsChange,
  onItemSaved,
  onOpenPrep,
  geminiConfigured,
}: InterviewsViewProps) {
  const [companyName, setCompanyName] = useState('');
  const [role, setRole] = useState('Software Engineer');
  const [selected, setSelected] = useState<InterviewReport | null>(reports[0] || null);
  const [originFilter, setOriginFilter] = useState<'all' | 'historical_reported' | 'ai_practice'>(
    'all'
  );
  const [loading, setLoading] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (prefill) {
      setCompanyName(prefill.company);
      if (prefill.role) setRole(prefill.role);
      onClearPrefill();
    }
  }, [prefill, onClearPrefill]);

  const bookmarkedTexts = useMemo(
    () => new Set(savedItems.map((i) => i.question.trim().toLowerCase())),
    [savedItems]
  );

  const handleResearch = async () => {
    if (companyName.trim().length < 2 || role.trim().length < 2) {
      setError('Please enter both a company name and target role.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await researchInterviews(companyName.trim(), role.trim());
      const saved = await saveInterviewReport(uid, data);
      onReportsChange([saved, ...reports]);
      setSelected(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Interview research failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleBookmark = async (roundName: string, q: InterviewQuestion) => {
    if (!selected) return;
    const key = `${roundName}::${q.question}`;
    setSavingKey(key);
    try {
      const saved = await saveInterviewItem(uid, {
        companyName: selected.companyName,
        role: selected.role,
        round: roundName,
        question: q.question,
        topic: q.topic,
        difficulty: q.difficulty,
        reportedYear: q.reportedYear,
        originType: q.originType,
        sourceName: q.sourceName,
        sourceUrl: q.sourceUrl,
        answerGuidance: q.answerGuidance || '',
        followUps: q.followUps || [],
        isBookmarked: true,
        progressStatus: 'todo',
        notes: '',
      });
      onItemSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not bookmark question.');
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="AI Interview Intelligence"
        description="Search GeeksforGeeks, Glassdoor, LeetCode Discuss, AmbitionBox, Reddit, and public blogs to inspect rounds and reported questions—strictly labeled vs. AI practice."
        actions={
          selected && (
            <>
              <button
                onClick={() => onOpenPrep(selected.companyName, selected.role)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <GraduationCap className="w-3.5 h-3.5" />
                Generate Prep Kit
              </button>
              <button
                onClick={() => exportInterviewReportPdf(selected)}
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
        <InlineError message="GEMINI_API_KEY is not configured. Add it in Settings > Secrets to research interviews." />
      )}

      <Surface className="p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleResearch();
          }}
          className="grid grid-cols-1 md:grid-cols-12 gap-3"
        >
          <input
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="Company name (e.g. Amazon, Flipkart, Google)"
            className="md:col-span-5 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
          <input
            value={role}
            onChange={(e) => setRole(e.target.value)}
            placeholder="Role (e.g. SDE 1, Frontend Engineer, Data Analyst)"
            className="md:col-span-4 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
          <button
            type="submit"
            disabled={loading}
            className="md:col-span-3 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Search className="w-4 h-4" />
            {loading ? 'Searching...' : 'Research Rounds'}
          </button>
        </form>
      </Surface>

      {error && <InlineError message={error} onRetry={handleResearch} />}

      {loading ? (
        <LoadingState
          label={`Gathering interview experiences for ${role} at ${companyName}...`}
          detail="Searching GeeksforGeeks, Glassdoor, LeetCode Discuss, AmbitionBox, Reddit, and public blogs."
        />
      ) : !selected ? (
        <EmptyState
          icon={<MessageSquareCode className="w-5 h-5" />}
          title="No interview dossiers yet"
          description="Enter a target company and role to collect publicly reported interview questions organized by round."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {reports.length > 0 && (
            <Surface className="lg:col-span-3 p-4 space-y-1.5 h-fit">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 px-2 mb-2">
                Saved Research ({reports.length})
              </p>
              {reports.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelected(r)}
                  className={`w-full text-left rounded-lg p-2.5 transition-colors ${
                    selected.id === r.id
                      ? 'bg-blue-600/10 text-blue-700 dark:text-blue-300'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <p className="text-sm font-semibold truncate">{r.companyName}</p>
                  <MetaRow items={[r.role, r.researchDate]} />
                </button>
              ))}
            </Surface>
          )}

          <div className={`${reports.length > 0 ? 'lg:col-span-9' : 'lg:col-span-12'} space-y-6`}>
            <Surface className="p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-xl font-bold text-slate-900 dark:text-slate-50">
                    {selected.companyName} — {selected.role}
                  </h3>
                  <MetaRow items={[`Researched ${selected.researchDate}`, `${selected.rounds.length} rounds`]} />
                </div>
                <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 shrink-0">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'historical_reported', label: 'Reported Only' },
                    { id: 'ai_practice', label: 'AI Practice' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() =>
                        setOriginFilter(tab.id as 'all' | 'historical_reported' | 'ai_practice')
                      }
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        originFilter === tab.id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {selected.processOverview}
              </p>
              {selected.commonTopics.length > 0 && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Frequent Topics:{' '}
                  </span>
                  {selected.commonTopics.join(' · ')}
                </p>
              )}
            </Surface>

            {/* Rounds */}
            <div className="space-y-5">
              {selected.rounds.map((round, rIdx) => {
                const visibleQuestions = round.questions.filter(
                  (q) => originFilter === 'all' || q.originType === originFilter
                );
                if (visibleQuestions.length === 0) return null;

                return (
                  <Surface key={`${round.roundName}-${rIdx}`} className="overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
                      <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {round.roundName}
                      </h4>
                      {round.description && (
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                          {round.description}
                        </p>
                      )}
                    </div>
                    <div className="divide-y divide-slate-200 dark:divide-slate-800">
                      {visibleQuestions.map((q, qIdx) => {
                        const isBookmarked = bookmarkedTexts.has(q.question.trim().toLowerCase());
                        const isHistorical = q.originType === 'historical_reported';
                        const key = `${round.roundName}::${q.question}`;

                        return (
                          <div key={qIdx} className="p-5 sm:px-6 space-y-2.5">
                            <div className="flex items-start justify-between gap-4">
                              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                                {q.question}
                              </p>
                              <button
                                type="button"
                                disabled={isBookmarked || savingKey === key}
                                onClick={() => void handleBookmark(round.roundName, q)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
                              >
                                {isBookmarked ? (
                                  <BookmarkCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                ) : (
                                  <Bookmark className="w-3.5 h-3.5" />
                                )}
                                {isBookmarked ? 'Saved' : 'Save'}
                              </button>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                                <span
                                  className={`font-semibold ${
                                    isHistorical
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-blue-600 dark:text-blue-400'
                                  }`}
                                >
                                  {isHistorical ? 'Candidate-Reported' : 'AI Practice'}
                                </span>
                                <span aria-hidden="true" className="text-slate-400">·</span>
                                <span className="text-slate-600 dark:text-slate-400">{q.topic}</span>
                                <span aria-hidden="true" className="text-slate-400">·</span>
                                <span className="text-slate-600 dark:text-slate-400">{q.difficulty}</span>
                                <span aria-hidden="true" className="text-slate-400">·</span>
                                <span className="text-slate-500 font-mono tabular-nums">
                                  {q.reportedYear}
                                </span>
                              </div>
                              {q.sourceUrl && (
                                <ExternalSourceLink url={q.sourceUrl} label={q.sourceName || 'Source'} />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </Surface>
                );
              })}
            </div>

            {selected.sources.length > 0 && (
              <Surface className="p-5">
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
                  Public Interview Sources ({selected.sources.length})
                </h4>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {selected.sources.map((s) => (
                    <ExternalSourceLink key={s.url} url={s.url} label={s.title || s.sourceName || 'Source'} />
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
