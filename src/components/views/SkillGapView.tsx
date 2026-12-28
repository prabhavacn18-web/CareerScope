import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Sparkles, Target, Trash2 } from 'lucide-react';
import { analyzeSkillGap } from '../../lib/api';
import { deleteSkillGapAnalysis, saveSkillGapAnalysis } from '../../lib/db';
import { exportSkillGapPdf } from '../../lib/pdfExport';
import type { ResumeRecord, SkillGapAnalysis } from '../../types/career';
import {
  EmptyState,
  InlineError,
  LoadingState,
  MetaRow,
  SectionHeader,
  Surface,
} from '../ui/Primitives';

interface SkillGapViewProps {
  uid: string;
  activeResume: ResumeRecord | null;
  analyses: SkillGapAnalysis[];
  prefill: { jobTitle: string; company: string; jobDescription: string } | null;
  onAnalysesChange: (next: SkillGapAnalysis[]) => void;
  onClearPrefill: () => void;
  geminiConfigured: boolean;
}

export function SkillGapView({
  uid,
  activeResume,
  analyses,
  prefill,
  onAnalysesChange,
  onClearPrefill,
  geminiConfigured,
}: SkillGapViewProps) {
  const [jobTitle, setJobTitle] = useState('');
  const [company, setCompany] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [selected, setSelected] = useState<SkillGapAnalysis | null>(analyses[0] || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (prefill) {
      setJobTitle(prefill.jobTitle);
      setCompany(prefill.company);
      setJobDescription(prefill.jobDescription);
      onClearPrefill();
    }
  }, [prefill, onClearPrefill]);

  const handleAnalyze = async () => {
    if (!jobTitle.trim() || jobDescription.trim().length < 30) {
      setError('Enter a job title and paste at least 30 characters of the job description.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await analyzeSkillGap({
        resume: activeResume
          ? {
              headline: activeResume.headline,
              summary: activeResume.summary,
              education: activeResume.education,
              experience: activeResume.experience,
              technicalSkills: activeResume.technicalSkills,
              programmingLanguages: activeResume.programmingLanguages,
              projects: activeResume.projects,
              certifications: activeResume.certifications,
              yearsExperience: activeResume.yearsExperience,
            }
          : null,
        jobTitle: jobTitle.trim(),
        company: company.trim(),
        jobDescription: jobDescription.trim(),
      });
      const saved = await saveSkillGapAnalysis(uid, {
        ...result,
        resumeId: activeResume?.id || '',
      });
      onAnalysesChange([saved, ...analyses]);
      setSelected(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Skill gap analysis failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteSkillGapAnalysis(uid, id);
      const next = analyses.filter((a) => a.id !== id);
      onAnalysesChange(next);
      if (selected?.id === id) setSelected(next[0] || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete analysis.');
    }
  };

  const chartData = selected
    ? [
        { name: 'Matching', value: selected.matchingSkills.length, fill: '#16a34a' },
        { name: 'Missing', value: selected.missingSkills.length, fill: '#d97706' },
        { name: 'Recommended', value: selected.recommendedSkills.length, fill: '#2563eb' },
      ]
    : [];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Skill Gap Analysis"
        description="Paste any job description to benchmark your resume compatibility, identify missing competencies, and generate a structured preparation roadmap."
        actions={
          selected && (
            <button
              onClick={() => exportSkillGapPdf(selected)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export PDF
            </button>
          )
        }
      />

      {!geminiConfigured && (
        <InlineError message="GEMINI_API_KEY is not configured. Add it in Settings > Secrets to run skill gap analyses." />
      )}

      <Surface className="p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Job Title
            </label>
            <input
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="e.g. Backend Software Engineer"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Company (optional)
            </label>
            <input
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="e.g. Razorpay"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Job Description
          </label>
          <textarea
            rows={5}
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            placeholder="Paste the full job description requirements and responsibilities here..."
            className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {activeResume
              ? `Comparing against: ${activeResume.fileName}`
              : 'Tip: Upload a resume first for personalized scoring'}
          </span>
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleAnalyze()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-4 h-4" />
            {loading ? 'Analyzing fit...' : 'Analyze Compatibility'}
          </button>
        </div>
      </Surface>

      {error && <InlineError message={error} onRetry={handleAnalyze} />}

      {loading ? (
        <LoadingState
          label="Benchmarking resume against job requirements..."
          detail="Evaluating education fit, experience alignment, missing skills, and building your preparation roadmap."
        />
      ) : !selected ? (
        <EmptyState
          icon={<Target className="w-5 h-5" />}
          title="No skill gap reports yet"
          description="Paste a job description above or click Skill Gap on any discovered job to see your exact match breakdown."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* History sidebar */}
          {analyses.length > 0 && (
            <Surface className="lg:col-span-3 p-4 space-y-2 h-fit">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 px-2 mb-2">
                Saved Analyses ({analyses.length})
              </h3>
              {analyses.map((a) => (
                <div
                  key={a.id}
                  className={`flex items-start justify-between gap-2 rounded-lg p-2.5 transition-colors cursor-pointer ${
                    selected.id === a.id
                      ? 'bg-blue-600/10 text-blue-700 dark:text-blue-300'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800/60'
                  }`}
                  onClick={() => setSelected(a)}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{a.jobTitle}</p>
                    <MetaRow items={[a.company, `${a.compatibilityScore}% fit`]} />
                  </div>
                  <button
                    type="button"
                    aria-label="Delete analysis"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDelete(a.id);
                    }}
                    className="text-slate-400 hover:text-red-500 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </Surface>
          )}

          {/* Active report */}
          <div className={`${analyses.length > 0 ? 'lg:col-span-9' : 'lg:col-span-12'} space-y-6`}>
            <Surface className="p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                    {selected.jobTitle}
                  </h3>
                  <MetaRow items={[selected.company, 'Compatibility Report']} />
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="font-mono text-4xl font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                    {selected.compatibilityScore}
                  </span>
                  <span className="text-sm text-slate-500">/ 100</span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 pt-5 items-center">
                <div className="md:col-span-7 space-y-4">
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {selected.summary}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
                        Education Compatibility
                      </p>
                      <p className="text-slate-600 dark:text-slate-400">{selected.educationFit}</p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
                        Experience Compatibility
                      </p>
                      <p className="text-slate-600 dark:text-slate-400">{selected.experienceFit}</p>
                    </div>
                  </div>
                </div>
                <div className="md:col-span-5 h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                      <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        cursor={{ fill: 'rgba(148,163,184,0.08)' }}
                        contentStyle={{
                          background: '#0f172a',
                          border: '1px solid #1e293b',
                          borderRadius: '8px',
                          fontSize: '12px',
                          color: '#f8fafc',
                        }}
                      />
                      <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={44}>
                        {chartData.map((entry) => (
                          <Cell key={entry.name} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </Surface>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Surface className="p-6">
                <h4 className="text-sm font-semibold text-emerald-700 dark:text-emerald-400 mb-3">
                  Matching Skills ({selected.matchingSkills.length})
                </h4>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {selected.matchingSkills.length > 0
                    ? selected.matchingSkills.join(' · ')
                    : 'No direct overlaps detected.'}
                </p>
              </Surface>
              <Surface className="p-6">
                <h4 className="text-sm font-semibold text-amber-700 dark:text-amber-400 mb-3">
                  Missing Skills ({selected.missingSkills.length})
                </h4>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {selected.missingSkills.length > 0
                    ? selected.missingSkills.join(' · ')
                    : 'Strong coverage across listed skills.'}
                </p>
              </Surface>
            </div>

            {selected.recommendedSkills.length > 0 && (
              <Surface className="p-6">
                <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-4">
                  Recommended Skills to Learn
                </h4>
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {selected.recommendedSkills.map((rec, idx) => (
                    <div key={idx} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {rec.skill}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                          {rec.reason}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold shrink-0 ${
                          rec.priority === 'High'
                            ? 'text-red-600 dark:text-red-400'
                            : rec.priority === 'Medium'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-500'
                        }`}
                      >
                        {rec.priority} priority
                      </span>
                    </div>
                  ))}
                </div>
              </Surface>
            )}

            {selected.roadmap.length > 0 && (
              <Surface className="p-6">
                <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-4">
                  Personalized Preparation Roadmap
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {selected.roadmap.map((step, idx) => (
                    <div key={idx} className="pb-4 border-b border-slate-200 dark:border-slate-800 md:border-b-0">
                      <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                        {step.week}
                      </p>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {step.focus}
                      </p>
                      <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-400 list-disc pl-4">
                        {step.actions.map((act, aIdx) => (
                          <li key={aIdx}>{act}</li>
                        ))}
                      </ul>
                    </div>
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
