import React, { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Camera,
  CameraOff,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneOff,
  RefreshCw,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getSocket } from '../../lib/socket';
import { useSocial } from './SocialContext';
import { useAudioPlayer } from '../AudioPlayerContext';
import type { SocialUser } from './SocialTypes';

type CallMode = 'audio' | 'video';
type CallPhase = 'idle' | 'outgoing' | 'incoming' | 'connecting' | 'active';

export interface StartCallEventDetail {
  toUser: SocialUser;
  chatId: string;
  mode: CallMode;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function boostVideoSdp(sdp?: string): string {
  if (!sdp) return '';
  let out = sdp;
  // Prefer Ultra-HD bandwidth (up to 6 Mbps for 4K / 1080p) and fast high-res ramp-up
  if (/m=video[^\r\n]*/.test(out) && !/b=AS:\d+/.test(out)) {
    out = out.replace(/(m=video[^\r\n]*\r?\n(?:c=[^\r\n]*\r?\n)?)/, '$1b=AS:6000\r\n');
  }
  out = out.replace(
    /(a=fmtp:\d+\s+[^\r\n]*)/g,
    (line) => {
      if (line.includes('x-google-start-bitrate') || /opus|telephone-event|rtx|red|ulpfec/i.test(line)) {
        return line;
      }
      return `${line};x-google-min-bitrate=1500;x-google-start-bitrate=3000;x-google-max-bitrate=6000`;
    }
  );
  return out;
}

async function applyHighQualityVideoSender(pc: RTCPeerConnection | null) {
  if (!pc) return;
  try {
    for (const sender of pc.getSenders()) {
      if (sender.track?.kind !== 'video') continue;
      try {
        (sender.track as any).contentHint = 'motion';
      } catch {}
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings[0].maxBitrate = 6_000_000;
      params.encodings[0].maxFramerate = 30;
      (params.encodings[0] as any).scaleResolutionDownBy = 1;
      try {
        (params as any).degradationPreference = 'maintain-resolution';
      } catch {}
      await sender.setParameters(params).catch(() => {});
    }
  } catch {
    // unsupported browser API
  }
}

function getQualityBadge(width: number, height: number): string | null {
  const maxDim = Math.max(width, height);
  if (maxDim >= 3200) return '4K';
  if (maxDim >= 1800) return '1080p';
  if (maxDim >= 1100) return '720p HD';
  if (maxDim >= 600) return 'SD';
  return null;
}

export const CallOverlay: React.FC = () => {
  const { isAuthenticated, getDisplayName } = useSocial();
  const { isPlaying, togglePlay } = useAudioPlayer();

  const [phase, setPhase] = useState<CallPhase>('idle');
  const [mode, setMode] = useState<CallMode>('audio');
  const [peer, setPeer] = useState<SocialUser | null>(null);
  const [callId, setCallId] = useState<string | null>(null);
  const [audioMuted, setAudioMuted] = useState(false);
  const [videoMuted, setVideoMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [remoteAudioMuted, setRemoteAudioMuted] = useState(false);
  const [remoteVideoMuted, setRemoteVideoMuted] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [minimized, setMinimized] = useState(false);
  const [durationSec, setDurationSec] = useState(0);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [videoFitMode, setVideoFitMode] = useState<'contain' | 'cover'>('contain');
  const [qualityLabel, setQualityLabel] = useState<string | null>(null);
  const [switchingCam, setSwitchingCam] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const ringIntervalRef = useRef<number | null>(null);
  const ringTimeoutRef = useRef<number | null>(null);
  const durationTimerRef = useRef<number | null>(null);
  const callIdRef = useRef<string | null>(null);
  const peerRef = useRef<SocialUser | null>(null);
  const phaseRef = useRef<CallPhase>('idle');
  const modeRef = useRef<CallMode>('audio');
  const isPlayingRef = useRef(isPlaying);
  const togglePlayRef = useRef(togglePlay);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => { callIdRef.current = callId; }, [callId]);
  useEffect(() => { peerRef.current = peer; }, [peer]);
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  useEffect(() => { modeRef.current = mode; }, [mode]);
  useEffect(() => { isPlayingRef.current = isPlaying; }, [isPlaying]);
  useEffect(() => { togglePlayRef.current = togglePlay; }, [togglePlay]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3600);
  }, []);

  const stopRingtone = useCallback(() => {
    if (ringIntervalRef.current) {
      window.clearInterval(ringIntervalRef.current);
      ringIntervalRef.current = null;
    }
    if (ringTimeoutRef.current) {
      window.clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
  }, []);

  const playRingBeep = useCallback((incoming: boolean) => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      if (incoming) {
        osc.frequency.setValueAtTime(523.25, ctx.currentTime);
        osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.16);
        gain.gain.setValueAtTime(0.06, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.52);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.54);
      } else {
        osc.frequency.setValueAtTime(440, ctx.currentTime);
        gain.gain.setValueAtTime(0.035, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.48);
      }
      window.setTimeout(() => ctx.close().catch(() => {}), 700);
    } catch {
      // autoplay restriction
    }
  }, []);

  const startRingtone = useCallback((incoming: boolean) => {
    stopRingtone();
    playRingBeep(incoming);
    ringIntervalRef.current = window.setInterval(() => playRingBeep(incoming), incoming ? 1900 : 2800);
  }, [playRingBeep, stopRingtone]);

  const pauseMusicIfPlaying = useCallback(() => {
    if (isPlayingRef.current) {
      try {
        togglePlayRef.current();
      } catch {
        // ignore
      }
    }
  }, []);

  const attachLocalPreview = useCallback(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
  }, []);

  const attachRemoteMedia = useCallback(() => {
    const stream = remoteStreamRef.current;
    if (!stream) return;
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = stream;
      remoteAudioRef.current.muted = speakerMuted;
      remoteAudioRef.current.play().catch(() => {});
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = stream;
      remoteVideoRef.current.play().catch(() => {});
    }
    setHasRemoteVideo(stream.getVideoTracks().some((t) => t.readyState === 'live'));
  }, [speakerMuted]);

  const cleanupCall = useCallback((nextNote?: string) => {
    stopRingtone();
    if (durationTimerRef.current) {
      window.clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.onicecandidate = null;
        pcRef.current.ontrack = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
      } catch {}
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((t) => t.stop());
      remoteStreamRef.current = null;
    }
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
    pendingIceRef.current = [];
    setPhase('idle');
    setPeer(null);
    setCallId(null);
    setAudioMuted(false);
    setVideoMuted(false);
    setSpeakerMuted(false);
    setRemoteAudioMuted(false);
    setRemoteVideoMuted(false);
    setMinimized(false);
    setDurationSec(0);
    setStatusNote(null);
    setHasRemoteVideo(false);
    setVideoFitMode('contain');
    setQualityLabel(null);
    setSwitchingCam(false);
    if (nextNote) showToast(nextNote);
  }, [stopRingtone, showToast]);

  // Keep media elements bound across phase/minimized changes
  useEffect(() => {
    attachLocalPreview();
    attachRemoteMedia();
  }, [phase, minimized, mode, attachLocalPreview, attachRemoteMedia]);

  useEffect(() => {
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = speakerMuted;
    }
  }, [speakerMuted]);

  // Duration timer while active
  useEffect(() => {
    if (phase === 'active') {
      pauseMusicIfPlaying();
      setDurationSec(0);
      durationTimerRef.current = window.setInterval(() => {
        setDurationSec((s) => s + 1);
      }, 1000);
      return () => {
        if (durationTimerRef.current) {
          window.clearInterval(durationTimerRef.current);
          durationTimerRef.current = null;
        }
      };
    }
  }, [phase, pauseMusicIfPlaying]);

  // Track live remote video resolution for crisp quality badge
  useEffect(() => {
    if (phase !== 'active' || mode !== 'video') {
      setQualityLabel(null);
      return;
    }
    const id = window.setInterval(() => {
      const v = remoteVideoRef.current;
      if (v && v.videoWidth > 0 && v.videoHeight > 0) {
        setQualityLabel(getQualityBadge(v.videoWidth, v.videoHeight));
      }
    }, 1200);
    return () => window.clearInterval(id);
  }, [phase, mode]);

  const acquireMedia = useCallback(async (callMode: CallMode, facing: 'user' | 'environment' = 'user'): Promise<MediaStream | null> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      showToast('Camera/microphone unavailable on this browser or insecure connection (use HTTPS or localhost)');
      return null;
    }
    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    };

    if (callMode !== 'video') {
      try {
        return await navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false });
      } catch (err: any) {
        showToast(err?.name === 'NotAllowedError' ? 'Microphone permission denied' : 'Could not access microphone');
        return null;
      }
    }

    // Try 4K (2160p@30) -> Full HD (1080p@30) -> HD (720p@30) -> default camera -> audio-only fallback
    const videoTiers: MediaTrackConstraints[] = [
      { facingMode: { ideal: facing }, width: { ideal: 3840, min: 1280 }, height: { ideal: 2160, min: 720 }, frameRate: { ideal: 30, min: 20 } },
      { facingMode: { ideal: facing }, width: { ideal: 1920, min: 640 }, height: { ideal: 1080, min: 480 }, frameRate: { ideal: 30, min: 20 } },
      { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
      { facingMode: facing },
    ];
    for (const vConstraints of videoTiers) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: vConstraints });
        const vt = stream.getVideoTracks()[0];
        if (vt) {
          try { (vt as any).contentHint = 'motion'; } catch {}
        }
        return stream;
      } catch {
        // try next lower tier
      }
    }

    try {
      const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false });
      setMode('audio');
      showToast('Camera unavailable — continuing with voice call');
      return audioOnly;
    } catch (err: any) {
      showToast(err?.name === 'NotAllowedError' ? 'Microphone/camera permission denied' : 'Could not access microphone');
      return null;
    }
  }, [showToast]);

  const createPeerConnection = useCallback((targetUserId: string, activeCallId: string) => {
    const socket = getSocket();
    const pc = new RTCPeerConnection(RTC_CONFIG);
    pcRef.current = pc;

    const remoteStream = new MediaStream();
    remoteStreamRef.current = remoteStream;

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        socket.emit('call:ice', {
          callId: activeCallId,
          toUserId: targetUserId,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (event) => {
      if (event.streams && event.streams[0]) {
        event.streams[0].getTracks().forEach((track) => {
          if (!remoteStream.getTracks().some((t) => t.id === track.id)) {
            remoteStream.addTrack(track);
          }
        });
      } else if (event.track) {
        if (!remoteStream.getTracks().some((t) => t.id === event.track.id)) {
          remoteStream.addTrack(event.track);
        }
      }
      attachRemoteMedia();
    };

    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      if (state === 'connected') {
        stopRingtone();
        setPhase('active');
        setStatusNote(null);
        pauseMusicIfPlaying();
        applyHighQualityVideoSender(pc);
      } else if (state === 'disconnected') {
        setStatusNote('Reconnecting...');
      } else if (state === 'failed') {
        cleanupCall('Call connection lost');
      }
    };

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, localStreamRef.current!);
      });
    }

    return pc;
  }, [attachRemoteMedia, cleanupCall, pauseMusicIfPlaying, stopRingtone]);

  const flushPendingIce = useCallback(async () => {
    const pc = pcRef.current;
    if (!pc || !pc.remoteDescription) return;
    const queue = pendingIceRef.current.splice(0, pendingIceRef.current.length);
    for (const c of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {}
    }
  }, []);

  const startOutgoingCall = useCallback(async (detail: StartCallEventDetail) => {
    if (!isAuthenticated || phaseRef.current !== 'idle') return;
    const socket = getSocket();
    if (!socket.connected) {
      showToast('Realtime connection offline — please try again');
      return;
    }

    pauseMusicIfPlaying();
    const newCallId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    setCallId(newCallId);
    setPeer(detail.toUser);
    setMode(detail.mode);
    setPhase('outgoing');
    setStatusNote('Requesting microphone...');
    setMinimized(false);

    const stream = await acquireMedia(detail.mode, 'user');
    if (!stream) {
      cleanupCall();
      return;
    }
    localStreamRef.current = stream;
    setFacingMode('user');
    attachLocalPreview();
    setStatusNote('Ringing...');
    startRingtone(false);

    socket.emit('call:invite', {
      callId: newCallId,
      toUserId: detail.toUser.id,
      chatId: detail.chatId,
      mode: detail.mode,
    });

    ringTimeoutRef.current = window.setTimeout(() => {
      if (phaseRef.current === 'outgoing') {
        socket.emit('call:end', { callId: newCallId, toUserId: detail.toUser.id });
        cleanupCall('No answer');
      }
    }, 35000);
  }, [acquireMedia, attachLocalPreview, cleanupCall, isAuthenticated, pauseMusicIfPlaying, showToast, startRingtone]);

  const acceptIncomingCall = useCallback(async () => {
    const activePeer = peerRef.current;
    const activeCallId = callIdRef.current;
    if (!activePeer || !activeCallId) return;

    stopRingtone();
    pauseMusicIfPlaying();
    setPhase('connecting');
    setStatusNote('Connecting...');

    const stream = await acquireMedia(modeRef.current, 'user');
    if (!stream) {
      getSocket().emit('call:decline', { callId: activeCallId, toUserId: activePeer.id, reason: 'media_error' });
      cleanupCall();
      return;
    }
    localStreamRef.current = stream;
    setFacingMode('user');
    attachLocalPreview();
    createPeerConnection(activePeer.id, activeCallId);

    getSocket().emit('call:accept', { callId: activeCallId, toUserId: activePeer.id });
  }, [acquireMedia, attachLocalPreview, cleanupCall, createPeerConnection, pauseMusicIfPlaying, stopRingtone]);

  const declineIncomingCall = useCallback(() => {
    const activePeer = peerRef.current;
    const activeCallId = callIdRef.current;
    if (activePeer && activeCallId) {
      getSocket().emit('call:decline', { callId: activeCallId, toUserId: activePeer.id, reason: 'declined' });
    }
    cleanupCall();
  }, [cleanupCall]);

  const endActiveCall = useCallback(() => {
    const activePeer = peerRef.current;
    const activeCallId = callIdRef.current;
    if (activePeer && activeCallId) {
      getSocket().emit('call:end', { callId: activeCallId, toUserId: activePeer.id });
    }
    cleanupCall('Call ended');
  }, [cleanupCall]);

  const toggleMic = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !audioMuted;
    stream.getAudioTracks().forEach((t) => { t.enabled = !next; });
    setAudioMuted(next);
    if (peerRef.current && callIdRef.current) {
      getSocket().emit('call:media_toggle', {
        callId: callIdRef.current,
        toUserId: peerRef.current.id,
        audioMuted: next,
        videoMuted,
      });
    }
  }, [audioMuted, videoMuted]);

  const toggleCamera = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const tracks = stream.getVideoTracks();
    if (tracks.length === 0) {
      showToast('No camera track active');
      return;
    }
    const next = !videoMuted;
    tracks.forEach((t) => { t.enabled = !next; });
    setVideoMuted(next);
    if (peerRef.current && callIdRef.current) {
      getSocket().emit('call:media_toggle', {
        callId: callIdRef.current,
        toUserId: peerRef.current.id,
        audioMuted,
        videoMuted: next,
      });
    }
  }, [audioMuted, showToast, videoMuted]);

  const flipCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    const pc = pcRef.current;
    if (!stream || !navigator.mediaDevices?.getUserMedia || switchingCam) return;
    setSwitchingCam(true);
    const oldVideoTrack = stream.getVideoTracks()[0];
    const oldDeviceId = oldVideoTrack?.getSettings?.().deviceId;
    const oldFacing = (oldVideoTrack?.getSettings?.().facingMode as 'user' | 'environment' | undefined) || facingMode;
    const nextFacing: 'user' | 'environment' = oldFacing === 'user' ? 'environment' : 'user';

    try {
      // Find exact opposite camera deviceId when available (most reliable across Android & desktop)
      let nextDeviceId: string | undefined;
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = devices.filter((d) => d.kind === 'videoinput');
        if (videoInputs.length > 1) {
          const other = videoInputs.find((d) => d.deviceId && d.deviceId !== oldDeviceId);
          if (other) nextDeviceId = other.deviceId;
        } else if (videoInputs.length === 1) {
          showToast('Only one camera detected');
          setSwitchingCam(false);
          return;
        }
      } catch {}

      // CRITICAL for Android/phone hardware: release the active camera BEFORE opening the other lens!
      if (oldVideoTrack) {
        try { oldVideoTrack.stop(); } catch {}
        stream.removeTrack(oldVideoTrack);
      }

      const candidates: MediaTrackConstraints[] = [];
      if (nextDeviceId) {
        candidates.push({ deviceId: { exact: nextDeviceId }, width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 30 } });
        candidates.push({ deviceId: { exact: nextDeviceId }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } });
        candidates.push({ deviceId: { exact: nextDeviceId } });
      }
      candidates.push({ facingMode: { exact: nextFacing }, width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 30 } });
      candidates.push({ facingMode: { exact: nextFacing }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } });
      candidates.push({ facingMode: { exact: nextFacing } });
      candidates.push({ facingMode: { ideal: nextFacing }, width: { ideal: 1280 }, height: { ideal: 720 } });

      let newVideoTrack: MediaStreamTrack | null = null;
      for (const v of candidates) {
        try {
          const nextStream = await navigator.mediaDevices.getUserMedia({ video: v, audio: false });
          const vt = nextStream.getVideoTracks()[0];
          if (vt) {
            newVideoTrack = vt;
            break;
          }
        } catch {
          // try next constraint tier
        }
      }

      // If switching somehow failed, recover previous camera so call never goes black
      if (!newVideoTrack) {
        try {
          const recoverStream = await navigator.mediaDevices.getUserMedia({
            video: oldDeviceId ? { deviceId: { exact: oldDeviceId } } : { facingMode: oldFacing },
            audio: false,
          });
          newVideoTrack = recoverStream.getVideoTracks()[0] || null;
          showToast('Could not switch camera');
        } catch {
          showToast('Camera unavailable');
        }
      }

      if (newVideoTrack) {
        try { (newVideoTrack as any).contentHint = 'motion'; } catch {}
        stream.addTrack(newVideoTrack);
        newVideoTrack.enabled = !videoMuted;
        if (pc) {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'video' || !s.track);
          if (sender) {
            await sender.replaceTrack(newVideoTrack).catch(() => {});
            await applyHighQualityVideoSender(pc);
          }
        }
        const actualFacing = newVideoTrack.getSettings?.().facingMode;
        if (actualFacing === 'environment' || actualFacing === 'user') {
          setFacingMode(actualFacing);
        } else {
          setFacingMode(nextFacing);
        }
        attachLocalPreview();
      }
    } catch {
      showToast('Could not switch camera');
    } finally {
      setSwitchingCam(false);
    }
  }, [attachLocalPreview, facingMode, showToast, switchingCam, videoMuted]);

  // Listen to custom UI trigger event
  useEffect(() => {
    const onStartCall = (e: Event) => {
      const detail = (e as CustomEvent<StartCallEventDetail>).detail;
      if (detail?.toUser?.id && detail.chatId) {
        startOutgoingCall(detail);
      }
    };
    window.addEventListener('playme-start-call', onStartCall);
    return () => window.removeEventListener('playme-start-call', onStartCall);
  }, [startOutgoingCall]);

  // Bind Socket.IO call signaling events
  useEffect(() => {
    if (!isAuthenticated) return;
    const socket = getSocket();

    const onIncoming = (payload: { callId: string; chatId: string; mode: CallMode; from: SocialUser }) => {
      if (phaseRef.current !== 'idle') {
        socket.emit('call:decline', { callId: payload.callId, toUserId: payload.from.id, reason: 'busy' });
        return;
      }
      setCallId(payload.callId);
      setPeer(payload.from);
      setMode(payload.mode === 'video' ? 'video' : 'audio');
      setPhase('incoming');
      setStatusNote(payload.mode === 'video' ? 'Incoming video call...' : 'Incoming voice call...');
      setMinimized(false);
      startRingtone(true);
      ringTimeoutRef.current = window.setTimeout(() => {
        if (phaseRef.current === 'incoming' && callIdRef.current === payload.callId) {
          cleanupCall('Missed call');
        }
      }, 35000);
    };

    const onAccepted = async (payload: { callId: string; fromUserId: string }) => {
      if (payload.callId !== callIdRef.current || !peerRef.current) return;
      stopRingtone();
      setPhase('connecting');
      setStatusNote('Connecting...');
      const pc = createPeerConnection(peerRef.current.id, payload.callId);
      try {
        await applyHighQualityVideoSender(pc);
        const rawOffer = await pc.createOffer();
        const offer: RTCSessionDescriptionInit = { type: rawOffer.type, sdp: boostVideoSdp(rawOffer.sdp) };
        await pc.setLocalDescription(offer);
        socket.emit('call:offer', { callId: payload.callId, toUserId: peerRef.current.id, sdp: offer });
      } catch {
        cleanupCall('Failed to start call');
      }
    };

    const onDeclined = (payload: { callId: string; reason?: string }) => {
      if (payload.callId !== callIdRef.current) return;
      cleanupCall(payload.reason === 'busy' ? 'User is on another call' : 'Call declined');
    };

    const onOffer = async (payload: { callId: string; fromUserId: string; sdp: RTCSessionDescriptionInit }) => {
      if (payload.callId !== callIdRef.current) return;
      let pc = pcRef.current;
      if (!pc) {
        pc = createPeerConnection(payload.fromUserId, payload.callId);
      }
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        await flushPendingIce();
        await applyHighQualityVideoSender(pc);
        const rawAnswer = await pc.createAnswer();
        const answer: RTCSessionDescriptionInit = { type: rawAnswer.type, sdp: boostVideoSdp(rawAnswer.sdp) };
        await pc.setLocalDescription(answer);
        socket.emit('call:answer', { callId: payload.callId, toUserId: payload.fromUserId, sdp: answer });
      } catch {
        cleanupCall('Failed to connect call');
      }
    };

    const onAnswer = async (payload: { callId: string; sdp: RTCSessionDescriptionInit }) => {
      if (payload.callId !== callIdRef.current || !pcRef.current) return;
      try {
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        await flushPendingIce();
      } catch {
        cleanupCall('Failed to establish connection');
      }
    };

    const onIce = async (payload: { callId: string; candidate: RTCIceCandidateInit }) => {
      if (payload.callId !== callIdRef.current) return;
      const pc = pcRef.current;
      if (!pc || !pc.remoteDescription) {
        pendingIceRef.current.push(payload.candidate);
        return;
      }
      try {
        await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
      } catch {}
    };

    const onEnded = (payload: { callId: string }) => {
      if (payload.callId !== callIdRef.current) return;
      cleanupCall('Call ended');
    };

    const onMediaToggle = (payload: { callId: string; audioMuted?: boolean; videoMuted?: boolean }) => {
      if (payload.callId !== callIdRef.current) return;
      if (typeof payload.audioMuted === 'boolean') setRemoteAudioMuted(payload.audioMuted);
      if (typeof payload.videoMuted === 'boolean') setRemoteVideoMuted(payload.videoMuted);
    };

    socket.on('call:incoming', onIncoming);
    socket.on('call:accepted', onAccepted);
    socket.on('call:declined', onDeclined);
    socket.on('call:offer', onOffer);
    socket.on('call:answer', onAnswer);
    socket.on('call:ice', onIce);
    socket.on('call:ended', onEnded);
    socket.on('call:media_toggle', onMediaToggle);

    return () => {
      socket.off('call:incoming', onIncoming);
      socket.off('call:accepted', onAccepted);
      socket.off('call:declined', onDeclined);
      socket.off('call:offer', onOffer);
      socket.off('call:answer', onAnswer);
      socket.off('call:ice', onIce);
      socket.off('call:ended', onEnded);
      socket.off('call:media_toggle', onMediaToggle);
    };
  }, [cleanupCall, createPeerConnection, flushPendingIce, isAuthenticated, startRingtone, stopRingtone]);

  // Cleanup on unmount
  useEffect(() => () => { cleanupCall(); }, [cleanupCall]);

  const peerName = peer ? getDisplayName(peer) : 'User';
  const avatarColor = peer?.avatarColor || 'from-purple-500 to-pink-500';
  const isVideoCall = mode === 'video';

  return createPortal(
    <>
      {/* Hidden remote audio element for reliable audio playback */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Call feedback toast */}
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, y: -18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -18 }}
            className="fixed top-16 left-1/2 -translate-x-1/2 z-[260] px-4 py-2 rounded-full bg-[#130f22]/95 border border-white/15 text-white text-[12.5px] font-semibold shadow-2xl backdrop-blur-xl whitespace-nowrap"
          >
            {toastMsg}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Minimized floating call pill */}
      <AnimatePresence>
        {phase !== 'idle' && minimized && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.92 }}
            className="fixed top-4 right-4 z-[250] flex items-center gap-3 pl-2.5 pr-2 py-2 rounded-full bg-[#0f1322]/95 border border-[#00f2ff]/35 shadow-[0_12px_40px_rgba(0,0,0,0.7)] backdrop-blur-2xl"
          >
            <button
              type="button"
              onClick={() => setMinimized(false)}
              className="flex items-center gap-2.5 text-left cursor-pointer"
            >
              <div className={`w-8 h-8 rounded-full bg-gradient-to-br ${avatarColor} flex items-center justify-center text-white text-xs font-bold overflow-hidden shrink-0`}>
                {peer?.avatarUrl ? (
                  <img src={peer.avatarUrl} alt="" className="w-full h-full object-cover" />
                ) : (
                  peerName[0]?.toUpperCase()
                )}
              </div>
              <div className="pr-1">
                <p className="text-white text-[12px] font-bold leading-tight max-w-[120px] truncate">{peerName}</p>
                <p className="text-emerald-400 text-[10px] font-mono leading-tight">
                  {phase === 'active' ? formatDuration(durationSec) : statusNote || 'Calling...'}
                </p>
              </div>
              <Maximize2 size={14} className="text-white/60 hover:text-white" />
            </button>
            <button
              type="button"
              onClick={phase === 'incoming' ? declineIncomingCall : endActiveCall}
              className="w-8 h-8 rounded-full bg-red-500 hover:bg-red-400 text-white flex items-center justify-center cursor-pointer transition-colors"
              aria-label="End call"
            >
              <PhoneOff size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Call Overlay */}
      <AnimatePresence>
        {phase !== 'idle' && !minimized && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[250] bg-[#070912]/96 backdrop-blur-2xl flex flex-col items-center justify-between p-6 sm:p-8 overflow-hidden"
          >
            {/* Ambient background glow */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              <div className="absolute -top-32 left-1/4 w-96 h-96 rounded-full bg-pink-500/15 blur-[120px]" />
              <div className="absolute -bottom-32 right-1/4 w-96 h-96 rounded-full bg-[#00f2ff]/12 blur-[120px]" />
            </div>

            {/* Remote Video Stream Background */}
            {isVideoCall && phase === 'active' && (
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className={`absolute inset-0 w-full h-full ${
                  videoFitMode === 'contain' ? 'object-contain' : 'object-cover'
                } bg-[#05060c] transition-opacity duration-300 ${
                  hasRemoteVideo && !remoteVideoMuted ? 'opacity-100' : 'opacity-0'
                }`}
              />
            )}
            {isVideoCall && phase === 'active' && hasRemoteVideo && !remoteVideoMuted && (
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-black/75" />
            )}

            {/* Top bar */}
            <div className="relative z-10 w-full max-w-4xl flex items-center justify-between">
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/45 border border-white/12 backdrop-blur-md">
                <span className={`w-2 h-2 rounded-full ${phase === 'active' ? 'bg-emerald-400 animate-pulse' : 'bg-pink-400 animate-ping'}`} />
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-white/90">
                  {isVideoCall ? 'PlayMe Video' : 'PlayMe Voice'}
                </span>
                {isVideoCall && phase === 'active' && qualityLabel && (
                  <span className="px-1.5 py-0.5 rounded bg-gradient-to-r from-[#00f2ff]/25 to-emerald-400/25 border border-[#00f2ff]/40 text-[#00f2ff] text-[9px] font-black tracking-wide leading-none">
                    {qualityLabel}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {isVideoCall && phase === 'active' && hasRemoteVideo && !remoteVideoMuted && (
                  <button
                    type="button"
                    onClick={() => setVideoFitMode((m) => (m === 'contain' ? 'cover' : 'contain'))}
                    className="h-9 px-3 rounded-full bg-white/[0.1] hover:bg-white/20 border border-white/15 text-white/90 text-[11px] font-bold transition-colors cursor-pointer backdrop-blur-md"
                    title="Switch full frame or fill screen"
                  >
                    {videoFitMode === 'contain' ? 'Full Frame' : 'Fill Screen'}
                  </button>
                )}
                {phase !== 'incoming' && (
                  <button
                    type="button"
                    onClick={() => setMinimized(true)}
                    className="w-10 h-10 rounded-full bg-white/[0.08] hover:bg-white/15 border border-white/10 text-white/80 hover:text-white flex items-center justify-center transition-colors cursor-pointer backdrop-blur-md"
                    title="Minimize call"
                    aria-label="Minimize call"
                  >
                    <Minimize2 size={17} />
                  </button>
                )}
              </div>
            </div>

            {/* Center Peer Identity */}
            {(!isVideoCall || phase !== 'active' || !hasRemoteVideo || remoteVideoMuted) && (
              <div className="relative z-10 flex flex-col items-center text-center my-auto">
                <div className="relative mb-6">
                  {(phase === 'incoming' || phase === 'outgoing') && (
                    <>
                      <span className="absolute -inset-4 rounded-full border border-pink-400/35 animate-ping" />
                      <span className="absolute -inset-8 rounded-full border border-[#00f2ff]/20 animate-pulse" />
                    </>
                  )}
                  <div className={`w-32 h-32 sm:w-36 sm:h-36 rounded-full bg-gradient-to-br ${avatarColor} flex items-center justify-center text-white text-5xl font-black overflow-hidden border-2 border-white/20 shadow-[0_0_60px_rgba(236,72,153,0.25)]`}>
                    {peer?.avatarUrl ? (
                      <img src={peer.avatarUrl} alt={peerName} className="w-full h-full object-cover" />
                    ) : (
                      peerName[0]?.toUpperCase()
                    )}
                  </div>
                </div>

                <h2 className="text-white text-2xl sm:text-3xl font-bold tracking-tight">{peerName}</h2>
                <p className="text-white/60 text-sm sm:text-base mt-2 font-medium flex items-center gap-2">
                  {phase === 'active' ? (
                    <span className="text-emerald-400 font-mono">{formatDuration(durationSec)}</span>
                  ) : (
                    <span>{statusNote || (phase === 'incoming' ? 'Incoming call...' : 'Calling...')}</span>
                  )}
                </p>

                {phase === 'active' && (remoteAudioMuted || remoteVideoMuted) && (
                  <div className="flex items-center gap-2 mt-3">
                    {remoteAudioMuted && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-500/20 border border-red-400/30 text-red-200 text-[11px] font-semibold">
                        <MicOff size={12} /> Muted
                      </span>
                    )}
                    {isVideoCall && remoteVideoMuted && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-white/75 text-[11px] font-semibold">
                        <VideoOff size={12} /> Camera off
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Local PiP Video preview */}
            {isVideoCall && (phase === 'outgoing' || phase === 'connecting' || phase === 'active') && (
              <div className="fixed bottom-36 right-3 sm:bottom-28 sm:right-20 z-20 w-24 h-36 sm:w-36 sm:h-48 rounded-2xl overflow-hidden border border-white/25 bg-[#0f1320] shadow-[0_12px_40px_rgba(0,0,0,0.75)]">
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''} ${videoMuted ? 'opacity-0' : 'opacity-100'}`}
                />
                {videoMuted && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0f1320] text-white/50 text-[10px] gap-1">
                    <CameraOff size={20} />
                    <span>Camera off</span>
                  </div>
                )}
              </div>
            )}

            {/* Bottom Controls */}
            <div className="relative z-10 w-full max-w-md flex flex-col items-center gap-3 pb-2">
              {isVideoCall && phase === 'active' && hasRemoteVideo && !remoteVideoMuted && (
                <div className="text-center mb-1">
                  <p className="text-white font-bold text-lg drop-shadow">{peerName}</p>
                  <p className="text-emerald-300 font-mono text-xs drop-shadow">{formatDuration(durationSec)}</p>
                </div>
              )}

              {phase === 'incoming' ? (
                <div className="flex items-center justify-center gap-10 w-full">
                  <div className="flex flex-col items-center gap-2">
                    <button
                      type="button"
                      onClick={declineIncomingCall}
                      className="w-16 h-16 rounded-full bg-red-500 hover:bg-red-400 text-white flex items-center justify-center shadow-[0_0_30px_rgba(239,68,68,0.45)] transition-transform active:scale-95 cursor-pointer"
                      aria-label="Decline call"
                    >
                      <PhoneOff size={26} />
                    </button>
                    <span className="text-white/70 text-xs font-medium">Decline</span>
                  </div>

                  <div className="flex flex-col items-center gap-2">
                    <button
                      type="button"
                      onClick={acceptIncomingCall}
                      className="w-16 h-16 rounded-full bg-emerald-500 hover:bg-emerald-400 text-white flex items-center justify-center shadow-[0_0_30px_rgba(16,185,129,0.5)] transition-transform active:scale-95 cursor-pointer animate-bounce"
                      aria-label="Accept call"
                    >
                      {isVideoCall ? <Video size={26} /> : <Phone size={26} />}
                    </button>
                    <span className="text-white/70 text-xs font-medium">Accept</span>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-center gap-3 sm:gap-4 px-4 py-3 rounded-full bg-black/45 border border-white/15 backdrop-blur-2xl shadow-2xl">
                  <button
                    type="button"
                    onClick={toggleMic}
                    className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      audioMuted ? 'bg-white text-black' : 'bg-white/12 hover:bg-white/20 text-white'
                    }`}
                    title={audioMuted ? 'Unmute microphone' : 'Mute microphone'}
                    aria-label={audioMuted ? 'Unmute microphone' : 'Mute microphone'}
                  >
                    {audioMuted ? <MicOff size={20} /> : <Mic size={20} />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setSpeakerMuted((v) => !v)}
                    className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      speakerMuted ? 'bg-white text-black' : 'bg-white/12 hover:bg-white/20 text-white'
                    }`}
                    title={speakerMuted ? 'Unmute speaker' : 'Mute speaker'}
                    aria-label={speakerMuted ? 'Unmute speaker' : 'Mute speaker'}
                  >
                    {speakerMuted ? <VolumeX size={20} /> : <Volume2 size={20} />}
                  </button>

                  {isVideoCall && (
                    <>
                      <button
                        type="button"
                        onClick={toggleCamera}
                        className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                          videoMuted ? 'bg-white text-black' : 'bg-white/12 hover:bg-white/20 text-white'
                        }`}
                        title={videoMuted ? 'Turn camera on' : 'Turn camera off'}
                        aria-label={videoMuted ? 'Turn camera on' : 'Turn camera off'}
                      >
                        {videoMuted ? <CameraOff size={20} /> : <Camera size={20} />}
                      </button>

                      <button
                        type="button"
                        onClick={flipCamera}
                        className="w-12 h-12 rounded-full bg-white/12 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                        title="Flip camera"
                        aria-label="Flip camera"
                      >
                        <RefreshCw size={19} />
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={endActiveCall}
                    className="w-14 h-12 rounded-full bg-red-500 hover:bg-red-400 text-white flex items-center justify-center shadow-[0_0_24px_rgba(239,68,68,0.45)] transition-transform active:scale-95 cursor-pointer"
                    title="End call"
                    aria-label="End call"
                  >
                    <PhoneOff size={22} />
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>,
    document.body
  );
};
