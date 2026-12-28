import { hostnameLabel, sanitizeHttpUrl, type GroundedSource } from './gemini.ts';

export interface RawLiveJob {
  title: string;
  company: string;
  location: string;
  salary: string;
  experienceRequired: string;
  description: string;
  skills: string[];
  source: string;
  originalUrl: string;
  postedDate: string;
}

export function stripHtml(input: string): string {
  return input
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9+#.]+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'your', 'into', 'our',
  'level', 'entry', 'junior', 'senior', 'mid', 'remote', 'india', 'usa', 'or',
  'in', 'at', 'of', 'to', 'on', 'is', 'are', 'be', 'job', 'jobs', 'role',
]);

function relevanceScore(
  job: RawLiveJob,
  coreRole: string,
  roleTokens: string[],
  skillTokens: string[],
  locationTokens: string[],
  experienceLevel: string
): number {
  const titleText = job.title.toLowerCase();
  const bodyText = `${job.title} ${job.description} ${job.skills.join(' ')}`.toLowerCase();
  const locText = job.location.toLowerCase();
  const coreLower = coreRole.toLowerCase().trim();

  let score = 0;
  if (coreLower.length >= 4 && titleText.includes(coreLower)) {
    score += 18;
  }
  let titleRoleHits = 0;
  for (const t of roleTokens) {
    if (titleText.includes(t)) {
      score += 7;
      titleRoleHits += 1;
    } else if (bodyText.includes(t)) {
      score += 2;
    }
  }
  if (roleTokens.length >= 2 && titleRoleHits === roleTokens.length) {
    score += 12;
  }
  for (const s of skillTokens) {
    if (bodyText.includes(s)) score += 2;
  }
  for (const l of locationTokens) {
    if (locText.includes(l) || (l === 'remote' && locText.includes('worldwide'))) score += 2;
  }
  if (/\bdata\s+entry\b/i.test(titleText) && !/\bdata\s+entry\b/i.test(coreLower)) {
    score -= 15;
  }
  if (
    (experienceLevel === 'fresher' || experienceLevel === 'student') &&
    /(\bintern(ship)?\b|\bentry[- ]level\b|\bjunior\b|\bgraduate\b|\bassociate\b|\btrainee\b|\bfresher\b|0[-–]1)/i.test(
      `${job.title} ${job.experienceRequired}`
    )
  ) {
    score += 5;
  }
  if (
    (experienceLevel === 'fresher' || experienceLevel === 'student') &&
    /\b(staff|principal|director|vp|head of|lead)\b/i.test(job.title)
  ) {
    score -= 6;
  }
  return score;
}

export function computeSkillMatch(
  job: RawLiveJob,
  candidateSkills: string[],
  roleQuery: string
): { matchingSkills: string[]; missingSkills: string[]; matchScore: number } {
  const normalizedCandidate = Array.from(
    new Set(candidateSkills.map((s) => s.trim()).filter(Boolean))
  );
  const jobBlob = `${job.title} ${job.description} ${job.skills.join(' ')}`.toLowerCase();

  const matchingSkills: string[] = [];
  for (const skill of normalizedCandidate) {
    const lower = skill.toLowerCase();
    if (lower.length >= 2 && jobBlob.includes(lower)) {
      matchingSkills.push(skill);
    }
  }

  const candidateLower = new Set(normalizedCandidate.map((s) => s.toLowerCase()));
  const missingSkills: string[] = [];
  for (const jSkill of job.skills) {
    const clean = jSkill.trim();
    if (clean && !candidateLower.has(clean.toLowerCase()) && missingSkills.length < 10) {
      missingSkills.push(clean);
    }
  }

  const roleTokens = tokenize(roleQuery);
  const titleLower = job.title.toLowerCase();
  const titleHits = roleTokens.filter((t) => titleLower.includes(t)).length;
  const titleRatio = roleTokens.length > 0 ? titleHits / roleTokens.length : 0.4;

  const skillRatio =
    normalizedCandidate.length > 0
      ? Math.min(1, matchingSkills.length / Math.max(3, Math.min(8, normalizedCandidate.length)))
      : 0.35;

  const rawScore = Math.round(30 + titleRatio * 35 + skillRatio * 35);
  return {
    matchingSkills: matchingSkills.slice(0, 12),
    missingSkills: missingSkills.slice(0, 10),
    matchScore: Math.min(96, Math.max(25, rawScore)),
  };
}

export function isTavilyConfigured(): boolean {
  return Boolean(process.env.TAVILY_API_KEY && process.env.TAVILY_API_KEY.trim().length > 0);
}

