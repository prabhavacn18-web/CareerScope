import { useState } from 'react';
import { Columns3, ExternalLink } from 'lucide-react';
import type { CompanyReport, SavedJob } from '../../types/career';
import { EmptyState, SectionHeader, Surface } from '../ui/Primitives';

interface CompareViewProps {
  savedJobs: SavedJob[];
  companyReports: CompanyReport[];
}

export function CompareView({ savedJobs, companyReports }: CompareViewProps) {
  const [mode, setMode] = useState<'jobs' | 'companies'>('jobs');
  const [jobA, setJobA] = useState(savedJobs[0]?.id || '');
  const [jobB, setJobB] = useState(savedJobs[1]?.id || '');
  const [compA, setCompA] = useState(companyReports[0]?.id || '');
  const [compB, setCompB] = useState(companyReports[1]?.id || '');

  const selectedJobA = savedJobs.find((j) => j.id === jobA) || savedJobs[0];
  const selectedJobB = savedJobs.find((j) => j.id === jobB) || savedJobs[1];

  const selectedCompA = companyReports.find((c) => c.id === compA) || companyReports[0];
  const selectedCompB = companyReports.find((c) => c.id === compB) || companyReports[1];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Compare Jobs & Companies"
        description="Evaluate saved roles or company research dossiers side-by-side to prioritize applications and interview focus."
      />

      <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 w-fit">
        <button
          type="button"
          onClick={() => setMode('jobs')}
          className={`px-4 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            mode === 'jobs'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Compare Jobs ({savedJobs.length})
        </button>
        <button
          type="button"
          onClick={() => setMode('companies')}
          className={`px-4 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            mode === 'companies'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Compare Companies ({companyReports.length})
        </button>
      </div>

      {mode === 'jobs' ? (
        savedJobs.length < 2 ? (
          <EmptyState
            icon={<Columns3 className="w-5 h-5" />}
            title="Save at least two jobs to compare"
            description="Bookmark two or more roles from Job Discovery to compare match score, compensation, skills, and experience requirements side-by-side."
          />
        ) : (
          <Surface className="overflow-x-auto">
            <div className="grid grid-cols-3 gap-4 p-5 border-b border-slate-200 dark:border-slate-800 min-w-[680px]">
              <div className="text-xs font-semibold text-slate-500 flex items-center">
                Attribute
              </div>
              <select
                value={selectedJobA?.id || ''}
                onChange={(e) => setJobA(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold"
              >
                {savedJobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title} — {j.company}
                  </option>
                ))}
              </select>
              <select
                value={selectedJobB?.id || ''}
                onChange={(e) => setJobB(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold"
              >
                {savedJobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title} — {j.company}
                  </option>
                ))}
              </select>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 min-w-[680px] text-sm">
              {[
                {
                  label: 'Match Score',
                  a: `${selectedJobA?.matchScore ?? 0}%`,
                  b: `${selectedJobB?.matchScore ?? 0}%`,
                  mono: true,
                },
                { label: 'Company', a: selectedJobA?.company, b: selectedJobB?.company },
                { label: 'Location', a: selectedJobA?.location, b: selectedJobB?.location },
                { label: 'Compensation', a: selectedJobA?.salary, b: selectedJobB?.salary },
                {
                  label: 'Experience',
                  a: selectedJobA?.experienceRequired,
                  b: selectedJobB?.experienceRequired,
                },
                { label: 'Source', a: selectedJobA?.source, b: selectedJobB?.source },
                { label: 'Status', a: selectedJobA?.status, b: selectedJobB?.status },
                {
                  label: 'Matching Skills',
                  a: (selectedJobA?.matchingSkills || []).join(' · ') || '—',
                  b: (selectedJobB?.matchingSkills || []).join(' · ') || '—',
                },
                {
                  label: 'Missing Skills',
                  a: (selectedJobA?.missingSkills || []).join(' · ') || '—',
                  b: (selectedJobB?.missingSkills || []).join(' · ') || '—',
                },
              ].map((row) => (
                <div key={row.label} className="grid grid-cols-3 gap-4 px-5 py-3.5">
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {row.label}
                  </div>
                  <div
                    className={`text-xs text-slate-800 dark:text-slate-200 leading-relaxed ${
                      row.mono ? 'font-mono tabular-nums text-base font-semibold text-blue-600 dark:text-blue-400' : ''
                    }`}
                  >
                    {row.a || '—'}
                  </div>
                  <div
                    className={`text-xs text-slate-800 dark:text-slate-200 leading-relaxed ${
                      row.mono ? 'font-mono tabular-nums text-base font-semibold text-blue-600 dark:text-blue-400' : ''
                    }`}
                  >
                    {row.b || '—'}
                  </div>
                </div>
              ))}
              <div className="grid grid-cols-3 gap-4 px-5 py-4">
                <div className="text-xs font-semibold text-slate-500">Original Listing</div>
                <div>
                  {selectedJobA?.originalUrl && (
                    <a
                      href={selectedJobA.originalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Apply Now <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <div>
                  {selectedJobB?.originalUrl && (
                    <a
                      href={selectedJobB.originalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Apply Now <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          </Surface>
        )
      ) : companyReports.length < 2 ? (
        <EmptyState
          icon={<Columns3 className="w-5 h-5" />}
          title="Research at least two companies to compare"
          description="Generate two or more company dossiers in Company Research to compare business models, revenue sources, AI initiatives, and SWOT profiles."
        />
      ) : (
        <Surface className="overflow-x-auto">
          <div className="grid grid-cols-3 gap-4 p-5 border-b border-slate-200 dark:border-slate-800 min-w-[680px]">
            <div className="text-xs font-semibold text-slate-500 flex items-center">
              Dimension
            </div>
            <select
              value={selectedCompA?.id || ''}
              onChange={(e) => setCompA(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold"
            >
              {companyReports.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName}
                </option>
              ))}
            </select>
            <select
              value={selectedCompB?.id || ''}
              onChange={(e) => setCompB(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold"
            >
              {companyReports.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName}
                </option>
              ))}
            </select>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 min-w-[680px]">
            {[
              { label: 'Industry', a: selectedCompA?.industry, b: selectedCompB?.industry },
              {
                label: 'Headquarters',
                a: selectedCompA?.headquarters,
                b: selectedCompB?.headquarters,
              },
              {
                label: 'Business Model',
                a: selectedCompA?.businessModel,
                b: selectedCompB?.businessModel,
              },
              {
                label: 'Revenue Sources',
                a: (selectedCompA?.revenueSources || []).join(' · '),
                b: (selectedCompB?.revenueSources || []).join(' · '),
              },
              {
                label: 'Financial Performance',
                a: selectedCompA?.financialPerformance,
                b: selectedCompB?.financialPerformance,
              },
              {
                label: 'AI & Tech Initiatives',
                a: (selectedCompA?.techAndAiInitiatives || []).slice(0, 3).join(' · '),
                b: (selectedCompB?.techAndAiInitiatives || []).slice(0, 3).join(' · '),
              },
              {
                label: 'Key Strengths',
                a: (selectedCompA?.swot?.strengths || []).slice(0, 3).join(' · '),
                b: (selectedCompB?.swot?.strengths || []).slice(0, 3).join(' · '),
              },
              {
                label: 'Researched',
                a: selectedCompA?.researchDate,
                b: selectedCompB?.researchDate,
              },
            ].map((row) => (
              <div key={row.label} className="grid grid-cols-3 gap-4 px-5 py-3.5">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {row.label}
                </div>
                <div className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
                  {row.a || '—'}
                </div>
                <div className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
                  {row.b || '—'}
                </div>
              </div>
            ))}
          </div>
        </Surface>
      )}
    </div>
  );
}
