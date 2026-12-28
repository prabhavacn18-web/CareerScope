import { useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Briefcase,
  Building2,
  ExternalLink,
  Info,
  MessageSquareCode,
  Search,
  Target,
} from 'lucide-react';
import { discoverJobs } from '../../lib/api';
import { saveJob } from '../../lib/db';
import type {
  DiscoveredJob,
  ResumeRecord,
  SavedJob,
  SourceCitation,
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

const JOB_SOURCES = [
  'LinkedIn Jobs',
  'Naukri.com',
  'Indeed',
  'Glassdoor',
  'Wellfound',
  'Company career websites',
];

interface JobsViewProps {
  uid: string;
  activeResume: ResumeRecord | null;
  savedJobs: SavedJob[];
  discoveredJobs: DiscoveredJob[];
  searchMeta: {
    queriesUsed: string[];
    sources: SourceCitation[];
    searchedAt: string;
    searchMode?: 'gemini_search' | 'live_feeds';
    notice?: string;
  } | null;
  onDiscovered: (
    jobs: DiscoveredJob[],
    meta: {
      queriesUsed: string[];
      sources: SourceCitation[];
      searchedAt: string;
      searchMode?: 'gemini_search' | 'live_feeds';
      notice?: string;
    }
  ) => void;
  onSavedJobAdded: (job: SavedJob) => void;
  onAnalyzeJob: (job: DiscoveredJob) => void;
  onResearchCompany: (company: string) => void;
  onResearchInterview: (company: string, role: string) => void;
  onGoToResume: () => void;
  geminiConfigured: boolean;
}

export function JobsView({
  uid,
  activeResume,
  savedJobs,
  discoveredJobs,
  searchMeta,
  onDiscovered,
  onSavedJobAdded,
  onAnalyzeJob,
  onResearchCompany,
  onResearchInterview,
  onGoToResume,
  geminiConfigured,
}: JobsViewProps) {
  const [roleQuery, setRoleQuery] = useState(
    activeResume?.suitableRoles?.[0] || ''
  );
  const [location, setLocation] = useState('Remote or India');
  const [experienceLevel, setExperienceLevel] = useState(
    (activeResume?.yearsExperience ?? 0) === 0 ? 'fresher' : 'mid'
  );
  const [selectedSources, setSelectedSources] = useState<string[]>(JOB_SOURCES);
  const [minScore, setMinScore] = useState(0);
  const [filterText, setFilterText] = useState('');
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const savedUrls = useMemo(
    () => new Set(savedJobs.map((j) => j.originalUrl.toLowerCase())),
    [savedJobs]
  );

  const filteredJobs = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return discoveredJobs.filter((j) => {
      if (j.matchScore < minScore) return false;
      if (!q) return true;
      return (
        j.title.toLowerCase().includes(q) ||
        j.company.toLowerCase().includes(q) ||
        j.location.toLowerCase().includes(q) ||
        j.source.toLowerCase().includes(q) ||
        j.skills.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [discoveredJobs, minScore, filterText]);

  const toggleSource = (src: string) => {
    setSelectedSources((prev) =>
      prev.includes(src) ? prev.filter((s) => s !== src) : [...prev, src]
    );
  };

  const handleDiscover = async () => {
    if (!activeResume && !roleQuery.trim()) {
      setError('Upload a resume or enter a target job role to start discovering real jobs.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await discoverJobs({
        resume: activeResume || { suitableRoles: [roleQuery.trim()] },
        roleQuery: roleQuery.trim() || undefined,
        location: location.trim() || undefined,
        experienceLevel,
        sources: selectedSources.length > 0 ? selectedSources : JOB_SOURCES,
      });
      onDiscovered(result.jobs, {
        queriesUsed: result.queriesUsed,
        sources: result.sources,
        searchedAt: result.searchedAt,
        searchMode: result.searchMode,
        notice: result.notice,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Job discovery failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (job: DiscoveredJob) => {
    setSavingId(job.id);
    setError('');
    try {
      const saved = await saveJob(uid, job, 'saved');
      onSavedJobAdded(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save job.');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="AI Job Discovery Agent"
        description="Search real, live listings across LinkedIn, Naukri, Indeed, Glassdoor, Wellfound, and company career sites grounded in web search results."
        actions={
          !activeResume && (
            <button
              onClick={onGoToResume}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Upload Resume First
            </button>
          )
        }
      />

      {!geminiConfigured && (
        <div
          role="status"
          className="flex items-start gap-2.5 px-4 py-3 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50 dark:bg-blue-950/30 text-xs text-blue-800 dark:text-blue-200"
        >
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
          <span>
            Live public job feeds (Remotive, Arbeitnow, Himalayas, Jobicy) are still available. Add GEMINI_API_KEY in Settings &gt; Secrets to enable AI-refined ranking and Google Search grounding.
          </span>
        </div>
      )}

      <Surface className="p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Target Role or Keywords
            </label>
            <input
              value={roleQuery}
              onChange={(e) => setRoleQuery(e.target.value)}
              placeholder={
                activeResume?.suitableRoles?.[0] || 'e.g. Frontend Developer, Data Analyst'
              }
              className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Location
            </label>
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Bengaluru, Remote, London"
              className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Experience Level
            </label>
            <select
              value={experienceLevel}
              onChange={(e) => setExperienceLevel(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            >
              <option value="student">Student / Intern</option>
              <option value="fresher">Fresher (0–1 yr)</option>
              <option value="mid">Mid-Level (2–5 yrs)</option>
              <option value="senior">Senior (5+ yrs)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Sources:
            </span>
            {JOB_SOURCES.map((src) => (
              <label
                key={src}
                className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={selectedSources.includes(src)}
                  onChange={() => toggleSource(src)}
                  className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500/40"
                />
                <span>{src}</span>
              </label>
            ))}
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleDiscover()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Search className="w-4 h-4" />
            {loading ? 'Searching live jobs...' : 'Run Discovery Agent'}
          </button>
        </div>
      </Surface>

      {error && <InlineError message={error} onRetry={handleDiscover} />}

      {loading ? (
        <LoadingState
          label="Searching LinkedIn, Naukri, Indeed, Glassdoor, Wellfound & career pages..."
          detail="Deduplicating listings, verifying real application URLs, and ranking matches against your resume."
        />
      ) : discoveredJobs.length === 0 ? (
        <EmptyState
          icon={<Briefcase className="w-5 h-5" />}
          title="Ready to discover live jobs"
          description="Run the Discovery Agent to search real job postings matched to your resume skills, complete with direct Apply Now links."
        />
      ) : (
        <div className="space-y-5">
          {searchMeta?.notice && (
            <div
              role="status"
              className="flex items-start gap-2.5 px-4 py-3 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50 dark:bg-blue-950/30 text-xs text-blue-800 dark:text-blue-200 leading-relaxed"
            >
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
              <span>{searchMeta.notice}</span>
            </div>
          )}

          {/* Toolbar & Freshness */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <MetaRow
              items={[
                `${filteredJobs.length} of ${discoveredJobs.length} ranked jobs`,
                searchMeta ? `Searched ${new Date(searchMeta.searchedAt).toLocaleString()}` : undefined,
                searchMeta?.queriesUsed?.[0] ? `Queries: ${searchMeta.queriesUsed.length}` : undefined,
              ]}
            />
            <div className="flex flex-wrap items-center gap-3">
              <input
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filter company, skill, source..."
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <span>Min match</span>
                <select
                  value={minScore}
                  onChange={(e) => setMinScore(Number(e.target.value))}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums"
                >
                  <option value={0}>All</option>
                  <option value={50}>50%+</option>
                  <option value={70}>70%+</option>
                  <option value={80}>80%+</option>
                </select>
              </label>
            </div>
          </div>

          {/* Job List */}
          <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70">
            {filteredJobs.map((job) => {
              const isSaved = savedUrls.has(job.originalUrl.toLowerCase());
              const scoreColor =
                job.matchScore >= 75
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : job.matchScore >= 55
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-600 dark:text-slate-400';

              return (
                <article key={job.id} className="p-5 sm:p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="min-w-0 space-y-1.5">
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {job.title}
                      </h3>
                      <MetaRow
                        items={[
                          job.company,
                          job.location,
                          job.salary,
                          job.experienceRequired,
                          job.source,
                          job.postedDate,
                        ]}
                      />
                    </div>
                    <div className="flex items-center sm:flex-col sm:items-end gap-2 shrink-0">
                      <div className="text-right">
                        <span className={`font-mono text-xl font-semibold tabular-nums ${scoreColor}`}>
                          {job.matchScore}%
                        </span>
                        <span className="ml-1.5 sm:ml-0 sm:block text-xs text-slate-500 dark:text-slate-400">
                          match
                        </span>
                      </div>
                    </div>
                  </div>

                  {job.description && (
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-3xl">
                      {job.description}
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        Matching:{' '}
                      </span>
                      <span className="text-slate-600 dark:text-slate-400">
                        {job.matchingSkills.length > 0 ? job.matchingSkills.join(' · ') : 'Review full JD'}
                      </span>
                    </div>
                    <div>
                      <span className="font-semibold text-amber-700 dark:text-amber-400">
                        Missing:{' '}
                      </span>
                      <span className="text-slate-600 dark:text-slate-400">
                        {job.missingSkills.length > 0 ? job.missingSkills.join(' · ') : 'None flagged'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-2">
                    <a
                      href={job.originalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                    >
                      Apply Now
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      disabled={isSaved || savingId === job.id}
                      onClick={() => void handleSave(job)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                    >
                      {isSaved ? (
                        <BookmarkCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Bookmark className="w-3.5 h-3.5" />
                      )}
                      {isSaved ? 'Saved' : savingId === job.id ? 'Saving...' : 'Save Job'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onAnalyzeJob(job)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Target className="w-3.5 h-3.5" />
                      Skill Gap
                    </button>
                    <button
                      type="button"
                      onClick={() => onResearchCompany(job.company)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Building2 className="w-3.5 h-3.5" />
                      Research Company
                    </button>
                    <button
                      type="button"
                      onClick={() => onResearchInterview(job.company, job.title)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                    >
                      <MessageSquareCode className="w-3.5 h-3.5" />
                      Interview Intel
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Grounded Citations */}
          {searchMeta && searchMeta.sources.length > 0 && (
            <Surface className="p-5">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
                Verified Search Sources ({searchMeta.sources.length})
              </h3>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {searchMeta.sources.slice(0, 12).map((s) => (
                  <ExternalSourceLink key={s.url} url={s.url} label={s.title || s.sourceName || 'Source'} />
                ))}
              </div>
            </Surface>
          )}
        </div>
      )}
    </div>
  );
}
