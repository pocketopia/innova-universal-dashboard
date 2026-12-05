import mvnLogoImg from '../../assets/platforms/mvn_logo.png';
import { ProductionInspectorModal } from '../ProductionInspectorModal';
import UniversalScrubPlayer from '../UniversalScrubPlayer';
import { resolveMediaVaultUrl, saveGlobalSubmission, getStoredGlobalSubmissions, uploadVideoAndEnsureFirstFrameThumbnail } from '../../lib/mediaVault';
import { submitContent, fetchEcosystemContent } from '../../lib/apiClient';
import { checkPioneerLifetimeStatus, PIONEER_LIFETIME_CAP } from '../../lib/pioneerLifetimeRegistry';
import DraftExitGuardModal from '../DraftExitGuardModal';
import {
  savePlatformDraftMeta,
  loadPlatformDraftMeta,
  saveDraftBinaryFiles,
  loadDraftBinaryFiles,
  clearPlatformDraft,
} from '../../lib/draftVault';
import React, { useState } from 'react';
import {
  Music,
  Film,
  ChevronLeft,
  Clock,
  BarChart3,
  Lock,
  ExternalLink,
  Info,
  Play,
  X,
  CheckCircle2,
  Upload
} from 'lucide-react';

interface MusicVideoSubmission {
  id: string;
  songTitle: string;
  primaryArtist: string;
  genre?: string;
  duration?: string;
  status: 'draft' | 'pending_qc' | 'qc_passed' | 'syndicated' | 'flagged' | 'rejected';
  submittedAt: string;
  thumbnail?: string;
  videoUrl?: string;
  director?: string;
  featuredArtists?: string;
  cast?: string;
  copyrightHolder?: string;
  language?: string;
  releaseYear?: string;
  rating?: string;
  description?: string;
  mvnCanonicalUrl?: string;
}

const VERIFIED_MVN_BROADCASTS: MusicVideoSubmission[] = [];

type TabType = 'dashboard' | 'vault';

interface MVNDashboardProps {
  userNode: any;
  onBack: () => void;
  submissions: any[];
  setSubmissions: any;
}

