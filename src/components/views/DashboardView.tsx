import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Briefcase,
  Building2,
  ExternalLink,
  FileText,
  GraduationCap,
} from 'lucide-react';
import type {
  CompanyReport,
  IntegrationStatus,
  InterviewItem,
  NavSection,
  PrepRoadmap,
  ResumeRecord,
  SavedJob,
  SkillGapAnalysis,
} from '../../types/career';
import { MetaRow, SectionHeader, Surface } from '../ui/Primitives';

interface DashboardViewProps {
  activeResume: ResumeRecord | null;
  savedJobs: SavedJob[];
  companyReports: CompanyReport[];
  interviewItems: InterviewItem[];
  skillGaps: SkillGapAnalysis[];
  roadmaps: PrepRoadmap[];
  integrationStatus: IntegrationStatus | null;
  onNavigate: (section: NavSection) => void;
}

export function DashboardView({
  activeResume,
  savedJobs,
  companyReports,
  interviewItems,
  skillGaps,
  roadmaps,
  integrationStatus,
  onNavigate,
}: DashboardViewProps) {
  const masteredCount = interviewItems.filter((i) => i.progressStatus === 'mastered').length;
  const practicingCount = interviewItems.filter((i) => i.progressStatus === 'practicing').length;
  const todoCount = interviewItems.filter((i) => i.progressStatus === 'todo').length;

  const avgMatch =
    savedJobs.length > 0
      ? Math.round(savedJobs.reduce((acc, j) => acc + j.matchScore, 0) / savedJobs.length)
      : skillGaps[0]?.compatibilityScore ?? null;

  const stageCounts = [
    { name: 'Saved', value: savedJobs.filter((j) => j.status === 'saved').length, fill: '#64748b' },
    { name: 'Applied', value: savedJobs.filter((j) => j.status === 'applied').length, fill: '#2563eb' },
    { name: 'Screening', value: savedJobs.filter((j) => j.status === 'screening').length, fill: '#0891b2' },
    { name: 'Interview', value: savedJobs.filter((j) => j.status === 'interview').length, fill: '#d97706' },
    { name: 'Offer', value: savedJobs.filter((j) => j.status === 'offer').length, fill: '#16a34a' },
  ];

  const prepData = [
    { name: 'Mastered', value: masteredCount, fill: '#16a34a' },
    { name: 'Practicing', value: practicingCount, fill: '#2563eb' },
    { name: 'To Do', value: todoCount, fill: '#64748b' },
  ].filter((d) => d.value > 0);

  const roadmapProgress = roadmaps[0]
    ? {
        completed: roadmaps[0].milestones.filter((m) => m.completed).length,
        total: roadmaps[0].milestones.length,
        title: `${roadmaps[0].companyName} · ${roadmaps[0].role}`,
      }
    : null;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Career Research Overview"
        description={
          activeResume
            ? `Active profile: ${activeResume.headline || activeResume.fileName}`
            : 'Upload your resume to unlock grounded job matching, skill gap diagnostics, and personalized prep roadmaps.'
        }
        actions={
          <button
            onClick={() => onNavigate(activeResume ? 'jobs' : 'resume')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            {activeResume ? 'Discover Jobs' : 'Upload Resume'}
            <ArrowRight className="w-4 h-4" />
          </button>
        }
      />

      {integrationStatus && !integrationStatus.geminiConfigured && (
        <div className="rounded-lg border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          AI agents need <span className="font-mono">GEMINI_API_KEY</span> configured in Settings &gt; Secrets. Your saved Firebase workspace remains accessible.
        </div>
      )}

      {/* Top KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Surface className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Saved Jobs</p>
          <p className="mt-2 font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
            {savedJobs.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {savedJobs.filter((j) => j.status === 'applied' || j.status === 'interview').length} active
          </p>
        </Surface>

        <Surface className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Avg. Match Score</p>
          <p className="mt-2 font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-blue-600 dark:text-blue-400">
            {avgMatch !== null ? `${avgMatch}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {skillGaps.length} skill gap reports
          </p>
        </Surface>

        <Surface className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Company Reports</p>
          <p className="mt-2 font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
            {companyReports.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {companyReports.filter((c) => c.isSaved).length} bookmarked
          </p>
        </Surface>

        <Surface className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Prep Mastery</p>
          <p className="mt-2 font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {interviewItems.length > 0
              ? `${Math.round((masteredCount / interviewItems.length) * 100)}%`
              : '0%'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {masteredCount} of {interviewItems.length} mastered
          </p>
        </Surface>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Surface className="lg:col-span-7 p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Application Pipeline
            </h3>
            <button
              onClick={() => onNavigate('tracker')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              Open tracker
            </button>
          </div>
          {savedJobs.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
              Save jobs from Discovery to visualize your pipeline stages.
            </div>
          ) : (
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stageCounts} margin={{ top: 10, right: 12, left: -18, bottom: 0 }}>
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
                  <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={48}>
                    {stageCounts.map((s) => (
                      <Cell key={s.name} fill={s.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Surface>

        <Surface className="lg:col-span-5 p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Interview Preparation
            </h3>
            <button
              onClick={() => onNavigate('prep')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              Open prep
            </button>
          </div>
          {prepData.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400 text-center px-4">
              Bookmark interview questions or generate a prep kit to track your readiness.
            </div>
          ) : (
            <div className="h-52 flex items-center">
              <div className="w-1/2 h-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={prepData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={44}
                      outerRadius={68}
                      paddingAngle={3}
                    >
                      {prepData.map((entry) => (
                        <Cell key={entry.name} fill={entry.fill} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        background: '#0f172a',
                        border: '1px solid #1e293b',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#f8fafc',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="w-1/2 space-y-2.5 pl-4 text-xs">
                {prepData.map((d) => (
                  <div key={d.name} className="flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-400">{d.name}</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {d.value}
                    </span>
                  </div>
                ))}
                {roadmapProgress && (
                  <div className="pt-3 mt-2 border-t border-slate-200 dark:border-slate-800">
                    <p className="text-slate-500 truncate">{roadmapProgress.title}</p>
                    <p className="font-mono text-slate-800 dark:text-slate-200 mt-0.5 tabular-nums">
                      {roadmapProgress.completed}/{roadmapProgress.total} weeks done
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </Surface>
      </div>

      {/* Quick Actions & Recent Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Surface className="lg:col-span-7 p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Recent Saved Jobs
            </h3>
            <button
              onClick={() => onNavigate('jobs')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              Search more
            </button>
          </div>
          {savedJobs.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6">
              No saved jobs yet. Use Job Discovery to find matched openings.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {savedJobs.slice(0, 5).map((job) => (
                <div key={job.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {job.title}
                    </p>
                    <MetaRow items={[job.company, job.status, `${job.matchScore}% match`]} />
                  </div>
                  <a
                    href={job.originalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                  >
                    Apply
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              ))}
            </div>
          )}
        </Surface>

        <Surface className="lg:col-span-5 p-6">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-4">
            Quick Workspace Actions
          </h3>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            {[
              { id: 'resume' as NavSection, icon: FileText, label: 'Update resume profile' },
              { id: 'jobs' as NavSection, icon: Briefcase, label: 'Run live job discovery' },
              { id: 'companies' as NavSection, icon: Building2, label: 'Research a company business model' },
              { id: 'prep' as NavSection, icon: GraduationCap, label: 'Start a mock interview session' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => onNavigate(item.id)}
                  className="w-full py-3 flex items-center justify-between text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                >
                  <span className="inline-flex items-center gap-3">
                    <Icon className="w-4 h-4 text-slate-400" />
                    <span>{item.label}</span>
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              );
            })}
          </div>
        </Surface>
      </div>
    </div>
  );
}