export function isSerpApiConfigured(): boolean {
  return Boolean(process.env.SERPAPI_API_KEY && process.env.SERPAPI_API_KEY.trim().length > 0);
}

export async function fetchTavilyWebContext(
  query: string,
  maxResults = 8
): Promise<{ text: string; sources: GroundedSource[] }> {
  const key = process.env.TAVILY_API_KEY?.trim();
  if (!key) return { text: '', sources: [] };
  const resp = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(10000),
    body: JSON.stringify({
      api_key: key,
      query,
      max_results: maxResults,
      search_depth: 'basic',
    }),
  });
  if (!resp.ok) {
    throw new Error(`Tavily search failed (${resp.status})`);
  }
  const data = (await resp.json()) as {
    results?: Array<{ title?: string; url?: string; content?: string }>;
  };
  const sources: GroundedSource[] = [];
  const snippets: string[] = [];
  for (const item of data.results || []) {
    const safeUrl = sanitizeHttpUrl(item.url);
    if (!safeUrl) continue;
    const title = (item.title || hostnameLabel(safeUrl)).slice(0, 140);
    sources.push({ title, url: safeUrl, sourceName: hostnameLabel(safeUrl) });
    snippets.push(`TITLE: ${title}\nURL: ${safeUrl}\nCONTENT: ${(item.content || '').slice(0, 600)}`);
  }
  return { text: snippets.join('\n\n---\n\n'), sources };
}

async function fetchSerpApiJobs(
  roleQuery: string,
  location: string
): Promise<{ jobs: RawLiveJob[]; sources: GroundedSource[] }> {
  const key = process.env.SERPAPI_API_KEY?.trim();
  if (!key) return { jobs: [], sources: [] };
  const params = new URLSearchParams({
    engine: 'google_jobs',
    q: roleQuery,
    api_key: key,
  });
  if (location && location.trim()) params.set('location', location.trim());
  const resp = await fetch(`https://serpapi.com/search.json?${params.toString()}`, {
    signal: AbortSignal.timeout(10000),
  });
  if (!resp.ok) throw new Error(`SerpApi failed (${resp.status})`);
  const data = (await resp.json()) as {
    jobs_results?: Array<{
      title?: string;
      company_name?: string;
      location?: string;
      via?: string;
      description?: string;
      detected_extensions?: { posted_at?: string; salary?: string; schedule_type?: string };
      apply_options?: Array<{ title?: string; link?: string }>;
      share_link?: string;
    }>;
  };
  const jobs: RawLiveJob[] = [];
  const sources: GroundedSource[] = [];
  for (const r of (data.jobs_results || []).slice(0, 15)) {
    const applyUrl = sanitizeHttpUrl(r.apply_options?.[0]?.link || r.share_link);
    if (!r.title || !r.company_name || !applyUrl) continue;
    const sourceName = (r.via || hostnameLabel(applyUrl)).replace(/^via\s+/i, '').slice(0, 60);
    jobs.push({
      title: r.title.slice(0, 180),
      company: r.company_name.slice(0, 140),
      location: (r.location || location || 'Not specified').slice(0, 140),
      salary: (r.detected_extensions?.salary || 'Not disclosed').slice(0, 100),
      experienceRequired: (r.detected_extensions?.schedule_type || 'Not specified').slice(0, 100),
      description: (r.description || '').slice(0, 800),
      skills: [],
      source: sourceName,
      originalUrl: applyUrl,
      postedDate: (r.detected_extensions?.posted_at || 'Recent').slice(0, 60),
    });
    sources.push({ title: `${r.title} at ${r.company_name}`, url: applyUrl, sourceName });
  }
  return { jobs, sources };
}

