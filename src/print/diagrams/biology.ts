import { column, type Diagram, type Pen } from './pen';

const mitochondrion = (p: Pen, x: number, y: number, turn: number, s = 1) =>
  p.at(x, y, turn, () => {
    p.path('M-22,0 a22,11 0 1 0 44,0 a22,11 0 1 0 -44,0 Z', { fill: 'white' });
    p.path('M-14,-6 L-9,5 L-4,-7 L1,6 L6,-7 L11,5 L15,-4', { w: 1.8 });
  }, s);
const chloroplast = (p: Pen, x: number, y: number, turn: number) =>
  p.at(x, y, turn, () => {
    p.path('M-24,0 a24,13 0 1 0 48,0 a24,13 0 1 0 -48,0 Z', { fill: 'white' });
    for (const at of [-12, 0, 12]) for (const up of [-5, 0, 5]) p.path(`M${at - 4},${up} h8`, { w: 2.6 });
    p.path('M-8,0 H-4 M4,0 H8', { w: 1.2 });
  });
/** One duplicated chromosome: an X of two sister chromatids. */
const chromosome = (p: Pen, x: number, y: number, turn = 0, s = 1) =>
  p.at(x, y, turn, () => p.path('M-5,-11 Q0,-2 -5,11 M5,-11 Q0,-2 5,11', { w: 3.4 }), s);

