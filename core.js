export function filterJobs(jobs, location, franchise) {
  const query = location.trim().toLocaleLowerCase();
  return jobs.filter(job => !job.complete &&
    job.location.toLocaleLowerCase().includes(query) &&
    (!franchise || job.employer === franchise))
    .sort((a, b) => b.checked.localeCompare(a.checked));
}

export function leaderboard(applications, jobs) {
  const groups = new Map();
  for (const app of applications) {
    const job = jobs.find(item => item.id === app.jobId);
    if (!job || app.status !== 'Hired' || !Number.isInteger(app.rating) || app.rating < 1 || app.rating > 5) continue;
    const key = job.employer.trim().toLocaleLowerCase();
    const group = groups.get(key) || { employer: job.employer, total: 0, count: 0 };
    group.total += app.rating;
    group.count++;
    groups.set(key, group);
  }
  return [...groups.values()].map(group => ({ ...group, average: group.total / group.count }))
    .sort((a, b) => b.average - a.average || b.count - a.count || a.employer.localeCompare(b.employer));
}

export function safeUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
