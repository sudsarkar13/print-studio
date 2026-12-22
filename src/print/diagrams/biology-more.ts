import { graphicOf } from '../graphics';
import { column, type Diagram, type Label, type Pen } from './pen';

const base = { subject: 'Biology' as const };
const center = (text: string, x: number, y: number, size = 18): Label => ({ text, x, y, center: true, size });
/** A label with a pointer. */
const at = (text: string, x: number, y: number, tx: number, ty: number, size?: number): Label => ({ text, x, y, to: [tx, ty], size });
/** A bracket under or over a span, with its open side towards the drawing. */
const bracket = (p: Pen, x1: number, x2: number, y: number, up: boolean) => p.path(`M${x1},${y} v${up ? -7 : 7} H${x2} v${up ? 7 : -7}`, { w: 1.8 });

const body: Diagram[] = [
  {
    ...base, id: 'digestive-system', name: 'Digestive system', topic: 'Human body', tags: 'stomach intestine liver pancreas food school', height: 366,
    draw(p) {
      p.at(54, 0, 0, () => {
        p.path('M78,14 C104,4 130,10 128,24 C126,38 104,36 98,40 H78 C88,32 88,24 78,14 Z', { w: 2.8 });
        p.path('M84,26 H112', { w: 2 });
        p.tube('M104,36 V136', 11);
        p.path('M100,186 C84,190 86,222 92,240', { w: 13 }); p.erase('M100,186 C84,190 86,222 92,240', 8.4);
        p.tube('M92,238 C92,250 146,240 148,252 C148,266 84,254 84,268 C84,282 148,270 146,284 C144,296 100,288 62,294', 12);
        p.tube('M52,302 V232 C52,220 58,218 68,218 H156 C168,218 172,222 172,232 V288 C172,314 112,302 112,324 V340', 18);
        p.path('M43,301 a9,9 0 0 0 18,0', { w: 2.4 });
        p.path('M50,310 C46,318 54,322 48,332', { w: 4 });
        p.path('M106,340 L108,352 M118,340 L116,352', { w: 3 });
        p.path('M112,130 C122,112 158,114 164,138 C170,168 146,190 118,188 C106,188 102,184 100,192 L92,186 C96,176 108,174 116,174 C132,172 138,162 132,150 C128,142 118,144 110,138 Z', { fill: 'white', w: 2.8 });
        p.path('M104,196 C120,188 146,194 170,184 C172,194 150,206 124,206 C110,208 102,204 104,196 Z', { fill: 'white' });
        p.path('M36,134 C54,116 100,116 126,132 C112,150 74,170 44,164 C30,158 30,144 36,134 Z', { fill: 'white', w: 2.8 });
        p.ellipse(74, 170, 6, 11, 20, { fill: 'white' });
      });
    },
    labels: [
      at('Liver', 0, 122, 96, 142), at('Gall\nbladder', 0, 178, 122, 172), at('Appendix', 0, 346, 101, 326),
      at('Mouth', 266, 30, 168, 26), at('Oesophagus', 262, 76, 163, 82), at('Stomach', 266, 132, 210, 150), at('Pancreas', 266, 180, 214, 192),
      at('Large\nintestine', 266, 226, 234, 244), at('Small\nintestine', 266, 280, 198, 264), at('Rectum', 266, 334, 174, 328), at('Anus', 222, 360, 168, 351),
    ],
  },
  {
    ...base, id: 'ear', name: 'Human ear', topic: 'Human body', tags: 'hearing cochlea eardrum ossicles balance school', height: 264,
    draw(p) {
      p.tube('M188,140 C198,160 214,178 244,196', 11);
      p.path('M62,100 C48,54 8,60 8,104 C8,134 22,142 24,158 C26,182 52,184 54,162 C54,152 60,148 66,138', { w: 3 });
      p.path('M48,98 C40,74 20,80 22,104 C24,122 36,124 36,140', { w: 2 });
      p.path('M62,100 C96,106 128,98 166,100 M66,138 C100,130 134,140 172,138', { w: 2.8 });
      p.path('M165,96 Q176,118 172,142', { w: 5 });
      p.path('M173,118 L180,92 M180,92 L198,96 L204,114 M204,114 L218,108 M204,114 L218,122 M219,104 V126', { w: 3.6 });
      p.path('M166,100 C172,74 214,74 222,96 M172,140 C190,146 214,142 222,130', { w: 2 });
      p.ellipse(244, 78, 22, 11, -24, { w: 3 }); p.ellipse(262, 76, 10, 23, 16, { w: 3 }); p.ellipse(250, 96, 20, 8, 8, { w: 3, fill: 'white' });
      p.path('M224,104 C224,96 262,96 270,108 C300,106 312,132 302,150 C292,170 252,168 250,146 C250,128 284,124 284,144 C284,156 266,156 268,144', { w: 3.2 });
      p.path('M224,104 V130 C232,138 242,138 250,142', { w: 3.2 });
      p.tube('M300,128 C316,120 330,116 356,116', 12);
    },
    labels: [at('Outer ear', 0, 34, 22, 72), at('Ear bones', 100, 58, 188, 92), at('Semicircular\ncanals', 188, 22, 250, 58), at('Nerve', 280, 76, 326, 112), at('Ear canal', 62, 200, 112, 120), at('Eardrum', 116, 232, 172, 134), at('Eustachian\ntube', 190, 232, 226, 188), at('Cochlea', 278, 206, 284, 166)],
  },
  {
    ...base, id: 'kidney', name: 'Kidney', topic: 'Human body', tags: 'renal cortex medulla ureter excretion urine school', height: 296,
    draw(p) {
      p.tube('M224,104 C204,104 192,120 158,126', 9); p.tube('M224,126 C206,126 194,138 158,140', 12);
      p.tube('M164,156 C188,160 186,190 186,290', 16);
      p.path('M116,14 C40,4 6,70 8,146 C10,226 46,286 116,276 C168,268 184,214 166,188 C152,168 152,122 166,102 C184,72 168,20 116,14 Z', { w: 3.4 });
      p.path('M112,46 C62,40 36,86 36,146 C36,206 66,252 112,244', { w: 1.6, dash: [6, 5] });
      for (const deg of [-78, -112, -146, 180, 146, 112, 78]) {
        const a = (deg * Math.PI) / 180;
        const spot = (r: number, turn: number): [number, number] => [112 + Math.cos(a + turn) * r * 0.76, 146 + Math.sin(a + turn) * r];
        const [p1, p2, tip] = [spot(96, -0.21), spot(96, 0.21), spot(54, 0)];
        p.path(`M${p1} L${tip} L${p2} Q${spot(106, 0)} ${p1} Z`, { w: 2.2 });
        for (const k of [-0.09, 0, 0.09]) p.line([spot(92, k), spot(66, k * 0.5)], { w: 1.2 });
      }
      p.path('M170,146 C152,142 146,112 120,102 M168,164 C152,168 146,186 120,194 M120,102 C108,104 110,116 100,122 C88,128 92,138 86,146 C92,156 88,166 100,172 C110,178 108,190 120,194', { w: 2.6 });
    },
    labels: column(238, 34, 36, [['Cortex', 136, 34], ['Capsule', 170, 66], ['Artery', 210, 104], ['Vein', 210, 126], ['Pelvis', 136, 148], ['Medulla\n(pyramids)', 128, 226], ['Ureter', 194, 256]]),
  },
  {
    ...base, id: 'skin', name: 'Skin', topic: 'Human body', tags: 'epidermis dermis sweat gland hair touch school', height: 300,
    draw(p) {
      p.path('M6,36 H60 M76,36 H148 M160,36 H212 V286 H6 V36', { w: 3 });
      p.path('M6,66 C20,78 34,60 48,70 C56,76 62,72 66,70 M84,70 C100,80 114,60 128,70 C138,76 146,72 150,68 M160,68 C176,60 194,78 212,68', { w: 2.4 });
      p.path('M6,216 C40,206 70,226 104,216 C140,206 176,226 212,216', { w: 2 });
      for (const [x, y, r] of [[26, 238, 14], [54, 244, 14], [82, 238, 13], [110, 246, 15], [140, 238, 13], [168, 246, 14], [196, 238, 13], [38, 270, 13], [70, 270, 13], [128, 272, 12], [154, 270, 13], [186, 270, 14]]) p.circle(x, y, r, { w: 1.8 });
      p.path('M44,4 L92,176', { w: 4.4 });
      p.path('M60,36 L86,170 C82,190 104,192 100,172 L76,36', { w: 2.2 });
      p.path('M88,104 C96,92 116,96 112,110 C120,118 108,130 100,124 C94,126 92,120 90,114 Z', { fill: 'white' });
      p.path('M154,36 C146,52 162,64 154,82 C146,98 162,112 154,132 V152', { w: 2.4 });
      p.path('M154,150 C134,150 134,168 152,168 C176,168 176,184 154,184 C130,184 132,200 152,200 C174,200 176,188 170,178', { w: 5 });
      p.path('M212,150 C196,146 190,130 192,104 M192,104 l-6,-12 M192,104 l0,-14 M192,104 l7,-11', { w: 2 });
    },
    labels: [at('Hair', 86, 16, 52, 18), ...column(238, 30, 33, [['Sweat pore', 156, 34], ['Epidermis', 204, 52], ['Nerve ending', 199, 92], ['Oil gland', 113, 110], ['Dermis', 180, 128], ['Sweat gland', 172, 172], ['Hair root', 100, 184], ['Fat', 206, 246]])],
  },
  {
    ...base, id: 'brain', name: 'Human brain', topic: 'Human body', tags: 'cerebrum cerebellum lobes nervous system school', height: 292,
    draw(p) {
      p.tube('M140,152 C146,190 152,220 150,286', 26);
      p.path('M150,176 C166,152 226,150 236,176 C240,204 200,216 166,204 Z', { fill: 'white', w: 3 });
      p.path('M160,184 C186,168 210,168 234,178 M162,194 C188,182 214,182 234,190 M170,204 C190,194 210,196 226,200', { w: 1.8 });
      p.path('M22,118 C12,60 64,14 134,14 C204,14 256,54 250,108 C248,138 222,152 190,150 C166,148 152,144 134,156 C108,172 62,170 42,150 C30,140 24,130 22,118 Z', { fill: 'white', w: 3.6 });
      p.path('M112,17 C116,44 102,62 104,99 M44,112 C68,122 88,102 104,99 C130,94 150,102 168,96 M198,28 C178,56 186,82 168,96 C176,118 188,136 188,149', { w: 2.4 });
    },
    labels: [center('Frontal\nlobe', 65, 68), center('Parietal\nlobe', 144, 54), center('Occipital\nlobe', 213, 104, 17), center('Temporal lobe', 104, 140), at('Cerebellum', 266, 182, 234, 188), at('Brain stem', 226, 240, 162, 226), at('Spinal cord', 22, 272, 138, 272)],
  },
  {
    ...base, id: 'blood-cells', name: 'Blood cells', topic: 'Human body', tags: 'red white platelets haemoglobin immunity school', height: 316,
    draw(p) {
      p.circle(88, 62, 40, { w: 3 }); p.path('M66,62 a22,17 0 1 0 44,0 a22,17 0 1 0 -44,0', { w: 1.8 });
      p.circle(272, 62, 44, { w: 3 });
      for (const [x, y] of [[256, 46], [284, 48], [292, 74], [264, 80]]) p.circle(x, y, 12, { w: 0, fill: 'black' });
      p.path('M256,46 L284,48 L292,74 L264,80', { w: 5 });
      p.dots([[242, 66], [274, 64], [250, 92], [286, 94], [302, 56], [270, 28], [242, 34]], 1.8);
      p.circle(88, 220, 38, { w: 3 }); p.circle(91, 218, 27, { w: 0, fill: 'black' });
      for (const [x, y, r] of [[246, 206, 10], [276, 198, 8], [298, 218, 11], [264, 230, 9], [286, 240, 7]]) p.path(`M${x - r},${y} L${x - r * 0.4},${y - r} L${x + r * 0.7},${y - r * 0.7} L${x + r},${y + r * 0.3} L${x + r * 0.2},${y + r} L${x - r * 0.7},${y + r * 0.6} Z`, { w: 2.4 });
      for (const [t, x, y] of [['carries oxygen', 88, 144], ['swallows germs', 272, 144], ['makes antibodies', 88, 304], ['help blood clot', 272, 304]] as const) p.text(t, x, y, { size: 17 });
    },
    labels: [center('Red blood cell', 88, 124, 20), center('Neutrophil', 272, 124, 20), center('Lymphocyte', 88, 284, 20), center('Platelets', 272, 284, 20)],
  },
  {
    ...base, id: 'circulation', name: 'Blood circulation', topic: 'Human body', tags: 'double circulation heart lungs artery vein school', height: 366,
    draw(p) {
      p.arrow([[92, 326], [30, 326], [30, 152], [106, 152]], { w: 3 });
      p.erase('M80,140 V164', 12);
      p.arrow([[110, 224], [80, 224], [80, 36], [108, 36]], { w: 3 });
      p.arrow([[252, 36], [280, 36], [280, 152], [254, 152]], { w: 3 });
      p.arrow([[250, 224], [332, 224], [332, 326], [270, 326]], { w: 3 });
      p.rect(110, 12, 140, 48, 22, { fill: 'white', w: 3 }); p.rect(92, 302, 176, 48, 22, { fill: 'white', w: 3 });
      p.rect(110, 118, 140, 138, 18, { fill: 'white', w: 3.4 }); p.path('M180,118 V256', { w: 5 }); p.path('M110,186 H132 M158,186 H202 M228,186 H250', { w: 3 });
      p.arrow([[145, 176], [145, 200]], { w: 2.2 }); p.arrow([[215, 176], [215, 200]], { w: 2.2 });
    },
    labels: [center('Lungs', 180, 43, 21), center('Rest of body', 180, 333, 21), center('Right\natrium', 145, 142, 16), center('Left\natrium', 215, 142, 16), center('Right\nventricle', 146, 222, 16), center('Left\nventricle', 215, 222, 16), center('Pulmonary\nartery', 38.5, 84, 16), center('Pulmonary\nvein', 321.5, 84, 16), center('Vena cava', 74, 286, 17), center('Aorta', 300, 286, 17)],
  },
  {
    ...base, id: 'reflex-arc', name: 'Reflex arc', topic: 'Human body', tags: 'nervous system stimulus spinal cord neuron motor sensory school', height: 262,
    draw(p) {
      p.ellipse(290, 122, 62, 54, 0, { w: 3 });
      p.path('M268,84 C276,104 274,112 290,114 C306,112 304,104 312,84 C324,92 316,116 312,124 C322,140 326,152 314,162 C302,164 304,136 290,134 C276,136 278,164 266,162 C254,152 258,140 268,124 C264,116 256,92 268,84 Z', { w: 2 });
      p.path('M10,40 H52 V92 H10', { w: 2.6 }); p.path('M14,54 l10,6 l-10,6 M14,72 l10,6 l-10,6', { w: 2 });
      p.arrow([[52, 66], [130, 66]], { w: 3 }); p.path('M130,66 H190 C226,66 240,92 268,98', { w: 3 }); p.path('M170,66 V48', { w: 3 }); p.circle(170, 42, 9, { w: 0, fill: 'black' });
      p.path('M268,98 L286,124 L268,148', { w: 2.6 }); p.circle(286, 124, 6, { w: 0, fill: 'black' });
      p.circle(268, 150, 8, { w: 0, fill: 'black' });
      p.arrow([[262, 152], [220, 186], [106, 186]], { w: 3 });
      p.path('M10,186 C30,160 78,160 102,186 C78,212 30,212 10,186 Z', { w: 2.8 }); p.path('M26,176 C46,170 66,170 86,176 M22,186 H90 M26,196 C46,202 66,202 86,196', { w: 1.6 });
    },
    labels: [at('Receptor\nin the skin', 0, 14, 40, 44), at('Sensory neuron', 98, 104, 108, 70), at('Cell body', 154, 24, 168, 34), at('Spinal cord', 252, 50, 296, 70), at('Relay neuron', 250, 206, 284, 130), at('Motor neuron', 116, 224, 180, 190), at('Muscle', 24, 236, 52, 206)],
  },
  {
    ...base, id: 'sarcomere', name: 'Muscle sarcomere', topic: 'Human body', tags: 'actin myosin contraction muscle fibre college advanced', height: 268,
    draw(p) {
      for (const x of [50, 310]) p.path(`M${x},84 l-5,12 l10,12 l-10,12 l10,12 l-10,12 l5,12`, { w: 3.4 });
      for (const y of [92, 120, 148]) p.path(`M4,${y} H150 M210,${y} H356`, { w: 2.6 });
      for (const y of [106, 134]) { p.path(`M100,${y} H260`, { w: 6 }); for (const x of [108, 122, 136, 224, 238, 252]) p.path(`M${x},${y} l${x < 180 ? -5 : 5},-8 M${x},${y} l${x < 180 ? -5 : 5},8`, { w: 2 }); }
      p.path('M180,86 V154', { w: 2.4 });
      bracket(p, 4, 96, 60, false); bracket(p, 100, 260, 60, false); bracket(p, 152, 208, 178, true);
      p.arrow([[52, 222], [308, 222]], { w: 2, both: true });
    },
    labels: [center('I band', 50, 50), center('A band', 180, 50), at('Z line', 288, 34, 310, 84), center('H zone', 180, 198), center('One sarcomere', 180, 246), at('Actin (thin)', 0, 198, 26, 149), at('Myosin\n(thick)', 272, 186, 246, 136)],
  },
];

