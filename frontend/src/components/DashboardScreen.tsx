import { useState, useRef } from 'react';
import { Plus, Trash2, ArrowUpRight, ArrowRight, Zap } from 'lucide-react';
import type { Project } from '../types';

interface DashboardScreenProps {
  projects: Project[];
  onCreateProject: (name: string) => Promise<void>;
  onOpenProject: (id: string) => Promise<void>;
  onDeleteProject: (id: string) => Promise<void>;
}

export function DashboardScreen({
  projects,
  onCreateProject,
  onOpenProject,
  onDeleteProject,
}: DashboardScreenProps) {
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      await onCreateProject(newName.trim());
      setNewName('');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="w-full space-y-16 sm:space-y-20">
      {/* Minimal Playful Hero */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-10 xl:gap-14 items-center pt-4 sm:pt-8">
        <div className="xl:col-span-6 space-y-7">
          <h1 className="animate-fade-up font-display font-bold text-4xl sm:text-6xl xl:text-[66px] leading-[1.03] tracking-[-0.035em] text-[var(--ink)]">
            Reimagine your{' '}
            <span className="text-accent-gradient">facade</span> before you build.
          </h1>

          <p className="animate-fade-up delay-2 text-[var(--muted)] text-base sm:text-lg leading-relaxed max-w-lg">
            Upload a single house photo to map surfaces, preview real materials with AI, and generate an itemized contractor Bill of Quantities.
          </p>

          {/* Playful Rounded Input Bar */}
          <form
            onSubmit={handleCreate}
            className="animate-fade-up delay-3 max-w-lg flex flex-col sm:flex-row gap-2.5 p-1.5 rounded-2xl sm:rounded-full bg-[var(--card-solid)] border border-[var(--line-strong)] focus-within:border-[#FF551A] focus-within:shadow-[0_12px_36px_-14px_rgba(255,85,26,0.35)] transition-all"
            style={{ boxShadow: 'var(--shadow-card)' }}
          >
            <input
              id="new-project-name"
              ref={inputRef}
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Project name (e.g. Sharma Villa)"
              className="flex-1 bg-transparent px-4 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none"
              required
            />
            <button
              type="submit"
              disabled={creating}
              className="group inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl sm:rounded-full bg-[#FF551A] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold cursor-pointer disabled:opacity-60 shrink-0 shadow-[0_10px_26px_-8px_rgba(255,85,26,0.65)] hover:-translate-y-0.5"
            >
              <Plus className="w-4 h-4 group-hover:rotate-90 transition-transform" />
              {creating ? 'Creating…' : 'New project'}
            </button>
          </form>

          <div className="animate-fade-up delay-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[var(--muted)] pt-1">
            <span>
              <strong className="text-[var(--ink)] font-mono-tech">~2.9s</strong> detection
            </span>
            <span className="w-1 h-1 rounded-full bg-[var(--line-strong)]" />
            <span>
              <strong className="text-[var(--ink)] font-mono-tech">~2.1s</strong> AI render
            </span>
            <span className="w-1 h-1 rounded-full bg-[var(--line-strong)]" />
            <span>
              <strong className="text-[var(--ink)] font-mono-tech">5-page</strong> PDF BOQ
            </span>
          </div>
        </div>

        {/* Showcase Card with Playful Floating Pills */}
        <div className="animate-fade-up delay-3 xl:col-span-6 relative">
          <div
            className="relative rounded-3xl overflow-hidden border border-[var(--line)] bg-[var(--card-solid)] group"
            style={{ boxShadow: 'var(--shadow-dock)' }}
          >
            <div className="aspect-[16/10] overflow-hidden relative">
              <img
                src="/sample_data/modern_villa.png"
                alt="Modern villa exterior preview"
                className="w-full h-full object-cover transition-transform duration-[1100ms] ease-out group-hover:scale-[1.04]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
              <div className="pointer-events-none absolute inset-x-0 h-20 soft-scan-beam" />
            </div>

            {/* Top-right floating sparkle badge */}
            <div className="animate-float-alt hidden sm:flex items-center gap-1.5 absolute top-4 right-4 obsidian-glass rounded-full border border-white/25 dark:border-white/15 px-3 py-1.5 text-[11px] font-medium text-[var(--ink)] shadow-lg">
              <Zap className="w-3.5 h-3.5 text-[#FF551A]" />
              <span>FLUX.2 Ready</span>
            </div>

            {/* Bottom floating status badge */}
            <div className="animate-float absolute bottom-4 left-4 right-4 sm:right-auto obsidian-glass rounded-2xl border border-white/25 dark:border-white/15 px-4 py-2.5 flex items-center gap-3.5 shadow-xl">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse-live" />
                <span className="text-xs font-semibold text-[var(--ink)]">Gemini Vision</span>
              </div>
              <span className="w-px h-4 bg-[var(--line-strong)]" />
              <span className="font-mono-tech text-[11px] text-[var(--ink-2)]">
                13 regions mapped
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Recent Projects */}
      <section className="space-y-6">
        <div className="flex items-end justify-between border-b border-[var(--line)] pb-4">
          <h2 className="font-display font-bold text-2xl text-[var(--ink)]">
            Recent projects
          </h2>
          <span className="font-mono-tech text-xs text-[var(--muted)]">
            {projects.length} {projects.length === 1 ? 'project' : 'projects'}
          </span>
        </div>

        {projects.length === 0 ? (
          <div className="panel-surface py-16 px-6 text-center space-y-4">
            <p className="text-base font-semibold text-[var(--ink)]">No projects yet</p>
            <p className="text-xs text-[var(--muted)] max-w-sm mx-auto">
              Create your first project above to upload a photo, map surfaces, and compare designs.
            </p>
            <button
              onClick={() => inputRef.current?.focus()}
              className="pill-ghost inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium cursor-pointer hover:-translate-y-0.5"
            >
              Get started <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {projects.map((p, idx) => {
              const thumb = p.redesigned_images?.[p.active_design_version] || p.original_image_path;
              const hasPreview = Boolean(p.redesigned_images?.[p.active_design_version]);
              return (
                <article
                  key={p.id}
                  onClick={() => onOpenProject(p.id)}
                  className={`animate-fade-up delay-${Math.min(idx + 1, 6)} group panel-surface panel-sheen cursor-pointer overflow-hidden flex flex-col hover:border-[#FF551A]/40 hover:-translate-y-1.5 transition-all duration-300`}
                >
                  <div className="aspect-[16/10] bg-[var(--stage-bg)] relative overflow-hidden">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={p.name}
                        className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                      />
                    ) : (
                      <div className="w-full h-full drafting-surface flex items-center justify-center text-xs text-[var(--muted)]">
                        Awaiting photo
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
                    {hasPreview && (
                      <span className="animate-pop absolute top-3 right-3 px-2.5 py-0.5 rounded-full bg-[#FF551A] text-white text-[10px] font-semibold shadow-sm">
                        Rendered
                      </span>
                    )}
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-display font-semibold text-base text-[var(--ink)] truncate group-hover:text-[var(--accent-text)] transition-colors">
                          {p.name}
                        </h3>
                        <p className="text-xs text-[var(--muted)] mt-1">
                          {new Date(p.created_at).toLocaleDateString()} · {p.active_design_version}
                        </p>
                      </div>
                      <ArrowUpRight className="w-4 h-4 text-[var(--muted)] group-hover:text-[#FF551A] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0 mt-0.5" />
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-[var(--line)]">
                      <span className="text-xs text-[var(--muted)] group-hover:text-[var(--ink)] capitalize">
                        {p.status.replace('_', ' ')}
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteProject(p.id);
                        }}
                        aria-label={`Delete ${p.name}`}
                        className="p-1.5 rounded-full text-[var(--muted)] hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
