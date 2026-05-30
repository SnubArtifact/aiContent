'use client';

import { useState, useEffect, useCallback } from 'react';
import Nav from '@/components/Nav';
import { generateScript, listScripts, getAutomationStatus } from '@/lib/api';

export default function ScriptsPage() {
  const [niche, setNiche] = useState('fitness');
  const [topic, setTopic] = useState('30-day transformation');
  const [audience, setAudience] = useState('beginners 18-30');
  const [length, setLength] = useState(30);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [scripts, setScripts] = useState<any[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [live, setLive] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, st] = await Promise.all([listScripts(), getAutomationStatus()]);
      setScripts(Array.isArray(s) ? s : []);
      setLive((st as any)?.enabled);
    } catch {
      /* offline */
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNote('');
    try {
      const r: any = await generateScript({ niche, topic, targetAudience: audience, videoLength: length });
      setNote(`Generated: "${r.hook}"`);
      await load();
    } catch (e: any) {
      setNote(`✕ ${e.message || e}`);
    } finally {
      setBusy(false);
    }
  }

  function parseScenes(s: any): any[] {
    try {
      return JSON.parse(s.sceneBreakdown || '[]');
    } catch {
      return [];
    }
  }

  return (
    <main>
      <Nav live={live} />
      <div className="mx-auto px-6" style={{ maxWidth: 1180 }}>
        <section className="rise" style={{ paddingTop: 48, paddingBottom: 28 }}>
          <div className="eyebrow">Phase 06 · 07</div>
          <h1 className="font-display" style={{ fontSize: 40, fontWeight: 500, marginTop: 12 }}>
            Script studio
          </h1>
          <p style={{ color: 'var(--muted)', marginTop: 10, maxWidth: 520 }}>
            Generate scene-by-scene scripts grounded in the viral patterns
            already learned from your collected videos.
          </p>
        </section>

        <section style={{ display: 'grid', gridTemplateColumns: '380px 1fr', gap: 24, paddingBottom: 64, alignItems: 'start' }}>
          {/* Form */}
          <form onSubmit={generate} className="card rise" style={{ padding: 24, position: 'sticky', top: 90, animationDelay: '0.05s' }}>
            <div className="eyebrow">New script</div>
            <h2 className="font-display" style={{ fontSize: 20, fontWeight: 600, margin: '6px 0 18px' }}>Compose</h2>

            <label className="label">Niche</label>
            <input className="field" value={niche} onChange={(e) => setNiche(e.target.value)} style={{ marginBottom: 14 }} />

            <label className="label">Topic</label>
            <input className="field" value={topic} onChange={(e) => setTopic(e.target.value)} style={{ marginBottom: 14 }} />

            <label className="label">Audience</label>
            <input className="field" value={audience} onChange={(e) => setAudience(e.target.value)} style={{ marginBottom: 14 }} />

            <label className="label">Length (seconds)</label>
            <input className="field tnum" type="number" min={10} max={120} value={length} onChange={(e) => setLength(parseInt(e.target.value) || 30)} style={{ marginBottom: 20 }} />

            <button type="submit" disabled={busy} className="btn btn-primary" style={{ width: '100%' }}>
              {busy ? 'Writing…' : 'Generate script'}
            </button>

            {note && (
              <div className="font-mono" style={{ fontSize: 12, marginTop: 14, color: note.startsWith('✕') ? 'var(--accent)' : 'var(--good)' }}>
                {note}
              </div>
            )}
          </form>

          {/* List */}
          <div>
            <div className="eyebrow" style={{ marginBottom: 14 }}>Library · {scripts.length}</div>
            {scripts.length === 0 ? (
              <div className="card" style={{ padding: 48, textAlign: 'center', color: 'var(--faint)' }}>No scripts yet.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {scripts.map((s) => {
                  const scenes = parseScenes(s);
                  const isOpen = open === s.id;
                  return (
                    <div key={s.id} className="card" style={{ padding: 20 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
                        <div style={{ minWidth: 0 }}>
                          <div className="font-mono" style={{ fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--muted)' }}>
                            {s.niche} · {s.videoLength}s · {scenes.length} scenes
                          </div>
                          <div className="font-display" style={{ fontSize: 19, fontWeight: 600, marginTop: 6 }}>
                            {s.hook}
                          </div>
                        </div>
                        <button onClick={() => setOpen(isOpen ? null : s.id)} className="btn btn-ghost" style={{ padding: '6px 12px', fontSize: 12, flexShrink: 0 }}>
                          {isOpen ? 'Hide' : 'Scenes'}
                        </button>
                      </div>

                      {isOpen && (
                        <div style={{ marginTop: 16, borderTop: '1px solid var(--line)', paddingTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                          {scenes.map((sc, i) => (
                            <div key={i} style={{ display: 'flex', gap: 14 }}>
                              <div className="font-mono" style={{ fontSize: 11, color: 'var(--faint)', width: 28, flexShrink: 0 }}>
                                {String(sc.sceneNumber ?? i + 1).padStart(2, '0')}
                              </div>
                              <div>
                                <div style={{ fontWeight: 500 }}>{sc.voiceover}</div>
                                <div className="font-mono" style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>
                                  {sc.cameraStyle} · {sc.mood} · {sc.duration}s — {sc.visualDescription}
                                </div>
                              </div>
                            </div>
                          ))}
                          {s.cta && (
                            <div style={{ marginTop: 4, fontStyle: 'italic', color: 'var(--accent)' }}>→ {s.cta}</div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
