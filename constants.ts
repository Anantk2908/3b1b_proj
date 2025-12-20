import { Scene, RenderStatus } from './types';

// Mock Manim code for display purposes
export const MOCK_MANIM_CODE = `from manim import *

class Scene_X(Scene):
    def construct(self):
        title = Text("The Intuition").scale(1.5)
        self.play(Write(title))
        self.wait(1)
        
        # Transform to graph
        axes = Axes(
            x_range=[-3, 3],
            y_range=[-2, 2],
            axis_config={"color": BLUE}
        )
        
        graph = axes.plot(lambda x: np.sin(x), color=WHITE)
        self.play(
            Transform(title, graph),
            Create(axes)
        )
        self.wait(2)
`;

export const PLACEHOLDER_SCENES: Scene[] = [
  {
    id: 's1',
    order: 1,
    title: 'Introduction',
    description: 'Establish the core concept of the Fourier Transform.',
    code: MOCK_MANIM_CODE,
    status: RenderStatus.COMPLETED,
    thumbnailUrl: 'https://picsum.photos/seed/math1/400/225',
    duration: 5
  },
  {
    id: 's2',
    order: 2,
    title: 'Visualizing Cycles',
    description: 'Show a rotating vector decomposing into sine waves.',
    code: MOCK_MANIM_CODE,
    status: RenderStatus.RENDERING,
    thumbnailUrl: 'https://picsum.photos/seed/math2/400/225',
    duration: 8
  },
  {
    id: 's3',
    order: 3,
    title: 'The Formula',
    description: 'Derive the integral formula visually.',
    code: '',
    status: RenderStatus.PENDING,
    duration: 0
  }
];