export default function MVNDashboard({ userNode, onBack, submissions, setSubmissions }: MVNDashboardProps) {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'submit' | 'vault'>(() => {
    try {
      return new URLSearchParams(window.location.search).get('platform')?.toLowerCase() === 'mvn' ? 'submit' : 'dashboard';
    } catch { return 'dashboard'; }
  });
  const [showSubmitInfo, setShowSubmitInfo] = useState(false);
  const [previewVideo, setPreviewVideo] = useState<MusicVideoSubmission | null>(null);
  const [resolvedVideoUrl, setResolvedVideoUrl] = useState<string>('');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadArtist, setUploadArtist] = useState('');
  const [uploadGenre, setUploadGenre] = useState('Rock');
  const [uploadDirector, setUploadDirector] = useState('');
  const [uploadFeaturedTalent, setUploadFeaturedTalent] = useState('');
  const [uploadCopyright, setUploadCopyright] = useState('');
  const [uploadLanguage, setUploadLanguage] = useState('en-US');
  const [uploadReleaseYear, setUploadReleaseYear] = useState('2026');
  const [uploadRating, setUploadRating] = useState('TV-MA');
  const [uploadDescription, setUploadDescription] = useState('');
  const [uploadVideoFile, setUploadVideoFile] = useState<File | null>(null);
  const [uploadVideoUrlInput, setUploadVideoUrlInput] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [mvnUploadPct, setMvnUploadPct] = useState<number>(0);
  const [mvnUploadMbText, setMvnUploadMbText] = useState<string>('');
  const [showMvnPaywall, setShowMvnPaywall] = useState<boolean>(false);
  const [uploadSuccessMsg, setUploadSuccessMsg] = useState('');
  const [remoteMvnList, setRemoteMvnList] = useState<MusicVideoSubmission[]>([]);
  const [showExitGuard, setShowExitGuard] = useState(false);

  const hasUnsavedDraft = Boolean(
    uploadTitle.trim() || uploadArtist.trim() || uploadVideoFile || uploadVideoUrlInput.trim()
  );

  React.useEffect(() => {
    let mounted = true;
    fetchEcosystemContent('MVN').then((items: any[]) => {
      if (!mounted || !Array.isArray(items)) return;
      setRemoteMvnList(
        items.map((x: any) => ({
          id: x.id,
          songTitle: x.songTitle || x.title || 'Untitled Track',
          primaryArtist: x.primaryArtist || x.creator || '@ARTIST',
          genre: x.genre || 'Pop Hits',
          duration: x.duration || '3:45',
          status: (x.status === 'approved' ? 'syndicated' : x.status || 'syndicated') as any,
          submittedAt: x.submittedAt || new Date().toISOString(),
          thumbnail: x.posterUrl || x.thumbnail || '',
          videoUrl: x.videoUrl || '',
          director: x.director || x.producers || '',
          featuredArtists: x.featuredArtists || x.cast || '',
          cast: x.cast || x.featuredArtists || '',
          copyrightHolder: x.copyrightHolder || '',
          language: x.language || 'en-US',
          releaseYear: x.releaseYear || '2026',
          rating: x.rating || 'TV-MA',
          description: x.description || '',
          mvnCanonicalUrl: x.mvnCanonicalUrl || `https://innovaecosystems.com/?platform=mvn&track=${x.id}`,
        }))
      );
    }).catch(() => {});

    (async () => {
      const meta = loadPlatformDraftMeta<any>('MVN');
      const files = await loadDraftBinaryFiles('MVN');
      if (!mounted || !meta) return;
      if (meta.uploadTitle || meta.uploadArtist || files.uploadVideoFile) {
        setUploadTitle(meta.uploadTitle || '');
        setUploadArtist(meta.uploadArtist || '');
        setUploadGenre(meta.uploadGenre || 'Rock');
        setUploadVideoUrlInput(meta.uploadVideoUrlInput || '');
        if (files.uploadVideoFile) setUploadVideoFile(files.uploadVideoFile);
        setActiveTab('submit');
        setUploadSuccessMsg(`✓ Restored saved music video draft "${meta.uploadTitle || 'Untitled Track'}"`);
      }
    })();
    return () => { mounted = false; };
  }, []);

  React.useEffect(() => {
    if (hasUnsavedDraft) {
      savePlatformDraftMeta('MVN', { uploadTitle, uploadArtist, uploadGenre, uploadVideoUrlInput });
      saveDraftBinaryFiles('MVN', { uploadVideoFile });
    }
  }, [uploadTitle, uploadArtist, uploadGenre, uploadVideoUrlInput, uploadVideoFile, hasUnsavedDraft]);

  const handleGuardedBack = () => {
    if (isUploading || hasUnsavedDraft) {
      setShowExitGuard(true);
      return;
    }
    onBack();
  };

  React.useEffect(() => {
    if (previewVideo?.videoUrl) {
      resolveMediaVaultUrl(previewVideo.videoUrl).then(url => setResolvedVideoUrl(url || previewVideo.videoUrl || ''));
    } else {
      setResolvedVideoUrl('');
    }
  }, [previewVideo]);

  const handleMvnUploadSubmit = async (e: React.FormEvent) => {
    const activeHandle = localStorage.getItem('innova-username') || '@TICKER';
    const pioneer = checkPioneerLifetimeStatus(activeHandle);
    const freeCap = 1024 * 1024 * 1024;
    const incomingBytes = uploadVideoFile ? uploadVideoFile.size : 0;
    if (!pioneer.isLifetimeFree && incomingBytes > freeCap) {
      e.preventDefault();
      setShowMvnPaywall(true);
      setUploadSuccessMsg(`Free 1.00 GB Artist Vault limit reached (First ${PIONEER_LIFETIME_CAP} Pioneer artists get Lifetime Max Space).`);
      return;
    }
    setMvnUploadPct(0);
    setMvnUploadMbText('');
    e.preventDefault();
    if (!uploadTitle.trim() || !uploadArtist.trim()) return;
    setIsUploading(true);
    try {
      const { videoUrl: finalVideoUrl, thumbnailUrl: autoThumb, durationLabel } = await uploadVideoAndEnsureFirstFrameThumbnail('MVN', uploadVideoUrlInput, uploadVideoFile, '');
      if (!finalVideoUrl) {
        setUploadSuccessMsg('Error: Attach an MP4 music video file or paste a direct HTTPS stream URL.');
        return;
      }
      const hasVipInvite = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('vip') === '1';
      const isOperator = /^@?TICKER(TWIZTED)?$/i.test(userNode?.handle || '') || hasVipInvite;
      const newId = `MVN-${Date.now().toString().slice(-6)}`;
      const newItem: any = {
        id: newId,
        tenant: 'MVN',
        type: 'video',
        title: uploadTitle.trim(),
        songTitle: uploadTitle.trim(),
        creator: uploadArtist.trim(),
        primaryArtist: uploadArtist.trim(),
        genre: uploadGenre,
        duration: durationLabel || '3:45',
        status: isOperator ? 'approved' : 'pending',
        submittedAt: new Date().toISOString(),
        thumbnail: autoThumb,
        posterUrl: autoThumb,
        videoUrl: finalVideoUrl,
        director: uploadDirector.trim() || uploadArtist.trim(),
        producers: uploadDirector.trim() || uploadArtist.trim(),
        featuredArtists: uploadFeaturedTalent.trim() || uploadArtist.trim(),
        cast: uploadFeaturedTalent.trim() || uploadArtist.trim(),
        copyrightHolder: uploadCopyright.trim() || `© ${uploadReleaseYear || '2026'} ${uploadArtist.trim()}`,
        language: uploadLanguage.trim() || 'en-US',
        releaseYear: uploadReleaseYear.trim() || '2026',
        rating: uploadRating || 'TV-MA',
        description: uploadDescription.trim() || `Official music video by ${uploadArtist.trim()}, syndicated live via Music Video Network (MVN).`,
        mvnSubmissionId: newId,
        mvnCanonicalUrl: `https://innovaecosystems.com/?platform=mvn&track=${newId}`
      };
      await submitContent(newItem);
      saveGlobalSubmission(newItem);
      if (typeof setSubmissions === 'function') {
        setSubmissions((prev: any[]) => [newItem, ...(Array.isArray(prev) ? prev.filter((p: any) => String(p?.id) !== String(newId)) : [])]);
      }
      await clearPlatformDraft('MVN');
      setRemoteMvnList(prev => [{ id: newId, songTitle: newItem.songTitle, primaryArtist: newItem.primaryArtist, genre: newItem.genre, duration: newItem.duration, status: 'syndicated', submittedAt: newItem.submittedAt, thumbnail: autoThumb, videoUrl: finalVideoUrl }, ...prev]);
      setUploadTitle('');
      setUploadArtist('');
      setUploadDirector('');
      setUploadFeaturedTalent('');
      setUploadCopyright('');
      setUploadDescription('');
      setUploadVideoFile(null);
      setUploadVideoUrlInput('');
      setActiveTab('vault');
      setUploadSuccessMsg(isOperator ? '✓ Published LIVE to MVN Fire TV, Fire Tablet & Web!' : '✓ Submitted to Admin Command Deck for approval!');
    } catch (err: any) {
      setUploadSuccessMsg(`Upload error: ${err?.message || 'Check stream URL or network'}`);
    } finally {
      setIsUploading(false);
    }
  };
  const storedMvn = getStoredGlobalSubmissions().filter(x => x.tenant === 'MVN').map(x => ({
    id: x.id,
    songTitle: x.title,
    primaryArtist: x.creator,
    genre: x.genre || 'Music Video',
    duration: (x as any).duration || '3:45',
    status: (x.status === 'approved' ? 'syndicated' : x.status) as any,
    submittedAt: x.submittedAt,
    thumbnail: x.thumbnail,
    videoUrl: x.videoUrl,
    director: (x as any).director || '',
    featuredArtists: (x as any).featuredArtists || '',
    cast: (x as any).cast || '',
    copyrightHolder: (x as any).copyrightHolder || '',
    language: (x as any).language || 'en-US',
    releaseYear: (x as any).releaseYear || '2026',
    rating: (x as any).rating || 'TV-MA',
    description: (x as any).description || '',
    mvnCanonicalUrl: `https://innovaecosystems.com/?platform=mvn&track=${x.id}`
  }));
  const displaySubmissions: MusicVideoSubmission[] = (() => {
    const map = new Map<string, MusicVideoSubmission>();
    [...remoteMvnList, ...storedMvn, ...VERIFIED_MVN_BROADCASTS].forEach(item => {
      if (item?.id && !map.has(item.id)) map.set(item.id, item);
    });
    return Array.from(map.values());
  })();

  const getStatusColor = (status?: string) => {
    switch (status) {
      case 'syndicated': return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20';
      case 'qc_passed': return 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20';
      case 'pending_qc': return 'text-amber-400 bg-amber-500/10 border-amber-500/20';
      case 'flagged': return 'text-rose-400 bg-rose-500/10 border-rose-500/20';
      default: return 'text-slate-400 bg-slate-500/10 border-slate-500/20';
    }
  };

  const renderDashboard = () => (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-cyber text-sm font-bold tracking-wider text-white">STUDIO DASHBOARD</h3>
          <p className="text-[10px] text-slate-400">Music Video Network • Cross-Syndicated 24/7 to Hektic TV Music</p>
        </div>
        <button
          type="button"
          onClick={() => setActiveTab('submit')}
          className="cursor-pointer bg-gradient-to-r from-red-600 to-amber-500 hover:from-red-500 hover:to-amber-400 text-white font-mono font-black text-xs uppercase tracking-widest px-5 py-2.5 rounded-xl border-2 border-red-400 shadow-[0_0_25px_rgba(220,38,38,0.45)] flex items-center gap-2 transition"
        >
          <Upload className="w-4 h-4" /> + SUBMIT MUSIC VIDEO
        </button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="glass-panel-amber rounded-xl p-4 border border-amber-500/20">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Total Submissions</p>
              <p className="text-2xl font-black text-white mt-1">{displaySubmissions.length}</p>
            </div>
            <Film className="w-8 h-8 text-amber-400" />
          </div>
        </div>
        <div className="glass-panel-amber rounded-xl p-4 border border-amber-500/20">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Syndicated Live</p>
              <p className="text-2xl font-black text-emerald-400 mt-1">
                {displaySubmissions.filter(s => s.status === 'syndicated').length}
              </p>
            </div>
            <CheckCircle2 className="w-8 h-8 text-emerald-400" />
          </div>
        </div>
        <div className="glass-panel-amber rounded-xl p-4 border border-amber-500/20">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">QC Passed</p>
              <p className="text-2xl font-black text-cyan-400 mt-1">
                {displaySubmissions.filter(s => s.status === 'qc_passed').length}
              </p>
            </div>
            <Music className="w-8 h-8 text-cyan-400" />
          </div>
        </div>
        <div className="glass-panel-amber rounded-xl p-4 border border-amber-500/20">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Pending QC</p>
              <p className="text-2xl font-black text-amber-400 mt-1">
                {displaySubmissions.filter(s => s.status === 'pending_qc').length}
              </p>
            </div>
            <Clock className="w-8 h-8 text-amber-400" />
          </div>
        </div>
      </div>
    </div>
  );

  const renderSubmitMusic = () => (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-red-500/30 pb-4">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded bg-red-600/20 border border-red-500 text-red-400 font-mono text-[10px] font-black uppercase tracking-widest mb-1.5">
            ● DIRECT CLOUD CDN INGEST • MVN + HEKTIC TV 24/7 BRIDGE
          </div>
          <h3 className="font-cyber text-lg font-black tracking-wider text-white uppercase">SUBMIT OFFICIAL MUSIC VIDEO</h3>
          <p className="text-xs text-slate-400">Upload 1080p/4K MP4 or MOV master. Approved tracks stream 24/7 on MVN and Hektic TV Music.</p>
        </div>
        <button
          type="button"
          onClick={() => setActiveTab('vault')}
          className="cursor-pointer px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-mono font-bold text-slate-300 uppercase"
        >
          View Video Vault ({displaySubmissions.length})
        </button>
      </div>

      {uploadSuccessMsg && (
        <div className={`p-4 rounded-xl border-2 font-mono text-xs font-bold flex items-center justify-between gap-4 ${
          uploadSuccessMsg.startsWith('✓')
            ? 'bg-emerald-950/60 border-emerald-500 text-emerald-300 shadow-[0_0_25px_rgba(16,185,129,0.25)]'
            : 'bg-red-950/70 border-red-500 text-red-300 shadow-[0_0_25px_rgba(220,38,38,0.35)]'
        }`}>
          <span>{uploadSuccessMsg}</span>
          {uploadSuccessMsg.startsWith('✓') && (
            <button
              type="button"
              onClick={() => setActiveTab('vault')}
              className="cursor-pointer px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-black uppercase tracking-wider shrink-0"
            >
              Open Video Vault →
            </button>
          )}
        </div>
      )}

      <form onSubmit={handleMvnUploadSubmit} className="bg-[#0b0b10] border-2 border-red-600/40 rounded-2xl p-6 md:p-8 space-y-6 shadow-[0_0_40px_rgba(220,38,38,0.12)]">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div>
            <label className="block text-[11px] font-mono font-black uppercase tracking-wider text-red-400 mb-2">Song Title *</label>
            <input
              type="text"
              required
              value={uploadTitle}
              onChange={(e) => setUploadTitle(e.target.value)}
              placeholder="e.g. Folie a Deux"
              className="w-full bg-black/80 border border-white/15 focus:border-red-500 rounded-xl px-4 py-3 text-sm text-white outline-none transition"
            />
          </div>
          <div>
            <label className="block text-[11px] font-mono font-black uppercase tracking-wider text-red-400 mb-2">Primary Artist / Band *</label>
            <input
              type="text"
              required
              value={uploadArtist}
              onChange={(e) => setUploadArtist(e.target.value)}
              placeholder="e.g. Cryptamnesia"
              className="w-full bg-black/80 border border-white/15 focus:border-red-500 rounded-xl px-4 py-3 text-sm text-white outline-none transition"
            />
          </div>
          <div>
            <label className="block text-[11px] font-mono font-black uppercase tracking-wider text-red-400 mb-2">Broadcast Channel / Genre *</label>
            <select
              value={uploadGenre}
              onChange={(e) => setUploadGenre(e.target.value)}
              className="w-full bg-black/80 border border-white/15 focus:border-red-500 rounded-xl px-4 py-3 text-sm text-white outline-none transition"
            >
              <option value="Rock">Rock &amp; Alternative</option>
              <option value="Metal">Metal &amp; Heavy</option>
              <option value="Hip Hop">Hip Hop &amp; Rap</option>
              <option value="Pop">Pop &amp; R&amp;B</option>
              <option value="Electronic">Electronic &amp; EDM</option>
              <option value="Classics">Indie &amp; Underground Classics</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-2 border-t border-white/10">
          <div>
            <label className="block text-[11px] font-mono font-black uppercase tracking-wider text-amber-400 mb-2">Director / Producer</label>
            <input
              type="text"
              value={uploadDirector}
              onChange={(e) => setUploadDirector(e.target.value)}
              placeholder="e.g. Ticker Twizted / Twizted Studios"
              className="w-full bg-black/80 border border-white/15 focus:border-red-500 rounded-xl px-4 py-3 text-sm text-white outline-none transition"
            />
          </div>
          <div>
            <label className="block text-[11px] font-mono font-black uppercase tracking-wider text-amber-400 mb-2">Cast / Featured Talent</label>
            <input
              type="text"
              value={uploadFeaturedTalent}
              onChange={(e) => setUploadFeaturedTalent(e.target.value)}
              placeholder="e.g. Cryptamnesia, Featured Guests"
              className="w-full bg-black/80 border border-white/15 focus:border-red-500 rounded-xl px-4 py-3 text-sm text-white outline-none transition"
            />
          </div>
          <div>
            <label className="block text-[11px] font-mono font-black uppercase tracking-wider text-amber-400 mb-2">Copyright / Label Line</label>
            <input
              type="text"
              value={uploadCopyright}
              onChange={(e) => setUploadCopyright(e.target.value)}
              placeholder="e.g. © 2026 Cryptamnesia / Twizted Studios"
              className="w-full bg-black/80 border border-white/15 focus:border-red-500 rounded-xl px-4 py-3 text-sm text-white outline-none transition"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div>
            <label className="block text-[11px] font-mono font-black uppercase tracking-wider text-slate-300 mb-2">Release Year</label>
            <input
              type="text"
              value={uploadReleaseYear}
              onChange={(e) => setUploadReleaseYear(e.target.value)}
              placeholder="2026"
              className="w-full bg-black/80 border border-white/15 focus:border-red-500 rounded-xl px-4 py-3 text-sm text-white outline-none transition"
            />
          </div>
          <div>
            <label className="block text-[11px] font-mono font-black uppercase tracking-wider text-slate-300 mb-2">Maturity Rating</label>
            <select
              value={uploadRating}
              onChange={(e) => setUploadRating(e.target.value)}
              className="w-full bg-black/80 border border-white/15 focus:border-red-500 rounded-xl px-4 py-3 text-sm text-white outline-none transition"
            >
              <option value="TV-MA">TV-MA (Explicit / Uncensored)</option>
              <option value="TV-14">TV-14</option>
              <option value="TV-PG">TV-PG (Clean Radio Edit)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-mono font-black uppercase tracking-wider text-slate-300 mb-2">Audio / Language</label>
            <select
              value={uploadLanguage}
              onChange={(e) => setUploadLanguage(e.target.value)}
              className="w-full bg-black/80 border border-white/15 focus:border-red-500 rounded-xl px-4 py-3 text-sm text-white outline-none transition"
            >
              <option value="en-US">English (en-US • Stereo 2.0)</option>
              <option value="es-MX">Spanish (es-MX • Stereo 2.0)</option>
              <option value="Instrumental">Instrumental / Non-Lyrical</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-mono font-black uppercase tracking-wider text-amber-400 mb-2">Official Video Description / Liner Notes (Shown on MVN &amp; Hektic TV)</label>
          <textarea
            rows={2}
            value={uploadDescription}
            onChange={(e) => setUploadDescription(e.target.value)}
            placeholder="Enter official music video synopsis, album credits, or liner notes..."
            className="w-full bg-black/80 border border-white/15 focus:border-red-500 rounded-xl px-4 py-3 text-sm text-white outline-none transition"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="bg-black/60 border-2 border-dashed border-red-500/50 hover:border-red-500 rounded-2xl p-6 flex flex-col justify-between transition">
            <div>
              <p className="text-xs font-mono font-black uppercase tracking-wider text-white mb-1">1. Master Music Video File (.MP4 / .MOV) *</p>
              <p className="text-[11px] text-slate-400 mb-4">1080p H.264 +faststart recommended. First frame cover art auto-extracts automatically!</p>
            </div>
            <input
              type="file"
              accept="video/mp4,video/quicktime,video/*"
              onChange={(e) => setUploadVideoFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-300 file:mr-4 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-black file:uppercase file:bg-red-600 file:text-white hover:file:bg-red-500 cursor-pointer"
            />
            {uploadVideoFile && (
              <p className="mt-3 text-xs font-mono text-emerald-400 font-bold truncate">
                ✓ Staged: {uploadVideoFile.name} ({(uploadVideoFile.size / (1024 * 1024)).toFixed(1)} MB)
              </p>
            )}
          </div>

          <div className="bg-black/60 border border-white/10 rounded-2xl p-6 flex flex-col justify-between">
            <div>
              <p className="text-xs font-mono font-black uppercase tracking-wider text-slate-300 mb-1">Optional: Direct HTTPS Stream URL</p>
              <p className="text-[11px] text-slate-500 mb-4">Leave blank when uploading an MP4/MOV file on the left.</p>
            </div>
            <input
              type="url"
              value={uploadVideoUrlInput}
              onChange={(e) => setUploadVideoUrlInput(e.target.value)}
              placeholder="https://storage.googleapis.com/..."
              className="w-full bg-black/80 border border-white/15 focus:border-amber-500 rounded-xl px-4 py-3 text-xs font-mono text-white outline-none"
            />
          </div>
        </div>

        {isUploading && (
          <div className="bg-black/80 border border-red-500/50 rounded-xl p-4 space-y-2">
            <div className="flex justify-between text-xs font-mono font-bold text-red-300">
              <span>UPLOADING MASTER TO GOOGLE CLOUD CDN...</span>
              <span>{mvnUploadMbText || `${mvnUploadPct}%`}</span>
            </div>
            <div className="w-full h-2.5 bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-red-600 via-amber-500 to-emerald-400 transition-all duration-200"
                style={{ width: `${Math.max(5, mvnUploadPct)}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between pt-2">
          <span className="text-[11px] font-mono text-slate-400">
            Node Identity: <strong className="text-white">{userNode?.handle || '@ARTIST'}</strong>
          </span>
          <button
            type="submit"
            disabled={isUploading || !uploadTitle.trim() || !uploadArtist.trim() || (!uploadVideoFile && !uploadVideoUrlInput.trim())}
            className="cursor-pointer bg-gradient-to-r from-red-600 to-amber-500 hover:from-red-500 hover:to-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-white font-mono font-black text-xs uppercase tracking-widest px-8 py-3.5 rounded-xl border-2 border-red-400 shadow-[0_0_30px_rgba(220,38,38,0.5)] transition"
          >
            {isUploading ? 'SYNDICATING TO CLOUD CDN...' : '▶ UPLOAD & SYNDICATE TO MVN 24/7'}
          </button>
        </div>
      </form>
    </div>
  );

  const renderVault = () => (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-cyber text-sm font-bold tracking-wider text-white">VIDEO VAULT</h3>
          <p className="text-[10px] text-slate-400">Your submitted & syndicated MVN master music videos</p>
        </div>
        <button
          type="button"
          onClick={() => setActiveTab('submit')}
          className="cursor-pointer bg-red-600 hover:bg-red-500 text-white font-mono font-black text-xs uppercase tracking-widest px-4 py-2 rounded-xl border border-red-400 shadow-[0_0_18px_rgba(220,38,38,0.4)] flex items-center gap-2 transition"
        >
          <Upload className="w-4 h-4" /> + UPLOAD NEW TRACK
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {displaySubmissions.map((sub: any) => (
          <div
            key={sub.id}
            onClick={() => setPreviewVideo(sub)}
            className="group cursor-pointer relative rounded-xl overflow-hidden bg-slate-900 border border-white/10 hover:border-amber-500/50 transition"
          >
            <div className="aspect-video bg-slate-800 relative">
              <img src={sub.thumbnail} alt={sub.songTitle || sub.title} className="w-full h-full object-cover opacity-80 group-hover:opacity-100 transition" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
              <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                <div className="w-10 h-10 rounded-full bg-amber-500 flex items-center justify-center shadow-lg">
                  <Play className="w-5 h-5 text-black fill-black ml-0.5" />
                </div>
              </div>
              <div className="absolute bottom-0 left-0 right-0 p-3">
                <p className="font-bold text-white text-sm truncate">{sub.songTitle || sub.title}</p>
                <p className="text-[10px] text-slate-400">{sub.primaryArtist || sub.creator}</p>
              </div>
              <div className="absolute top-2 right-2">
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${getStatusColor(sub.status)}`}>
                  {String(sub.status || 'draft').replace('_', ' ')}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-[#050505] text-white">
      <div className="w-64 border-r border-white/10 bg-white/[0.02] flex flex-col">
        <div className="p-6 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center">
              <Music className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="font-cyber text-sm font-bold text-white">MUSIC VIDEO</h2>
              <p className="text-[10px] text-slate-500">MVN Platform</p>
            </div>
          </div>
        </div>
        <nav className="flex-1 p-4 space-y-1">
          <button onClick={() => setActiveTab('dashboard')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold transition ${activeTab === 'dashboard' ? 'bg-amber-500/20 text-amber-400' : 'text-slate-400 hover:bg-white/5'}`}><BarChart3 className="w-4 h-4" /> Studio Dashboard</button>
          <button onClick={() => setActiveTab('submit')} className={`cursor-pointer w-full flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${activeTab === 'submit' ? 'bg-red-600/20 text-red-400 border-2 border-red-500 shadow-[0_0_20px_rgba(220,38,38,0.35)]' : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'}`}>
            <Upload className="w-4 h-4 text-red-500" />
            <span>Submit Music Video</span>
          </button>
          <button onClick={() => setActiveTab('vault')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold transition ${activeTab === 'vault' ? 'bg-amber-500/20 text-amber-400' : 'text-slate-400 hover:bg-white/5'}`}><Film className="w-4 h-4" /> Video Vault</button>
        </nav>
        <div className="p-4 border-t border-white/10">
          <div className="flex items-center gap-2 p-2 bg-white/5 border border-white/10 rounded-full cursor-help">
            <div className="w-6 h-6 rounded-full bg-gradient-to-r from-cyan-500 to-purple-500 flex items-center justify-center shrink-0"><Lock className="w-3 h-3 text-white" /></div>
            <span className="text-xs font-bold text-white tracking-widest font-mono truncate">{userNode?.handle || '@ANONYMOUS'}</span>
          </div>
        </div>
      </div>
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="h-16 border-b border-white/10 flex items-center justify-between px-6 flex-shrink-0">
          <button onClick={handleGuardedBack} className="cursor-pointer flex items-center gap-2 text-slate-400 hover:text-white transition"><ChevronLeft className="w-4 h-4" /><span className="text-xs font-bold">Back to Hub</span></button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-6xl mx-auto">
            {activeTab === 'dashboard' && renderDashboard()}
            {activeTab === 'submit' && renderSubmitMusic()}
            {activeTab === 'vault' && renderVault()}
          </div>
        </div>
      </div>

      <ProductionInspectorModal
        open={Boolean(previewVideo)}
        platform="MVN"
        production={previewVideo ? { ...previewVideo, videoUrl: previewVideo.videoUrl || resolvedVideoUrl } : null}
        onClose={() => setPreviewVideo(null)}
      />

      <DraftExitGuardModal
        open={showExitGuard}
        tenant="MVN"
        projectTitle={uploadTitle}
        isUploading={isUploading}
        onStay={() => setShowExitGuard(false)}
        onSaveAndExit={async () => {
          savePlatformDraftMeta('MVN', { uploadTitle, uploadArtist, uploadGenre, uploadVideoUrlInput });
          await saveDraftBinaryFiles('MVN', { uploadVideoFile });
          setShowExitGuard(false);
          onBack();
        }}
        onDiscardAndExit={async () => {
          await clearPlatformDraft('MVN');
          setUploadTitle('');
          setUploadArtist('');
          setUploadVideoFile(null);
          setUploadVideoUrlInput('');
          setShowExitGuard(false);
          onBack();
        }}
      />
    </div>
  );
}