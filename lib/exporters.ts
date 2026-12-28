'use client';

import JSZip from 'jszip';
import { getFile } from './db';
import { auditProject, formatBytes, formatDate, slugify, STATUS_META } from './model';
import type { ClaimAudit, Evidence, Project, ProjectAudit } from './types';

const APP_VERSION = '1.0.0';

export async function sha256Hex(blob: Blob): Promise<string | null> {
  try {
    const buf = await blob.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null; // no WebCrypto (non-secure context) - report it instead of inventing a hash
  }
}

function evidenceLine(e: Evidence, hash: string | null): string {
  const bits: string[] = [];
  if (e.type === 'link') {
    bits.push(`**${e.linkKind || 'Link'}** — <${e.url}>`);
    bits.push('format checked only, not fetched');
  } else if (e.type === 'note') {
    bits.push(`**Note** — ${e.note || ''}`);
  } else {
    bits.push(`**${e.type === 'image' ? 'Screenshot / image' : 'File'}** — \`${e.fileName || 'unnamed'}\` (${formatBytes(e.fileSize)})`);
    if (hash) bits.push(`sha256 \`${hash.slice(0, 16)}…\``);
    else bits.push('sha256 unavailable');
  }
  if (e.title && e.type !== 'note') bits.unshift(`${e.title}`);
  bits.push(`added ${formatDate(e.addedAt)}`);
  bits.push(e.verifiedAt ? `checked by author ${formatDate(e.verifiedAt)}` : 'not yet checked by author');
  return `- ${bits.join(' · ')}`;
}

export function buildMarkdown(project: Project, audit: ProjectAudit, hashes: Record<string, string> = {}): { markdown: string; generatedAt: string } {
  const lines: string[] = [];
  const date = new Date().toISOString();
  lines.push(`# Evidence pack — ${project.name || 'Untitled project'}`);
  lines.push('');
  if (project.tagline) lines.push(`> ${project.tagline}`);
  if (project.tagline) lines.push('');
  lines.push(`Generated ${formatDate(date)} by ProofPack ${APP_VERSION} (local export, no server involved).`);
  lines.push('');
  lines.push('## Project');
  lines.push('');
  const meta: [string, string][] = (
    [
      ['Role', project.role],
      ['Timeframe', project.timeframe],
      ['Repository', project.repoUrl],
      ['Live demo', project.demoUrl],
    ] as [string, string][]
  ).filter(([, v]) => Boolean(v && String(v).trim()));
  if (meta.length === 0) lines.push('_No project metadata recorded._');
  meta.forEach(([k, v]) => lines.push(`- **${k}:** ${v}`));
  lines.push('');
  lines.push('## Proof summary');
  lines.push('');
  lines.push(`- Claims: ${audit.total}`);
  lines.push(`- Proven: ${audit.counts.proven}`);
  lines.push(`- Thin proof: ${audit.counts.thin}`);
  lines.push(`- Missing proof: ${audit.counts.missing}`);
  lines.push(`- Readiness score: ${audit.readiness}/100 (proven counts fully, thin counts half)`);
  lines.push('');
  if (audit.total === 0) {
    lines.push('_No claims recorded, so there is nothing to prove yet._');
    lines.push('');
  }
  audit.rows.forEach(({ claim, audit: a }: { claim: Project['claims'][number]; audit: ClaimAudit }, i: number) => {
    lines.push(`## Claim ${i + 1} — ${claim.kind || 'Other'}`);
    lines.push('');
    lines.push(claim.text);
    lines.push('');
    lines.push(`**Status:** ${STATUS_META[a.level].label}`);
    lines.push('');
    const ev = claim.evidence || [];
    if (ev.length === 0) {
      lines.push('_No evidence attached._');
    } else {
      lines.push('Evidence:');
      lines.push('');
      ev.forEach((e) => {
        const hash = e.fileId ? hashes[e.fileId] ?? null : null;
        lines.push(evidenceLine(e, hash));
      });
    }
    lines.push('');
    if (a.gaps.length) {
      lines.push('Gaps:');
      lines.push('');
      a.gaps.forEach((g) => lines.push(`- ${g}`));
      lines.push('');
    }
  });
  lines.push('## What this pack does not claim');
  lines.push('');
  lines.push('- ProofPack does not contact the network. Links below were checked for format only; none were fetched or verified.');
  lines.push('- Files were hashed locally at export time so a reader can confirm the bytes they received match this report.');
  lines.push('- Nothing here is an external attestation. Every "checked by author" note is the author\'s own manual check.');
  lines.push('');
  return { markdown: lines.join('\n'), generatedAt: date };
}

