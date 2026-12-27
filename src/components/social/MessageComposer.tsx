import React, { useState, useRef, useEffect } from 'react';
import {
  Music2,
  Send,
  Smile,
  Paperclip,
  X,
  Mic,
  Square,
  Image as ImageIcon,
  FileText,
  Headphones,
  Loader2,
  Trash2,
} from 'lucide-react';
import { useSocial } from './SocialContext';
import type { Message } from './SocialTypes';

const EMOJI_GROUPS: Record<string, string[]> = {
  Vibes: ['😊', '😂', '❤️', '🔥', '👏', '😍', '🙌', '💯', '✨', '🥰', '😎', '🤩', '😢', '😮', '🙏', '💜'],
  Music: ['🎵', '🎶', '🎧', '🎤', '🎸', '🎹', '🥁', '📀', '📻', '🔊', '💃', '🕺', '🎉', '🌙', '⭐', '🚀'],
};

interface MessageComposerProps {
  chatId: string;
  onMusicPick: () => void;
  replyTo?: Message | null;
  onClearReply?: () => void;
}

export const MessageComposer: React.FC<MessageComposerProps> = ({
  chatId,
  onMusicPick,
  replyTo,
  onClearReply,
}) => {
  const { sendMessage, sendAttachmentMessage, sendTyping, sendStopTyping } = useSocial();
  const [text, setText] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [emojiTab, setEmojiTab] = useState<'Vibes' | 'Music'>('Vibes');
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<any>(null);
  const typingTimerRef = useRef<any>(null);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      clearInterval(timerRef.current);
      clearTimeout(typingTimerRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    };
  }, []);

  const flashError = (msg: string) => {
    setComposerError(msg);
    setTimeout(() => setComposerError(null), 4000);
  };

  const handleTyping = (value: string) => {
    setText(value);
    if (value.trim()) {
      sendTyping(chatId);
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = setTimeout(() => sendStopTyping(chatId), 2000);
    } else {
      sendStopTyping(chatId);
    }
  };

  const handleSend = async () => {
    if (sending) return;
    const trimmed = text.trim();
    if (!trimmed && !stagedFile) return;

    setSending(true);
    setComposerError(null);
    sendStopTyping(chatId);

    try {
      if (stagedFile) {
        await sendAttachmentMessage(
          chatId,
          stagedFile,
          stagedFile.name,
          undefined,
          undefined,
          trimmed || undefined,
          replyTo?.id
        );
        setStagedFile(null);
      } else {
        await sendMessage(chatId, trimmed, replyTo?.id);
      }
      setText('');
      setShowEmoji(false);
      onClearReply?.();
      if (inputRef.current) {
        inputRef.current.style.height = 'auto';
        inputRef.current.focus();
      }
    } catch (err: any) {
      flashError(err.message || 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setShowAttachMenu(false);
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      flashError('File size must be 25 MB or smaller');
      return;
    }
    setStagedFile(file);
  };

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      flashError('Voice recording is not supported in this browser');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecordSec(0);
      setIsRecording(true);
      timerRef.current = setInterval(() => setRecordSec((s) => s + 1), 1000);
    } catch {
      flashError('Microphone permission denied');
    }
  };

  const stopRecording = (send: boolean) => {
    const recorder = recorderRef.current;
    clearInterval(timerRef.current);
    const duration = recordSec;
    setIsRecording(false);
    setRecordSec(0);
    if (!recorder) return;

    recorder.onstop = async () => {
      recorder.stream.getTracks().forEach((t) => t.stop());
      if (!send || chunksRef.current.length === 0) return;
      const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
      setSending(true);
      try {
        await sendAttachmentMessage(
          chatId,
          blob,
          `voice-${Date.now()}.webm`,
          'voice',
          Math.max(1, duration),
          undefined,
          replyTo?.id
        );
        onClearReply?.();
      } catch (err: any) {
        flashError(err.message || 'Failed to upload voice message');
      } finally {
        setSending(false);
      }
    };
    recorder.stop();
  };

  const fmtTimer = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  return (
    <div className="relative">
      {/* Hidden file inputs */}
      <input ref={mediaInputRef} type="file" accept="image/*,video/*" className="hidden" onChange={handleFilePick} />
      <input ref={docInputRef} type="file" accept=".pdf,.doc,.docx,.txt,.csv,.xls,.xlsx,.ppt,.pptx,.zip" className="hidden" onChange={handleFilePick} />
      <input ref={audioInputRef} type="file" accept="audio/*" className="hidden" onChange={handleFilePick} />

      {/* Error Toast */}
      {composerError && (
        <div className="mb-2 px-3 py-1.5 rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 text-[12px]">
          {composerError}
        </div>
      )}

      {/* Reply Banner */}
      {replyTo && (
        <div className="mb-2 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-white/[0.04] border-l-2 border-pink-500">
          <div className="min-w-0">
            <p className="text-[10px] text-pink-400 font-bold uppercase tracking-wider">Replying to</p>
            <p className="text-[12px] text-white/60 truncate">{replyTo.text || `[${replyTo.type}]`}</p>
          </div>
          <button onClick={onClearReply} className="text-white/40 hover:text-white shrink-0">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Staged file preview */}
      {stagedFile && (
        <div className="mb-2 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-purple-500/10 border border-purple-500/25">
          <div className="flex items-center gap-2 min-w-0">
            <FileText size={15} className="text-purple-300 shrink-0" />
            <div className="min-w-0">
              <p className="text-[12px] text-white font-medium truncate">{stagedFile.name}</p>
              <p className="text-[10px] text-white/45">{(stagedFile.size / 1024).toFixed(1)} KB</p>
            </div>
          </div>
          <button onClick={() => setStagedFile(null)} className="text-white/45 hover:text-white">
            <X size={15} />
          </button>
        </div>
      )}

      {/* Attachment menu */}
      {showAttachMenu && (
        <div className="absolute bottom-full mb-2 left-0 bg-[#151a2a] border border-white/15 rounded-2xl p-2 shadow-2xl z-30 w-52 space-y-1">
          <button
            onClick={() => mediaInputRef.current?.click()}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/[0.08] text-white/85 text-[12px] font-medium transition-colors"
          >
            <ImageIcon size={15} className="text-pink-400" />
            Photo or Video
          </button>
          <button
            onClick={() => audioInputRef.current?.click()}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/[0.08] text-white/85 text-[12px] font-medium transition-colors"
          >
            <Headphones size={15} className="text-purple-400" />
            Audio File
          </button>
          <button
            onClick={() => docInputRef.current?.click()}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/[0.08] text-white/85 text-[12px] font-medium transition-colors"
          >
            <FileText size={15} className="text-cyan-400" />
            Document / PDF
          </button>
        </div>
      )}

      {/* Emoji picker */}
      {showEmoji && (
        <div className="absolute bottom-full mb-2 right-0 sm:left-0 bg-[#151a2a] border border-white/15 rounded-2xl p-3 shadow-2xl z-30 w-72">
          <div className="flex items-center justify-between mb-2">
            <div className="flex gap-1">
              {(['Vibes', 'Music'] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setEmojiTab(tab)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                    emojiTab === tab ? 'bg-pink-500/20 text-pink-300' : 'text-white/40 hover:text-white'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
            <button onClick={() => setShowEmoji(false)} className="text-white/40 hover:text-white">
              <X size={14} />
            </button>
          </div>
          <div className="grid grid-cols-8 gap-1">
            {EMOJI_GROUPS[emojiTab].map((e) => (
              <button
                key={e}
                onClick={() => {
                  setText((prev) => prev + e);
                  inputRef.current?.focus();
                }}
                className="text-lg hover:scale-125 transition-transform p-1 rounded-lg hover:bg-white/10"
              >
                {e}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Composer bar */}
      {isRecording ? (
        <div className="flex items-center gap-3 bg-pink-500/10 border border-pink-500/35 rounded-2xl px-4 py-2.5">
          <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse shrink-0" />
          <span className="text-white text-[13px] font-mono flex-1">Recording {fmtTimer(recordSec)}</span>
          <button
            onClick={() => stopRecording(false)}
            className="p-2 rounded-xl bg-white/5 hover:bg-red-500/20 text-white/60 hover:text-red-300 transition-colors"
            title="Cancel recording"
          >
            <Trash2 size={16} />
          </button>
          <button
            onClick={() => stopRecording(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 text-white text-[12px] font-bold"
          >
            <Square size={12} fill="white" />
            Send
          </button>
        </div>
      ) : (
        <div className="flex items-end gap-1.5 sm:gap-2 bg-white/[0.04] border border-white/10 focus-within:border-pink-500/40 rounded-2xl px-2.5 sm:px-3 py-2 transition-colors">
          <button
            onClick={() => { setShowAttachMenu((v) => !v); setShowEmoji(false); }}
            className={`p-1.5 transition-colors shrink-0 self-center ${showAttachMenu ? 'text-pink-400' : 'text-white/45 hover:text-white'}`}
            title="Attach image, video, audio, or document"
          >
            <Paperclip size={18} />
          </button>

          <button
            onClick={onMusicPick}
            className="p-1.5 text-white/45 hover:text-pink-400 transition-colors shrink-0 self-center"
            title="Share song, playlist, or music link"
          >
            <Music2 size={18} />
          </button>

          <textarea
            ref={inputRef}
            value={text}
            onChange={(e) => handleTyping(e.target.value)}
            onKeyDown={handleKey}
            placeholder={stagedFile ? 'Add a caption...' : 'Message...'}
            rows={1}
            className="flex-1 bg-transparent text-white text-[13px] placeholder-white/30 outline-none resize-none min-h-[24px] max-h-[100px] overflow-y-auto leading-6 py-0.5"
            style={{ height: 'auto' }}
            onInput={(e) => {
              const t = e.target as HTMLTextAreaElement;
              t.style.height = 'auto';
              t.style.height = Math.min(t.scrollHeight, 100) + 'px';
            }}
          />

          <button
            onClick={() => { setShowEmoji((v) => !v); setShowAttachMenu(false); }}
            className={`p-1.5 transition-colors shrink-0 self-center ${showEmoji ? 'text-pink-400' : 'text-white/45 hover:text-white'}`}
            title="Emoji"
          >
            <Smile size={18} />
          </button>

          {text.trim() || stagedFile ? (
            <button
              onClick={handleSend}
              disabled={sending}
              className="p-2 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 disabled:opacity-50 text-white transition-all shrink-0 self-center shadow-[0_0_12px_rgba(236,72,153,0.3)]"
              title="Send"
            >
              {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            </button>
          ) : (
            <button
              onClick={startRecording}
              className="p-2 rounded-xl bg-white/[0.06] hover:bg-pink-500/20 text-white/65 hover:text-pink-300 transition-all shrink-0 self-center"
              title="Record voice message"
            >
              <Mic size={16} />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
