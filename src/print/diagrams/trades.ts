import type { Diagram, Label, Pen } from './pen';

const base = { subject: 'ITI trades' as const };
const center = (text: string, x: number, y: number, size = 18): Label => ({ text, x, y, center: true, size });

/* Circuit symbols, drawn along a horizontal wire with their middle at (0, 0). */
const symbol = {
  cell: (p: Pen) => { p.path('M-34,0 H-5 M5,0 H34 M-5,-17 V17', { w: 2.4 }); p.path('M5,-8 V8', { w: 5 }); },
  battery: (p: Pen) => { p.path('M-34,0 H-14 M14,0 H34 M-14,-17 V17 M4,-17 V17', { w: 2.4 }); p.path('M-5,-8 V8 M14,-8 V8', { w: 5 }); },
  resistor: (p: Pen) => { p.path('M-34,0 H-20 M20,0 H34'); p.rect(-20, -8, 40, 16, 0, { fill: 'white' }); },
  lamp: (p: Pen) => { p.path('M-34,0 H-14 M14,0 H34'); p.circle(0, 0, 14, { fill: 'white' }); p.path('M-10,-10 L10,10 M10,-10 L-10,10', { w: 2 }); },
  open: (p: Pen) => { p.path('M-34,0 H-16 M16,0 H34 M-16,0 L14,-15', { w: 2.4 }); p.dots([[-16, 0], [16, 0]], 3.4); },
  closed: (p: Pen) => { p.path('M-34,0 H34'); p.dots([[-16, 0], [16, 0]], 3.4); },
  fuse: (p: Pen) => { p.path('M-34,0 H34'); p.rect(-18, -7, 36, 14); },
  capacitor: (p: Pen) => { p.path('M-34,0 H-5 M5,0 H34'); p.path('M-5,-15 V15 M5,-15 V15', { w: 3 }); },
  coil: (p: Pen) => p.path('M-34,0 H-24 a6,8 0 0 1 12,0 a6,8 0 0 1 12,0 a6,8 0 0 1 12,0 a6,8 0 0 1 12,0 H34'),
  diode: (p: Pen) => { p.path('M-34,0 H34'); p.path('M-10,-12 L10,0 L-10,12 Z', { fill: 'black' }); p.path('M10,-12 V12', { w: 3 }); },
  earth: (p: Pen) => p.path('M0,-18 V2 M-16,2 H16 M-10,9 H10 M-4,16 H4', { w: 2.6 }),
  meter: (letter: string) => (p: Pen) => { p.path('M-34,0 H-15 M15,0 H34'); p.circle(0, 0, 15, { fill: 'white' }); p.text(letter, 0, 7, { size: 19, bold: true }); },
};
const put = (p: Pen, draw: (p: Pen) => void, x: number, y: number, turn = 0) => p.at(x, y, turn, () => draw(p));
const SYMBOLS: [string, (p: Pen) => void][] = [
  ['Cell', symbol.cell], ['Battery', symbol.battery], ['Resistor', symbol.resistor], ['Lamp', symbol.lamp], ['Open switch', symbol.open], ['Closed switch', symbol.closed],
  ['Fuse', symbol.fuse], ['Capacitor', symbol.capacitor], ['Coil', symbol.coil], ['Diode', symbol.diode], ['Ammeter', symbol.meter('A')], ['Voltmeter', symbol.meter('V')], ['Earth', symbol.earth],
];

