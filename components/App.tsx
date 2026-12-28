'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { listProjects, putProject, deleteProject, putFile, deleteFile, openDB } from '../lib/db';
import { emptyProject, newId } from '../lib/model';
import type { Claim, Evidence, Project, ToastItem } from '../lib/types';
import { Logo, Toasts } from './ui';
import Dashboard from './Dashboard';
import ProjectView from './ProjectView';
import Privacy from './Privacy';

type Route = { name: 'home' } | { name: 'project'; id: string } | { name: 'privacy' };

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function parseHash(): Route {
  const raw = window.location.hash.replace(/^#\/?/, '');
  if (raw.startsWith('p/')) return { name: 'project', id: raw.slice(2) };
  if (raw === 'privacy') return { name: 'privacy' };
  return { name: 'home' };
}

function sampleCapture(): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = 900;
  c.height = 500;
  const g = c.getContext('2d');
  if (!g) throw new Error('This browser could not create a canvas for the demo capture.');
  g.fillStyle = '#f5f3ec';
  g.fillRect(0, 0, 900, 500);
  g.fillStyle = '#16170f';
  g.fillRect(0, 0, 900, 56);
  g.fillStyle = '#8fd9b3';
  g.font = 'bold 17px system-ui, sans-serif';
  g.fillText('SAMPLE CAPTURE', 24, 36);
  g.fillStyle = '#f5f3ec';
  g.font = '15px system-ui, sans-serif';
  g.fillText('demo evidence, not a real screenshot', 190, 36);
  g.fillStyle = '#d9d5c6';
  g.fillRect(24, 96, 852, 1);
  g.fillStyle = '#16170f';
  g.font = '600 26px Georgia, serif';
  g.fillText('Lantern — release checklist', 24, 150);
  g.fillStyle = '#46483c';
  g.font = '16px system-ui, sans-serif';
  ['▸ 4 checks passed', '▸ 0 checks failed', '▸ cold start 412ms (was 664ms)', '▸ offline reload OK'].forEach((line, i) => {
    g.fillText(line, 24, 200 + i * 34);
  });
  g.strokeStyle = '#b9b5a3';
  g.strokeRect(24, 356, 852, 110);
  g.fillStyle = '#74766a';
  g.font = '14px ui-monospace, monospace';
  g.fillText('Replace this sample with a real capture from your own project.', 40, 418);
  return new Promise<Blob>((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not generate the demo capture.'))), 'image/png')
  );
}

export default function App() {
  const [route, setRoute] = useState<Route>({ name: 'home' });
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const toastTimers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const toast = useCallback((message: string, kind: 'ok' | 'error' = 'ok') => {
    const id = newId('t');
    setToasts((prev) => [...prev.slice(-2), { id, message, kind }]);
    const timer = setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3200);
    toastTimers.current.push(timer);
  }, []);

  useEffect(() => () => { toastTimers.current.forEach(clearTimeout); }, []);

  const refresh = useCallback(async (): Promise<Project[]> => {
    const list = await listProjects();
    list.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    setProjects(list);
    return list;
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await openDB();
        if (!cancelled) await refresh();
      } catch (err) {
        if (!cancelled) setFatal(err instanceof Error ? err.message : 'Local storage is unavailable.');
      }
    })();
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    onHash();
    const onPrompt = (e: Event) => {
      const ev = e as InstallPromptEvent;
      ev.preventDefault();
      setInstallEvent(ev);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => {
      cancelled = true;
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('beforeinstallprompt', onPrompt);
    };
  }, [refresh]);

  const go = useCallback((hash: string) => {
    if (window.location.hash === hash) setRoute(parseHash());
    else window.location.hash = hash;
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const saveProject = useCallback(async (project: Project): Promise<Project> => {
    const next = { ...project, updatedAt: new Date().toISOString() };
    await putProject(next);
    await refresh();
    return next;
  }, [refresh]);

  const createProject = useCallback(async (fields: Partial<Project> & { name: string }): Promise<Project> => {
    const p = { ...emptyProject(), ...fields };
    await saveProject(p);
    go(`#/p/${p.id}`);
    toast('Project created.');
    return p;
  }, [go, saveProject, toast]);

  const removeProject = useCallback(async (project: Project) => {
    for (const c of project.claims ?? []) {
      for (const e of c.evidence ?? []) if (e.fileId) {
        await deleteFile(e.fileId);
      }
    }
    await deleteProject(project.id);
    await refresh();
    go('#/');
    toast('Project deleted from this device.');
  }, [go, refresh, toast]);

  const loadDemo = useCallback(async () => {
    const project: Project = {
      ...emptyProject(),
      name: 'Lantern — release checklist',
      tagline: 'Fictional demo project. Everything here is invented to show how a pack is built.',
      role: 'Solo build: product, front end, storage layer',
      timeframe: 'Oct – Dec 2025',
      repoUrl: 'https://example.com/lantern-repo',
      demoUrl: 'https://example.com/lantern-demo',
      isDemo: true,
      claims: [],
    };
    const blob = await sampleCapture();
    const fileId = newId('file');
    await putFile({ id: fileId, blob, name: 'sample-capture.png', type: 'image/png', size: blob.size });
    project.claims = ([
      
      {
        id: newId('clm'),
        kind: 'Performance',
        text: 'Cut cold start from 664ms to 412ms by moving parsing off the main thread.',
        createdAt: new Date().toISOString(),
        evidence: [
          { id: newId('ev'), type: 'image', title: 'Startup timing panel', fileId, fileName: 'sample-capture.png', fileType: 'image/png', fileSize: blob.size, addedAt: new Date().toISOString(), verifiedAt: null },
          { id: newId('ev'), type: 'link', title: 'Commit that moved the parser', url: 'https://example.com/lantern-repo/commit/abc', linkKind: 'Repository', addedAt: new Date().toISOString(), verifiedAt: null },
        ],
      },
      {
        id: newId('clm'),
        kind: 'Feature',
        text: 'Replaced the weekly standup with a shared release checklist a six-person team actually keeps current.',
        createdAt: new Date().toISOString(),
        evidence: [
          { id: newId('ev'), type: 'link', title: 'Live build', url: 'https://example.com/lantern-demo', linkKind: 'Live demo', addedAt: new Date().toISOString(), verifiedAt: null },
        ],
      },
      {
        id: newId('clm'),
        kind: 'Reliability',
        text: 'Survives 1,200 concurrent checklist edits without losing a write.',
        createdAt: new Date().toISOString(),
        evidence: [],
      },
      {
        id: newId('clm'),
        kind: 'Other',
        text: 'Works offline after the first load, so a workshop room with bad wifi still ships.',
        createdAt: new Date().toISOString(),
        evidence: [
          { id: newId('ev'), type: 'note', note: 'Tested by switching the laptop to airplane mode after one visit.', addedAt: new Date().toISOString(), verifiedAt: null },
        ],
      },
    ] as Claim[]);
    await saveProject(project);
    go(`#/p/${project.id}`);
    toast('Demo project loaded. It is invented data, safe to delete.');
  }, [go, saveProject, toast]);

  const install = useCallback(async () => {
    if (!installEvent) return;
    installEvent.prompt();
    const choice = await installEvent.userChoice;
    setInstallEvent(null);
    toast(choice.outcome === 'accepted' ? 'ProofPack installed.' : 'Install dismissed. You can install from the browser menu later.');
  }, [installEvent, toast]);

  const project = route.name === 'project' ? (projects || []).find((p) => p.id === route.id) : null;

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="topbar">
        <div className="wrap topbar-inner">
          <a className="brand" href="#/" onClick={(e) => { e.preventDefault(); go('#/'); }}>
            <Logo size={26} />
            <span className="brand-name">Proof<span>Pack</span></span>
          </a>
          <span className="local-badge" title="ProofPack has no server. Nothing you add leaves this browser.">
            <svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 7V5a4 4 0 018 0v2" fill="none" stroke="currentColor" strokeWidth="1.6"/><rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor"/></svg>
            On this device only
          </span>
          <nav className="nav" aria-label="Main">
            <a href="#/" aria-current={route.name === 'home' ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go('#/'); }}>Projects</a>
            <a href="#/privacy" aria-current={route.name === 'privacy' ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go('#/privacy'); }}>Privacy</a>
            {installEvent ? <button type="button" className="navlink" onClick={install}>Install app</button> : null}
          </nav>
        </div>
      </header>

      <main id="main">
        {fatal ? (
          <div className="wrap narrow">
            <div className="alert" role="alert">
              <strong>ProofPack cannot store anything in this browser</strong>
              {fatal}
            </div>
            <p className="muted small">
              Private browsing, strict cookie blocking and some managed browsers disable IndexedDB. Try a normal window,
              or allow site data for this page.
            </p>
          </div>
        ) : projects === null ? (
          <div className="wrap splash" aria-busy="true" aria-live="polite">
            <div className="splash-mark"><Logo size={44} /></div>
            <p className="mono muted" style={{ margin: 0 }}>Opening your local evidence store…</p>
            <div style={{ width: 220 }}>
              <div className="skeleton" style={{ width: '100%' }} />
            </div>
          </div>
        ) : route.name === 'privacy' ? (
          <Privacy go={go} />
        ) : route.name === 'project' ? (
          project ? (
            <ProjectView project={project} onSave={saveProject} onDelete={removeProject} go={go} toast={toast} />
          ) : (
            <div className="wrap narrow">
              <p className="eyebrow">Not found</p>
              <h1>That project is not on this device</h1>
              <p className="lede" style={{ marginTop: 12 }}>
                ProofPack keeps each project in the browser that created it, so a link to a project only works where it
                was made. It may also have been deleted.
              </p>
              <button type="button" className="btn btn-primary" onClick={() => go('#/')}>Back to projects</button>
            </div>
          )
        ) : (
          <Dashboard projects={projects} onCreate={createProject} onLoadDemo={loadDemo} go={go} toast={toast} refresh={refresh} />
        )}
      </main>

      <footer className="footer">
        <div className="wrap">
          <span>ProofPack 1.0 — local-first evidence packs. No accounts, no servers, no tracking.</span>
          <span className="mono">Files never leave this browser</span>
        </div>
      </footer>

      <Toasts items={toasts} />
    </>
  );
}
