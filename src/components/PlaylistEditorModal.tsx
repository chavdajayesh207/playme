import React, { useState, useEffect, useRef } from 'react';
import { X, FolderPlus, Pencil } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface PlaylistEditorModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initialName?: string;
  initialDescription?: string;
  onClose: () => void;
  onSave: (name: string, description: string) => void | Promise<void>;
}

export const PlaylistEditorModal: React.FC<PlaylistEditorModalProps> = ({
  isOpen,
  mode,
  initialName = '',
  initialDescription = '',
  onClose,
  onSave,
}) => {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setName(initialName);
      setDescription(initialDescription);
      setError('');
      setSaving(false);
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [isOpen, initialName, initialDescription]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) {
      setError('Please enter a playlist name.');
      inputRef.current?.focus();
      return;
    }
    setSaving(true);
    try {
      await onSave(clean, description.trim());
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
        >
          <motion.form
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ type: 'spring', damping: 24, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmit}
            className="w-full max-w-md rounded-3xl bg-[#141318] border border-white/10 shadow-[0_24px_80px_rgba(0,0,0,0.85)] p-6 flex flex-col gap-5 relative overflow-hidden"
          >
            <div className="absolute -top-24 -right-24 w-48 h-48 rounded-full bg-[#00f2ff]/10 blur-3xl pointer-events-none" />
            <div className="absolute -bottom-24 -left-24 w-48 h-48 rounded-full bg-pink-500/10 blur-3xl pointer-events-none" />

            <div className="flex items-center justify-between relative z-10">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#00f2ff]/20 to-pink-500/20 border border-white/10 flex items-center justify-center text-[#00f2ff]">
                  {mode === 'create' ? <FolderPlus size={18} /> : <Pencil size={18} />}
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    {mode === 'create' ? 'Create New Playlist' : 'Edit Playlist'}
                  </h3>
                  <p className="text-[11px] text-white/50">
                    {mode === 'create'
                      ? 'Give your playlist a name and organize your music.'
                      : 'Update playlist name or description.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-full text-white/50 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex flex-col gap-4 relative z-10">
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-mono font-bold uppercase tracking-widest text-white/50">
                  Playlist Name *
                </label>
                <input
                  ref={inputRef}
                  type="text"
                  maxLength={60}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="e.g. Late Night Drives, Gym Mix, Favorites..."
                  className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/10 text-sm text-white placeholder-white/30 focus:outline-hidden focus:border-[#00f2ff] transition-colors"
                />
                {error && <span className="text-[11px] text-rose-400">{error}</span>}
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-mono font-bold uppercase tracking-widest text-white/50">
                  Description (Optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={160}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Short note about this playlist..."
                  className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/10 text-sm text-white placeholder-white/30 focus:outline-hidden focus:border-[#00f2ff] transition-colors resize-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 relative z-10">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-full text-xs font-semibold text-white/60 hover:text-white hover:bg-white/10 transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-6 py-2 rounded-full text-xs font-bold bg-gradient-to-r from-[#00f2ff] to-pink-500 text-black hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-60"
              >
                {saving
                  ? 'Saving...'
                  : mode === 'create'
                    ? 'Create Playlist'
                    : 'Save Changes'}
              </button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
