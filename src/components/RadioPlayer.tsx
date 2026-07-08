'use client';
import { useRef, useEffect, useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { createClient } from '@supabase/supabase-js';
import { SkipBack, SkipForward, Play, Pause, Volume2, Radio } from 'lucide-react';
import styles from './RadioPlayer.module.css';

// --- CONFIG ---
const SUPABASE_URL = 'https://qeqvkttwytyywabtzeyx.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFlcXZrdHR3eXR5eXdhYnR6ZXl4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjU2ODM4OTIsImV4cCI6MjA4MTI1OTg5Mn0.DwpN8dzoLxLcHnEtmMJWdTJ4_az_j3xmngM3YbWQguo';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY);

// Broadcast logo, used as the lock-screen / media-session artwork for every
// track since the radio cuts have no per-track cover art.
const ARTWORK = '/logo-chip.jpg';

const TRACKS = [
    { t: "Gimme Back My Lighter", a: "I Am Joe Jack ft. Camo Dinero", u: "https://storage.googleapis.com/msgsndr/fgqUWBM3YOy5aDcVShG4/media/68cc72522e5c6130d029cd24.wav" },
    { t: "It's Not Your Fault", a: "Hellz Flame ft. I Am Joe Jack", u: "https://storage.googleapis.com/msgsndr/fgqUWBM3YOy5aDcVShG4/media/68cc7243b8000328d3372513.mpeg" },
    { t: "Beauty In The Dirt (Remix)", a: "Camo Dinero ft. I Am Joe Jack", u: "https://storage.googleapis.com/msgsndr/fgqUWBM3YOy5aDcVShG4/media/68cc7284ea71181e44965c9d.mpeg" },
    { t: "Get Right (Remix)", a: "I Am Joe Jack", u: "https://storage.googleapis.com/msgsndr/fgqUWBM3YOy5aDcVShG4/media/68cc726deaa0585ef7b3c5b3.mpeg" },
    { t: "Her Man", a: "Hellz Flame", u: "https://storage.googleapis.com/msgsndr/fgqUWBM3YOy5aDcVShG4/media/68cc7240eaa0584c20b3c140.mpeg" }
];

// Shared house reveal: slow settle, low amplitude. Matches the site curve.
const EASE_LUXURY = [0.16, 1, 0.3, 1] as const;
const reveal = {
    initial: { opacity: 0, y: 28 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.2 },
    transition: { duration: 0.9, ease: EASE_LUXURY },
};

const keyFromUrl = (u: string) => 'ctr_' + btoa(u).replace(/=/g, '');
const inc = (id: string) => sb.rpc('increment_counter', { id });

