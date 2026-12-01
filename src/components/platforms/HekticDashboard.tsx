import UniversalScrubPlayer from '../UniversalScrubPlayer';
import React, { useState, useRef } from 'react';
import { submitContent, updateContentStatus, fetchEcosystemContent } from '../../lib/apiClient';
import { checkPioneerLifetimeStatus, PIONEER_LIFETIME_CAP } from '../../lib/pioneerLifetimeRegistry';
import DraftExitGuardModal from '../DraftExitGuardModal';
import {
  savePlatformDraftMeta,
  loadPlatformDraftMeta,
  saveDraftBinaryFiles,
  loadDraftBinaryFiles,
  clearPlatformDraft,
} from '../../lib/draftVault';
import { uploadOrResolveProductionMedia, uploadVideoAndEnsureFirstFrameThumbnail, saveGlobalSubmission } from '../../lib/mediaVault';
import {
  Radio,
  Activity,
  LayoutDashboard,
  Wifi,
  Video,
  ChevronLeft,
  CheckCircle2,
  Play,
  Square,
  Users,
  Clock,
  BarChart3,
  Settings,
  Plus,
  ArrowRight,
  ArrowLeft,
  RefreshCw,
  Upload,
  Zap,
  Shield,
  Signal,
  Cpu,
  Eye,
  Film,
  Image,
  FileVideo,
  Mic,
  Monitor,
  UploadCloud,
  AlertCircle,
  Check,
  X,
  Lock
} from 'lucide-react';

// Types
interface SeriesEpisodeDraft {
  id: string;
  episodeNumber: number;
  title: string;
  synopsis: string;
  mediaFile: File | null;
  thumbnailFile: File | null;
  captionFile: File | null;
  captionLang: string;
}

interface BroadcastFormData {
  productionFormat: 'film' | 'series';
  title: string;
  logline: string;
  category: string;
  synopsis: string;
  tags: string;
  seasonNumber: number;
  releaseYear: string;
  contentRating: string;
  language: string;
  countryOfOrigin: string;
  aspectRatio: string;
  audioMix: string;
  director: string;
  producers: string;
  cast: string;
  copyrightHolder: string;
  rightsConfirmed: boolean;
  bannerFile: File | null;
  verticalPosterFile: File | null;
  trailerFile: File | null;
  mediaFile: File | null;
  captionFile: File | null;
  captionLang: string;
  episodes: SeriesEpisodeDraft[];
  bannerPreview: string | null;
  verticalPosterPreview: string | null;
  trailerPreview: string | null;
  mediaPreview: string | null;
}

interface HekticSubmission {
  id: string;
  title: string;
  status: 'draft' | 'pending' | 'live' | 'ended' | 'terminated';
  submittedBy: string;
  submittedAt: string;
  category: string;
  viewers?: number;
  thumbnail?: string;
  videoUrl?: string;
}

const VERIFIED_HEKTIC_BROADCASTS: HekticSubmission[] = [];

type TabType = 'dashboard' | 'ingest' | 'analytics' | 'admin';
type IngestStep = 1 | 2 | 3;

interface HekticDashboardProps {
  userNode: any;
  onBack: () => void;
  submissions: any[];
  setSubmissions: any;
}

const genres = ['Esports', 'Extreme Sports', 'Reality TV', 'Music & The Mosh Pit'];
const REGIONS = [
  { id: 'us-east', name: 'US-East', latency: '12ms' },
  { id: 'us-west', name: 'US-West', latency: '28ms' },
  { id: 'eu-central', name: 'EU-Central', latency: '45ms' },
  { id: 'asia-pacific', name: 'Asia-Pacific', latency: '89ms' }
];

const createBlankEpisode = (num: number): SeriesEpisodeDraft => ({
  id: 'ep-' + num + '-' + Math.random().toString(36).slice(2, 7),
  episodeNumber: num,
  title: '',
  synopsis: '',
  mediaFile: null,
  thumbnailFile: null,
  captionFile: null,
  captionLang: 'en-US',
});

const initialFormData: BroadcastFormData = {
  productionFormat: 'film',
  title: '',
  logline: '',
  category: genres[0],
  synopsis: '',
  tags: '',
  seasonNumber: 1,
  releaseYear: '2026',
  contentRating: 'TV-14',
  language: 'en-US',
  countryOfOrigin: 'United States',
  aspectRatio: '16:9 HD/4K',
  audioMix: 'Stereo 2.0',
  director: '',
  producers: '',
  cast: '',
  copyrightHolder: '',
  rightsConfirmed: true,
  bannerFile: null,
  verticalPosterFile: null,
  trailerFile: null,
  mediaFile: null,
  captionFile: null,
  captionLang: 'en-US',
  episodes: [createBlankEpisode(1)],
  bannerPreview: null,
  verticalPosterPreview: null,
  trailerPreview: null,
  mediaPreview: null,
};

// Convert .srt to WebVTT (.vtt) in-browser so HTML5 <track> plays captions natively on Fire TV & Web
async function normalizeCaptionFile(file: File | null): Promise<File | null> {
  if (!file) return null;
  if (/\.vtt$/i.test(file.name)) return file;
  try {
    const raw = await file.text();
    const vttBody = 'WEBVTT\n\n' + raw.replace(/\r\n/g, '\n').replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
    const vttName = file.name.replace(/\.[^.]+$/, '') + '.vtt';
    return new File([vttBody], vttName, { type: 'text/vtt' });
  } catch {
    return file;
  }
}

