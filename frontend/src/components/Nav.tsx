'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  { href: '/', label: 'Control' },
  { href: '/collect', label: 'Collect' },
  { href: '/scripts', label: 'Scripts' },
  { href: '/videos', label: 'Videos' },
];

export default function Nav({ live }: { live?: boolean }) {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-50" style={{ backdropFilter: 'blur(8px)' }}>
      <div
        className="mx-auto flex items-center justify-between px-6 py-4"
        style={{ maxWidth: 1180, borderBottom: '1px solid var(--line)' }}
      >
        <Link href="/" className="flex items-center gap-3">
          <span
            className="font-mono"
            style={{
              fontSize: 11,
              letterSpacing: '0.1em',
              border: '1px solid var(--ink)',
              borderRadius: 6,
              padding: '3px 7px',
            }}
          >
            VI
          </span>
          <span className="font-display" style={{ fontSize: 18, fontWeight: 600 }}>
            Viral Intelligence
          </span>
        </Link>

        <nav className="flex items-center gap-1">
          {LINKS.map((l) => {
            const active = pathname === l.href;
            return (
              <Link
                key={l.href}
                href={l.href}
                className="font-mono"
                style={{
                  fontSize: 12,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  padding: '7px 12px',
                  borderRadius: 8,
                  color: active ? 'var(--ink)' : 'var(--muted)',
                  background: active ? 'var(--surface)' : 'transparent',
                  border: active ? '1px solid var(--line)' : '1px solid transparent',
                }}
              >
                {l.label}
              </Link>
            );
          })}
          <span
            className="ml-3 flex items-center gap-2 font-mono"
            style={{ fontSize: 11, color: 'var(--muted)' }}
          >
            <span className={`dot ${live ? 'dot-live' : 'dot-idle'}`} />
            {live ? 'LIVE' : 'IDLE'}
          </span>
        </nav>
      </div>
    </header>
  );
}
