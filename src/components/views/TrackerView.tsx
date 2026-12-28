import { useMemo, useState } from 'react';
import { ExternalLink, KanbanSquare, Trash2 } from 'lucide-react';
import { deleteSavedJob, updateSavedJobStatus } from '../../lib/db';
import type { JobStatus, SavedJob } from '../../types/career';
import {
  EmptyState,
  InlineError,
  MetaRow,
  SectionHeader,
  Surface,
} from '../ui/Primitives';

const STATUS_OPTIONS: Array<{ value: JobStatus; label: string }> = [
  { value: 'saved', label: 'Saved' },
  { value: 'applied', label: 'Applied' },
  { value: 'screening', label: 'Screening' },
  { value: 'interview', label: 'Interview' },
  { value: 'offer', label: 'Offer' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'withdrawn', label: 'Withdrawn' },
];

interface TrackerViewProps {
  uid: string;
  savedJobs: SavedJob[];
  onSavedJobsChange: (next: SavedJob[]) => void;
  onGoToJobs: () => void;
}

export function TrackerView({
  uid,
  savedJobs,
  onSavedJobsChange,
  onGoToJobs,
}: TrackerViewProps) {
  const [filterStatus, setFilterStatus] = useState<'all' | JobStatus>('all');
  const [editingNotesId, setEditingNotesId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [error, setError] = useState('');

  const filtered = useMemo(
    () =>
      savedJobs.filter(
        (j) => filterStatus === 'all' || j.status === filterStatus
      ),
    [savedJobs, filterStatus]
  );

  const handleStatusChange = async (job: SavedJob, status: JobStatus) => {
    setError('');
    try {
      const appliedAt =
        status === 'applied' && !job.appliedAt ? new Date().toISOString() : job.appliedAt || '';
      await updateSavedJobStatus(uid, job.id, { status, appliedAt });
      onSavedJobsChange(
        savedJobs.map((j) => (j.id === job.id ? { ...j, status, appliedAt } : j))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update application status.');
    }
  };

  const handleSaveNotes = async (jobId: string) => {
    setError('');
    try {
      await updateSavedJobStatus(uid, jobId, { notes: notesDraft });
      onSavedJobsChange(
        savedJobs.map((j) => (j.id === jobId ? { ...j, notes: notesDraft } : j))
      );
      setEditingNotesId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save notes.');
    }
  };

  const handleDelete = async (jobId: string) => {
    setError('');
    try {
      await deleteSavedJob(uid, jobId);
      onSavedJobsChange(savedJobs.filter((j) => j.id !== jobId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove job.');
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Application Tracker"
        description="Manage saved opportunities from discovery through offer, with private notes and direct links back to each original listing."
      />

      {error && <InlineError message={error} />}

      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <button
          type="button"
          onClick={() => setFilterStatus('all')}
          className={`px-3 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap shrink-0 ${
            filterStatus === 'all'
              ? 'bg-slate-900 text-white dark:bg-blue-600'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
          }`}
        >
          All ({savedJobs.length})
        </button>
        {STATUS_OPTIONS.map((opt) => {
          const count = savedJobs.filter((j) => j.status === opt.value).length;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => setFilterStatus(opt.value)}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap shrink-0 ${
                filterStatus === opt.value
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              {opt.label} ({count})
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<KanbanSquare className="w-5 h-5" />}
          title={savedJobs.length === 0 ? 'No saved jobs yet' : 'No jobs in this stage'}
          description="Save real jobs from the Discovery Agent to track applications, interviews, and notes here."
          action={
            savedJobs.length === 0 ? (
              <button
                onClick={onGoToJobs}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium"
              >
                Open Job Discovery
              </button>
            ) : undefined
          }
        />
      ) : (
        <Surface className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <th className="py-3.5 px-5">Role &amp; Company</th>
                <th className="py-3.5 px-4">Source</th>
                <th className="py-3.5 px-4 text-right">Match</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Notes</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {filtered.map((job) => (
                <tr
                  key={job.id}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors align-top"
                >
                  <td className="py-3.5 px-5">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{job.title}</p>
                    <MetaRow items={[job.company, job.location, job.salary]} />
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {job.source}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                    {job.matchScore}%
                  </td>
                  <td className="py-3.5 px-4">
                    <select
                      value={job.status}
                      onChange={(e) =>
                        void handleStatusChange(job, e.target.value as JobStatus)
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-800 dark:text-slate-200"
                    >
                      {STATUS_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3.5 px-4 max-w-[240px]">
                    {editingNotesId === job.id ? (
                      <div className="space-y-1.5">
                        <textarea
                          rows={2}
                          value={notesDraft}
                          onChange={(e) => setNotesDraft(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                        />
                        <div className="flex gap-2 text-xs">
                          <button
                            onClick={() => void handleSaveNotes(job.id)}
                            className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            Save
                          </button>
                          <button
                            onClick={() => setEditingNotesId(null)}
                            className="text-slate-500 hover:underline"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNotesId(job.id);
                          setNotesDraft(job.notes || '');
                        }}
                        className="text-left text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 line-clamp-2"
                      >
                        {job.notes ? job.notes : 'Add note...'}
                      </button>
                    )}
                  </td>
                  <td className="py-3.5 px-5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-3">
                      <a
                        href={job.originalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Apply
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        aria-label={`Delete ${job.title}`}
                        onClick={() => void handleDelete(job.id)}
                        className="text-slate-400 hover:text-red-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Surface>
      )}
    </div>
  );
}
