import React, { useRef, useState } from 'react';
import { Play, Pause, Rewind, FastForward, Volume2, VolumeX } from 'lucide-react';

interface UniversalScrubPlayerProps {
  src: string;
  poster?: string;
  accentColor?: string;
  autoPlay?: boolean;
  className?: string;
}

export default function UniversalScrubPlayer({
  src,
  poster,
  accentColor = '#10b981',
  autoPlay = true,
  className = 'w-full h-full',
}: UniversalScrubPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(Boolean(autoPlay));
  const [isMuted, setIsMuted] = useState(false);
  const [curSec, setCurSec] = useState(0);
  const [durSec, setDurSec] = useState(0);

  const fmt = (s: number) => {
    if (!Number.isFinite(s) || s < 0) return '00:00';
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = Math.floor(s % 60);
    return h > 0
      ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
      : `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };

  const syncTime = () => {
    const v = videoRef.current;
    if (!v) return;
    setCurSec(v.currentTime || 0);
    if (Number.isFinite(v.duration) && v.duration > 0) setDurSec(v.duration);
  };

  const seekTo = (next: number) => {
    const v = videoRef.current;
    if (!v) return;
    const max = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : durSec || 999999;
    const clamped = Math.max(0, Math.min(max, next));
    v.currentTime = clamped;
    setCurSec(clamped);
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      v.pause();
      setIsPlaying(false);
    }
  };

  return (
    <div className={`flex flex-col bg-black ${className}`}>
      <div className="relative flex-1 min-h-0 bg-black">
        <video
          ref={videoRef}
          key={src}
          src={src}
          poster={poster || undefined}
          preload="metadata"
          controls
          autoPlay={autoPlay}
          playsInline
          muted={isMuted}
          onLoadedMetadata={syncTime}
          onDurationChange={syncTime}
          onTimeUpdate={syncTime}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
          className="w-full h-full object-contain bg-black"
        />
      </div>
      <div className="px-3.5 py-2.5 bg-[#070a12] border-t border-white/10 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={togglePlay}
          style={{ backgroundColor: accentColor }}
          className="cursor-pointer px-3 py-1.5 rounded-lg text-black font-mono text-[11px] font-black uppercase flex items-center gap-1"
        >
          {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          {isPlaying ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          onClick={() => seekTo(curSec - 10)}
          className="cursor-pointer px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-mono text-[11px] font-bold flex items-center gap-1"
          title="Rewind 10 seconds"
        >
          <Rewind className="w-3.5 h-3.5" /> -10s
        </button>
        <button
          type="button"
          onClick={() => seekTo(curSec + 10)}
          className="cursor-pointer px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-mono text-[11px] font-bold flex items-center gap-1"
          title="Fast-forward 10 seconds"
        >
          +10s <FastForward className="w-3.5 h-3.5" />
        </button>
        <span className="text-[11px] font-mono text-slate-300 w-12 text-right">{fmt(curSec)}</span>
        <input
          type="range"
          min={0}
          max={durSec > 0 ? durSec : 100}
          step={0.1}
          value={durSec > 0 ? curSec : 0}
          onChange={(e) => seekTo(Number(e.target.value))}
          style={{ accentColor }}
          aria-label="Scrub video timeline"
          className="flex-1 min-w-[120px] h-2 bg-white/15 rounded-lg appearance-none cursor-pointer"
        />
        <span className="text-[11px] font-mono text-slate-400 w-12">{fmt(durSec)}</span>
        <button
          type="button"
          onClick={() => {
            const next = !isMuted;
            setIsMuted(next);
            if (videoRef.current) videoRef.current.muted = next;
          }}
          className="cursor-pointer p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300"
          title={isMuted ? 'Unmute' : 'Mute'}
        >
          {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}
