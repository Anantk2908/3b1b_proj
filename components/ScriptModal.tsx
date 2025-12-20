import React from 'react';
import { X, FileText, Copy } from 'lucide-react';

interface ScriptModalProps {
  script: string;
  isOpen: boolean;
  onClose: () => void;
}

export const ScriptModal: React.FC<ScriptModalProps> = ({ script, isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm transition-opacity" 
        onClick={onClose}
      />
      
      {/* Modal Content */}
      <div className="relative w-full max-w-3xl h-[80vh] bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl flex flex-col animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-900 rounded-t-2xl">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-500/10 rounded-lg border border-indigo-500/20">
                <FileText className="w-5 h-5 text-indigo-400" />
            </div>
            <h2 className="text-xl font-semibold text-slate-100">Generated Script</h2>
          </div>
          <button 
            onClick={onClose}
            className="p-2 hover:bg-slate-800 rounded-full text-slate-400 hover:text-slate-100 transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>
        
        {/* Content */}
        <div className="flex-1 overflow-auto p-8 bg-slate-950/50">
            <div className="max-w-none prose prose-invert prose-p:text-slate-300 prose-headings:text-slate-100">
                <pre className="whitespace-pre-wrap font-sans text-lg leading-relaxed text-slate-300 bg-transparent border-none p-0">
                    {script}
                </pre>
            </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-900 rounded-b-2xl flex justify-end">
             <button 
                onClick={() => { navigator.clipboard.writeText(script) }}
                className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-sm font-medium transition-colors border border-slate-700"
             >
                <Copy className="w-4 h-4" /> Copy to Clipboard
             </button>
        </div>
      </div>
    </div>
  );
};
