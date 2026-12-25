import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Code2, Globe, Play, X } from 'lucide-react';
import type { AboutBackdropPreset } from '../engine/VortexiaEngine';

interface GitHubProfile {
  login: string;
  name: string | null;
  bio: string | null;
  avatar_url: string;
  location: string | null;
  public_repos: number;
  followers: number;
  blog: string | null;
  html_url: string;
}

const GITHUB_CACHE_KEY = 'vortexia:github-profile:v1';

// Exact verified snapshot from https://api.github.com/users/Ghostofzenin08 for zero-latency render
const INITIAL_PROFILE: GitHubProfile = {
  login: 'Ghostofzenin08',
  name: 'Oldest_dream08',
  bio: 'Aerospace Engineer, Front-end developer,  AI/ML Engineer, Indie Game developer......@Team-Antimatr',
  avatar_url: 'https://avatars.githubusercontent.com/u/285694306?v=4',
  location: 'Mumbai, Maharashtra, India.',
  public_repos: 22,
  followers: 4,
  blog: 'https://leetcode.com/u/ghostofzenin08/',
  html_url: 'https://github.com/Ghostofzenin08',
};

function normalizeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function readCachedProfile(): GitHubProfile | null {
  try {
    const raw = window.sessionStorage.getItem(GITHUB_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GitHubProfile>;
    if (typeof parsed.login !== 'string' || typeof parsed.html_url !== 'string') return null;
    return {
      ...INITIAL_PROFILE,
      ...parsed,
    };
  } catch {
    return null;
  }
}

/**
 * Renders the GitHub bio cleanly, highlighting any @handle mentions in warm champagne-gold.
 */
function renderFormattedBio(bio: string): React.ReactNode {
  const parts = bio.split(/(@[A-Za-z0-9_-]+)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('@') && part.length > 1) {
      return (
        <span key={idx} className="about-bio-handle">
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

interface AboutOverlayProps {
  backdrop: AboutBackdropPreset;
  onSelectBackdrop: (preset: AboutBackdropPreset) => void;
  onClose: () => void;
  onReplayIntro: () => void;
  onParallaxMove: (nx: number, ny: number) => void;
}

export const AboutOverlay: React.FC<AboutOverlayProps> = ({
  backdrop,
  onSelectBackdrop,
  onClose,
  onReplayIntro,
  onParallaxMove,
}) => {
  const [profile, setProfile] = useState<GitHubProfile>(
    () => readCachedProfile() ?? INITIAL_PROFILE
  );
  const [switching, setSwitching] = useState(false);
  const switchTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const cached = readCachedProfile();
    if (cached) {
      setProfile(cached);
      return;
    }

    fetch('https://api.github.com/users/Ghostofzenin08', {
      headers: { Accept: 'application/vnd.github+json' },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: Partial<GitHubProfile> | null) => {
        if (cancelled || !data || typeof data.login !== 'string') return;
        const merged: GitHubProfile = {
          login: data.login,
          name: typeof data.name === 'string' ? data.name : INITIAL_PROFILE.name,
          bio: typeof data.bio === 'string' && data.bio.trim() ? data.bio : INITIAL_PROFILE.bio,
          avatar_url:
            typeof data.avatar_url === 'string' && data.avatar_url
              ? data.avatar_url
              : INITIAL_PROFILE.avatar_url,
          location: typeof data.location === 'string' ? data.location : INITIAL_PROFILE.location,
          public_repos:
            typeof data.public_repos === 'number'
              ? data.public_repos
              : INITIAL_PROFILE.public_repos,
          followers:
            typeof data.followers === 'number' ? data.followers : INITIAL_PROFILE.followers,
          blog: typeof data.blog === 'string' ? data.blog : INITIAL_PROFILE.blog,
          html_url:
            typeof data.html_url === 'string' && data.html_url
              ? data.html_url
              : INITIAL_PROFILE.html_url,
        };
        setProfile(merged);
        try {
          window.sessionStorage.setItem(GITHUB_CACHE_KEY, JSON.stringify(merged));
        } catch {
          // Ignore storage quota / privacy errors
        }
      })
      .catch(() => {
        // Keep zero-latency fallback snapshot cleanly when offline
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (switchTimerRef.current !== null) {
        window.clearTimeout(switchTimerRef.current);
      }
    };
  }, []);

  const handleBackdropClick = (preset: AboutBackdropPreset) => {
    if (preset === backdrop) return;
    if (switchTimerRef.current !== null) {
      window.clearTimeout(switchTimerRef.current);
    }
    setSwitching(true);
    switchTimerRef.current = window.setTimeout(() => {
      onSelectBackdrop(preset);
      switchTimerRef.current = window.setTimeout(() => {
        setSwitching(false);
        switchTimerRef.current = null;
      }, 120);
    }, 150);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const w = Math.max(window.innerWidth, 1);
    const h = Math.max(window.innerHeight, 1);
    const nx = (e.clientX / w) * 2 - 1;
    const ny = (e.clientY / h) * 2 - 1;
    onParallaxMove(nx, ny);
  };

  const handlePointerLeave = () => {
    onParallaxMove(0, 0);
  };

  const blogUrl = normalizeExternalUrl(profile.blog);
  const openSourcePrimary =
    profile.public_repos > 0 ? `${profile.public_repos} Repos` : 'Open Source';
  const openSourceMeta =
    profile.followers >= 50 ? `${profile.followers} Followers` : 'MIT · Zero Assets';

  return (
    <div
      className="about-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="About Oldest Dream"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      {/* Smooth backdrop crossfade curtain */}
      <div
        className={`about-backdrop-fade ${switching ? 'active' : ''}`}
        aria-hidden="true"
      />

      {/* Directional obsidian scrim preserving crystal-clear live space on the right */}
      <div className="about-scrim" aria-hidden="true" />

      {/* Architectural 2.39:1 thin cinema edge lines + corner telescope hairlines */}
      <div className="about-frame" aria-hidden="true">
        <span className="about-corner tl" />
        <span className="about-corner tr" />
        <span className="about-corner bl" />
        <span className="about-corner br" />
      </div>

      {/* Top Navigation Row: quiet edition mark left, single return pill right */}
      <div className="about-topbar">
        <div className="about-edition-mark" aria-hidden="true">
          <span className="about-live-dot" />
          <span>VORTEXIA</span>
          <span className="about-edition-sep">//</span>
          <span>REAL-TIME GPU ENGINE</span>
        </div>

        <button
          type="button"
          className="about-close-pill"
          onClick={onClose}
          title="Return to simulation (Esc)"
          aria-label="Return to simulation"
        >
          <span className="about-close-key">ESC</span>
          <span className="about-close-sep">·</span>
          <span>RETURN</span>
          <X size={13} />
        </button>
      </div>

      {/* Asymmetric Left Editorial Column */}
      <main className="about-content">
        <div className="about-eyebrow about-reveal" style={{ animationDelay: '40ms' }}>
          <img
            src={profile.avatar_url}
            alt={profile.login}
            className="about-avatar"
            width={24}
            height={24}
          />
          <span>
            ARCHITECT &amp; DEVELOPER · @{profile.login.toUpperCase()}
          </span>
        </div>

        <h1 className="about-hero-name" aria-label="Oldest Dream">
          <span className="about-mask">
            <span className="about-mask-line" style={{ animationDelay: '90ms' }}>
              OLDEST
            </span>
          </span>
          <span className="about-mask">
            <span className="about-mask-line" style={{ animationDelay: '165ms' }}>
              DREAM
            </span>
          </span>
        </h1>

        <div className="about-hairline about-reveal-line" aria-hidden="true" />

        <p className="about-bio about-reveal" style={{ animationDelay: '240ms' }}>
          {renderFormattedBio(profile.bio ?? INITIAL_PROFILE.bio ?? '')}
        </p>

        <div
          className="about-stats-grid about-reveal"
          style={{ animationDelay: '300ms' }}
          aria-label="Engineering specifications"
        >
          <div className="about-stat-col">
            <span className="about-stat-label">ENGINE</span>
            <span className="about-stat-value">WebGL2 · GLSL</span>
            <span className="about-stat-sub">Linear AgX HDR</span>
          </div>
          <div className="about-stat-col">
            <span className="about-stat-label">SIMULATION</span>
            <span className="about-stat-value">340K GPU</span>
            <span className="about-stat-sub">RK4 GR · 5D Branes</span>
          </div>
          <div className="about-stat-col">
            <span className="about-stat-label">OPEN SOURCE</span>
            <span className="about-stat-value">{openSourcePrimary}</span>
            <span className="about-stat-sub">{openSourceMeta}</span>
          </div>
        </div>

        <div className="about-actions about-reveal" style={{ animationDelay: '360ms' }}>
          <a
            href={profile.html_url}
            target="_blank"
            rel="noopener noreferrer"
            className="about-pill about-pill-primary"
          >
            <svg
              width={14}
              height={14}
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
            </svg>
            <span>GitHub Profile</span>
            <ArrowUpRight size={13} />
          </a>

          <a
            href="https://github.com/Ghostofzenin08/Vortexia"
            target="_blank"
            rel="noopener noreferrer"
            className="about-pill"
          >
            <Code2 size={14} />
            <span>Vortexia Source</span>
            <ArrowUpRight size={13} />
          </a>

          {blogUrl && (
            <a
              href={blogUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="about-pill"
            >
              <Globe size={14} />
              <span>Portfolio</span>
              <ArrowUpRight size={13} />
            </a>
          )}
        </div>

        <footer className="about-footer about-reveal" style={{ animationDelay: '420ms' }}>
          <span>
            Real-time GPU astrophysics &amp; procedural Web Audio — zero pre-rendered video.
          </span>
          <button
            type="button"
            className="about-replay-btn"
            onClick={onReplayIntro}
            title="Replay the OLDEST DREAM 08 opening sequence"
          >
            <Play size={10} />
            <span>Replay Intro</span>
          </button>
        </footer>
      </main>

      {/* Bottom-Right Live Showcase Backdrop Switcher */}
      <div className="about-backdrop-switcher" role="group" aria-label="Live space backdrop">
        {(
          [
            { id: 'core', label: 'Black Hole' },
            { id: 'galaxy', label: 'Galaxy' },
            { id: 'branes', label: '5D Branes' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            className={`about-backdrop-btn ${backdrop === item.id ? 'active' : ''}`}
            onClick={() => handleBackdropClick(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
};