async function fetchRemotiveJobs(searchTerm: string): Promise<RawLiveJob[]> {
  const url = `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(searchTerm)}&limit=25`;
  const resp = await fetch(url, {
    signal: AbortSignal.timeout(8000),
    headers: { 'User-Agent': 'CareerScopeAI/1.0' },
  });
  if (!resp.ok) return [];
  const data = (await resp.json()) as {
    jobs?: Array<{
      url?: string;
      title?: string;
      company_name?: string;
      tags?: string[];
      salary?: string;
      job_type?: string;
      publication_date?: string;
      candidate_required_location?: string;
      description?: string;
    }>;
  };
  const out: RawLiveJob[] = [];
  for (const j of data.jobs || []) {
    const safeUrl = sanitizeHttpUrl(j.url);
    if (!j.title || !j.company_name || !safeUrl) continue;
    out.push({
      title: j.title.slice(0, 180),
      company: j.company_name.slice(0, 140),
      location: (j.candidate_required_location || 'Remote').slice(0, 140),
      salary: j.salary && j.salary.trim() ? j.salary.trim().slice(0, 100) : 'Not disclosed',
      experienceRequired: j.job_type ? j.job_type.replace(/_/g, ' ') : 'Not specified',
      description: stripHtml(j.description || '').slice(0, 800),
      skills: Array.isArray(j.tags) ? j.tags.slice(0, 18).map(String) : [],
      source: 'Remotive',
      originalUrl: safeUrl,
      postedDate: j.publication_date ? j.publication_date.slice(0, 10) : 'Recent',
    });
  }
  return out;
}

async function fetchArbeitnowJobs(): Promise<RawLiveJob[]> {
  const resp = await fetch('https://www.arbeitnow.com/api/job-board-api', {
    signal: AbortSignal.timeout(8000),
    headers: { 'User-Agent': 'CareerScopeAI/1.0' },
  });
  if (!resp.ok) return [];
  const data = (await resp.json()) as {
    data?: Array<{
      url?: string;
      title?: string;
      company_name?: string;
      tags?: string[];
      job_types?: string[];
      location?: string;
      remote?: boolean;
      created_at?: number;
      description?: string;
    }>;
  };
  const out: RawLiveJob[] = [];
  for (const j of (data.data || []).slice(0, 80)) {
    const safeUrl = sanitizeHttpUrl(j.url);
    if (!j.title || !j.company_name || !safeUrl) continue;
    const loc = j.remote ? `${j.location || 'Europe'} (Remote)` : j.location || 'Remote';
    out.push({
      title: j.title.slice(0, 180),
      company: j.company_name.slice(0, 140),
      location: loc.slice(0, 140),
      salary: 'Not disclosed',
      experienceRequired: j.job_types?.join(', ').slice(0, 100) || 'Not specified',
      description: stripHtml(j.description || '').slice(0, 800),
      skills: Array.isArray(j.tags) ? j.tags.slice(0, 16).map(String) : [],
      source: 'Arbeitnow',
      originalUrl: safeUrl,
      postedDate: j.created_at
        ? new Date(j.created_at * 1000).toISOString().slice(0, 10)
        : 'Recent',
    });
  }
  return out;
}

async function fetchHimalayasJobs(): Promise<RawLiveJob[]> {
  const resp = await fetch('https://himalayas.app/jobs/api?limit=50', {
    signal: AbortSignal.timeout(8000),
    headers: { 'User-Agent': 'CareerScopeAI/1.0' },
  });
  if (!resp.ok) return [];
  const data = (await resp.json()) as {
    jobs?: Array<{
      title?: string;
      companyName?: string;
      excerpt?: string;
      description?: string;
      minSalary?: number | null;
      maxSalary?: number | null;
      currency?: string | null;
      seniority?: string[];
      locationRestrictions?: string[];
      categories?: string[];
      applicationLink?: string;
      guid?: string;
      pubDate?: number;
    }>;
  };
  const out: RawLiveJob[] = [];
  for (const j of data.jobs || []) {
    const safeUrl = sanitizeHttpUrl(j.applicationLink || j.guid);
    if (!j.title || !j.companyName || !safeUrl) continue;
    const salary =
      j.minSalary && j.maxSalary
        ? `${j.currency || 'USD'} ${j.minSalary.toLocaleString()}–${j.maxSalary.toLocaleString()}`
        : j.minSalary
        ? `${j.currency || 'USD'} ${j.minSalary.toLocaleString()}+`
        : 'Not disclosed';
    out.push({
      title: j.title.slice(0, 180),
      company: j.companyName.slice(0, 140),
      location:
        j.locationRestrictions && j.locationRestrictions.length > 0
          ? `Remote (${j.locationRestrictions.slice(0, 3).join(', ')})`
          : 'Remote (Worldwide)',
      salary: salary.slice(0, 100),
      experienceRequired: (j.seniority || []).join(', ').slice(0, 100) || 'Not specified',
      description: stripHtml(j.excerpt || j.description || '').slice(0, 800),
      skills: Array.isArray(j.categories) ? j.categories.slice(0, 12).map(String) : [],
      source: 'Himalayas',
      originalUrl: safeUrl,
      postedDate: j.pubDate ? new Date(j.pubDate * 1000).toISOString().slice(0, 10) : 'Recent',
    });
  }
  return out;
}

