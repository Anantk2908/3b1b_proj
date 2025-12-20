import React from 'react';
import { Scene, RenderStatus } from '../types';
import { Play, Edit2, AlertCircle, Loader2, FileCode } from 'lucide-react';

interface SceneCardProps {
  scene: Scene;
  onClick: (scene: Scene) => void;
}

export const SceneCard: React.FC<SceneCardProps> = ({ scene, onClick }) => {
  const isProcessing = scene.status === RenderStatus.RENDERING || 
                       scene.status === RenderStatus.GENERATING_CODE || 
                       scene.status === RenderStatus.GENERATING_SCRIPT;

  const getStatusColor = (status: RenderStatus) => {
    switch (status) {
      case RenderStatus.COMPLETED: return 'bg-cyan-500/20 text-cyan-400 border-cyan-500/50';
      case RenderStatus.ERROR: return 'bg-red-500/20 text-red-400 border-red-500/50';
      case RenderStatus.PENDING: return 'bg-slate-700/50 text-slate-400 border-slate-600';
      default: return 'bg-amber-500/20 text-amber-400 border-amber-500/50';
    }
  };

  const getStatusLabel = (status: RenderStatus) => {
    switch (status) {
        case RenderStatus.PENDING: return 'Pending';
        case RenderStatus.GENERATING_SCRIPT: return 'Planning...';
        case RenderStatus.GENERATING_CODE: return 'Coding...';
        case RenderStatus.RENDERING: return 'Rendering...';
        case RenderStatus.COMPLETED: return 'Ready';
        case RenderStatus.ERROR: return 'Failed';
    }
  }

  return (
    <div 
      onClick={() => onClick(scene)}
      className={`
        group relative flex flex-col w-full bg-slate-800/50 border border-slate-700 
        rounded-xl overflow-hidden cursor-pointer transition-all duration-300
        hover:border-cyan-500/50 hover:shadow-lg hover:shadow-cyan-900/20 hover:-translate-y-1
        ${isProcessing ? 'animate-pulse-slow' : ''}
      `}
    >
      {/* Thumbnail Area */}
      <div className="relative aspect-video w-full bg-slate-900 overflow-hidden">
        {scene.status === RenderStatus.COMPLETED && scene.thumbnailUrl ? (
          <img 
            src={scene.thumbnailUrl} 
            alt={scene.title} 
            className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            {isProcessing ? (
              <Loader2 className="w-8 h-8 text-cyan-500 animate-spin" />
            ) : scene.status === RenderStatus.ERROR ? (
              <AlertCircle className="w-8 h-8 text-red-500" />
            ) : (
              <div className="flex flex-col items-center text-slate-600">
                <FileCode className="w-8 h-8 mb-2 opacity-50" />
                <span className="text-xs uppercase tracking-widest font-semibold">Waiting</span>
              </div>
            )}
          </div>
        )}
        
        {/* Hover Overlay */}
        <div className="absolute inset-0 bg-slate-950/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4 backdrop-blur-[2px]">
            <button className="p-3 bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded-full shadow-lg transform scale-90 group-hover:scale-100 transition-all">
                <Edit2 className="w-5 h-5" />
            </button>
        </div>

        {/* Scene Number Badge */}
        <div className="absolute top-2 left-2 px-2 py-1 bg-slate-950/80 backdrop-blur-md border border-slate-800 rounded text-xs font-mono text-slate-400">
            SCENE {String(scene.order).padStart(2, '0')}
        </div>
        
        {/* Duration Badge */}
        <div className="absolute bottom-2 right-2 px-2 py-1 bg-slate-950/80 backdrop-blur-md rounded text-xs font-mono text-slate-300">
            {scene.duration}s
        </div>
      </div>

      {/* Info Area */}
      <div className="p-4 flex flex-col gap-2 flex-grow">
        <div className="flex justify-between items-start">
            <h3 className="font-semibold text-slate-200 group-hover:text-cyan-400 transition-colors line-clamp-1">
                {scene.title}
            </h3>
        </div>
        
        <p className="text-sm text-slate-400 line-clamp-2 h-10">
            {scene.description}
        </p>

        <div className="mt-auto pt-3 flex items-center justify-between border-t border-slate-700/50">
            <span className={`text-[10px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full border ${getStatusColor(scene.status)}`}>
                {getStatusLabel(scene.status)}
            </span>
            {scene.status === RenderStatus.COMPLETED && (
                <span className="text-xs text-slate-500 font-mono">Py</span>
            )}
        </div>
      </div>
    </div>
  );
};
