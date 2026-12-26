import { useEffect, useState } from 'react';
import {
  LayoutGrid,
  Upload,
  Scan,
  Palette,
  Eye,
  Calculator,
  FileText,
  Check,
  Sun,
  Moon,
} from 'lucide-react';
import type { AppStep } from '../types';

interface StepIndicatorProps {
  currentStep: AppStep;
  onSelectStep: (step: AppStep) => void;
  hasProject: boolean;
  hasImage: boolean;
  hasRegions: boolean;
  projectName?: string;
  visionConfigured?: boolean;
  aiProvider?: string;
}

const STEPS: { id: AppStep; num: string; label: string; icon: any }[] = [
  { id: 'dashboard', num: '01', label: 'Home', icon: LayoutGrid },
  { id: 'upload', num: '02', label: 'Upload', icon: Upload },
  { id: 'regions', num: '03', label: 'Map', icon: Scan },
  { id: 'materials', num: '04', label: 'Materials', icon: Palette },
  { id: 'preview', num: '05', label: 'Preview', icon: Eye },
  { id: 'estimation', num: '06', label: 'Estimate', icon: Calculator },
  { id: 'report', num: '07', label: 'Report', icon: FileText },
];

export function StepIndicator({
  currentStep,
  onSelectStep,
  hasProject,
  hasImage,
  hasRegions,
  projectName,
  visionConfigured,
  aiProvider,
}: StepIndicatorProps) {
  const currentIndex = STEPS.findIndex((s) => s.id === currentStep);
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : true
  );

  useEffect(() => {
    const sync = () => setIsDark(document.documentElement.classList.contains('dark'));
    sync();
  }, []);

  const toggleTheme = (e: React.MouseEvent<HTMLButtonElement>) => {
    const nextDark = !isDark;
    const apply = () => {
      document.documentElement.classList.toggle('dark', nextDark);
      try {
        localStorage.setItem('renova-theme', nextDark ? 'dark' : 'light');
      } catch {
        // ignore storage restrictions
      }
      setIsDark(nextDark);
    };

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const startVT = (document as any).startViewTransition;

    if (!startVT || prefersReduced) {
      apply();
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const transition = startVT.call(document, apply);
    transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 540,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)',
          }
        );
      })
      .catch(() => {});
  };

  const isDisabled = (step: AppStep) => {
    if (step === 'dashboard') return false;
    if (!hasProject) return true;
    if (step === 'upload') return false;
    if (!hasImage) return true;
    if (['materials', 'preview', 'estimation', 'report'].includes(step) && !hasRegions) {
      return true;
    }
    return false;
  };

  return (
    <>
      {/* Minimal Frosted Top Bar */}
      <header className="sticky top-0 z-40 h-14 w-full obsidian-glass border-b border-[var(--line)] px-4 sm:px-8 lg:px-12 flex items-center justify-between gap-4">
        <button
          onClick={() => onSelectStep('dashboard')}
          className="flex items-center gap-2.5 cursor-pointer group shrink-0"
        >
          <span className="relative w-7 h-7 rounded-xl bg-[#FF551A] flex items-center justify-center shadow-[0_6px_18px_-4px_rgba(255,85,26,0.55)] group-hover:rotate-12 group-hover:scale-105 transition-transform">
            <span className="w-2.5 h-2.5 rounded-[3px] bg-white group-hover:rounded-full transition-all" />
          </span>
          <span className="font-display font-bold text-[15px] tracking-tight text-[var(--ink)]">
            Renova
          </span>
        </button>

        {/* Active Project Pill */}
        {projectName ? (
          <div className="hidden sm:flex items-center gap-2.5 px-3.5 py-1 rounded-full bg-[var(--subtle)] border border-[var(--line)] text-xs">
            <span className="text-[var(--ink)] font-medium truncate max-w-[220px] lg:max-w-[320px]">
              {projectName}
            </span>
            <span className="w-px h-3 bg-[var(--line-strong)]" />
            <span className="font-mono-tech text-[10px] text-[var(--muted)]">
              {STEPS[currentIndex]?.num}/07
            </span>
          </div>
        ) : (
          <span className="hidden sm:inline text-xs text-[var(--muted)]">
            Exterior Renovation Studio
          </span>
        )}

        {/* Right Controls: Status + Playful Theme Switch */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--subtle)] border border-[var(--line)] text-[11px] text-[var(--muted)]">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                visionConfigured || aiProvider === 'cloudflare_flux2'
                  ? 'bg-emerald-500 animate-pulse-live'
                  : 'bg-zinc-400'
              }`}
            />
            <span className="hidden md:inline">
              {visionConfigured ? 'Gemini' : 'CV'} ·{' '}
              {aiProvider === 'cloudflare_flux2' ? 'FLUX.2' : 'Surface'}
            </span>
            <span className="md:hidden">{visionConfigured ? 'AI Live' : 'Local'}</span>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="relative h-8 px-2.5 rounded-full bg-[var(--subtle)] hover:bg-[var(--subtle-strong)] border border-[var(--line)] flex items-center gap-1.5 cursor-pointer group overflow-hidden"
          >
            <span
              key={isDark ? 'moon' : 'sun'}
              className="animate-icon-in flex items-center justify-center"
            >
              {isDark ? (
                <Moon className="w-3.5 h-3.5 text-[#FF8C66]" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-[#FF551A]" />
              )}
            </span>
            <span className="text-[11px] font-medium text-[var(--ink-2)] hidden sm:inline">
              {isDark ? 'Dark' : 'Light'}
            </span>
          </button>
        </div>
      </header>

      {/* Floating Playful Glass Pill Dock */}
      <nav
        aria-label="Workflow steps"
        className="fixed bottom-4 sm:bottom-5 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-20px)]"
      >
        <div
          className="obsidian-glass rounded-full border border-[var(--line-strong)] p-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar"
          style={{ boxShadow: 'var(--shadow-dock)' }}
        >
          {STEPS.map((step, idx) => {
            const Icon = step.icon;
            const active = step.id === currentStep;
            const completed = idx < currentIndex && !isDisabled(step.id);
            const disabled = isDisabled(step.id);

            return (
              <button
                key={step.id}
                onClick={() => !disabled && onSelectStep(step.id)}
                disabled={disabled}
                aria-current={active ? 'step' : undefined}
                title={step.label}
                className={`group relative shrink-0 flex items-center gap-2 rounded-full py-2 text-xs font-medium cursor-pointer ${
                  active
                    ? 'pill-active px-4 shadow-md scale-[1.03]'
                    : completed
                    ? 'px-3 text-[var(--ink-2)] hover:bg-[var(--subtle-strong)] hover:-translate-y-0.5'
                    : disabled
                    ? 'px-3 text-[var(--muted)] opacity-35 cursor-not-allowed'
                    : 'px-3 text-[var(--muted)] hover:bg-[var(--subtle-strong)] hover:text-[var(--ink)] hover:-translate-y-0.5'
                }`}
              >
                {completed && !active ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0 group-hover:scale-110 transition-transform" />
                ) : (
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                      active ? '' : 'group-hover:-rotate-12 group-hover:scale-110'
                    }`}
                  />
                )}
                <span className={active ? 'inline animate-pop' : 'hidden md:inline'}>
                  {step.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
