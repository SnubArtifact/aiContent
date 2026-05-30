'use client';

import { useState, useEffect, useCallback } from 'react';
import Nav from '@/components/Nav';
import {
  getAutomationStatus,
  enableAutomation,
  disableAutomation,
  runFullPipeline,
  analyzeAll,
  clearData,
  getDashboardStats,
} from '@/lib/api';

const PHASES = [
  { n: '01', label: 'Collect', key: 'videosCollected' },
  { n: '02', label: 'Analyze', key: 'videosAnalyzed' },
  { n: '03', label: 'Patterns', key: 'patternsDiscovered' },
  { n: '04', label: 'Hooks', key: 'hooksDiscovered' },
  { n: '05', label: 'Scripts', key: 'scriptsGenerated' },
  { n: '06', label: 'Videos', key: 'videosGenerated' },
];

export default function ControlCenter() {
  const [status, setStatus] = useState<any>({ enabled: false, stats: {} });
  const [stats, setStats] = useState<any>({});
  const [niche, setNiche] = useState('fitness');
  const [limit, setLimit] = useState(3);
  const [busy, setBusy] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);

  const refresh = useCallback(async () => {
    try {
      const [s, d] = await Promise.all([getAutomationStatus(), getDashboardStats()]);
      setStatus(s as any);
      setStats(d as any);
    } catch {
      /* backend offline */
    }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [refresh]);

  const pushLog = (line: string) =>
    setLog((p) => [`${new Date().toLocaleTimeString()}  ${line}`, ...p].slice(0, 40));

  async function toggle() {
    setBusy('toggle');
    try {
      if (status.enabled) {
        await disableAutomation();
        pushLog('Automation paused');
      } else {
        await enableAutomation();
        pushLog('Automation enabled — collect / analyze / generate on schedule');
      }
      await refresh();
    } finally {
      setBusy(null);
    }
  }

  async function pipeline() {
    setBusy('pipeline');
    pushLog(`Running full pipeline · niche=${niche} · limit=${limit}`);
    try {
      const r: any = await runFullPipeline(niche, limit);
      pushLog(
        `Done — collected ${r.collected}, analyzed ${r.analyzed}, scripts ${r.scriptsGenerated}, videos ${r.videosGenerated}`,
      );
      (r.errors || []).forEach((e: string) => pushLog(`⚠ ${e}`));
      await refresh();
    } catch (e: any) {
      pushLog(`✕ ${e.message || e}`);
    } finally {
      setBusy(null);
    }
  }

  async function analyze() {
    setBusy('analyze');
    pushLog('Analyzing all unprocessed videos…');
    try {
      const r: any = await analyzeAll();
      pushLog(`Analyzed ${r.success}/${r.total} · ${r.failed} failed`);
      await refresh();
    } catch (e: any) {
      pushLog(`✕ ${e.message || e}`);
    } finally {
      setBusy(null);
    }
  }

  async function wipe() {
    if (!confirm('Delete all rows from every Google Sheet? Headers are kept.')) return;
    setBusy('wipe');
    pushLog('Clearing all sheet data…');
    try {
      const r: any = await clearData();
      pushLog(`Cleared: ${(r.cleared || []).join(', ')}`);
      await refresh();
    } catch (e: any) {
      pushLog(`✕ ${e.message || e}`);
    } finally {
      setBusy(null);
    }
  }

  const errors: string[] = status?.stats?.errors || [];

  return (
    <main>
      <Nav live={status.enabled} />

      <div className="mx-auto px-6" style={{ maxWidth: 1180 }}>
        {/* Hero */}
        <section className="rise" style={{ paddingTop: 56, paddingBottom: 40 }}>
          <div className="eyebrow">Control Center</div>
          <h1
            className="font-display"
            style={{ fontSize: 52, lineHeight: 1.05, fontWeight: 500, marginTop: 14, maxWidth: 760 }}
          >
            Discover what goes viral, then{' '}
            <span style={{ fontStyle: 'italic', color: 'var(--accent)' }}>manufacture</span> it.
          </h1>
          <p style={{ color: 'var(--muted)', marginTop: 16, maxWidth: 540, fontSize: 16 }}>
            An autonomous pipeline that studies short-form video, extracts the
            patterns behind virality, and writes new content from them.
          </p>
        </section>

        {/* Automation bar */}
        <section
          className="card rise"
          style={{ padding: 24, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24, flexWrap: 'wrap', animationDelay: '0.05s' }}
        >
          <div className="flex items-center gap-4">
            <span className={`dot ${status.enabled ? 'dot-live' : 'dot-idle'}`} style={{ width: 12, height: 12 }} />
            <div>
              <div className="font-display" style={{ fontSize: 22, fontWeight: 600 }}>
                {status.enabled ? 'Automation running' : 'Automation paused'}
              </div>
              <div className="font-mono" style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                {status.enabled
                  ? 'collect · 30m   analyze · 2m   scripts · 1h'
                  : 'enable to run the loop unattended'}
              </div>
            </div>
          </div>
          <button
            onClick={toggle}
            disabled={busy === 'toggle'}
            className={`btn ${status.enabled ? 'btn-ghost' : 'btn-accent'}`}
            style={{ minWidth: 150 }}
          >
            {status.enabled ? 'Pause' : 'Enable auto mode'}
          </button>
        </section>

        {/* Stats strip */}
        <section
          className="rise"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 1, background: 'var(--line)', border: '1px solid var(--line)', borderRadius: 14, overflow: 'hidden', marginTop: 24, animationDelay: '0.1s' }}
        >
          {PHASES.map((p) => (
            <div key={p.key} style={{ background: 'var(--surface)', padding: '20px 18px' }}>
              <div className="font-mono" style={{ fontSize: 11, color: 'var(--faint)' }}>{p.n}</div>
              <div className="font-display tnum" style={{ fontSize: 30, fontWeight: 600, marginTop: 6 }}>
                {stats[p.key] ?? 0}
              </div>
              <div className="font-mono" style={{ fontSize: 11, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--muted)', marginTop: 2 }}>
                {p.label}
              </div>
            </div>
          ))}
        </section>

        {/* Run + Console */}
        <section style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, marginTop: 24, paddingBottom: 64 }}>
          {/* Run panel */}
          <div className="card rise" style={{ padding: 24, animationDelay: '0.15s' }}>
            <div className="eyebrow">Run now</div>
            <h2 className="font-display" style={{ fontSize: 22, fontWeight: 600, margin: '6px 0 18px' }}>
              Manual pipeline
            </h2>

            <div style={{ display: 'flex', gap: 14, marginBottom: 18 }}>
              <div style={{ flex: 2 }}>
                <label className="label">Niche</label>
                <input className="field" value={niche} onChange={(e) => setNiche(e.target.value)} />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">Count</label>
                <input
                  className="field tnum"
                  type="number"
                  min={1}
                  max={10}
                  value={limit}
                  onChange={(e) => setLimit(parseInt(e.target.value) || 1)}
                />
              </div>
            </div>

            <button onClick={pipeline} disabled={!!busy} className="btn btn-primary" style={{ width: '100%' }}>
              {busy === 'pipeline' ? 'Running…' : 'Run full pipeline'}
            </button>

            <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
              <button onClick={analyze} disabled={!!busy} className="btn btn-ghost" style={{ flex: 1 }}>
                {busy === 'analyze' ? 'Analyzing…' : 'Analyze all'}
              </button>
              <button
                onClick={wipe}
                disabled={!!busy}
                className="btn btn-ghost"
                style={{ flex: 1, color: 'var(--accent)', borderColor: 'var(--accent-soft)' }}
              >
                {busy === 'wipe' ? 'Clearing…' : 'Clear data'}
              </button>
            </div>
          </div>

          {/* Console */}
          <div className="card rise" style={{ padding: 24, animationDelay: '0.2s', display: 'flex', flexDirection: 'column' }}>
            <div className="eyebrow">Activity</div>
            <h2 className="font-display" style={{ fontSize: 22, fontWeight: 600, margin: '6px 0 14px' }}>
              Console
            </h2>
            <div
              className="font-mono"
              style={{ flex: 1, minHeight: 180, maxHeight: 240, overflowY: 'auto', fontSize: 12, lineHeight: 1.8, color: 'var(--muted)' }}
            >
              {log.length === 0 ? (
                <span style={{ color: 'var(--faint)' }}>No activity yet — run the pipeline to begin.</span>
              ) : (
                log.map((l, i) => (
                  <div key={i} style={{ color: l.includes('✕') || l.includes('⚠') ? 'var(--accent)' : 'var(--muted)' }}>
                    {l}
                  </div>
                ))
              )}
            </div>
          </div>
        </section>

        {/* Errors (only if present) */}
        {errors.length > 0 && (
          <section className="card" style={{ padding: 24, marginBottom: 64, borderColor: 'var(--accent-soft)' }}>
            <div className="eyebrow" style={{ color: 'var(--accent)' }}>
              Recent errors · {errors.length}
            </div>
            <div className="font-mono" style={{ fontSize: 12, lineHeight: 1.9, color: 'var(--muted)', marginTop: 10 }}>
              {errors.slice(-8).map((e, i) => (
                <div key={i}>· {e}</div>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
