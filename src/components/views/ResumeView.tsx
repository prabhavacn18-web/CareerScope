import { useRef, useState } from 'react';
import {
  Check,
  FileText,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { analyzeResumeFile, analyzeResumeText } from '../../lib/api';
import {
  deleteResumeRecord,
  saveResumeRecord,
  updateResumeRecord,
  updateUserProfile,
} from '../../lib/db';
import type { ResumeRecord, UserProfile } from '../../types/career';
import {
  EmptyState,
  InlineError,
  LoadingState,
  MetaRow,
  SectionHeader,
  Surface,
} from '../ui/Primitives';

interface ResumeViewProps {
  uid: string;
  profile: UserProfile | null;
  resumes: ResumeRecord[];
  activeResume: ResumeRecord | null;
  onResumesChange: (resumes: ResumeRecord[], activeId?: string) => void;
  onNavigateToJobs: () => void;
  geminiConfigured: boolean;
}

function ListEditor({
  title,
  items,
  placeholder,
  onChange,
}: {
  title: string;
  items: string[];
  placeholder: string;
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState('');
  const addItem = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    if (!items.includes(trimmed)) onChange([...items, trimmed]);
    setDraft('');
  };

  return (
    <div>
      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
        {title} ({items.length})
      </label>
      <div className="flex gap-2 mb-2.5">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addItem();
            }
          }}
          placeholder={placeholder}
          className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
        />
        <button
          type="button"
          onClick={addItem}
          className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Add
        </button>
      </div>
      {items.length > 0 ? (
        <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-sm text-slate-700 dark:text-slate-300">
          {items.map((item) => (
            <span
              key={item}
              className="inline-flex items-center gap-1.5 border-b border-slate-200 dark:border-slate-700 pb-0.5"
            >
              <span>{item}</span>
              <button
                type="button"
                aria-label={`Remove ${item}`}
                onClick={() => onChange(items.filter((i) => i !== item))}
                className="text-slate-400 hover:text-red-500 transition-colors"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      ) : (
        <p className="text-xs text-slate-500 dark:text-slate-500">None added yet.</p>
      )}
    </div>
  );
}

export function ResumeView({
  uid,
  resumes,
  activeResume,
  onResumesChange,
  onNavigateToJobs,
  geminiConfigured,
}: ResumeViewProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [inputMode, setInputMode] = useState<'upload' | 'paste'>('upload');
  const [pastedText, setPastedText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);

  const [editDraft, setEditDraft] = useState<ResumeRecord | null>(null);
  const current = editDraft && editDraft.id === activeResume?.id ? editDraft : activeResume;

  const ensureDraft = (): ResumeRecord | null => {
    if (!activeResume) return null;
    if (editDraft && editDraft.id === activeResume.id) return editDraft;
    return { ...activeResume };
  };

  const patchDraft = (patch: Partial<ResumeRecord>) => {
    const base = ensureDraft();
    if (!base) return;
    setEditDraft({ ...base, ...patch });
    setSavedNotice(false);
  };

  const handleFile = async (file: File) => {
    setError('');
    setAnalyzing(true);
    try {
      const parsed = await analyzeResumeFile(file);
      const saved = await saveResumeRecord(uid, parsed);
      await updateUserProfile(uid, { activeResumeId: saved.id });
      setEditDraft(saved);
      onResumesChange([saved, ...resumes], saved.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze resume.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handlePasteAnalyze = async () => {
    if (pastedText.trim().length < 40) {
      setError('Paste at least 40 characters of your resume text.');
      return;
    }
    setError('');
    setAnalyzing(true);
    try {
      const parsed = await analyzeResumeText(pastedText.trim());
      const saved = await saveResumeRecord(uid, parsed);
      await updateUserProfile(uid, { activeResumeId: saved.id });
      setEditDraft(saved);
      setPastedText('');
      onResumesChange([saved, ...resumes], saved.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze pasted resume.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!current) return;
    setSaving(true);
    setError('');
    try {
      await updateResumeRecord(uid, current.id, {
        headline: current.headline,
        summary: current.summary,
        yearsExperience: current.yearsExperience ?? 0,
        technicalSkills: current.technicalSkills,
        programmingLanguages: current.programmingLanguages,
        suitableRoles: current.suitableRoles,
        certifications: current.certifications,
        searchQueries: current.searchQueries || [],
      });
      const updatedList = resumes.map((r) => (r.id === current.id ? current : r));
      onResumesChange(updatedList, current.id);
      setSavedNotice(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleSelectResume = async (id: string) => {
    setEditDraft(null);
    setSavedNotice(false);
    await updateUserProfile(uid, { activeResumeId: id });
    onResumesChange(resumes, id);
  };

  const handleDeleteResume = async (id: string) => {
    try {
      await deleteResumeRecord(uid, id);
      const next = resumes.filter((r) => r.id !== id);
      const nextActive = next[0]?.id;
      if (nextActive) {
        await updateUserProfile(uid, { activeResumeId: nextActive });
      }
      setEditDraft(null);
      onResumesChange(next, nextActive);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete resume.');
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Resume & Candidate Profile"
        description="Upload a PDF or DOCX resume to extract skills, projects, education, and tailored search queries. Every field is editable before running job discovery."
        actions={
          activeResume && (
            <button
              onClick={onNavigateToJobs}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <Search className="w-4 h-4" />
              Find Matching Jobs
            </button>
          )
        }
      />

      {!geminiConfigured && (
        <InlineError message="AI service is not yet configured. Add GEMINI_API_KEY in Settings > Secrets to enable resume analysis." />
      )}

      {error && <InlineError message={error} />}

      {/* Upload / Paste Card */}
      <Surface className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Analyze New Resume
          </h3>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setInputMode('upload')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                inputMode === 'upload'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Upload PDF / DOCX
            </button>
            <button
              type="button"
              onClick={() => setInputMode('paste')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                inputMode === 'paste'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Paste Text
            </button>
          </div>
        </div>

        {analyzing ? (
          <LoadingState
            label="Analyzing resume with Gemini AI..."
            detail="Extracting education, experience, technical skills, projects, certifications, and tailored job queries."
          />
        ) : inputMode === 'upload' ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void handleFile(file);
            }}
            onClick={() => fileRef.current?.click()}
            className={`cursor-pointer rounded-xl border border-dashed px-6 py-10 text-center transition-colors ${
              dragging
                ? 'border-blue-500 bg-blue-500/5'
                : 'border-slate-300 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500/60 bg-slate-50/60 dark:bg-slate-950/40'
            }`}
          >
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.docx,.txt"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
                e.target.value = '';
              }}
            />
            <Upload className="w-7 h-7 mx-auto mb-3 text-blue-600 dark:text-blue-400" />
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Drop your PDF, DOCX, or TXT resume here, or click to browse
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Maximum file size 8 MB · Processed securely in memory, never shared publicly
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <textarea
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              rows={7}
              placeholder="Paste your resume content here (education, skills, projects, experience, certifications)..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void handlePasteAnalyze()}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors"
              >
                Analyze Resume Text
              </button>
            </div>
          </div>
        )}
      </Surface>

      {/* Saved Resumes Selector */}
      {resumes.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
            Saved resumes:
          </span>
          {resumes.map((r) => {
            const isActive = r.id === activeResume?.id;
            return (
              <div
                key={r.id}
                className={`inline-flex items-center rounded-lg border text-xs transition-colors ${
                  isActive
                    ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void handleSelectResume(r.id)}
                  className="px-3 py-1.5 font-medium truncate max-w-[200px]"
                >
                  {r.fileName}
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${r.fileName}`}
                  onClick={() => void handleDeleteResume(r.id)}
                  className="pr-2.5 pl-1 py-1.5 text-slate-400 hover:text-red-500"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Editable Candidate Profile */}
      {!current ? (
        <EmptyState
          icon={<FileText className="w-5 h-5" />}
          title="No candidate profile yet"
          description="Upload a PDF or DOCX resume above to extract your structured profile and unlock personalized job matching."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Surface className="lg:col-span-7 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Editable Candidate Profile
                </h3>
                <MetaRow
                  items={[
                    current.fileName,
                    current.fileType.toUpperCase(),
                    `${Math.round(current.fileSizeBytes / 1024)} KB`,
                  ]}
                />
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveProfile()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                {savedNotice && <Check className="w-3.5 h-3.5" />}
                {saving ? 'Saving...' : savedNotice ? 'Saved' : 'Save Changes'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Headline
                </label>
                <input
                  value={current.headline}
                  onChange={(e) => patchDraft({ headline: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Years Exp.
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  step="0.5"
                  value={current.yearsExperience ?? 0}
                  onChange={(e) => patchDraft({ yearsExperience: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Professional Summary
              </label>
              <textarea
                rows={4}
                value={current.summary}
                onChange={(e) => patchDraft({ summary: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-5">
              <ListEditor
                title="Technical Skills"
                items={current.technicalSkills || []}
                placeholder="e.g. React, Docker, PostgreSQL"
                onChange={(next) => patchDraft({ technicalSkills: next })}
              />
              <ListEditor
                title="Programming Languages"
                items={current.programmingLanguages || []}
                placeholder="e.g. TypeScript, Python, Java"
                onChange={(next) => patchDraft({ programmingLanguages: next })}
              />
              <ListEditor
                title="Suitable Job Roles"
                items={current.suitableRoles || []}
                placeholder="e.g. Full-Stack Engineer"
                onChange={(next) => patchDraft({ suitableRoles: next })}
              />
              <ListEditor
                title="Certifications"
                items={current.certifications || []}
                placeholder="e.g. AWS Certified Cloud Practitioner"
                onChange={(next) => patchDraft({ certifications: next })}
              />
            </div>
          </Surface>

          <div className="lg:col-span-5 space-y-6">
            <Surface className="p-6 space-y-4">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Education
              </h3>
              {(current.education || []).length === 0 ? (
                <p className="text-xs text-slate-500">No education entries extracted.</p>
              ) : (
                <div className="space-y-4 divide-y divide-slate-200 dark:divide-slate-800">
                  {current.education.map((edu, idx) => (
                    <div key={idx} className={idx > 0 ? 'pt-4' : ''}>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {edu.degree}
                        {edu.field ? ` — ${edu.field}` : ''}
                      </p>
                      <MetaRow items={[edu.institution, edu.year, edu.grade]} />
                    </div>
                  ))}
                </div>
              )}
            </Surface>

            <Surface className="p-6 space-y-4">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Experience &amp; Internships
              </h3>
              {[...(current.experience || []), ...(current.internships || [])].length === 0 ? (
                <p className="text-xs text-slate-500">No work or internship history extracted.</p>
              ) : (
                <div className="space-y-4 divide-y divide-slate-200 dark:divide-slate-800">
                  {[...(current.experience || []), ...(current.internships || [])].map(
                    (exp, idx) => (
                      <div key={idx} className={idx > 0 ? 'pt-4' : ''}>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {exp.role}
                        </p>
                        <MetaRow items={[exp.company, exp.duration]} />
                        {exp.highlights && exp.highlights.length > 0 && (
                          <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-400 list-disc pl-4">
                            {exp.highlights.slice(0, 4).map((h, hIdx) => (
                              <li key={hIdx}>{h}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )
                  )}
                </div>
              )}
            </Surface>

            <Surface className="p-6 space-y-4">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Projects
              </h3>
              {(current.projects || []).length === 0 ? (
                <p className="text-xs text-slate-500">No projects extracted.</p>
              ) : (
                <div className="space-y-4 divide-y divide-slate-200 dark:divide-slate-800">
                  {current.projects.map((proj, idx) => (
                    <div key={idx} className={idx > 0 ? 'pt-4' : ''}>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {proj.name}
                      </p>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                        {proj.description}
                      </p>
                      {proj.technologies?.length > 0 && (
                        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-500">
                          {proj.technologies.join(' · ')}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Surface>
          </div>
        </div>
      )}
    </div>
  );
}