// mm:ss, tabular-friendly. Guards against NaN/Infinity before metadata loads.
const fmtTime = (s: number) => {
    if (!isFinite(s) || s < 0) return '0:00';
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, '0')}`;
};

export default function RadioPlayer() {
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [idx, setIdx] = useState(0);
    const [playing, setPlaying] = useState(false);
    const [volume, setVolume] = useState(0.85);
    const [currentTrack, setCurrentTrack] = useState(TRACKS[0]);
    const [duration, setDuration] = useState(0);
    const [currentTime, setCurrentTime] = useState(0);
    const [seeking, setSeeking] = useState(false);

    // --- playback helpers ---
    const startPlayback = useCallback(() => {
        const audio = audioRef.current;
        if (!audio) return;
        // Signal regular videos to pause.
        window.dispatchEvent(new CustomEvent('media:play', { detail: { source: 'radio' } }));
        if (!audio.src) audio.src = currentTrack.u;
        audio.play().catch((e) => console.warn('Playback blocked', e));
    }, [currentTrack]);

    // Track loading
    const loadTrack = useCallback((i: number, autoPlay: boolean) => {
        const newIdx = (i + TRACKS.length) % TRACKS.length;
        setIdx(newIdx);
        setCurrentTrack(TRACKS[newIdx]);
        setCurrentTime(0);
        setDuration(0);
        localStorage.setItem('ctr_idx_v1', String(newIdx));

        if (audioRef.current) {
            audioRef.current.src = TRACKS[newIdx].u;
            if (autoPlay) {
                window.dispatchEvent(new CustomEvent('media:play', { detail: { source: 'radio' } }));
                audioRef.current.play().catch(e => console.warn("Autoplay blocked", e));
            }
        }
    }, []);

    const playNext = useCallback(() => loadTrack(idx + 1, true), [idx, loadTrack]);
    const playPrev = useCallback(() => {
        // Match the familiar transport rule: restart the track if we are past the
        // first few seconds, otherwise jump to the previous one.
        const audio = audioRef.current;
        if (audio && audio.currentTime > 3) {
            audio.currentTime = 0;
            return;
        }
        loadTrack(idx - 1, true);
    }, [idx, loadTrack]);

    const togglePlay = () => {
        const audio = audioRef.current;
        if (!audio) return;
        if (audio.paused) startPlayback();
        else audio.pause();
    };

    // Seek to a 0..1 position of the current track.
    const seekToRatio = useCallback((ratio: number) => {
        const audio = audioRef.current;
        if (!audio || !isFinite(audio.duration) || audio.duration <= 0) return;
        const clamped = Math.min(1, Math.max(0, ratio));
        const t = clamped * audio.duration;
        audio.currentTime = t;
        setCurrentTime(t);
    }, []);

    // Restore the last-played track after mount. Deliberately an effect, not
    // lazy initial state: the server and first client render both start at
    // index 0 so hydration matches, then we read localStorage once here.
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const savedIdx = parseInt(localStorage.getItem('ctr_idx_v1') || '0', 10);
        if (!isNaN(savedIdx) && savedIdx > 0 && savedIdx < TRACKS.length) {
            /* eslint-disable react-hooks/set-state-in-effect -- one-time SSR-safe restore from localStorage after mount */
            setIdx(savedIdx);
            setCurrentTrack(TRACKS[savedIdx]);
            /* eslint-enable react-hooks/set-state-in-effect */
        }
    }, []);

    // Initialize audio + wire transport, analytics, progress, and external pause.
    useEffect(() => {
        if (!audioRef.current) {
            audioRef.current = new Audio();
            audioRef.current.crossOrigin = 'anonymous';
            audioRef.current.preload = 'none';
        }

        const audio = audioRef.current;

        const handleEnded = async () => {
            const k = keyFromUrl(TRACKS[idx].u);
            try {
                await inc(k);
                await inc('ctr_total');
                await sb.from('track_plays_log').insert({ track_id: k });
            } catch (err) {
                console.warn('Analytics failed:', err);
            }
            playNext();
        };

        const handlePlay = () => setPlaying(true);
        const handlePause = () => setPlaying(false);
        const handleTime = () => setCurrentTime(audio.currentTime);
        const handleMeta = () => setDuration(isFinite(audio.duration) ? audio.duration : 0);

        const handleExternalPlay = (e: Event) => {
            const detail = (e as CustomEvent).detail;
            if (detail?.source !== 'radio') {
                audio.pause();
                setPlaying(false);
            }
        };

        window.addEventListener('media:play', handleExternalPlay);
        (window as unknown as { pauseVegasRadio?: () => void }).pauseVegasRadio = () => {
            audio.pause();
            setPlaying(false);
        };

        audio.addEventListener('ended', handleEnded);
        audio.addEventListener('play', handlePlay);
        audio.addEventListener('pause', handlePause);
        audio.addEventListener('timeupdate', handleTime);
        audio.addEventListener('loadedmetadata', handleMeta);
        audio.addEventListener('durationchange', handleMeta);

        return () => {
            window.removeEventListener('media:play', handleExternalPlay);
            audio.removeEventListener('ended', handleEnded);
            audio.removeEventListener('play', handlePlay);
            audio.removeEventListener('pause', handlePause);
            audio.removeEventListener('timeupdate', handleTime);
            audio.removeEventListener('loadedmetadata', handleMeta);
            audio.removeEventListener('durationchange', handleMeta);
        };
    }, [idx, playNext]);

    // Media Session: lock-screen + hardware media-key controls with metadata and
    // the show logo as artwork. Keeps the OS transport in sync with the player.
    useEffect(() => {
        if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
        try {
            navigator.mediaSession.metadata = new MediaMetadata({
                title: currentTrack.t,
                artist: currentTrack.a,
                album: 'Vegas Up Now radio',
                artwork: [
                    { src: ARTWORK, sizes: '96x96', type: 'image/jpeg' },
                    { src: ARTWORK, sizes: '256x256', type: 'image/jpeg' },
                    { src: ARTWORK, sizes: '512x512', type: 'image/jpeg' },
                ],
            });
            navigator.mediaSession.setActionHandler('play', () => startPlayback());
            navigator.mediaSession.setActionHandler('pause', () => audioRef.current?.pause());
            navigator.mediaSession.setActionHandler('previoustrack', () => playPrev());
            navigator.mediaSession.setActionHandler('nexttrack', () => playNext());
            navigator.mediaSession.setActionHandler('seekto', (d) => {
                if (typeof d.seekTime === 'number' && audioRef.current) {
                    audioRef.current.currentTime = d.seekTime;
                    setCurrentTime(d.seekTime);
                }
            });
        } catch {
            /* older browsers: some action handlers unsupported, ignore */
        }
    }, [currentTrack, startPlayback, playPrev, playNext]);

    // Keep the OS playback state in sync so lock-screen shows the right icon.
    useEffect(() => {
        if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
            navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
        }
    }, [playing]);

    // Stats
    const [totalPlays, setTotalPlays] = useState<string | null>(null);
    const [trackCounts, setTrackCounts] = useState<Record<string, number>>({});

    useEffect(() => {
        async function fetchStats() {
            try {
                const { data: counters } = await sb.from('counters').select('*');
                if (counters) {
                    const countsMap: Record<string, number> = {};
                    counters.forEach(c => {
                        countsMap[c.id] = c.value;
                    });
                    setTrackCounts(countsMap);

                    const total = counters.find(c => c.id === 'ctr_total');
                    if (total) {
                        setTotalPlays(total.value.toLocaleString());
                    }
                }
            } catch (e) {
                console.error("Error fetching stats", e);
            }
        }
        fetchStats();
        const interval = setInterval(fetchStats, 30000);
        return () => clearInterval(interval);
    }, []);

    // Volume control
    useEffect(() => {
        if (audioRef.current) {
            audioRef.current.volume = volume;
        }
    }, [volume]);

    // Canvas visualizer. Synthetic motion (no Web Audio analyser) on purpose: a
    // real MediaElementSource ties the element clock to the audio-context clock
    // and causes an iOS "speed-up" glitch on network stalls. This looks alive
    // without ever touching the playback path. Held at a calm baseline when
    // paused or under reduced motion.
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const reduce = typeof window !== 'undefined'
            && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        const BANDS = 48;
        const levels = new Array(BANDS).fill(0.02);
        let raf = 0;
        const start = typeof performance !== 'undefined' ? performance.now() : 0;

        const resize = () => {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const w = canvas.clientWidth || 1;
            const h = canvas.clientHeight || 1;
            canvas.width = Math.round(w * dpr);
            canvas.height = Math.round(h * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        };
        resize();
        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
        ro?.observe(canvas);

        // Bass-weighted envelope: lower bands ride taller.
        const envelopeOf = (i: number) => 0.35 + 0.65 * Math.pow(1 - i / BANDS, 1.4);
        // Off air / reduced motion: a calm, static low skyline so the well never
        // reads empty.
        const restingOf = (i: number) => 0.08 + 0.07 * envelopeOf(i) + 0.03 * (0.5 + 0.5 * Math.sin(i * 0.7));

        // Draw the bars from whatever is in `levels`.
        const paint = () => {
            const w = canvas.clientWidth || 1;
            const h = canvas.clientHeight || 1;
            ctx.clearRect(0, 0, w, h);

            const gap = 3;
            const barW = (w - gap * (BANDS - 1)) / BANDS;
            const grad = ctx.createLinearGradient(0, 0, 0, h);
            grad.addColorStop(0, 'rgba(229, 193, 88, 0.95)');
            grad.addColorStop(1, 'rgba(200, 52, 31, 0.9)');
            ctx.fillStyle = grad;

            for (let i = 0; i < BANDS; i++) {
                const barH = Math.max(2, levels[i] * h);
                const x = i * (barW + gap);
                const y = h - barH;
                const r = Math.min(barW / 2, 3);
                // Rounded-top bar.
                ctx.beginPath();
                ctx.moveTo(x, h);
                ctx.lineTo(x, y + r);
                ctx.quadraticCurveTo(x, y, x + r, y);
                ctx.lineTo(x + barW - r, y);
                ctx.quadraticCurveTo(x + barW, y, x + barW, y + r);
                ctx.lineTo(x + barW, h);
                ctx.closePath();
                ctx.fill();
            }
        };

        // Advance the eased levels toward the current target for time `t`.
        const step = (t: number) => {
            for (let i = 0; i < BANDS; i++) {
                const wave = 0.5
                    + 0.28 * Math.sin(t * 3.1 + i * 0.55)
                    + 0.14 * Math.sin(t * 5.7 + i * 0.9)
                    + 0.08 * Math.sin(t * 9.3 + i * 0.3);
                const target = playing ? Math.max(0.04, Math.min(1, wave * envelopeOf(i))) : restingOf(i);
                // Fast attack, slower release for a musical feel.
                const ease = target > levels[i] ? 0.35 : 0.12;
                levels[i] += (target - levels[i]) * ease;
            }
        };

        if (reduce) {
            // No animation: hold a calm static skyline (never a flat line).
            for (let i = 0; i < BANDS; i++) levels[i] = restingOf(i);
            paint();
        } else {
            const loop = () => {
                const now = typeof performance !== 'undefined' ? performance.now() : 0;
                step((now - start) / 1000);
                paint();
                raf = requestAnimationFrame(loop);
            };
            raf = requestAnimationFrame(loop);
        }

        return () => {
            if (raf) cancelAnimationFrame(raf);
            ro?.disconnect();
        };
    }, [playing]);

    // Top Tracks logic: Map tracks to counts, sort and take top 3
    const topTracksSorted = [...TRACKS]
        .map(t => ({ ...t, count: trackCounts[keyFromUrl(t.u)] || 0 }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 3);

    const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

    // Pointer-driven seek: capture the pointer so a drag continues outside the bar.
    const onSeekPointer = (e: React.PointerEvent<HTMLDivElement>) => {
        const bar = e.currentTarget;
        bar.setPointerCapture(e.pointerId);
        setSeeking(true);
        const rect = bar.getBoundingClientRect();
        seekToRatio((e.clientX - rect.left) / rect.width);
    };
    const onSeekMove = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!seeking) return;
        const rect = e.currentTarget.getBoundingClientRect();
        seekToRatio((e.clientX - rect.left) / rect.width);
    };
    const onSeekUp = (e: React.PointerEvent<HTMLDivElement>) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
        }
        setSeeking(false);
    };
    const onSeekKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
        const audio = audioRef.current;
        if (!audio || !isFinite(audio.duration) || audio.duration <= 0) return;
        if (e.key === 'ArrowRight') { seekToRatio((audio.currentTime + 5) / audio.duration); e.preventDefault(); }
        else if (e.key === 'ArrowLeft') { seekToRatio((audio.currentTime - 5) / audio.duration); e.preventDefault(); }
    };

    const canSeek = duration > 0;

    return (
        <section id="radio" className={styles.section}>
            <div className={styles.container}>
                <motion.div className={styles.sectionHeader} {...reveal}>
                    <span className={`slate-eyebrow ${playing ? 'slate-eyebrow--live' : ''}`}>
                        <span className="slate-dot" />
                        {playing ? 'On air' : 'The sound system'}
                    </span>
                    <h2 className={`${styles.title} neon-title`}>Vegas Up Now radio</h2>
                    <p className={styles.subtitle}>Live from vegasupnow.com</p>
                </motion.div>

                <div className={styles.radioGrid}>
                    {/* MAIN PLAYER PANEL */}
                    <motion.div
                        className={`${styles.panel} ${styles.consolePanel} ${playing ? styles.consolePanelLive : ''} glass`}
                        {...reveal}
                    >
                        {/* ON-AIR LAMP — broadcast-booth tally; gold idle, red lit while live. */}
                        <div className={`${styles.onAirLamp} ${playing ? styles.onAirLampLive : ''}`} aria-hidden="true">
                            <span className={styles.onAirTally} />
                            <span className={styles.onAirText}>{playing ? 'On air' : 'Off air'}</span>
                        </div>

                        <div className={styles.nowPlaying}>
                            <span className={`${styles.nowLabel} ${playing ? styles.nowLabelLive : ''}`}>
                                <span className={`${styles.nowDot} ${playing ? styles.nowDotLive : ''}`} />
                                {playing ? 'NOW PLAYING' : 'UP NEXT'}
                            </span>
                            <span className={`${styles.nowTitle} ${playing ? styles.nowTitlePlaying : ''}`}>{currentTrack.t}</span>
                            <span className={styles.nowArtist}>{currentTrack.a}</span>
                        </div>

                        <div className={`${styles.visualizerWrap} ${playing ? styles.visualizerLive : ''}`}>
                            <canvas ref={canvasRef} className={styles.vizCanvas} aria-hidden="true" />
                        </div>

                        {/* SEEK BAR — draggable transport with current / total time. */}
                        <div className={styles.progressRow}>
                            <span className={styles.timeLabel}>{fmtTime(currentTime)}</span>
                            <div
                                className={`${styles.progressBar} ${canSeek ? '' : styles.progressDisabled} ${seeking ? styles.progressSeeking : ''}`}
                                role="slider"
                                tabIndex={canSeek ? 0 : -1}
                                aria-label="Seek"
                                aria-valuemin={0}
                                aria-valuemax={Math.round(duration)}
                                aria-valuenow={Math.round(currentTime)}
                                aria-valuetext={`${fmtTime(currentTime)} of ${fmtTime(duration)}`}
                                onPointerDown={canSeek ? onSeekPointer : undefined}
                                onPointerMove={canSeek ? onSeekMove : undefined}
                                onPointerUp={canSeek ? onSeekUp : undefined}
                                onKeyDown={canSeek ? onSeekKey : undefined}
                            >
                                <div className={styles.progressTrack}>
                                    <div className={styles.progressFill} style={{ width: `${progress * 100}%` }} />
                                    <div className={styles.progressThumb} style={{ left: `${progress * 100}%` }} />
                                </div>
                            </div>
                            <span className={styles.timeLabel}>{canSeek ? fmtTime(duration) : '--:--'}</span>
                        </div>

                        <div className={styles.sliderContainer}>
                            <Volume2 size={18} className={styles.sliderIcon} />
                            <input
                                type="range"
                                min="0" max="1" step="0.01"
                                value={volume}
                                onChange={(e) => setVolume(parseFloat(e.target.value))}
                                className={styles.slider}
                                aria-label="Volume"
                                aria-valuetext={`${Math.round(volume * 100)} percent`}
                            />
                        </div>

                        <div className={styles.controls}>
                            <button onClick={playPrev} className={styles.btn} aria-label="Previous track">
                                <SkipBack size={18} fill="currentColor" />
                                <span>Prev</span>
                            </button>
                            <button onClick={togglePlay} className={`${styles.btn} ${styles.playBtn} ${playing ? styles.playBtnLive : ''}`}>
                                {playing
                                    ? (<><Pause size={20} fill="currentColor" /><span>Pause</span></>)
                                    : (<><Play size={20} fill="currentColor" /><span>Play Radio</span></>)}
                            </button>
                            <button onClick={playNext} className={styles.btn} aria-label="Next track">
                                <span>Next</span>
                                <SkipForward size={18} fill="currentColor" />
                            </button>
                        </div>
                    </motion.div>

                    {/* PLAYLIST PANEL */}
                    <motion.div
                        className={`${styles.panel} ${styles.playlistPanel} glass`}
                        {...reveal}
                        transition={{ duration: 0.9, ease: EASE_LUXURY, delay: 0.08 }}
                    >
                        <h3 className={styles.playlistHeader}>
                            <Radio size={16} className={styles.playlistHeaderIcon} />
                            Session playlist
                        </h3>
                        <div className={styles.playlist}>
                            {TRACKS.map((t, i) => {
                                const count = trackCounts[keyFromUrl(t.u)] || 0;
                                const isActive = idx === i;
                                const isPlayingRow = isActive && playing;
                                return (
                                    <div
                                        key={i}
                                        className={`${styles.trackItem} ${isActive ? styles.active : ''} ${isPlayingRow ? styles.playingRow : ''}`}
                                        onClick={() => loadTrack(i, true)}
                                    >
                                        <div className={styles.trackItemHeader}>
                                            <div className={styles.trackMeta}>
                                                <div className={styles.trackName}>{t.t}</div>
                                                <div className={styles.trackArtist}>{t.a}</div>
                                                <div className={styles.trackPlays}>Plays: {count.toLocaleString()}</div>
                                            </div>
                                            <button className={`${styles.trackPlayBtn} ${isPlayingRow ? styles.trackPlayBtnLive : ''}`}>
                                                {isPlayingRow ? 'PLAYING' : 'PLAY'}
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </motion.div>
                </div>

                {/* STATS ROW */}
                <motion.div className={styles.statsRow} {...reveal}>
                    <div className={`${styles.statCard} glass`}>
                        <div className={styles.statLabel}>TOTAL RADIO PLAYS</div>
                        <div className={styles.statValue}>
                            {totalPlays ?? (
                                <span
                                    aria-hidden="true"
                                    style={{ display: 'inline-block', width: '3ch', height: '0.6em', borderRadius: '4px', background: 'rgba(229, 231, 235, 0.14)', verticalAlign: 'middle' }}
                                />
                            )}
                        </div>
                    </div>
                    <div className={`${styles.statCard} glass`}>
                        <div className={styles.statLabel}>TOP REQUESTED</div>
                        <ul className={styles.statList}>
                            {topTracksSorted.map((t, i) => (
                                <li key={i} className={styles.statListItem}>
                                    <span className={styles.statRank}>{i + 1}</span>
                                    <span className={styles.statTrackName}>{t.t}</span>
                                    <span className={styles.statCount}>{t.count.toLocaleString()}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                </motion.div>
            </div>
        </section>
    );
}
