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
  sku: string;
  seasonSequence: number;
  episodeNumber: number;
  episodeType: 'Episode' | 'Pilot' | 'Finale' | 'Bonus Clip';
  title: string;
  synopsis: string;
  ratingOverride: string;
  runtimeMinutes: string;
  mediaFile: File | null;
  thumbnailFile: File | null;
  captionFile: File | null;
  captionLang: string;
}

interface SeriesSeasonDraft {
  id: string;
  seasonSequence: number;
  seasonName: string;
  seasonSku: string;
  episodes: SeriesEpisodeDraft[];
}

interface BroadcastFormData {
  productionFormat: 'film' | 'series';
  titleSku: string;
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
  territories: string[];
  pricingModel: 'included_node' | 'ad_supported_free' | 'tvod_purchase_rent';
  buyEpisodePrice: string;
  buySeasonOrFilmPrice: string;
  rightsConfirmed: boolean;
  bannerFile: File | null;
  verticalPosterFile: File | null;
  trailerFile: File | null;
  mediaFile: File | null;
  captionFile: File | null;
  captionLang: string;
  seasons: SeriesSeasonDraft[];
  episodes: SeriesEpisodeDraft[];
  bannerPreview: string | null;
  verticalPosterPreview: string | null;
  trailerPreview: string | null;
  mediaPreview: string | null;
}

interface HekticSubmission {
  id: string;
  sku?: string;
  contentType?: string;
  seasonCount?: number;
  episodeCount?: number;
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
type SlateSection = 'all' | 'basic' | 'metadata' | 'avails' | 'artwork' | 'episodes';

interface HekticDashboardProps {
  userNode: any;
  onBack: () => void;
  submissions: any[];
  setSubmissions: any;
}

const genres = ['Esports', 'Extreme Sports', 'Reality TV', 'Music & The Mosh Pit'];
const REGIONS = [
  { id: 'WORLDWIDE', name: 'Worldwide (All Territories)', flag: '🌐' },
  { id: 'US', name: 'United States (US)', flag: '🇺🇸' },
  { id: 'GB', name: 'United Kingdom (GB)', flag: '🇬🇧' },
  { id: 'CA', name: 'Canada (CA)', flag: '🇨🇦' },
  { id: 'EU', name: 'European Union (EU)', flag: '🇪🇺' },
  { id: 'AU', name: 'Australia & NZ (ANZ)', flag: '🇦🇺' },
];

const genHekticSku = (prefix = 'HEK'): string => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return `${prefix}-${code}`;
};

const createBlankEpisode = (num: number, seasonSeq = 1): SeriesEpisodeDraft => ({
  id: 'ep-' + seasonSeq + '-' + num + '-' + Math.random().toString(36).slice(2, 6),
  sku: genHekticSku(`S${seasonSeq}E${num}`),
  seasonSequence: seasonSeq,
  episodeNumber: num,
  episodeType: num === 1 ? 'Pilot' : 'Episode',
  title: '',
  synopsis: '',
  ratingOverride: '',
  runtimeMinutes: '',
  mediaFile: null,
  thumbnailFile: null,
  captionFile: null,
  captionLang: 'en-US',
});

const createBlankSeason = (seq: number, seriesTitle = ''): SeriesSeasonDraft => ({
  id: 'season-' + seq + '-' + Math.random().toString(36).slice(2, 6),
  seasonSequence: seq,
  seasonName: seriesTitle ? `${seriesTitle} - Season ${seq}` : `Season ${seq}`,
  seasonSku: genHekticSku(`SEAS${seq}`),
  episodes: [createBlankEpisode(1, seq)],
});

