import React, { useState, useRef, useEffect } from 'react';
import { X, Play, Film, Tv, Captions, Globe, ShieldCheck, Layers, Gamepad2, ExternalLink, Sparkles } from 'lucide-react';

export type InspectorPlatform = 'HekticTV' | 'ArcHaven' | 'MVN' | 'StreamShare' | 'Kreation';

interface ProductionInspectorProps {
  open: boolean;
  platform: InspectorPlatform;
  production: any | null;
  onClose: () => void;
}

const THEME_MAP: Record<InspectorPlatform, {
  brand: string;
  border: string;
  badgeBg: string;
  accentText: string;
  glow: string;
}> = {
  HekticTV: {
    brand: 'HEKTIC TV STUDIO INSPECTOR',
    border: 'border-red-600',
    badgeBg: 'bg-red-600 text-white',
    accentText: 'text-red-500',
    glow: 'shadow-[0_0_60px_rgba(220,38,38,0.45)]',
  },
  ArcHaven: {
    brand: 'ARCHAVEN AI CINEMA INSPECTOR',
    border: 'border-cyan-500/80',
    badgeBg: 'bg-cyan-500 text-black',
    accentText: 'text-cyan-400',
    glow: 'shadow-[0_0_55px_rgba(6,182,212,0.3)]',
  },
  MVN: {
    brand: 'MVN SYNDICATION INSPECTOR',
    border: 'border-pink-500/80',
    badgeBg: 'bg-pink-500 text-white',
    accentText: 'text-pink-400',
    glow: 'shadow-[0_0_55px_rgba(236,72,153,0.3)]',
  },
  StreamShare: {
    brand: 'STREAMSHARE CLIENT VAULT INSPECTOR',
    border: 'border-emerald-500/80',
    badgeBg: 'bg-emerald-500 text-black',
    accentText: 'text-emerald-400',
    glow: 'shadow-[0_0_55px_rgba(16,185,129,0.3)]',
  },
  Kreation: {
    brand: 'KREATION GAME BUILD INSPECTOR',
    border: 'border-purple-500/80',
    badgeBg: 'bg-purple-500 text-white',
    accentText: 'text-purple-400',
    glow: 'shadow-[0_0_55px_rgba(168,85,247,0.3)]',
  },
};

