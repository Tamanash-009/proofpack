'use client';

import { useRef, useState } from 'react';
import { auditProject, formatDate, validUrl } from '../lib/model';
import type { Project } from '../lib/types';
import { exportBackup, importBackup, MAX_BACKUP_BYTES } from '../lib/backup';
import { downloadBlob } from '../lib/exporters';
import { Badge, Meter, Modal } from './ui';

type FormKey = 'name' | 'tagline' | 'role' | 'timeframe' | 'repoUrl' | 'demoUrl';
type FormState = Record<FormKey, string>;

interface NewProjectDialogProps {
  onClose: () => void;
  onCreate: (fields: Partial<Project> & { name: string }) => Promise<unknown>;
}

function NewProjectDialog({ onClose, onCreate }: NewProjectDialogProps) {
  const [form, setForm] = useState<FormState>({ name: '', tagline: '', role: '', timeframe: '', repoUrl: '', demoUrl: '' });
  const [errors, setErrors] = useState<Partial<Record<FormKey, string>>>({});
  const [busy, setBusy] = useState(false);

  function set(key: FormKey) {
    return (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next: Partial<Record<FormKey, string>> = {};
    if (!form.name.trim()) next.name = 'Give the project a name.';
    if (!validUrl(form.repoUrl)) next.repoUrl = 'Use a full URL starting with https://';
    if (!validUrl(form.demoUrl)) next.demoUrl = 'Use a full URL starting with https://';
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await onCreate({ ...form, name: form.name.trim(), tagline: form.tagline.trim() });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="New project"
      subtitle="Only the name is required. You can add links and role details later."
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" form="new-project" className="btn btn-primary" disabled={busy}>Create project</button>
        </>
      }
    >
      <form id="new-project" onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="np-name">Project name</label>
          <input id="np-name" className="input" value={form.name} onChange={set('name')} aria-invalid={Boolean(errors.name)} autoComplete="off" />
          {errors.name ? <span className="err">{errors.name}</span> : null}
        </div>
        <div className="field">
          <label htmlFor="np-tagline">One-line description</label>
          <input id="np-tagline" className="input" value={form.tagline} onChange={set('tagline')} placeholder="What it does, for whom" autoComplete="off" />
        </div>
        <div className="two-col">
          <div className="field">
            <label htmlFor="np-role">Your role</label>
            <input id="np-role" className="input" value={form.role} onChange={set('role')} placeholder="Solo build, backend lead…" autoComplete="off" />
          </div>
          <div className="field">
            <label htmlFor="np-timeframe">Timeframe</label>
            <input id="np-timeframe" className="input" value={form.timeframe} onChange={set('timeframe')} placeholder="Oct – Dec 2025" autoComplete="off" />
          </div>
        </div>
        <div className="two-col">
          <div className="field">
            <label htmlFor="np-repo">Repository URL</label>
            <input id="np-repo" className="input" value={form.repoUrl} onChange={set('repoUrl')} placeholder="https://github.com/…" aria-invalid={Boolean(errors.repoUrl)} autoComplete="off" />
            {errors.repoUrl ? <span className="err">{errors.repoUrl}</span> : null}
          </div>
          <div className="field">
            <label htmlFor="np-demo">Live demo URL</label>
            <input id="np-demo" className="input" value={form.demoUrl} onChange={set('demoUrl')} placeholder="https://…" aria-invalid={Boolean(errors.demoUrl)} autoComplete="off" />
            {errors.demoUrl ? <span className="err">{errors.demoUrl}</span> : null}
          </div>
        </div>
      </form>
    </Modal>
  );
}

interface DashboardProps {
  projects: Project[];
  onCreate: (fields: Partial<Project> & { name: string }) => Promise<unknown>;
  onLoadDemo: () => void | Promise<void>;
  go: (hash: string) => void;
  toast: (message: string, kind?: 'ok' | 'error') => void;
  refresh: () => Promise<unknown>;
}

