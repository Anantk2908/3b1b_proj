import { parseRig } from './svg.ts';
import type { Rig, SetKind } from './types.ts';

/**
 * The cut-outs every film can use for free. Same format the illustrator agent draws in: flat shapes,
 * light from the top left, a darker step on the far side, no outlines, moving parts in their own <g>.
 */
type Entry = { name: string; words: string; set?: SetKind; svg: string };

/** The shaded side of a disc. */
const dark = (cx: number, cy: number, r: number, fill: string, bulge = 1.3) => {
  const k = r * Math.SQRT1_2;
  const f = (n: number) => n.toFixed(1);
  return `<path fill="${fill}" d="M${f(cx + k)} ${f(cy - k)}A${r} ${r} 0 0 1 ${f(cx - k)} ${f(cy + k)}A${f(r * bulge)} ${f(r * bulge)} 0 0 0 ${f(cx + k)} ${f(cy - k)}Z"/>`;
};
const eyes = (x1: number, x2: number, y: number, r = 6) =>
  `<g id="eyes" data-motion="blink" data-pivot="${(x1 + x2) / 2},${y}"><circle cx="${x1}" cy="${y}" r="${r}" fill="ink"/><circle cx="${x2}" cy="${y}" r="${r}" fill="ink"/><circle cx="${x1 - r * 0.3}" cy="${y - r * 0.35}" r="${r * 0.32}" fill="paper"/><circle cx="${x2 - r * 0.3}" cy="${y - r * 0.35}" r="${r * 0.32}" fill="paper"/></g>`;

