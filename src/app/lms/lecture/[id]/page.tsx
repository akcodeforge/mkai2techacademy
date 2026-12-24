'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Maximize,
  Volume2,
  VolumeX,
  ChevronLeft,
  ChevronRight,
  CheckCircle,
  FileText,
  AlertTriangle,
  GraduationCap,
  Shield,
  Layers,
  ArrowLeft,
} from 'lucide-react';
import SessionWatermark from '@/components/lms/SessionWatermark';
import ViewOnlyPdfViewer from '@/components/lms/ViewOnlyPdfViewer';
import ReportProblemModal from '@/components/lms/ReportProblemModal';
import {
  requestAcquireLease,
  requestHeartbeatLease,
  requestReleaseLease,
} from '@/lib/lms/sessionLeaseClient';

export default function LmsLecturePlayerPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  const lectureId = params.id as string;
  const initialTab = searchParams.get('tab') === 'notes' ? 'notes' : 'overview';

  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(2700);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const [isMuted, setIsMuted] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);

  // Session lease state
  const [leaseId, setLeaseId] = useState<string | null>(null);
  const [leaseConflict, setLeaseConflict] = useState<boolean>(false);
  const [leaseConflictMsg, setLeaseConflictMsg] = useState<string>('');
  const [leaseError, setLeaseError] = useState<string | null>(null);
  const viewerRole = data?.viewer?.role;
  const requiresStudentLease = Boolean(data) && (!viewerRole || viewerRole === 'STUDENT');
  const isPlaybackBlocked =
    leaseConflict || Boolean(leaseError) || (requiresStudentLease && !leaseId);

  // Active tab & modals
  const [activeTab, setActiveTab] = useState<'overview' | 'notes'>(initialTab);
  const [showReportModal, setShowReportModal] = useState(false);

  const playerContainerRef = useRef<HTMLDivElement>(null);
  const youtubeIframeRef = useRef<HTMLIFrameElement>(null);
  const progressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const heartbeatTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Send play/pause commands to YouTube iframe without reloading src
  useEffect(() => {
    const win = youtubeIframeRef.current?.contentWindow;
    if (!win) return;
    const func = isPlaying && !isPlaybackBlocked ? 'playVideo' : 'pauseVideo';
    win.postMessage(JSON.stringify({ event: 'command', func, args: [] }), 'https://www.youtube-nocookie.com');
  }, [isPlaying, isPlaybackBlocked]);

  // Listen for real YouTube video duration & ended state via postMessage
  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (event.origin !== 'https://www.youtube-nocookie.com') return;
      try {
        const msg = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (msg?.event === 'infoDelivery' && msg.info) {
          if (typeof msg.info.duration === 'number' && msg.info.duration > 0) {
            setDuration(Math.floor(msg.info.duration));
          }
          if (msg.info.playerState === 0) {
            setIsPlaying(false);
          }
        }
      } catch {
        // Ignore non-JSON postMessage payloads
      }
    }
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  // 1. Fetch Lecture Details & Progress
  useEffect(() => {
    async function loadLecture() {
      try {
        const res = await fetch(`/api/lms/lecture/${lectureId}`);
        const json = await res.json();

        if (res.ok) {
          setData(json);
          setError(null);
          setErrorStatus(null);
          setDuration(json.lecture.durationSec || 2700);
          const resumePos = json.progress?.lastPositionSec || 0;
          setCurrentTime(resumePos);
          setIsCompleted(json.progress?.isCompleted || false);
        } else {
          setErrorStatus(res.status);
          setError(json.error || 'Failed to load lecture.');
        }
      } catch (err: any) {
        setError(err.message || 'Network error loading lecture.');
      } finally {
        setLoading(false);
      }
    }
    loadLecture();
  }, [lectureId]);

  // 2. Single Active Video Session Lease (PRD §9 & §17)
  useEffect(() => {
    if (!data || !requiresStudentLease) return;

    let active = true;
    let currentLeaseId: string | null = null;
    const deviceFingerprint = `BROWSER_${navigator.userAgent.slice(0, 30).replace(/\s+/g, '_')}`;

    async function acquireLease() {
      const result = await requestAcquireLease(deviceFingerprint);
      if (!active) return;

      if (result.status === 'conflict') {
        setLeaseConflict(true);
        setLeaseConflictMsg(result.message);
        setLeaseError(null);
        setIsPlaying(false);
        return;
      }

      if (result.status === 'error') {
        setLeaseError(result.error);
        setLeaseConflict(false);
        setIsPlaying(false);
        return;
      }

      currentLeaseId = result.leaseId;
      setLeaseId(result.leaseId);
      setLeaseConflict(false);
      setLeaseError(null);
    }

    acquireLease();

    // 30-second heartbeat to extend lease; attempts seamless re-acquisition before blocking playback
    heartbeatTimerRef.current = setInterval(async () => {
      if (!currentLeaseId) return;
      const hb = await requestHeartbeatLease(currentLeaseId);
      if (!active) return;
      if (!hb.ok) {
        currentLeaseId = null;
        await acquireLease();
      }
    }, 30000);

    // Release lease on unmount
    return () => {
      active = false;
      if (heartbeatTimerRef.current) clearInterval(heartbeatTimerRef.current);
      if (currentLeaseId) {
        requestReleaseLease(currentLeaseId);
      }
    };
  }, [lectureId, data, requiresStudentLease]);

  // 3. Simulated Playback Time & Progress Auto-Save
  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;

    if (isPlaying && !isPlaybackBlocked) {
      interval = setInterval(() => {
        setCurrentTime((prev) => {
          const next = prev + 1 * playbackSpeed;
          if (next >= duration) {
            setIsPlaying(false);
            return duration;
          }
          return next;
        });
      }, 1000);
    }

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isPlaying, playbackSpeed, duration, isPlaybackBlocked]);

  // 4. Save Progress to API every 5 seconds
  useEffect(() => {
    progressTimerRef.current = setInterval(async () => {
      if (isPlaying && !isPlaybackBlocked && currentTime > 0) {
        try {
          const res = await fetch('/api/lms/progress', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              lectureId,
              lastPositionSec: Math.floor(currentTime),
            }),
          });
          const json = await res.json();
          if (json.progress?.isCompleted) {
            setIsCompleted(true);
          }
        } catch (err) {
          console.error('Progress sync error:', err);
        }
      }
    }, 5000);

    return () => {
      if (progressTimerRef.current) clearInterval(progressTimerRef.current);
    };
  }, [isPlaying, isPlaybackBlocked, currentTime, lectureId]);

  const togglePlay = () => {
    if (isPlaybackBlocked) return;
    setIsPlaying(!isPlaying);
  };

  const seekToTime = (target: number) => {
    const clamped = Math.max(0, Math.min(duration, Math.floor(target)));
    setCurrentTime(clamped);
    youtubeIframeRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: 'command', func: 'seekTo', args: [clamped, true] }),
      'https://www.youtube-nocookie.com'
    );
  };

  const seek = (seconds: number) => {
    setCurrentTime((prev) => {
      const next = Math.max(0, Math.min(duration, prev + seconds));
      youtubeIframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func: 'seekTo', args: [Math.floor(next), true] }),
        'https://www.youtube-nocookie.com'
      );
      return next;
    });
  };

  const handleSpeedChange = (speed: number) => {
    setPlaybackSpeed(speed);
  };

  const toggleFullscreen = () => {
    if (playerContainerRef.current) {
      if (!document.fullscreenElement) {
        playerContainerRef.current.requestFullscreen().catch(() => {});
      } else {
        document.exitFullscreen().catch(() => {});
      }
    }
  };

  const formatTime = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = Math.floor(secs % 60);
    return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Initializing Secure LMS Video Stream...</span>
        </div>
      </div>
    );
  }

  if (error || !data) {
    if (errorStatus === 401) {
      return (
        <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-4">
            <Shield className="w-12 h-12 text-amber-400 mx-auto" />
            <h2 className="text-lg font-bold text-white">Sign In Required</h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              {error || 'Please sign in with your Google student account to access lectures and free demo streams.'}
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-3">
              <a
                href="/api/auth/google/signin"
                className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition-colors"
              >
                Sign In with Google
              </a>
              <Link
                href="/auth/login"
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs transition-colors"
              >
                Student Login Page
              </Link>
              <Link
                href="/courses"
                className="px-4 py-2 rounded-lg bg-slate-800 text-slate-400 font-semibold text-xs"
              >
                Browse Courses
              </Link>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-4">
          <Shield className="w-12 h-12 text-rose-500 mx-auto" />
          <h2 className="text-lg font-bold text-white">
            {errorStatus === 403 ? 'Access Denied' : 'Enrollment Required'}
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            {error || 'You do not have an active enrollment to access this restricted lecture.'}
          </p>
          <div className="pt-2 flex justify-center gap-3">
            <Link
              href="/courses"
              className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs"
            >
              Browse Courses
            </Link>
            <Link
              href="/student/dashboard"
              className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 font-semibold text-xs"
            >
              Back to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { lecture, navigation } = data;
  const progressPct = Math.min(100, Math.round((currentTime / duration) * 100));

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top LMS Bar */}
      <header className="h-14 bg-slate-900 border-b border-slate-800 px-4 md:px-6 flex items-center justify-between sticky top-0 z-40">
        <div className="flex items-center gap-3 overflow-hidden">
          <Link
            href={
              lecture.courseId
                ? `/lms/course/${lecture.courseId}`
                : lecture.batchId
                ? `/lms/batch/${lecture.batchId}`
                : '/student/dashboard'
            }
            className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white transition-colors shrink-0"
            title="Back to syllabus"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="truncate">
            <h1 className="text-xs md:text-sm font-bold text-white truncate">{lecture.title}</h1>
            <p className="text-[10px] text-amber-400 truncate">
              {lecture.courseTitle || lecture.batchName} • {lecture.subjectTitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isCompleted && (
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[11px] font-bold">
              <CheckCircle className="w-3.5 h-3.5" />
              Completed
            </span>
          )}
          <button
            onClick={() => setShowReportModal(true)}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-rose-300 border border-rose-500/30 text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Report Issue</span>
          </button>
        </div>
      </header>

      {/* Main LMS Grid */}
      <div className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Video Player & Tabs */}
        <div className="lg:col-span-2 space-y-5">
          {/* Video Player Container */}
          <div
            ref={playerContainerRef}
            className="relative rounded-2xl bg-black border border-slate-800 overflow-hidden shadow-2xl aspect-video flex flex-col justify-between group select-none"
            onContextMenu={(e) => e.preventDefault()}
          >
            {/* Visible Privacy-Preserving Session Watermark (Bound to Authenticated Session) */}
            <SessionWatermark
              studentEmail={data.viewer?.email || undefined}
              studentId={data.viewer?.id ? data.viewer.id.slice(-8).toUpperCase() : undefined}
            />

            {/* Video Canvas / Provider Embed */}
            <div className="absolute inset-0 flex items-center justify-center bg-slate-950">
              {lecture.videoProvider === 'YOUTUBE' ? (
                <iframe
                  ref={youtubeIframeRef}
                  className="w-full h-full pointer-events-none opacity-85"
                  src={`https://www.youtube-nocookie.com/embed/${lecture.videoId}?enablejsapi=1&controls=0&modestbranding=1&rel=0`}
                  title={lecture.title}
                  onLoad={() => {
                    youtubeIframeRef.current?.contentWindow?.postMessage(
                      JSON.stringify({ event: 'listening' }),
                      'https://www.youtube-nocookie.com'
                    );
                  }}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                />
              ) : (
                <div className="flex flex-col items-center gap-2 text-slate-500">
                  <Play className="w-12 h-12 text-amber-500" />
                  <span className="text-xs font-mono">HTML5 Stream: {lecture.videoProvider}</span>
                </div>
              )}
            </div>

            {/* Multi-Device Session Conflict or Lease Failure Overlay (PRD §9 & §17) */}
            {(leaseConflict || leaseError) && (
              <div className="absolute inset-0 bg-black/90 backdrop-blur-md z-30 flex items-center justify-center p-6 text-center">
                <div className="max-w-md space-y-3">
                  <Shield className="w-12 h-12 text-amber-400 mx-auto" />
                  <h3 className="text-base font-bold text-white">
                    {leaseConflict ? 'Single-Device Active Stream' : 'Playback Session Unavailable'}
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {leaseConflict ? leaseConflictMsg : leaseError}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Per PRD §9, only one verified active video session is permitted per student account.
                    {leaseConflict
                      ? ' Please pause playback on your other device, or wait 15 minutes for the inactive lease to expire.'
                      : ' Please sign in again or reload to establish a verified session lease.'}
                  </p>
                  <button
                    onClick={() => window.location.reload()}
                    className="mt-3 px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs"
                  >
                    Check Access Again
                  </button>
                </div>
              </div>
            )}

            {/* Top Overlay Badge */}
            <div className="relative z-10 p-4 bg-gradient-to-b from-black/80 to-transparent flex items-center justify-between opacity-0 group-hover:opacity-100 transition-opacity">
              <span className="text-xs font-bold text-white/90 drop-shadow">
                {lecture.title}
              </span>
              <span className="text-[10px] bg-black/60 backdrop-blur px-2 py-0.5 rounded text-amber-300 border border-white/10 font-mono">
                1080p HD
              </span>
            </div>

            {/* Bottom Custom Playback Controls Toolbar */}
            <div className="relative z-10 p-4 bg-gradient-to-t from-black/90 via-black/60 to-transparent space-y-2 opacity-90 group-hover:opacity-100 transition-opacity">
              {/* Timeline Scrubber */}
              <div className="space-y-1">
                <input
                  type="range"
                  min={0}
                  max={duration || 1}
                  step={1}
                  value={Math.min(currentTime, duration || 1)}
                  onChange={(e) => seekToTime(Number(e.target.value))}
                  aria-label="Seek video position"
                  className="w-full h-1.5 accent-amber-400 cursor-pointer bg-slate-700/60 rounded-full"
                />
                <div className="flex justify-between text-[10px] font-mono text-slate-400">
                  <span>{formatTime(currentTime)}</span>
                  <span>{formatTime(duration)}</span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  {/* Play / Pause */}
                  <button
                    onClick={togglePlay}
                    disabled={isPlaybackBlocked}
                    className="p-2 rounded-full bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-black transition-colors"
                  >
                    {isPlaying ? <Pause className="w-4 h-4 fill-slate-950" /> : <Play className="w-4 h-4 fill-slate-950" />}
                  </button>

                  {/* Skip -10s */}
                  <button
                    onClick={() => seek(-10)}
                    className="text-slate-300 hover:text-white p-1"
                    title="Rewind 10 seconds"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>

                  {/* Skip +10s */}
                  <button
                    onClick={() => seek(10)}
                    className="text-slate-300 hover:text-white p-1"
                    title="Forward 10 seconds"
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>

                  {/* Mute toggle */}
                  <button
                    onClick={() => setIsMuted(!isMuted)}
                    className="text-slate-300 hover:text-white p-1"
                  >
                    {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  {/* Playback Speed Selector (0.5x, 1x, 1.25x, 1.5x, 2x) */}
                  <div className="flex items-center bg-black/60 rounded-lg border border-white/10 px-1 py-0.5 text-[11px] font-mono text-slate-300">
                    {[0.5, 1.0, 1.25, 1.5, 2.0].map((s) => (
                      <button
                        key={s}
                        onClick={() => handleSpeedChange(s)}
                        className={`px-1.5 py-0.5 rounded ${
                          playbackSpeed === s
                            ? 'bg-amber-500 text-slate-950 font-bold'
                            : 'hover:text-white'
                        }`}
                      >
                        {s}x
                      </button>
                    ))}
                  </div>

                  {/* Fullscreen */}
                  <button
                    onClick={toggleFullscreen}
                    className="text-slate-300 hover:text-white p-1"
                  >
                    <Maximize className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Navigation Controls: Prev / Next Lecture */}
          <div className="flex items-center justify-between p-3 rounded-xl bg-slate-900 border border-slate-800 text-xs">
            {navigation?.prevLecture ? (
              <Link
                href={`/lms/lecture/${navigation.prevLecture.id}`}
                className="flex items-center gap-1.5 text-slate-300 hover:text-amber-400 font-semibold transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Prev: {navigation.prevLecture.title}</span>
              </Link>
            ) : (
              <span className="text-slate-600 text-[11px]">First lecture in topic</span>
            )}

            {navigation?.nextLecture ? (
              <Link
                href={`/lms/lecture/${navigation.nextLecture.id}`}
                className="flex items-center gap-1.5 text-slate-300 hover:text-amber-400 font-semibold transition-colors ml-auto"
              >
                <span>Next: {navigation.nextLecture.title}</span>
                <ChevronRight className="w-4 h-4" />
              </Link>
            ) : (
              <span className="text-slate-600 text-[11px] ml-auto">Topic completed</span>
            )}
          </div>

          {/* Tabs: Overview & View-Only PDF Viewer */}
          <div className="space-y-4">
            <div className="flex gap-2 border-b border-slate-800 pb-2">
              <button
                onClick={() => setActiveTab('overview')}
                className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                  activeTab === 'overview'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Lecture Overview
              </button>
              <button
                onClick={() => setActiveTab('notes')}
                className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                  activeTab === 'notes'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>View-Only PDF Notes ({lecture.materials?.length || 0})</span>
              </button>
            </div>

            {activeTab === 'overview' ? (
              <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4 text-xs text-slate-300">
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-white">{lecture.title}</h3>
                  <p className="text-slate-400">
                    Topic: {lecture.topicTitle} • Chapter: {lecture.chapterTitle}
                  </p>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-3 bg-slate-950/60 rounded-xl border border-slate-800">
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase block font-bold">
                      Duration
                    </span>
                    <span className="font-bold text-white text-sm mt-0.5 block">
                      {Math.floor(duration / 60)} Minutes
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase block font-bold">
                      Completion Rule
                    </span>
                    <span className="font-bold text-white text-sm mt-0.5 block">
                      100% Watched (Full Lecture)
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase block font-bold">
                      Video Provider
                    </span>
                    <span className="font-bold text-amber-400 text-sm mt-0.5 block">
                      {lecture.videoProvider}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase block font-bold">
                      Session Lock
                    </span>
                    <span className="font-bold text-emerald-400 text-sm mt-0.5 block">
                      1 Active Device
                    </span>
                  </div>
                </div>

                <p className="leading-relaxed text-slate-300">
                  This video lesson is protected by M KAI² TECH ACADEMY LMS single-session lease
                  enforcement. Progress is automatically synchronized with your learning dashboard.
                </p>
              </div>
            ) : (
              <ViewOnlyPdfViewer
                materials={lecture.materials}
                lectureId={lecture.id}
                lectureTitle={lecture.title}
              />
            )}
          </div>
        </div>

        {/* Right 1 Col: Course Hierarchy & Playlist Navigation */}
        <div className="space-y-4">
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="font-bold text-sm text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-amber-400" />
                <span>Chapter Playlist</span>
              </h3>
              <span className="text-[11px] text-slate-400 font-mono">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>
            </div>

            <div className="space-y-1.5">
              <span className="text-[10px] uppercase font-bold text-amber-400 block tracking-wider">
                {lecture.chapterTitle}
              </span>
              <h4 className="text-xs font-semibold text-slate-200">{lecture.topicTitle}</h4>
            </div>

            {/* Playlist lectures */}
            <div className="space-y-2 pt-2">
              <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 overflow-hidden">
                  <Play className="w-3.5 h-3.5 fill-amber-400 text-amber-400 shrink-0" />
                  <span className="font-bold text-white truncate">{lecture.title}</span>
                </div>
                <span className="text-[10px] font-mono text-amber-300 shrink-0">
                  {Math.floor(lecture.durationSec / 60)}m
                </span>
              </div>
            </div>

            {/* Return link */}
            <div className="pt-3 border-t border-slate-800">
              <Link
                href={
                  lecture.courseId
                    ? `/lms/course/${lecture.courseId}`
                    : lecture.batchId
                    ? `/lms/batch/${lecture.batchId}`
                    : '/student/dashboard'
                }
                className="w-full text-center px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold block transition-colors"
              >
                View Full Syllabus Tree &rarr;
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Report Problem Modal */}
      {showReportModal && (
        <ReportProblemModal
          lectureId={lecture.id}
          lectureTitle={lecture.title}
          defaultType="VIDEO"
          onClose={() => setShowReportModal(false)}
        />
      )}
    </div>
  );
}
