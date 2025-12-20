import { Scene, RenderStatus } from '../types';
import { MOCK_MANIM_CODE } from '../constants';

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Simulates Agent 1 & 2: Taking a topic and breaking it into scenes
 */
export const generateProjectPlan = async (topic: string): Promise<{ scenes: Scene[], script: string }> => {
  await delay(2000); // Simulate LLM thinking
  
  const script = `# Script: ${topic}

**Scene 1: The Concept**
Narrator: "Welcome. Today we're exploring ${topic}. Imagine a world where abstract concepts become visible..."

**Scene 2: Formal Definition**
Narrator: "Let's define this mathematically. Consider the set X such that it maps to our target space..."

**Scene 3: Visual Proof**
Narrator: "Now, watch as we transform this shape. Notice how the area remains constant despite the deformation..."

**Scene 4: Real-world Application**
Narrator: "Engineers use this principle every day to build safer structures and more efficient algorithms..."
`;

  const scenes = [
    {
      id: crypto.randomUUID(),
      order: 1,
      title: 'The Concept',
      description: `Introduction to ${topic} with a high-level visual metaphor.`,
      code: '',
      status: RenderStatus.PENDING,
      duration: 5,
    },
    {
      id: crypto.randomUUID(),
      order: 2,
      title: 'Formal Definition',
      description: 'Defining the mathematical notation and variables involved.',
      code: '',
      status: RenderStatus.PENDING,
      duration: 10,
    },
    {
      id: crypto.randomUUID(),
      order: 3,
      title: 'Visual Proof',
      description: 'A step-by-step geometric walkthrough of why this theorem holds.',
      code: '',
      status: RenderStatus.PENDING,
      duration: 15,
    },
    {
      id: crypto.randomUUID(),
      order: 4,
      title: 'Real-world Application',
      description: 'Showing how this applies to modern engineering problems.',
      code: '',
      status: RenderStatus.PENDING,
      duration: 8,
    },
  ];

  return { scenes, script };
};

/**
 * Simulates Agent 3 & Rendering: Generating code and rendering video
 */
export const processScene = async (sceneId: string): Promise<Partial<Scene>> => {
  // Step 1: Generate Code
  await delay(1500);
  const code = MOCK_MANIM_CODE.replace('Scene_X', `Scene_${sceneId.substring(0, 4)}`);
  
  // Step 2: Render (Simulated)
  await delay(3000);
  
  return {
    code,
    status: RenderStatus.COMPLETED,
    videoUrl: 'https://picsum.photos/seed/' + sceneId + '/800/450', // Mock video (image for now)
    thumbnailUrl: 'https://picsum.photos/seed/' + sceneId + '/400/225',
  };
};

/**
 * Simulates Agent 4: Editing a scene
 */
export const regenerateScene = async (sceneId: string, prompt: string, currentCode: string): Promise<Partial<Scene>> => {
    // Simulate thinking
    await delay(1000);
    
    // Return updated code (mock)
    const newCode = currentCode + `\n# Modified based on: ${prompt}\n# Changed color to RED`;
    
    // Simulate re-render
    await delay(2000);

    return {
        code: newCode,
        status: RenderStatus.COMPLETED,
        // Force a new image to simulate change
        videoUrl: `https://picsum.photos/seed/${sceneId}${prompt.length}/800/450`,
        thumbnailUrl: `https://picsum.photos/seed/${sceneId}${prompt.length}/400/225`,
    };
}
