'use client';

import { useMemo, useState } from 'react';
import { CLAIM_KINDS, STATUS_META, auditProject, formatBytes, formatDate, newId, validUrl } from '../lib/model';
import { deleteFile, putFile } from '../lib/db';
import { buildMarkdown, buildZip, downloadBlob, exportBaseName } from '../lib/exporters';
import { Badge, ConfirmDialog, Meter, Modal } from './ui';
import EvidenceDialog from './EvidenceDialog';
import type { EvidencePayload } from './EvidenceDialog';
import type { Claim, ClaimAudit, EvidenceType, Project } from '../lib/types';

const TYPE_LABEL: Record<EvidenceType, string> = { image: 'Screenshot', document: 'File', link: 'Link', note: 'Note' };

type EditKey = 'name' | 'tagline' | 'role' | 'timeframe' | 'repoUrl' | 'demoUrl';

interface EditProjectDialogProps {
  project: Project;
  onClose: () => void;
  onSave: (project: Project) => Promise<unknown>;
}

function EditProjectDialog({ project, onClose, onSave }: EditProjectDialogProps) {
  const [form, setForm] = useState({
    name: project.name || '', tagline: project.tagline || '', role: project.role || '',
    timeframe: project.timeframe || '', repoUrl: project.repoUrl || '', demoUrl: project.demoUrl || '',
  });
  const [errors, setErrors] = useState<Partial<Record<EditKey, string>>>({});
  const set = (k: EditKey) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next: Partial<Record<EditKey, string>> = {};
    if (!form.name.trim()) next.name = 'A project needs a name.';
    if (!validUrl(form.repoUrl)) next.repoUrl = 'Use a full URL starting with https://';
    if (!validUrl(form.demoUrl)) next.demoUrl = 'Use a full URL starting with https://';
    setErrors(next);
    if (Object.keys(next).length) return;
    await onSave({ ...project, ...form, name: form.name.trim() });
    onClose();
  }

  return (
    <Modal
      title="Edit project"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" form="edit-project" className="btn btn-primary">Save changes</button>
        </>
      }
    >
      <form id="edit-project" onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="ep-name">Project name</label>
          <input id="ep-name" className="input" value={form.name} onChange={set('name')} aria-invalid={Boolean(errors.name)} />
          {errors.name ? <span className="err">{errors.name}</span> : null}
        </div>
        <div className="field">
          <label htmlFor="ep-tagline">One-line description</label>
          <input id="ep-tagline" className="input" value={form.tagline} onChange={set('tagline')} />
        </div>
        <div className="two-col">
          <div className="field">
            <label htmlFor="ep-role">Your role</label>
            <input id="ep-role" className="input" value={form.role} onChange={set('role')} />
          </div>
          <div className="field">
            <label htmlFor="ep-timeframe">Timeframe</label>
            <input id="ep-timeframe" className="input" value={form.timeframe} onChange={set('timeframe')} />
          </div>
        </div>
        <div className="two-col">
          <div className="field">
            <label htmlFor="ep-repo">Repository URL</label>
            <input id="ep-repo" className="input" value={form.repoUrl} onChange={set('repoUrl')} aria-invalid={Boolean(errors.repoUrl)} />
            {errors.repoUrl ? <span className="err">{errors.repoUrl}</span> : null}
          </div>
          <div className="field">
            <label htmlFor="ep-demo">Live demo URL</label>
            <input id="ep-demo" className="input" value={form.demoUrl} onChange={set('demoUrl')} aria-invalid={Boolean(errors.demoUrl)} />
            {errors.demoUrl ? <span className="err">{errors.demoUrl}</span> : null}
          </div>
        </div>
      </form>
    </Modal>
  );
}

interface ClaimCardProps {
  claim: Claim;
  audit: ClaimAudit;
  onAddEvidence: (claimId: string) => void;
  onRemoveEvidence: (claimId: string, evidenceId: string) => void | Promise<void>;
  onCheck: (claimId: string) => void | Promise<void>;
  onDelete: (claim: Claim) => void;
  onEdit: (claim: Claim) => void;
}

