'use client';

import { Logo } from './ui';

export default function Privacy({ go }: { go: (hash: string) => void }) {
  return (
    <div className="wrap narrow stack">
      <div>
        <p className="eyebrow">Privacy</p>
        <h1>Your evidence never leaves this browser</h1>
        <p className="lede" style={{ marginTop: 14 }}>
          ProofPack has no backend, no account system and no analytics. There is nowhere for your files to go, and that
          is a property of the build, not a promise in a policy.
        </p>
      </div>

      <div className="card stack">
        <h2 style={{ fontSize: 19 }}>What actually happens</h2>
        <ul style={{ margin: 0, paddingLeft: 20, color: 'var(--ink-2)', fontSize: 14.5, lineHeight: 1.7 }}>
          <li>Projects, claims and attached files are written to this browser&apos;s IndexedDB, on this device.</li>
          <li>Nothing is uploaded. There is no API key, no database and no third-party script in the page.</li>
          <li>The page ships a Content-Security-Policy that limits network connections to its own origin, so the browser itself refuses to send your data anywhere else.</li>
          <li>Clearing site data deletes everything. Export a backup first if you want it back.</li>
          <li>Opening a project link on another device shows an empty store, because the data was never on a server.</li>
        </ul>
      </div>

      <div className="card stack">
        <h2 style={{ fontSize: 19 }}>What ProofPack does not verify</h2>
        <p className="small">
          An evidence pack is a structured record, not an attestation. ProofPack cannot tell whether a screenshot is
          genuine, whether a link resolves, or whether a claim is true. It checks link format, hashes files at export so
          a reader can confirm the bytes match the report, and marks each item as checked or unchecked by you. Anything
          beyond that would be invented confidence.
        </p>
      </div>

      <div className="card stack">
        <h2 style={{ fontSize: 19 }}>Reading someone else&apos;s pack</h2>
        <p className="small">
          Open the ZIP, read <span className="mono">report.md</span> first, then check the hashes in{' '}
          <span className="mono">manifest.json</span> against the files in <span className="mono">evidence/</span>. Every
          claim carries its own status, so a missing-proof claim is visible rather than buried.
        </p>
      </div>

      <div className="row">
        <button type="button" className="btn btn-primary" onClick={() => go('#/')}>Back to projects</button>
        <span className="mono muted"><Logo size={14} /> ProofPack 1.0</span>
      </div>
    </div>
  );
}
