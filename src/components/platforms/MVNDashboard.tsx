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
  CheckCircle2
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
  const [activeTab, setActiveTab] = useState<TabType>('dashboard');
  const [showSubmitInfo, setShowSubmitInfo] = useState(false);
  const [previewVideo, setPreviewVideo] = useState<MusicVideoSubmission | null>(null);
  const [resolvedVideoUrl, setResolvedVideoUrl] = useState<string>('');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadArtist, setUploadArtist] = useState('');
  const [uploadGenre, setUploadGenre] = useState('Pop Hits');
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
        setUploadGenre(meta.uploadGenre || 'Pop Hits');
        setUploadVideoUrlInput(meta.uploadVideoUrlInput || '');
        if (files.uploadVideoFile) setUploadVideoFile(files.uploadVideoFile);
        setShowSubmitInfo(true);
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
        videoUrl: finalVideoUrl
      };
      await submitContent(newItem);
      saveGlobalSubmission(newItem);
      if (typeof setSubmissions === 'function') {
        setSubmissions((prev: any[]) => [newItem, ...(Array.isArray(prev) ? prev : [])]);
      }
      await clearPlatformDraft('MVN');
      setRemoteMvnList(prev => [{ id: newId, songTitle: newItem.songTitle, primaryArtist: newItem.primaryArtist, genre: newItem.genre, duration: newItem.duration, status: 'syndicated', submittedAt: newItem.submittedAt, thumbnail: autoThumb, videoUrl: finalVideoUrl }, ...prev]);
      setUploadTitle('');
      setUploadArtist('');
      setUploadVideoFile(null);
      setUploadVideoUrlInput('');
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
    videoUrl: x.videoUrl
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
          <p className="text-[10px] text-slate-400">Music Video Network Overview</p>
        </div>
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

  const renderVault = () => (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-cyber text-sm font-bold tracking-wider text-white">VIDEO VAULT</h3>
          <p className="text-[10px] text-slate-400">Your submitted & syndicated MVN master music videos</p>
        </div>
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
          <button onClick={() => setShowSubmitInfo(true)} className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold transition text-slate-400 hover:bg-white/5`}><Info className="w-4 h-4" /> Submit Music</button>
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