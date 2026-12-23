# Diorama

Type a question. A crew of eight AI agents researches it, writes it, designs it, draws it, animates it, checks it and reads it aloud. You watch them work, fix anything by hand or by asking, and save the film as an MP4.

<p align="center">
  <img src="docs/studio.gif" width="760" alt="The studio while a film is being made: the writer types the script, the art director picks a look, illustrators cut out the props, each scene is staged and reviewed, and the film is done">
</p>

<p align="center"><em>The studio at work, sped up. One room for each agent, from the first line of the script to the finished film.</em></p>

Everything runs on your own computer except the thinking and the voice, which come from [OpenRouter](https://openrouter.ai). No local models.

## Films it has made

Each film came from the one-line question above it. Each preview links to the full film with sound.

| What would happen if the Moon vanished tonight? | How does a virus sneak into a cell? | What happens if we solve the Riemann hypothesis? |
| :---: | :---: | :---: |
| <a href="docs/films/moon.mp4"><img src="docs/films/moon.gif" width="260" alt="A full Moon blinks out over a field"></a> | <a href="docs/films/cell.mp4"><img src="docs/films/cell.gif" width="260" alt="A cell swallows a virus"></a> | <a href="docs/films/riemann.mp4"><img src="docs/films/riemann.gif" width="260" alt="A jar of coins beside a chart"></a> |
| 8 scenes, 3 min 43 s, $3.82<br>largest model on every job | 3 scenes, 1 min 15 s, 67¢<br>the steady crew | 4 scenes, 1 min 46 s, 8¢<br>the thrifty crew |

![Frames from the three films](docs/frames.png)

## How it works

```mermaid
flowchart LR
  subgraph browser["Browser (React)"]
    home["Front page<br/>live preview, price estimate"]
    studio["Studio<br/>crew house, player, editor"]
    save["MP4 export<br/>WebCodecs"]
  end
  subgraph server["Node server (this computer only)"]
    api["API and live events"]
    pipeline["Pipeline<br/>runs, stops, resumes"]
    checks["Lint and stills<br/>what the critic sees"]
    files[("data/films<br/>film.json, audio")]
  end
  engine{{"engine/<br/>film = JSON<br/>frame = f(film, time)"}}
  openrouter(["OpenRouter<br/>models, web search, speech"])

  home -->|"question"| api
  api -->|"film and jobs, 10 a second"| studio
  api --> pipeline
  pipeline <-->|"streamed, key stays here"| openrouter
  pipeline --> checks
  pipeline --> files
  studio -.-> engine
  save -.-> engine
  checks -.-> engine
```

- **A film is data, not video.** It is one JSON file, and a frame depends only on the film and the time. The same drawing code runs in three places: the preview in the browser, the stills the critic looks at on the server, and the MP4 export. What you see, what gets reviewed and what you save cannot drift apart.
- **Agents are not trusted.** The five that write film data answer in strict JSON Schema, and the engine cleans and clamps their staging before it is kept. An illustrator's SVG is parsed into parts, and asked for once more if it cannot be read. If a provider rejects a schema, the request is asked again in words.
- **Every scene is checked twice.** `lint` in `engine/check.ts` measures the staging (too much at once, things on top of each other, words over a picture), then a vision model looks at rendered stills. The animator gets at most two rounds of fixes, and a fix is kept only if it breaks nothing new. When a film comes out wrong in a new way, the cure is a new check there and a new example in the instructions in `server/crew.ts`, not a patch to the film.
- **Money is part of the design.** The front page prices a film before you start, the studio shows what each agent has spent, and each job can use a different model. The same three-scene question cost 5¢ with the thrifty crew and 67¢ with the steady one. Out of credit stops the film at once and keeps the work; "Carry on" picks up from the last finished step.
- **The key stays on the server**, which only answers pages it served itself.
- **Tests cost nothing.** 32 tests run the whole pipeline against a stand-in for OpenRouter, including dropped streams, rate limits, refused schemas and an empty balance.

### One film, start to finish

```mermaid
flowchart LR
  q(["Question"]) --> r["Researcher<br/>web search"]
  r --> w["Writer<br/>script"]
  w --> d["Art director<br/>look, props"]
  d --> i["Illustrators<br/>SVG cut-outs"]
  d --> n["Narrator<br/>a clip per line"]
  i --> a
  subgraph scene["Each scene, three at a time"]
    a["Animator<br/>staging"] --> l["Lint<br/>measures it"]
    l --> c["Critic<br/>sees stills"]
    c -->|"fixes, 2 rounds at most"| a
  end
  c -->|"good"| f(["Film"])
  n -->|"sets the timing"| f
  f -.->|"your request"| e["Editor"]
  e -.-> f
```

| Agent | Job |
| --- | --- |
| Researcher | Searches the web and keeps facts with their links |
| Writer | Turns the facts into scenes and spoken lines |
| Art director | Picks the palette, the sets and the cut-outs each scene needs |
| Illustrator | Draws any cut-out the library lacks |
| Animator | Places everything and times it to the spoken lines |
| Critic | Looks at rendered stills and sends weak scenes back |
| Narrator | Reads the lines aloud; the recordings set the timing |
| Editor | Makes the changes you ask for afterwards |

The engine brings 48 cut-outs, 13 sets, 6 palettes and 7 narrators, so the agents only draw what is missing.

## Watching the crew

While a film is being made, the stage shows the studio as a house with its front taken off, one room to each agent.

![The whole studio in the middle of a film](docs/house.png)

Everything in it comes from what is really happening. A room is lit while its agent works. The writer's paper carries the words being written. A cut-out goes up on the wall when its drawing arrives, and it is the real drawing. Each scene sits in a little theatre while it is staged and reviewed, then joins the film strip. An agent held in OpenRouter's queue watches an hourglass.

The view follows whoever is busy, or press a room to stay there. Play a finished scene and the house shrinks to a window you can drag to any corner.

## The site

| Front page | Studio |
| :---: | :---: |
| <img src="docs/home.png" width="400" alt="The front page with a question typed in"> | <img src="docs/editor.png" width="400" alt="A finished film open in the studio"> |
| Your words are staged as you type, and the film is priced before you start. | Scrub, drag things on the stage, change a line, or ask for a change in words. |

## Run it

You need Node 24 or newer, an OpenRouter key, and Chrome or Edge (saving a film needs their video encoder).

```
npm install
npm run dev
```

Open http://localhost:3000. Paste the key into Settings, or put it in a file called `.env`:

```
OPENROUTER_API_KEY=sk-or-...
```

For a built copy: `npm run build`, then `npm start`. `npm test` and `npm run typecheck` check the work and cost nothing.

Press the crew's name on the front page to switch between three crews; Settings lets you pick a model and a narrator for each job. The default models are OpenRouter's `~anthropic/claude-…-latest` names, which move to the newest version by themselves.

## Where things are

TypeScript throughout, about 6,000 lines: React 19, Vite 8, Canvas 2D, and Node 24 running the server's `.ts` files directly.

- `engine/`: the film format and the renderer.
- `server/`: the agents, the OpenRouter client and the API.
- `components/`, `hooks/`, `services/`: the website. The crew's house is drawn in `components/House.ts`.
- `test/`: the tests and the stand-in for OpenRouter.
- `docs/`: the pictures and films on this page.
- `data/`: your own films and recordings. Not in git.
