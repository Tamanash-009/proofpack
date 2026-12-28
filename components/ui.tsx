'use client';

import { Component, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { ToastItem } from '../lib/types';

export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="ProofPack">
      <rect x="2" y="2" width="28" height="28" rx="5" fill="#16170f" />
      <path d="M9 16.6l4.6 4.6L23.2 11.6" fill="none" stroke="#8fd9b3" strokeWidth="2.6" strokeLinecap="square" />
      <path d="M9 9h6" stroke="#8fd9b3" strokeWidth="2.2" strokeLinecap="square" opacity="0.55" />
    </svg>
  );
}

export function Badge({ tone = 'neutral', children }: { tone?: string; children: ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function Meter({ value, tone = '' }: { value: number; tone?: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(value || 0)));
  return (
    <div className={`meter ${tone}`} role="img" aria-label={`${pct}% ready`}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

export interface ModalProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

export function Modal({ title, subtitle, onClose, children, footer }: ModalProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const node = ref.current;
    const focusables = () =>
      node
        ? (Array.from(node.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')) as HTMLElement[])
        : [];
    const first = focusables()[0];
    if (first) first.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
      if (e.key === 'Tab') {
        const f = focusables();
        if (f.length === 0) return;
        const firstEl = f[0]!;
        const lastEl = f[f.length - 1]!;
        if (e.shiftKey && document.activeElement === firstEl) {
          e.preventDefault();
          lastEl.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          firstEl.focus();
        }
      }
    }
    document.addEventListener('keydown', onKey, true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = prevOverflow;
      if (previous && previous.focus) previous.focus();
    };
  }, [onClose]);

  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title" ref={ref}>
        <div className="spread" style={{ alignItems: 'flex-start' }}>
          <div>
            <h2 id="dlg-title">{title}</h2>
            {subtitle ? <p className="small muted" style={{ margin: '4px 0 0' }}>{subtitle}</p> : null}
          </div>
          <button type="button" className="close-x" onClick={onClose} aria-label="Close dialog">×</button>
        </div>
        <div style={{ marginTop: 18 }}>{children}</div>
        {footer ? <div className="dialog-foot">{footer}</div> : null}
      </div>
    </div>
  );
}

export function ConfirmDialog({ title, body, confirmLabel = 'Delete', onConfirm, onClose }: { title: string; body: string; confirmLabel?: string; onConfirm: () => void | Promise<void>; onClose: () => void }) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-danger" onClick={onConfirm}>{confirmLabel}</button>
        </>
      }
    >
      <p style={{ margin: 0 }}>{body}</p>
    </Modal>
  );
}

export function Toasts({ items }: { items: ToastItem[] }) {
  return (
    <div className="toasts" role="status" aria-live="polite" aria-atomic="false">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.kind === 'error' ? 'err' : ''}`}>{t.message}</div>
      ))}
    </div>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <main className="wrap narrow" style={{ paddingTop: 60 }}>
          <p className="eyebrow">Something broke</p>
          <h1>ProofPack hit an unexpected error</h1>
          <p className="lede" style={{ marginTop: 12 }}>
            Your data is still on this device. Reloading usually clears it. If it keeps happening, export a backup first
            from another tab before clearing site data.
          </p>
          <div className="alert" style={{ marginTop: 20 }}>
            <strong>Error</strong>
            {String(this.state.error && this.state.error.message ? this.state.error.message : this.state.error)}
          </div>
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Reload</button>
        </main>
      );
    }
    return this.props.children;
  }
}