const cells: Diagram[] = [
  {
    ...base, id: 'mitochondrion', name: 'Mitochondrion', topic: 'Cells', tags: 'cristae matrix respiration atp organelle college', height: 224,
    draw(p) {
      p.path('M10,110 C10,50 60,26 112,26 C166,26 212,52 212,110 C212,168 166,194 112,194 C60,194 10,170 10,110 Z', { w: 3.4 });
      p.path('M20,110 C20,72 40,50 62,42 V108 C62,118 74,118 74,108 V38 C82,36 90,36 96,36 V92 C96,102 108,102 108,92 V36 H128 V112 C128,122 140,122 140,112 V38 C150,40 158,42 164,45 V92 C164,102 176,102 176,92 V52 C194,66 202,86 202,110 C202,140 188,160 172,170 V140 C172,130 160,130 160,140 V177 C150,181 140,183 132,184 V150 C132,140 120,140 120,150 V184 H98 V128 C98,118 86,118 86,128 V182 C76,180 66,177 58,173 V146 C58,136 46,136 46,146 V166 C28,152 20,134 20,110 Z', { w: 2.4 });
      p.dots([[36, 100], [84, 74], [118, 118], [150, 74], [184, 128], [148, 160], [110, 134], [74, 150], [34, 132]], 2.6);
      p.circle(182, 104, 7, { w: 1.8 });
    },
    labels: column(236, 40, 34, [['Outer\nmembrane', 180, 46], ['Inner\nmembrane', 196, 82], ['DNA', 189, 106], ['Matrix', 188, 144], ['Crista (fold)', 172, 146]]),
  },
  {
    ...base, id: 'chloroplast', name: 'Chloroplast', topic: 'Cells', tags: 'granum thylakoid stroma photosynthesis organelle college', height: 232,
    draw(p) {
      p.path('M8,112 C8,48 58,18 112,18 C166,18 214,48 214,112 C214,176 166,206 112,206 C58,206 8,176 8,112 Z', { w: 3.2 });
      p.path('M17,112 C17,56 62,27 112,27 C162,27 205,56 205,112 C205,168 162,197 112,197 C62,197 17,168 17,112 Z', { w: 2 });
      for (const [x, y, n] of [[52, 72, 5], [112, 52, 5], [168, 78, 5], [62, 128, 6], [130, 122, 6]]) for (let i = 0; i < n; i++) p.rect(x - 18, y + i * 8, 36, 7, 3.5, { w: 2, fill: 'white' });
      p.path('M70,84 H94 M130,76 L150,90 M70,100 V128 M80,148 H112 M148,130 L152,116', { w: 2.4 });
      p.ellipse(108, 182, 13, 6, 0, { w: 2 }); p.dots([[36, 118], [96, 108], [186, 126], [40, 158], [150, 40]], 2.2);
    },
    labels: column(238, 28, 32, [['Outer\nmembrane', 178, 42], ['Inner\nmembrane', 200, 86], ['Thylakoid', 186, 98], ['Stroma', 194, 132], ['Granum', 148, 160], ['Starch grain', 121, 182]]),
  },
  {
    ...base, id: 'cell-membrane', name: 'Cell membrane', topic: 'Cells', tags: 'phospholipid bilayer fluid mosaic protein channel college', height: 268,
    draw(p) {
      const lipid = (x: number) => { p.circle(x, 92, 7, { w: 2.2 }); p.circle(x, 160, 7, { w: 2.2 }); p.path(`M${x - 3},99 q-3,6 0,12 t0,12 M${x + 3},99 q3,6 0,12 t0,12 M${x - 3},153 q-3,-6 0,-12 t0,-12 M${x + 3},153 q3,-6 0,-12 t0,-12`, { w: 1.6 }); };
      for (let x = 12; x < 356; x += 16.8) if ((x < 80 || x > 152) && (x < 172 || x > 188) && (x < 236 || x > 276)) lipid(x);
      p.path('M90,82 C98,74 106,82 108,92 V160 C106,170 98,178 90,170 C82,150 82,102 90,82 Z M140,82 C132,74 124,82 122,92 V160 C124,170 132,178 140,170 C148,150 148,102 140,82 Z', { w: 2.6 });
      p.path('M246,84 C256,74 268,84 268,100 C264,128 266,150 262,170 C254,178 246,172 246,160 C240,136 242,110 246,84 Z', { w: 2.6 });
      p.path('M256,78 V62 M256,62 l-12,-10 M256,62 l12,-10', { w: 2 }); for (const [x, y] of [[256, 66], [242, 50], [270, 50], [234, 42], [278, 42]]) p.circle(x, y, 4.6, { w: 1.8, fill: 'white' });
      p.path('M179,104 l6,8 v14 l-6,6 l-6,-6 v-14 Z', { fill: 'black' });
      p.arrow([[115, 52], [115, 78]], { w: 2 });
    },
    labels: [center('Outside the cell', 62, 20, 17), at('Channel\nprotein', 60, 212, 100, 168), at('Sugar chain', 268, 24, 262, 46), at('Head', 280, 72, 331, 86), at('Tail', 280, 206, 331, 142), at('Protein', 196, 232, 254, 168), at('Cholesterol', 140, 206, 179, 126), center('Inside the cell', 300, 260, 17)],
  },
  {
    ...base, id: 'amoeba', name: 'Amoeba', topic: 'Microbes', tags: 'protist pseudopodia single cell school', height: 270,
    draw(p) {
      p.path('M60,70 C40,60 34,24 56,18 C80,14 78,50 98,54 C120,58 126,20 150,24 C176,30 156,66 166,80 C178,94 212,84 212,110 C210,132 176,124 170,142 C164,164 190,184 178,206 C162,226 140,190 122,190 C100,190 104,240 78,244 C50,244 64,200 54,184 C44,170 8,182 8,154 C10,130 44,140 50,120 C54,102 74,84 60,70 Z', { w: 3.2 });
      p.path('M70,80 C64,60 50,48 58,36 C66,42 80,62 100,66 C124,68 134,44 146,40 C150,52 142,72 152,88 C164,102 188,96 196,108 C184,116 164,116 156,134 C150,156 166,176 164,194 C150,190 138,176 120,178 C98,180 92,216 78,226 C70,214 74,190 62,174 C52,164 34,166 26,156 C36,150 58,146 64,126 C68,108 78,96 70,80 Z', { w: 1.4, dash: [5, 5] });
      p.circle(112, 112, 17, { w: 2.6 }); p.dots([[112, 112]], 6);
      p.circle(134, 150, 12, { w: 2.4 });
      p.circle(88, 146, 10, { w: 2.2 }); p.path('M83,146 h10 M88,141 v10', { w: 1.8 });
      p.dots([[94, 84], [126, 80], [148, 112], [100, 170], [76, 190], [66, 154], [110, 140], [160, 100], [142, 178]], 1.9);
    },
    labels: column(238, 40, 35, [['Pseudopodium', 162, 36], ['Nucleus', 128, 106], ['Cell membrane', 206, 122], ['Contractile\nvacuole', 146, 150], ['Food vacuole', 97, 151], ['Cytoplasm', 76, 206]]),
  },
  {
    ...base, id: 'paramecium', name: 'Paramecium', topic: 'Microbes', tags: 'protist cilia single cell school college', height: 300,
    draw(p) {
      const outline: [number, number][] = [];
      for (let i = 0; i < 64; i++) { const a = (i / 64) * Math.PI * 2; const wide = 58 + 12 * Math.sin(a); outline.push([108 + Math.cos(a) * wide + Math.sin(a) * -8, 148 + Math.sin(a) * 128]); }
      outline.forEach(([x, y]) => { const [dx, dy] = [(x - 108) / 58, (y - 148) / 128]; const k = 11 / Math.hypot(dx, dy); p.path(`M${x},${y} l${dx * k},${dy * k}`, { w: 1.6 }); });
      p.line([...outline, outline[0]], { w: 3.2 });
      p.path('M170,120 C146,128 134,146 130,168 C142,172 152,160 164,156', { w: 2.4 });
      p.path('M84,124 C104,112 122,128 116,150 C112,168 88,172 82,154 C78,142 76,130 84,124 Z', { w: 2.6 });
      p.circle(124, 146, 6, { w: 0, fill: 'black' });
      for (const y of [66, 226]) { p.circle(108, y, 9, { w: 2.2 }); for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; p.path(`M${108 + Math.cos(a) * 12},${y + Math.sin(a) * 12} l${Math.cos(a) * 9},${Math.sin(a) * 9}`, { w: 1.8 }); } }
      for (const [x, y] of [[78, 96], [134, 196], [76, 196]]) { p.circle(x, y, 8, { w: 2 }); p.dots([[x - 2, y], [x + 3, y + 2]], 1.8); }
    },
    labels: column(238, 36, 34, [['Cilia', 146, 36], ['Contractile\nvacuole', 117, 68], ['Mouth groove', 150, 130], ['Small nucleus', 130, 147], ['Large nucleus', 113, 158], ['Food vacuole', 142, 197], ['Cell membrane', 146, 254]]),
  },
];