export default function Dashboard({ projects, onCreate, onLoadDemo, go, toast, refresh }: DashboardProps) {
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const totals = projects.reduce<{ claims: number; gaps: number; proven: number }>(
    (acc, p) => {
      const a = auditProject(p);
      acc.claims += a.total;
      acc.gaps += a.gaps.length;
      acc.proven += a.counts.proven;
      return acc;
    },
    { claims: 0, gaps: 0, proven: 0 }
  );

  async function handleBackup() {
    try {
      setBusy(true);
      const data = await exportBackup();
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      downloadBlob(blob, `proofpack-backup-${new Date().toISOString().slice(0, 10)}.json`);
      toast('Backup downloaded. Keep it somewhere you trust.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Backup failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setBusy(true);
      if (file.size > MAX_BACKUP_BYTES) throw new Error('Backup exceeds the 64 MB import limit.');
      const text = await file.text();
      const { restored } = await importBackup(text);
      await refresh();
      toast(`Imported ${restored} project${restored === 1 ? '' : 's'}.`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Import failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wrap stack-lg">
      <section className="hero">
        <div>
          <p className="eyebrow">Evidence packs for real work</p>
          <h1>Claims are cheap.<br />Proof is the product.</h1>
          <p className="lede" style={{ marginTop: 16 }}>
            ProofPack turns a project into a pack you can hand to a recruiter, a hackathon judge or an admissions
            reader: every claim, the evidence behind it, and an honest list of what is still missing.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>New project</button>
            <button type="button" className="btn" onClick={onLoadDemo} disabled={busy}>Load demo project</button>
            <button type="button" className="btn btn-ghost" onClick={() => fileRef.current && fileRef.current.click()} disabled={busy}>Import backup</button>
            <input ref={fileRef} type="file" accept="application/json,.json" onChange={handleImport} hidden aria-label="Import a ProofPack backup" />
          </div>
        </div>
        <aside className="hero-side" aria-label="Your totals">
          <div className="stat-line"><span>Projects</span><strong>{projects.length}</strong></div>
          <div className="stat-line"><span>Claims tracked</span><strong>{totals.claims}</strong></div>
          <div className="stat-line"><span>Proven claims</span><strong>{totals.proven}</strong></div>
          <div className="stat-line"><span>Open gaps</span><strong>{totals.gaps}</strong></div>
          <p className="small muted" style={{ marginTop: 14, marginBottom: 0 }}>
            Nothing here is uploaded. The count is read from this browser only.
          </p>
        </aside>
      </section>

      <hr className="rule" />

      {projects.length === 0 ? (
        <section className="empty" aria-labelledby="empty-title">
          <h3 id="empty-title">No projects yet</h3>
          <p>Start with one project you actually shipped. Add the claims you would make about it, then attach what backs each one.</p>
          <div className="btn-row" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn btn-accent" onClick={() => setCreating(true)}>Create your first project</button>
            <button type="button" className="btn" onClick={onLoadDemo}>See the demo instead</button>
          </div>
          <div className="steps">
            <div className="step"><b>Step 1</b><p>Write the claims: what you built and what changed because of it.</p></div>
            <div className="step"><b>Step 2</b><p>Attach proof per claim: screenshots, files, repository and demo links.</p></div>
            <div className="step"><b>Step 3</b><p>Export a Markdown report and a ZIP of the evidence, gaps included.</p></div>
          </div>
        </section>
      ) : (
        <section aria-labelledby="projects-title">
          <div className="panel-head">
            <h2 id="projects-title">Your projects</h2>
            <span className="mono muted">{projects.length} on this device</span>
          </div>
          <div className="grid">
            {projects.map((p) => {
              const a = auditProject(p);
              const tone = a.readiness >= 70 ? '' : a.readiness >= 35 ? 'warn' : 'bad';
              return (
                <div key={p.id} className="card pcard">
                  <div className="spread" style={{ alignItems: 'flex-start' }}>
                    <h3>{p.name || 'Untitled project'}</h3>
                    {p.isDemo ? <Badge tone="neutral">Demo</Badge> : null}
                  </div>
                  <p className="tagline">{p.tagline || 'No description yet.'}</p>
                  <div>
                    <div className="meter-label"><span>Readiness</span><span>{a.readiness}%</span></div>
                    <div style={{ marginTop: 6 }}><Meter value={a.readiness} tone={tone} /></div>
                  </div>
                  <div className="row small muted">
                    <span>{a.total} claim{a.total === 1 ? '' : 's'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{a.counts.proven} proven</span>
                    <span aria-hidden="true">·</span>
                    <span>{a.gaps.length} gap{a.gaps.length === 1 ? '' : 's'}</span>
                  </div>
                  <div className="pcard-foot">
                    <span className="mono muted">Edited {formatDate(p.updatedAt)}</span>
                    <button type="button" className="btn btn-sm" onClick={() => go(`#/p/${p.id}`)} aria-label={`Open ${p.name || 'project'}`}>Open</button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="card card-flat" aria-labelledby="backup-title">
        <div className="panel-head">
          <h2 id="backup-title" style={{ fontSize: 18 }}>Backup and restore</h2>
        </div>
        <p className="small" style={{ maxWidth: '62ch' }}>
          Browser storage can be cleared by the browser itself. Export a backup before you clear site data or switch
          machines. A backup includes your evidence files. Import restores a separate copy (up to 64 MB), without overwriting existing projects.
        </p>
        <div className="btn-row">
          <button type="button" className="btn btn-sm" onClick={handleBackup} disabled={busy || projects.length === 0}>Export backup</button>
          <button type="button" className="btn btn-sm" onClick={() => fileRef.current && fileRef.current.click()} disabled={busy}>Import backup</button>
        </div>
      </section>

      {creating ? <NewProjectDialog onClose={() => setCreating(false)} onCreate={async (f) => { await onCreate(f); setCreating(false); }} /> : null}
    </div>
  );
}