const cells: Diagram[] = [
  {
    id: 'animal-cell', name: 'Animal cell', subject: 'Biology', topic: 'Cells', tags: 'organelle nucleus mitochondria school', height: 312,
    draw(p) {
      p.path('M110,22 C170,18 214,70 214,140 C214,220 180,286 112,288 C44,290 6,226 6,152 C6,78 50,26 110,22 Z', { w: 3.4 });
      p.circle(92, 138, 38);
      p.circle(98, 134, 11, { fill: 'black' });
      for (const r of [47, 55, 63]) p.path(`M${92 + r * 0.8},${138 - r * 0.6} A${r},${r} 0 0 1 ${92 + r * 0.72},${138 + r * 0.69}`, { w: 2 });
      p.dots([[139, 113], [148, 122], [152, 136], [151, 151], [144, 165], [159, 146]], 1.9);
      mitochondrion(p, 152, 66, 24);
      mitochondrion(p, 48, 222, -40);
      p.path('M138,208 Q160,198 182,208 M136,216 Q160,206 184,216 M138,224 Q160,214 182,224 M142,232 Q160,223 178,232', { w: 2.4 });
      p.circle(190, 202, 3.5, { w: 1.8 });
      p.circle(134, 240, 3.5, { w: 1.8 });
      p.circle(150, 266, 9);
      p.dots([[147, 264], [153, 267], [150, 270]], 1.6);
      p.rect(80, 228, 9, 20, 2, { w: 2 });
      p.rect(92, 240, 20, 9, 2, { w: 2 });
      p.dots([[40, 90], [60, 72], [30, 130], [36, 170], [112, 200], [70, 260], [186, 170], [120, 60]], 1.7);
    },
    labels: column(238, 32, 29, [
      ['Cell membrane', 176, 50], ['Mitochondrion', 170, 74], ['Nucleus', 122, 114], ['Nucleolus', 106, 131], ['Endoplasmic\nreticulum', 153, 128],
      ['Cytoplasm', 196, 180], ['Golgi body', 184, 216], ['Centriole', 112, 245], ['Lysosome', 159, 266],
    ]),
  },
  {
    id: 'plant-cell', name: 'Plant cell', subject: 'Biology', topic: 'Cells', tags: 'chloroplast vacuole cell wall school', height: 300,
    draw(p) {
      p.rect(6, 14, 206, 272, 16, { w: 5 });
      p.rect(15, 23, 188, 254, 11, { w: 2 });
      p.rect(56, 100, 100, 118, 34);
      p.circle(162, 62, 26);
      p.circle(166, 58, 7, { fill: 'black' });
      chloroplast(p, 52, 60, -20);
      chloroplast(p, 34, 172, 88);
      chloroplast(p, 180, 178, 80);
      chloroplast(p, 76, 250, 6);
      mitochondrion(p, 108, 52, 70, 0.8);
      mitochondrion(p, 146, 250, -10, 0.9);
      p.dots([[30, 100], [44, 230], [120, 240], [176, 112], [186, 238], [90, 86], [138, 88]], 1.7);
    },
    labels: column(238, 38, 34, [
      ['Cell wall', 212, 34], ['Cell membrane', 203, 54], ['Nucleus', 188, 66], ['Cytoplasm', 176, 104], ['Vacuole', 140, 150], ['Chloroplast', 192, 178], ['Mitochondrion', 164, 247],
    ]),
  },
  {
    id: 'bacterium', name: 'Bacterium', subject: 'Biology', topic: 'Cells', tags: 'prokaryote microbe flagellum college', height: 270,
    draw(p) {
      for (const [x, y, dx, dy] of [[52, 62, -8, -16], [84, 48, -2, -18], [120, 46, 2, -18], [154, 54, 9, -16], [60, 158, -8, 16], [96, 168, -1, 18], [132, 168, 4, 18], [38, 84, -15, -8]]) p.path(`M${x},${y} l${dx},${dy}`, { w: 2 });
      p.rect(28, 46, 164, 122, 60, { w: 2, fill: 'white' });
      p.rect(36, 54, 148, 106, 52, { w: 4 });
      p.rect(43, 61, 134, 92, 45, { w: 1.8 });
      p.path('M74,110 C64,84 92,78 98,98 C104,120 118,78 132,92 C146,106 118,114 126,126 C132,138 100,140 98,122 C94,104 82,136 74,110 Z', { w: 2.4 });
      p.circle(148, 122, 9, { w: 2 });
      p.dots([[62, 92], [66, 130], [84, 142], [110, 72], [138, 78], [156, 98], [116, 144], [58, 112]], 2.2);
      p.path('M30,120 C10,132 22,152 12,168 C0,188 24,196 16,216 C10,234 30,238 26,256', { w: 2.8 });
    },
    labels: column(238, 26, 30, [
      ['Pilus', 162, 40], ['Capsule', 184, 72], ['Cell wall', 183, 96], ['Cell membrane', 177, 108], ['Ribosome', 156, 98], ['Plasmid', 157, 122], ['Nucleoid\n(DNA)', 124, 128], ['Flagellum', 20, 226],
    ]),
  },
  {
    id: 'virus', name: 'Virus (bacteriophage)', subject: 'Biology', topic: 'Cells', tags: 'phage capsid microbe college', height: 270,
    draw(p) {
      p.path('M110,12 L160,40 V92 L110,120 L60,92 V40 Z', { w: 3 });
      p.path('M82,52 C100,34 122,40 134,52 C148,66 120,70 100,66 C78,62 74,84 96,86 C120,88 142,76 136,92 C130,104 100,104 88,96', { w: 2.2 });
      p.rect(100, 120, 20, 7, 0, { fill: 'white' });
      p.rect(92, 127, 36, 6, 2, { fill: 'black' });
      p.rect(98, 133, 24, 66, 2);
      for (let y = 142; y < 198; y += 9) p.path(`M98,${y} H122`, { w: 1.8 });
      p.rect(86, 199, 48, 9, 2, { fill: 'white' });
      p.path('M88,204 L46,168 L24,248 M132,204 L174,168 L196,248 M96,208 L72,182 L58,250 M124,208 L148,182 L162,250', { w: 2.6 });
      p.path('M94,208 v12 M110,208 v12 M126,208 v12', { w: 2.4 });
    },
    labels: column(238, 40, 36, [['Head (capsid)', 160, 52], ['DNA', 137, 84], ['Collar', 128, 130], ['Tail sheath', 122, 158], ['Base plate', 134, 202], ['Tail fibre', 188, 220]]),
  },
  {
    id: 'mitosis', name: 'Mitosis', subject: 'Biology', topic: 'Cells', tags: 'cell division prophase metaphase anaphase telophase college', height: 330,
    draw(p) {
      const at = (i: number): [number, number] => [62 + (i % 3) * 118, 62 + Math.floor(i / 3) * 160];
      for (let i = 0; i < 4; i++) p.circle(...at(i), 50, { w: 3 });
      let [x, y] = at(0);
      p.circle(x, y, 26);
      p.path(`M${x - 14},${y - 6} q7,-10 13,0 t13,2 M${x - 15},${y + 8} q8,-8 15,0 t12,-3 M${x - 5},${y + 1} q6,8 13,2`, { w: 1.8 });
      [x, y] = at(1);
      p.path(`M${x - 28},${y} a28,28 0 1 0 56,0 a28,28 0 1 0 -56,0`, { w: 1.8, dash: [5, 6] });
      chromosome(p, x - 11, y - 9, 25); chromosome(p, x + 11, y - 7, -30); chromosome(p, x - 8, y + 13, 80); chromosome(p, x + 13, y + 13, 10);
      [x, y] = at(2);
      for (const dy of [-27, -9, 9, 27]) { p.path(`M${x - 46},${y} L${x},${y + dy} L${x + 46},${y}`, { w: 1.3 }); chromosome(p, x, y + dy, 0, 0.72); }
      [x, y] = at(3);
      for (const dy of [-24, -8, 8, 24]) for (const side of [-1, 1]) {
        p.path(`M${x + side * 46},${y} L${x + side * 22},${y + dy * 0.8}`, { w: 1.3 });
        p.path(`M${x + side * 10},${y + dy * 0.8 - 5} L${x + side * 22},${y + dy * 0.8} L${x + side * 10},${y + dy * 0.8 + 5}`, { w: 3.2 });
      }
      [x, y] = at(4);
      p.path(`M${x},${y - 30} C${x + 14},${y - 52} ${x + 54},${y - 42} ${x + 54},${y} C${x + 54},${y + 42} ${x + 14},${y + 52} ${x},${y + 30} C${x - 14},${y + 52} ${x - 54},${y + 42} ${x - 54},${y} C${x - 54},${y - 42} ${x - 14},${y - 52} ${x},${y - 30} Z`, { w: 3 });
      for (const side of [-1, 1]) { p.circle(x + side * 28, y, 16); p.path(`M${x + side * 28 - 8},${y - 3} q4,-7 8,0 t8,1 M${x + side * 28 - 7},${y + 6} q4,-5 8,0 t6,-1`, { w: 1.8 }); }
      [x, y] = at(5);
      for (const side of [-1, 1]) { p.circle(x + side * 27, y, 26, { w: 3 }); p.circle(x + side * 27, y, 13); p.path(`M${x + side * 27 - 7},${y} q4,-6 7,0 t7,0`, { w: 1.8 }); }
    },
    labels: ['Interphase', 'Prophase', 'Metaphase', 'Anaphase', 'Telophase', 'Cytokinesis'].map((text, i) => ({ text, x: 62 + (i % 3) * 118, y: 138 + Math.floor(i / 3) * 160, center: true, size: 20 })),
  },
];