const initialFormData: BroadcastFormData = {
  productionFormat: 'series',
  titleSku: genHekticSku('HEKTIC'),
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
  territories: ['WORLDWIDE', 'US', 'GB'],
  pricingModel: 'included_node',
  buyEpisodePrice: '1.99',
  buySeasonOrFilmPrice: '9.99',
  rightsConfirmed: true,
  bannerFile: null,
  verticalPosterFile: null,
  trailerFile: null,
  mediaFile: null,
  captionFile: null,
  captionLang: 'en-US',
  seasons: [createBlankSeason(1)],
  episodes: [createBlankEpisode(1, 1)],
  bannerPreview: null,
  verticalPosterPreview: null,
  trailerPreview: null,
  mediaPreview: null,
};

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
  const [activeSlateSection, setActiveSlateSection] = useState<SlateSection>('all');
  const [expandedSeasons, setExpandedSeasons] = useState<Record<string, boolean>>({});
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
    const flatSeasonEpisodes: SeriesEpisodeDraft[] = isSeriesMode
      ? formData.seasons.flatMap((s) =>
          s.episodes.map((ep) => ({ ...ep, seasonSequence: s.seasonSequence }))
        )
      : [];

    const episodeBytes = isSeriesMode
      ? flatSeasonEpisodes.reduce(
          (sum, ep) => sum + (ep.mediaFile?.size || 0) + (ep.thumbnailFile?.size || 0) + (ep.captionFile?.size || 0),
          0
        )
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

    if (!formData.title.trim() || !formData.synopsis.trim()) {
      setHekUploadError('Complete Basic Info & Metadata (Title and Synopsis) before publishing.');
      setActiveSlateSection('basic');
      return;
    }

    if (isSeriesMode) {
      const missingEp = flatSeasonEpisodes.find((ep) => !ep.title.trim() || !ep.mediaFile);
      if (flatSeasonEpisodes.length === 0 || missingEp) {
        setHekUploadError(
          missingEp
            ? `Season ${missingEp.seasonSequence}, Episode ${missingEp.episodeNumber} needs both an Episode Title and an MP4/MOV Master video.`
            : 'Add at least 1 Episode with a Master MP4/MOV file.'
        );
        setActiveSlateSection('episodes');
        return;
      }
    } else if (!formData.mediaFile) {
      setHekUploadError('Attach a Feature Master MP4 or MOV file in the Master Delivery section.');
      setActiveSlateSection('episodes');
      return;
    }

    setIsUploadingBroadcast(true);
    setHekUploadError('');
    setHekUploadPct(1);
    setHekUploadMbText('Uploading Artwork & Initializing Cloud Slate...');
    const generatedId = formData.titleSku || ('HEK-' + Date.now().toString().slice(-6));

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
      const uploadedSeasonsMeta: any[] = [];

      if (isSeriesMode) {
        const totalEps = flatSeasonEpisodes.length;
        let globalEpIdx = 0;

        for (const season of formData.seasons) {
          const seasonEpsOut: any[] = [];
          for (const ep of season.episodes) {
            const curIdx = globalEpIdx++;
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
                  const overall = Math.max(2, Math.round(((curIdx + pct / 100) / totalEps) * 100));
                  setHekUploadPct(overall);
                  setHekUploadMbText(`S${season.seasonSequence}:E${ep.episodeNumber} (${curIdx + 1}/${totalEps}) • ${upMB} / ${totMB} MB`);
                }
              );

            if (!epVideoUrl) {
              throw new Error(`S${season.seasonSequence}:E${ep.episodeNumber} ("${ep.title}") failed to upload.`);
            }

            const finalEpThumb = epCustomThumb || epAutoThumb || explicitBanner || verticalPosterUrl;
            const epRecord = {
              id: ep.sku || `${generatedId}-S${season.seasonSequence}E${ep.episodeNumber}`,
              sku: ep.sku,
              seasonNumber: season.seasonSequence,
              seasonName: season.seasonName,
              episodeNumber: ep.episodeNumber,
              episodeType: ep.episodeType || 'Episode',
              title: ep.title.trim(),
              synopsis: ep.synopsis.trim() || formData.synopsis.trim(),
              contentRating: ep.ratingOverride || formData.contentRating || 'TV-14',
              duration: epDur || (ep.runtimeMinutes ? `${ep.runtimeMinutes}m` : 'HD EPISODE'),
              videoUrl: epVideoUrl,
              thumbnail: finalEpThumb,
              captionUrl: epCaptionUrl,
              captionLang: ep.captionLang || formData.language || 'en-US',
            };

            if (uploadedEpisodes.length === 0) {
              primaryVideoUrl = epVideoUrl;
              primaryThumbUrl = primaryThumbUrl || finalEpThumb;
              primaryCaptionUrl = epCaptionUrl;
              primaryDurationLabel = `${formData.seasons.length} ${formData.seasons.length === 1 ? 'SEASON' : 'SEASONS'} • ${totalEps} EPS`;
            }

            uploadedEpisodes.push(epRecord);
            seasonEpsOut.push(epRecord);
          }

          uploadedSeasonsMeta.push({
            seasonSequence: season.seasonSequence,
            seasonName: season.seasonName || `${formData.title.trim()} - Season ${season.seasonSequence}`,
            seasonSku: season.seasonSku,
            episodeCount: seasonEpsOut.length,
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
            setHekUploadPct(Math.max(2, pct));
            setHekUploadMbText(`${upMB} MB / ${totMB} MB`);
          }
        );
        if (!videoUrl) throw new Error('Feature Master video failed to upload.');
        primaryVideoUrl = videoUrl;
        primaryThumbUrl = explicitBanner || thumbnailUrl || verticalPosterUrl;
        primaryDurationLabel = durationLabel || 'FEATURE PRESENTATION';
      }

      const initialStatus = isAdmin ? 'approved' : 'pending';
      const payload = {
        id: generatedId,
        sku: formData.titleSku,
        tenant: 'HekticTV',
        type: isSeriesMode ? 'series' : 'film',
        productionFormat: formData.productionFormat,
        isSeries: isSeriesMode,
        seasonNumber: isSeriesMode ? formData.seasons[0]?.seasonSequence || 1 : undefined,
        seasonCount: isSeriesMode ? formData.seasons.length : 0,
        seasons: isSeriesMode ? uploadedSeasonsMeta : [],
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
        territories: formData.territories,
        pricingModel: formData.pricingModel,
        buyEpisodePrice: formData.pricingModel === 'tvod_purchase_rent' ? formData.buyEpisodePrice : '0.00',
        buySeasonOrFilmPrice: formData.pricingModel === 'tvod_purchase_rent' ? formData.buySeasonOrFilmPrice : '0.00',
        copyrightHolder: formData.copyrightHolder.trim() || activeHandle,
        rightsConfirmed: Boolean(formData.rightsConfirmed),
        duration: primaryDurationLabel,
        synopsis: formData.synopsis.trim() || formData.logline.trim(),
        description: formData.synopsis.trim() || formData.logline.trim(),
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
        sku: formData.titleSku,
        contentType: isSeriesMode ? 'Series' : 'Feature Film',
        seasonCount: isSeriesMode ? formData.seasons.length : 0,
        episodeCount: isSeriesMode ? uploadedEpisodes.length : 1,
        title: isSeriesMode
          ? `${formData.title.trim()} (${formData.seasons.length}S • ${uploadedEpisodes.length} Eps)`
          : formData.title.trim(),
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
      setFormData({
        ...initialFormData,
        titleSku: genHekticSku('HEKTIC'),
        seasons: [createBlankSeason(1)],
        episodes: [createBlankEpisode(1, 1)],
      });
      setIngestStep(1);
      setActiveSlateSection('all');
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
      case 'draft': return 'text-red-400 bg-red-600/10 border-red-600/20';
      default: return 'text-slate-400 bg-slate-500/10 border-slate-500/20';
    }
  };

  const renderDashboard = () => (
    <div className="space-y-6">
      {/* Stats Overview */}
      <div className="grid grid-cols-4 gap-4">
        <div className="bg-zinc-950/90 rounded-xl p-4 border border-red-600/20">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Total Productions</p>
              <p className="text-2xl font-black text-white mt-1">{allSubmissions.length}</p>
            </div>
            <Film className="w-8 h-8 text-red-400" />
          </div>
        </div>
        <div className="bg-zinc-950/90 rounded-xl p-4 border border-amber-500/20">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Pending Review</p>
              <p className="text-2xl font-black text-white mt-1">{pendingSubmissions.length}</p>
            </div>
            <Clock className="w-8 h-8 text-amber-400" />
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
        <div className="bg-zinc-950/90 rounded-xl p-4 border border-red-600/20">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Total Viewers</p>
              <p className="text-2xl font-black text-white mt-1">
                {allSubmissions.reduce((acc, s) => acc + (s.viewers || 0), 0).toLocaleString()}
              </p>
            </div>
            <Users className="w-8 h-8 text-red-400" />
          </div>
        </div>
      </div>

      {/* Recent Productions */}
      <div className="bg-zinc-950/90 rounded-xl p-6 border border-red-600/10">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-cyber text-sm font-bold tracking-wider text-white">RECENT PRODUCTIONS</h3>
          <button
            onClick={() => { setActiveTab('ingest'); setIngestStep(1); setActiveSlateSection('all'); }}
            className="cursor-pointer bg-red-600 hover:bg-red-400 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition"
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
                className="flex items-center justify-between p-4 bg-slate-900/50 hover:bg-slate-900/80 cursor-pointer rounded-xl border border-white/5 hover:border-red-600/30 transition"
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-lg bg-red-600/10 overflow-hidden flex items-center justify-center">
                    {sub.thumbnail ? (
                      <img src={sub.thumbnail} alt={sub.title} className="w-full h-full object-cover" />
                    ) : (
                      <Film className="w-5 h-5 text-red-400" />
                    )}
                  </div>
                  <div>
                    <p className="font-bold text-white text-sm">{sub.title}</p>
                    <p className="text-[10px] text-slate-400">{sub.id} • {sub.category} • {new Date(sub.submittedAt).toLocaleDateString()}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-[10px] text-red-400 font-bold flex items-center gap-1">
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

  // ==========================================================================
  // UNIFIED HEKTIC STUDIO SLATE (Beats Amazon Prime Video Slate — Zero Maze!)
  // ==========================================================================
  const addSeason = () => {
    setFormData((prev) => {
      const nextSeq = prev.seasons.length + 1;
      const newS = createBlankSeason(nextSeq, prev.title.trim());
      setExpandedSeasons((exp) => ({ ...exp, [newS.id]: true }));
      return { ...prev, seasons: [...prev.seasons, newS] };
    });
  };

  const removeSeason = (seasonId: string) => {
    setFormData((prev) => {
      if (prev.seasons.length <= 1) return prev;
      const next = prev.seasons
        .filter((s) => s.id !== seasonId)
        .map((s, idx) => ({
          ...s,
          seasonSequence: idx + 1,
          episodes: s.episodes.map((ep) => ({ ...ep, seasonSequence: idx + 1 })),
        }));
      return { ...prev, seasons: next };
    });
  };

  const updateSeasonMeta = (seasonId: string, patch: Partial<SeriesSeasonDraft>) => {
    setFormData((prev) => ({
      ...prev,
      seasons: prev.seasons.map((s) => (s.id === seasonId ? { ...s, ...patch } : s)),
    }));
  };

  const addEpisodeToSeason = (seasonId: string) => {
    setFormData((prev) => ({
      ...prev,
      seasons: prev.seasons.map((s) => {
        if (s.id !== seasonId) return s;
        const nextNum = s.episodes.length + 1;
        return { ...s, episodes: [...s.episodes, createBlankEpisode(nextNum, s.seasonSequence)] };
      }),
    }));
  };

  const removeEpisodeFromSeason = (seasonId: string, epId: string) => {
    setFormData((prev) => ({
      ...prev,
      seasons: prev.seasons.map((s) => {
        if (s.id !== seasonId || s.episodes.length <= 1) return s;
        const filtered = s.episodes
          .filter((ep) => ep.id !== epId)
          .map((ep, i) => ({ ...ep, episodeNumber: i + 1 }));
        return { ...s, episodes: filtered };
      }),
    }));
  };

  const updateSeasonEpisode = (seasonId: string, epId: string, patch: Partial<SeriesEpisodeDraft>) => {
    setFormData((prev) => ({
      ...prev,
      seasons: prev.seasons.map((s) => {
        if (s.id !== seasonId) return s;
        return {
          ...s,
          episodes: s.episodes.map((ep) => (ep.id === epId ? { ...ep, ...patch } : ep)),
        };
      }),
    }));
  };

  const toggleTerritory = (id: string) => {
    setFormData((prev) => {
      const exists = prev.territories.includes(id);
      const next = exists ? prev.territories.filter((t) => t !== id) : [...prev.territories, id];
      return { ...prev, territories: next.length > 0 ? next : ['WORLDWIDE'] };
    });
  };

  const renderIngest = () => {
    const isSeriesMode = formData.productionFormat === 'series';
    const totalEpisodes = formData.seasons.reduce((sum, s) => sum + s.episodes.length, 0);

    // Readiness checks (mirroring Prime Video Slate status pills, all on 1 clean screen!)
    const basicReady = Boolean(formData.title.trim() && formData.titleSku.trim() && formData.category);
    const metaReady = Boolean(formData.synopsis.trim() && formData.contentRating && formData.rightsConfirmed);
    const availsReady = formData.territories.length > 0;
    const artworkHasCustom = Boolean(formData.bannerFile || formData.verticalPosterFile || formData.trailerFile);
    const deliveryReady = isSeriesMode
      ? formData.seasons.length > 0 &&
        formData.seasons.every((s) => s.episodes.length > 0 && s.episodes.every((ep) => ep.title.trim() && ep.mediaFile))
      : Boolean(formData.mediaFile);

    const readyToPublish = basicReady && metaReady && availsReady && deliveryReady;

    const sectionNav: { id: SlateSection; num: string; label: string; sub: string; ready: boolean; optional?: boolean }[] = [
      {
        id: 'basic',
        num: '01',
        label: 'Basic Info & Format',
        sub: isSeriesMode ? `Series • SKU ${formData.titleSku}` : `Feature Film • SKU ${formData.titleSku}`,
        ready: basicReady,
      },
      {
        id: 'metadata',
        num: '02',
        label: 'Metadata & Credits',
        sub: `${formData.contentRating} • ${formData.language} • Cast & Crew`,
        ready: metaReady,
      },
      {
        id: 'avails',
        num: '03',
        label: 'Avails & Pricing',
        sub: `${formData.territories.length} Territories • ${formData.pricingModel === 'tvod_purchase_rent' ? 'TVOD' : 'Node Stream'}`,
        ready: availsReady,
      },
      {
        id: 'artwork',
        num: '04',
        label: 'Artwork & Trailer',
        sub: artworkHasCustom ? 'Custom Key Art Attached' : 'Auto Bright-Frame Ready',
        ready: true,
        optional: !artworkHasCustom,
      },
      {
        id: 'episodes',
        num: '05',
        label: isSeriesMode ? 'Seasons & Episodes' : 'Feature Master & CC',
        sub: isSeriesMode ? `${formData.seasons.length} Seasons • ${totalEpisodes} Episodes` : (formData.mediaFile ? formData.mediaFile.name : 'Attach Master .MP4/.MOV'),
        ready: deliveryReady,
      },
    ];

    const showSec = (sec: SlateSection) => activeSlateSection === 'all' || activeSlateSection === sec;

    return (
      <div className="space-y-6 pb-16">
        {/* TOP STUDIO SLATE HEADER + CLICKABLE READINESS MATRIX */}
        <div className="bg-[#0b0b0e] border-2 border-red-600/60 rounded-2xl p-5 shadow-[0_0_35px_rgba(220,38,38,0.16)] space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-red-600/25 pb-4">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="px-2.5 py-0.5 rounded bg-red-600 text-white font-mono text-[10px] font-black uppercase tracking-widest">
                  HEKTIC STUDIO SLATE
                </span>
                <span className="font-mono text-xs text-amber-400 font-bold">
                  SKU: {formData.titleSku}
                </span>
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-black uppercase ${
                  readyToPublish ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                }`}>
                  {readyToPublish ? '● READY FOR PUBLISHING' : '● DRAFT IN PROGRESS'}
                </span>
              </div>
              <h3 className="text-xl font-black text-white uppercase tracking-wide mt-1.5">
                {formData.title.trim() || (isSeriesMode ? 'Untitled Hektic Series' : 'Untitled Hektic Feature')}
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveSlateSection('all')}
                className={`cursor-pointer px-3.5 py-2 rounded-lg font-mono text-xs font-black uppercase border transition ${
                  activeSlateSection === 'all'
                    ? 'bg-red-600 text-white border-red-400 shadow-[0_0_15px_rgba(220,38,38,0.4)]'
                    : 'bg-zinc-900 text-zinc-300 border-white/15 hover:border-red-500'
                }`}
              >
                Show All Sections
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirm('Reset current draft to a fresh blank slate?')) {
                    clearPlatformDraft('HekticTV');
                    setFormData({
                      ...initialFormData,
                      titleSku: genHekticSku('HEKTIC'),
                      seasons: [createBlankSeason(1)],
                      episodes: [createBlankEpisode(1, 1)],
                    });
                    setActiveSlateSection('all');
                  }
                }}
                className="cursor-pointer px-3 py-2 rounded-lg bg-zinc-900 hover:bg-red-950/60 text-zinc-400 hover:text-red-300 border border-white/10 font-mono text-xs uppercase"
              >
                Reset Blank Slate
              </button>
            </div>
          </div>

          {/* Clickable 5-Card Readiness Bar (Click Any Section Anytime!) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {sectionNav.map((sec) => {
              const isFocused = activeSlateSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveSlateSection(activeSlateSection === sec.id ? 'all' : sec.id)}
                  className={`cursor-pointer p-3 rounded-xl border-2 text-left transition-all ${
                    isFocused
                      ? 'border-red-500 bg-red-950/40 shadow-[0_0_20px_rgba(220,38,38,0.28)]'
                      : 'border-white/10 bg-zinc-950/90 hover:border-red-500/50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono text-[10px] font-black text-red-500">SECTION {sec.num}</span>
                    {sec.ready ? (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 font-mono text-[9px] font-black uppercase">
                        ✓ {sec.optional ? 'Auto' : 'Ready'}
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded bg-red-600/25 text-red-400 font-mono text-[9px] font-black uppercase">
                        ! Required
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-black text-white uppercase truncate">{sec.label}</p>
                  <p className="text-[10px] text-zinc-400 truncate mt-0.5">{sec.sub}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* ================================================================ */}
        {/* SECTION 01: BASIC INFO, CONTENT TYPE (SERIES VS FILM) & SKU      */}
        {/* ================================================================ */}
        {showSec('basic') && (
          <div className="bg-[#0b0b0e] border-2 border-white/15 hover:border-red-600/45 rounded-2xl p-6 space-y-5 transition">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-lg bg-red-600 text-white font-mono text-xs font-black flex items-center justify-center">01</span>
                <div>
                  <h4 className="font-cyber text-sm font-black uppercase tracking-wider text-white">Basic Info &amp; Content Format</h4>
                  <p className="text-[11px] text-zinc-400">Title name, content type (Episodic Series vs. Standalone Film), channel, and catalog SKU</p>
                </div>
              </div>
              {basicReady && <span className="text-xs font-mono font-bold text-emerald-400">✓ Complete</span>}
            </div>

            {/* Format Toggle */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setFormData((prev) => ({ ...prev, productionFormat: 'series' }))}
                className={`cursor-pointer p-4 rounded-xl border-2 text-left transition-all ${
                  isSeriesMode
                    ? 'border-red-600 bg-red-950/35 shadow-[0_0_25px_rgba(220,38,38,0.25)]'
                    : 'border-white/10 bg-zinc-950 hover:border-red-600/40'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-cyber text-xs font-black uppercase text-white">📺 Episodic Series (Seasons &amp; Episodes)</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-black uppercase ${isSeriesMode ? 'bg-red-600 text-white' : 'bg-zinc-800 text-zinc-400'}`}>
                    {isSeriesMode ? 'ACTIVE' : 'SELECT'}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 mt-1">
                  Organize Seasons (S1, S2...) and upload multiple Episodes per season with individual titles, synopses, SKUs &amp; captions.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setFormData((prev) => ({ ...prev, productionFormat: 'film' }))}
                className={`cursor-pointer p-4 rounded-xl border-2 text-left transition-all ${
                  !isSeriesMode
                    ? 'border-red-600 bg-red-950/35 shadow-[0_0_25px_rgba(220,38,38,0.25)]'
                    : 'border-white/10 bg-zinc-950 hover:border-red-600/40'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-cyber text-xs font-black uppercase text-white">🎬 Standalone Feature Film / Special</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-black uppercase ${!isSeriesMode ? 'bg-red-600 text-white' : 'bg-zinc-800 text-zinc-400'}`}>
                    {!isSeriesMode ? 'ACTIVE' : 'SELECT'}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 mt-1">
                  Single feature-length movie, documentary, tournament special, or concert film with trailer, artwork &amp; closed captions.
                </p>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-5">
                <label className="text-[10px] font-cyber text-zinc-300 block mb-1.5 uppercase font-bold">
                  {isSeriesMode ? 'Series Title *' : 'Feature Title *'}
                </label>
                <input
                  type="text"
                  value={formData.title}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFormData((prev) => ({
                      ...prev,
                      title: val,
                      seasons: prev.seasons.map((s) =>
                        s.seasonName.startsWith('Season ') || !s.seasonName
                          ? { ...s, seasonName: val ? `${val} - Season ${s.seasonSequence}` : `Season ${s.seasonSequence}` }
                          : s
                      ),
                    }));
                  }}
                  placeholder={isSeriesMode ? 'e.g. Band Wars' : 'Enter feature film or special title'}
                  className="w-full bg-zinc-950 text-white rounded-xl border border-white/15 focus:border-red-500 p-3 text-sm outline-none"
                />
              </div>

              <div className="md:col-span-4">
                <label className="text-[10px] font-cyber text-zinc-300 block mb-1.5 uppercase font-bold">Hektic Network Channel *</label>
                <select
                  value={formData.category}
                  onChange={(e) => setFormData((prev) => ({ ...prev, category: e.target.value }))}
                  className="w-full bg-zinc-950 text-white rounded-xl border border-white/15 focus:border-red-500 p-3 text-sm outline-none"
                >
                  {genres.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <label className="text-[10px] font-cyber text-amber-400 block mb-1.5 uppercase font-bold">Catalog SKU (Auto)</label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={formData.titleSku}
                    onChange={(e) => setFormData((prev) => ({ ...prev, titleSku: e.target.value.toUpperCase() }))}
                    className="w-full bg-zinc-950 text-amber-300 rounded-xl border border-amber-500/30 p-3 text-xs font-mono font-bold outline-none"
                  />
                  <button
                    type="button"
                    title="Generate random SKU"
                    onClick={() => setFormData((prev) => ({ ...prev, titleSku: genHekticSku('HEKTIC') }))}
                    className="px-3 rounded-xl bg-zinc-900 hover:bg-red-600 text-xs font-mono text-white border border-white/15 cursor-pointer"
                  >
                    ↻
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* SECTION 02: GLOBAL METADATA, RATINGS & CAST/CREW CREDITS         */}
        {/* ================================================================ */}
        {showSec('metadata') && (
          <div className="bg-[#0b0b0e] border-2 border-white/15 hover:border-red-600/45 rounded-2xl p-6 space-y-5 transition">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-lg bg-red-600 text-white font-mono text-xs font-black flex items-center justify-center">02</span>
                <div>
                  <h4 className="font-cyber text-sm font-black uppercase tracking-wider text-white">Global Metadata, Ratings &amp; Credits</h4>
                  <p className="text-[11px] text-zinc-400">Synopsis, logline, maturity rating, default locale language, technical specs &amp; cast/crew</p>
                </div>
              </div>
              {metaReady && <span className="text-xs font-mono font-bold text-emerald-400">✓ Complete</span>}
            </div>

            <div>
              <label className="text-[10px] font-cyber text-zinc-300 block mb-1.5 uppercase font-bold">Short Logline (1-Sentence TV Banner Hook)</label>
              <input
                type="text"
                maxLength={200}
                value={formData.logline}
                onChange={(e) => setFormData((prev) => ({ ...prev, logline: e.target.value }))}
                placeholder="One punchy sentence viewers see on the Fire TV hero banner..."
                className="w-full bg-zinc-950 text-white rounded-xl border border-white/15 focus:border-red-500 p-3 text-sm outline-none"
              />
            </div>

            <div>
              <label className="text-[10px] font-cyber text-zinc-300 block mb-1.5 uppercase font-bold">Full Synopsis / Description *</label>
              <textarea
                rows={3}
                value={formData.synopsis}
                onChange={(e) => setFormData((prev) => ({ ...prev, synopsis: e.target.value }))}
                placeholder="Complete series or film description for catalog pages and Amazon Fire TV..."
                className="w-full bg-zinc-950 text-white rounded-xl border border-white/15 focus:border-red-500 p-3 text-sm outline-none"
              />
            </div>

            <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
              <div>
                <label className="text-[10px] font-cyber text-zinc-400 block mb-1 uppercase font-bold">Release Year</label>
                <input
                  type="text"
                  value={formData.releaseYear}
                  onChange={(e) => setFormData((prev) => ({ ...prev, releaseYear: e.target.value }))}
                  className="w-full bg-zinc-950 text-white rounded-xl border border-white/15 p-2.5 text-xs font-mono outline-none focus:border-red-500"
                />
              </div>
              <div>
                <label className="text-[10px] font-cyber text-zinc-400 block mb-1 uppercase font-bold">Maturity Rating</label>
                <select
                  value={formData.contentRating}
                  onChange={(e) => setFormData((prev) => ({ ...prev, contentRating: e.target.value }))}
                  className="w-full bg-zinc-950 text-white rounded-xl border border-white/15 p-2.5 text-xs outline-none focus:border-red-500"
                >
                  {['TV-MA', 'TV-14', 'TV-PG', 'PG-13', 'R', 'G', 'NR'].map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-cyber text-zinc-400 block mb-1 uppercase font-bold">Default Language</label>
                <select
                  value={formData.language}
                  onChange={(e) => setFormData((prev) => ({ ...prev, language: e.target.value }))}
                  className="w-full bg-zinc-950 text-white rounded-xl border border-white/15 p-2.5 text-xs outline-none focus:border-red-500"
                >
                  <option value="en-US">English (en-US)</option>
                  <option value="es-ES">Spanish (es-ES)</option>
                  <option value="fr-FR">French (fr-FR)</option>
                  <option value="de-DE">German (de-DE)</option>
                  <option value="ja-JP">Japanese (ja-JP)</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] font-cyber text-zinc-400 block mb-1 uppercase font-bold">Origin Country</label>
                <input
                  type="text"
                  value={formData.countryOfOrigin}
                  onChange={(e) => setFormData((prev) => ({ ...prev, countryOfOrigin: e.target.value }))}
                  className="w-full bg-zinc-950 text-white rounded-xl border border-white/15 p-2.5 text-xs outline-none focus:border-red-500"
                />
              </div>
              <div>
                <label className="text-[10px] font-cyber text-zinc-400 block mb-1 uppercase font-bold">Aspect Ratio</label>
                <select
                  value={formData.aspectRatio}
                  onChange={(e) => setFormData((prev) => ({ ...prev, aspectRatio: e.target.value }))}
                  className="w-full bg-zinc-950 text-white rounded-xl border border-white/15 p-2.5 text-xs outline-none focus:border-red-500"
                >
                  <option value="16:9 HD/4K">16:9 Widescreen</option>
                  <option value="2.39:1 Scope">2.39:1 Anamorphic</option>
                  <option value="1.85:1 Flat">1.85:1 Cinema Flat</option>
                  <option value="4:3 Vintage">4:3 Retro</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] font-cyber text-zinc-400 block mb-1 uppercase font-bold">Audio Mix</label>
                <select
                  value={formData.audioMix}
                  onChange={(e) => setFormData((prev) => ({ ...prev, audioMix: e.target.value }))}
                  className="w-full bg-zinc-950 text-white rounded-xl border border-white/15 p-2.5 text-xs outline-none focus:border-red-500"
                >
                  <option value="Stereo 2.0">Stereo 2.0</option>
                  <option value="5.1 Surround">5.1 Surround</option>
                  <option value="Dolby Atmos">Dolby Atmos</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="text-[10px] font-cyber text-zinc-400 block mb-1 uppercase font-bold">Director(s)</label>
                <input
                  type="text"
                  value={formData.director}
                  onChange={(e) => setFormData((prev) => ({ ...prev, director: e.target.value }))}
                  placeholder="e.g. Twizted Images Cinema"
                  className="w-full bg-zinc-950 text-white rounded-xl border border-white/15 p-2.5 text-xs outline-none focus:border-red-500"
                />
              </div>
              <div>
                <label className="text-[10px] font-cyber text-zinc-400 block mb-1 uppercase font-bold">Producer(s) / Studio</label>
                <input
                  type="text"
                  value={formData.producers}
                  onChange={(e) => setFormData((prev) => ({ ...prev, producers: e.target.value }))}
                  placeholder="Studio or executive producers"
                  className="w-full bg-zinc-950 text-white rounded-xl border border-white/15 p-2.5 text-xs outline-none focus:border-red-500"
                />
              </div>
              <div>
                <label className="text-[10px] font-cyber text-zinc-400 block mb-1 uppercase font-bold">Starring Cast / Featured Talent</label>
                <input
                  type="text"
                  value={formData.cast}
                  onChange={(e) => setFormData((prev) => ({ ...prev, cast: e.target.value }))}
                  placeholder="Comma-separated cast, bands, or athletes"
                  className="w-full bg-zinc-950 text-white rounded-xl border border-white/15 p-2.5 text-xs outline-none focus:border-red-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-[10px] font-cyber text-zinc-400 block mb-1 uppercase font-bold">Search &amp; Festival Tags</label>
                <input
                  type="text"
                  value={formData.tags}
                  onChange={(e) => setFormData((prev) => ({ ...prev, tags: e.target.value }))}
                  placeholder="band wars, tournament, punk, skate, underground"
                  className="w-full bg-zinc-950 text-white rounded-xl border border-white/15 p-2.5 text-xs outline-none focus:border-red-500"
                />
              </div>
              <div>
                <label className="text-[10px] font-cyber text-zinc-400 block mb-1 uppercase font-bold">Copyright Holder / Studio Notice</label>
                <input
                  type="text"
                  value={formData.copyrightHolder}
                  onChange={(e) => setFormData((prev) => ({ ...prev, copyrightHolder: e.target.value }))}
                  placeholder="© 2026 Twizted Images Cinema"
                  className="w-full bg-zinc-950 text-white rounded-xl border border-white/15 p-2.5 text-xs outline-none focus:border-red-500"
                />
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* SECTION 03: AVAILS, TERRITORIES & MONETIZATION / TVOD PRICING    */}
        {/* ================================================================ */}
        {showSec('avails') && (
          <div className="bg-[#0b0b0e] border-2 border-white/15 hover:border-red-600/45 rounded-2xl p-6 space-y-5 transition">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-lg bg-red-600 text-white font-mono text-xs font-black flex items-center justify-center">03</span>
                <div>
                  <h4 className="font-cyber text-sm font-black uppercase tracking-wider text-white">Territory Avails &amp; Pricing Model</h4>
                  <p className="text-[11px] text-zinc-400">Select streaming territories and license type (Node Membership, Ad-Supported, or TVOD Buy Episode/Season)</p>
                </div>
              </div>
              <span className="text-xs font-mono font-bold text-emerald-400">✓ {formData.territories.length} Regions Active</span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5">
              {REGIONS.map((reg) => {
                const checked = formData.territories.includes(reg.id);
                return (
                  <button
                    key={reg.id}
                    type="button"
                    onClick={() => toggleTerritory(reg.id)}
                    className={`cursor-pointer p-2.5 rounded-xl border text-left transition flex items-center gap-2 ${
                      checked
                        ? 'border-red-500 bg-red-950/35 text-white'
                        : 'border-white/10 bg-zinc-950 text-zinc-400 hover:border-white/30'
                    }`}
                  >
                    <span>{reg.flag}</span>
                    <span className="text-[11px] font-bold truncate">{reg.id}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {[
                { id: 'included_node', title: 'Included w/ @NODE Pass (SVOD)', desc: '55% Creator Pool royalty share across Fire TV & Web' },
                { id: 'ad_supported_free', title: 'Free Ad-Supported (AVOD)', desc: 'Open access with dynamic Hektic sponsor breaks' },
                { id: 'tvod_purchase_rent', title: 'Buy Episode / Buy Season (TVOD)', desc: 'Direct pay-per-episode or full-season purchase' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setFormData((prev) => ({ ...prev, pricingModel: m.id as any }))}
                  className={`cursor-pointer p-3.5 rounded-xl border-2 text-left transition ${
                    formData.pricingModel === m.id
                      ? 'border-red-600 bg-red-950/35'
                      : 'border-white/10 bg-zinc-950 hover:border-red-500/40'
                  }`}
                >
                  <p className="text-xs font-black text-white uppercase">{m.title}</p>
                  <p className="text-[11px] text-zinc-400 mt-1">{m.desc}</p>
                </button>
              ))}
            </div>

            {formData.pricingModel === 'tvod_purchase_rent' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl bg-zinc-950 border border-amber-500/30">
                <div>
                  <label className="text-[10px] font-cyber text-amber-400 block mb-1 uppercase font-bold">Buy Single Episode (USD)</label>
                  <input
                    type="text"
                    value={formData.buyEpisodePrice}
                    onChange={(e) => setFormData((prev) => ({ ...prev, buyEpisodePrice: e.target.value }))}
                    className="w-full bg-black text-white rounded-lg border border-white/15 p-2.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-cyber text-amber-400 block mb-1 uppercase font-bold">
                    {isSeriesMode ? 'Buy Full Season (USD)' : 'Buy Feature Film (USD)'}
                  </label>
                  <input
                    type="text"
                    value={formData.buySeasonOrFilmPrice}
                    onChange={(e) => setFormData((prev) => ({ ...prev, buySeasonOrFilmPrice: e.target.value }))}
                    className="w-full bg-black text-white rounded-lg border border-white/15 p-2.5 text-xs font-mono"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================================================================ */}
        {/* SECTION 04: COVER ART, BOX ART & PROMOTIONAL TRAILER             */}
        {/* ================================================================ */}
        {showSec('artwork') && (
          <div className="bg-[#0b0b0e] border-2 border-white/15 hover:border-red-600/45 rounded-2xl p-6 space-y-4 transition">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-lg bg-red-600 text-white font-mono text-xs font-black flex items-center justify-center">04</span>
                <div>
                  <h4 className="font-cyber text-sm font-black uppercase tracking-wider text-white">Artwork &amp; Promotional Trailer</h4>
                  <p className="text-[11px] text-zinc-400">16:9 Cover Art, 2:3 Vertical Box Art &amp; Official Trailer (bright 1080p frame auto-extracts if cover art is skipped)</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* 16:9 Cover */}
              <div className="p-4 rounded-xl bg-zinc-950 border border-white/15 space-y-2">
                <label className="text-[10px] font-cyber text-red-400 block uppercase font-black">16:9 Landscape Cover Art</label>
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
                    <button type="button" onClick={() => handleFileChange('bannerFile', null)} className="text-zinc-400 hover:text-white ml-2"><X className="w-4 h-4" /></button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => bannerInputRef.current?.click()}
                    className="w-full py-5 rounded-lg border border-dashed border-red-500/35 hover:border-red-500 text-xs text-zinc-300 cursor-pointer flex flex-col items-center gap-1"
                  >
                    <Image className="w-5 h-5 text-red-500" />
                    <span className="font-bold">Select 16:9 Cover Art (JPG/PNG)</span>
                    <span className="text-[10px] text-zinc-500">1920×1080 • Optional (Auto-Frame Fallback)</span>
                  </button>
                )}
              </div>

              {/* 2:3 Box Art */}
              <div className="p-4 rounded-xl bg-zinc-950 border border-white/15 space-y-2">
                <label className="text-[10px] font-cyber text-amber-400 block uppercase font-black">2:3 Vertical Box Art</label>
                <input
                  type="file"
                  id="hek-slate-boxart"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setFormData((prev) => ({ ...prev, verticalPosterFile: f, verticalPosterPreview: f ? URL.createObjectURL(f) : null }));
                  }}
                />
                {formData.verticalPosterFile ? (
                  <div className="flex items-center justify-between bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-2.5 text-xs">
                    <span className="text-emerald-300 truncate">{formData.verticalPosterFile.name}</span>
                    <button type="button" onClick={() => setFormData((prev) => ({ ...prev, verticalPosterFile: null, verticalPosterPreview: null }))} className="text-zinc-400 hover:text-white ml-2"><X className="w-4 h-4" /></button>
                  </div>
                ) : (
                  <label
                    htmlFor="hek-slate-boxart"
                    className="w-full py-5 rounded-lg border border-dashed border-amber-500/35 hover:border-amber-400 text-xs text-zinc-300 cursor-pointer flex flex-col items-center gap-1"
                  >
                    <Film className="w-5 h-5 text-amber-400" />
                    <span className="font-bold">Select 2:3 Poster Art (JPG/PNG)</span>
                    <span className="text-[10px] text-zinc-500">1200×1600 • Show Details Box Art</span>
                  </label>
                )}
              </div>

              {/* Promotional Trailer */}
              <div className="p-4 rounded-xl bg-zinc-950 border border-white/15 space-y-2">
                <label className="text-[10px] font-cyber text-zinc-200 block uppercase font-black">Promotional Trailer / Clip</label>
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
                    <button type="button" onClick={() => handleFileChange('trailerFile', null)} className="text-zinc-400 hover:text-white ml-2"><X className="w-4 h-4" /></button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => trailerInputRef.current?.click()}
                    className="w-full py-5 rounded-lg border border-dashed border-white/20 hover:border-red-500 text-xs text-zinc-300 cursor-pointer flex flex-col items-center gap-1"
                  >
                    <FileVideo className="w-5 h-5 text-red-400" />
                    <span className="font-bold">Select Hype Trailer (.MP4/.MOV)</span>
                    <span className="text-[10px] text-zinc-500">Optional Promotional Asset</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* SECTION 05: SEASONS & EPISODES TREE (OR STANDALONE MASTER)       */}
        {/* ================================================================ */}
        {showSec('episodes') && (
          <div className="bg-[#0b0b0e] border-2 border-red-600/55 rounded-2xl p-6 space-y-5 shadow-[0_0_30px_rgba(220,38,38,0.12)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-red-600/25 pb-4">
              <div className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-lg bg-red-600 text-white font-mono text-xs font-black flex items-center justify-center">05</span>
                <div>
                  <h4 className="font-cyber text-sm font-black uppercase tracking-wider text-white">
                    {isSeriesMode
                      ? `Seasons & Episodes Manager (${formData.seasons.length} ${formData.seasons.length === 1 ? 'Season' : 'Seasons'} • ${totalEpisodes} ${totalEpisodes === 1 ? 'Episode' : 'Episodes'})`
                      : 'Standalone Feature Master & Closed Captions'}
                  </h4>
                  <p className="text-[11px] text-zinc-400">
                    {isSeriesMode
                      ? 'Add Seasons (S1, S2...) and attach each episode master (.MP4/.MOV), episode cover still, and .SRT/.VTT captions right inline.'
                      : 'Attach your 1080p/4K feature film master (.MP4/.MOV) and optional .SRT/.VTT closed captions.'}
                  </p>
                </div>
              </div>

              {isSeriesMode && (
                <button
                  type="button"
                  onClick={addSeason}
                  className="cursor-pointer px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-mono text-xs font-black uppercase tracking-wider flex items-center gap-1.5 self-start sm:self-auto"
                >
                  <Plus className="w-4 h-4" /> ADD SEASON {formData.seasons.length + 1}
                </button>
              )}
            </div>

            {!isSeriesMode ? (
              /* STANDALONE FEATURE FILM UPLOADER */
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2 p-5 rounded-xl bg-zinc-950 border-2 border-red-600/45 space-y-3">
                  <label className="text-[11px] font-cyber text-red-400 block uppercase font-black">
                    Feature Film Master Video (.MP4 / .MOV) *
                  </label>
                  <input
                    ref={mediaInputRef}
                    type="file"
                    accept="video/mp4,video/quicktime,video/*,.mp4,.mov"
                    className="hidden"
                    onChange={(e) => handleFileChange('mediaFile', e.target.files?.[0] || null)}
                  />
                  {formData.mediaFile ? (
                    <div className="flex items-center justify-between p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/40">
                      <div>
                        <p className="text-sm font-bold text-white">{formData.mediaFile.name}</p>
                        <p className="text-xs font-mono text-emerald-400 mt-0.5">
                          {(formData.mediaFile.size / (1024 * 1024)).toFixed(2)} MB • Ready for Direct Cloud Upload
                        </p>
                      </div>
                      <button type="button" onClick={() => handleFileChange('mediaFile', null)} className="p-2 hover:bg-white/10 rounded-lg">
                        <X className="w-4 h-4 text-zinc-300" />
                      </button>
                    </div>
                  ) : (
                    <div
                      onClick={() => mediaInputRef.current?.click()}
                      className="py-10 rounded-xl border-2 border-dashed border-red-600/45 hover:border-red-500 bg-black/60 cursor-pointer flex flex-col items-center justify-center text-center"
                    >
                      <UploadCloud className="w-10 h-10 text-red-500 mb-2" />
                      <p className="text-sm font-black text-white uppercase">Click to Select Feature Master (.MP4 or .MOV)</p>
                      <p className="text-xs text-zinc-400 mt-1">Direct Signed Google Cloud Upload • Auto-Faststart Ready</p>
                    </div>
                  )}
                </div>

                <div className="p-5 rounded-xl bg-zinc-950 border border-white/15 space-y-3">
                  <label className="text-[11px] font-cyber text-amber-400 block uppercase font-black">
                    Closed Captions (.SRT / .VTT)
                  </label>
                  <select
                    value={formData.captionLang}
                    onChange={(e) => setFormData((prev) => ({ ...prev, captionLang: e.target.value }))}
                    className="w-full bg-black text-white rounded-lg border border-white/15 p-2.5 text-xs"
                  >
                    <option value="en-US">English CC (en-US)</option>
                    <option value="es-ES">Spanish Subtitles (es-ES)</option>
                    <option value="fr-FR">French Subtitles (fr-FR)</option>
                  </select>
                  <input
                    type="file"
                    id="hek-film-cc-slate"
                    accept=".srt,.vtt,text/vtt,application/x-subrip"
                    className="hidden"
                    onChange={(e) => setFormData((prev) => ({ ...prev, captionFile: e.target.files?.[0] || null }))}
                  />
                  {formData.captionFile ? (
                    <div className="flex items-center justify-between bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-2.5 text-xs">
                      <span className="text-emerald-300 truncate">{formData.captionFile.name}</span>
                      <button type="button" onClick={() => setFormData((prev) => ({ ...prev, captionFile: null }))} className="text-zinc-400 hover:text-white"><X className="w-4 h-4" /></button>
                    </div>
                  ) : (
                    <label
                      htmlFor="hek-film-cc-slate"
                      className="w-full py-3.5 rounded-lg bg-black hover:border-amber-400 border border-dashed border-amber-500/40 text-xs text-amber-300 font-mono font-bold uppercase tracking-wider cursor-pointer flex items-center justify-center"
                    >
                      + Attach .SRT / .VTT Captions
                    </label>
                  )}
                </div>
              </div>
            ) : (
              /* MULTI-SEASON & MULTI-EPISODE SLATE */
              <div className="space-y-6">
                {formData.seasons.map((season) => {
                  const isCollapsed = expandedSeasons[season.id] === false;
                  const seasonReady = season.episodes.every((ep) => ep.title.trim() && ep.mediaFile);

                  return (
                    <div key={season.id} className="rounded-2xl border-2 border-red-600/40 bg-zinc-950/95 overflow-hidden">
                      {/* Season Header Bar (Matches Prime Video Slate Season Info — Inline, No Modal!) */}
                      <div className="p-4 bg-gradient-to-r from-red-950/50 via-zinc-950 to-zinc-950 border-b border-red-600/30 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 flex-1">
                          <div className="sm:col-span-2">
                            <label className="text-[9px] font-mono text-red-400 uppercase font-black block mb-1">Season Seq #</label>
                            <input
                              type="number"
                              min={1}
                              value={season.seasonSequence}
                              onChange={(e) => updateSeasonMeta(season.id, { seasonSequence: Math.max(1, Number(e.target.value) || 1) })}
                              className="w-full bg-black text-white rounded-lg border border-red-500/40 px-3 py-2 text-xs font-mono font-black"
                            />
                          </div>
                          <div className="sm:col-span-6">
                            <label className="text-[9px] font-mono text-zinc-400 uppercase font-bold block mb-1">Season Name</label>
                            <input
                              type="text"
                              value={season.seasonName}
                              onChange={(e) => updateSeasonMeta(season.id, { seasonName: e.target.value })}
                              placeholder={`${formData.title || 'Series'} - Season ${season.seasonSequence}`}
                              className="w-full bg-black text-white rounded-lg border border-white/15 focus:border-red-500 px-3 py-2 text-xs font-bold outline-none"
                            />
                          </div>
                          <div className="sm:col-span-4">
                            <label className="text-[9px] font-mono text-amber-400 uppercase font-bold block mb-1">Season SKU</label>
                            <div className="flex gap-1">
                              <input
                                type="text"
                                value={season.seasonSku}
                                onChange={(e) => updateSeasonMeta(season.id, { seasonSku: e.target.value.toUpperCase() })}
                                className="w-full bg-black text-amber-300 rounded-lg border border-amber-500/30 px-2.5 py-2 text-xs font-mono"
                              />
                              <button
                                type="button"
                                onClick={() => updateSeasonMeta(season.id, { seasonSku: genHekticSku(`SEAS${season.seasonSequence}`) })}
                                className="px-2.5 rounded-lg bg-zinc-900 hover:bg-red-600 text-white text-xs font-mono border border-white/10 cursor-pointer"
                              >
                                ↻
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 self-end lg:self-center">
                          <span className={`px-2.5 py-1 rounded text-[10px] font-mono font-black uppercase ${
                            seasonReady ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/15 text-amber-300'
                          }`}>
                            {season.episodes.length} {season.episodes.length === 1 ? 'EP' : 'EPS'} • {seasonReady ? 'READY' : 'NEEDS FILES'}
                          </span>
                          <button
                            type="button"
                            onClick={() => addEpisodeToSeason(season.id)}
                            className="cursor-pointer px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white font-mono text-xs font-black uppercase flex items-center gap-1"
                          >
                            <Plus className="w-3.5 h-3.5" /> Add Episode
                          </button>
                          <button
                            type="button"
                            onClick={() => setExpandedSeasons((p) => ({ ...p, [season.id]: isCollapsed ? true : false }))}
                            className="cursor-pointer px-2.5 py-2 rounded-lg bg-zinc-900 text-zinc-300 hover:text-white text-xs font-mono border border-white/10"
                          >
                            {isCollapsed ? 'Expand ▼' : 'Hide ▲'}
                          </button>
                          {formData.seasons.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeSeason(season.id)}
                              className="cursor-pointer p-2 rounded-lg bg-zinc-900 hover:bg-red-950 text-rose-400 border border-rose-500/30"
                              title="Remove Season"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Episode Rows inside Season */}
                      {!isCollapsed && (
                        <div className="p-4 space-y-4">
                          {season.episodes.map((ep, epIdx) => {
                            const epReady = Boolean(ep.title.trim() && ep.mediaFile);
                            return (
                              <div
                                key={ep.id}
                                className={`p-4 rounded-xl border-2 space-y-3 transition ${
                                  epReady ? 'bg-black/80 border-emerald-500/35' : 'bg-black/70 border-white/15 hover:border-red-500/45'
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="px-2.5 py-1 rounded bg-red-600 text-white font-mono text-[11px] font-black uppercase">
                                      S{season.seasonSequence} • EP {ep.episodeNumber}
                                    </span>
                                    <span className="font-mono text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 rounded">
                                      SKU: {ep.sku}
                                    </span>
                                    <span className={`text-[10px] font-mono font-bold uppercase ${epReady ? 'text-emerald-400' : 'text-zinc-400'}`}>
                                      {epReady ? '✓ Ready' : '• Enter Title & Attach Master'}
                                    </span>
                                  </div>

                                  {season.episodes.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => removeEpisodeFromSeason(season.id, ep.id)}
                                      className="text-xs font-mono text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
                                    >
                                      <X className="w-3.5 h-3.5" /> Remove Ep
                                    </button>
                                  )}
                                </div>

                                {/* Episode Metadata Row */}
                                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                                  <div className="md:col-span-2">
                                    <label className="text-[9px] font-mono text-zinc-400 uppercase font-bold block mb-1">Ep Number</label>
                                    <input
                                      type="number"
                                      min={1}
                                      value={ep.episodeNumber}
                                      onChange={(e) => updateSeasonEpisode(season.id, ep.id, { episodeNumber: Math.max(1, Number(e.target.value) || epIdx + 1) })}
                                      className="w-full bg-zinc-950 text-white rounded-lg border border-white/15 p-2 text-xs font-mono"
                                    />
                                  </div>
                                  <div className="md:col-span-5">
                                    <label className="text-[9px] font-mono text-white uppercase font-bold block mb-1">Episode Title *</label>
                                    <input
                                      type="text"
                                      value={ep.title}
                                      onChange={(e) => updateSeasonEpisode(season.id, ep.id, { title: e.target.value })}
                                      placeholder={ep.episodeNumber === 1 ? 'e.g. Pilot - Beer Olympics' : `Episode ${ep.episodeNumber} Title`}
                                      className="w-full bg-zinc-950 text-white rounded-lg border border-white/15 focus:border-red-500 p-2 text-xs outline-none"
                                    />
                                  </div>
                                  <div className="md:col-span-3">
                                    <label className="text-[9px] font-mono text-zinc-400 uppercase font-bold block mb-1">Content Type</label>
                                    <select
                                      value={ep.episodeType}
                                      onChange={(e) => updateSeasonEpisode(season.id, ep.id, { episodeType: e.target.value as any })}
                                      className="w-full bg-zinc-950 text-white rounded-lg border border-white/15 p-2 text-xs"
                                    >
                                      <option value="Episode">Episode</option>
                                      <option value="Pilot">Pilot Premiere</option>
                                      <option value="Finale">Season Finale</option>
                                      <option value="Bonus Clip">Bonus / Promo</option>
                                    </select>
                                  </div>
                                  <div className="md:col-span-2">
                                    <label className="text-[9px] font-mono text-zinc-400 uppercase font-bold block mb-1">Rating Override</label>
                                    <select
                                      value={ep.ratingOverride}
                                      onChange={(e) => updateSeasonEpisode(season.id, ep.id, { ratingOverride: e.target.value })}
                                      className="w-full bg-zinc-950 text-white rounded-lg border border-white/15 p-2 text-xs"
                                    >
                                      <option value="">Use Series ({formData.contentRating})</option>
                                      {['TV-MA', 'TV-14', 'TV-PG', 'NR'].map((r) => (
                                        <option key={r} value={r}>{r}</option>
                                      ))}
                                    </select>
                                  </div>
                                </div>

                                <div>
                                  <label className="text-[9px] font-mono text-zinc-400 uppercase font-bold block mb-1">Episode Synopsis</label>
                                  <textarea
                                    rows={2}
                                    value={ep.synopsis}
                                    onChange={(e) => updateSeasonEpisode(season.id, ep.id, { synopsis: e.target.value })}
                                    placeholder="Describe what happens in this episode..."
                                    className="w-full bg-zinc-950 text-white rounded-lg border border-white/15 focus:border-red-500 p-2 text-xs outline-none"
                                  />
                                </div>

                                {/* Episode Assets Row: Master Video + 16:9 Episode Still + Closed Captions */}
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                  <div className="p-3 rounded-lg bg-zinc-950 border border-red-600/45">
                                    <label className="text-[10px] font-cyber text-red-400 block mb-1.5 uppercase font-black">
                                      1. Episode Master (.MP4 / .MOV) *
                                    </label>
                                    <input
                                      type="file"
                                      accept="video/mp4,video/quicktime,video/*,.mp4,.mov"
                                      onChange={(e) => updateSeasonEpisode(season.id, ep.id, { mediaFile: e.target.files?.[0] || null })}
                                      className="w-full text-[11px] text-zinc-300 file:mr-2 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-[11px] file:font-black file:bg-red-600 file:text-white cursor-pointer"
                                    />
                                    {ep.mediaFile && (
                                      <p className="text-[10px] font-mono text-emerald-400 mt-1 truncate">
                                        ✓ {ep.mediaFile.name} ({(ep.mediaFile.size / (1024 * 1024)).toFixed(1)} MB)
                                      </p>
                                    )}
                                  </div>

                                  <div className="p-3 rounded-lg bg-zinc-950 border border-white/15">
                                    <label className="text-[10px] font-cyber text-zinc-200 block mb-1.5 uppercase font-bold">
                                      2. Episode 16:9 Cover Still (Optional)
                                    </label>
                                    <input
                                      type="file"
                                      accept="image/*"
                                      onChange={(e) => updateSeasonEpisode(season.id, ep.id, { thumbnailFile: e.target.files?.[0] || null })}
                                      className="w-full text-[11px] text-zinc-300 file:mr-2 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-[11px] file:font-bold file:bg-zinc-800 file:text-white cursor-pointer"
                                    />
                                    <p className="text-[10px] text-zinc-500 mt-1 truncate">
                                      {ep.thumbnailFile ? `✓ ${ep.thumbnailFile.name}` : 'Auto-extracts bright frame if skipped'}
                                    </p>
                                  </div>

                                  <div className="p-3 rounded-lg bg-zinc-950 border border-white/15">
                                    <label className="text-[10px] font-cyber text-amber-400 block mb-1.5 uppercase font-bold">
                                      3. Closed Captions (.SRT / .VTT)
                                    </label>
                                    <input
                                      type="file"
                                      accept=".srt,.vtt,text/vtt,application/x-subrip"
                                      onChange={(e) => updateSeasonEpisode(season.id, ep.id, { captionFile: e.target.files?.[0] || null })}
                                      className="w-full text-[11px] text-zinc-300 file:mr-2 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-[11px] file:font-bold file:bg-amber-500/20 file:text-amber-300 cursor-pointer"
                                    />
                                    <p className="text-[10px] text-zinc-500 mt-1 truncate">
                                      {ep.captionFile ? `✓ CC: ${ep.captionFile.name}` : 'Optional .SRT / .VTT subtitle file'}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ================================================================ */}
        {/* PUBLISH BAR: RIGHTS ATTESTATION, LIVE % PROGRESS & 1-CLICK DEPLOY*/}
        {/* ================================================================ */}
        <div className="bg-[#0b0b0e] border-2 border-red-600 rounded-2xl p-6 shadow-[0_0_40px_rgba(220,38,38,0.22)] space-y-4">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={formData.rightsConfirmed}
              onChange={(e) => setFormData((prev) => ({ ...prev, rightsConfirmed: e.target.checked }))}
              className="mt-0.5 accent-red-600 w-4 h-4"
            />
            <span className="text-xs text-zinc-300 leading-relaxed">
              <strong className="text-white">Distribution Rights &amp; Chain-of-Title Confirmed:</strong> I confirm non-exclusive worldwide/selected-territory streaming rights for all video, audio, music, and likenesses in this {isSeriesMode ? 'series' : 'feature'} on Hektic TV (Web &amp; Amazon Fire TV).
            </span>
          </label>

          {isUploadingBroadcast && (
            <div className="p-4 rounded-xl bg-black border-2 border-red-600 space-y-2">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-red-400 font-black uppercase tracking-wider">
                  Uploading Production Assets ({hekUploadPct}%)
                </span>
                <span className="text-white font-bold">{hekUploadMbText}</span>
              </div>
              <div className="w-full h-3 bg-zinc-900 rounded-full overflow-hidden border border-red-500/40">
                <div
                  className="h-full bg-gradient-to-r from-red-600 via-rose-500 to-amber-400 transition-all duration-200"
                  style={{ width: `${Math.max(5, hekUploadPct)}%` }}
                />
              </div>
            </div>
          )}

          {hekUploadError && (
            <div className="p-3.5 rounded-xl bg-red-950/70 border-2 border-red-500 text-xs font-mono text-red-200 font-bold">
              ⚠ {hekUploadError}
            </div>
          )}

          {showHekPaywall && (
            <div className="p-3.5 rounded-xl bg-zinc-950 border border-amber-500 text-xs font-mono text-amber-300">
              Upgrade Creator Cloud Storage in Wallet &amp; Bank (First {PIONEER_LIFETIME_CAP} Pioneer creators receive Lifetime Max Space).
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-white/10">
            <div className="text-xs font-mono text-zinc-400">
              {readyToPublish
                ? `✓ All required fields & master files verified (${isSeriesMode ? `${formData.seasons.length}S / ${totalEpisodes} Eps` : 'Feature Master'})`
                : '• Fill Title, Synopsis & attach Master MP4/MOV file(s) above to enable publishing'}
            </div>
            <button
              type="button"
              onClick={handleSubmitToRegistry}
              disabled={isUploadingBroadcast || !readyToPublish}
              className="cursor-pointer bg-red-600 hover:bg-red-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white px-8 py-4 rounded-xl font-cyber text-xs font-black uppercase tracking-widest flex items-center justify-center gap-2.5 border-2 border-red-400/60 disabled:border-zinc-700 shadow-[0_0_30px_rgba(220,38,38,0.4)] transition"
            >
              <Zap className="w-5 h-5" />
              {isUploadingBroadcast
                ? `PUBLISHING TO HEKTIC CORES (${hekUploadPct}%)...`
                : isSeriesMode
                  ? `PUBLISH SERIES (${formData.seasons.length}S • ${totalEpisodes} EPISODES) LIVE`
                  : 'PUBLISH FEATURE FILM LIVE'}
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderAnalytics = () => (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="font-cyber text-sm font-bold tracking-wider text-white">STREAM ANALYTICS</h3>
        <div className="flex items-center gap-2">
          <select className="bg-slate-900 text-white rounded-xl border border-white/10 p-2 text-xs focus:outline-none focus:border-red-400">
            <option>Last 7 days</option>
            <option>Last 30 days</option>
            <option>All time</option>
          </select>
        </div>
      </div>

      {/* Analytics Cards */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-zinc-950/90 rounded-xl p-4 border border-red-600/20">
          <div className="flex items-center gap-3">
            <Eye className="w-8 h-8 text-red-400" />
            <div>
              <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Total Views</p>
              <p className="text-xl font-black text-white">{submissions.reduce((acc: number, s: any) => acc + (Number(s.viewers) || 0), 0)}</p>
            </div>
          </div>
        </div>
        <div className="bg-zinc-950/90 rounded-xl p-4 border border-amber-500/20">
          <div className="flex items-center gap-3">
            <Clock className="w-8 h-8 text-amber-400" />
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
      <div className="bg-zinc-950/90 rounded-xl p-6 border border-red-600/10">
        <h4 className="font-cyber text-xs font-bold tracking-wider text-slate-400 mb-4 uppercase">Viewer Trends</h4>
        <div className="h-48 flex items-end justify-between gap-2">
          {Array.from({ length: 7 }, (_, i) => Math.min(100, Math.max(8, submissions.length * (12 + i * 4)))).map((h, i) => (
            <div
              key={i}
              className="flex-1 bg-gradient-to-t from-red-600/30 to-red-600 rounded-t-sm transition hover:from-red-400/30 hover:to-red-400"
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
          <span className="px-3 py-1 bg-amber-500/10 border border-amber-500/20 rounded-full text-[10px] text-amber-400 font-bold">
            {pendingSubmissions.length} PENDING
          </span>
          <span className="px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-[10px] text-emerald-400 font-bold">
            {liveSubmissions.length} LIVE
          </span>
        </div>
      </div>

      {pendingSubmissions.length === 0 && liveSubmissions.length === 0 ? (
        <div className="bg-zinc-950/90 rounded-xl p-12 border border-red-600/10 text-center">
          <Shield className="w-12 h-12 text-slate-600 mx-auto mb-4" />
          <p className="text-slate-400 text-sm">No productions requiring attention.</p>
        </div>
      ) : (
        <div className="bg-zinc-950/90 rounded-xl border border-red-600/10 overflow-hidden">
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
                      <div className="w-10 h-10 rounded-lg bg-red-600/10 flex items-center justify-center">
                        <Film className="w-5 h-5 text-red-400" />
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
                      <button className="text-slate-500 hover:text-red-400 transition p-1">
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
                      <button className="text-slate-500 hover:text-red-400 transition p-1">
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
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-red-600 to-rose-800 flex items-center justify-center">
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
                ? 'bg-red-600/20 text-red-400 border border-red-600/30'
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
                ? 'bg-red-600/20 text-red-400 border border-red-600/30'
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
                ? 'bg-red-600/20 text-red-400 border border-red-600/30'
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
                  ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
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
            <div className="w-6 h-6 rounded-full bg-gradient-to-r from-red-600 to-amber-500 flex items-center justify-center shrink-0">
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
          <div className="bg-[#0a0a0f] border border-red-600/30 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl">
            <div className="p-4 border-b border-white/10 flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-white">{previewBroadcast.title}</h3>
                <p className="text-xs text-red-400">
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
              <span>Viewers: {(previewBroadcast.viewers || 0).toLocaleString()}</span>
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