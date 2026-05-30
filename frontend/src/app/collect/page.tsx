'use client';

import { useState, useEffect, useCallback } from 'react';
import Nav from '@/components/Nav';
import {
  collectAll,
  collectYouTube,
  collectInstagram,
  listCollectedVideos,
  processVideo,
  getAutomationStatus,
} from '@/lib/api';

export default function CollectPage() {
  const [niche, setNiche] = useState('fitness');
  const [limit, setLimit] = useState(5);
  const [videos, setVideos] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [analyzing, setAnalyzing] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [live, setLive] = useState(false);

  const load = useCallback(async () => {
    try {
      const [v, s] = await Promise.all([listCollectedVideos(), getAutomationStatus()]);
      setVideos(Array.isArray(v) ? v : []);
      setLive((s as any)?.enabled);
    } catch {
      /* offline */
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function collect(kind: 'all' | 'youtube' | 'instagram') {
    setBusy(true);
    setNote('');
    try {
      const fn = kind === 'youtube' ? collectYouTube : kind === 'instagram' ? collectInstagram : collectAll;
      const r: any = await fn(niche, limit);
      setNote(`${r.message}${r.errors?.length ? ` · skipped: ${r.errors.length}` : ''}`);
      await load();
    } catch (e: any) {
      setNote(`✕ ${e.message || e}`);
    } finally {
      setBusy(false);
    }
  }

  async function analyze(id: string) {
    setAnalyzing(id);
    try {
      const r: any = await processVideo(id);
      setNote(`Analyzed · virality ${r.virality?.analysis?.viralityScore ?? '—'}`);
      await load();
    } catch (e: any) {
      setNote(`✕ ${e.message || e}`);
    } finally {
      setAnalyzing(null);
    }
  }

  return (
    <main>
      <Nav live={live} />
      <div className="mx-auto px-6" style={{ maxWidth: 1180 }}>
        <section className="rise" style={{ paddingTop: 48, paddingBottom: 28 }}>
          <div className="eyebrow">Phase 01 · 02 · 03</div>
          <h1 className="font-display" style={{ fontSize: 40, fontWeight: 500, marginTop: 12 }}>
            Collect &amp; analyze
          </h1>
          <p style={{ color: 'var(--muted)', marginTop: 10, maxWidth: 520 }}>
            Pull trending short-form video, then run transcription, scene
            breakdown and virality analysis on any item.
          </p>
        </section>

        {/* Controls */}
        <section className="card rise" style={{ padding: 22, display: 'flex', gap: 16, alignItems: 'flex-end', flexWrap: 'wrap', animationDelay: '0.05s' }}>
          <div style={{ flex: 2, minWidth: 180 }}>
            <label className="label">Niche</label>
            <input className="field" value={niche} onChange={(e) => setNiche(e.target.value)} />
          </div>
          <div style={{ flex: 1, minWidth: 90 }}>
            <label className="label">Count</label>
            <input className="field tnum" type="number" min={1} max={20} value={limit} onChange={(e) => setLimit(parseInt(e.target.value) || 1)} />
          </div>
          <button onClick={() => collect('all')} disabled={busy} className="btn btn-primary">
            {busy ? 'Collecting…' : 'Collect all'}
          </button>
          <button onClick={() => collect('youtube')} disabled={busy} className="btn btn-ghost">YouTube</button>
          <button onClick={() => collect('instagram')} disabled={busy} className="btn btn-ghost">Instagram</button>
        </section>

        {note && (
          <div className="font-mono" style={{ fontSize: 12, marginTop: 14, color: note.startsWith('✕') ? 'var(--accent)' : 'var(--muted)' }}>
            {note}
          </div>
        )}

        {/* List */}
        <section style={{ marginTop: 28, paddingBottom: 64 }}>
          <div className="flex items-center justify-between" style={{ marginBottom: 14 }}>
            <div className="eyebrow">Collected · {videos.length}</div>
            <button onClick={load} className="font-mono" style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              ↻ Refresh
            </button>
          </div>

          {videos.length === 0 ? (
            <div className="card" style={{ padding: 48, textAlign: 'center', color: 'var(--faint)' }}>
              Nothing collected yet.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {videos.map((v) => {
                const analyzed = v.status === 'ANALYZED';
                return (
                  <div key={v.id} className="card" style={{ padding: 18, display: 'flex', gap: 18, alignItems: 'center' }}>
                    <div className="font-mono" style={{ fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--muted)', width: 78, flexShrink: 0 }}>
                      {v.platform}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500 }}>
                        {v.caption || v.url}
                      </div>
                      <div className="font-mono tnum" style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4, display: 'flex', gap: 16 }}>
                        <span>{Number(v.viewCount || 0).toLocaleString()} views</span>
                        <span>{Number(v.likeCount || 0).toLocaleString()} likes</span>
                        <span>{v.duration}s</span>
                      </div>
                    </div>
                    <span
                      className="font-mono"
                      style={{ fontSize: 10, padding: '4px 9px', borderRadius: 6, letterSpacing: '0.06em', background: analyzed ? 'var(--good-soft)' : 'var(--paper)', color: analyzed ? 'var(--good)' : 'var(--muted)', border: '1px solid var(--line)' }}
                    >
                      {v.status}
                    </span>
                    <button
                      onClick={() => analyze(v.id)}
                      disabled={analyzing === v.id || analyzed}
                      className="btn btn-ghost"
                      style={{ padding: '8px 14px', fontSize: 13 }}
                    >
                      {analyzing === v.id ? 'Analyzing…' : analyzed ? 'Done' : 'Analyze'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
