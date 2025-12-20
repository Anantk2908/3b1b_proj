import React, { useState, useEffect } from 'react';
import { Project, Scene, RenderStatus } from './types';
import { SceneCard } from './components/SceneCard';
import { EditorModal } from './components/EditorModal';
import { ScriptModal } from './components/ScriptModal';
import { generateProjectPlan, processScene } from './services/mockService';
import { Sparkles, Video, ArrowRight, Layers, Download, CheckCircle2, FileText } from 'lucide-react';

const App: React.FC = () => {
  const [project, setProject] = useState<Project | null>(null);
  const [topicInput, setTopicInput] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [selectedScene, setSelectedScene] = useState<Scene | null>(null);
  const [showScript, setShowScript] = useState(false);
  const [generationPhase, setGenerationPhase] = useState<string>('');

  // Auto-process scenes when project is created
  useEffect(() => {
    if (project && project.scenes.some(s => s.status === RenderStatus.PENDING)) {
        processPendingScenes();
    }
  }, [project]);

  const processPendingScenes = async () => {
    if (!project) return;
    
    // Process one by one for effect
    const pendingScenes = project.scenes.filter(s => s.status === RenderStatus.PENDING);
    
    for (const scene of pendingScenes) {
        // Update to generating code
        updateSceneStatus(scene.id, RenderStatus.GENERATING_CODE);
        const processed = await processScene(scene.id);
        
        setProject(prev => {
            if (!prev) return null;
            return {
                ...prev,
                scenes: prev.scenes.map(s => s.id === scene.id ? { ...s, ...processed } : s)
            };
        });
    }
  };

  const updateSceneStatus = (sceneId: string, status: RenderStatus) => {
    setProject(prev => {
        if (!prev) return null;
        return {
            ...prev,
            scenes: prev.scenes.map(s => s.id === sceneId ? { ...s, status } : s)
        };
    });
  };

  const handleCreateProject = async () => {
    if (!topicInput.trim()) return;
    setIsGenerating(true);
    setGenerationPhase('Analyzing topic...');
    
    try {
        const { scenes, script } = await generateProjectPlan(topicInput);
        setGenerationPhase('Structuring scenes...');
        
        const newProject: Project = {
            id: crypto.randomUUID(),
            topic: topicInput,
            scenes: scenes,
            script: script,
            isStitching: false
        };

        setProject(newProject);
    } catch (e) {
        console.error("Failed to create project", e);
    } finally {
        setIsGenerating(false);
        setGenerationPhase('');
    }
  };

  const handleUpdateScene = (updatedScene: Scene) => {
    setProject(prev => {
        if (!prev) return null;
        return {
            ...prev,
            scenes: prev.scenes.map(s => s.id === updatedScene.id ? updatedScene : s)
        };
    });
  };

  // -- Views --

  if (!project) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4 relative bg-slate-950">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
            <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-cyan-900/20 rounded-full blur-3xl"></div>
            <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-indigo-900/20 rounded-full blur-3xl"></div>
        </div>

        <div className="z-10 max-w-2xl w-full text-center space-y-8 animate-in fade-in slide-in-from-bottom-8 duration-700">
            <div className="flex justify-center mb-6">
                <div className="bg-gradient-to-br from-cyan-500 to-indigo-600 p-4 rounded-2xl shadow-2xl shadow-cyan-900/50">
                    <Video className="w-12 h-12 text-white" />
                </div>
            </div>
            
            <h1 className="text-4xl md:text-6xl font-bold tracking-tight text-white">
                MathAnimator <span className="text-cyan-400">Studio</span>
            </h1>
            <p className="text-lg text-slate-400 max-w-lg mx-auto">
                Turn concepts into 3Blue1Brown-style animations instantly. 
                Powered by LLM orchestration and Python rendering.
            </p>

            <div className="bg-slate-900/80 backdrop-blur-xl p-2 rounded-2xl border border-slate-700/50 shadow-2xl flex flex-col sm:flex-row items-center gap-2 mt-8">
                <input 
                    type="text" 
                    value={topicInput}
                    onChange={(e) => setTopicInput(e.target.value)}
                    placeholder="What do you want to explain? (e.g. Fourier Transform)" 
                    className="flex-1 bg-transparent border-none text-lg px-6 py-4 text-white focus:outline-none w-full"
                    onKeyDown={(e) => e.key === 'Enter' && handleCreateProject()}
                />
                <button 
                    onClick={handleCreateProject}
                    disabled={isGenerating || !topicInput}
                    className="w-full sm:w-auto bg-cyan-500 hover:bg-cyan-400 text-slate-900 font-bold px-8 py-4 rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    {isGenerating ? (
                        <>
                           <Sparkles className="w-5 h-5 animate-spin" />
                           {generationPhase || 'Thinking...'}
                        </>
                    ) : (
                        <>
                            Generate <ArrowRight className="w-5 h-5" />
                        </>
                    )}
                </button>
            </div>

            <div className="flex gap-8 justify-center text-sm text-slate-500 pt-8">
                <div className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-green-500" /> Manim Engine</div>
                <div className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-green-500" /> Script to Code</div>
                <div className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-green-500" /> Scene Editing</div>
            </div>
        </div>
      </div>
    );
  }

  const allCompleted = project.scenes.every(s => s.status === RenderStatus.COMPLETED);

  return (
    <div className="min-h-screen flex flex-col bg-slate-950">
      {/* Navbar */}
      <header className="h-16 border-b border-slate-800 bg-slate-950/80 backdrop-blur-md sticky top-0 z-40 px-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-gradient-to-br from-cyan-500 to-indigo-600 rounded-lg flex items-center justify-center">
                <Video className="w-4 h-4 text-white" />
            </div>
            <h1 className="font-bold text-slate-100 hidden sm:block">MathAnimator</h1>
            <div className="h-6 w-px bg-slate-800 mx-2 hidden sm:block"></div>
            <span className="text-slate-400 text-sm truncate max-w-[200px]">{project.topic}</span>
        </div>
        
        <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900 border border-slate-800">
                <Layers className="w-4 h-4 text-cyan-500" />
                <span className="text-xs font-mono text-slate-400">
                    {project.scenes.filter(s => s.status === RenderStatus.COMPLETED).length} / {project.scenes.length} Rendered
                </span>
            </div>
            <button 
                disabled={!allCompleted}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                    allCompleted 
                    ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-500/20' 
                    : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                }`}
            >
                <Download className="w-4 h-4" /> Export Video
            </button>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 p-6 md:p-8 overflow-y-auto">
        <div className="max-w-7xl mx-auto space-y-8">
            
            {/* Project Status / Intro */}
            <div className="flex flex-col md:flex-row justify-between items-end gap-4 pb-4 border-b border-slate-800/50">
                <div>
                    <h2 className="text-2xl font-bold text-slate-100 mb-1">Storyboard Timeline</h2>
                    <p className="text-slate-400 text-sm">Review scenes, check code, and refine animations individually.</p>
                </div>
                <div>
                    <button 
                        onClick={() => setShowScript(true)}
                        className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 rounded-lg text-sm font-medium transition-colors"
                    >
                        <FileText className="w-4 h-4 text-slate-400" />
                        View Full Script
                    </button>
                </div>
            </div>

            {/* Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {project.scenes.map((scene) => (
                    <SceneCard 
                        key={scene.id} 
                        scene={scene} 
                        onClick={setSelectedScene} 
                    />
                ))}
                
                {/* Add New Scene Placeholder */}
                <div className="group border-2 border-dashed border-slate-800 hover:border-slate-700 rounded-xl flex flex-col items-center justify-center p-8 cursor-pointer transition-colors bg-slate-900/30 hover:bg-slate-900/50 min-h-[250px]">
                    <div className="p-4 rounded-full bg-slate-800 group-hover:bg-slate-700 transition-colors mb-4">
                        <Sparkles className="w-6 h-6 text-slate-500 group-hover:text-cyan-400" />
                    </div>
                    <span className="text-slate-500 group-hover:text-slate-300 font-medium">Add Scene</span>
                </div>
            </div>

        </div>
      </main>

      {/* Modals */}
      {selectedScene && (
        <EditorModal 
            scene={selectedScene}
            isOpen={!!selectedScene}
            onClose={() => setSelectedScene(null)}
            onUpdate={handleUpdateScene}
        />
      )}
      
      {project && (
        <ScriptModal 
            script={project.script}
            isOpen={showScript}
            onClose={() => setShowScript(false)}
        />
      )}
    </div>
  );
};

export default App;
