'use client';

import { useRef, useState } from 'react';
import { ACCEPTED_TYPES, LINK_KINDS, MAX_FILE_BYTES, formatBytes, validUrl } from '../lib/model';
import type { EvidenceType } from '../lib/types';

export interface EvidencePayload {
  type: EvidenceType;
  title: string;
  url?: string;
  linkKind?: string;
  note?: string;
  file?: File;
}
import { Modal } from './ui';

const TYPES: { id: EvidenceType; label: string; hint: string }[] = [
  { id: 'image', label: 'Screenshot', hint: 'PNG, JPG, WebP or GIF' },
  { id: 'document', label: 'File', hint: 'PDF, text, JSON, CSV, ZIP' },
  { id: 'link', label: 'Link', hint: 'Repo, demo, test report' },
  { id: 'note', label: 'Note', hint: 'What you did and checked' },
];

export default function EvidenceDialog({ onClose, onAdd }: { onClose: () => void; onAdd: (payload: EvidencePayload) => Promise<void> }) {
  const [type, setType] = useState<EvidenceType>('image');
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [linkKind, setLinkKind] = useState('Repository');
  const [note, setNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  function pickFile(f: File | null | undefined): void {
    if (!f) return;
    if (f.size > MAX_FILE_BYTES) {
      setError(`${f.name} is ${formatBytes(f.size)}. The limit is ${formatBytes(MAX_FILE_BYTES)} per file, so the pack stays portable.`);
      setFile(null);
      return;
    }
    if (f.type && !ACCEPTED_TYPES.includes(f.type)) {
      setError(`${f.name} is ${f.type || 'an unknown type'}. Accepted: PNG, JPG, WebP, GIF, PDF, TXT, MD, JSON, CSV, ZIP.`);
      setFile(null);
      return;
    }
    setError('');
    setFile(f);
    if (!title) setTitle(f.name);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    if (type === 'link') {
      if (!url.trim() || !validUrl(url.trim())) { setError('Enter a full URL starting with https://'); return; }
    } else if (type === 'note') {
      if (!note.trim()) { setError('Write the note first.'); return; }
    } else if (!file) {
      setError('Choose a file to attach.');
      return;
    }
    setBusy(true);
    try {
      await onAdd({
        type,
        title: title.trim() || (file ? file.name : ''),
        url: type === 'link' ? url.trim() : undefined,
        linkKind: type === 'link' ? linkKind : undefined,
        note: type === 'note' ? note.trim() : undefined,
        file: (type === 'image' || type === 'document') && file ? file : undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not attach that evidence.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Attach evidence"
      subtitle="Stored in this browser. Nothing is uploaded."
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" form="evidence-form" className="btn btn-primary" disabled={busy}>{busy ? 'Attaching…' : 'Attach evidence'}</button>
        </>
      }
    >
      <form id="evidence-form" onSubmit={submit} noValidate>
        <fieldset style={{ border: 0, padding: 0, margin: '0 0 16px' }}>
          <legend className="small" style={{ fontWeight: 600, marginBottom: 8 }}>Kind of evidence</legend>
          <div className="btn-row" role="radiogroup" aria-label="Kind of evidence">
            {TYPES.map((t) => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={type === t.id}
                className={`btn btn-sm ${type === t.id ? 'btn-accent' : ''}`}
                onClick={() => { setType(t.id); setError(''); }}
                title={t.hint}
              >
                {t.label}
              </button>
            ))}
          </div>
        </fieldset>

        {type === 'image' || type === 'document' ? (
          <div className="field">
            <label htmlFor="ev-file">File</label>
            <div
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); pickFile(e.dataTransfer.files?.[0]); }}
              style={{
                border: `1px dashed ${dragging ? '#1d5c43' : '#b9b5a3'}`,
                background: dragging ? '#e6efe8' : '#fff',
                borderRadius: 3,
                padding: '18px 16px',
                textAlign: 'center',
              }}
            >
              <p className="small" style={{ margin: '0 0 10px' }}>
                {file ? `${file.name} — ${formatBytes(file.size)}` : 'Drop a file here, or choose one. Max 8 MB.'}
              </p>
              <button type="button" className="btn btn-sm" onClick={() => inputRef.current && inputRef.current.click()}>Choose file</button>
              <input
                ref={inputRef}
                id="ev-file"
                type="file"
                accept={type === 'image' ? 'image/png,image/jpeg,image/webp,image/gif' : '.pdf,.txt,.md,.json,.csv,.zip,text/plain,application/pdf,application/json,text/csv,application/zip'}
                onChange={(e) => pickFile(e.target.files?.[0])}
                hidden
              />
            </div>
          </div>
        ) : null}

        {type === 'link' ? (
          <>
            <div className="field">
              <label htmlFor="ev-url">URL</label>
              <input id="ev-url" className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/you/project" autoComplete="off" />
              <span className="hint">Format is checked here. The link is never opened or verified by ProofPack.</span>
            </div>
            <div className="field">
              <label htmlFor="ev-kind">What is it?</label>
              <select id="ev-kind" className="select" value={linkKind} onChange={(e) => setLinkKind(e.target.value)}>
                {LINK_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </div>
          </>
        ) : null}

        {type === 'note' ? (
          <div className="field">
            <label htmlFor="ev-note">Note</label>
            <textarea id="ev-note" className="textarea" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What you did, and how you checked it." />
            <span className="hint">A note alone is the weakest evidence. Pair it with a capture or a file.</span>
          </div>
        ) : null}

        <div className="field">
          <label htmlFor="ev-title">Label <span className="muted" style={{ fontWeight: 400 }}>(optional)</span></label>
          <input id="ev-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Startup timing panel" autoComplete="off" />
        </div>

        {error ? <p className="err" role="alert" style={{ margin: 0 }}>{error}</p> : null}
      </form>
    </Modal>
  );
}