const leafShape = 'M0,0 C10,-20 40,-24 62,0 C40,24 10,20 0,0 Z M0,0 H54';
const plants: Diagram[] = [
  {
    ...base, id: 'plant-parts', name: 'Parts of a plant', topic: 'Plants', tags: 'root stem leaf flower bud school', height: 360,
    draw(p) {
      p.path('M106,72 V226 M116,72 V226', { w: 2.8 });
      for (let i = 0; i < 6; i++) p.at(111, 46, i * 60, () => p.ellipse(0, -20, 9, 15, 0, { fill: 'white' }));
      p.circle(111, 46, 9, { fill: 'black' });
      p.at(116, 128, -24, () => p.path(leafShape, { w: 2.6, fill: 'white' })); p.at(106, 166, 204, () => p.path(leafShape, { w: 2.6, fill: 'white' })); p.at(116, 200, -18, () => p.path(leafShape, { w: 2.6, fill: 'white' }));
      p.path('M106,112 L88,96', { w: 2.6 }); p.ellipse(82, 90, 7, 12, -40, { fill: 'white' });
      p.path('M10,228 H102 M120,228 H212', { w: 3.4 }); p.dots([[24, 242], [48, 238], [176, 240], [200, 246], [156, 246], [68, 250]], 2);
      p.path('M106,226 C106,270 110,310 111,346 C112,310 116,270 116,226', { w: 2.8 });
      p.path('M108,254 C88,262 72,262 52,278 M109,280 C92,290 78,296 66,314 M114,262 C134,270 150,268 172,284 M113,292 C130,300 142,306 152,322 M72,266 L62,264 M150,272 L160,266 M80,296 L68,292', { w: 2.2 });
    },
    labels: column(238, 40, 35, [['Flower', 140, 46], ['Bud', 90, 84], ['Leaf', 168, 104], ['Node', 118, 128], ['Stem', 117, 168], ['Soil', 206, 229], ['Side root', 160, 277], ['Main root', 113, 316]]),
  },
  {
    ...base, id: 'seed', name: 'Bean seed', topic: 'Plants', tags: 'cotyledon radicle plumule germination dicot school', height: 250,
    draw(p) {
      p.path('M60,24 C130,2 206,56 206,128 C206,198 140,238 82,224 C40,212 26,176 44,150 C58,130 58,116 44,98 C24,72 30,34 60,24 Z', { w: 4 });
      p.path('M66,36 C128,18 194,64 194,128 C194,190 136,226 86,212 C52,202 42,176 56,156 C72,132 72,112 56,92 C40,70 42,44 66,36 Z', { w: 2 });
      p.path('M62,130 C74,116 86,100 104,96 C100,82 112,72 128,74 C126,88 118,98 108,100 C120,102 132,96 138,104 C130,114 114,114 104,108 C92,114 82,130 78,146 C74,158 60,164 54,158 C52,148 56,138 62,130 Z', { w: 2.6, fill: 'white' });
      p.path('M40,112 L30,116 L30,132 L42,138', { w: 4 });
    },
    labels: column(238, 44, 38, [['Seed coat', 190, 76], ['First leaves\n(plumule)', 128, 82], ['Food store\n(cotyledon)', 166, 150], ['First root\n(radicle)', 68, 150]]).concat([at('Scar (hilum)', 0, 242, 30, 132)]),
  },
  {
    ...base, id: 'stem-section', name: 'Inside a dicot stem', topic: 'Plants', tags: 'cross section xylem phloem cambium vascular bundle college', height: 250,
    draw(p) {
      p.circle(112, 122, 104, { w: 4 }); p.circle(112, 122, 95, { w: 1.8 }); p.circle(112, 122, 72, { w: 1.6, dash: [6, 5] });
      for (let i = 0; i < 8; i++) p.at(112, 122, i * 45 + 22.5, () => {
        p.path('M-13,-66 C-13,-78 13,-78 13,-66 V-62 H-13 Z', { w: 2.2, fill: 'black' });
        p.path('M-15,-57 H15', { w: 2.4 });
        p.path('M-13,-52 H13 L7,-32 H-7 Z', { w: 2.2, fill: 'white' });
        for (const [x, y] of [[-6, -46], [6, -46], [0, -38]]) p.circle(x, y, 3.6, { w: 1.8 });
      });
      for (const [x, y] of [[104, 112], [120, 116], [110, 130], [124, 132], [98, 126]]) p.circle(x, y, 6, { w: 1.4 });
    },
    labels: column(238, 40, 35, [['Epidermis', 188, 50], ['Cortex', 184, 78], ['Phloem', 176, 96], ['Cambium', 166, 101], ['Xylem', 150, 106], ['Pith', 124, 122]]),
  },
  {
    ...base, id: 'photosynthesis', name: 'Photosynthesis', topic: 'Plants', tags: 'sunlight carbon dioxide water oxygen glucose leaf school', height: 330,
    draw(p) {
      p.circle(52, 50, 24, { w: 3 }); for (let i = 0; i < 12; i++) p.at(52, 50, i * 30, () => p.path('M31,0 H42', { w: 3 }));
      for (const [x, y] of [[96, 74], [82, 92]]) p.arrow([[x, y], [x + 44, y + 38]], { w: 2.4 });
      p.at(150, 180, -24, () => p.path('M0,0 C20,-54 120,-62 164,0 C120,56 20,50 0,0 Z M0,0 H150 M36,0 L60,-26 M72,0 L98,-28 M108,0 L130,-20 M36,0 L60,24 M72,0 L98,24 M108,0 L130,18', { w: 3, fill: 'white' }));
      p.path('M150,180 C140,188 134,204 134,268', { w: 5 });
      p.arrow([[38, 180], [122, 176]], { w: 3 }); p.arrow([[300, 176], [330, 220]], { w: 3 }); p.arrow([[112, 266], [112, 214]], { w: 3 });
      p.path('M80,270 H190', { w: 3 }); p.path('M134,270 C128,282 116,284 104,290 M134,270 C138,284 150,284 164,290 M134,270 V292', { w: 2.2 });
    },
    labels: [{ text: 'Sunlight', x: 104, y: 44 }, { text: 'Carbon\ndioxide in', x: 0, y: 208 }, { text: 'Oxygen out', x: 262, y: 244 }, { text: 'Water in', x: 32, y: 262 }, { text: 'Sugar made here', x: 218, y: 74, to: [232, 134] }, center('carbon dioxide + water → glucose + oxygen', 180, 320, 18)],
  },
];