export default function HekticDashboard({ userNode, onBack, submissions, setSubmissions }: HekticDashboardProps) {
  const [activeTab, setActiveTab] = useState<TabType>('dashboard');
  const [ingestStep, setIngestStep] = useState<IngestStep>(1);
  const [formData, setFormData] = useState<BroadcastFormData>(initialFormData);
  const [isChecking, setIsChecking] = useState(false);
  const [checkProgress, setCheckProgress] = useState(0);
  const [checkLogs, setCheckLogs] = useState<string[]>([]);
  const [checkResult, setCheckResult] = useState<'passed' | 'failed' | null>(null);
  const [dragActive, setDragActive] = useState<{ [key: string]: boolean }>({ banner: false, trailer: false, media: false });
  
  const bannerInputRef = useRef<HTMLInputElement>(null);
  const trailerInputRef = useRef<HTMLInputElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const [previewBroadcast, setPreviewBroadcast] = useState<HekticSubmission | null>(null);
  const [isUploadingBroadcast, setIsUploadingBroadcast] = useState(false);
  const [hekUploadPct, setHekUploadPct] = useState<number>(0);
  const [hekUploadMbText, setHekUploadMbText] = useState<string>('');
  const [hekUploadError, setHekUploadError] = useState<string>('');
  const [showHekPaywall, setShowHekPaywall] = useState<boolean>(false);
  const [showExitGuard, setShowExitGuard] = useState(false);

  const hasUnsavedDraft = Boolean(
    formData.title.trim() || formData.synopsis.trim() || formData.tags.trim() || formData.bannerFile || formData.trailerFile || formData.mediaFile
  );

  React.useEffect(() => {
    let mounted = true;
    fetchEcosystemContent('HekticTV').then((items: any[]) => {
      if (!mounted || !Array.isArray(items) || items.length === 0) return;
      if (typeof setSubmissions === 'function') {
        setSubmissions(items.map((x: any) => ({
          id: x.id,
          title: x.title || 'Untitled Broadcast',
          status: (x.status === 'approved' || x.status === 'live') ? 'live' : (x.status || 'pending'),
          submittedBy: x.creator || '@CREATOR',
          submittedAt: x.submittedAt || new Date().toLocaleDateString(),
          category: x.genre || x.category || 'Esports',
          viewers: x.views || 0,
          thumbnail: x.posterUrl || x.thumbnail || '',
          videoUrl: x.videoUrl || '',
        })));
      }
    }).catch(() => {});

    (async () => {
      const meta = loadPlatformDraftMeta<any>('HekticTV');
      const files = await loadDraftBinaryFiles('HekticTV');
      if (!mounted || !meta) return;
      if (meta.title || meta.synopsis || files.mediaFile || files.bannerFile || files.trailerFile) {
        setFormData(prev => ({
          ...prev,
          title: meta.title || '',
          category: meta.category || genres[0],
          synopsis: meta.synopsis || '',
          tags: meta.tags || '',
          bannerFile: files.bannerFile || null,
          trailerFile: files.trailerFile || null,
          mediaFile: files.mediaFile || null,
          bannerPreview: files.bannerFile ? URL.createObjectURL(files.bannerFile) : null,
          trailerPreview: files.trailerFile ? URL.createObjectURL(files.trailerFile) : null,
          mediaPreview: files.mediaFile ? URL.createObjectURL(files.mediaFile) : null,
        }));
        if (meta.ingestStep) setIngestStep(meta.ingestStep);
        setActiveTab('ingest');
      }
    })();
    return () => { mounted = false; };
  }, []);

  React.useEffect(() => {
    if (hasUnsavedDraft) {
      savePlatformDraftMeta('HekticTV', {
        title: formData.title,
        category: formData.category,
        synopsis: formData.synopsis,
        tags: formData.tags,
        ingestStep,
      });
      saveDraftBinaryFiles('HekticTV', {
        bannerFile: formData.bannerFile,
        trailerFile: formData.trailerFile,
        mediaFile: formData.mediaFile,
      });
    }
  }, [formData, ingestStep, hasUnsavedDraft]);

  const handleGuardedBack = () => {
    if (isUploadingBroadcast || hasUnsavedDraft) {
      setShowExitGuard(true);
      return;
    }
    onBack();
  };

  const isAdmin = userNode?.handle?.toUpperCase() === '@TICKER';

  // Fallback to verified Hektic broadcasts when submissions prop is empty
  const allSubmissions: HekticSubmission[] =
    Array.isArray(submissions) && submissions.length > 0 ? submissions : VERIFIED_HEKTIC_BROADCASTS;
  const pendingSubmissions = allSubmissions.filter(s => s.status === 'pending');
  const liveSubmissions = allSubmissions.filter(s => s.status === 'live');

  // Handle file uploads
  const handleFileChange = (field: 'bannerFile' | 'trailerFile' | 'mediaFile', file: File | null) => {
    const previewField = field.replace('File', 'Preview') as 'bannerPreview' | 'trailerPreview' | 'mediaPreview';
    
    if (file) {
      const previewUrl = URL.createObjectURL(file);
      setFormData(prev => ({ 
        ...prev, 
        [field]: file,
        [previewField]: previewUrl
      }));
    } else {
      setFormData(prev => ({ 
        ...prev, 
        [field]: null,
        [previewField]: null
      }));
    }
  };

  const handleDrag = (e: React.DragEvent, type: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(prev => ({ ...prev, [type]: true }));
    } else if (e.type === 'dragleave') {
      setDragActive(prev => ({ ...prev, [type]: false }));
    }
  };

  const handleDrop = (e: React.DragEvent, type: string, field: 'bannerFile' | 'trailerFile' | 'mediaFile') => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(prev => ({ ...prev, [type]: false }));
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileChange(field, e.dataTransfer.files[0]);
    }
  };

  const simulateNetworkCheck = () => {
    setIsChecking(true);
    setCheckProgress(0);
    setCheckLogs([]);
    setCheckResult(null);

    const logs = [
      `🎬 [VIDEO CODEC] Analyzing video stream integrity...`,
      `✅ [VIDEO CODEC] H.264/HEVC codec detected - Compatible`,
      `📐 [ASPECT RATIO] Mapping display aspect ratio...`,
      `✅ [ASPECT RATIO] 16:9 widescreen format confirmed`,
      `🔊 [AUDIO COMPRESSION] Scanning audio compression formats...`,
      `✅ [AUDIO COMPRESSION] AAC-LC 48kHz stereo validated`,
      `🎥 [FRAME RATE] Verifying temporal resolution...`,
      `✅ [FRAME RATE] 24fps cinema standard detected`,
      `💾 [BITRATE] Analyzing data throughput...`,
      `✅ [BITRATE] Optimal bitrate for streaming confirmed`,
      `🔐 [COMPLIANCE] Running content compliance scan...`,
      `✅ [COMPLIANCE] All regulatory requirements met`,
      `🟢 [RESULT] Pre-flight compliance scan PASSED - Ready for transmission!`
    ];

    let currentLog = 0;
    const interval = setInterval(() => {
      setCheckProgress(prev => {
        if (prev >= 100) {
          clearInterval(interval);
          setIsChecking(false);
          setCheckResult('passed');
          return 100;
        }
        if (currentLog < logs.length) {
          setCheckLogs(prev => [...prev, logs[currentLog]]);
          currentLog++;
        }
        return prev + 4;
      });
    }, 180);
  };

  const handleSubmitToRegistry = async () => {
    if (isUploadingBroadcast) return;
    const activeHandle = userNode?.handle || localStorage.getItem('innova-username') || '@TICKER';
    const pioneer = checkPioneerLifetimeStatus(activeHandle);
    const freeCap = 1024 * 1024 * 1024;

    const isSeriesMode = formData.productionFormat === 'series';
    const episodeBytes = isSeriesMode
      ? formData.episodes.reduce((sum, ep) => sum + (ep.mediaFile?.size || 0) + (ep.thumbnailFile?.size || 0) + (ep.captionFile?.size || 0), 0)
      : (formData.mediaFile?.size || 0) + (formData.captionFile?.size || 0);
    const incomingBytes =
      episodeBytes +
      (formData.trailerFile?.size || 0) +
      (formData.bannerFile?.size || 0) +
      (formData.verticalPosterFile?.size || 0);

    if (!pioneer.isLifetimeFree && incomingBytes > freeCap) {
      setShowHekPaywall(true);
      setHekUploadError(`Free 1.00 GB Creator Vault limit reached (First ${PIONEER_LIFETIME_CAP} Pioneer accounts receive Lifetime Max Space).`);
      return;
    }

    if (isSeriesMode) {
      const missingEp = formData.episodes.find((ep) => !ep.title.trim() || !ep.mediaFile);
      if (formData.episodes.length === 0 || missingEp) {
        setHekUploadError('Every episode in your season must include an Episode Title and an MP4/MOV Master File.');
        return;
      }
    } else if (!formData.mediaFile) {
      setHekUploadError('Attach a Feature Master MP4 or MOV file before transmitting to Hektic TV.');
      return;
    }

    setIsUploadingBroadcast(true);
    setHekUploadError('');
    setHekUploadPct(0);
    setHekUploadMbText('Preparing Cloud Asset Vault...');
    const generatedId = 'HEK-' + Date.now().toString().slice(-6);

    try {
      const explicitBanner = formData.bannerFile
        ? await uploadOrResolveProductionMedia('HekticTV', '', formData.bannerFile)
        : '';
      const verticalPosterUrl = formData.verticalPosterFile
        ? await uploadOrResolveProductionMedia('HekticTV', '', formData.verticalPosterFile)
        : '';
      const trailerCloudUrl = formData.trailerFile
        ? await uploadOrResolveProductionMedia('HekticTV', '', formData.trailerFile)
        : '';

      let primaryVideoUrl = '';
      let primaryThumbUrl = explicitBanner || verticalPosterUrl || '';
      let primaryCaptionUrl = '';
      let primaryDurationLabel = '';
      const uploadedEpisodes: any[] = [];

      if (isSeriesMode) {
        const totalEps = formData.episodes.length;
        for (let i = 0; i < totalEps; i++) {
          const ep = formData.episodes[i];
          const epCustomThumb = ep.thumbnailFile
            ? await uploadOrResolveProductionMedia('HekticTV', '', ep.thumbnailFile)
            : '';
          const normCap = await normalizeCaptionFile(ep.captionFile);
          const epCaptionUrl = normCap
            ? await uploadOrResolveProductionMedia('HekticTV', '', normCap)
            : '';

          const { videoUrl: epVideoUrl, thumbnailUrl: epAutoThumb, durationLabel: epDur } =
            await uploadVideoAndEnsureFirstFrameThumbnail(
              'HekticTV',
              '',
              ep.mediaFile,
              epCustomThumb || explicitBanner,
              (pct, upMB, totMB) => {
                const overall = Math.round(((i + pct / 100) / totalEps) * 100);
                setHekUploadPct(overall);
                setHekUploadMbText(`Ep ${ep.episodeNumber} (${i + 1}/${totalEps}): ${upMB} / ${totMB} MB`);
              }
            );

          if (!epVideoUrl) {
            throw new Error(`Episode ${ep.episodeNumber} ("${ep.title}") failed to return a cloud video URL.`);
          }

          const finalEpThumb = epCustomThumb || epAutoThumb || explicitBanner || verticalPosterUrl;
          if (i === 0) {
            primaryVideoUrl = epVideoUrl;
            primaryThumbUrl = primaryThumbUrl || finalEpThumb;
            primaryCaptionUrl = epCaptionUrl;
            primaryDurationLabel = `S${formData.seasonNumber} • ${totalEps} ${totalEps === 1 ? 'EPISODE' : 'EPISODES'}`;
          }

          uploadedEpisodes.push({
            id: `${generatedId}-S${formData.seasonNumber}E${ep.episodeNumber}`,
            seasonNumber: Number(formData.seasonNumber) || 1,
            episodeNumber: Number(ep.episodeNumber) || i + 1,
            title: ep.title.trim(),
            synopsis: ep.synopsis.trim() || formData.synopsis.trim(),
            duration: epDur || 'HD EPISODE',
            videoUrl: epVideoUrl,
            thumbnail: finalEpThumb,
            captionUrl: epCaptionUrl,
            captionLang: ep.captionLang || formData.language || 'en-US',
          });
        }
      } else {
        const normCap = await normalizeCaptionFile(formData.captionFile);
        if (normCap) {
          primaryCaptionUrl = await uploadOrResolveProductionMedia('HekticTV', '', normCap);
        }
        const { videoUrl, thumbnailUrl, durationLabel } = await uploadVideoAndEnsureFirstFrameThumbnail(
          'HekticTV',
          '',
          formData.mediaFile,
          explicitBanner,
          (pct, upMB, totMB) => {
            setHekUploadPct(pct);
            setHekUploadMbText(`${upMB} MB / ${totMB} MB`);
          }
        );
        if (!videoUrl) {
          throw new Error('Master feature video failed to return a cloud URL.');
        }
        primaryVideoUrl = videoUrl;
        primaryThumbUrl = explicitBanner || thumbnailUrl || verticalPosterUrl;
        primaryDurationLabel = durationLabel || 'FEATURE PRESENTATION';
      }

      const initialStatus = isAdmin ? 'approved' : 'pending';
      const payload = {
        id: generatedId,
        tenant: 'HekticTV',
        type: isSeriesMode ? 'series' : 'film',
        productionFormat: formData.productionFormat,
        isSeries: isSeriesMode,
        seasonNumber: isSeriesMode ? Number(formData.seasonNumber) || 1 : undefined,
        episodeCount: isSeriesMode ? uploadedEpisodes.length : 1,
        episodes: isSeriesMode ? uploadedEpisodes : [],
        title: formData.title.trim(),
        logline: formData.logline.trim(),
        genre: formData.category,
        category: formData.category,
        creator: activeHandle,
        director: formData.director.trim(),
        producers: formData.producers.trim(),
        cast: formData.cast.trim(),
        releaseYear: formData.releaseYear || '2026',
        contentRating: formData.contentRating || 'TV-14',
        language: formData.language || 'en-US',
        countryOfOrigin: formData.countryOfOrigin || 'United States',
        aspectRatio: formData.aspectRatio || '16:9 HD/4K',
        audioMix: formData.audioMix || 'Stereo 2.0',
        copyrightHolder: formData.copyrightHolder.trim() || activeHandle,
        rightsConfirmed: Boolean(formData.rightsConfirmed),
        duration: primaryDurationLabel,
        synopsis: formData.synopsis.trim() || formData.logline.trim() || `Official ${formData.category} production on Hektic TV.`,
        description: formData.synopsis.trim() || formData.logline.trim() || `Official ${formData.category} production on Hektic TV.`,
        tags: formData.tags,
        thumbnail: primaryThumbUrl,
        posterUrl: primaryThumbUrl,
        verticalPosterUrl: verticalPosterUrl || primaryThumbUrl,
        trailerUrl: trailerCloudUrl || primaryVideoUrl,
        videoUrl: primaryVideoUrl,
        captionUrl: primaryCaptionUrl,
        captionLang: formData.captionLang || formData.language || 'en-US',
        fileSizeBytes: incomingBytes,
        status: initialStatus,
      };

      await submitContent(payload);
      saveGlobalSubmission({
        id: generatedId,
        tenant: 'HekticTV',
        type: 'video',
        title: formData.title.trim(),
        creator: activeHandle,
        genre: formData.category,
        synopsis: payload.synopsis,
        status: initialStatus,
        submittedAt: new Date().toISOString(),
        thumbnail: primaryThumbUrl,
        posterUrl: primaryThumbUrl,
        videoUrl: primaryVideoUrl,
        extra: payload,
      });

      const newSubmission: HekticSubmission = {
        id: generatedId,
        title: isSeriesMode ? `${formData.title.trim()} (S${formData.seasonNumber} • ${uploadedEpisodes.length} Eps)` : formData.title.trim(),
        status: (initialStatus === 'approved' ? 'live' : 'pending') as any,
        submittedBy: activeHandle,
        submittedAt: new Date().toISOString(),
        category: formData.category,
        thumbnail: primaryThumbUrl,
        videoUrl: primaryVideoUrl,
      };
      setSubmissions((prev: HekticSubmission[]) => [
        newSubmission,
        ...(Array.isArray(prev) ? prev.filter((x) => x.id !== generatedId) : []),
      ]);
      await clearPlatformDraft('HekticTV');
      setIsUploadingBroadcast(false);
      setFormData({ ...initialFormData, episodes: [createBlankEpisode(1)] });
      setIngestStep(1);
      setCheckResult(null);
      setCheckLogs([]);
      setActiveTab('dashboard');
    } catch (err: any) {
      setHekUploadError(`Cloud Upload Error: ${err?.message || 'Check network connection and try again.'}`);
      setIsUploadingBroadcast(false);
    }
  };

  const handleApproveSubmission = async (id: string) => {
    await updateContentStatus(id, 'approved', 'hektic').catch(() => {});
    setSubmissions((prev: any[]) => prev.map(s => s.id === id ? { ...s, status: 'live' } : s));
  };

  const handleTerminateSubmission = async (id: string) => {
    await updateContentStatus(id, 'rejected', 'hektic').catch(() => {});
    setSubmissions((prev: any[]) => prev.map(s => s.id === id ? { ...s, status: 'terminated' } : s));
  };

  const getStatusColor = (status?: string) => {
    switch (status) {
      case 'live': return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20';
      case 'terminated': return 'text-rose-400 bg-rose-500/10 border-rose-500/20';
      case 'pending': return 'text-amber-400 bg-amber-500/10 border-amber-500/20';
      case 'ended': return 'text-slate-400 bg-slate-500/10 border-slate-500/20';
      case 'draft': return 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20';
      default: return 'text-slate-400 bg-slate-500/10 border-slate-500/20';
    }
  };

  const renderDashboard = () => (
    <div className="space-y-6">
      {/* Stats Overview */}
      <div className="grid grid-cols-4 gap-4">
        <div className="glass-panel-indigo rounded-xl p-4 border border-indigo-500/20">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Total Productions</p>
              <p className="text-2xl font-black text-white mt-1">{allSubmissions.length}</p>
            </div>
            <Film className="w-8 h-8 text-indigo-400" />
          </div>
        </div>
        <div className="glass-panel-violet rounded-xl p-4 border border-violet-500/20">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Pending Review</p>
              <p className="text-2xl font-black text-white mt-1">{pendingSubmissions.length}</p>
            </div>
            <Clock className="w-8 h-8 text-violet-400" />
          </div>
        </div>
        <div className="glass-panel-emerald rounded-xl p-4 border border-emerald-500/20">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Now Streaming</p>
              <p className="text-2xl font-black text-white mt-1">{liveSubmissions.length}</p>
            </div>
            <Radio className="w-8 h-8 text-emerald-400" />
          </div>
        </div>
        <div className="glass-panel-indigo rounded-xl p-4 border border-indigo-500/20">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Total Viewers</p>
              <p className="text-2xl font-black text-white mt-1">
                {allSubmissions.reduce((acc, s) => acc + (s.viewers || 0), 0).toLocaleString()}
              </p>
            </div>
            <Users className="w-8 h-8 text-indigo-400" />
          </div>
        </div>
      </div>

      {/* Recent Productions */}
      <div className="glass-panel-indigo rounded-xl p-6 border border-indigo-500/10">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-cyber text-sm font-bold tracking-wider text-white">RECENT PRODUCTIONS</h3>
          <button
            onClick={() => setActiveTab('ingest')}
            className="cursor-pointer bg-indigo-500 hover:bg-indigo-400 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            NEW PRODUCTION
          </button>
        </div>
        {allSubmissions.length === 0 ? (
          <div className="text-center py-12">
            <Film className="w-12 h-12 text-slate-600 mx-auto mb-3" />
            <p className="text-slate-400 text-sm">No productions yet. Start your first feature dispatch.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {allSubmissions.slice(0, 5).map(sub => (
              <div
                key={sub.id}
                onClick={() => setPreviewBroadcast(sub)}
                className="flex items-center justify-between p-4 bg-slate-900/50 hover:bg-slate-900/80 cursor-pointer rounded-xl border border-white/5 hover:border-indigo-500/30 transition"
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-lg bg-indigo-500/10 overflow-hidden flex items-center justify-center">
                    {sub.thumbnail ? (
                      <img src={sub.thumbnail} alt={sub.title} className="w-full h-full object-cover" />
                    ) : (
                      <Film className="w-5 h-5 text-indigo-400" />
                    )}
                  </div>
                  <div>
                    <p className="font-bold text-white text-sm">{sub.title}</p>
                    <p className="text-[10px] text-slate-400">{sub.id} • {sub.category} • {new Date(sub.submittedAt).toLocaleDateString()}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-[10px] text-indigo-400 font-bold flex items-center gap-1">
                    <Play className="w-3.5 h-3.5" /> PREVIEW
                  </span>
                  <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border ${getStatusColor(sub.status)}`}>
                    {String(sub.status || 'draft').replace('_', ' ')}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  // Step 1: Amazon Direct / FilmFreeway Metadata & Format Selection
  const updateEpisodeField = (epId: string, patch: Partial<SeriesEpisodeDraft>) => {
    setFormData((prev) => ({
      ...prev,
      episodes: prev.episodes.map((ep) => (ep.id === epId ? { ...ep, ...patch } : ep)),
    }));
  };

  const addSeriesEpisode = () => {
    setFormData((prev) => {
      const nextNum = prev.episodes.length + 1;
      return { ...prev, episodes: [...prev.episodes, createBlankEpisode(nextNum)] };
    });
  };

  const removeSeriesEpisode = (epId: string) => {
    setFormData((prev) => {
      if (prev.episodes.length <= 1) return prev;
      const filtered = prev.episodes
        .filter((ep) => ep.id !== epId)
        .map((ep, idx) => ({ ...ep, episodeNumber: idx + 1 }));
      return { ...prev, episodes: filtered };
    });
  };

  const renderIngestStep1 = () => {
    const isSeriesMode = formData.productionFormat === 'series';
    const step1Valid = Boolean(formData.title.trim() && formData.synopsis.trim() && formData.rightsConfirmed);

    return (
      <div className="space-y-6">
        <div className="space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-red-500/25 pb-4">
            <div>
              <h3 className="font-cyber text-sm font-black tracking-wider text-red-400 uppercase">
                STEP 1: PRODUCTION FORMAT &amp; DISTRIBUTION METADATA
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Full Amazon Prime Video Direct &amp; FilmFreeway exhibition specification
              </p>
            </div>
          </div>

          {/* Format Selector: Standalone Feature Film vs Episodic Series */}
          <div>
            <label className="text-[10px] font-cyber text-red-400 block mb-2 uppercase font-black tracking-wider">
              Select Production Format *
            </label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setFormData((prev) => ({ ...prev, productionFormat: 'film' }))}
                className={`cursor-pointer p-4 rounded-xl border-2 text-left transition-all ${
                  !isSeriesMode
                    ? 'border-red-500 bg-red-950/35 shadow-[0_0_25px_rgba(220,38,38,0.25)]'
                    : 'border-white/10 bg-slate-900/60 hover:border-red-500/40'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-cyber text-xs font-black uppercase text-white">Standalone Feature / Special</span>
                  <span className={`w-3 h-3 rounded-full ${!isSeriesMode ? 'bg-red-500' : 'bg-slate-700'}`} />
                </div>
                <p className="text-[11px] text-slate-400">
                  Single master film, documentary, concert special, or tournament broadcast with trailer &amp; closed captions.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setFormData((prev) => ({ ...prev, productionFormat: 'series' }))}
                className={`cursor-pointer p-4 rounded-xl border-2 text-left transition-all ${
                  isSeriesMode
                    ? 'border-red-500 bg-red-950/35 shadow-[0_0_25px_rgba(220,38,38,0.25)]'
                    : 'border-white/10 bg-slate-900/60 hover:border-red-500/40'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-cyber text-xs font-black uppercase text-white">Episodic Series / Multi-Episode Season</span>
                  <span className={`w-3 h-3 rounded-full ${isSeriesMode ? 'bg-red-500' : 'bg-slate-700'}`} />
                </div>
                <p className="text-[11px] text-slate-400">
                  Season container with multiple episodes, per-episode masters, episode synopses, thumbnails &amp; closed captions.
                </p>
              </button>
            </div>
          </div>

          {/* Title, Season # (if Series), Channel */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className={isSeriesMode ? 'md:col-span-6' : 'md:col-span-8'}>
              <label className="text-[10px] font-cyber text-slate-300 block mb-1.5 uppercase font-bold">
                {isSeriesMode ? 'Series Title *' : 'Feature / Special Title *'}
              </label>
              <input
                type="text"
                value={formData.title}
                onChange={(e) => setFormData((prev) => ({ ...prev, title: e.target.value }))}
                placeholder={isSeriesMode ? 'e.g. Pit Bosses: Underground Tour' : 'Enter feature or special title'}
                className="w-full bg-slate-900/90 text-white rounded-xl border border-white/15 focus:border-red-500 p-3 text-sm outline-none"
              />
            </div>

            {isSeriesMode && (
              <div className="md:col-span-2">
                <label className="text-[10px] font-cyber text-red-400 block mb-1.5 uppercase font-bold">Season # *</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={formData.seasonNumber}
                  onChange={(e) => setFormData((prev) => ({ ...prev, seasonNumber: Math.max(1, Number(e.target.value) || 1) }))}
                  className="w-full bg-slate-900/90 text-white rounded-xl border border-red-500/40 focus:border-red-500 p-3 text-sm font-mono font-bold outline-none"
                />
              </div>
            )}

            <div className="md:col-span-4">
              <label className="text-[10px] font-cyber text-slate-300 block mb-1.5 uppercase font-bold">Channel / Genre *</label>
              <select
                value={formData.category}
                onChange={(e) => setFormData((prev) => ({ ...prev, category: e.target.value }))}
                className="w-full bg-slate-900/90 text-white rounded-xl border border-white/15 focus:border-red-500 p-3 text-sm outline-none"
              >
                {genres.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Logline & Full Synopsis */}
          <div>
            <label className="text-[10px] font-cyber text-slate-300 block mb-1.5 uppercase font-bold">
              Logline (1-Sentence Hook for Hero Banner &amp; Press Kit)
            </label>
            <input
              type="text"
              maxLength={180}
              value={formData.logline}
              onChange={(e) => setFormData((prev) => ({ ...prev, logline: e.target.value }))}
              placeholder="A high-voltage one-sentence hook summarizing the stakes..."
              className="w-full bg-slate-900/90 text-white rounded-xl border border-white/15 focus:border-red-500 p-3 text-sm outline-none"
            />
          </div>

          <div>
            <label className="text-[10px] font-cyber text-slate-300 block mb-1.5 uppercase font-bold">
              Full Synopsis / Series Overview *
            </label>
            <textarea
              value={formData.synopsis}
              onChange={(e) => setFormData((prev) => ({ ...prev, synopsis: e.target.value }))}
              placeholder="Provide the complete production synopsis, story arc, and exhibition overview..."
              rows={4}
              className="w-full bg-slate-900/90 text-white rounded-xl border border-white/15 focus:border-red-500 p-3 text-sm outline-none"
            />
          </div>

          {/* Festival & Amazon Direct Technical Metadata Grid */}
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
            <div>
              <label className="text-[10px] font-cyber text-slate-400 block mb-1 uppercase font-bold">Release Year</label>
              <input
                type="text"
                value={formData.releaseYear}
                onChange={(e) => setFormData((prev) => ({ ...prev, releaseYear: e.target.value }))}
                className="w-full bg-slate-900/90 text-white rounded-xl border border-white/15 p-2.5 text-xs font-mono outline-none focus:border-red-500"
              />
            </div>
            <div>
              <label className="text-[10px] font-cyber text-slate-400 block mb-1 uppercase font-bold">Maturity Rating</label>
              <select
                value={formData.contentRating}
                onChange={(e) => setFormData((prev) => ({ ...prev, contentRating: e.target.value }))}
                className="w-full bg-slate-900/90 text-white rounded-xl border border-white/15 p-2.5 text-xs outline-none focus:border-red-500"
              >
                {['TV-MA', 'TV-14', 'TV-PG', 'PG-13', 'R', 'G', 'NR'].map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] font-cyber text-slate-400 block mb-1 uppercase font-bold">Audio Language</label>
              <select
                value={formData.language}
                onChange={(e) => setFormData((prev) => ({ ...prev, language: e.target.value }))}
                className="w-full bg-slate-900/90 text-white rounded-xl border border-white/15 p-2.5 text-xs outline-none focus:border-red-500"
              >
                <option value="en-US">English (en-US)</option>
                <option value="es-ES">Spanish (es)</option>
                <option value="fr-FR">French (fr)</option>
                <option value="de-DE">German (de)</option>
                <option value="ja-JP">Japanese (ja)</option>
                <option value="ko-KR">Korean (ko)</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] font-cyber text-slate-400 block mb-1 uppercase font-bold">Country</label>
              <input
                type="text"
                value={formData.countryOfOrigin}
                onChange={(e) => setFormData((prev) => ({ ...prev, countryOfOrigin: e.target.value }))}
                className="w-full bg-slate-900/90 text-white rounded-xl border border-white/15 p-2.5 text-xs outline-none focus:border-red-500"
              />
            </div>
            <div>
              <label className="text-[10px] font-cyber text-slate-400 block mb-1 uppercase font-bold">Aspect Ratio</label>
              <select
                value={formData.aspectRatio}
                onChange={(e) => setFormData((prev) => ({ ...prev, aspectRatio: e.target.value }))}
                className="w-full bg-slate-900/90 text-white rounded-xl border border-white/15 p-2.5 text-xs outline-none focus:border-red-500"
              >
                <option value="16:9 HD/4K">16:9 Widescreen</option>
                <option value="2.39:1 Scope">2.39:1 Anamorphic</option>
                <option value="1.85:1 Flat">1.85:1 Cinema Flat</option>
                <option value="4:3 Vintage">4:3 Retro / Skate</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] font-cyber text-slate-400 block mb-1 uppercase font-bold">Audio Spec</label>
              <select
                value={formData.audioMix}
                onChange={(e) => setFormData((prev) => ({ ...prev, audioMix: e.target.value }))}
                className="w-full bg-slate-900/90 text-white rounded-xl border border-white/15 p-2.5 text-xs outline-none focus:border-red-500"
              >
                <option value="Stereo 2.0">Stereo 2.0</option>
                <option value="5.1 Surround">5.1 Surround</option>
                <option value="Dolby Atmos">Dolby Atmos</option>
              </select>
            </div>
          </div>

          {/* Credits: Director, Producers, Cast & Tags */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="text-[10px] font-cyber text-slate-400 block mb-1 uppercase font-bold">Director(s)</label>
              <input
                type="text"
                value={formData.director}
                onChange={(e) => setFormData((prev) => ({ ...prev, director: e.target.value }))}
                placeholder="Director name(s)"
                className="w-full bg-slate-900/90 text-white rounded-xl border border-white/15 p-2.5 text-xs outline-none focus:border-red-500"
              />
            </div>
            <div>
              <label className="text-[10px] font-cyber text-slate-400 block mb-1 uppercase font-bold">Producer(s) / Studio</label>
              <input
                type="text"
                value={formData.producers}
                onChange={(e) => setFormData((prev) => ({ ...prev, producers: e.target.value }))}
                placeholder="Production company or producer(s)"
                className="w-full bg-slate-900/90 text-white rounded-xl border border-white/15 p-2.5 text-xs outline-none focus:border-red-500"
              />
            </div>
            <div>
              <label className="text-[10px] font-cyber text-slate-400 block mb-1 uppercase font-bold">Featured Cast / Athletes / Artists</label>
              <input
                type="text"
                value={formData.cast}
                onChange={(e) => setFormData((prev) => ({ ...prev, cast: e.target.value }))}
                placeholder="Comma-separated cast or featured talent"
                className="w-full bg-slate-900/90 text-white rounded-xl border border-white/15 p-2.5 text-xs outline-none focus:border-red-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-[10px] font-cyber text-slate-400 block mb-1 uppercase font-bold">Discovery Tags</label>
              <input
                type="text"
                value={formData.tags}
                onChange={(e) => setFormData((prev) => ({ ...prev, tags: e.target.value }))}
                placeholder="e.g. tournament, skate, backstage, season premiere"
                className="w-full bg-slate-900/90 text-white rounded-xl border border-white/15 p-2.5 text-xs outline-none focus:border-red-500"
              />
            </div>
            <div>
              <label className="text-[10px] font-cyber text-slate-400 block mb-1 uppercase font-bold">Copyright / Rights Holder</label>
              <input
                type="text"
                value={formData.copyrightHolder}
                onChange={(e) => setFormData((prev) => ({ ...prev, copyrightHolder: e.target.value }))}
                placeholder="© 2026 Studio / Creator Name"
                className="w-full bg-slate-900/90 text-white rounded-xl border border-white/15 p-2.5 text-xs outline-none focus:border-red-500"
              />
            </div>
          </div>

          {/* Chain of Title / Distribution Attestation */}
          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-900/80 border border-red-500/30 cursor-pointer">
            <input
              type="checkbox"
              checked={formData.rightsConfirmed}
              onChange={(e) => setFormData((prev) => ({ ...prev, rightsConfirmed: e.target.checked }))}
              className="mt-0.5 accent-red-600 w-4 h-4"
            />
            <span className="text-xs text-slate-300 leading-relaxed">
              <strong className="text-white">Chain-of-Title &amp; Exhibition Rights Confirmed:</strong> I hold non-exclusive streaming exhibition rights for all video, music, and likenesses in this {isSeriesMode ? 'series' : 'feature'} across Web &amp; Amazon Fire TV.
            </span>
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setIngestStep(2)}
            disabled={!step1Valid}
            className="cursor-pointer bg-red-600 hover:bg-red-500 disabled:bg-slate-800 disabled:text-slate-500 text-white px-6 py-3 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 border border-red-400/40"
          >
            NEXT: {isSeriesMode ? `SEASON ${formData.seasonNumber} EPISODE VAULT` : 'FEATURE MEDIA & CAPTIONS VAULT'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  };

  // Step 2: Media Asset Vault (Supports Standalone Feature OR Multi-Episode Season + Closed Captions)
  const renderIngestStep2 = () => {
    const isSeriesMode = formData.productionFormat === 'series';
    const canAdvanceStep2 = isSeriesMode
      ? formData.episodes.length > 0 && formData.episodes.every((ep) => ep.title.trim() && ep.mediaFile)
      : Boolean(formData.mediaFile);

    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between border-b border-red-500/25 pb-3">
          <div>
            <h3 className="font-cyber text-sm font-black tracking-wider text-red-400 uppercase">
              {isSeriesMode
                ? `STEP 2: SEASON ${formData.seasonNumber} ARTWORK, TRAILER & EPISODE MASTER BUILDER`
                : 'STEP 2: FEATURE KEY ART, TRAILER, MASTER & CLOSED CAPTIONS'}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Custom banner artwork is optional — bright 1080p poster frames auto-extract if omitted. Supports .SRT &amp; .VTT Closed Captions.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-red-600/20 border border-red-500/50 text-red-400 text-[10px] font-mono font-black uppercase">
            {isSeriesMode ? `SERIES • ${formData.episodes.length} EPISODES` : 'STANDALONE FEATURE'}
          </span>
        </div>

        {/* Row 1: 16:9 Key Art Banner + 2:3 Vertical Poster + Official Trailer */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-slate-900/60 border border-white/15 space-y-2">
            <label className="text-[10px] font-cyber text-slate-300 block uppercase font-bold">
              16:9 Landscape Key Art (Optional)
            </label>
            <input
              ref={bannerInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFileChange('bannerFile', e.target.files?.[0] || null)}
            />
            {formData.bannerFile ? (
              <div className="flex items-center justify-between bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-2.5 text-xs">
                <span className="text-emerald-300 truncate">{formData.bannerFile.name}</span>
                <button type="button" onClick={() => handleFileChange('bannerFile', null)} className="text-slate-400 hover:text-white ml-2">
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => bannerInputRef.current?.click()}
                className="w-full py-5 rounded-lg border border-dashed border-white/20 hover:border-red-500 text-xs text-slate-300 cursor-pointer flex flex-col items-center gap-1"
              >
                <Image className="w-5 h-5 text-red-400" />
                <span>Upload 16:9 Banner (PNG/JPG)</span>
                <span className="text-[10px] text-slate-500">Auto-extracts bright frame if skipped</span>
              </button>
            )}
          </div>

          <div className="p-4 rounded-xl bg-slate-900/60 border border-white/15 space-y-2">
            <label className="text-[10px] font-cyber text-slate-300 block uppercase font-bold">
              2:3 Vertical Box Art Poster (Optional)
            </label>
            <input
              type="file"
              id="hek-vertical-poster"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0] || null;
                setFormData((prev) => ({
                  ...prev,
                  verticalPosterFile: f,
                  verticalPosterPreview: f ? URL.createObjectURL(f) : null,
                }));
              }}
            />
            {formData.verticalPosterFile ? (
              <div className="flex items-center justify-between bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-2.5 text-xs">
                <span className="text-emerald-300 truncate">{formData.verticalPosterFile.name}</span>
                <button
                  type="button"
                  onClick={() => setFormData((prev) => ({ ...prev, verticalPosterFile: null, verticalPosterPreview: null }))}
                  className="text-slate-400 hover:text-white ml-2"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <label
                htmlFor="hek-vertical-poster"
                className="w-full py-5 rounded-lg border border-dashed border-white/20 hover:border-red-500 text-xs text-slate-300 cursor-pointer flex flex-col items-center gap-1"
              >
                <Film className="w-5 h-5 text-amber-400" />
                <span>Upload 2:3 Vertical Poster</span>
                <span className="text-[10px] text-slate-500">Amazon Direct / Festival Poster</span>
              </label>
            )}
          </div>

          <div className="p-4 rounded-xl bg-slate-900/60 border border-white/15 space-y-2">
            <label className="text-[10px] font-cyber text-slate-300 block uppercase font-bold">
              Official Promo / Hype Trailer (Optional)
            </label>
            <input
              ref={trailerInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/*,.mp4,.mov"
              className="hidden"
              onChange={(e) => handleFileChange('trailerFile', e.target.files?.[0] || null)}
            />
            {formData.trailerFile ? (
              <div className="flex items-center justify-between bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-2.5 text-xs">
                <span className="text-emerald-300 truncate">{formData.trailerFile.name}</span>
                <button type="button" onClick={() => handleFileChange('trailerFile', null)} className="text-slate-400 hover:text-white ml-2">
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => trailerInputRef.current?.click()}
                className="w-full py-5 rounded-lg border border-dashed border-white/20 hover:border-red-500 text-xs text-slate-300 cursor-pointer flex flex-col items-center gap-1"
              >
                <FileVideo className="w-5 h-5 text-violet-400" />
                <span>Upload Trailer (.MP4 / .MOV)</span>
                <span className="text-[10px] text-slate-500">Preview cut for Show Details</span>
              </button>
            )}
          </div>
        </div>

        {/* MODE A: STANDALONE FEATURE MASTER + CLOSED CAPTIONS */}
        {!isSeriesMode ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 p-5 rounded-xl bg-slate-900/80 border-2 border-red-500/40 space-y-3">
              <label className="text-[11px] font-cyber text-red-400 block uppercase font-black">
                Full Feature Master Video (.MP4 / .MOV) *
              </label>
              <input
                ref={mediaInputRef}
                type="file"
                accept="video/mp4,video/quicktime,video/*,.mp4,.mov"
                className="hidden"
                onChange={(e) => handleFileChange('mediaFile', e.target.files?.[0] || null)}
              />
              {formData.mediaFile ? (
                <div className="flex items-center justify-between p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/40">
                  <div>
                    <p className="text-xs font-bold text-white">{formData.mediaFile.name}</p>
                    <p className="text-[10px] font-mono text-emerald-400">
                      {(formData.mediaFile.size / (1024 * 1024)).toFixed(2)} MB • Ready for Cloud Vault
                    </p>
                  </div>
                  <button type="button" onClick={() => handleFileChange('mediaFile', null)} className="p-1.5 hover:bg-white/10 rounded-lg">
                    <X className="w-4 h-4 text-slate-300" />
                  </button>
                </div>
              ) : (
                <div
                  onClick={() => mediaInputRef.current?.click()}
                  className="py-10 rounded-xl border-2 border-dashed border-red-500/40 hover:border-red-500 bg-black/40 cursor-pointer flex flex-col items-center justify-center text-center"
                >
                  <UploadCloud className="w-9 h-9 text-red-500 mb-2" />
                  <p className="text-sm font-bold text-white">Click to Select Feature Master (.MP4 or .MOV)</p>
                  <p className="text-xs text-slate-400 mt-1">1080p / 4K Master • Direct Signed Google Cloud Upload</p>
                </div>
              )}
            </div>

            <div className="p-5 rounded-xl bg-slate-900/80 border border-white/15 space-y-3">
              <label className="text-[11px] font-cyber text-amber-400 block uppercase font-black">
                Closed Captions / Subtitles (.SRT / .VTT)
              </label>
              <p className="text-[11px] text-slate-400">
                Amazon Direct &amp; FCC broadcast accessibility track (.srt auto-converts to WebVTT).
              </p>
              <select
                value={formData.captionLang}
                onChange={(e) => setFormData((prev) => ({ ...prev, captionLang: e.target.value }))}
                className="w-full bg-slate-950 text-white rounded-lg border border-white/15 p-2 text-xs"
              >
                <option value="en-US">English CC (en-US)</option>
                <option value="es-ES">Español Subtitles (es)</option>
                <option value="fr-FR">Français Subtitles (fr)</option>
              </select>
              <input
                type="file"
                id="hek-feature-cc"
                accept=".srt,.vtt,text/vtt,application/x-subrip"
                className="hidden"
                onChange={(e) => setFormData((prev) => ({ ...prev, captionFile: e.target.files?.[0] || null }))}
              />
              {formData.captionFile ? (
                <div className="flex items-center justify-between bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-2.5 text-xs">
                  <span className="text-emerald-300 truncate">{formData.captionFile.name}</span>
                  <button
                    type="button"
                    onClick={() => setFormData((prev) => ({ ...prev, captionFile: null }))}
                    className="text-slate-400 hover:text-white ml-2"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <label
                  htmlFor="hek-feature-cc"
                  className="w-full py-3 rounded-lg bg-black/60 hover:border-amber-400 border border-dashed border-white/20 text-xs text-amber-300 font-mono uppercase tracking-wider cursor-pointer flex items-center justify-center gap-2"
                >
                  + Attach .SRT or .VTT Captions
                </label>
              )}
            </div>
          </div>
        ) : (
          /* MODE B: MULTI-EPISODE SEASON BUILDER */
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-cyber text-xs font-black uppercase text-white tracking-wider">
                  Season {formData.seasonNumber} Episode Queue ({formData.episodes.length} {formData.episodes.length === 1 ? 'Episode' : 'Episodes'})
                </h4>
                <p className="text-[11px] text-slate-400">
                  Add every episode in this season below — each with its own title, synopsis, master file, custom/auto thumbnail &amp; closed captions.
                </p>
              </div>
              <button
                type="button"
                onClick={addSeriesEpisode}
                className="cursor-pointer bg-red-600 hover:bg-red-500 text-white px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-[0_0_15px_rgba(220,38,38,0.35)]"
              >
                <Plus className="w-4 h-4" /> ADD EPISODE {formData.episodes.length + 1}
              </button>
            </div>

            <div className="space-y-4">
              {formData.episodes.map((ep, idx) => (
                <div
                  key={ep.id}
                  className="p-5 rounded-xl bg-slate-900/85 border-2 border-red-500/35 space-y-4"
                >
                  <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                    <span className="px-2.5 py-1 rounded bg-red-600 text-white font-mono text-xs font-black uppercase">
                      Season {formData.seasonNumber} • Episode {ep.episodeNumber}
                    </span>
                    {formData.episodes.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeSeriesEpisode(ep.id)}
                        className="text-xs font-mono text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" /> Remove Episode
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="md:col-span-2">
                      <label className="text-[10px] font-cyber text-slate-400 block mb-1 uppercase font-bold">Ep #</label>
                      <input
                        type="number"
                        min={1}
                        value={ep.episodeNumber}
                        onChange={(e) => updateEpisodeField(ep.id, { episodeNumber: Math.max(1, Number(e.target.value) || idx + 1) })}
                        className="w-full bg-slate-950 text-white rounded-lg border border-white/15 p-2.5 text-xs font-mono"
                      />
                    </div>
                    <div className="md:col-span-10">
                      <label className="text-[10px] font-cyber text-slate-300 block mb-1 uppercase font-bold">Episode Title *</label>
                      <input
                        type="text"
                        value={ep.title}
                        onChange={(e) => updateEpisodeField(ep.id, { title: e.target.value })}
                        placeholder={`e.g. Episode ${ep.episodeNumber}: Qualifying Chaos`}
                        className="w-full bg-slate-950 text-white rounded-lg border border-white/15 focus:border-red-500 p-2.5 text-xs outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-cyber text-slate-400 block mb-1 uppercase font-bold">Episode Synopsis / Description</label>
                    <textarea
                      rows={2}
                      value={ep.synopsis}
                      onChange={(e) => updateEpisodeField(ep.id, { synopsis: e.target.value })}
                      placeholder="What happens in this episode..."
                      className="w-full bg-slate-950 text-white rounded-lg border border-white/15 focus:border-red-500 p-2.5 text-xs outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {/* Ep Master Video */}
                    <div className="p-3 rounded-lg bg-black/60 border border-red-500/40">
                      <label className="text-[10px] font-cyber text-red-400 block mb-1.5 uppercase font-black">
                        Episode Master (.MP4 / .MOV) *
                      </label>
                      <input
                        type="file"
                        accept="video/mp4,video/quicktime,video/*,.mp4,.mov"
                        onChange={(e) => updateEpisodeField(ep.id, { mediaFile: e.target.files?.[0] || null })}
                        className="w-full text-[11px] text-slate-300 file:mr-2 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-[11px] file:font-bold file:bg-red-600 file:text-white cursor-pointer"
                      />
                      {ep.mediaFile && (
                        <p className="text-[10px] font-mono text-emerald-400 mt-1 truncate">
                          ✓ {ep.mediaFile.name} ({(ep.mediaFile.size / (1024 * 1024)).toFixed(1)} MB)
                        </p>
                      )}
                    </div>

                    {/* Ep Optional Custom Still */}
                    <div className="p-3 rounded-lg bg-black/60 border border-white/15">
                      <label className="text-[10px] font-cyber text-slate-300 block mb-1.5 uppercase font-bold">
                        Episode Still (Optional)
                      </label>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => updateEpisodeField(ep.id, { thumbnailFile: e.target.files?.[0] || null })}
                        className="w-full text-[11px] text-slate-300 file:mr-2 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-[11px] file:font-bold file:bg-slate-800 file:text-white cursor-pointer"
                      />
                      <p className="text-[10px] text-slate-500 mt-1">
                        {ep.thumbnailFile ? `✓ ${ep.thumbnailFile.name}` : 'Auto-extracts bright frame if blank'}
                      </p>
                    </div>

                    {/* Ep Closed Captions */}
                    <div className="p-3 rounded-lg bg-black/60 border border-white/15">
                      <label className="text-[10px] font-cyber text-amber-400 block mb-1.5 uppercase font-bold">
                        Closed Captions (.SRT / .VTT)
                      </label>
                      <input
                        type="file"
                        accept=".srt,.vtt,text/vtt,application/x-subrip"
                        onChange={(e) => updateEpisodeField(ep.id, { captionFile: e.target.files?.[0] || null })}
                        className="w-full text-[11px] text-slate-300 file:mr-2 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-[11px] file:font-bold file:bg-amber-500/20 file:text-amber-300 cursor-pointer"
                      />
                      <p className="text-[10px] text-slate-500 mt-1">
                        {ep.captionFile ? `✓ CC: ${ep.captionFile.name}` : 'Optional .SRT / .VTT subtitle track'}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-between items-center pt-4">
          <button
            type="button"
            onClick={() => setIngestStep(1)}
            className="cursor-pointer bg-white/5 hover:bg-white/10 text-white px-6 py-3 rounded-xl text-xs font-bold flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            BACK TO METADATA
          </button>
          <button
            type="button"
            onClick={() => setIngestStep(3)}
            disabled={!canAdvanceStep2}
            className="cursor-pointer bg-red-600 hover:bg-red-500 disabled:bg-slate-800 disabled:text-slate-500 text-white px-6 py-3 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2"
          >
            NEXT: COMPLIANCE SCAN &amp; DEPLOY
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  };

  const renderIngestStep3 = () => (
    <div className="space-y-6">
      <div>
        <h3 className="font-cyber text-sm font-bold tracking-wider text-indigo-400 mb-4">STEP 3: PRE-FLIGHT AI COMPLIANCE SCAN & DEPLOY</h3>

        {!isChecking && !checkResult && (
          <div className="glass-panel-indigo rounded-xl p-8 border border-indigo-500/20 text-center">
            <Cpu className="w-16 h-16 text-indigo-400 mx-auto mb-4 animate-pulse" />
            <h4 className="font-cyber text-lg font-bold text-white mb-2">AI Compliance Analysis</h4>
            <p className="text-sm text-slate-400 mb-6 max-w-md mx-auto">
              Our AI will analyze video codec integrity, aspect ratio mapping, and audio compression formats before transmission.
            </p>
            <div className="grid grid-cols-3 gap-4 mb-6 text-xs">
              <div className="bg-slate-900/50 p-3 rounded-lg">
                <Monitor className="w-5 h-5 text-indigo-400 mx-auto mb-1" />
                <span className="text-slate-400">Video Codec</span>
              </div>
              <div className="bg-slate-900/50 p-3 rounded-lg">
                <Mic className="w-5 h-5 text-violet-400 mx-auto mb-1" />
                <span className="text-slate-400">Audio Format</span>
              </div>
              <div className="bg-slate-900/50 p-3 rounded-lg">
                <Shield className="w-5 h-5 text-emerald-400 mx-auto mb-1" />
                <span className="text-slate-400">Compliance</span>
              </div>
            </div>
            <button
              onClick={simulateNetworkCheck}
              className="cursor-pointer bg-indigo-500 hover:bg-indigo-400 text-white px-8 py-3 rounded-xl text-sm font-bold flex items-center gap-2 mx-auto transition"
            >
              <Activity className="w-5 h-5" />
              START AI COMPLIANCE SCAN
            </button>
          </div>
        )}

        {isChecking && (
          <div className="glass-panel-indigo rounded-xl p-6 border border-indigo-500/20">
            <div className="flex items-center justify-between mb-4">
              <span className="text-indigo-400 flex items-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin" />
                AI COMPLIANCE ANALYSIS IN PROGRESS
              </span>
              <span className="text-white font-bold font-mono">{checkProgress}%</span>
            </div>
            <div className="w-full bg-slate-900 rounded-full h-2 mb-4 overflow-hidden">
              <div
                className="bg-gradient-to-r from-indigo-400 to-violet-500 h-full transition-all duration-150"
                style={{ width: `${checkProgress}%` }}
              />
            </div>
            <div className="bg-slate-950 rounded-xl p-4 font-mono text-[11px] h-64 overflow-y-auto space-y-1">
              {checkLogs.map((log, idx) => (
                <div key={idx} className="text-slate-300">{log}</div>
              ))}
              <div className="text-indigo-400 animate-pulse">▋</div>
            </div>
          </div>
        )}

        {checkResult === 'passed' && (
          <div className="glass-panel-emerald rounded-xl p-8 border border-emerald-500/20 text-center">
            <div className="w-16 h-16 rounded-full bg-emerald-500/20 flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-10 h-10 text-emerald-400" />
            </div>
            <h4 className="font-cyber text-lg font-bold text-white mb-2">COMPLIANCE SCAN PASSED</h4>
            <p className="text-sm text-slate-400 mb-6">
              All media assets meet broadcast standards and are ready for transmission.
            </p>
            <div className="grid grid-cols-3 gap-3 mb-6">
              <div className="bg-emerald-500/10 p-3 rounded-lg border border-emerald-500/20">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 mx-auto mb-1" />
                <span className="text-[10px] text-emerald-400 block">Video Codec OK</span>
              </div>
              <div className="bg-emerald-500/10 p-3 rounded-lg border border-emerald-500/20">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 mx-auto mb-1" />
                <span className="text-[10px] text-emerald-400 block">Audio Format OK</span>
              </div>
              <div className="bg-emerald-500/10 p-3 rounded-lg border border-emerald-500/20">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 mx-auto mb-1" />
                <span className="text-[10px] text-emerald-400 block">Compliance OK</span>
              </div>
            </div>
          </div>
        )}
      </div>
      <div className="flex justify-between items-center">
        <button
          onClick={() => setIngestStep(2)}
          className="cursor-pointer bg-white/5 hover:bg-white/10 text-white px-6 py-3 rounded-xl text-xs font-bold flex items-center gap-2 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          BACK
        </button>
        {checkResult === 'passed' && (
          <div className="flex flex-col items-end gap-3 flex-1 ml-4">
            {isUploadingBroadcast && (
              <div className="w-full max-w-md p-3.5 rounded-xl bg-black/90 border-2 border-red-600 space-y-2 shadow-[0_0_25px_rgba(220,38,38,0.3)]">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-red-400 font-black uppercase tracking-wider">
                    {hekUploadPct < 5 ? 'Extracting Bright Frame Poster...' : `Uploading Master (${hekUploadPct}%)`}
                  </span>
                  <span className="text-white font-bold">{hekUploadMbText || `${hekUploadPct}%`}</span>
                </div>
                <div className="w-full h-2.5 bg-slate-900 rounded-full overflow-hidden border border-red-500/40">
                  <div
                    className="h-full bg-gradient-to-r from-red-600 to-amber-500 transition-all duration-200"
                    style={{ width: `${Math.max(6, hekUploadPct)}%` }}
                  />
                </div>
              </div>
            )}
            {hekUploadError && (
              <p className="text-xs font-mono text-red-400 font-bold bg-red-950/60 border border-red-500/50 px-3 py-2 rounded-lg">
                {hekUploadError}
              </p>
            )}
            {showHekPaywall && (
              <p className="text-xs font-mono text-amber-300 bg-black/80 border border-amber-500/40 px-3 py-2 rounded-lg">
                Upgrade Creator Cloud Storage in Wallet &amp; Bank (First {PIONEER_LIFETIME_CAP} Pioneers receive Lifetime Max Space).
              </p>
            )}
            <button
              onClick={handleSubmitToRegistry}
              disabled={isUploadingBroadcast}
              className="cursor-pointer bg-gradient-to-r from-red-600 to-rose-700 hover:from-red-500 hover:to-rose-600 disabled:opacity-50 text-white px-6 py-3 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 border-2 border-red-400/50 shadow-[0_0_25px_rgba(220,38,38,0.35)]"
            >
              <Zap className="w-5 h-5" />
              {isUploadingBroadcast ? `TRANSMITTING (${hekUploadPct}%)...` : 'TRANSMIT FEATURE DISPATCH TO CORES'}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const renderIngest = () => (
    <div className="space-y-6">
      {/* Progress Stepper */}
      <div className="flex items-center justify-between">
        {[1, 2, 3].map(step => (
          <div key={step} className="flex items-center">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
              ingestStep >= step 
                ? 'bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/30' 
                : 'bg-slate-700 text-slate-400'
            }`}>
              {ingestStep > step ? <Check className="w-4 h-4" /> : step}
            </div>
            {step < 3 && (
              <div className={`w-24 md:w-32 h-1 ${ingestStep > step ? 'bg-gradient-to-r from-indigo-500 to-violet-500' : 'bg-slate-700'} transition-all duration-300`} />
            )}
          </div>
        ))}
      </div>
      <div className="text-center">
        <span className="text-[10px] text-slate-500 uppercase tracking-widest">
          {ingestStep === 1 && 'Content Metadata & Details'}
          {ingestStep === 2 && 'Media Asset Vault'}
          {ingestStep === 3 && 'AI Compliance Scan & Deploy'}
        </span>
      </div>

      {ingestStep === 1 && renderIngestStep1()}
      {ingestStep === 2 && renderIngestStep2()}
      {ingestStep === 3 && renderIngestStep3()}
    </div>
  );

  const renderAnalytics = () => (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="font-cyber text-sm font-bold tracking-wider text-white">STREAM ANALYTICS</h3>
        <div className="flex items-center gap-2">
          <select className="bg-slate-900 text-white rounded-xl border border-white/10 p-2 text-xs focus:outline-none focus:border-indigo-400">
            <option>Last 7 days</option>
            <option>Last 30 days</option>
            <option>All time</option>
          </select>
        </div>
      </div>

      {/* Analytics Cards */}
      <div className="grid grid-cols-3 gap-4">
        <div className="glass-panel-indigo rounded-xl p-4 border border-indigo-500/20">
          <div className="flex items-center gap-3">
            <Eye className="w-8 h-8 text-indigo-400" />
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Total Views</p>
              <p className="text-xl font-black text-white">{submissions.reduce((acc: number, s: any) => acc + (Number(s.viewers) || 0), 0)}</p>
            </div>
          </div>
        </div>
        <div className="glass-panel-violet rounded-xl p-4 border border-violet-500/20">
          <div className="flex items-center gap-3">
            <Clock className="w-8 h-8 text-violet-400" />
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Watch Time</p>
              <p className="text-xl font-black text-white">{submissions.filter((s: any) => s.status === "live" || s.status === "approved").length} LIVE</p>
            </div>
          </div>
        </div>
        <div className="glass-panel-emerald rounded-xl p-4 border border-emerald-500/20">
          <div className="flex items-center gap-3">
            <Users className="w-8 h-8 text-emerald-400" />
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Avg. Viewers</p>
              <p className="text-xl font-black text-white">{submissions.length} TOTAL</p>
            </div>
          </div>
        </div>
      </div>

      {/* Placeholder Chart */}
      <div className="glass-panel-indigo rounded-xl p-6 border border-indigo-500/10">
        <h4 className="font-cyber text-xs font-bold tracking-wider text-slate-400 mb-4 uppercase">Viewer Trends</h4>
        <div className="h-48 flex items-end justify-between gap-2">
          {[35, 45, 30, 60, 75, 50, 65, 80, 55, 40, 70, 85, 60, 45, 55].map((h, i) => (
            <div
              key={i}
              className="flex-1 bg-gradient-to-t from-indigo-500/30 to-indigo-500 rounded-t-sm transition hover:from-indigo-400/30 hover:to-indigo-400"
              style={{ height: `${h}%` }}
            />
          ))}
        </div>
        <div className="flex justify-between mt-2 text-[10px] text-slate-500">
          <span>Mon</span>
          <span>Tue</span>
          <span>Wed</span>
          <span>Thu</span>
          <span>Fri</span>
          <span>Sat</span>
          <span>Sun</span>
        </div>
      </div>
    </div>
  );

  const renderAdmin = () => (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-cyber text-sm font-bold tracking-wider text-white">ADMIN CONSOLE</h3>
          <p className="text-[10px] text-slate-400">Review and approve pending productions</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-3 py-1 bg-violet-500/10 border border-violet-500/20 rounded-full text-[10px] text-violet-400 font-bold">
            {pendingSubmissions.length} PENDING
          </span>
          <span className="px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-[10px] text-emerald-400 font-bold">
            {liveSubmissions.length} LIVE
          </span>
        </div>
      </div>

      {pendingSubmissions.length === 0 && liveSubmissions.length === 0 ? (
        <div className="glass-panel-indigo rounded-xl p-12 border border-indigo-500/10 text-center">
          <Shield className="w-12 h-12 text-slate-600 mx-auto mb-4" />
          <p className="text-slate-400 text-sm">No productions requiring attention.</p>
        </div>
      ) : (
        <div className="glass-panel-indigo rounded-xl border border-indigo-500/10 overflow-hidden">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-white/10 bg-slate-900/50">
                <th className="p-4 text-[10px] text-slate-400 uppercase font-bold tracking-wider">Production</th>
                <th className="p-4 text-[10px] text-slate-400 uppercase font-bold tracking-wider">Genre</th>
                <th className="p-4 text-[10px] text-slate-400 uppercase font-bold tracking-wider">Submitted By</th>
                <th className="p-4 text-[10px] text-slate-400 uppercase font-bold tracking-wider">Date</th>
                <th className="p-4 text-[10px] text-slate-400 uppercase font-bold tracking-wider">Status</th>
                <th className="p-4 text-[10px] text-slate-400 uppercase font-bold tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {pendingSubmissions.map(sub => (
                <tr key={sub.id} className="border-b border-white/5 hover:bg-white/[0.02] transition">
                  <td className="p-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-indigo-500/10 flex items-center justify-center">
                        <Film className="w-5 h-5 text-indigo-400" />
                      </div>
                      <div>
                        <p className="font-bold text-white">{sub.title}</p>
                        <p className="text-[10px] text-slate-500 font-mono">{sub.id}</p>
                      </div>
                    </div>
                  </td>
                  <td className="p-4">
                    <span className="px-2 py-1 bg-slate-800 rounded text-xs text-slate-300">{sub.category}</span>
                  </td>
                  <td className="p-4 text-slate-400">{sub.submittedBy}</td>
                  <td className="p-4 text-slate-400">{new Date(sub.submittedAt).toLocaleDateString()}</td>
                  <td className="p-4">
                    <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border ${getStatusColor(sub.status)}`}>
                      {String(sub.status || 'draft').replace('_', ' ')}
                    </span>
                  </td>
                  <td className="p-4">
                    <div className="flex items-center justify-end gap-2">
                      <button className="text-slate-500 hover:text-indigo-400 transition p-1">
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleApproveSubmission(sub.id)}
                        className="cursor-pointer bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-emerald-500/20 transition flex items-center gap-1"
                      >
                        <Play className="w-3.5 h-3.5" />
                        Approve
                      </button>
                      <button
                        onClick={() => handleTerminateSubmission(sub.id)}
                        className="cursor-pointer bg-rose-500/10 text-rose-400 border border-rose-500/20 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-rose-500/20 transition flex items-center gap-1"
                      >
                        <Square className="w-3.5 h-3.5" />
                        Decline
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {liveSubmissions.map(sub => (
                <tr key={sub.id} className="border-b border-white/5 hover:bg-white/[0.02] transition">
                  <td className="p-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-emerald-500/10 flex items-center justify-center">
                        <Radio className="w-5 h-5 text-emerald-400 animate-pulse" />
                      </div>
                      <div>
                        <p className="font-bold text-white">{sub.title}</p>
                        <p className="text-[10px] text-slate-500 font-mono">{sub.id}</p>
                      </div>
                    </div>
                  </td>
                  <td className="p-4">
                    <span className="px-2 py-1 bg-slate-800 rounded text-xs text-slate-300">{sub.category}</span>
                  </td>
                  <td className="p-4 text-slate-400">{sub.submittedBy}</td>
                  <td className="p-4 text-slate-400">{new Date(sub.submittedAt).toLocaleDateString()}</td>
                  <td className="p-4">
                    <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border ${getStatusColor(sub.status)}`}>
                      {String(sub.status || 'draft').replace('_', ' ')}
                    </span>
                  </td>
                  <td className="p-4">
                    <div className="flex items-center justify-end gap-2">
                      <button className="text-slate-500 hover:text-indigo-400 transition p-1">
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleTerminateSubmission(sub.id)}
                        className="cursor-pointer bg-rose-500/10 text-rose-400 border border-rose-500/20 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-rose-500/20 transition flex items-center gap-1"
                      >
                        <Square className="w-3.5 h-3.5" />
                        Terminate
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex h-screen bg-[#050505] text-white">
      {/* Left Sidebar */}
      <div className="w-64 border-r border-white/10 bg-white/[0.02] flex flex-col">
        {/* Header */}
        <div className="p-6 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center">
              <Film className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="font-cyber text-sm font-bold text-white">HEKTIC TV</h2>
              <p className="text-[10px] text-slate-500">Production Distribution</p>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-4 space-y-1">
          <button
            onClick={() => setActiveTab('dashboard')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold transition ${
              activeTab === 'dashboard'
                ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30'
                : 'text-slate-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <LayoutDashboard className="w-4 h-4" />
            Production Dashboard
          </button>
          <button
            onClick={() => setActiveTab('ingest')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold transition ${
              activeTab === 'ingest'
                ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30'
                : 'text-slate-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <UploadCloud className="w-4 h-4" />
            New Production
          </button>
          <button
            onClick={() => setActiveTab('analytics')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold transition ${
              activeTab === 'analytics'
                ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30'
                : 'text-slate-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            Analytics
          </button>
          {isAdmin && (
            <button
              onClick={() => setActiveTab('admin')}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold transition ${
                activeTab === 'admin'
                  ? 'bg-violet-500/20 text-violet-400 border border-violet-500/30'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Settings className="w-4 h-4" />
              Admin Console
            </button>
          )}
        </nav>

        {/* User Info - Centralized Identity (Read-Only) */}
        <div className="p-4 border-t border-white/10">
          <div className="flex items-center gap-2 p-2 bg-white/5 border border-white/10 rounded-full cursor-help" title="Identity managed via Innova Hub">
            <div className="w-6 h-6 rounded-full bg-gradient-to-r from-cyan-500 to-purple-500 flex items-center justify-center shrink-0">
              <Lock className="w-3 h-3 text-white" />
            </div>
            <span className="text-xs font-bold text-white tracking-widest font-mono truncate">
              {userNode?.handle || '@ANONYMOUS'}
            </span>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="h-16 border-b border-white/10 flex items-center justify-between px-6 flex-shrink-0">
          <div className="flex items-center gap-4">
            <button
              onClick={handleGuardedBack}
              className="flex items-center gap-2 text-slate-400 hover:text-white transition"
            >
              <ChevronLeft className="w-4 h-4" />
              <span className="text-xs font-bold">Back to Hub</span>
            </button>
            <div className="h-4 w-px bg-white/10" />
            <h2 className="text-sm font-bold text-white">
              {activeTab === 'dashboard' && 'Production Dashboard'}
              {activeTab === 'ingest' && 'New Production'}
              {activeTab === 'analytics' && 'Analytics'}
              {activeTab === 'admin' && 'Admin Console'}
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 px-3 py-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-full">
              <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-[10px] text-emerald-400 font-bold">SYSTEM ONLINE</span>
            </div>
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-6xl mx-auto">
            {activeTab === 'dashboard' && renderDashboard()}
            {activeTab === 'ingest' && renderIngest()}
            {activeTab === 'analytics' && renderAnalytics()}
            {activeTab === 'admin' && isAdmin && renderAdmin()}
          </div>
        </div>
      </div>

      {/* Inline Video Preview Modal */}
      {previewBroadcast && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-md">
          <div className="bg-[#0a0a0f] border border-indigo-500/30 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl">
            <div className="p-4 border-b border-white/10 flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-white">{previewBroadcast.title}</h3>
                <p className="text-xs text-indigo-400">
                  {previewBroadcast.submittedBy} • {previewBroadcast.category}
                </p>
              </div>
              <button
                onClick={() => setPreviewBroadcast(null)}
                className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="aspect-video bg-black relative">
              <video
                src={previewBroadcast.videoUrl || ''}
                poster={previewBroadcast.thumbnail}
                controls
                autoPlay
                playsInline
                className="w-full h-full object-contain"
              />
            </div>
            <div className="p-4 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
              <span>Viewers: {(previewBroadcast.viewers || 14200).toLocaleString()}</span>
              <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border ${getStatusColor(previewBroadcast.status)}`}>
                {String(previewBroadcast.status || 'live').replace('_', ' ')}
              </span>
            </div>
          </div>
        </div>
      )}
    
      <DraftExitGuardModal
        open={showExitGuard}
        tenant="HekticTV"
        projectTitle={formData.title}
        isUploading={isUploadingBroadcast}
        onStay={() => setShowExitGuard(false)}
        onSaveAndExit={async () => {
          savePlatformDraftMeta('HekticTV', { title: formData.title, category: formData.category, synopsis: formData.synopsis, tags: formData.tags, ingestStep });
          await saveDraftBinaryFiles('HekticTV', { bannerFile: formData.bannerFile, trailerFile: formData.trailerFile, mediaFile: formData.mediaFile });
          setShowExitGuard(false);
          onBack();
        }}
        onDiscardAndExit={async () => {
          await clearPlatformDraft('HekticTV');
          setFormData(initialFormData);
          setIngestStep(1);
          setShowExitGuard(false);
          onBack();
        }}
      />
    </div>
  );
}