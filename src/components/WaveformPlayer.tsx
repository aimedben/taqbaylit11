import React, { useEffect, useRef, useState } from 'react';
import WaveSurfer from 'wavesurfer.js';
import { Download, Pause, Play, RotateCcw, Volume2 } from 'lucide-react';

interface WaveformPlayerProps {
  audioUrl: string;
  title?: string;
  durationHintSec?: number;
  initialVolume?: number;
  initialRate?: number;
  externalSeekRatio?: number | null;
  externalPlayTrigger?: number;
  onEnded?: () => void;
  compact?: boolean;
}

function formatSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}:${rem.toFixed(1).padStart(4, '0')}`;
}

export const WaveformPlayer: React.FC<WaveformPlayerProps> = ({
  audioUrl,
  title = 'Audio généré',
  durationHintSec = 0,
  initialVolume = 0.9,
  initialRate = 1.0,
  externalSeekRatio = null,
  externalPlayTrigger = 0,
  onEnded,
  compact = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WaveSurfer | null>(null);
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;

  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(durationHintSec);
  const [volume, setVolume] = useState(initialVolume);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    setVolume(initialVolume);
    if (wsRef.current) {
      wsRef.current.setVolume(initialVolume);
    }
  }, [initialVolume]);

  useEffect(() => {
    if (!containerRef.current || !audioUrl) return;
    setIsReady(false);
    setIsPlaying(false);
    setLoadError(null);

    const ws = WaveSurfer.create({
      container: containerRef.current,
      waveColor: '#9C96C7',
      progressColor: '#5425CE',
      cursorColor: '#35C5A4',
      cursorWidth: 2,
      barWidth: 2,
      barGap: 2,
      barRadius: 2,
      height: compact ? 44 : 58,
      normalize: true,
      url: audioUrl,
    });

    wsRef.current = ws;

    ws.on('ready', () => {
      setIsReady(true);
      setDuration(ws.getDuration() || durationHintSec);
      ws.setVolume(volume);
      ws.setPlaybackRate(initialRate);
    });

    ws.on('timeupdate', (t) => {
      setCurrentTime(t);
    });

    ws.on('play', () => setIsPlaying(true));
    ws.on('pause', () => setIsPlaying(false));
    ws.on('finish', () => {
      setIsPlaying(false);
      onEndedRef.current?.();
    });

    ws.on('error', () => {
      setLoadError('Audio indisponible ou expiré.');
      setIsReady(false);
    });

    return () => {
      ws.destroy();
      wsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioUrl, compact]);

  useEffect(() => {
    if (wsRef.current && isReady && externalSeekRatio !== null && externalSeekRatio >= 0 && externalSeekRatio <= 1) {
      wsRef.current.seekTo(externalSeekRatio);
    }
  }, [externalSeekRatio, isReady]);

  useEffect(() => {
    if (wsRef.current && isReady && externalPlayTrigger > 0) {
      wsRef.current.play().catch(() => {
        /* autoplay might be blocked without direct gesture */
      });
    }
  }, [externalPlayTrigger, isReady]);

  const togglePlay = () => {
    if (!wsRef.current || !isReady) return;
    wsRef.current.playPause();
  };

  const restart = () => {
    if (!wsRef.current || !isReady) return;
    wsRef.current.seekTo(0);
    wsRef.current.play().catch(() => {});
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    setVolume(val);
    if (wsRef.current) {
      wsRef.current.setVolume(val);
    }
  };

  return (
    <div className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-[#FAF9FE] dark:bg-[#141133] p-3.5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={togglePlay}
          disabled={!isReady}
          aria-label={isPlaying ? `Mettre en pause ${title}` : `Écouter ${title}`}
          className="w-10 h-10 rounded-lg bg-[#5425CE] hover:bg-[#451DB0] disabled:opacity-45 text-white flex items-center justify-center shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5425CE]"
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>

        <div className="flex-1 min-w-0">
          {loadError ? (
            <p className="text-xs text-red-600 dark:text-red-400 py-2">{loadError}</p>
          ) : (
            <div ref={containerRef} className="w-full" aria-label={`Forme d'onde audio pour ${title}`} />
          )}
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
        <div className="flex items-center gap-2 font-mono tabular-nums">
          <span>{formatSec(currentTime)}</span>
          <span aria-hidden="true">/</span>
          <span>{formatSec(duration)}</span>
        </div>

        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5" aria-label={`Volume de ${title}`}>
            <Volume2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={handleVolumeChange}
              className="w-16 accent-[#5425CE]"
            />
          </label>

          <button
            type="button"
            onClick={restart}
            disabled={!isReady}
            aria-label={`Recommencer ${title}`}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-slate-200/70 dark:hover:bg-white/10 disabled:opacity-40 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <a
            href={`${audioUrl}${audioUrl.includes('?') ? '&' : '?'}download=1`}
            download
            aria-label={`Télécharger ${title}`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#DCD7F0] dark:border-[#342F6E] hover:bg-[#5425CE] hover:text-white hover:border-[#5425CE] transition-colors whitespace-nowrap shrink-0 font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Télécharger</span>
          </a>
        </div>
      </div>
    </div>
  );
};
