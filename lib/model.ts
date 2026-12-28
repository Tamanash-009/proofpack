import type { Claim, ClaimAudit, ClaimLevel, Evidence, Project, ProjectAudit } from './types';

'use client';

export const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB per evidence file
export const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'text/plain', 'application/json', 'text/csv', 'text/markdown', 'application/zip'];

export const CLAIM_KINDS = ['Feature', 'Performance', 'Reliability', 'Security', 'Impact', 'Other'];
export const LINK_KINDS = ['Repository', 'Live demo', 'Test report', 'Documentation', 'Other'];

export const STATUS_META: Record<ClaimLevel, { label: string; tone: 'bad' | 'warn' | 'ok'; rank: number }> = {
  missing: { label: 'Missing proof', tone: 'bad', rank: 0 },
  thin: { label: 'Thin proof', tone: 'warn', rank: 1 },
  proven: { label: 'Proven', tone: 'ok', rank: 2 },
};

export function newId(prefix: string): string {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return `${prefix}_${rand}`;
}

export function emptyProject(): Project {
  return {
    id: newId('prj'),
    name: '',
    tagline: '',
    role: '',
    timeframe: '',
    repoUrl: '',
    demoUrl: '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    claims: [],
  };
}

// A claim "states a number" when it contains a measurable quantity. Those claims
// need machine output (a test report, a benchmark log), not just a screenshot.
const METRIC = /(\d+(\.\d+)?\s*%|\d+(\.\d+)?\s*(ms|s|sec|seconds?|x|×|k|gb|mb)\b|\b(twice|double|tripled?|halved?)\b)/i;
export function statesMetric(text: string | undefined): boolean {
  return METRIC.test(String(text || ''));
}

export function isArtifact(e: Evidence): boolean {
  return e.type === 'image' || e.type === 'document';
}

// Audits one claim. Returns a level plus the specific gaps a reader would notice.
export function auditClaim(claim: Claim): ClaimAudit {
  const ev: Evidence[] = Array.isArray(claim.evidence) ? claim.evidence : [];
  const gaps: string[] = [];
  let level: ClaimLevel = 'proven';

  if (ev.length === 0) {
    level = 'missing';
    gaps.push('No evidence attached to this claim.');
  } else {
    const artifacts = ev.filter(isArtifact);
    const links = ev.filter((e) => e.type === 'link');
    const notes = ev.filter((e) => e.type === 'note');
    if (artifacts.length === 0 && links.length === 0) {
      level = 'thin';
      gaps.push('Only a written note. Add a screenshot, a file, or a link.');
    } else if (artifacts.length === 0) {
      level = 'thin';
      gaps.push('Links only. Nothing here survives the link going dead, so capture a screenshot or a file.');
    }
    if (links.length > 0 && artifacts.length === 0) {
      // nothing more to add; the gap above covers it
    }
    if (notes.length > 0 && ev.length === notes.length) {
      level = 'thin';
    }
  }

  if (statesMetric(claim.text) && !ev.some((e) => e.type === 'link' && e.linkKind === 'Test report') && !ev.some((e) => e.type === 'document')) {
    gaps.push('Claim states a number, but no test report or result file is attached.');
  }

  const unchecked = ev.filter((e) => !e.verifiedAt).length;
  if (unchecked > 0) gaps.push(`${unchecked} of ${ev.length} evidence item${ev.length === 1 ? '' : 's'} not yet opened and checked by you.`);

  return { level, gaps, count: ev.length };
}

export function auditProject(project: Project): ProjectAudit {
  const claims = project.claims || [];
  const rows = claims.map((c) => ({ claim: c, audit: auditClaim(c) }));
  const counts: Record<ClaimLevel, number> = { proven: 0, thin: 0, missing: 0 };
  rows.forEach((r) => { counts[r.audit.level] += 1; });
  const total = claims.length;
  const readiness = total === 0 ? 0 : Math.round(((counts.proven + counts.thin * 0.5) / total) * 100);
  const gaps = rows.flatMap((r) => r.audit.gaps.map((g) => ({ claimId: r.claim.id, claimText: r.claim.text, gap: g })));
  return { total, counts, readiness, gaps, rows };
}

export function slugify(value: string | undefined, fallback = 'untitled'): string {
  const out = String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return out || fallback;
}

export function formatDate(iso: string | undefined | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return String(iso);
  }
}

export function formatBytes(bytes: number | undefined): string {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function validUrl(value: string | undefined): boolean {
  if (!value) return true;
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}
