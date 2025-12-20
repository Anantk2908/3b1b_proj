import React, { useState, useEffect } from 'react';
import { Scene, RenderStatus } from '../types';
import { X, Play, RefreshCw, ChevronRight, Terminal, MessageSquare, Check, RotateCcw } from 'lucide-react';
import { regenerateScene } from '../services/mockService';

interface EditorModalProps {
  scene: Scene;
  isOpen: boolean;
  onClose: () => void;
  onUpdate: (updatedScene: Scene) => void;
}

export const EditorModal: React.FC<EditorModalProps> = ({ scene, isOpen, onClose, onUpdate }) => {
  const [activeTab, setActiveTab] = useState<'preview' | 'code'>('preview');
  const [prompt, setPrompt] = useState('');
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [localScene, setLocalScene] = useState<Scene>(scene);

  useEffect(() => {
    setLocalScene(scene);
    setPrompt('');
  }, [scene]);

  if (!isOpen) return null;

  const handleRegenerate = async () => {
    if (!prompt.trim()) return;
    
    setIsRegenerating(true);
    
    // Optimistic update for UI
    const renderingState = { ...localScene, status: RenderStatus.RENDERING };
    setLocalScene(renderingState);
    onUpdate(renderingState);

    try {
        const result = await regenerateScene(localScene.id, prompt, localScene.code);
        const newScene = { ...localScene, ...result };
        setLocalScene(newScene);
        onUpdate(newScene);
        setPrompt('');
    } catch (e) {
        console.error(e);
        // Reset on error
        const errorState = { ...localScene, status: RenderStatus.ERROR };
        setLocalScene(errorState);
        onUpdate(errorState);
    } finally {
        setIsRegenerating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm transition-opacity" 
        onClick={onClose}
      />

      {/* Modal Content */}
      <div className="relative w-full max-w-6xl h-[85vh] bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-900">
          <div className="flex items-center gap-4">
            <span className="font-mono text-cyan-500 font-bold bg-cyan-950/30 px-2 py-1 rounded border border-cyan-900">
                SCENE {localScene.order}
            </span>
            <h2 className="text-xl font-semibold text-slate-100">{localScene.title}</h2>
          </div>
          <button 
            onClick={onClose}
            className="p-2 hover:bg-slate-800 rounded-full text-slate-400 hover:text-slate-100 transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Main Body */}
        <div className="flex flex-1 overflow-hidden">
          
          {/* Left Column: Preview & Visuals */}
          <div className="w-2/3 flex flex-col border-r border-slate-800 bg-slate-950/50">
             {/* Tabs */}
             <div className="flex border-b border-slate-800">
                <button 
                    onClick={() => setActiveTab('preview')}
                    className={`px-6 py-3 text-sm font-medium flex items-center gap-2 border-b-2 transition-colors ${activeTab === 'preview' ? 'border-cyan-500 text-cyan-400 bg-cyan-950/10' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
                >
                    <Play className="w-4 h-4" /> Preview
                </button>
                <button 
                    onClick={() => setActiveTab('code')}
                    className={`px-6 py-3 text-sm font-medium flex items-center gap-2 border-b-2 transition-colors ${activeTab === 'code' ? 'border-cyan-500 text-cyan-400 bg-cyan-950/10' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
                >
                    <Terminal className="w-4 h-4" /> Code View
                </button>
            </div>

            {/* Content Area */}
            <div className="flex-1 relative overflow-hidden bg-slate-950 flex items-center justify-center">
                {activeTab === 'preview' ? (
                    <div className="relative w-full h-full flex items-center justify-center p-8">
                         {localScene.status === RenderStatus.RENDERING ? (
                             <div className="text-center space-y-4">
                                 <div className="inline-block p-4 rounded-full bg-cyan-500/10 animate-pulse">
                                     <RefreshCw className="w-10 h-10 text-cyan-500 animate-spin" />
                                 </div>
                                 <p className="text-slate-400 font-mono">Rendering new frame...</p>
                             </div>
                         ) : localScene.videoUrl ? (
                            <div className="relative w-full h-full max-h-[600px] aspect-video rounded-lg overflow-hidden shadow-2xl border border-slate-800 group">
                                <img 
                                    src={localScene.videoUrl} 
                                    alt="Scene Preview" 
                                    className="w-full h-full object-contain bg-black"
                                />
                                <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer">
                                    <Play className="w-16 h-16 text-white fill-current opacity-80" />
                                </div>
                            </div>
                         ) : (
                             <div className="text-slate-500 flex flex-col items-center">
                                 <RefreshCw className="w-12 h-12 mb-4 opacity-20" />
                                 <p>No render available</p>
                             </div>
                         )}
                    </div>
                ) : (
                    <div className="w-full h-full overflow-auto p-0">
                        <pre className="p-6 text-sm font-mono leading-relaxed text-slate-300">
                            <code>{localScene.code || "# Code generation pending..."}</code>
                        </pre>
                    </div>
                )}
            </div>
          </div>

          {/* Right Column: Interaction & LLM Control */}
          <div className="w-1/3 flex flex-col bg-slate-900">
            <div className="p-6 border-b border-slate-800">
                <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">Scene Plan</h3>
                <div className="space-y-4">
                    <div className="bg-slate-800/50 p-4 rounded-lg border border-slate-700/50">
                        <label className="text-xs text-slate-500 block mb-1">Visual Goal</label>
                        <p className="text-slate-200 text-sm leading-relaxed">{localScene.description}</p>
                    </div>
                    <div className="flex gap-4">
                        <div className="flex-1 bg-slate-800/50 p-3 rounded-lg border border-slate-700/50">
                            <label className="text-xs text-slate-500 block mb-1">Duration</label>
                            <p className="text-slate-200 font-mono text-sm">{localScene.duration}s</p>
                        </div>
                        <div className="flex-1 bg-slate-800/50 p-3 rounded-lg border border-slate-700/50">
                            <label className="text-xs text-slate-500 block mb-1">Objects</label>
                            <p className="text-slate-200 font-mono text-sm">Axes, Text, Graph</p>
                        </div>
                    </div>
                </div>
            </div>

            {/* Chat Interface */}
            <div className="flex-1 flex flex-col p-6">
                 <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4 flex items-center gap-2">
                    <MessageSquare className="w-4 h-4" /> AI Editor
                 </h3>
                 
                 <div className="flex-1 bg-slate-950/30 rounded-lg border border-slate-800 p-4 mb-4 overflow-y-auto">
                    {/* Mock Chat History */}
                    <div className="space-y-4">
                        <div className="flex gap-3">
                            <div className="w-8 h-8 rounded bg-cyan-900/50 flex items-center justify-center border border-cyan-800 text-cyan-400 text-xs font-bold">AI</div>
                            <div className="flex-1">
                                <p className="text-sm text-slate-300">I've generated the initial animation based on your script. How would you like to refine it?</p>
                            </div>
                        </div>
                    </div>
                 </div>

                 <div className="relative">
                    <textarea 
                        value={prompt}
                        onChange={(e) => setPrompt(e.target.value)}
                        placeholder="e.g. 'Make the graph line yellow', 'Slow down the rotation'..."
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3 pr-12 text-sm text-slate-200 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 resize-none h-24"
                        disabled={isRegenerating}
                    />
                    <button 
                        onClick={handleRegenerate}
                        disabled={!prompt.trim() || isRegenerating}
                        className={`absolute bottom-3 right-3 p-2 rounded-md transition-all ${
                            prompt.trim() && !isRegenerating 
                            ? 'bg-cyan-500 text-slate-900 hover:bg-cyan-400 shadow-lg shadow-cyan-500/20' 
                            : 'bg-slate-700 text-slate-500 cursor-not-allowed'
                        }`}
                    >
                        {isRegenerating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ChevronRight className="w-4 h-4" />}
                    </button>
                 </div>
                 <p className="text-xs text-slate-500 mt-2 flex items-center gap-1">
                    <RotateCcw className="w-3 h-3" /> Changes will re-run the Python renderer.
                 </p>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
};