function ClaimCard({ claim, audit, onAddEvidence, onRemoveEvidence, onCheck, onDelete, onEdit }: ClaimCardProps) {
  const meta = STATUS_META[audit.level];
  return (
    <article className="claim" aria-label={`Claim: ${claim.text.slice(0, 60)}`}>
      <div className="claim-head">
        <div>
          <div className="row" style={{ gap: 8, marginBottom: 8 }}>
            <Badge tone="neutral">{claim.kind || 'Other'}</Badge>
            <Badge tone={meta.tone}>{meta.label}</Badge>
          </div>
          <p className="claim-text">{claim.text}</p>
        </div>
      </div>

      {(claim.evidence || []).length > 0 ? (
        <div className="ev-list">
          {claim.evidence.map((e) => (
            <span key={e.id} className={`ev ${e.verifiedAt ? '' : 'unchecked'}`} title={e.verifiedAt ? `You checked this ${formatDate(e.verifiedAt)}` : 'Not yet checked by you'}>
              <span className="dot" aria-hidden="true" />
              <span className="mono" style={{ color: 'var(--ink-3)' }}>{TYPE_LABEL[e.type] || e.type}</span>
              {e.type === 'link' ? (
                <a href={e.url} target="_blank" rel="noopener noreferrer nofollow">{e.title || e.linkKind || e.url}</a>
              ) : e.type === 'note' ? (
                <span className="truncate" style={{ maxWidth: 260 }}>{e.note}</span>
              ) : (
                <span className="truncate" style={{ maxWidth: 220 }}>{e.fileName} <span className="muted">({formatBytes(e.fileSize)})</span></span>
              )}
              <button type="button" className="btn-ghost btn-sm" style={{ padding: '0 4px', minHeight: 20 }} onClick={() => onRemoveEvidence(claim.id, e.id)} aria-label={`Remove evidence ${e.title || e.fileName || e.type}`}>×</button>
            </span>
          ))}
        </div>
      ) : (
        <p className="small muted" style={{ margin: '12px 0 0' }}>No evidence attached yet.</p>
      )}

      {audit.gaps.length > 0 ? (
        <ul className="gaps">
          {audit.gaps.map((g, i) => <li key={i}><span aria-hidden="true">▸</span><span>{g}</span></li>)}
        </ul>
      ) : null}

      <div className="btn-row" style={{ marginTop: 14 }}>
        <button type="button" className="btn btn-sm" onClick={() => onAddEvidence(claim.id)}>Attach evidence</button>
        {(claim.evidence || []).some((e) => !e.verifiedAt) ? (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => onCheck(claim.id)}>Mark all checked</button>
        ) : null}
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => onEdit(claim)}>Edit claim</button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => onDelete(claim)} style={{ marginLeft: 'auto' }}>Delete</button>
      </div>
    </article>
  );
}

interface ProjectViewProps {
  project: Project;
  onSave: (project: Project) => Promise<unknown>;
  onDelete: (project: Project) => Promise<void>;
  go: (hash: string) => void;
  toast: (message: string, kind?: 'ok' | 'error') => void;
}