async function fetchJobicyJobs(tag: string): Promise<RawLiveJob[]> {
  const cleanTag = tag.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const url = cleanTag
    ? `https://jobicy.com/api/v2/remote-jobs?count=20&tag=${encodeURIComponent(cleanTag)}`
    : 'https://jobicy.com/api/v2/remote-jobs?count=20';
  const resp = await fetch(url, {
    signal: AbortSignal.timeout(8000),
    headers: { 'User-Agent': 'CareerScopeAI/1.0' },
  });
  if (!resp.ok) return [];
  const data = (await resp.json()) as {
    jobs?: Array<{
      url?: string;
      jobTitle?: string;
      companyName?: string;
      jobGeo?: string;
      jobLevel?: string;
      jobExcerpt?: string;
      jobIndustry?: string[];
      pubDate?: string;
      annualSalaryMin?: string;
      annualSalaryMax?: string;
      salaryCurrency?: string;
    }>;
  };
  const out: RawLiveJob[] = [];
  for (const j of data.jobs || []) {
    const safeUrl = sanitizeHttpUrl(j.url);
    if (!j.jobTitle || !j.companyName || !safeUrl) continue;
    const salary =
      j.annualSalaryMin && j.annualSalaryMax
        ? `${j.salaryCurrency || 'USD'} ${j.annualSalaryMin}–${j.annualSalaryMax}`
        : 'Not disclosed';
    out.push({
      title: j.jobTitle.slice(0, 180),
      company: j.companyName.slice(0, 140),
      location: (j.jobGeo || 'Remote').slice(0, 140),
      salary: salary.slice(0, 100),
      experienceRequired: (j.jobLevel || 'Not specified').slice(0, 100),
      description: stripHtml(j.jobExcerpt || '').slice(0, 800),
      skills: Array.isArray(j.jobIndustry) ? j.jobIndustry.slice(0, 10).map(String) : [],
      source: 'Jobicy',
      originalUrl: safeUrl,
      postedDate: j.pubDate ? j.pubDate.slice(0, 10) : 'Recent',
    });
  }
  return out;
}

