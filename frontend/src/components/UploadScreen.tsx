import { useState, useRef } from 'react';
import {
  Upload,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import type { Project } from '../types';

interface UploadScreenProps {
  project: Project;
  samples: { filename: string; name: string; url: string }[];
  onUploadFile: (file: File) => Promise<void>;
  onSelectSample: (filename: string) => Promise<void>;
  onContinue: () => void;
}

export function UploadScreen({
  project,
  samples,
  onUploadFile,
  onSelectSample,
  onContinue,
}: UploadScreenProps) {
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    setError(null);
    setUploading(true);
    try {
      await onUploadFile(file);
    } catch (err: any) {
      setError(err?.response?.data?.detail || err?.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  };

  const qs = project.quality_status;

  return (
    <div className="w-full space-y-8">
      {/* Header */}
      <div className="animate-fade-up flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[var(--accent-text)]">Step 02 · Upload</p>
          <h2 className="font-display font-bold text-3xl sm:text-4xl text-[var(--ink)]">
            Exterior photo
          </h2>
        </div>

        {project.original_image_path && (
          <button
            onClick={onContinue}
            className="group inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[#FF551A] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold cursor-pointer shadow-[0_10px_26px_-8px_rgba(255,85,26,0.6)] hover:-translate-y-0.5"
          >
            Map surfaces
            <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
          </button>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,image/jpeg,image/png"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f);
        }}
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        <div className="animate-fade-up delay-1 xl:col-span-8 space-y-4">
          {!project.original_image_path ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`relative min-h-[440px] rounded-3xl border-2 border-dashed overflow-hidden flex flex-col items-center justify-center p-10 text-center cursor-pointer transition-all group ${
                dragging
                  ? 'border-[#FF551A] bg-[var(--accent-soft)] scale-[1.01]'
                  : 'border-[var(--line-strong)] bg-[var(--card)] hover:border-[#FF551A]/50'
              }`}
              style={{ boxShadow: 'var(--shadow-card)' }}
            >
              {(dragging || uploading) && (
                <div className="pointer-events-none absolute inset-x-0 h-20 soft-scan-beam" />
              )}

              <div className="w-16 h-16 rounded-2xl bg-[var(--accent-soft)] border border-[#FF551A]/20 flex items-center justify-center mb-5 group-hover:-translate-y-1 group-hover:rotate-3 transition-transform">
                <Upload className={`w-6 h-6 text-[#FF551A] ${uploading ? 'animate-bounce' : ''}`} />
              </div>

              <p className="font-display font-bold text-xl sm:text-2xl text-[var(--ink)]">
                {uploading ? 'Checking image quality…' : 'Drop your house photo here'}
              </p>
              <p className="text-sm text-[var(--muted)] mt-2">
                or click to browse · JPG or PNG up to 15 MB
              </p>
              <p className="text-xs text-[var(--muted)] opacity-75 mt-6">
                Best results with a front-facing daylight photo
              </p>
            </div>
          ) : (
            <div className="panel-surface p-4 sm:p-5 space-y-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--muted)]">Source image</span>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="pill-ghost inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${uploading ? 'animate-spin' : ''}`} />
                  {uploading ? 'Uploading…' : 'Replace'}
                </button>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDrop}
                className={`relative rounded-2xl drafting-surface p-3 sm:p-4 flex items-center justify-center max-h-[540px] border overflow-hidden ${
                  dragging ? 'border-[#FF551A]' : 'border-[var(--line)]'
                }`}
              >
                {uploading && <div className="pointer-events-none absolute inset-x-0 h-20 soft-scan-beam z-10" />}
                <img
                  src={project.original_image_path}
                  alt="Uploaded house"
                  className="max-h-[490px] w-auto rounded-xl object-contain"
                />
              </div>

              {qs && (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded-xl bg-[var(--subtle)] border border-[var(--line)] px-4 py-3">
                      <p className="text-[11px] text-[var(--muted)]">Resolution</p>
                      <p className="font-mono-tech text-sm font-semibold text-[var(--ink)] mt-0.5">
                        {qs.resolution}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[var(--subtle)] border border-[var(--line)] px-4 py-3">
                      <p className="text-[11px] text-[var(--muted)]">Brightness</p>
                      <p className="font-mono-tech text-sm font-semibold text-[var(--ink)] mt-0.5">
                        {qs.brightness} / 255
                      </p>
                    </div>
                    <div className="rounded-xl bg-[var(--subtle)] border border-[var(--line)] px-4 py-3">
                      <p className="text-[11px] text-[var(--muted)]">Sharpness</p>
                      <p className="font-mono-tech text-sm font-semibold text-[var(--ink)] mt-0.5">
                        {qs.sharpness}
                      </p>
                    </div>
                  </div>

                  <div
                    className={`animate-pop p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                      qs.status === 'good'
                        ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-200'
                        : 'bg-[#FF551A]/10 border-[#FF551A]/30 text-orange-800 dark:text-orange-100'
                    }`}
                  >
                    {qs.status === 'good' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-[#FF551A] shrink-0 mt-0.5" />
                    )}
                    <div>
                      <p className="font-semibold">{qs.message}</p>
                      {qs.warnings?.length > 0 && (
                        <ul className="list-disc list-inside mt-1 space-y-0.5 opacity-90">
                          {qs.warnings.map((w, i) => (
                            <li key={i}>{w}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="animate-pop flex items-start gap-3 p-4 rounded-xl bg-red-500/10 border border-red-500/25 text-red-700 dark:text-red-200 text-sm">
              <XCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-500" />
              <div>
                <p className="font-semibold">Upload failed</p>
                <p className="text-xs mt-0.5 opacity-90">{error}</p>
              </div>
            </div>
          )}
        </div>

        {/* Sample Homes */}
        <aside className="animate-fade-up delay-2 xl:col-span-4 space-y-5">
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-[var(--muted)]">Try a sample home</h3>
            <div className="space-y-3.5">
              {samples.map((s) => (
                <button
                  key={s.filename}
                  onClick={() => onSelectSample(s.filename)}
                  className="group w-full text-left panel-surface panel-sheen overflow-hidden cursor-pointer block hover:border-[#FF551A]/40 hover:-translate-y-1 transition-all"
                >
                  <div className="aspect-[16/9] overflow-hidden bg-[var(--stage-bg)]">
                    <img
                      src={s.url}
                      alt={s.name}
                      className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between">
                    <p className="text-sm font-semibold text-[var(--ink)]">{s.name}</p>
                    <ArrowRight className="w-4 h-4 text-[var(--muted)] group-hover:text-[#FF551A] group-hover:translate-x-1 transition-all" />
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="panel-surface p-5 space-y-2 text-xs text-[var(--muted)] leading-relaxed">
            <p className="font-semibold text-[var(--ink)]">Quick tips</p>
            <p>Stand squarely in front of the facade to minimize distortion.</p>
            <p>Even daylight gives the most natural material previews.</p>
            <p>Keep a door visible if you want to calibrate exact dimensions.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
