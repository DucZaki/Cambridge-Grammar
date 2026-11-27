import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

interface YTPlayer {
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  setPlaybackRate: (suggestedRate: number) => void;
  getCurrentTime: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: {
          videoId: string;
          playerVars?: Record<string, number | string>;
          events?: {
            onReady?: () => void;
            onStateChange?: (event: { data: number }) => void;
          };
        }
      ) => YTPlayer;
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface YouTubeSegmentPlayerHandle {
  playSegment: (start: number, end: number, rate: number) => void;
  pause: () => void;
  setRate: (rate: number) => void;
}

interface Props {
  videoId: string;
  onSegmentEnd: () => void;
  onPlayStateChange: (playing: boolean) => void;
}

let ytApiPromise: Promise<void> | null = null;

function ensureYouTubeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      resolve();
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    document.body.appendChild(script);
  });

  return ytApiPromise;
}

export const YouTubeSegmentPlayer = forwardRef<YouTubeSegmentPlayerHandle, Props>(
  function YouTubeSegmentPlayer({ videoId, onSegmentEnd, onPlayStateChange }, ref) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const playerRef = useRef<YTPlayer | null>(null);
    const targetEndRef = useRef<number | null>(null);
    const pollRef = useRef<number | null>(null);
    const [ready, setReady] = useState(false);

    const onSegmentEndRef = useRef(onSegmentEnd);
    const onPlayStateChangeRef = useRef(onPlayStateChange);
    onSegmentEndRef.current = onSegmentEnd;
    onPlayStateChangeRef.current = onPlayStateChange;

    const clearPolling = () => {
      if (pollRef.current !== null) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };

    useEffect(() => {
      let cancelled = false;
      setReady(false);

      ensureYouTubeApi().then(() => {
        if (cancelled || !containerRef.current || !window.YT?.Player) return;

        playerRef.current?.destroy();
        playerRef.current = new window.YT.Player(containerRef.current, {
          videoId,
          playerVars: {
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
          },
          events: {
            onReady: () => {
              if (!cancelled) setReady(true);
            },
            onStateChange: (e) => {
              // 1 = PLAYING, 2 = PAUSED, 0 = ENDED
              if (e.data === 1) {
                onPlayStateChangeRef.current(true);
              } else if (e.data === 2 || e.data === 0) {
                onPlayStateChangeRef.current(false);
                if (e.data === 2) clearPolling();
              }
            },
          },
        });
      });

      return () => {
        cancelled = true;
        clearPolling();
        playerRef.current?.destroy();
        playerRef.current = null;
      };
    }, [videoId]);

    useImperativeHandle(ref, () => ({
      playSegment(start: number, end: number, rate: number) {
        const player = playerRef.current;
        if (!player || !ready) return;

        clearPolling();
        targetEndRef.current = end;
        player.setPlaybackRate(rate);
        player.seekTo(start, true);
        player.playVideo();
        onPlayStateChangeRef.current(true);

        pollRef.current = window.setInterval(() => {
          const p = playerRef.current;
          const endBound = targetEndRef.current;
          if (!p || endBound === null) return;
          const current = p.getCurrentTime();
          if (current >= endBound) {
            clearPolling();
            targetEndRef.current = null;
            p.pauseVideo();
            onPlayStateChangeRef.current(false);
            onSegmentEndRef.current();
          }
        }, 60);
      },
      pause() {
        clearPolling();
        targetEndRef.current = null;
        playerRef.current?.pauseVideo();
        onPlayStateChangeRef.current(false);
      },
      setRate(rate: number) {
        playerRef.current?.setPlaybackRate(rate);
      },
    }));

    return (
      <div className="relative w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-950 aspect-video max-h-60">
        <div ref={containerRef} className="w-full h-full" />
        {!ready && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-300 bg-slate-900/80">
            Đang tải trình phát YouTube...
          </div>
        )}
      </div>
    );
  }
);