const E: Record<string, Entry> = {
  critter: {
    name: 'Little person', words: 'person people human humans man woman you we someone everyone kid child friend scientist worker crowd society population',
    svg: `<svg viewBox="0 0 120 180"><g id="legs"><rect x="38" y="140" width="14" height="38" rx="7" fill="near"/><rect x="68" y="140" width="14" height="38" rx="7" fill="near"/></g><g id="armL" data-motion="sway" data-pivot="24,86"><rect x="8" y="80" width="16" height="50" rx="8" fill="hot-1"/></g><g id="body"><rect x="20" y="14" width="80" height="138" rx="40" fill="hot"/><path fill="hot-1" d="M76 17A40 40 0 0 1 100 54V112A40 40 0 0 1 60 152A60 60 0 0 0 82 96V50A60 60 0 0 0 76 17Z"/><ellipse cx="46" cy="38" rx="12" ry="7" fill="hot+2"/></g>${eyes(47, 73, 64)}<g id="armR" data-motion="sway" data-pivot="98,86"><rect x="96" y="80" width="16" height="50" rx="8" fill="hot-1"/></g></svg>`,
  },
  earth: {
    name: 'Earth', words: 'earth world planet globe global climate gravity life country humanity', set: 'space',
    svg: `<svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="92" fill="cool" opacity="0.22"/><circle cx="100" cy="100" r="80" fill="cool"/><path fill="leaf" d="M44 62Q58 34 88 30Q104 36 96 50Q112 60 98 74Q86 78 84 92Q70 100 58 90Q42 82 44 62ZM112 104Q134 92 152 104Q164 118 148 138Q140 158 122 162Q112 146 116 130Q104 118 112 104ZM132 48Q148 50 158 66Q150 76 138 70Q126 60 132 48Z"/>${dark(100, 100, 80, 'cool-2')}<path fill="paper" opacity="0.85" d="M34 108Q48 100 62 108Q76 116 90 110Q84 122 66 120Q46 120 34 108ZM104 80Q122 72 140 82Q132 90 118 88Z"/></svg>`,
  },
  moon: {
    name: 'Moon', words: 'moon lunar tide tides eclipse month', set: 'space',
    svg: `<svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="80" fill="haze+2"/><circle cx="72" cy="70" r="17" fill="haze"/><circle cx="118" cy="104" r="12" fill="haze"/><circle cx="70" cy="122" r="9" fill="haze"/><circle cx="108" cy="50" r="8" fill="haze"/><circle cx="100" cy="146" r="11" fill="haze"/>${dark(100, 100, 80, 'haze-1')}</svg>`,
  },
  sun: {
    name: 'Sun', words: 'sun solar sunlight light day daylight summer hot heat energy fusion', set: 'sky',
    svg: `<svg viewBox="0 0 240 240"><g id="rays" data-motion="spin" data-pivot="120,120"><path fill="sun-1" d="${Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6, p = (r: number, o: number) => `${(120 + r * Math.cos(a + o)).toFixed(1)} ${(120 + r * Math.sin(a + o)).toFixed(1)}`; return `M${p(84, -0.13)}L${p(114, 0)}L${p(84, 0.13)}Z`; }).join('')}"/></g><circle cx="120" cy="120" r="76" fill="sun"/>${dark(120, 120, 76, 'sun-1')}<ellipse cx="92" cy="86" rx="20" ry="11" fill="sun+3" transform="rotate(-38 92 86)"/></svg>`,
  },
  star: {
    name: 'Star', words: 'star stars supernova constellation twinkle night bright', set: 'space',
    svg: `<svg viewBox="0 0 200 200"><g id="glow" data-motion="pulse" data-pivot="100,100"><circle cx="100" cy="100" r="86" fill="sun" opacity="0.18"/><circle cx="100" cy="100" r="62" fill="sun" opacity="0.28"/></g><path fill="sun" d="M100 18Q108 84 182 100Q108 116 100 182Q92 116 18 100Q92 84 100 18Z"/><circle cx="100" cy="100" r="20" fill="paper"/></svg>`,
  },
  saturn: {
    name: 'Ringed planet', words: 'saturn jupiter ring rings planets exoplanet neptune uranus giant', set: 'space',
    svg: `<svg viewBox="0 0 280 200"><path fill="sun-1" d="M20 132A126 34 -14 0 1 258 68L246 74A108 24 -14 0 0 38 126Z"/><circle cx="140" cy="100" r="68" fill="hot+1"/><path fill="hot" d="M76 78Q140 96 205 82V98Q140 114 73 96ZM82 134Q140 148 198 134Q190 148 178 156Q140 164 100 155Z"/>${dark(140, 100, 68, 'hot-1')}<path fill="sun" d="M20 132A126 34 -14 0 0 258 68L246 74A108 24 -14 0 1 38 126Z"/></svg>`,
  },
  rocket: {
    name: 'Rocket', words: 'rocket spaceship launch nasa spacex mars astronaut travel mission fly', set: 'space',
    svg: `<svg viewBox="0 0 160 260"><g id="flame" data-motion="flicker" data-pivot="80,196"><path fill="hot" d="M56 194Q50 232 80 258Q110 232 104 194Z"/><path fill="sun" d="M66 194Q62 220 80 238Q98 220 94 194Z"/></g><path fill="hot-1" d="M42 128Q10 150 14 200L48 182ZM118 128Q150 150 146 200L112 182Z"/><path fill="paper" d="M80 6Q126 58 118 140L108 194H52L42 140Q34 58 80 6Z"/><path fill="haze" d="M80 6Q126 58 118 140L108 194H84Q104 100 80 6Z"/><path fill="hot" d="M80 6Q100 28 110 58H50Q60 28 80 6Z"/><circle cx="80" cy="96" r="21" fill="dusk"/><circle cx="80" cy="96" r="14" fill="cool"/><circle cx="75" cy="91" r="4" fill="paper"/></svg>`,
  },
  comet: {
    name: 'Comet', words: 'comet asteroid meteor meteorite impact shooting extinction', set: 'space',
    svg: `<svg viewBox="0 0 280 160"><g id="tail" data-motion="flicker" data-pivot="70,112"><path fill="cool" opacity="0.35" d="M60 66L272 8L98 144Z"/><path fill="cool+2" opacity="0.6" d="M62 80L214 38L92 134Z"/></g><circle cx="70" cy="106" r="42" fill="haze"/>${dark(70, 106, 42, 'haze-2')}<circle cx="58" cy="94" r="8" fill="haze-2"/><circle cx="80" cy="116" r="6" fill="haze-3"/></svg>`,
  },
  blackhole: {
    name: 'Black hole', words: 'blackhole hole singularity horizon galaxy universe wormhole spacetime relativity', set: 'space',
    svg: `<svg viewBox="0 0 300 200"><g id="halo" data-motion="pulse" data-pivot="150,100"><circle cx="150" cy="100" r="86" fill="hot" opacity="0.3"/><circle cx="150" cy="100" r="74" fill="sun"/></g><circle cx="150" cy="100" r="62" fill="ink"/><path fill="hot" d="M6 100Q60 76 150 84Q240 76 294 100Q240 134 150 126Q60 134 6 100Z"/><path fill="sun" d="M28 100Q80 86 150 92Q220 86 272 100Q220 120 150 116Q80 120 28 100Z"/><path fill="paper" d="M70 100Q110 94 150 97Q190 94 230 100Q190 109 150 107Q110 109 70 100Z"/></svg>`,
  },
  cloud: {
    name: 'Cloud', words: 'cloud clouds weather sky air atmosphere wind fog', set: 'sky',
    svg: `<svg viewBox="0 0 240 130"><path fill="paper" d="M40 122A34 34 0 0 1 42 56A46 46 0 0 1 128 40A38 38 0 0 1 188 62A31 31 0 0 1 200 122Z"/><path fill="haze" d="M40 122A34 34 0 0 1 10 94Q60 110 120 100T229 88A31 31 0 0 1 200 122Z"/></svg>`,
  },
  storm: {
    name: 'Storm cloud', words: 'storm rain thunder thunderstorm hurricane lightning flood', set: 'sky',
    svg: `<svg viewBox="0 0 240 230"><g id="rain" data-motion="bob" data-pivot="120,150"><path fill="cool" d="M52 138q9 16 0 24q-9-8 0-24ZM88 162q9 16 0 24q-9-8 0-24ZM176 138q9 16 0 24q-9-8 0-24ZM200 170q9 16 0 24q-9-8 0-24Z"/></g><g id="bolt" data-motion="flicker" data-pivot="130,120"><path fill="sun" d="M136 104L104 166H128L114 222L164 148H138L154 104Z"/></g><path fill="dusk+1" d="M40 122A34 34 0 0 1 42 56A46 46 0 0 1 128 40A38 38 0 0 1 188 62A31 31 0 0 1 200 122Z"/><path fill="dusk" d="M40 122A34 34 0 0 1 10 94Q60 110 120 100T229 88A31 31 0 0 1 200 122Z"/></svg>`,
  },
  volcano: {
    name: 'Volcano', words: 'volcano volcanoes volcanic eruption erupt erupts lava magma vesuvius yellowstone', set: 'desert',
    svg: `<svg viewBox="0 0 280 260"><g id="smoke" data-motion="bob" data-pivot="140,50"><circle cx="112" cy="40" r="24" fill="near+1"/><circle cx="146" cy="24" r="22" fill="near+2"/><circle cx="172" cy="46" r="20" fill="near+1"/></g><g id="spray" data-motion="flicker" data-pivot="140,96"><path fill="hot" d="M118 96Q120 56 96 50Q134 48 138 20Q146 52 184 52Q158 62 162 96Z"/><path fill="sun" d="M128 96Q130 68 124 60Q138 62 140 46Q146 64 158 64Q150 74 152 96Z"/></g><path fill="near+1" d="M104 92Q140 104 176 92L272 256H8Z"/><path fill="near" d="M158 97L176 92L272 256H176Q194 170 158 97Z"/><path fill="hot" d="M104 92Q140 104 176 92L184 106Q176 132 168 118Q160 106 154 134Q150 176 140 160Q132 146 128 122Q120 104 114 126Q106 138 98 102Z"/></svg>`,
  },
  mountain: {
    name: 'Mountain', words: 'mountain mountains everest hill peak himalaya climb erosion', set: 'sky',
    svg: `<svg viewBox="0 0 280 200"><path fill="mid" d="M4 196L96 34Q104 24 112 34L160 104L184 74Q192 66 200 74L276 196Z"/><path fill="mid-2" d="M104 27Q108 28 112 34L160 104L184 74Q192 66 200 74L276 196H150Q150 110 104 27Z"/><path fill="paper" d="M96 34Q104 24 112 34L134 66L118 60L108 76L94 62L78 66ZM184 74Q192 66 200 74L214 97L198 92L188 102L172 90Z"/></svg>`,
  },
  tree: {
    name: 'Tree', words: 'tree trees plant plants oak leaf leaves photosynthesis nature wood jungle rainforest', set: 'forest',
    svg: `<svg viewBox="0 0 180 240"><path fill="near+1" d="M80 236Q88 180 82 130H100Q96 180 106 236Z"/><g id="crown" data-motion="sway" data-pivot="90,170"><circle cx="54" cy="116" r="42" fill="leaf-1"/><circle cx="126" cy="114" r="44" fill="leaf-1"/><circle cx="90" cy="70" r="58" fill="leaf"/><path fill="leaf-1" d="M131 29A58 58 0 0 1 90 128A74 74 0 0 0 131 29Z"/><ellipse cx="66" cy="50" rx="17" ry="10" fill="leaf+2" transform="rotate(-34 66 50)"/></g></svg>`,
  },
  pine: {
    name: 'Pine', words: 'pine forest forests woods taiga christmas wildfire', set: 'forest',
    svg: `<svg viewBox="0 0 160 240"><rect x="70" y="190" width="20" height="48" rx="4" fill="near+1"/><g id="crown" data-motion="sway" data-pivot="80,200"><path fill="leaf-2" d="M80 84L146 204Q80 222 14 204Z"/><path fill="leaf-1" d="M80 44L132 146Q80 162 28 146Z"/><path fill="leaf" d="M80 6L116 88Q80 102 44 88Z"/><path fill="leaf-2" d="M80 6L116 88Q98 96 82 96Z" opacity="0.6"/></g></svg>`,
  },
  flower: {
    name: 'Flower', words: 'flower flowers bee bees pollen pollination garden spring', set: 'sky',
    svg: `<svg viewBox="0 0 160 240"><g id="all" data-motion="sway" data-pivot="80,236"><path fill="leaf-1" d="M75 236Q82 170 76 90H86Q92 170 87 236Z"/><path fill="leaf" d="M82 180Q120 176 132 140Q92 140 82 180ZM80 206Q42 200 30 166Q70 168 80 206Z"/><path fill="hot" d="M80 74Q50 50 60 18Q80 -2 100 18Q110 50 80 74ZM80 74Q92 38 126 38Q148 56 136 82Q108 98 80 74ZM80 74Q118 80 124 112Q112 136 86 128Q64 104 80 74ZM80 74Q92 112 66 128Q38 130 34 104Q46 78 80 74ZM80 74Q44 90 24 70Q20 42 44 34Q74 44 80 74Z"/><circle cx="80" cy="76" r="20" fill="sun"/></g></svg>`,
  },
  house: {
    name: 'House', words: 'house home village rent housing family neighbourhood neighborhood', set: 'sky',
    svg: `<svg viewBox="0 0 200 190"><rect x="136" y="26" width="22" height="50" fill="near"/><rect x="28" y="84" width="144" height="104" fill="paper"/><path fill="haze" d="M112 84H172V188H112Z"/><path fill="hot" d="M100 10L192 92H8Z"/><path fill="hot-1" d="M100 10L192 92H124Z"/><rect x="52" y="124" width="34" height="64" rx="4" fill="near+1"/><circle cx="79" cy="158" r="3.5" fill="sun"/><rect x="118" y="112" width="34" height="34" rx="3" fill="sun"/><path fill="near+1" d="M133 112h4v34h-4zM118 127h34v4h-34z"/></svg>`,
  },
  door: {
    name: 'Door that opens', words: 'door doors doorway gate entrance lock locked unlock',
    svg: `<svg viewBox="0 0 170 240"><g id="frame"><path fill="mid" d="M4 240V14Q4 4 14 4H156Q166 4 166 14V240Z"/><path fill="mid-1" d="M146 4H156Q166 4 166 14V240H146Z"/><rect x="24" y="24" width="122" height="216" fill="sun+2"/><path fill="sun+1" d="M24 240L64 176H146V240Z"/></g><g id="leaf" data-motion="door" data-pivot="24,132"><rect x="24" y="24" width="122" height="216" fill="hot"/><path fill="hot-1" d="M126 24H146V240H126ZM42 46H108V112H42ZM42 134H108V214H42Z"/><path fill="hot+1" d="M42 46H108V54H50V112H42ZM42 134H108V142H50V214H42Z"/><circle cx="126" cy="130" r="9" fill="sun"/><circle cx="123" cy="127" r="3" fill="sun+3"/></g></svg>`,
  },
  tower: {
    name: 'Tower', words: 'city building buildings skyscraper tower office urban town new york company', set: 'city',
    svg: `<svg viewBox="0 0 140 280"><rect x="66" y="4" width="8" height="34" fill="near"/><rect x="30" y="34" width="80" height="246" rx="4" fill="cool-1"/><rect x="74" y="34" width="36" height="246" rx="4" fill="cool-2"/><g id="lights" data-motion="flicker" data-pivot="70,150"><path fill="sun" d="M42 52h12v14h-12zM62 52h12v14h-12zM86 78h12v14h-12zM42 104h12v14h-12zM62 104h12v14h-12zM86 130h12v14h-12zM42 156h12v14h-12zM86 182h12v14h-12zM62 208h12v14h-12zM42 234h12v14h-12zM86 234h12v14h-12z"/></g><path fill="cool-3" d="M86 52h12v14h-12zM42 78h12v14h-12zM62 78h12v14h-12zM86 104h12v14h-12zM42 130h12v14h-12zM62 130h12v14h-12zM62 156h12v14h-12zM86 156h12v14h-12zM42 182h12v14h-12zM62 182h12v14h-12zM42 208h12v14h-12zM86 208h12v14h-12zM62 234h12v14h-12z"/></svg>`,
  },
  factory: {
    name: 'Factory', words: 'factory industry pollution carbon co2 emissions coal industrial economy manufacturing', set: 'city',
    svg: `<svg viewBox="0 0 260 220"><g id="smoke" data-motion="bob" data-pivot="70,40"><circle cx="66" cy="38" r="18" fill="haze"/><circle cx="90" cy="22" r="20" fill="haze+1"/><circle cx="122" cy="34" r="16" fill="haze"/></g><path fill="hot-1" d="M46 60H82L88 216H40ZM102 80H132L138 216H96Z"/><path fill="paper" d="M44.600 78H83L84 94H44ZM101 96H133L134 110H100Z"/><path fill="near+1" d="M16 142L70 112V142L124 112V142L178 112V142L244 112V216H16Z"/><path fill="sun" d="M36 162h26v22h-26zM84 162h26v22h-26zM132 162h26v22h-26zM184 162h36v54h-36z"/></svg>`,
  },
  windmill: {
    name: 'Wind turbine', words: 'windmill turbine renewable electricity power grid', set: 'sky',
    svg: `<svg viewBox="0 0 200 280"><path fill="paper" d="M94 90H106L114 278H86Z"/><path fill="haze" d="M101 90H106L114 278H102Z"/><g id="blades" data-motion="spin" data-pivot="100,88"><path fill="paper" d="M96 84L100 4Q112 40 106 84ZM104 86L172 130Q134 122 98 94ZM98 94L30 130Q56 98 96 84Z"/></g><circle cx="100" cy="88" r="10" fill="hot"/></svg>`,
  },
  car: {
    name: 'Car', words: 'car cars traffic driving drive road electric tesla vehicle speed', set: 'city',
    svg: `<svg viewBox="0 0 260 130"><path fill="hot" d="M14 98Q8 66 40 62L64 58Q82 22 122 20H158Q188 22 206 58Q250 62 248 98Z"/><path fill="hot-1" d="M12 80H249Q250 90 248 98H14Q12 90 12 80Z"/><path fill="cool+2" d="M80 58Q94 32 122 32H128V58ZM138 32H158Q178 34 190 58H138Z"/><circle cx="240" cy="74" r="6" fill="sun"/><g id="w1" data-motion="spin" data-pivot="66,98"><circle cx="66" cy="98" r="25" fill="ink"/><circle cx="66" cy="98" r="11" fill="haze"/><rect x="63" y="80" width="6" height="36" fill="haze"/></g><g id="w2" data-motion="spin" data-pivot="194,98"><circle cx="194" cy="98" r="25" fill="ink"/><circle cx="194" cy="98" r="11" fill="haze"/><rect x="191" y="80" width="6" height="36" fill="haze"/></g></svg>`,
  },
  boat: {
    name: 'Boat', words: 'boat ship sail ships shipping titanic pirate voyage trade', set: 'ocean',
    svg: `<svg viewBox="0 0 240 220"><g id="all" data-motion="sway" data-pivot="120,200"><rect x="114" y="14" width="8" height="140" fill="near+1"/><path fill="paper" d="M126 20Q196 70 200 138H126Z"/><path fill="haze" d="M126 100Q170 106 199 128L200 138H126Z"/><path fill="hot" d="M108 34Q62 84 54 138H108Z"/><path fill="near+1" d="M20 152H222Q214 202 176 212H70Q30 202 20 152Z"/><path fill="near" d="M128 152H222Q214 202 176 212H110Q134 186 128 152Z"/><path fill="sun" d="M22 160H221L219 170H25Z"/></g></svg>`,
  },
  whale: {
    name: 'Whale', words: 'whale whales ocean sea marine deep blue mammal', set: 'ocean',
    svg: `<svg viewBox="0 0 320 180"><g id="tail" data-motion="flap" data-pivot="250,92"><path fill="cool-2" d="M236 74Q276 72 286 34Q300 30 316 40Q308 78 282 92Q306 108 312 140Q296 148 282 142Q272 110 236 112Z"/></g><path fill="cool-1" d="M8 104Q10 34 104 28Q196 26 258 76V112Q214 162 116 164Q14 164 8 104Z"/><path fill="cool+2" d="M10 114Q80 134 180 128Q150 162 104 164Q20 162 10 114Z"/><path fill="cool" d="M34 132q40 8 90 4l-6 6q-44 4-78-2zM50 146q36 6 66 2l-8 6q-30 2-50-3z"/><g id="fin" data-motion="flap" data-pivot="130,130"><path fill="cool-2" d="M120 126Q160 128 170 172Q132 172 112 144Z"/></g><g id="eye" data-motion="blink" data-pivot="58,98"><circle cx="58" cy="98" r="7" fill="ink"/><circle cx="56" cy="95" r="2.400" fill="paper"/></g></svg>`,
  },
  fish: {
    name: 'Fish', words: 'fish fishes fishing shark coral swim aquatic', set: 'ocean',
    svg: `<svg viewBox="0 0 220 140"><g id="tail" data-motion="flap" data-pivot="160,70"><path fill="hot-1" d="M150 70L212 26Q200 70 212 114Z"/></g><path fill="hot-1" d="M76 26Q104 -6 134 34ZM84 116Q104 138 122 110Z"/><path fill="hot" d="M10 74Q50 14 110 22Q150 32 170 70Q150 108 110 118Q50 124 10 74Z"/><path fill="hot+2" d="M12 78Q60 104 154 90Q138 112 110 118Q50 124 12 78Z"/><path fill="paper" d="M78 24Q92 70 80 119Q90 121 100 120Q112 70 98 21Q88 21 78 24Z"/><g id="eye" data-motion="blink" data-pivot="48,64"><circle cx="48" cy="64" r="8" fill="ink"/><circle cx="45" cy="61" r="2.800" fill="paper"/></g></svg>`,
  },
  jelly: {
    name: 'Jellyfish', words: 'jellyfish jelly immortal tentacle plankton squid octopus alien aliens', set: 'ocean',
    svg: `<svg viewBox="0 0 180 240"><g id="arms" data-motion="flap" data-pivot="90,96"><path stroke="hot+1" stroke-width="9" fill="none" d="M44 96Q30 140 48 176T42 232M74 98Q62 146 78 184T72 236M106 98Q118 146 102 184T108 236M136 96Q150 140 132 176T138 232"/></g><g id="bell" data-motion="pulse" data-pivot="90,70"><path fill="hot" d="M14 98Q14 10 90 10Q166 10 166 98Q148 110 128 98Q110 112 90 98Q70 112 52 98Q32 110 14 98Z"/><path fill="hot-1" d="M118 15Q166 28 166 98Q148 110 128 98Q150 60 118 15Z"/><ellipse cx="56" cy="44" rx="20" ry="11" fill="hot+3" transform="rotate(-36 56 44)"/></g>${eyes(74, 106, 72, 5)}</svg>`,
  },
  iceberg: {
    name: 'Iceberg', words: 'ice iceberg glacier glaciers arctic antarctica antarctic cold frozen freeze snow winter melting polar', set: 'ice',
    svg: `<svg viewBox="0 0 260 240"><path fill="paper" d="M52 100L88 34L118 52L150 8L206 100Z"/><path fill="haze+1" d="M150 8L206 100H138Z"/><path fill="cool" opacity="0.8" d="M20 104H240L204 178L150 232L84 206L40 158Z"/><path fill="cool-1" opacity="0.8" d="M150 104H240L204 178L150 232Z"/></svg>`,
  },
  dino: {
    name: 'Dinosaur', words: 'dinosaur dinosaurs trex jurassic fossil fossils reptile evolution prehistoric', set: 'forest',
    svg: `<svg viewBox="0 0 300 240"><g id="tail" data-motion="sway" data-pivot="96,150"><path fill="leaf-1" d="M120 124Q60 116 6 60Q18 158 118 184Z"/></g><path fill="leaf-2" d="M126 170h30l-4 66h-30ZM176 168h28l4 68h-32Z"/><path fill="leaf" d="M96 156Q104 100 166 104Q184 98 190 60Q194 14 240 14Q292 16 292 50Q290 72 246 74Q240 88 240 118Q236 184 166 192Q104 194 96 156Z"/><path fill="leaf+2" d="M124 184Q190 172 232 148Q214 188 166 192Q142 193 124 184Z"/><path fill="leaf-2" d="M146 105l12-18l12 17zM174 100l8-22l12 12zM190 66l-8-18l18-4z"/><path fill="leaf-1" d="M226 122q22 2 28 20l-10 2q-8-10-22-10z"/><g id="eye" data-motion="blink" data-pivot="240,38"><circle cx="240" cy="38" r="7" fill="ink"/><circle cx="237" cy="35" r="2.400" fill="paper"/></g></svg>`,
  },
  cat: {
    name: 'Cat', words: 'cat cats kitten pet pets schrodinger quantum animal animals dog dogs', set: 'room',
    svg: `<svg viewBox="0 0 180 210"><g id="tail" data-motion="sway" data-pivot="136,186"><path stroke="sun-2" stroke-width="16" fill="none" d="M130 190Q176 186 164 130"/></g><path fill="sun-1" d="M42 206Q34 128 90 122Q146 128 138 206Z"/><path fill="sun-2" d="M104 124Q146 134 138 206H104Q122 166 104 124Z"/><path fill="sun-1" d="M34 28L64 46H116L146 28Q156 118 90 126Q24 118 34 28Z"/><path fill="sun-2" d="M116 46L146 28Q156 118 90 126Q134 96 116 46Z"/><path fill="hot+1" d="M84 90h12l-6 8z"/>${eyes(68, 112, 78, 7)}</svg>`,
  },
  ant: {
    name: 'Ant', words: 'ant ants insect insects bug bugs colony spider mosquito beetle', set: 'underground',
    svg: `<svg viewBox="0 0 240 140"><g id="legs" data-motion="flap" data-pivot="118,80"><path stroke="near" stroke-width="7" fill="none" d="M98 84L78 104L70 134M118 88V134M138 84L158 104L166 134"/></g><path stroke="near" stroke-width="5" fill="none" d="M44 44Q30 18 12 16M56 40Q52 14 38 6"/><ellipse cx="182" cy="66" rx="48" ry="34" fill="hot-2"/><path fill="hot-3" d="M206 38Q242 60 216 92Q196 104 170 98Q216 86 206 38Z"/><ellipse cx="118" cy="76" rx="28" ry="19" fill="hot-1"/><circle cx="60" cy="66" r="31" fill="hot-2"/>${eyes(46, 66, 62, 5)}</svg>`,
  },
  cell: {
    name: 'Cell', words: 'cell cells biology body mitochondria membrane cancer stem tissue immune immunity', set: 'cells',
    svg: `<svg viewBox="0 0 220 220"><g id="wall" data-motion="pulse" data-pivot="110,110"><path fill="cool" opacity="0.45" d="M110 8Q176 6 200 62Q224 118 188 172Q148 222 88 208Q22 194 12 128Q4 60 50 26Q78 8 110 8Z"/><path fill="cool+1" opacity="0.8" d="M110 24Q168 22 186 70Q204 120 172 162Q140 204 90 192Q36 180 28 126Q22 70 60 40Q84 24 110 24Z"/></g><circle cx="116" cy="104" r="42" fill="hot"/>${dark(116, 104, 42, 'hot-1')}<circle cx="104" cy="94" r="13" fill="hot-2"/><path fill="sun" d="M50 138q16-14 30 0q8 16-8 22q-22 2-22-22zM150 158q14-10 24 2q2 14-12 16q-14-2-12-18z"/><path fill="leaf" d="M58 74q12-12 22-2q2 12-10 14q-12-2-12-12z"/></svg>`,
  },
  virus: {
    name: 'Virus', words: 'virus viruses covid flu infection disease pandemic sick vaccine illness', set: 'cells',
    svg: `<svg viewBox="0 0 220 220"><g id="spikes" data-motion="spin" data-pivot="110,110">${Array.from({ length: 10 }, (_, i) => `<g transform="rotate(${i * 36} 110 110)"><rect x="105" y="16" width="10" height="36" fill="leaf-2"/><circle cx="110" cy="16" r="12" fill="hot"/></g>`).join('')}</g><circle cx="110" cy="110" r="66" fill="leaf"/>${dark(110, 110, 66, 'leaf-1')}<circle cx="82" cy="84" r="11" fill="leaf-1"/><circle cx="120" cy="142" r="8" fill="leaf-2"/><path fill="ink" d="M74 96l28 10l-4 6l-28-8zM146 96l-28 10l4 6l28-8z"/><circle cx="90" cy="114" r="6" fill="ink"/><circle cx="130" cy="114" r="6" fill="ink"/></svg>`,
  },
  bacteria: {
    name: 'Bacteria', words: 'bacteria bacterium microbe microbes germ germs antibiotic antibiotics gut ecoli', set: 'cells',
    svg: `<svg viewBox="0 0 260 140"><g id="tail" data-motion="flap" data-pivot="196,70"><path stroke="sun-2" stroke-width="6" fill="none" d="M196 60Q220 30 252 44M200 76Q226 70 254 84M192 90Q214 116 246 118"/></g><rect x="14" y="22" width="190" height="98" rx="49" fill="sun-1"/><path fill="sun-2" d="M150 22H155A49 49 0 0 1 155 120H60Q160 112 150 22Z"/><path fill="sun+1" d="M52 40q30-8 70 0q-30 10-70 0z"/><circle cx="120" cy="88" r="7" fill="sun-3"/><circle cx="146" cy="64" r="5" fill="sun-3"/>${eyes(52, 84, 72, 7)}</svg>`,
  },
  dna: {
    name: 'DNA', words: 'dna gene genes genetic genetics crispr genome inherit mutation aging ageing', set: 'cells',
    svg: `<svg viewBox="0 0 140 280"><path stroke="paper" stroke-width="7" fill="none" d="M42 22H98M30 44H110M42 66H98M42 114H98M30 138H110M42 162H98M42 210H98M30 234H110M42 256H98"/><path stroke="hot" stroke-width="15" fill="none" d="M24 6Q24 58 70 90T116 186Q112 232 70 274"/><path stroke="cool" stroke-width="15" fill="none" d="M116 6Q116 58 70 90T24 186Q28 232 70 274"/></svg>`,
  },
  brain: {
    name: 'Brain', words: 'brain brains mind think thinking neuron neurons memory sleep dream dreams consciousness psychology lonely loneliness feel', set: 'plain',
    svg: `<svg viewBox="0 0 240 200"><g id="all" data-motion="pulse" data-pivot="120,100"><path fill="hot+2" d="M120 26Q92 4 66 26Q32 24 30 58Q4 76 18 108Q14 144 48 152Q66 184 104 168L120 160Z"/><path fill="hot+1" d="M120 26Q148 4 174 26Q208 24 210 58Q236 76 222 108Q226 144 192 152Q174 184 136 168L120 160Z"/><path fill="hot-1" d="M112 166h22q4 20 10 30h-24z"/><path stroke="hot" stroke-width="7" fill="none" d="M66 28Q62 52 82 58M30 62Q52 60 58 84M22 110Q46 96 66 112M50 150Q58 128 84 134M94 44Q110 62 94 82Q82 98 100 112M174 28Q178 52 158 58M210 62Q188 60 182 84M218 110Q194 96 174 112M190 150Q182 128 156 134M146 44Q130 62 146 82Q158 98 140 112"/></g></svg>`,
  },
  heart: {
    name: 'Heart', words: 'heart love blood emotion health heartbeat happiness', set: 'cells',
    svg: `<svg viewBox="0 0 200 190"><g id="all" data-motion="pulse" data-pivot="100,100"><path fill="hot" d="M100 182Q10 118 12 62Q18 14 60 14Q88 16 100 44Q112 16 140 14Q182 14 188 62Q190 118 100 182Z"/><path fill="hot-1" d="M156 17Q184 26 188 62Q190 118 100 182Q176 96 156 17Z"/><ellipse cx="50" cy="48" rx="17" ry="10" fill="hot+3" transform="rotate(-40 50 48)"/></g></svg>`,
  },
  atom: {
    name: 'Atom', words: 'atom atoms atomic nuclear physics chemistry molecule electron proton particle uranium reactor bomb', set: 'plain',
    svg: `<svg viewBox="0 0 240 240"><g id="orbits" data-motion="spin" data-pivot="120,120"><path fill="none" stroke="cool" stroke-width="7" d="M12 120A108 40 0 1 0 228 120A108 40 0 1 0 12 120Z"/><path fill="none" stroke="cool" stroke-width="7" d="M12 120A108 40 0 1 0 228 120A108 40 0 1 0 12 120Z" transform="rotate(60 120 120)"/><path fill="none" stroke="cool" stroke-width="7" d="M12 120A108 40 0 1 0 228 120A108 40 0 1 0 12 120Z" transform="rotate(120 120 120)"/><circle cx="228" cy="120" r="12" fill="sun"/><circle cx="66" cy="26" r="12" fill="sun"/><circle cx="66" cy="214" r="12" fill="sun"/></g><circle cx="110" cy="108" r="17" fill="hot"/><circle cx="133" cy="112" r="17" fill="paper"/><circle cx="118" cy="131" r="17" fill="hot-1"/></svg>`,
  },
  robot: {
    name: 'Robot', words: 'robot robots ai machine machines artificial intelligence computer computers algorithm chatgpt technology internet', set: 'room',
    svg: `<svg viewBox="0 0 180 230"><g id="ant" data-motion="sway" data-pivot="90,44"><rect x="86" y="14" width="8" height="32" fill="haze-1"/><circle cx="90" cy="14" r="10" fill="hot"/></g><rect x="30" y="42" width="120" height="86" rx="22" fill="haze"/><path fill="haze-1" d="M112 42H128A22 22 0 0 1 150 64V106A22 22 0 0 1 128 128H96Q130 100 112 42Z"/><rect x="44" y="58" width="92" height="50" rx="14" fill="ink"/><g id="eyes" data-motion="blink" data-pivot="90,84"><circle cx="70" cy="84" r="9" fill="cool+1"/><circle cx="110" cy="84" r="9" fill="cool+1"/></g><rect x="44" y="136" width="92" height="66" rx="16" fill="haze"/><circle cx="90" cy="168" r="12" fill="sun"/><g id="armL" data-motion="sway" data-pivot="38,144"><rect x="18" y="138" width="18" height="54" rx="9" fill="haze-1"/></g><g id="armR" data-motion="sway" data-pivot="146,144"><rect x="144" y="138" width="18" height="54" rx="9" fill="haze-1"/></g><rect x="58" y="202" width="20" height="26" rx="6" fill="haze-2"/><rect x="102" y="202" width="20" height="26" rx="6" fill="haze-2"/></svg>`,
  },
  gear: {
    name: 'Gear', words: 'gear gears engine mechanism work works engineering system clockwork invention', set: 'plain',
    svg: `<svg viewBox="0 0 200 200"><g id="all" data-motion="spin" data-pivot="100,100">${Array.from({ length: 8 }, (_, i) => `<rect x="84" y="8" width="32" height="40" rx="6" fill="sun-1" transform="rotate(${i * 45} 100 100)"/>`).join('')}<path fill="sun" fill-rule="evenodd" d="M100 30A70 70 0 1 0 100 170A70 70 0 1 0 100 30ZM100 72A28 28 0 1 1 100 128A28 28 0 1 1 100 72Z"/></g></svg>`,
  },
  bulb: {
    name: 'Light bulb', words: 'idea ideas bulb invent creativity genius knowledge learn learning edison', set: 'plain',
    svg: `<svg viewBox="0 0 180 250"><g id="glow" data-motion="pulse" data-pivot="90,90"><circle cx="90" cy="90" r="88" fill="sun" opacity="0.25"/></g><path fill="sun" d="M90 20A68 68 0 0 1 128 144Q118 156 118 176H62Q62 156 52 144A68 68 0 0 1 90 20Z"/><path fill="sun-1" d="M116 26A68 68 0 0 1 128 144Q118 156 118 176H92Q150 110 116 26Z"/><path stroke="paper" stroke-width="6" fill="none" d="M78 174L70 110L90 122L110 110L102 174"/><path fill="haze-1" d="M62 182h56v12h-56zM64 200h52v12h-52zM72 218h36q-4 16-18 16t-18-16z"/></svg>`,
  },
  clock: {
    name: 'Clock', words: 'time clock hour minute second century year years age history past future forever eternity old', set: 'plain',
    svg: `<svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="90" fill="hot"/>${dark(100, 100, 90, 'hot-1')}<circle cx="100" cy="100" r="72" fill="paper"/><path fill="ink" d="M97 36h6v14h-6zM97 150h6v14h-6zM36 97h14v6h-14zM150 97h14v6h-14z"/><g id="hour" data-motion="sway" data-pivot="100,100"><rect x="96" y="62" width="8" height="42" rx="4" fill="ink"/></g><g id="min" data-motion="spin" data-pivot="100,100"><rect x="97" y="44" width="6" height="60" rx="3" fill="hot"/></g><circle cx="100" cy="100" r="8" fill="ink"/></svg>`,
  },
  coin: {
    name: 'Coin', words: 'money coin coins inflation dollar dollars rich price economy bank economics wealth poverty tax billion billionaire', set: 'plain',
    svg: `<svg viewBox="0 0 200 200"><ellipse cx="112" cy="104" rx="78" ry="84" fill="sun-2"/><circle cx="94" cy="100" r="84" fill="sun"/><circle cx="94" cy="100" r="66" fill="sun-1"/><circle cx="98" cy="103" r="62" fill="sun"/><path fill="sun-2" d="M88 52h14v12q22 4 26 22h-16q-4-9-16-9q-14 0-14 9q0 8 18 11q30 5 30 28q0 20-28 24v12h-14v-12q-26-4-30-26h16q4 12 20 12q18 0 18-10q0-9-18-12q-30-5-30-28q0-18 28-22z"/></svg>`,
  },
  book: {
    name: 'Book', words: 'book books read reading school study math maths language library story write writing philosophy', set: 'room',
    svg: `<svg viewBox="0 0 260 170"><path fill="hot-1" d="M10 24H126V160H10ZM134 24H250V160H134Z"/><path fill="paper" d="M20 14Q80 6 128 28V152Q80 132 20 142Z"/><path fill="haze+1" d="M240 14Q180 6 132 28V152Q180 132 240 142Z"/><path stroke="haze" stroke-width="6" fill="none" d="M38 40Q74 36 110 48M38 62Q74 58 110 70M38 84Q74 80 96 86"/><path stroke="haze-1" stroke-width="6" fill="none" d="M222 40Q186 36 150 48M222 62Q186 58 150 70M222 84Q186 80 164 86"/></svg>`,
  },
  flask: {
    name: 'Flask', words: 'science chemical chemicals experiment lab laboratory reaction medicine drug drugs acid poison', set: 'room',
    svg: `<svg viewBox="0 0 180 230"><path fill="haze" opacity="0.6" d="M64 20H116V88L168 194Q174 220 148 222H32Q6 220 12 194L64 88Z"/><path fill="leaf" d="M44 132H137L168 194Q174 220 148 222H32Q6 220 12 194Z"/><path fill="leaf-1" d="M112 132H137L168 194Q174 220 148 222H96Q144 200 112 132Z"/><g id="bub" data-motion="bob" data-pivot="90,170"><circle cx="66" cy="180" r="11" fill="leaf+2"/><circle cx="102" cy="160" r="8" fill="leaf+2"/><circle cx="84" cy="112" r="7" fill="leaf+1"/></g><rect x="54" y="10" width="72" height="16" rx="8" fill="haze+2"/></svg>`,
  },
  telescope: {
    name: 'Telescope', words: 'telescope astronomy hubble webb galileo observe discover', set: 'space',
    svg: `<svg viewBox="0 0 260 240"><path fill="near+1" d="M122 130L70 236H86L132 150L178 236H194L142 130Z"/><g id="tube" data-motion="sway" data-pivot="132,120"><g transform="rotate(-28 132 120)"><rect x="26" y="96" width="70" height="42" rx="6" fill="sun-1"/><rect x="88" y="88" width="126" height="58" rx="8" fill="hot"/><rect x="88" y="118" width="126" height="28" rx="8" fill="hot-1"/><rect x="206" y="80" width="26" height="74" rx="8" fill="sun"/></g></g><circle cx="132" cy="126" r="13" fill="ink"/></svg>`,
  },
  drop: {
    name: 'Water drop', words: 'water drop droplet drink thirst river rivers lake wet', set: 'ocean',
    svg: `<svg viewBox="0 0 160 220"><path fill="cool" d="M80 10Q148 98 148 146A68 68 0 0 1 12 146Q12 98 80 10Z"/><path fill="cool-1" d="M104 44Q148 108 148 146A68 68 0 0 1 80 214Q138 156 104 44Z"/><ellipse cx="46" cy="140" rx="10" ry="24" fill="cool+3" transform="rotate(16 46 140)"/></svg>`,
  },
  fire: {
    name: 'Fire', words: 'fire flame burn burning warming hell burnout', set: 'forest',
    svg: `<svg viewBox="0 0 180 230"><g id="outer" data-motion="flicker" data-pivot="90,220"><path fill="hot" d="M90 4Q98 52 140 86Q176 126 160 176Q142 222 90 224Q38 222 20 176Q8 128 48 98Q46 122 62 130Q62 60 90 4Z"/></g><g id="inner" data-motion="flicker" data-pivot="90,220"><path fill="sun" d="M94 96Q100 126 122 146Q138 176 122 200Q110 216 90 216Q62 214 54 192Q50 164 72 150Q74 164 82 168Q80 126 94 96Z"/></g></svg>`,
  },
  magnet: {
    name: 'Magnet', words: 'magnet magnets magnetic magnetism electromagnetic field compass', set: 'plain',
    svg: `<svg viewBox="0 0 200 210"><path fill="hot" d="M20 60V108A80 80 0 0 0 180 108V60H128V108A28 28 0 0 1 72 108V60Z"/><path fill="hot-1" d="M150 60H180V108A80 80 0 0 1 100 188Q158 160 150 60Z"/><path fill="paper" d="M20 26H72V62H20ZM128 26H180V62H128Z"/><path fill="haze" d="M154 26H180V62H154Z"/></svg>`,
  },
};