export default function ProjectView({ project, onSave, onDelete, go, toast }: ProjectViewProps) {
  const [claimText, setClaimText] = useState('');
  const [claimKind, setClaimKind] = useState('Feature');
  const [claimError, setClaimError] = useState('');
  const [evidenceFor, setEvidenceFor] = useState<string | null>(null);
  const [editingClaim, setEditingClaim] = useState<Claim | null>(null);
  const [editingProject, setEditingProject] = useState(false);
  const [confirmProject, setConfirmProject] = useState(false);
  const [confirmClaim, setConfirmClaim] = useState<Claim | null>(null);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState('');

  const audit = useMemo(() => auditProject(project), [project]);
  const previewText = useMemo(() => (preview ? buildMarkdown(project, audit).markdown : ''), [preview, project, audit]);

  async function mutate(updater: (project: Project) => Project): Promise<void> {
    const next = updater(structuredClone(project));
    await onSave(next);
  }

  async function addClaim(e: React.FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    if (!claimText.trim()) { setClaimError('Write the claim first, in one sentence.'); return; }
    await mutate((p) => {
      p.claims.push({ id: newId('clm'), kind: claimKind, text: claimText.trim(), createdAt: new Date().toISOString(), evidence: [] });
      return p;
    });
    setClaimText('');
    setClaimError('');
    toast('Claim added. Attach the proof next.');
  }

  async function addEvidence(claimId: string, payload: EvidencePayload): Promise<void> {
    let fileFields: Partial<Pick<Claim['evidence'][number], 'fileId' | 'fileName' | 'fileType' | 'fileSize'>> = {};
    if (payload.file) {
      const fileId = newId('file');
      try {
        await putFile({ id: fileId, blob: payload.file, name: payload.file.name, type: payload.file.type, size: payload.file.size });
      } catch (err) {
        const quota = err instanceof Error && err.name === 'QuotaExceededError';
        throw new Error(quota ? 'This browser is out of storage for that file. Delete an old project or export a backup and clear space.' : (err instanceof Error ? err.message : 'Could not store that file.'));
      }
      fileFields = { fileId, fileName: payload.file.name, fileType: payload.file.type, fileSize: payload.file.size };
    }
    await mutate((p) => {
      const claim = p.claims.find((c) => c.id === claimId);
      if (!claim) return p;
      claim.evidence.push({
        id: newId('ev'), type: payload.type, title: payload.title, url: payload.url, linkKind: payload.linkKind,
        note: payload.note, addedAt: new Date().toISOString(), verifiedAt: null, ...fileFields,
      });
      return p;
    });
    setEvidenceFor(null);
    toast('Evidence attached to the claim.');
  }

  async function removeEvidence(claimId: string, evidenceId: string): Promise<void> {
    const claim = project.claims.find((c) => c.id === claimId);
    const ev = claim?.evidence.find((x) => x.id === evidenceId);
    if (ev && ev.fileId) await deleteFile(ev.fileId);
    await mutate((p) => {
      const c = p.claims.find((x) => x.id === claimId);
      if (!c) return p;
      c.evidence = c.evidence.filter((x) => x.id !== evidenceId);
      return p;
    });
    toast('Evidence removed.');
  }

  async function markChecked(claimId: string): Promise<void> {
    await mutate((p) => {
      const c = p.claims.find((x) => x.id === claimId);
      if (!c) return p;
      c.evidence = c.evidence.map((e) => (e.verifiedAt ? e : { ...e, verifiedAt: new Date().toISOString() }));
      return p;
    });
    toast('Marked as checked by you. That is your own check, not an external verification.');
  }

  async function saveClaimEdit(e: React.FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    if (!editingClaim || !editingClaim.text.trim()) return;
    await mutate((p) => {
      const c = p.claims.find((x) => x.id === editingClaim.id);
      if (!c) return p;
      c.text = editingClaim.text.trim();
      c.kind = editingClaim.kind;
      return p;
    });
    setEditingClaim(null);
    toast('Claim updated.');
  }

  async function exportMarkdown() {
    try {
      setBusy('md');
      const { markdown } = buildMarkdown(project, audit);
      downloadBlob(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }), `${exportBaseName(project)}.md`);
      toast('Markdown report downloaded.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setBusy('');
    }
  }

  async function exportZip() {
    try {
      setBusy('zip');
      const blob = await buildZip(project);
      downloadBlob(blob, `${exportBaseName(project)}.zip`);
      toast('ZIP evidence pack downloaded.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'ZIP export failed.', 'error');
    } finally {
      setBusy('');
    }
  }

  const tone = audit.readiness >= 70 ? '' : audit.readiness >= 35 ? 'warn' : 'bad';

  return (
    <div className="wrap stack-lg">
      <div className="spread">
        <a className="backlink" href="#/" onClick={(e) => { e.preventDefault(); go('#/'); }}>← All projects</a>
        <div className="row">
          <button type="button" className="btn btn-sm" onClick={() => setEditingProject(true)}>Edit details</button>
          <button type="button" className="btn btn-sm btn-danger" onClick={() => setConfirmProject(true)}>Delete project</button>
        </div>
      </div>

      <header>
        <p className="eyebrow">
          {[project.role, project.timeframe].filter(Boolean).join(' · ') || 'Project'}
        </p>
        <h1>{project.name || 'Untitled project'}</h1>
        {project.tagline ? <p className="lede" style={{ marginTop: 12 }}>{project.tagline}</p> : null}
        <div className="btn-row" style={{ marginTop: 14 }}>
          {project.repoUrl ? <a className="btn btn-sm" href={project.repoUrl} target="_blank" rel="noopener noreferrer">Repository ↗</a> : null}
          {project.demoUrl ? <a className="btn btn-sm" href={project.demoUrl} target="_blank" rel="noopener noreferrer">Live demo ↗</a> : null}
          {project.isDemo ? <Badge tone="neutral">Fictional demo data</Badge> : null}
        </div>
      </header>

      <section className="card" aria-labelledby="readiness-title">
        <div className="readiness">
          <div>
            <div className="big-num">{audit.readiness}<small>/100</small></div>
            <div className="mono muted small" id="readiness-title">readiness</div>
          </div>
          <div>
            <Meter value={audit.readiness} tone={tone} />
            <div className="counts" style={{ marginTop: 10 }}>
              <span><i className="swatch ok" aria-hidden="true" />{audit.counts.proven} proven</span>
              <span><i className="swatch warn" aria-hidden="true" />{audit.counts.thin} thin</span>
              <span><i className="swatch bad" aria-hidden="true" />{audit.counts.missing} missing</span>
              <span className="muted">{audit.total} claim{audit.total === 1 ? '' : 's'}</span>
            </div>
            <p className="small muted" style={{ margin: '10px 0 0' }}>
              Proven claims count fully, thin claims count half, missing claims count zero.
            </p>
          </div>
        </div>
        <hr className="rule" style={{ margin: '18px 0' }} />
        <div className="btn-row">
          <button type="button" className="btn btn-primary" onClick={exportZip} disabled={busy !== ''}>{busy === 'zip' ? 'Building ZIP…' : 'Export ZIP pack'}</button>
          <button type="button" className="btn" onClick={exportMarkdown} disabled={busy !== ''}>{busy === 'md' ? 'Writing report…' : 'Export Markdown'}</button>
          <button type="button" className="btn btn-ghost" onClick={() => setPreview((v) => !v)} aria-expanded={preview}>{preview ? 'Hide report' : 'Preview report'}</button>
        </div>
        {preview ? (
          <div style={{ marginTop: 16 }}>
            <p className="small muted" style={{ marginBottom: 8 }}>Exactly what the .md file will contain. Hashes are added at ZIP export.</p>
            <pre className="report" tabIndex={0} aria-label="Markdown report preview">{previewText}</pre>
          </div>
        ) : null}
      </section>

      {audit.gaps.length > 0 ? (
        <section className="card" aria-labelledby="gaps-title">
          <div className="panel-head">
            <h2 id="gaps-title" style={{ fontSize: 18 }}>Missing proof</h2>
            <span className="mono muted">{audit.gaps.length} open</span>
          </div>
          <ul className="gaps" style={{ margin: 0 }}>
            {audit.gaps.map((g, i) => (
              <li key={i}><span aria-hidden="true">▸</span><span><strong>{g.claimText.slice(0, 70)}{g.claimText.length > 70 ? '…' : ''}</strong> — {g.gap}</span></li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="claims-title" className="stack">
        <div className="panel-head">
          <h2 id="claims-title">Claims</h2>
          <span className="mono muted">{audit.total} recorded</span>
        </div>

        {audit.total === 0 ? (
          <div className="empty">
            <h3>No claims yet</h3>
            <p>A claim is one sentence you would say about this project in an interview. Add the first one below, then attach the evidence for it.</p>
          </div>
        ) : (
          audit.rows.map(({ claim, audit: a }) => (
            <ClaimCard
              key={claim.id}
              claim={claim}
              audit={a}
              onAddEvidence={(id) => setEvidenceFor(id)}
              onRemoveEvidence={removeEvidence}
              onCheck={markChecked}
              onDelete={(c) => setConfirmClaim(c)}
              onEdit={(c) => setEditingClaim({ ...c })}
            />
          ))
        )}

        <form className="card" onSubmit={addClaim}>
          <div className="field">
            <label htmlFor="claim-text">Add a claim</label>
            <textarea
              id="claim-text"
              className="textarea"
              value={claimText}
              onChange={(e) => { setClaimText(e.target.value); setClaimError(''); }}
              placeholder="Built X so that Y, which cut Z by 40%."
              aria-invalid={Boolean(claimError)}
            />
            {claimError ? <span className="err">{claimError}</span> : <span className="hint">One claim per box. Numbers are fine; they will be flagged until a test report backs them.</span>}
          </div>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div className="field" style={{ marginBottom: 0, minWidth: 180 }}>
              <label htmlFor="claim-kind">Type</label>
              <select id="claim-kind" className="select" value={claimKind} onChange={(e) => setClaimKind(e.target.value)}>
                {CLAIM_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </div>
            <button type="submit" className="btn btn-accent" style={{ marginBottom: 0 }}>Add claim</button>
          </div>
        </form>
      </section>

      {evidenceFor ? <EvidenceDialog onClose={() => setEvidenceFor(null)} onAdd={(payload) => addEvidence(evidenceFor, payload)} /> : null}

      {editingClaim ? (
        <Modal
          title="Edit claim"
          onClose={() => setEditingClaim(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setEditingClaim(null)}>Cancel</button>
              <button type="submit" form="edit-claim" className="btn btn-primary">Save claim</button>
            </>
          }
        >
          <form id="edit-claim" onSubmit={saveClaimEdit}>
            <div className="field">
              <label htmlFor="ec-text">Claim</label>
              <textarea id="ec-text" className="textarea" value={editingClaim.text} onChange={(e) => setEditingClaim({ ...editingClaim, text: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="ec-kind">Type</label>
              <select id="ec-kind" className="select" value={editingClaim.kind} onChange={(e) => setEditingClaim({ ...editingClaim, kind: e.target.value })}>
                {CLAIM_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </div>
          </form>
        </Modal>
      ) : null}

      {editingProject ? <EditProjectDialog project={project} onClose={() => setEditingProject(false)} onSave={onSave} /> : null}

      {confirmClaim ? (
        <ConfirmDialog
          title="Delete this claim?"
          body={`"${confirmClaim.text}" and its evidence will be removed from this device.`}
          onClose={() => setConfirmClaim(null)}
          onConfirm={async () => {
            for (const e of confirmClaim.evidence || []) if (e.fileId) await deleteFile(e.fileId);
            await mutate((p) => ({ ...p, claims: p.claims.filter((c) => c.id !== confirmClaim.id) }));
            setConfirmClaim(null);
            toast('Claim deleted.');
          }}
        />
      ) : null}

      {confirmProject ? (
        <ConfirmDialog
          title={`Delete ${project.name || 'this project'}?`}
          body="The project, its claims and every attached file are removed from this browser. This cannot be undone unless you exported a backup."
          confirmLabel="Delete project"
          onClose={() => setConfirmProject(false)}
          onConfirm={async () => { await onDelete(project); setConfirmProject(false); }}
        />
      ) : null}
    </div>
  );
}
