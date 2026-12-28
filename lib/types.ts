export type EvidenceType = 'image' | 'document' | 'link' | 'note';
export type ClaimLevel = 'missing' | 'thin' | 'proven';

export interface Evidence {
  id: string;
  type: EvidenceType;
  title?: string;
  url?: string;
  linkKind?: string;
  note?: string;
  fileId?: string;
  fileName?: string;
  fileType?: string;
  fileSize?: number;
  addedAt: string;
  verifiedAt: string | null;
}

export interface Claim {
  id: string;
  kind: string;
  text: string;
  createdAt: string;
  evidence: Evidence[];
}

export interface Project {
  id: string;
  name: string;
  tagline: string;
  role: string;
  timeframe: string;
  repoUrl: string;
  demoUrl: string;
  createdAt: string;
  updatedAt: string;
  claims: Claim[];
  isDemo?: boolean;
}

export interface ClaimAudit {
  level: ClaimLevel;
  gaps: string[];
  count: number;
}

export interface Gap {
  claimId: string;
  claimText: string;
  gap: string;
}

export interface ProjectAudit {
  total: number;
  counts: Record<ClaimLevel, number>;
  readiness: number;
  gaps: Gap[];
  rows: { claim: Claim; audit: ClaimAudit }[];
}

export interface StoredFile {
  id: string;
  blob: Blob;
  name: string;
  type: string;
  size: number;
}

export interface BackupFile {
  id: string;
  name: string;
  type: string;
  size: number;
  dataUrl: string;
}

export interface BackupData {
  format: 'proofpack-backup';
  version: number;
  exportedAt: string;
  projects: Project[];
  files: BackupFile[];
}

export interface ToastItem {
  id: string;
  message: string;
  kind: 'ok' | 'error';
}