const parsed = new Map<string, Rig>();
export function libraryRig(id: string): Rig | undefined {
  const hit = parsed.get(id);
  if (hit) return hit;
  const e = E[id];
  if (!e) return undefined;
  const rig = parseRig(e.svg, id, e.name);
  if (rig) parsed.set(id, rig);
  return rig ?? undefined;
}
export const LIBRARY = Object.keys(E);
export const libraryName = (id: string) => E[id]?.name;
export const librarySvg = (id: string) => E[id]?.svg;

const index = new Map<string, string>();
for (const [id, e] of Object.entries(E)) for (const w of [id, ...e.words.split(' ')]) if (!index.has(w)) index.set(w, id);

const FILLER = new Set(
  'a an the and or but of in on at to for from with without by as is are was were be been being am do does did done has have had can could will would should may might must not no yes it its this that these those there here why how what when where who which whose if then than so such very really just only also about into over under between through during before after again more most some any all every each both few many much other own same too up down out off happen happens happened make makes made actually suddenly stop stopped start get gets got one two three i me my your our their his her they them he she us let lets explain explained video film tell show us like need work inside ever never still would near beside behind above below across around toward towards against along among away back between beyond upon within without because while until since cause causes caused turn turns become becomes becoming come comes came goes going went gone else even maybe perhaps called call calls thing things someone something anything everything nothing lot lots kind sort way ways used using uses keep keeps kept put puts take takes took give gives gave want wants know knows think thinks look looks seem seems feel feels exist exists really exactly simply'
    .split(' '),
);