const body: Diagram[] = [
  {
    id: 'heart', name: 'Human heart', subject: 'Biology', topic: 'Human body', tags: 'chambers atrium ventricle aorta valve blood circulation school', height: 374,
    draw(p) {
      p.at(5, 12, 0, () => {
        // Seen from the front, so the heart's right side is on the left of the page.
        // Behind the heart: the arch of the aorta, the lower vein and the lung veins.
        for (const x of [203, 219, 235]) p.tube(`M${x},70 V22`, 11, 2.2);
        p.tube('M192,112 V96 C190,46 248,46 248,96 V170', 24);
        p.tube('M99,196 V318', 21);
        p.tube('M254,172 H290', 12, 2.2);
        p.tube('M254,196 H290', 12, 2.2);
        p.path('M112,150 C92,158 88,194 98,214 C92,262 128,326 186,350 C246,326 276,262 264,214 C276,194 272,158 252,150 C232,142 214,146 204,156 H168 C154,144 130,144 112,150 Z', { w: 3.6, fill: 'white' });
        p.path('M182,156 V214', { w: 5 });
        p.path('M104,214 H124 M160,214 H204 M240,214 H262', { w: 4 });
        // The left ventricle has the thicker wall.
        p.path('M108,222 C108,262 138,306 172,328 C178,290 176,250 166,222', { w: 1.8 });
        p.path('M200,222 C206,262 204,296 200,320 C234,300 250,258 246,222', { w: 1.8 });
        p.path('M124,214 L139,234 M160,214 L145,234 M204,214 L219,234 M240,214 L225,234', { w: 3 });
        // Openings where the great veins enter the right atrium and the lung veins the left.
        p.erase('M118,149 L135,146', 8);
        p.tube('M126,160 V22', 24);
        p.erase('M92,206 L99,214', 8);
        p.erase('M264,172 H270 M266,196 H270', 7);
        // In front: the aorta leaving the left ventricle, crossed by the lung artery from the right.
        p.tube('M212,250 C206,196 194,150 192,111', 24);
        p.tube('M170,252 C166,204 170,168 184,146 C198,124 232,122 292,120', 23);
        p.arrow([[126, 44], [126, 70]], { w: 2 });
        p.arrow([[99, 306], [99, 282]], { w: 2 });
        p.arrow([[199, 158], [194, 134]], { w: 2 });
        p.arrow([[250, 121], [276, 120]], { w: 2 });
      }, 0.92);
    },
    labels: [
      { text: 'Superior\nvena cava', x: 0, y: 40, to: [110, 69] },
      { text: 'Right\natrium', x: 0, y: 154, to: [117, 185] },
      { text: 'Tricuspid\nvalve', x: 0, y: 208, to: [126, 219] },
      { text: 'Right\nventricle', x: 0, y: 262, to: [136, 262] },
      { text: 'Inferior\nvena cava', x: 0, y: 326, to: [88, 288] },
      { text: 'Aorta', x: 284, y: 56, to: [243, 89] },
      { text: 'Pulmonary\nartery', x: 280, y: 92, to: [252, 114], size: 17 },
      { text: 'Pulmonary\nvein', x: 280, y: 152, to: [263, 168], size: 17 },
      { text: 'Left\natrium', x: 278, y: 212, to: [224, 190] },
      { text: 'Mitral\nvalve', x: 278, y: 260, to: [218, 220] },
      { text: 'Left\nventricle', x: 278, y: 308, to: [213, 259] },
      { text: 'Septum', x: 212, y: 366, to: [178, 288] },
    ],
  },
  {
    id: 'eye', name: 'Human eye', subject: 'Biology', topic: 'Human body', tags: 'retina cornea lens iris vision optics school', height: 256,
    draw(p) {
      p.circle(108, 124, 88, { w: 3.4 });
      p.path('M176,68 C206,84 224,104 224,124 C224,144 206,164 176,180', { w: 3.2, fill: 'white' });
      p.path('M176,68 C190,100 190,148 176,180', { w: 0, fill: 'white' });
      p.path('M172,60 L176,68 M172,188 L176,180', { w: 3.4 });
      p.path('M150,53 A80,80 0 1 0 150,195', { w: 5 });
      p.path('M178,76 L172,106 M178,172 L172,142', { w: 6 });
      p.ellipse(152, 124, 13, 31, 0, { fill: 'white' });
      p.path('M154,93 L166,74 M154,155 L166,174', { w: 1.8 });
      p.path('M25,140 L0,152 M31,166 L6,180', { w: 3 });
      p.path('M28,142 L31,163', { w: 9 });
      p.path('M27,146 L4,158 M30,158 L6,170', { w: 1.6 });
    },
    labels: column(248, 30, 28, [['Sclera', 160, 53], ['Cornea', 204, 79], ['Iris', 175, 92], ['Pupil', 172, 124], ['Lens', 160, 138], ['Vitreous\nhumour', 108, 150], ['Optic nerve', 12, 176], ['Retina', 122, 202]]),
  },
  {
    id: 'tooth', name: 'Tooth', subject: 'Biology', topic: 'Human body', tags: 'molar enamel dentine dental school', height: 296,
    draw(p) {
      p.path('M4,136 C24,120 42,120 55,136 M216,136 C196,120 178,120 165,136', { w: 3 });
      p.path('M4,172 C24,162 44,164 57,176 M216,172 C196,162 176,164 163,176', { w: 2 });
      p.dots([[14, 190], [32, 184], [22, 210], [44, 204], [36, 232], [14, 240], [52, 250], [28, 262], [110, 236], [104, 262], [118, 270], [206, 190], [188, 184], [198, 212], [176, 204], [184, 234], [206, 242], [168, 252], [192, 264]], 2);
      p.path('M55,128 C38,62 58,26 86,38 C102,46 118,46 134,38 C162,26 182,62 165,128 C166,176 160,236 148,268 C140,280 133,268 131,240 C128,204 122,184 110,184 C98,184 92,204 89,240 C87,268 80,280 72,268 C60,236 54,176 55,128 Z', { w: 3.4, fill: 'white' });
      p.path('M55,130 C64,124 64,116 63,106 C58,72 70,52 88,58 C102,64 118,64 132,58 C150,52 162,72 157,106 C156,116 156,124 165,130', { w: 2.4 });
      p.path('M88,104 C90,84 102,92 110,96 C118,92 130,84 132,104 C134,144 142,196 143,258 L138,258 C134,204 126,166 110,166 C94,166 86,204 82,258 L77,258 C78,196 86,144 88,104 Z', { w: 2.2 });
      p.path('M104,110 C100,130 92,150 86,190 L80,284 M116,110 C120,130 128,150 134,190 L140,284', { w: 1.8 });
    },
    labels: column(238, 44, 36, [['Enamel', 160, 66], ['Dentine', 148, 92], ['Pulp', 126, 112], ['Gum', 188, 142], ['Root canal', 139, 206], ['Jaw bone', 196, 226], ['Nerve and\nblood vessels', 141, 283]]),
  },
  {
    id: 'lungs', name: 'Lungs', subject: 'Biology', topic: 'Human body', tags: 'respiratory breathing trachea bronchi alveoli school', height: 300,
    draw(p) {
      p.path('M96,14 L92,34 H128 L124,14 Z', { w: 2.6 });
      p.path('M98,34 V104 L70,128 M122,34 V104 L150,128 M110,116 L82,140 M110,116 L138,140', { w: 2.8 });
      for (let y = 44; y < 104; y += 10) p.path(`M99,${y} H121`, { w: 1.8 });
      p.path('M88,74 C62,58 24,104 12,172 C4,220 8,250 18,252 C44,236 74,240 92,248 C98,220 90,190 88,150 M88,74 C94,86 92,100 88,112', { w: 3 });
      p.path('M132,74 C158,58 196,104 208,172 C216,220 212,250 202,252 C176,236 150,238 136,246 C132,232 148,220 142,202 C134,188 130,170 132,150 M132,74 C126,86 128,100 132,112', { w: 3 });
      // The right lung has three lobes and the left has two.
      p.path('M20,142 C44,150 66,146 88,152 M10,200 C36,176 62,168 90,178 M202,146 C186,176 164,200 144,212', { w: 1.8 });
      p.path('M70,128 L52,134 M70,128 L62,160 M62,160 L46,172 M62,160 L68,196 M68,196 L52,216 M150,128 L170,124 M150,128 L160,158 M160,158 L180,160 M160,158 L166,190 M166,190 L186,204', { w: 2.4 });
      p.path('M4,272 C40,238 82,246 110,262 C138,246 180,238 216,272', { w: 3.4 });
      for (const [x, y] of [[188, 206], [194, 212], [186, 214], [194, 203]]) p.circle(x, y, 5, { w: 1.6, fill: 'white' });
    },
    labels: column(238, 28, 35, [['Larynx', 126, 24], ['Trachea', 122, 60], ['Bronchus', 142, 122], ['Bronchiole', 180, 160], ['Left lung', 203, 184], ['Alveoli', 200, 210], ['Diaphragm', 196, 257]]),
  },
  {
    id: 'neuron', name: 'Neuron', subject: 'Biology', topic: 'Human body', tags: 'nerve cell axon dendrite nervous system school', height: 330,
    draw(p) {
      p.path('M84,84 C64,84 50,96 22,92 M84,84 C70,72 58,56 34,54 M34,54 L20,40 M34,54 L16,62 M90,72 C82,52 82,34 66,14 M80,40 L94,20 M118,70 C124,50 122,34 138,14 M126,40 L112,22 M130,82 C148,72 160,56 186,56 M160,62 L168,42 M132,92 C156,92 168,104 196,96 M168,100 L180,116 M46,92 L36,110', { w: 3 });
      p.path('M84,84 C80,74 92,64 104,68 C118,62 136,72 132,88 C132,106 118,110 114,122 H100 C96,110 82,104 84,84 Z', { w: 3, fill: 'white' });
      p.circle(108, 88, 12);
      p.dots([[110, 86]], 3.5);
      p.path('M102,122 V268 M112,122 V268', { w: 2.4 });
      for (const y of [134, 180, 226]) p.rect(90, y, 34, 38, 14, { w: 2.8, fill: 'white' });
      for (const y of [134, 180, 226]) p.path(`M102,${y} V${y + 38} M112,${y} V${y + 38}`, { w: 1.2, dash: [4, 4] });
      p.path('M107,268 C96,282 76,284 62,304 M107,268 C104,288 100,296 96,312 M107,268 C112,288 120,296 124,312 M107,268 C120,282 140,284 156,304', { w: 3 });
      p.dots([[60, 307], [95, 316], [125, 316], [158, 307]], 6);
    },
    labels: column(238, 48, 38, [['Dendrite', 180, 57], ['Cell body', 131, 80], ['Nucleus', 118, 94], ['Myelin sheath', 124, 152], ['Node of\nRanvier', 112, 175], ['Axon', 112, 222], ['Axon terminal', 160, 304]]),
  },
  {
    id: 'synapse', name: 'Synapse', subject: 'Biology', topic: 'Human body', tags: 'neurotransmitter nerve receptor college advanced', height: 290,
    draw(p) {
      p.path('M88,8 V52 C88,74 24,82 22,122 C20,152 58,160 110,160 C162,160 200,152 198,122 C196,82 132,74 132,52 V8', { w: 3 });
      mitochondrion(p, 110, 82, 12);
      for (const [x, y] of [[58, 118], [84, 112], [112, 122], [142, 114], [166, 124], [72, 138], [134, 140]]) { p.circle(x, y, 9, { w: 2 }); p.dots([[x - 3, y], [x + 3, y - 2], [x + 1, y + 3]], 1.5); }
      p.dots([[92, 172], [106, 180], [120, 170], [132, 182], [82, 184], [146, 178], [70, 174]], 2.4);
      p.path('M8,204 H212 M8,204 V282 M212,204 V282', { w: 3 });
      for (const x of [60, 92, 124, 156]) p.path(`M${x - 9},194 V204 M${x + 9},194 V204 M${x - 9},204 V216 H${x + 9} V204`, { w: 3, fill: 'white' });
    },
    labels: column(234, 36, 35, [['Mitochondrion', 131, 80], ['Axon terminal', 172, 90], ['Vesicle', 175, 124], ['Neurotransmitter', 146, 178], ['Synaptic cleft', 194, 184], ['Receptor', 165, 208], ['Receiving\nneuron', 200, 250]]).map((l) => ({ ...l, size: 17 })),
  },
  {
    id: 'nephron', name: 'Nephron', subject: 'Biology', topic: 'Human body', tags: 'kidney filtration excretion college advanced', height: 330,
    draw(p) {
      p.tube('M58,62 H74 C104,44 88,96 112,80 C134,62 96,112 82,112 C74,116 74,130 74,150 V262 C74,296 112,296 112,262 V130 C112,112 124,116 136,104 C152,90 128,72 146,66 C160,62 160,84 178,84', 11, 2.2);
      p.tube('M178,30 V318', 18);
      p.ctx.lineCap = 'butt';
      p.erase('M166,83.4 L181,84', 6.6);
      p.ctx.lineCap = 'round';
      p.path('M62,56 C54,26 14,30 12,62 C10,94 54,98 62,68', { w: 3 });
      p.path('M0,46 L24,54 M0,78 L24,70', { w: 3 });
      p.path('M24,54 C34,38 40,62 48,50 C58,40 60,60 50,62 C40,62 58,72 48,78 C38,82 40,64 30,72 C26,74 24,72 24,70', { w: 2.6 });
      p.arrow([[-2, 40], [12, 44]], { w: 1.6 });
    },
    labels: [{ text: 'Bowman\ncapsule', x: 0, y: 128, to: [26, 91], size: 16 }, ...column(212, 26, 34, [
      ['Glomerulus', 44, 49], ['Distal tubule', 153, 67], ['Proximal tubule', 116, 81], ['Collecting duct', 187, 142], ['Descending\nlimb', 79, 206], ['Ascending\nlimb', 117, 236], ['Loop of Henle', 98, 290],
    ])],
  },
];