const electrical: Diagram[] = [
  {
    ...base, id: 'circuit-symbols', name: 'Circuit symbols', topic: 'Electrician', tags: 'electrical electronics resistor switch fuse', height: 352,
    draw(p) { SYMBOLS.forEach(([, draw], i) => put(p, draw, 60 + (i % 3) * 120, 28 + Math.floor(i / 3) * 70)); },
    labels: SYMBOLS.map(([text], i) => center(text, 60 + (i % 3) * 120, 66 + Math.floor(i / 3) * 70)),
  },
  {
    ...base, id: 'simple-circuit', name: 'Simple circuit', topic: 'Electrician', tags: 'ohms law current voltage ammeter', height: 256,
    draw(p) {
      p.path('M146,40 H64 V81 M64,149 V190 H146 M214,190 H296 V130 M296,100 V40 H214', { w: 2.4 });
      put(p, symbol.battery, 180, 40); put(p, symbol.open, 64, 115, 90); put(p, symbol.lamp, 180, 190);
      p.circle(296, 115, 15, { fill: 'white' }); p.text('A', 296, 122, { size: 19, bold: true });
      p.arrow([[106, 32], [78, 32]], { w: 2 });
      p.text('+', 154, 26, { size: 22, bold: true }); p.text('–', 206, 26, { size: 22, bold: true });
    },
    labels: [center('Battery', 180, 78), { text: 'Switch', x: 92, y: 121 }, center('Lamp', 180, 164), { text: 'Ammeter', x: 202, y: 121 }, center('Current', 84, 20, 17), center('V = I × R', 180, 244, 23)],
  },
  {
    ...base, id: 'series-circuit', name: 'Series circuit', topic: 'Electrician', tags: 'resistors total resistance', height: 214,
    draw(p) {
      p.path('M40,46 H320 V150 H214 M146,150 H40 V46', { w: 2.4 });
      for (const [i, x] of [100, 180, 260].entries()) { p.rect(x - 24, 36, 48, 20, 0, { fill: 'white' }); p.text(`R${i + 1}`, x, 28, { size: 19, bold: true }); }
      put(p, symbol.battery, 180, 150);
      p.arrow([[40, 116], [40, 88]], { w: 2.4 });
    },
    labels: [{ text: 'Same current\nin every part', x: 58, y: 96 }, center('Battery', 262, 140), center('R = R1 + R2 + R3', 180, 204, 23)],
  },
  {
    ...base, id: 'parallel-circuit', name: 'Parallel circuit', topic: 'Electrician', tags: 'resistors total resistance branch', height: 262,
    draw(p) {
      p.path('M60,34 H226 V178 H214 M146,178 H60 V34 M60,82 H226 M60,130 H226', { w: 2.6 });
      for (const [i, y] of [34, 82, 130].entries()) { p.rect(120, y - 10, 48, 20, 0, { fill: 'white' }); p.text(`R${i + 1}`, 144, y - 14, { size: 18, bold: true }); }
      p.dots([[60, 82], [60, 130], [226, 82], [226, 130]], 4);
      put(p, symbol.battery, 180, 178);
    },
    labels: [{ text: 'Branch', x: 262, y: 44, to: [200, 34] }, { text: 'Junction', x: 262, y: 88, to: [231, 82] }, { text: 'Same voltage\nacross each', x: 250, y: 132 }, center('Battery', 180, 214), center('1/R = 1/R1 + 1/R2 + 1/R3', 180, 252, 22)],
  },
  {
    ...base, id: 'lamp-switch', name: 'One switch, one lamp', topic: 'Electrician', tags: 'house wiring phase neutral one way switch fuse', height: 232,
    draw(p) {
      p.path('M44,46 H72 M140,46 H176 M244,46 H300 V88 M300,142 V190 H44', { w: 2.8 });
      put(p, symbol.fuse, 106, 46); put(p, symbol.open, 210, 46);
      p.circle(300, 115, 26, { fill: 'white', w: 2.8 }); p.path('M282,97 L318,133 M318,97 L282,133', { w: 2.4 });
      p.dots([[44, 46], [44, 190]], 5);
      p.text('L', 22, 53, { size: 22, bold: true }); p.text('N', 22, 197, { size: 22, bold: true });
    },
    labels: [{ text: 'Phase (live)', x: 0, y: 18, to: [44, 40] }, center('Fuse', 106, 78), center('Switch', 210, 78), { text: 'Lamp', x: 222, y: 122 }, { text: 'Neutral', x: 70, y: 180 }, center('The switch is always in the phase wire', 180, 224, 18)],
  },
  {
    ...base, id: 'three-pin-plug', name: 'Three-pin plug, inside', topic: 'Electrician', tags: 'wiring earth neutral phase colour india socket', height: 296,
    draw(p) {
      p.path('M180,14 C236,14 266,52 266,106 V166 C266,200 240,214 214,216 V236 H146 V216 C120,214 94,200 94,166 V106 C94,52 124,14 180,14 Z', { w: 3.2 });
      p.path('M150,236 V284 M210,236 V284', { w: 3.2 });
      for (const [x, y, r] of [[180, 58, 17], [130, 130, 13], [230, 130, 13]]) { p.circle(x, y, r, { w: 2.8 }); p.dots([[x, y]], 4); }
      p.path('M180,76 V282 M130,144 C130,190 164,186 166,214 V282 M230,144 C230,190 196,186 194,214 V282', { w: 4.4 });
      p.rect(140, 206, 80, 15, 4, { fill: 'white', w: 2.4 }); p.dots([[148, 213.5], [212, 213.5]], 3);
    },
    labels: [{ text: 'Earth\n(green)', x: 280, y: 40, to: [198, 56] }, { text: 'Neutral\n(black or\nblue)', x: 0, y: 118, to: [116, 130] }, { text: 'Phase\n(red or\nbrown)', x: 288, y: 118, to: [244, 130] }, { text: 'Cord grip', x: 266, y: 236, to: [221, 215] }, { text: 'Cable', x: 266, y: 278, to: [211, 266] }],
  },
  {
    ...base, id: 'star-delta', name: 'Star and delta', topic: 'Electrician', tags: 'three phase connection motor winding', height: 322,
    draw(p) {
      const coil = (x1: number, y1: number, x2: number, y2: number) => {
        const length = Math.hypot(x2 - x1, y2 - y1);
        p.at(x1, y1, (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI, () => p.path(`M0,0 H${length / 2 - 24} a6,8 0 0 1 12,0 a6,8 0 0 1 12,0 a6,8 0 0 1 12,0 a6,8 0 0 1 12,0 H${length}`));
      };
      coil(90, 34, 90, 122); coil(90, 122, 18, 178); coil(90, 122, 162, 178);
      p.dots([[90, 122], [90, 34], [18, 178], [162, 178], [270, 40], [198, 172], [342, 172]], 5);
      coil(270, 40, 198, 172); coil(342, 172, 270, 40); coil(198, 172, 342, 172);
      for (const [t, x, y] of [['R', 90, 22], ['Y', 162, 202], ['B', 18, 202], ['R', 270, 28], ['Y', 342, 197], ['B', 202, 197]] as const) p.text(t, x, y, { size: 20, bold: true });
    },
    labels: [{ text: 'Neutral', x: 108, y: 106, to: [95, 120] }, center('Star', 90, 226, 23), center('Delta', 270, 226, 23), center('Line voltage\n= √3 × phase voltage\nLine current\n= phase current', 88, 252, 17), center('Line voltage\n= phase voltage\nLine current\n= √3 × phase current', 270, 252, 17)],
  },
  {
    ...base, id: 'transformer', name: 'Transformer', topic: 'Electrician', tags: 'primary secondary winding core step up down', height: 270,
    draw(p) {
      p.rect(104, 40, 152, 176, 4, { w: 3 }); p.rect(138, 74, 84, 108, 2, { w: 3 });
      for (let i = 0; i < 8; i++) p.path(`M98,${82 + i * 12} C98,${76 + i * 12} 146,${80 + i * 12} 146,${88 + i * 12}`, { w: 3.4 });
      for (let i = 0; i < 5; i++) p.path(`M214,${98 + i * 14} C214,${92 + i * 14} 262,${96 + i * 14} 262,${104 + i * 14}`, { w: 3.4 });
      p.path('M98,82 H40 M98,166 H40 M262,98 H320 M262,160 H320', { w: 2.6 });
      p.dots([[40, 82], [40, 166], [320, 98], [320, 160]], 5);
      p.path('M121,64 V57 H200', { w: 1.8, dash: [6, 5] }); p.arrow([[196, 57], [212, 57]], { w: 1.8 });
      p.path('M26,124 a7,9 0 0 1 14,0 a7,9 0 0 0 14,0', { w: 2.4 });
    },
    labels: [{ text: 'Iron core', x: 0, y: 24, to: [118, 42] }, { text: 'Magnetic flux', x: 238, y: 24, to: [190, 55] }, { text: 'Primary\nwinding', x: 0, y: 208, to: [100, 160] }, { text: 'Secondary\nwinding', x: 272, y: 208, to: [258, 158] }, center('Input', 40, 68), center('Output', 318, 134), center('V1 / V2 = N1 / N2', 180, 262, 22)],
  },
  {
    ...base, id: 'dc-motor', name: 'DC motor', topic: 'Electrician', tags: 'armature commutator brush magnet', height: 300,
    draw(p) {
      p.path('M10,40 H92 C76,70 76,120 92,150 H10 Z M350,40 H268 C284,70 284,120 268,150 H350 Z', { w: 3 });
      p.text('N', 40, 104, { size: 30, bold: true }); p.text('S', 320, 104, { size: 30, bold: true });
      p.path('M158,186 V150 H112 V44 H248 V150 H202 V186', { w: 5 });
      p.arrow([[112, 122], [112, 76]], { w: 5 }); p.arrow([[248, 72], [248, 118]], { w: 5 });
      p.path('M150,212 A30,30 0 0 1 176,184 V212 M210,212 A30,30 0 0 0 184,184 V212 M150,212 A30,30 0 0 0 176,240 V212 M210,212 A30,30 0 0 1 184,240 V212', { w: 3 });
      p.rect(130, 202, 20, 20, 0, { fill: 'black' }); p.rect(210, 202, 20, 20, 0, { fill: 'black' });
      p.path('M130,212 H100 V272 H146 M230,212 H260 V272 H214', { w: 2.6 }); put(p, symbol.battery, 180, 272);
    },
    labels: [{ text: 'Coil\n(armature)', x: 146, y: 90 }, { text: 'Magnet', x: 280, y: 26, to: [306, 40] }, { text: 'Commutator', x: 262, y: 186, to: [207, 196] }, { text: 'Brush', x: 282, y: 232, to: [231, 214] }, { text: 'Current', x: 20, y: 200, to: [112, 134] }, { text: 'DC supply', x: 10, y: 294, to: [150, 274] }],
  },
];

const workshop: Diagram[] = [
  {
    ...base, id: 'vernier-caliper', name: 'Vernier caliper', topic: 'Fitter and machinist', tags: 'measuring tool scale jaws', height: 250,
    draw(p) {
      p.path('M30,84 H352 V116 H30', { w: 2.8 });
      p.path('M30,84 V60 L44,34 V84 M30,84 V116 L26,176 L52,204 V116', { w: 2.8, fill: 'white' });
      for (let i = 0; i <= 28; i++) p.path(`M${60 + i * 10},116 v${i % 10 === 0 ? -16 : i % 5 === 0 ? -12 : -8}`, { w: 1.6 });
      for (const i of [0, 1, 2]) p.text(String(i), 60 + i * 100, 98, { size: 14 });
      p.path('M96,78 H210 V84 M96,78 V60 L82,34 V78 H96 M82,116 V204 L108,176 V142 H210 V116', { w: 2.8 });
      p.path('M82,84 V116', { w: 2.4 });
      for (let i = 0; i <= 10; i++) p.path(`M${116 + i * 9},116 v${i % 5 === 0 ? 13 : 8}`, { w: 1.6 });
      p.rect(150, 64, 16, 14, 2, { fill: 'white' }); p.path('M154,64 V56 H162 V64');
      p.path('M180,142 a12,8 0 0 0 24,0', { w: 2.4 });
      p.rect(352, 96, 8, 8, 0, { fill: 'black' });
    },
    labels: [{ text: 'Inside jaws', x: 98, y: 22, to: [89, 64] }, { text: 'Locking screw', x: 190, y: 46, to: [164, 60] }, { text: 'Main scale', x: 268, y: 70, to: [298, 100] }, { text: 'Depth rod', x: 282, y: 152, to: [356, 106] }, { text: 'Vernier scale', x: 230, y: 176, to: [200, 126] }, { text: 'Fixed jaw', x: 0, y: 238, to: [36, 188] }, { text: 'Sliding jaw', x: 112, y: 238, to: [92, 190] }, { text: 'Thumb grip', x: 214, y: 210, to: [190, 149] }],
  },
  {
    ...base, id: 'micrometer', name: 'Micrometer', topic: 'Fitter and machinist', tags: 'screw gauge measuring tool anvil spindle thimble', height: 240,
    draw(p) {
      p.path('M22,62 H48 V104 H56 C56,146 72,164 104,164 C136,164 150,146 150,104 V62 H178 V104 C178,170 150,196 102,196 C52,196 22,168 22,104 Z', { w: 3 });
      p.rect(48, 76, 22, 16, 0, { w: 2.6 }); p.rect(92, 76, 58, 16, 0, { w: 2.6 });
      p.rect(178, 66, 54, 36, 0, { w: 2.8 });
      p.path('M178,84 H232', { w: 1.6 });
      for (let i = 0; i < 5; i++) p.path(`M${186 + i * 10},84 v-10 M${191 + i * 10},84 v7`, { w: 1.5 });
      p.path('M232,62 L246,56 H306 V112 H246 L232,106 Z', { w: 2.8 });
      for (let i = 0; i < 6; i++) p.path(`M233,${70 + i * 6.4} h9`, { w: 1.5 });
      for (let i = 0; i < 5; i++) p.path(`M${258 + i * 10},58 V110`, { w: 1.2 });
      p.rect(306, 72, 30, 24, 3, { w: 2.8 }); for (let i = 0; i < 3; i++) p.path(`M${313 + i * 8},73 V95`, { w: 1.4 });
      p.circle(164, 62, 8, { fill: 'white' }); p.path('M164,54 V42', { w: 3 });
    },
    labels: [{ text: 'Anvil', x: 8, y: 40, to: [58, 76] }, { text: 'Spindle', x: 86, y: 40, to: [118, 76] }, { text: 'Lock', x: 180, y: 34, to: [166, 44] }, { text: 'Thimble', x: 266, y: 34, to: [280, 57] }, { text: 'Sleeve', x: 196, y: 146, to: [206, 103] }, { text: 'Ratchet', x: 284, y: 146, to: [322, 97] }, { text: 'Frame', x: 40, y: 230, to: [72, 188] }],
  },
  {
    ...base, id: 'screw-thread', name: 'Screw thread', topic: 'Fitter and machinist', tags: 'pitch crest root major minor diameter bolt', height: 272,
    draw(p) {
      const teeth = (y: number, up: number) => { let d = `M60,${y}`; for (let i = 0; i < 5; i++) d += ` L${80 + i * 40},${y - up * 34} L${100 + i * 40},${y}`; return d; };
      p.path(`${teeth(104, 1)}`, { w: 3 });
      p.path(`${teeth(186, -1)}`, { w: 3 });
      p.path('M44,145 H280', { w: 1.6, dash: [16, 5, 4, 5] });
      p.path('M120,70 V40 M160,70 V40 M260,70 H336 M260,220 H336 M100,104 H36 M100,186 H36', { w: 1.3 });
      p.arrow([[121, 48], [159, 48]], { w: 1.8, both: true });
      p.arrow([[322, 72], [322, 218]], { w: 1.8, both: true });
      p.arrow([[42, 106], [42, 184]], { w: 1.8, both: true });
      p.path('M192,92 A15,15 0 0 1 208,92', { w: 1.8 });
    },
    labels: [center('Pitch', 140, 32), { text: 'Crest', x: 222, y: 34, to: [201, 68] }, { text: 'Root', x: 266, y: 112, to: [222, 105] }, { text: 'Angle 60°', x: 166, y: 126 }, { text: 'Major\ndiameter', x: 288, y: 242 }, { text: 'Minor\ndiameter', x: 0, y: 214 }],
  },
  {
    ...base, id: 'welding-joints', name: 'Welding joints', topic: 'Welder', tags: 'butt lap tee corner edge weld', height: 316,
    draw(p) {
      p.path('M14,40 H76 L86,60 H14 Z M162,40 H100 L90,60 H162 Z'); p.path('M74,38 Q88,28 102,38 L90,60 H86 Z', { fill: 'black' });
      p.rect(204, 48, 90, 16); p.rect(256, 32, 92, 16); p.path('M256,32 V48 H238 Z M294,48 V64 L312,48 Z', { fill: 'black' });
      p.rect(24, 164, 128, 16); p.rect(80, 108, 16, 56); p.path('M80,146 V164 H62 Z M96,146 V164 H114 Z', { fill: 'black' });
      p.rect(222, 122, 92, 16); p.rect(222, 138, 16, 56); p.path('M238,138 H256 L238,156 Z', { fill: 'black' });
      p.rect(62, 226, 20, 62); p.rect(84, 226, 20, 62); p.path('M64,226 Q83,212 102,226 L84,236 H82 Z', { fill: 'black' });
      p.path('M206,262 L222,244 L238,262 Z', { fill: 'black' });
    },
    labels: [center('Butt joint', 88, 86, 20), center('Lap joint', 276, 88, 20), center('Tee joint', 88, 202, 20), center('Corner joint', 304, 178, 20), center('Edge joint', 83, 310, 20), { text: 'Weld metal', x: 250, y: 260, size: 20 }],
  },
  {
    ...base, id: 'arc-welding', name: 'Arc welding', topic: 'Welder', tags: 'electrode holder earth clamp machine smaw', height: 266,
    draw(p) {
      p.rect(10, 60, 94, 92, 6, { w: 3 }); p.circle(38, 88, 12); p.path('M38,88 L45,80'); p.path('M62,80 H92 M62,90 H92 M62,100 H92', { w: 2 }); p.dots([[36, 136], [78, 136]], 5);
      p.path('M78,136 C120,176 150,30 212,44', { w: 4 }); p.path('M36,136 C36,220 60,232 122,214', { w: 4 });
      p.at(212, 44, 32, () => { p.rect(0, -9, 54, 18, 7, { fill: 'white', w: 2.8 }); p.path('M54,-6 L76,-9 V9 L54,6'); });
      p.path('M270,86 L232,176', { w: 5 });
      p.path('M230,182 L224,192 M233,182 L234,194 M227,180 L218,186 M237,180 L244,188', { w: 2 });
      p.rect(130, 196, 214, 20, 0, { w: 3 }); p.path('M206,196 Q220,186 230,196 Z', { fill: 'black' });
      p.path('M120,204 H146 V194 H128 M120,224 H146 V216', { w: 3.4 });
    },
    labels: [{ text: 'Welding machine', x: 0, y: 44 }, { text: 'Electrode holder', x: 232, y: 26, to: [246, 54] }, { text: 'Electrode', x: 280, y: 130, to: [253, 128] }, { text: 'Arc', x: 288, y: 174, to: [242, 184] }, { text: 'Workpiece', x: 268, y: 248, to: [290, 217] }, { text: 'Earth clamp', x: 96, y: 256, to: [132, 226] }],
  },
  {
    ...base, id: 'hammer', name: 'Ball-peen hammer', topic: 'Fitter and machinist', tags: 'hand tool face peen handle', height: 236,
    draw(p) {
      p.path('M132,42 C126,24 78,26 78,64 C78,102 126,104 132,86 M132,42 H168 L178,34 H212 V94 H178 L168,86 H132 Z', { w: 3 });
      p.rect(140, 35, 22, 7, 1, { fill: 'white', w: 2.4 });
      p.path('M140,86 C142,120 136,150 134,190 C134,214 170,214 170,190 C168,150 160,120 162,86', { w: 3 });
      p.path('M151,31 V42', { w: 3.4 });
    },
    labels: [{ text: 'Ball peen', x: 0, y: 40, to: [80, 54] }, { text: 'Face', x: 262, y: 50, to: [213, 62] }, { text: 'Wedge', x: 184, y: 18, to: [153, 32] }, { text: 'Cheek', x: 34, y: 134, to: [140, 80] }, { text: 'Handle', x: 226, y: 184, to: [167, 170] }],
  },
];

export const TRADES: Diagram[] = [...electrical, ...workshop];