export const ProductionInspectorModal: React.FC<ProductionInspectorProps> = ({
  open,
  platform,
  production,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playMode, setPlayMode] = useState<'episode' | 'trailer'>('episode');
  const [selectedEpIdx, setSelectedEpIdx] = useState<number>(0);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [ccEnabled, setCcEnabled] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<'episodes' | 'metadata' | 'avails'>('episodes');

  const raw = production?.extra ? { ...production.extra, ...production } : (production || {});
  const episodes: any[] = Array.isArray(raw.episodes) ? raw.episodes : [];
  const isSeries = Boolean(raw.isSeries || raw.type === 'series' || raw.productionFormat === 'series' || episodes.length > 0);

  useEffect(() => {
    setSelectedEpIdx(0);
    setSelectedSeason(Number(episodes[0]?.seasonNumber) || 1);
    setPlayMode('episode');
    setActiveTab(isSeries ? 'episodes' : 'metadata');
  }, [production?.id]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !vid.textTracks) return;
    for (let i = 0; i < vid.textTracks.length; i++) {
      vid.textTracks[i].mode = ccEnabled ? 'showing' : 'disabled';
    }
  }, [ccEnabled, selectedEpIdx, playMode]);

  if (!open || !production) return null;

  const theme = THEME_MAP[platform];
  const seasons = Array.from(new Set(episodes.map((e) => Number(e.seasonNumber) || 1))).sort((a, b) => a - b);
  const filteredEps = seasons.length > 1
    ? episodes.filter((e) => (Number(e.seasonNumber) || 1) === selectedSeason)
    : episodes;

  const currentEp = isSeries && filteredEps.length > 0 ? (filteredEps[selectedEpIdx] || filteredEps[0]) : null;
  const trailerUrl = raw.trailerUrl || raw.promoVideoUrl || '';
  const mainVideoUrl = currentEp?.videoUrl || raw.videoUrl || raw.streamUrl || trailerUrl || '';
  const activeSrc = playMode === 'trailer' && trailerUrl ? trailerUrl : mainVideoUrl;
  const activePoster = currentEp?.thumbnail || raw.posterUrl || raw.thumbnail || raw.coverUrl || '';
  const activeCaption = playMode === 'episode' ? (currentEp?.captionUrl || raw.captionUrl || '') : '';
  const title = raw.title || raw.songTitle || 'Untitled Production';
  const creator = raw.creator || raw.submittedBy || raw.primaryArtist || raw.developerStudio || '@TICKER';
  const category = raw.genre || raw.category || platform;
  const sku = raw.sku || raw.id || 'VERIFIED';

  return (
    <div className="fixed inset-0 z-50 bg-black/92 backdrop-blur-md flex items-center justify-center p-3 md:p-6 overflow-y-auto">
      <div className={`w-full max-w-6xl bg-[#09090d] border-2 ${theme.border} ${theme.glow} rounded-2xl overflow-hidden flex flex-col max-h-[92vh]`}>
        <div className="px-6 py-4 bg-zinc-950 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className={`px-2.5 py-1 rounded text-[10px] font-mono font-black uppercase tracking-widest ${theme.badgeBg}`}>
              {theme.brand}
            </span>
            <span className="font-mono text-xs text-amber-400 font-bold">SKU: {sku}</span>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              ● {String(raw.status || 'LIVE').toUpperCase()}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-red-600 text-zinc-300 hover:text-white font-mono text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
          >
            <X className="w-4 h-4" /> CLOSE INSPECTOR
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-3">
              <div className="relative aspect-video bg-black rounded-xl overflow-hidden border border-white/15">
                {activeSrc ? (
                  <video
                    ref={videoRef}
                    key={activeSrc}
                    src={activeSrc}
                    poster={activePoster}
                    crossOrigin="anonymous"
                    controls
                    autoPlay
                    playsInline
                    className="w-full h-full object-contain bg-black"
                  >
                    {activeCaption && (
                      <track
                        kind="subtitles"
                        src={activeCaption}
                        srcLang={raw.captionLang || 'en'}
                        label="English [CC]"
                        default={ccEnabled}
                      />
                    )}
                  </video>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-zinc-400 p-6 text-center">
                    {platform === 'Kreation' ? <Gamepad2 className="w-12 h-12 mb-2 text-purple-400" /> : <Film className="w-12 h-12 mb-2" />}
                    <p className="text-sm font-bold text-white">{title}</p>
                    <p className="text-xs text-zinc-500 mt-1">Verified Production Asset Package</p>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-950 p-3 rounded-xl border border-white/10">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPlayMode('episode')}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold uppercase flex items-center gap-1.5 cursor-pointer transition ${
                      playMode === 'episode' ? theme.badgeBg : 'bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5" />
                    {isSeries && currentEp
                      ? `S${currentEp.seasonNumber || 1}:E${currentEp.episodeNumber} — ${currentEp.title}`
                      : 'Master Feature'}
                  </button>

                  {trailerUrl && (
                    <button
                      type="button"
                      onClick={() => setPlayMode('trailer')}
                      className={`px-3.5 py-2 rounded-lg text-xs font-bold uppercase flex items-center gap-1.5 cursor-pointer transition ${
                        playMode === 'trailer' ? 'bg-amber-400 text-black font-black' : 'bg-zinc-900 text-amber-300 border border-amber-500/30 hover:bg-zinc-800'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {raw.trailerTitle || 'Official Trailer'}
                    </button>
                  )}
                </div>

                {activeCaption && (
                  <button
                    type="button"
                    onClick={() => setCcEnabled((c) => !c)}
                    className={`px-3 py-2 rounded-lg font-mono text-xs font-bold uppercase flex items-center gap-1.5 border cursor-pointer ${
                      ccEnabled ? 'bg-white text-black border-white' : 'bg-zinc-900 text-zinc-400 border-zinc-700'
                    }`}
                  >
                    <Captions className="w-3.5 h-3.5" />
                    {ccEnabled ? 'CC ON' : 'CC OFF'}
                  </button>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 bg-zinc-950 border border-white/10 rounded-xl p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-start gap-4">
                  {(raw.verticalPosterUrl || activePoster) && (
                    <img
                      src={raw.verticalPosterUrl || activePoster}
                      alt={title}
                      className="w-20 aspect-[2/3] object-cover rounded-lg border border-white/20 shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded bg-white/10 ${theme.accentText}`}>
                        {category}
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-900 text-zinc-300 border border-white/10">
                        {raw.contentRating || 'TV-MA'}
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-900 text-zinc-300 border border-white/10">
                        {raw.releaseYear || '2026'}
                      </span>
                    </div>
                    <h2 className="text-xl font-black text-white leading-tight">{title}</h2>
                    <p className="text-xs font-mono text-zinc-400 mt-0.5">Creator: {creator}</p>
                  </div>
                </div>

                <p className="text-xs text-zinc-300 leading-relaxed line-clamp-4">
                  {raw.synopsis || raw.description || 'Verified production syndicated via Innova Master Brain.'}
                </p>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10 text-[11px]">
                  <div className="p-2.5 rounded-lg bg-zinc-900/80">
                    <span className="text-zinc-500 block text-[10px] uppercase font-mono">Format</span>
                    <span className="text-white font-bold">
                      {isSeries ? `Series (${seasons.length || 1}S • ${episodes.length} Eps)` : (platform === 'Kreation' ? 'Playable Build' : 'Standalone Master')}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-zinc-900/80">
                    <span className="text-zinc-500 block text-[10px] uppercase font-mono">Subtitles</span>
                    <span className="text-emerald-400 font-bold">
                      {raw.captionUrl || episodes.some((e) => e.captionUrl) ? 'WebVTT Captions [CC]' : 'Standard Audio'}
                    </span>
                  </div>
                  {raw.handshakeCode && (
                    <div className="col-span-2 p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between">
                      <span className="text-emerald-300 text-[10px] font-mono uppercase font-bold">Friend &amp; Family Share Pass</span>
                      <span className="font-mono text-sm font-black text-white tracking-widest">{raw.handshakeCode}</span>
                    </div>
                  )}
                  {raw.buildUrl && (
                    <a
                      href={raw.buildUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="col-span-2 p-2.5 rounded-lg bg-purple-500/15 border border-purple-500/40 text-purple-300 text-xs font-bold flex items-center justify-center gap-2 hover:bg-purple-500/25"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Launch Cloud Game Build
                    </a>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-white/10 flex items-center justify-between text-[11px] font-mono text-zinc-400">
                <span>Audio: {raw.audioMix || 'Stereo 2.0'}</span>
                <span>Ratio: {raw.aspectRatio || '16:9 HD'}</span>
              </div>
            </div>
          </div>

          <div className="border-t border-white/10 pt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {isSeries && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('episodes')}
                    className={`px-4 py-2 rounded-lg text-xs font-bold uppercase flex items-center gap-1.5 cursor-pointer ${
                      activeTab === 'episodes' ? theme.badgeBg : 'bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" /> Episodes ({filteredEps.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveTab('metadata')}
                  className={`px-4 py-2 rounded-lg text-xs font-bold uppercase flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'metadata' ? theme.badgeBg : 'bg-zinc-900 text-zinc-400 hover:text-white'
                  }`}
                >
                  <Tv className="w-3.5 h-3.5" /> Credits &amp; Specs
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('avails')}
                  className={`px-4 py-2 rounded-lg text-xs font-bold uppercase flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'avails' ? theme.badgeBg : 'bg-zinc-900 text-zinc-400 hover:text-white'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" /> Distribution &amp; Avails
                </button>
              </div>

              {isSeries && seasons.length > 1 && (
                <select
                  value={selectedSeason}
                  onChange={(e) => {
                    setSelectedSeason(Number(e.target.value));
                    setSelectedEpIdx(0);
                  }}
                  className="bg-zinc-900 text-white border border-white/20 rounded-lg px-3 py-1.5 text-xs font-mono font-bold"
                >
                  {seasons.map((s) => (
                    <option key={s} value={s}>Season {s}</option>
                  ))}
                </select>
              )}
            </div>

            {activeTab === 'episodes' && isSeries && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredEps.map((ep, idx) => {
                  const isCurrent = playMode === 'episode' && selectedEpIdx === idx;
                  return (
                    <button
                      key={ep.id || idx}
                      type="button"
                      onClick={() => {
                        setSelectedEpIdx(idx);
                        setPlayMode('episode');
                      }}
                      className={`flex items-start gap-3.5 p-3.5 rounded-xl border-2 text-left transition cursor-pointer ${
                        isCurrent ? `${theme.border} bg-white/[0.06]` : 'border-white/10 bg-zinc-950 hover:border-white/30'
                      }`}
                    >
                      <div className="relative w-32 aspect-video rounded-lg overflow-hidden bg-black shrink-0 border border-white/10">
                        {ep.thumbnail && <img src={ep.thumbnail} alt={ep.title} className="w-full h-full object-cover" />}
                        <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                          <Play className="w-5 h-5 text-white" />
                        </div>
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`font-mono text-[10px] font-black uppercase ${theme.accentText}`}>
                            S{ep.seasonNumber || 1}:E{ep.episodeNumber || idx + 1} • {ep.sku || ep.id}
                          </span>
                          {ep.captionUrl && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[9px] font-bold">
                              CC
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-bold text-white truncate">{ep.title}</p>
                        <p className="text-[11px] text-zinc-400 line-clamp-2">{ep.synopsis || raw.synopsis}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {activeTab === 'metadata' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-4 rounded-xl bg-zinc-950 border border-white/10 space-y-1">
                  <span className="text-[10px] font-mono uppercase text-zinc-500">Director / Producer</span>
                  <p className="text-white font-bold">{raw.director || raw.producers || creator}</p>
                </div>
                <div className="p-4 rounded-xl bg-zinc-950 border border-white/10 space-y-1">
                  <span className="text-[10px] font-mono uppercase text-zinc-500">Cast / Featured Talent</span>
                  <p className="text-white font-bold">{raw.cast || raw.featuredArtists || creator}</p>
                </div>
                <div className="p-4 rounded-xl bg-zinc-950 border border-white/10 space-y-1">
                  <span className="text-[10px] font-mono uppercase text-zinc-500">Copyright &amp; Language</span>
                  <p className="text-white font-bold">{raw.copyrightHolder || `© 2026 ${creator}`} ({raw.language || 'en-US'})</p>
                </div>
              </div>
            )}

            {activeTab === 'avails' && (
              <div className="p-4 rounded-xl bg-zinc-950 border border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="w-5 h-5 text-emerald-400" />
                  <div>
                    <p className="font-bold text-white">Chain-of-Title &amp; Amazon Fire TV Syndication Active</p>
                    <p className="text-zinc-400">
                      Territories: {Array.isArray(raw.territories) ? raw.territories.join(', ') : 'WORLDWIDE (US, GB, EU, CA)'}
                    </p>
                  </div>
                </div>
                <span className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 font-mono font-bold text-white uppercase">
                  License: {raw.pricingModel || 'Included w/ @NODE'}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