export type Match = { word: string; at: number; rig?: string; set?: SetKind };

const SET_WORDS: [SetKind, RegExp][] = [
  ['night', /^(night|nights|nighttime|midnight|bedtime)$/],
  ['space', /^(space|cosmos|cosmic|universe|galaxy|galaxies|orbit)$/],
  ['underground', /^(underground|cave|caves|soil|mine|mining|dig|core|mantle|buried)$/],
  ['shore', /^(beach|beaches|shore|coast|coastline|seaside|tide|tides|surf)$/],
  ['ocean', /^(underwater|ocean|oceans|sea|seas|seabed)$/],
  ['desert', /^(desert|mars|sand|sahara|drought)$/],
  ['city', /^(city|cities|street|streets)$/],
  ['forest', /^(forest|jungle|woods)$/],
  ['ice', /^(arctic|antarctica|polar)$/],
];

/** Reads a half-typed question and says which cut-outs belong on stage. Runs on every keystroke, so no network. */
export function readTopic(text: string): Match[] {
  const out: Match[] = [];
  for (const m of text.toLowerCase().matchAll(/[a-z0-9]+(?:'[a-z]+)?/g)) {
    const word = m[0].replace(/'s$/, '');
    const stem = [word, word.replace(/s$/, ''), word.replace(/es$/, ''), word.replace(/ies$/, 'y'), word.replace(/ing$/, '')];
    const rig = stem.map((w) => index.get(w)).find(Boolean);
    const set = SET_WORDS.find(([, re]) => re.test(word))?.[0];
    if (rig) out.push({ word, at: m.index, rig, set: set ?? E[rig].set });
    else if (set) out.push({ word, at: m.index, set });
    else if (word.length > 3 && !FILLER.has(word)) out.push({ word, at: m.index });
  }
  return out;
}