const icon = (p: Pen, id: string, x: number, y: number, size: number) => p.at(x - size / 2, y - size / 2, 0, () => { p.ctx.fillStyle = '#000'; p.ctx.fill(new Path2D(graphicOf(id).path)); }, size / 256);
const chain = [['Grass', 'producer'], ['Grasshopper', 'eats plants'], ['Frog', 'eats insects'], ['Snake', 'eats small animals'], ['Eagle', 'top predator']];
const living: Diagram[] = [
  {
    ...base, id: 'food-chain', name: 'Food chain', topic: 'Ecology', tags: 'producer consumer predator energy ecosystem school', height: 336,
    draw(p) {
      chain.forEach(([, role], i) => {
        const y = 288 - i * 70;
        p.rect(20, y, 150, 42, 8, { w: 2.8 });
        p.text(role, 188, y + 27, { size: 19, align: 'left' });
        if (i) p.arrow([[95, y + 68], [95, y + 45]], { w: 3 });
      });
    },
    labels: chain.map(([name], i) => center(name, 95, 316 - i * 70, 21)),
  },
  {
    ...base, id: 'carbon-cycle', name: 'Carbon cycle', topic: 'Ecology', tags: 'carbon dioxide respiration combustion fossil fuel climate school', height: 330,
    draw(p) {
      p.arrow([[74, 176], [92, 62]], { w: 2.8 });
      p.arrow([[122, 62], [104, 172]], { w: 2.8 }); p.arrow([[196, 172], [196, 62]], { w: 2.8 }); p.arrow([[312, 172], [284, 62]], { w: 2.8 });
      p.arrow([[124, 196], [150, 196]], { w: 2.8 }); p.arrow([[70, 218], [120, 262]], { w: 2.8 }); p.arrow([[196, 218], [186, 262]], { w: 2.8 }); p.arrow([[246, 268], [296, 218]], { w: 2.8 });
      p.rect(60, 14, 240, 46, 20, { fill: 'white', w: 3 });
      p.rect(8, 176, 114, 42, 6, { fill: 'white', w: 2.8 }); p.rect(152, 176, 88, 42, 6, { fill: 'white', w: 2.8 }); p.rect(260, 176, 94, 42, 6, { fill: 'white', w: 2.8 });
      p.rect(80, 266, 200, 46, 6, { fill: 'white', w: 2.8 });
    },
    labels: [center('Carbon dioxide in air', 180, 43, 21), center('Plants', 65, 204, 20), center('Animals', 196, 204, 20), center('Factories', 307, 204, 20), center('Dead matter and\nfossil fuels', 180, 284, 18), { text: 'breathing\nout', x: 4, y: 104, size: 16 }, { text: 'photo-\nsynthesis', x: 122, y: 132, size: 16 }, { text: 'breathing\nout', x: 204, y: 100, size: 16 }, center('burning', 332, 112, 16)],
  },
  {
    ...base, id: 'butterfly-life-cycle', name: 'Butterfly life cycle', topic: 'Animals', tags: 'metamorphosis egg caterpillar larva pupa adult school', height: 340,
    draw(p) {
      icon(p, 'butterfly', 180, 48, 84);
      p.at(270, 152, 10, () => p.path('M0,0 C12,-26 52,-30 76,0 C52,30 12,26 0,0 Z M0,0 H66', { w: 2.4 })); for (const [x, y] of [[300, 148], [310, 156], [318, 148], [308, 142]]) p.circle(x, y, 4.4, { w: 1.8, fill: 'white' });
      for (let i = 0; i < 6; i++) { const x = 136 + i * 17; p.circle(x, 282 - Math.sin((i / 5) * Math.PI) * 12, 11, { w: 2.6, fill: 'white' }); p.path(`M${x},${293 - Math.sin((i / 5) * Math.PI) * 12} v7`, { w: 2 }); }
      p.dots([[225, 279]], 2.4); p.path('M224,271 l5,-10 M229,272 l10,-7', { w: 2 });
      p.path('M22,112 H98', { w: 4 }); p.path('M58,112 V122 C40,130 38,160 58,186 C80,160 78,130 58,122 M46,138 H72 M46,150 H71 M50,164 H67', { w: 2.6 });
      p.arrow([[228, 54], [280, 76], [300, 112]], { w: 3 }); p.arrow([[302, 216], [288, 250], [250, 268]], { w: 3 }); p.arrow([[116, 270], [78, 250], [62, 218]], { w: 3 }); p.arrow([[60, 96], [82, 68], [130, 52]], { w: 3 });
    },
    labels: [center('Adult', 180, 108, 21), center('Eggs', 306, 204, 21), center('Larva (caterpillar)', 180, 326, 21), center('Pupa', 58, 208, 21)],
  },
  {
    ...base, id: 'insect', name: 'Parts of an insect', topic: 'Animals', tags: 'grasshopper head thorax abdomen antenna wing school', height: 262,
    draw(p) {
      p.path('M84,112 C96,92 142,92 152,112 C152,138 96,142 84,130 Z', { w: 2.8 });
      p.path('M150,108 C200,98 280,112 332,136 C286,150 200,152 150,136 Z', { w: 2.8 }); for (let i = 0; i < 6; i++) p.path(`M${180 + i * 24},${107 + i * 3} q-6,18 0,${38 - i * 3}`, { w: 1.6 });
      p.path('M84,106 C64,90 34,98 32,122 C32,142 58,150 86,134', { w: 2.8, fill: 'white' }); p.circle(52, 112, 8, { w: 0, fill: 'black' });
      p.path('M42,102 C36,76 24,60 6,52 M52,98 C52,74 46,54 34,40', { w: 2.4 }); p.path('M36,136 l-6,8 M46,142 l-2,9', { w: 2 });
      p.path('M118,96 C170,60 270,66 344,104 C280,110 190,112 126,108 Z', { w: 2.6, fill: 'white' }); p.path('M136,100 C190,82 260,84 316,100', { w: 1.6 });
      p.path('M98,136 L84,172 L62,196 M118,138 L118,176 L102,200', { w: 3.2 }); p.path('M140,134 L214,66 L246,196 L228,200', { w: 4 }); p.path('M140,134 L214,66', { w: 7 });
    },
    labels: [at('Antenna', 48, 30, 40, 58), at('Wing', 288, 52, 290, 78), at('Eye', 0, 176, 50, 119), at('Head', 84, 238, 74, 134), at('Thorax', 64, 78, 112, 104), at('Abdomen', 266, 214, 286, 144), at('Jumping leg', 140, 36, 212, 64), at('Leg', 142, 214, 119, 172)],
  },
];