export async function fetchRealJobsFromFeeds(params: {
  roleQuery: string;
  location: string;
  experienceLevel: string;
  candidateSkills: string[];
}): Promise<{
  jobs: RawLiveJob[];
  sources: GroundedSource[];
  providersUsed: string[];
  queriesUsed: string[];
}> {
  const { roleQuery, location, experienceLevel, candidateSkills } = params;
  // Simplify query for board search APIs (strip qualifiers like "entry-level")
  const coreRole =
    roleQuery
      .replace(/\b(entry[- ]?level|junior|senior|mid[- ]?level|fresher|intern|associate)\b/gi, '')
      .trim() || roleQuery;
  const searchTerms = Array.from(
    new Set([coreRole, coreRole.split(/\s+/).slice(0, 2).join(' ')].filter(Boolean))
  );

  const providersUsed: string[] = [];
  const allJobs: RawLiveJob[] = [];
  const sourceMap = new Map<string, GroundedSource>();

  const tasks: Array<Promise<void>> = [];

  if (isSerpApiConfigured()) {
    tasks.push(
      fetchSerpApiJobs(roleQuery, location)
        .then((res) => {
          if (res.jobs.length > 0) {
            providersUsed.push('SerpApi Google Jobs');
            allJobs.push(...res.jobs);
            for (const s of res.sources) sourceMap.set(s.url, s);
          }
        })
        .catch(() => {})
    );
  }

  const firstWord = coreRole.split(/\s+/)[0] || coreRole;
  for (const term of searchTerms.slice(0, 1)) {
    tasks.push(
      fetchRemotiveJobs(term)
        .then(async (list) => {
          const finalList = list.length > 0 ? list : firstWord !== term ? await fetchRemotiveJobs(firstWord) : [];
          if (finalList.length > 0) {
            providersUsed.push('Remotive');
            allJobs.push(...finalList);
            sourceMap.set('https://remotive.com/remote-jobs', {
              title: 'Remotive Live Remote Jobs API',
              url: 'https://remotive.com/remote-jobs',
              sourceName: 'remotive.com',
            });
          }
        })
        .catch(() => {})
    );
    tasks.push(
      fetchJobicyJobs(term)
        .then(async (list) => {
          const mappedTag = /\bdata\b/i.test(term)
            ? 'data-science'
            : /\bpython\b/i.test(term)
            ? 'python'
            : firstWord;
          const finalList = list.length > 0 ? list : mappedTag !== term ? await fetchJobicyJobs(mappedTag) : [];
          if (finalList.length > 0) {
            providersUsed.push('Jobicy');
            allJobs.push(...finalList);
            sourceMap.set('https://jobicy.com', {
              title: 'Jobicy Live Remote Jobs API',
              url: 'https://jobicy.com',
              sourceName: 'jobicy.com',
            });
          }
        })
        .catch(() => {})
    );
  }

  tasks.push(
    fetchArbeitnowJobs()
      .then((list) => {
        if (list.length > 0) {
          providersUsed.push('Arbeitnow');
          allJobs.push(...list);
          sourceMap.set('https://www.arbeitnow.com', {
            title: 'Arbeitnow Job Board API',
            url: 'https://www.arbeitnow.com',
            sourceName: 'arbeitnow.com',
          });
        }
      })
      .catch(() => {})
  );

  tasks.push(
    fetchHimalayasJobs()
      .then((list) => {
        if (list.length > 0) {
          providersUsed.push('Himalayas');
          allJobs.push(...list);
          sourceMap.set('https://himalayas.app/jobs', {
            title: 'Himalayas Live Remote Jobs API',
            url: 'https://himalayas.app/jobs',
            sourceName: 'himalayas.app',
          });
        }
      })
      .catch(() => {})
  );

  await Promise.all(tasks);

  // Deduplicate by company + title
  const deduped = new Map<string, RawLiveJob>();
  for (const job of allJobs) {
    const key = `${job.company.toLowerCase()}::${job.title.toLowerCase()}`;
    if (!deduped.has(key)) deduped.set(key, job);
  }

  const roleTokens = tokenize(coreRole);
  const skillTokens = Array.from(new Set(candidateSkills.flatMap((s) => tokenize(s)))).slice(0, 30);
  const locTokens = tokenize(location);

  const ranked = Array.from(deduped.values())
    .map((job) => ({
      job,
      rel: relevanceScore(job, coreRole, roleTokens, skillTokens, locTokens, experienceLevel),
    }))
    .sort((a, b) => b.rel - a.rel);

  // Prefer matching roles; only keep top relevant listings (if strict hits < 3, include highest overall)
  const strongHits = ranked.filter((r) => r.rel >= 4);
  const picked = (strongHits.length >= 3 ? strongHits : ranked).slice(0, 14).map((r) => r.job);

  for (const job of picked.slice(0, 8)) {
    sourceMap.set(job.originalUrl, {
      title: `${job.title} — ${job.company}`,
      url: job.originalUrl,
      sourceName: job.source,
    });
  }

  return {
    jobs: picked,
    sources: Array.from(sourceMap.values()).slice(0, 20),
    providersUsed: Array.from(new Set(providersUsed)),
    queriesUsed: [roleQuery, coreRole].filter(Boolean),
  };
}

export async function fetchWikipediaCompanySummary(
  companyName: string
): Promise<{ text: string; source: GroundedSource | null }> {
  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      companyName
    )}&srlimit=1&format=json`;
    const searchResp = await fetch(searchUrl, {
      signal: AbortSignal.timeout(7000),
      headers: { 'User-Agent': 'CareerScopeAI/1.0' },
    });
    if (!searchResp.ok) return { text: '', source: null };
    const searchJson = (await searchResp.json()) as {
      query?: { search?: Array<{ title?: string }> };
    };
    const title = searchJson.query?.search?.[0]?.title;
    if (!title) return { text: '', source: null };

    const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
      title.replace(/ /g, '_')
    )}`;
    const sumResp = await fetch(summaryUrl, {
      signal: AbortSignal.timeout(7000),
      headers: { 'User-Agent': 'CareerScopeAI/1.0' },
    });
    if (!sumResp.ok) return { text: '', source: null };
    const sumJson = (await sumResp.json()) as {
      title?: string;
      description?: string;
      extract?: string;
      content_urls?: { desktop?: { page?: string } };
    };
    const pageUrl = sanitizeHttpUrl(sumJson.content_urls?.desktop?.page);
    if (!sumJson.extract) return { text: '', source: null };
    return {
      text: `${sumJson.title || title}${sumJson.description ? ` (${sumJson.description})` : ''}: ${sumJson.extract}`,
      source: pageUrl
        ? { title: `${sumJson.title || title} — Wikipedia`, url: pageUrl, sourceName: 'wikipedia.org' }
        : null,
    };
  } catch {
    return { text: '', source: null };
  }
}
