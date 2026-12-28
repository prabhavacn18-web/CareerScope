import { useEffect, useState } from 'react';
import {
  CheckSquare,
  ChevronDown,
  ChevronUp,
  GraduationCap,
  Send,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { generatePrepKit, sendMockInterviewTurn } from '../../lib/api';
import {
  deleteInterviewItem,
  deletePrepRoadmap,
  saveInterviewItem,
  savePrepRoadmap,
  updateInterviewItem,
  updatePrepRoadmap,
} from '../../lib/db';
import type {
  InterviewItem,
  PrepProgressStatus,
  PrepRoadmap,
  ResumeRecord,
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

interface PrepViewProps {
  uid: string;
  activeResume: ResumeRecord | null;
  items: InterviewItem[];
  roadmaps: PrepRoadmap[];
  prefill: { company: string; role: string } | null;
  onClearPrefill: () => void;
  onItemsChange: (next: InterviewItem[]) => void;
  onRoadmapsChange: (next: PrepRoadmap[]) => void;
  geminiConfigured: boolean;
}

interface MockMessage {
  role: 'user' | 'assistant';
  content: string;
  feedback?: { strengths: string[]; improvements: string[]; score: number };
}

export function PrepView({
  uid,
  activeResume,
  items,
  roadmaps,
  prefill,
  onClearPrefill,
  onItemsChange,
  onRoadmapsChange,
  geminiConfigured,
}: PrepViewProps) {
  const [tab, setTab] = useState<'questions' | 'roadmap' | 'mock'>('questions');
  const [companyName, setCompanyName] = useState('');
  const [role, setRole] = useState('Software Engineer');
  const [durationWeeks, setDurationWeeks] = useState(4);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | PrepProgressStatus>('all');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  // Mock coach state
  const [mockType, setMockType] = useState('Technical & Coding');
  const [mockMessages, setMockMessages] = useState<MockMessage[]>([]);
  const [mockInput, setMockInput] = useState('');
  const [mockBusy, setMockBusy] = useState(false);

  useEffect(() => {
    if (prefill) {
      setCompanyName(prefill.company);
      if (prefill.role) setRole(prefill.role);
      setTab('roadmap');
      onClearPrefill();
    }
  }, [prefill, onClearPrefill]);

  const visibleItems = items.filter(
    (item) => statusFilter === 'all' || item.progressStatus === statusFilter
  );

  const handleGenerateKit = async () => {
    if (companyName.trim().length < 2 || role.trim().length < 2) {
      setError('Enter both company name and role to generate a tailored prep kit.');
      return;
    }
    setGenerating(true);
    setError('');
    try {
      const result = await generatePrepKit({
        companyName: companyName.trim(),
        role: role.trim(),
        resumeSkills: activeResume?.technicalSkills || [],
        durationWeeks,
      });

      const savedRoadmap = await savePrepRoadmap(uid, result.roadmap);
      onRoadmapsChange([savedRoadmap, ...roadmaps]);

      const newlySaved: InterviewItem[] = [];
      for (const q of result.practiceQuestions.slice(0, 8)) {
        const savedQ = await saveInterviewItem(uid, {
          companyName: companyName.trim(),
          role: role.trim(),
          round: q.topic || 'Technical',
          question: q.question,
          topic: q.topic,
          difficulty: q.difficulty,
          reportedYear: 'Practice',
          originType: 'ai_practice',
          sourceName: 'AI Practice',
          sourceUrl: '',
          answerGuidance: q.answerGuidance || '',
          followUps: q.followUps || [],
          isBookmarked: true,
          progressStatus: 'todo',
          notes: '',
        });
        newlySaved.push(savedQ);
      }
      onItemsChange([...newlySaved, ...items]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate prep kit.');
    } finally {
      setGenerating(false);
    }
  };

  const handleStatusChange = async (item: InterviewItem, progressStatus: PrepProgressStatus) => {
    try {
      await updateInterviewItem(uid, item.id, { progressStatus });
      onItemsChange(
        items.map((i) => (i.id === item.id ? { ...i, progressStatus } : i))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update progress.');
    }
  };

  const handleDeleteItem = async (id: string) => {
    try {
      await deleteInterviewItem(uid, id);
      onItemsChange(items.filter((i) => i.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete question.');
    }
  };

  const handleToggleMilestone = async (roadmap: PrepRoadmap, idx: number) => {
    const nextMilestones = roadmap.milestones.map((m, i) =>
      i === idx ? { ...m, completed: !m.completed } : m
    );
    try {
      await updatePrepRoadmap(uid, roadmap.id, {
        summary: roadmap.summary,
        milestones: nextMilestones,
      });
      onRoadmapsChange(
        roadmaps.map((r) => (r.id === roadmap.id ? { ...r, milestones: nextMilestones } : r))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update milestone.');
    }
  };

  const handleDeleteRoadmap = async (id: string) => {
    try {
      await deletePrepRoadmap(uid, id);
      onRoadmapsChange(roadmaps.filter((r) => r.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete roadmap.');
    }
  };

  const startMockInterview = async () => {
    const targetCompany = companyName.trim() || 'Target Company';
    const targetRole = role.trim() || 'Software Engineer';
    setMockBusy(true);
    setError('');
    try {
      const resp = await sendMockInterviewTurn({
        companyName: targetCompany,
        role: targetRole,
        interviewType: mockType,
        resumeSummary: activeResume?.summary?.slice(0, 1500),
        messages: [],
      });
      setMockMessages([{ role: 'assistant', content: resp.reply }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start mock interview.');
    } finally {
      setMockBusy(false);
    }
  };

  const sendMockReply = async () => {
    if (!mockInput.trim()) return;
    const userMsg: MockMessage = { role: 'user', content: mockInput.trim() };
    const nextHistory = [...mockMessages, userMsg];
    setMockMessages(nextHistory);
    setMockInput('');
    setMockBusy(true);
    setError('');
    try {
      const resp = await sendMockInterviewTurn({
        companyName: companyName.trim() || 'Target Company',
        role: role.trim() || 'Software Engineer',
        interviewType: mockType,
        resumeSummary: activeResume?.summary?.slice(0, 1500),
        messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
      });
      setMockMessages([
        ...nextHistory,
        { role: 'assistant', content: resp.reply, feedback: resp.feedback },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mock coach turn failed.');
    } finally {
      setMockBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Interview Preparation & Mock Coach"
        description="Track bookmarked questions, generate tailored preparation roadmaps, and practice multi-turn mock interviews with live rubric feedback."
      />

      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 w-fit">
        {[
          { id: 'questions', label: `Question Bank (${items.length})` },
          { id: 'roadmap', label: `Prep Kits & Roadmaps (${roadmaps.length})` },
          { id: 'mock', label: 'Mock Interview Coach' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as 'questions' | 'roadmap' | 'mock')}
            className={`px-3.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === t.id
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {!geminiConfigured && tab !== 'questions' && (
        <InlineError message="GEMINI_API_KEY is not configured. Add it in Settings > Secrets to generate prep kits or run mock interviews." />
      )}

      {error && <InlineError message={error} />}

      {tab === 'questions' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 text-xs">
              {(['all', 'todo', 'practicing', 'mastered'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === st
                      ? 'bg-slate-900 text-white dark:bg-blue-600'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  {st === 'all' ? 'All' : st === 'todo' ? 'To Do' : st === 'practicing' ? 'Practicing' : 'Mastered'}
                </button>
              ))}
            </div>
          </div>

          {visibleItems.length === 0 ? (
            <EmptyState
              icon={<GraduationCap className="w-5 h-5" />}
              title="No bookmarked questions yet"
              description="Save reported questions from Interview Intel or generate a tailored Prep Kit to start tracking your mastery."
            />
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70">
              {visibleItems.map((item) => {
                const expanded = expandedId === item.id;
                return (
                  <div key={item.id} className="p-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                          {item.question}
                        </p>
                        <MetaRow
                          items={[
                            item.companyName,
                            item.role,
                            item.topic,
                            item.difficulty,
                            item.originType === 'historical_reported'
                              ? 'Candidate-Reported'
                              : 'AI Practice',
                          ]}
                        />
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          value={item.progressStatus}
                          onChange={(e) =>
                            void handleStatusChange(item, e.target.value as PrepProgressStatus)
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-800 dark:text-slate-200"
                        >
                          <option value="todo">To Do</option>
                          <option value="practicing">Practicing</option>
                          <option value="mastered">Mastered</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => void handleDeleteItem(item.id)}
                          aria-label="Delete question"
                          className="p-1.5 text-slate-400 hover:text-red-500"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4">
                      {(item.answerGuidance || (item.followUps && item.followUps.length > 0)) && (
                        <button
                          type="button"
                          onClick={() => setExpandedId(expanded ? null : item.id)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          {expanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                          {expanded ? 'Hide guidance' : 'View answer guidance & follow-ups'}
                        </button>
                      )}
                      {item.sourceUrl && (
                        <ExternalSourceLink url={item.sourceUrl} label={item.sourceName || 'Source'} />
                      )}
                    </div>

                    {expanded && (
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-3 text-xs text-slate-700 dark:text-slate-300">
                        {item.answerGuidance && (
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
                              Approach &amp; Explanation
                            </p>
                            <p className="leading-relaxed whitespace-pre-line">
                              {item.answerGuidance}
                            </p>
                          </div>
                        )}
                        {item.followUps && item.followUps.length > 0 && (
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
                              Likely Follow-Up Questions
                            </p>
                            <ul className="list-disc pl-4 space-y-1">
                              {item.followUps.map((f, i) => (
                                <li key={i}>{f}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'roadmap' && (
        <div className="space-y-6">
          <Surface className="p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Generate Company-Specific Prep Kit
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <input
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Company (e.g. Microsoft, Stripe)"
                className="sm:col-span-4 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
              <input
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="Role (e.g. Software Engineer)"
                className="sm:col-span-4 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              />
              <select
                value={durationWeeks}
                onChange={(e) => setDurationWeeks(Number(e.target.value))}
                className="sm:col-span-2 px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
              >
                <option value={2}>2 weeks</option>
                <option value={4}>4 weeks</option>
                <option value={6}>6 weeks</option>
                <option value={8}>8 weeks</option>
              </select>
              <button
                type="button"
                disabled={generating}
                onClick={() => void handleGenerateKit()}
                className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4" />
                {generating ? 'Building...' : 'Generate'}
              </button>
            </div>
          </Surface>

          {generating ? (
            <LoadingState
              label="Generating tailored questions & study roadmap..."
              detail="Creating 8 practice questions with answer guidance and saving your milestone plan."
            />
          ) : roadmaps.length === 0 ? (
            <EmptyState
              icon={<GraduationCap className="w-5 h-5" />}
              title="No preparation roadmaps yet"
              description="Generate a prep kit above to receive a week-by-week plan plus 8 company-tailored practice questions."
            />
          ) : (
            <div className="space-y-6">
              {roadmaps.map((rdm) => {
                const done = rdm.milestones.filter((m) => m.completed).length;
                const pct =
                  rdm.milestones.length > 0
                    ? Math.round((done / rdm.milestones.length) * 100)
                    : 0;
                return (
                  <Surface key={rdm.id} className="p-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                          {rdm.companyName} — {rdm.role}
                        </h4>
                        <MetaRow
                          items={[`${rdm.durationWeeks} weeks`, `${pct}% complete`]}
                        />
                        {rdm.summary && (
                          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                            {rdm.summary}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteRoadmap(rdm.id)}
                        className="text-slate-400 hover:text-red-500 p-1"
                        aria-label="Delete roadmap"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="divide-y divide-slate-200 dark:divide-slate-800">
                      {rdm.milestones.map((m, idx) => (
                        <div
                          key={idx}
                          className="py-3.5 flex items-start gap-3 cursor-pointer"
                          onClick={() => void handleToggleMilestone(rdm, idx)}
                        >
                          <div className="mt-0.5 text-blue-600 dark:text-blue-400 shrink-0">
                            {m.completed ? (
                              <CheckSquare className="w-4 h-4" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-400" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p
                              className={`text-sm font-semibold ${
                                m.completed
                                  ? 'line-through text-slate-400 dark:text-slate-500'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {m.week}: {m.focus}
                            </p>
                            <ul className="mt-1 space-y-0.5 text-xs text-slate-600 dark:text-slate-400 list-disc pl-4">
                              {m.actions.map((a, ai) => (
                                <li key={ai}>{a}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      ))}
                    </div>
                  </Surface>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'mock' && (
        <Surface className="overflow-hidden flex flex-col">
          <div className="p-5 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-3">
            <input
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Target Company"
              className="sm:col-span-3 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
            <input
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="Target Role"
              className="sm:col-span-4 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
            <select
              value={mockType}
              onChange={(e) => setMockType(e.target.value)}
              className="sm:col-span-3 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            >
              <option>Technical &amp; Coding</option>
              <option>System Design</option>
              <option>Behavioral / HR</option>
            </select>
            <button
              type="button"
              disabled={mockBusy}
              onClick={() => void startMockInterview()}
              className="sm:col-span-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium whitespace-nowrap"
            >
              {mockMessages.length > 0 ? 'Restart' : 'Start Mock'}
            </button>
          </div>

          <div className="p-5 space-y-4 min-h-[340px] max-h-[520px] overflow-y-auto bg-slate-50/50 dark:bg-slate-950/40">
            {mockMessages.length === 0 ? (
              <div className="h-full flex items-center justify-center py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                Choose a company, role, and round type above, then click Start Mock to begin.
              </div>
            ) : (
              mockMessages.map((msg, idx) => (
                <div
                  key={idx}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-2xl rounded-xl px-4 py-3 text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-blue-600 text-white'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <p className="text-[11px] opacity-70 mb-1 font-medium">
                      {msg.role === 'user' ? 'You' : 'Interviewer'}
                    </p>
                    <p className="whitespace-pre-line">{msg.content}</p>
                  </div>
                  {msg.feedback && (
                    <div className="mt-2 max-w-2xl w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60 p-3.5 text-xs space-y-1.5">
                      <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-slate-100">
                        <span>Turn Feedback</span>
                        <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                          {msg.feedback.score}/10
                        </span>
                      </div>
                      {msg.feedback.strengths.length > 0 && (
                        <p className="text-emerald-700 dark:text-emerald-400">
                          Strengths: {msg.feedback.strengths.join(' · ')}
                        </p>
                      )}
                      {msg.feedback.improvements.length > 0 && (
                        <p className="text-amber-700 dark:text-amber-400">
                          Improve: {msg.feedback.improvements.join(' · ')}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {mockMessages.length > 0 && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMockReply();
              }}
              className="p-4 border-t border-slate-200 dark:border-slate-800 flex gap-3"
            >
              <input
                value={mockInput}
                onChange={(e) => setMockInput(e.target.value)}
                disabled={mockBusy}
                placeholder="Type your interview answer..."
                className="flex-1 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
              <button
                type="submit"
                disabled={mockBusy || !mockInput.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                {mockBusy ? 'Thinking...' : 'Send'}
              </button>
            </form>
          )}
        </Surface>
      )}
    </div>
  );
}