const molecules: Diagram[] = [
  {
    ...base, id: 'antibody', name: 'Antibody', topic: 'Molecules', tags: 'immunoglobulin antigen immune heavy light chain college advanced', height: 280,
    draw(p) {
      const arm = (s: 1 | -1) => {
        const x = (n: number) => 110 + s * n;
        p.path(`M${x(9)},262 V136 L${x(62)},36`, { w: 9 });
        p.path(`M${x(36)},138 L${x(84)},48`, { w: 9 });
        p.erase(`M${x(9)},256 V136 L${x(60)},40`, 4.4); p.erase(`M${x(38)},134 L${x(82)},52`, 4.4);
        p.path(`M${x(20)},118 L${x(42)},128`, { w: 2.2 });
        p.path(`M${x(64)},30 L${x(74)},16 L${x(92)},26 L${x(86)},42`, { w: 2.4, fill: 'white' });
        p.path(`M${x(33)},84 L${x(62)},100`, { w: 1.6, dash: [4, 4] });
      };
      arm(1); arm(-1);
      p.path('M101,150 H119 M101,164 H119', { w: 2.2 });
    },
    labels: column(238, 24, 38, [['Antigen', 200, 28], ['Binding site', 184, 46], ['Variable\nregion', 176, 76], ['Light chain', 162, 108], ['Heavy chain', 121, 178], ['Constant\nregion', 120, 226]]),
  },
  {
    ...base, id: 'enzyme', name: 'How an enzyme works', topic: 'Molecules', tags: 'lock and key active site substrate product college', height: 292,
    draw(p) {
      const enzyme = (x: number, y: number) => p.path(`M${x},${y} H${x + 28} L${x + 40},${y + 24} H${x + 64} V${y} H${x + 100} C${x + 116},${y + 30} ${x + 104},${y + 62} ${x + 50},${y + 62} C${x - 4},${y + 62} ${x - 14},${y + 30} ${x},${y} Z`, { w: 3 });
      enzyme(24, 60);
      p.path('M55,16 L66,40 H86 V16 Z', { fill: 'black' });
      p.arrow([[106, 24], [106, 50]], { w: 2.4 });
      enzyme(224, 60); p.path('M255,62 L266,81 H285 V62 Z', { fill: 'black' });
      p.arrow([[152, 92], [202, 92]], { w: 3 }); p.arrow([[276, 134], [276, 176], [232, 196]], { w: 3 });
      enzyme(108, 198); p.path('M126,152 L137,176 H146 V152 Z', { fill: 'black' }); p.path('M162,152 V176 H174 V152 Z', { fill: 'black' });
    },
    labels: [at('Substrate', 114, 16, 84, 24), at('Active site', 118, 56, 82, 78), center('Enzyme', 76, 114), center('They fit together', 276, 44, 17), at('Products', 24, 170, 124, 160), center('Enzyme, unchanged', 160, 282, 18)],
  },
  {
    ...base, id: 'protein-synthesis', name: 'From DNA to protein', topic: 'Molecules', tags: 'central dogma transcription translation mrna ribosome gene college', height: 350,
    draw(p) {
      const strand = (y: number, letters: string, down: boolean) => { p.path(`M28,${y} H244`, { w: 4 }); [...letters].forEach((c, i) => { p.path(`M${42 + i * 23},${y} v${down ? 10 : -10}`, { w: 2 }); p.text(c, 42 + i * 23, y + (down ? 26 : -14), { size: 17, bold: true }); }); };
      p.rect(6, 6, 348, 172, 24, { w: 2, dash: [8, 6] });
      strand(40, 'TACAAACCG', true);
      p.arrow([[136, 78], [136, 118]], { w: 3 });
      strand(162, 'AUGUUUGGC', false);
      p.arrow([[136, 188], [136, 226]], { w: 3 });
      p.path('M30,268 C30,236 112,236 112,268 C112,276 30,276 30,268 Z M40,280 H102 C102,298 40,298 40,280 Z', { w: 2.8 });
      for (const [i, t] of ['Met', 'Phe', 'Gly'].entries()) { p.circle(156 + i * 48, 272, 20, { w: 2.8 }); p.text(t, 156 + i * 48, 278, { size: 17, bold: true }); if (i) p.path(`M${128 + i * 48},272 h8`, { w: 3 }); }
    },
    labels: [{ text: 'DNA', x: 262, y: 48, size: 21 }, { text: 'Transcription\n(in the nucleus)', x: 156, y: 94 }, { text: 'mRNA', x: 262, y: 168, size: 21 }, { text: 'Translation\n(at a ribosome)', x: 156, y: 206 }, center('Ribosome', 71, 322), center('Protein, a chain of\namino acids', 204, 318)],
  },
];

export const MORE_BIOLOGY: Diagram[] = [...body, ...cells, ...plants, ...living, ...molecules];
