import { useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  Building2,
  FileText,
  MessageSquareCode,
  Moon,
  Sun,
} from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';
import { InlineError } from './ui/Primitives';

interface AuthGateProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

const CAPABILITIES = [
  {
    icon: FileText,
    title: '01. Resume Intelligence',
    description:
      'Upload PDF or DOCX resumes to extract structured skills, projects, education, and tailored search queries.',
  },
  {
    icon: Briefcase,
    title: '02. Grounded Job Discovery',
    description:
      'Search live postings across LinkedIn, Naukri, Indeed, Glassdoor, Wellfound, and career sites with direct apply links.',
  },
  {
    icon: Building2,
    title: '03. Company & Business Research',
    description:
      'Inspect revenue sources, business models, financials vs. estimates, AI initiatives, news, and SWOT reports.',
  },
  {
    icon: MessageSquareCode,
    title: '04. Interview Intelligence',
    description:
      'Separate verified candidate-reported questions from AI practice material, then coach interactively with mock rounds.',
  },
];

export function AuthGate({ theme, onToggleTheme }: AuthGateProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState('');
  const [imgFailed, setImgFailed] = useState(false);

  const handleSignIn = async () => {
    setSigningIn(true);
    setError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      setError(msg);
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Three-zone top bar */}
      <header className="flex items-center justify-between gap-8 px-6 lg:px-10 py-4 border-b border-slate-200 dark:border-slate-800/80 bg-white/80 dark:bg-slate-950/80 backdrop-blur-sm">
        <span className="text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
          CareerScope AI
        </span>
        <nav className="hidden md:flex items-center gap-6 text-sm text-slate-600 dark:text-slate-400">
          <a href="#capabilities" className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0">
            Capabilities
          </a>
          <a href="#workflow" className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0">
            Workflow
          </a>
        </nav>
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={onToggleTheme}
            aria-label="Toggle color theme"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            onClick={handleSignIn}
            disabled={signingIn}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            {signingIn ? 'Signing in...' : 'Sign In'}
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 lg:px-10 py-10 lg:py-16">
        {/* Hero Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-medium tracking-wide text-blue-600 dark:text-blue-400 mb-3">
              AI-Powered Job &amp; Company Research Workspace
            </p>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-[1.12] text-slate-900 dark:text-slate-50 max-w-xl">
              Research roles, decode companies, and prepare with evidence.
            </h1>
            <p className="mt-5 text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-lg">
              Upload your resume once. Discover real open listings with original apply links, run
              skill gap diagnostics, inspect grounded business models, and study reported interview
              questions in one private workspace.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                onClick={handleSignIn}
                disabled={signingIn}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
              >
                {signingIn ? 'Connecting Google account...' : 'Continue with Google'}
                <ArrowRight className="w-4 h-4" />
              </button>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Private profile &amp; resume storage via Firebase
              </span>
            </div>

            {error && (
              <div className="mt-5 max-w-lg">
                <InlineError message={error} onRetry={handleSignIn} />
              </div>
            )}
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-72 sm:h-96 lg:h-full min-h-[320px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-slate-900 via-slate-800 to-blue-950">
              {!imgFailed ? (
                <img
                  src="/src/assets/images/careerscope_hero_backdrop_1798473614467.jpg"
                  alt="Modern architectural career research workspace"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center p-8 text-center">
                  <div>
                    <p className="text-lg font-semibold text-white">CareerScope AI</p>
                    <p className="text-sm text-slate-300 mt-1">
                      Unified career research &amp; interview intelligence
                    </p>
                  </div>
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent" />
              <div className="absolute bottom-0 left-0 right-0 p-6 text-white">
                <p className="text-xs text-blue-300 mb-1">Source-Grounded Intelligence</p>
                <p className="text-sm sm:text-base font-medium leading-snug max-w-md">
                  Every job URL, financial citation, and reported interview question links directly
                  to its original web source.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Grid */}
        <section id="capabilities" className="mt-16 pt-12 border-t border-slate-200 dark:border-slate-800/80">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <div key={cap.title} className="space-y-3">
                  <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-center text-blue-600 dark:text-blue-400">
                    <Icon className="w-4 h-4" />
                  </div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {cap.title}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {cap.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Workflow Summary */}
        <section id="workflow" className="mt-14 pt-10 border-t border-slate-200 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-sm text-slate-600 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>Upload Resume</span>
            <span aria-hidden="true">→</span>
            <span>Discover Real Jobs</span>
            <span aria-hidden="true">→</span>
            <span>Analyze Skill Gaps</span>
            <span aria-hidden="true">→</span>
            <span>Research Companies</span>
            <span aria-hidden="true">→</span>
            <span>Ace Interviews</span>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-500">
            PDF export · Dark &amp; light modes · Real-time cloud sync
          </span>
        </section>
      </main>
    </div>
  );
}
