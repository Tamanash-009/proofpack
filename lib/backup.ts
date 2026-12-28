'use client';

import { listProjects, listFiles, writeImportedBackup } from './db';
import { ACCEPTED_TYPES, MAX_FILE_BYTES, newId, validUrl } from './model';
import type { BackupData, BackupFile, Claim, Evidence, Project, StoredFile } from './types';

export const MAX_BACKUP_BYTES = 64 * 1024 * 1024;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Could not read a stored file.'));
    r.readAsDataURL(blob);
  });
}

export async function exportBackup(): Promise<BackupData> {
  const projects = await listProjects();
  const files = await listFiles();
  const packed: BackupFile[] = [];
  for (const f of files) {
    if (!f.blob) continue;
    packed.push({ id: f.id, name: f.name, type: f.type, size: f.size, dataUrl: await blobToDataUrl(f.blob) });
  }
  return {
    format: 'proofpack-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    projects,
    files: packed,
  };
}

type JsonObject = Record<string, unknown>;
function object(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function string(value: unknown): value is string {
  return typeof value === 'string';
}
function id(value: unknown): value is string {
  return string(value) && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}
function date(value: unknown): value is string {
  return string(value) && Number.isFinite(Date.parse(value));
}
function optional(value: unknown): value is string | undefined {
  return value === undefined || string(value);
}
function safeUrl(value: unknown): value is string {
  return string(value) && validUrl(value);
}
function unique(ids: Set<string>, value: unknown): value is string {
  if (!id(value) || ids.has(value)) return false;
  ids.add(value);
  return true;
}
function invalid(): never {
  throw new Error('That JSON is not a ProofPack backup, or its version, records or embedded files are invalid. No local data was changed.');
}

function checkedEvidence(value: unknown, usedEvidence: Set<string>): Evidence {
  if (!object(value) || !unique(usedEvidence, value.id) ||
      !date(value.addedAt) || !(value.verifiedAt === null || date(value.verifiedAt)) ||
      !optional(value.title)) return invalid();
  const { type, addedAt, verifiedAt, title } = value;
  const base = { id: value.id, addedAt, verifiedAt, title };
  if (type === 'link') {
    if (!safeUrl(value.url) || !value.url || !optional(value.linkKind)) return invalid();
    return { ...base, type, url: value.url, linkKind: value.linkKind };
  }
  if (type === 'note') {
    if (!string(value.note) || !value.note.trim()) return invalid();
    return { ...base, type, note: value.note };
  }
  if (type !== 'image' && type !== 'document') return invalid();
  if (!id(value.fileId) || !string(value.fileName) || !string(value.fileType) ||
      (value.fileType && !ACCEPTED_TYPES.includes(value.fileType)) ||
      typeof value.fileSize !== 'number' || !Number.isSafeInteger(value.fileSize) ||
      value.fileSize < 0 || value.fileSize > MAX_FILE_BYTES) return invalid();
  return { ...base, type, fileId: value.fileId, fileName: value.fileName, fileType: value.fileType, fileSize: value.fileSize };
}

function checkedProject(value: unknown, projects: Set<string>, claims: Set<string>, evidence: Set<string>): Project {
  if (!object(value) || !unique(projects, value.id) || !string(value.name) ||
      !string(value.tagline) || !string(value.role) || !string(value.timeframe) ||
      !safeUrl(value.repoUrl) || !safeUrl(value.demoUrl) ||
      !date(value.createdAt) || !date(value.updatedAt) || !Array.isArray(value.claims) ||
      !(value.isDemo === undefined || typeof value.isDemo === 'boolean')) return invalid();
  const validClaims: Claim[] = value.claims.map((claim: unknown): Claim => {
    if (!object(claim) || !unique(claims, claim.id) || !string(claim.kind) ||
        !string(claim.text) || !date(claim.createdAt) || !Array.isArray(claim.evidence)) return invalid();
    return { id: claim.id, kind: claim.kind, text: claim.text, createdAt: claim.createdAt,
      evidence: claim.evidence.map((item: unknown) => checkedEvidence(item, evidence)) };
  });
  return {
    id: value.id, name: value.name, tagline: value.tagline, role: value.role, timeframe: value.timeframe,
    repoUrl: value.repoUrl, demoUrl: value.demoUrl, createdAt: value.createdAt, updatedAt: value.updatedAt,
    claims: validClaims, isDemo: value.isDemo,
  };
}

function decodeFile(value: unknown, usedFiles: Set<string>): StoredFile {
  if (!object(value) || !unique(usedFiles, value.id) || !string(value.name) || !string(value.type) ||
      (value.type && !ACCEPTED_TYPES.includes(value.type)) || typeof value.size !== 'number' ||
      !Number.isSafeInteger(value.size) || value.size < 0 || value.size > MAX_FILE_BYTES ||
      !string(value.dataUrl)) return invalid();
  // FileReader produces data:<MIME>;base64,<bytes>. Decode those bytes directly;
  // never fetch a URL supplied by a backup (even a same-origin URL).
  const match = /^data:([a-zA-Z0-9.+/-]*);base64,([a-zA-Z0-9+/]*={0,2})$/.exec(value.dataUrl);
  if (!match || match[2] === undefined || match[2].length > Math.ceil(MAX_FILE_BYTES / 3) * 4 ||
      (match[1] !== value.type && !(value.type === '' && match[1] === 'application/octet-stream'))) return invalid();
  let binary: string;
  try { binary = atob(match[2]); } catch { return invalid(); }
  if (binary.length !== value.size) return invalid();
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return { id: value.id, name: value.name, type: value.type, size: binary.length, blob: new Blob([bytes], { type: value.type }) };
}

export async function importBackup(text: string): Promise<{ restored: number }> {
  if (text.length > MAX_BACKUP_BYTES) throw new Error('Backup exceeds the 64 MB import limit.');
  let data: unknown;
  try { data = JSON.parse(text); }
  catch { throw new Error('That file is not valid JSON, so it is not a ProofPack backup.'); }
  if (!object(data) || data.format !== 'proofpack-backup' || data.version !== 1 ||
      !Array.isArray(data.projects) || !Array.isArray(data.files)) return invalid();

  const projectIds = new Set<string>(), claimIds = new Set<string>(), evidenceIds = new Set<string>(), usedFiles = new Set<string>();
  const projects = data.projects.map((p: unknown) => checkedProject(p, projectIds, claimIds, evidenceIds));
  const files = data.files.map((f: unknown) => decodeFile(f, usedFiles));
  const fileMap = new Map<string, StoredFile>(files.map((f) => [f.id, f]));
  // Each import makes a separate copy. A collision must never overwrite a project or
  // silently replace bytes referenced by an existing evidence item on this device.
  const importedFileIds = new Map<string, string>();
  const freshFileId = (oldId: string): string => {
    let fresh = importedFileIds.get(oldId);
    if (!fresh) { fresh = newId('file'); importedFileIds.set(oldId, fresh); }
    return fresh;
  };
  for (const p of projects) {
    p.id = newId('prj');
    for (const c of p.claims) {
      c.id = newId('clm');
      for (const e of c.evidence) {
        e.id = newId('ev');
        if (e.fileId) {
          const stored = fileMap.get(e.fileId);
          if (!stored || stored.size !== e.fileSize || stored.type !== e.fileType || stored.name !== e.fileName) return invalid();
          e.fileId = freshFileId(e.fileId);
        }
      }
    }
  }
  const copiedFiles = files.map((f) => ({ ...f, id: freshFileId(f.id) }));
  await writeImportedBackup(projects, copiedFiles);
  return { restored: projects.length };
}