const plantsAndMolecules: Diagram[] = [
  {
    id: 'flower', name: 'Parts of a flower', subject: 'Biology', topic: 'Plants', tags: 'petal stamen pistil sepal ovary pollination school', height: 312,
    draw(p) {
      p.path('M94,214 C24,196 -4,104 40,52 C76,82 96,150 98,208 Z M126,214 C196,196 224,104 180,52 C144,82 124,150 122,208 Z', { w: 3 });
      p.path('M40,52 C54,100 74,160 94,208 M180,52 C166,100 146,160 126,208', { w: 1.2 });
      p.path('M96,216 C70,222 42,208 30,186 C58,186 84,196 100,212 M124,216 C150,222 178,208 190,186 C162,186 136,196 120,212', { w: 2.6, fill: 'white' });
      p.path('M99,206 C90,170 82,150 76,122 M121,206 C130,170 138,150 144,122', { w: 2.4 });
      p.ellipse(74, 110, 7, 13, -14, { fill: 'white' });
      p.ellipse(146, 110, 7, 13, 14, { fill: 'white' });
      p.path('M72,100 L77,121 M148,100 L143,121', { w: 1.4 });
      p.path('M110,216 C84,212 88,176 104,164 V98 H116 V164 C132,176 136,212 110,216 Z', { w: 2.6, fill: 'white' });
      p.path('M98,98 C96,84 124,84 122,98 Z', { fill: 'black' });
      for (const [x, y] of [[103, 184], [117, 184], [103, 200], [117, 200]]) p.ellipse(x, y, 4, 5.5, 0, { w: 1.8 });
      p.path('M92,214 C94,234 104,236 104,244 V304 M128,214 C126,234 116,236 116,244 V304 M92,214 H128', { w: 2.8 });
    },
    labels: column(238, 26, 30.5, [['Stigma', 121, 92], ['Petal', 188, 84], ['Anther', 153, 108], ['Style', 116, 134], ['Filament', 137, 150], ['Ovary', 130, 186], ['Sepal', 178, 196], ['Ovule', 121, 200], ['Receptacle', 123, 228], ['Stalk', 116, 278]]),
  },
  {
    id: 'leaf', name: 'Inside a leaf', subject: 'Biology', topic: 'Plants', tags: 'cross section stomata palisade photosynthesis college', height: 300,
    draw(p) {
      p.path('M6,16 H212', { w: 5 });
      for (let i = 0; i < 6; i++) p.rect(6 + i * 34.4, 20, 34, 18, 5, { w: 2 });
      for (let i = 0; i < 11; i++) { p.rect(8 + i * 18.6, 42, 16, 68, 7, { w: 2 }); p.dots([[13 + i * 18.6, 56], [19 + i * 18.6, 70], [13 + i * 18.6, 84], [19 + i * 18.6, 98]], 2.2); }
      for (const [x, y, rx, ry] of [[26, 130, 18, 13], [62, 142, 15, 13], [30, 166, 17, 14], [64, 182, 16, 13], [28, 200, 18, 12], [160, 132, 17, 13], [194, 146, 16, 14], [164, 164, 14, 13], [196, 182, 15, 14], [166, 196, 12, 11]]) { p.ellipse(x, y, rx, ry, 0, { w: 2 }); p.dots([[x - 6, y - 3], [x + 5, y - 5], [x + 2, y + 6]], 2); }
      p.circle(112, 156, 28, { w: 2.6 });
      p.path('M85,152 H139', { w: 1.8 });
      for (const [x, y] of [[98, 142], [112, 138], [126, 142]]) p.circle(x, y, 6, { w: 2.4 });
      for (const [x, y] of [[96, 162], [106, 168], [118, 168], [128, 162], [112, 176]]) p.circle(x, y, 3.6, { w: 1.6 });
      for (const [x, n] of [[6, 4], [166, 2]]) for (let i = 0; i < n; i++) p.rect(x + i * 23.4, 222, 23, 17, 5, { w: 2 });
      p.path('M104,240 C100,220 116,220 126,230 C118,236 112,240 104,240 Z M166,240 C170,220 154,220 144,230 C152,236 158,240 166,240 Z', { w: 2.6 });
      p.path('M6,243 H102 M168,243 H212', { w: 4 });
      p.arrow([[135, 272], [135, 240]], { w: 2 });
    },
    labels: column(238, 24, 32, [['Cuticle', 212, 16], ['Upper\nepidermis', 206, 30], ['Palisade layer', 206, 78], ['Spongy layer', 209, 146], ['Vein', 139, 164], ['Lower\nepidermis', 206, 231], ['Guard cell', 160, 234], ['Stoma', 136, 246]]),
  },
  {
    id: 'dna', name: 'DNA', subject: 'Biology', topic: 'Molecules', tags: 'double helix gene base pair adenine thymine college', height: 330,
    draw(p) {
      const [cx, r, turn] = [104, 58, 208];
      const strand = (y: number, phase: number) => cx + r * Math.sin(((y - 12) / turn) * Math.PI * 2 + phase);
      const pairs = ['A–T', 'G–C', 'T–A', 'C–G', 'A–T', 'C–G', 'G–C', 'T–A', 'A–T', 'G–C', 'C–G', 'T–A', 'A–T', 'G–C', 'T–A'];
      pairs.forEach((pair, i) => {
        const y = 22 + i * 20.6;
        const [a, b] = [strand(y, 0), strand(y, Math.PI)];
        p.line([[a, y], [b, y]], { w: 2.2 });
        if (Math.abs(a - b) > 62) {
          const text = a < b ? pair : [...pair].reverse().join('');
          p.rect(cx - 21, y - 9, 42, 18, 3, { w: 0, fill: 'white' });
          p.text(text, cx, y + 6, { size: 17, bold: true });
        }
      });
      for (const phase of [0, Math.PI]) p.line(Array.from({ length: 103 }, (_, i) => [strand(12 + i * 3, phase), 12 + i * 3] as [number, number]), { w: 6 });
      p.arrow([[182, 66], [182, 270]], { w: 2, both: true });
    },
    labels: [
      ...column(196, 26, 0, [['Sugar-phosphate\nbackbone', 154, 44]]), ...column(196, 86, 0, [['Base pair', 128, 84]]),
      { text: 'One full turn,\nabout 10 base\npairs', x: 196, y: 138 },
      { text: 'A  adenine\nT  thymine\nG  guanine\nC  cytosine', x: 196, y: 226 },
    ],
  },
];

export const BIOLOGY: Diagram[] = [...cells, ...body, ...plantsAndMolecules];