export async function buildZip(project: Project): Promise<Blob> {
  const audit = auditProject(project);
  const zip = new JSZip();
  const hashes: Record<string, string> = {};
  const filesFolder = zip.folder('evidence');
  const manifestEvidence: Record<string, unknown>[] = [];

  const allEvidence = (project.claims || []).flatMap((c) =>
    (c.evidence || []).map((e) => ({ claimId: c.id, claimText: c.text, ...e }))
  );

  let index = 0;
  for (const e of allEvidence) {
    const record: Record<string, unknown> = {
      id: e.id,
      claimId: e.claimId,
      type: e.type,
      title: e.title || '',
      linkKind: e.linkKind || null,
      url: e.url || null,
      fileName: e.fileName || null,
      fileSize: e.fileSize || null,
      addedAt: e.addedAt,
      verifiedAt: e.verifiedAt || null,
      storedPath: null,
      sha256: null,
    };
    if (e.fileId) {
      const stored = await getFile(e.fileId);
      if (stored && stored.blob) {
        index += 1;
        const original = String(e.fileName || '');
        const extMatch = original.match(/\.[a-z0-9]{1,8}$/i);
        const ext = extMatch ? extMatch[0].toLowerCase() : '';
        const base = slugify(original.replace(/\.[^.]+$/, '') || e.title || 'evidence', 'evidence');
        const safe = `${String(index).padStart(2, '0')}-${base}${ext}`;
        const path = `evidence/${safe}`;
        filesFolder?.file(safe, stored.blob);
        record.storedPath = path;
        const digest = await sha256Hex(stored.blob);
        record.sha256 = digest;
        if (digest) hashes[e.fileId] = digest;
      } else {
        record.missingFile = true; // metadata survived, bytes did not
      }
    }
    manifestEvidence.push(record);
  }

  const { markdown, generatedAt } = buildMarkdown(project, audit, hashes);
  zip.file('report.md', markdown);
  zip.file(
    'manifest.json',
    JSON.stringify(
      {
        app: 'ProofPack',
        appVersion: APP_VERSION,
        generatedAt,
        note: 'Generated entirely in the browser. No network requests were made.',
        project: {
          id: project.id,
          name: project.name,
          tagline: project.tagline,
          role: project.role,
          timeframe: project.timeframe,
          repoUrl: project.repoUrl,
          demoUrl: project.demoUrl,
          createdAt: project.createdAt,
          updatedAt: project.updatedAt,
        },
        summary: { claims: audit.total, ...audit.counts, readiness: audit.readiness },
        claims: (project.claims || []).map((c) => ({
          id: c.id,
          kind: c.kind,
          text: c.text,
          status: audit.rows.find((r) => r.claim.id === c.id)?.audit.level || 'missing',
          gaps: audit.rows.find((r) => r.claim.id === c.id)?.audit.gaps || [],
        })),
        evidence: manifestEvidence,
      },
      null,
      2
    )
  );
  zip.file(
    'README.txt',
    [
      'ProofPack evidence pack',
      '',
      `Project: ${project.name || 'Untitled project'}`,
      `Exported: ${generatedAt}`,
      '',
      'Contents:',
      '  report.md      human-readable evidence report',
      '  manifest.json  machine-readable record of claims, evidence and sha256 hashes',
      '  evidence/      the captured files, as they were attached',
      '',
      'Verify a file with:  sha256sum evidence/<file>',
      '',
      'This pack was generated locally in a browser. ProofPack made no network requests.',
    ].join('\n')
  );

  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function exportBaseName(project: Project): string {
  const d = new Date();
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return `proofpack-${slugify(project.name, 'project')}-${stamp}`;
}
