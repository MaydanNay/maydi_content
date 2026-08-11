import React from 'react'
import { X, AlertCircle, HelpCircle } from 'lucide-react'

export interface DialogState {
  isOpen: boolean
  type: 'alert' | 'confirm'
  title?: string
  message: string
  onConfirm?: () => void
  onCancel?: () => void
}

interface DialogModalProps {
  dialog: DialogState
  onClose: () => void
}

export function DialogModal({ dialog, onClose }: DialogModalProps) {
  if (!dialog.isOpen) return null;

  const isAlert = dialog.type === 'alert';

  const handleConfirm = () => {
    if (dialog.onConfirm) dialog.onConfirm();
    onClose();
  };

  const handleCancel = () => {
    if (dialog.onCancel) dialog.onCancel();
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-[100] p-4 font-sans backdrop-blur-sm">
      <div className="bg-zinc-950 border border-zinc-800 rounded-none w-full max-w-md flex flex-col shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="flex justify-between items-center p-4 border-b border-zinc-900">
          <h2 className="text-lg font-bold flex items-center gap-2">
            {isAlert ? (
              <AlertCircle className="text-red-500" size={20} />
            ) : (
              <HelpCircle className="text-blue-500" size={20} />
            )}
            {dialog.title || (isAlert ? 'Внимание' : 'Подтверждение')}
          </h2>
          <button onClick={handleCancel} className="text-zinc-400 hover:text-white transition-colors">
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 text-zinc-300 whitespace-pre-wrap">
          {dialog.message}
        </div>

        {/* Actions */}
        <div className="p-4 border-t border-zinc-900 flex justify-end gap-3 bg-zinc-900/30">
          {!isAlert && (
            <button
              onClick={handleCancel}
              className="px-4 py-2 border border-zinc-700 text-zinc-300 hover:bg-zinc-800 transition-colors"
            >
              Отмена
            </button>
          )}
          <button
            onClick={handleConfirm}
            className={`px-4 py-2 font-medium transition-colors ${
              isAlert 
                ? 'bg-red-500/10 text-red-500 border border-red-500/50 hover:bg-red-500/20' 
                : 'bg-white text-black hover:bg-zinc-200'
            }`}
          >
            {isAlert ? 'ОК' : 'Подтвердить'}
          </button>
        </div>
      </div>
    </div>
  );
}
