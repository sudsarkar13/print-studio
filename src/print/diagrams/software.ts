import type { Diagram, Label, Pen } from './pen';

const box = (text: string, x: number, y: number, size = 19): Label => ({ text, x, y, center: true, size });
/** A box with its name in the middle, as a drawing and as a label. */
const boxes = (list: [text: string, x: number, y: number, w: number, h: number, r?: number][]) => ({
  draw: (p: Pen) => list.forEach(([, x, y, w, h, r = 6]) => p.rect(x, y, w, h, r, { fill: 'white' })),
  labels: list.map(([text, x, y, w, h]) => {
    const extra = text.split('\n').length - 1;
    return box(text, x + w / 2, y + h / 2 + 6.5 - extra * 10.6);
  }),
});
const base = { subject: 'Software' as const };

const osi = ['Application', 'Presentation', 'Session', 'Transport', 'Network', 'Data link', 'Physical'];
const osiJobs = ['HTTP, DNS, email', 'format, encryption', 'keeps a conversation', 'TCP, UDP, ports', 'IP addresses, routers', 'MAC addresses, switches', 'cables, radio, bits'];
const sdlc = boxes([['Planning', 124, 8, 112, 42], ['Analysis', 242, 70, 112, 42], ['Design', 242, 168, 112, 42], ['Coding', 124, 232, 112, 42], ['Testing', 6, 168, 112, 42], ['Deployment', 6, 70, 112, 42]]);
const tiers = boxes([['Client\n(browser)', 8, 40, 128, 74], ['Server\n(your code)', 224, 40, 128, 74]]);
const mvc = boxes([['Controller', 116, 10, 128, 50], ['Model', 6, 170, 118, 50], ['View', 236, 170, 118, 50]]);
const states = boxes([['New', 6, 20, 78, 40, 20], ['Ready', 104, 100, 88, 42, 20], ['Running', 256, 100, 98, 42, 20], ['Waiting', 172, 210, 98, 42, 20], ['Finished', 256, 20, 98, 40, 20]]);

export const SOFTWARE: Diagram[] = [
  {
    ...base, id: 'osi-model', name: 'OSI model', topic: 'Networks', tags: 'seven layers tcp ip protocol network', height: 322,
    draw(p) {
      osi.forEach((_, i) => {
        p.rect(30, 6 + i * 44, 324, 40, 4);
        p.text(String(7 - i), 14, 33 + i * 44, { size: 21, bold: true });
        p.path(`M160,${6 + i * 44} v40`, { w: 1.4 });
        p.text(osiJobs[i], 168, 32 + i * 44, { size: 17, align: 'left' });
      });
    },
    labels: osi.map((text, i) => box(text, 95, 33 + i * 44, 20)),
  },
  {
    ...base, id: 'client-server', name: 'Client and server', topic: 'Networks', tags: 'web request response database http three tier', height: 262,
    draw(p) {
      p.arrow([[138, 62], [221, 62]]);
      p.arrow([[222, 94], [139, 94]]);
      p.arrow([[288, 116], [288, 176]], { both: true });
      tiers.draw(p);
      p.path('M236,192 V238 C236,254 340,254 340,238 V192', { fill: 'white' });
      p.ellipse(288, 192, 52, 13, 0, { fill: 'white' });
    },
    labels: [...tiers.labels, box('Request', 180, 52, 18), box('Response', 180, 116, 18), box('Database', 288, 230)],
  },
  {
    ...base, id: 'dns', name: 'How a web page loads', topic: 'Networks', tags: 'dns browser ip address http internet', height: 352,
    draw(p) {
      p.arrow([[108, 56], [235, 56]]); p.arrow([[237, 92], [110, 92]]); p.arrow([[92, 112], [228, 204]]); p.arrow([[228, 236], [44, 113]]);
      p.rect(6, 34, 102, 76, 6, { fill: 'white' }); p.rect(238, 34, 114, 76, 6, { fill: 'white' }); p.rect(230, 186, 122, 66, 6, { fill: 'white' });
      for (const [n, x, y] of [['1', 172, 56], ['2', 172, 92], ['3', 166, 162], ['4', 118, 162]] as const) { p.circle(x, y, 12, { fill: 'white', w: 2 }); p.text(n, x, y + 6, { bold: true }); }
    },
    labels: [box('Browser', 57, 79), box('DNS server', 295, 79), box('Web server', 291, 225), { text: '1  asks for the address of the site\n2  gets the IP address\n3  asks that address for the page\n4  gets the page', x: 20, y: 284 }],
  },
  {
    ...base, id: 'sdlc', name: 'Software development life cycle', topic: 'Projects', tags: 'sdlc planning analysis design testing deployment', height: 282,
    draw(p) {
      p.arrow([[236, 34], [286, 40], [296, 68]]); p.arrow([[298, 112], [298, 165]]); p.arrow([[296, 210], [286, 246], [239, 254]]);
      p.arrow([[124, 254], [74, 246], [64, 213]]); p.arrow([[62, 168], [62, 115]]); p.arrow([[64, 70], [74, 40], [121, 32]]);
      sdlc.draw(p);
    },
    labels: sdlc.labels,
  },
  {
    ...base, id: 'git-branches', name: 'Git branches', topic: 'Projects', tags: 'version control commit merge main feature', height: 206,
    draw(p) {
      p.path('M20,130 H340', { w: 3 });
      p.path('M90,130 C110,130 104,60 134,60 H226 C256,60 250,130 270,130', { w: 3 });
      for (const x of [30, 90, 180, 270, 330]) p.circle(x, 130, 11, { fill: x === 270 ? 'black' : 'white', w: 3 });
      for (const x of [146, 214]) p.circle(x, 60, 11, { fill: 'white', w: 3 });
    },
    labels: [{ text: 'feature branch', x: 180, y: 34, center: true }, { text: 'main branch', x: 0, y: 100 }, { text: 'Commit', x: 0, y: 190, to: [30, 143] }, { text: 'Branch off', x: 90, y: 190, to: [92, 143] }, { text: 'Merge', x: 240, y: 190, to: [270, 144] }],
  },
  {
    ...base, id: 'flowchart', name: 'Flowchart symbols', topic: 'Programming', tags: 'algorithm start decision process input output', height: 344,
    draw(p) {
      p.rect(14, 10, 134, 44, 22);
      p.rect(14, 80, 134, 44, 0);
      p.path('M34,150 H156 L136,194 H14 Z');
      p.path('M81,216 L152,248 L81,280 L10,248 Z');
      p.arrow([[14, 316], [148, 316]]);
    },
    labels: [['Start or end', 38], ['Process', 108], ['Input or output', 178], ['Decision', 254], ['Direction of flow', 322]].map(([text, y]) => ({ text: text as string, x: 182, y: y as number, size: 21 })),
  },
  {
    ...base, id: 'binary-tree', name: 'Binary tree', topic: 'Programming', tags: 'data structure node root leaf dsa', height: 280,
    draw(p) {
      p.path('M130,34 L66,110 M130,34 L194,110 M66,110 L32,190 M66,110 L100,190 M194,110 L226,190', { w: 2.4 });
      for (const [n, x, y] of [['8', 130, 34], ['3', 66, 110], ['10', 194, 110], ['1', 32, 190], ['6', 100, 190], ['14', 226, 190]] as const) { p.circle(x, y, 22, { fill: 'white', w: 2.8 }); p.text(n, x, y + 7, { size: 21, bold: true }); }
      p.path('M14,226 q0,12 12,12 H232 q12,0 12,-12', { w: 1.8 });
    },
    labels: [{ text: 'Root', x: 262, y: 40, to: [153, 34] }, { text: 'Parent', x: 262, y: 100, to: [217, 108] }, { text: 'Edge', x: 262, y: 154, to: [212, 152] }, { text: 'Child', x: 274, y: 204, to: [249, 192] }, { text: 'Leaves', x: 130, y: 266, center: true }],
  },
  {
    ...base, id: 'linked-list', name: 'Linked list', topic: 'Programming', tags: 'data structure node pointer null dsa', height: 158,
    draw(p) {
      for (const [i, n] of ['12', '7', '31'].entries()) { const x = 8 + i * 112; p.rect(x, 54, 78, 42, 3, { w: 2.8 }); p.path(`M${x + 46},54 v42`); p.text(n, x + 23, 82, { size: 21, bold: true }); p.dots([[x + 62, 75]], 4); if (i < 2) p.arrow([[x + 62, 75], [x + 110, 75]]); }
      p.path('M294,75 H326 M326,62 V88 M333,66 V84 M340,71 V79', { w: 2.4 });
    },
    labels: [{ text: 'Head', x: 8, y: 26, to: [24, 52] }, { text: 'Data', x: 8, y: 140, to: [30, 98] }, { text: 'Next pointer', x: 94, y: 140, to: [70, 84] }, { text: 'Node', x: 190, y: 26, to: [162, 52] }, { text: 'Null (end)', x: 262, y: 140, to: [330, 92] }],
  },
  {
    ...base, id: 'stack-queue', name: 'Stack and queue', topic: 'Programming', tags: 'data structure lifo fifo push pop dsa', height: 306,
    draw(p) {
      p.path('M50,52 V190 H140 V52', { w: 3 });
      for (const [i, n] of ['C', 'B', 'A'].entries()) { p.rect(56, 86 + i * 34, 78, 30, 3); p.text(n, 95, 108 + i * 34, { bold: true, size: 20 }); }
      p.arrow([[20, 28], [72, 28], [72, 78]]); p.arrow([[116, 80], [116, 28], [168, 28]]);
      p.path('M76,234 H286 M76,276 H286', { w: 3 });
      for (const [i, n] of ['D', 'C', 'B', 'A'].entries()) { p.rect(84 + i * 50, 240, 44, 30, 3); p.text(n, 106 + i * 50, 262, { bold: true, size: 20 }); }
      p.arrow([[30, 255], [78, 255]]); p.arrow([[288, 255], [338, 255]]);
    },
    labels: [{ text: 'Push', x: 20, y: 18 }, { text: 'Pop', x: 130, y: 18 }, { text: 'Stack\nlast in, first out', x: 184, y: 116, size: 20 }, { text: 'Add', x: 26, y: 240 }, { text: 'Remove', x: 288, y: 240 }, { text: 'Queue: first in, first out', x: 180, y: 300, center: true, size: 20 }],
  },
  {
    ...base, id: 'mvc', name: 'MVC pattern', topic: 'Design', tags: 'model view controller architecture', height: 230,
    draw(p) {
      p.arrow([[146, 62], [84, 166]]); p.arrow([[214, 62], [276, 166]]); p.arrow([[126, 195], [232, 195]]);
      mvc.draw(p);
    },
    labels: [...mvc.labels, { text: 'updates', x: 36, y: 112, size: 17 }, { text: 'chooses', x: 262, y: 112, size: 17 }, { text: 'gives data', x: 179, y: 184, center: true, size: 17 }],
  },
  {
    ...base, id: 'er-diagram', name: 'Entity relationship', topic: 'Design', tags: 'er diagram database table primary key foreign', height: 244,
    draw(p) {
      p.path('M106,122 H254 M54,100 L30,48 M60,100 L112,44 M306,100 L286,46 M54,146 L70,200', { w: 2.4 });
      p.rect(8, 100, 98, 44, 0, { fill: 'white' }); p.rect(254, 100, 98, 44, 0, { fill: 'white' });
      p.path('M180,88 L228,122 L180,156 L132,122 Z', { fill: 'white' });
      for (const [x, y, rx] of [[42, 32, 40], [132, 32, 42], [286, 32, 48], [78, 212, 46]]) p.ellipse(x, y, rx, 19, 0, { fill: 'white' });
      p.path('M14,41 H70', { w: 1.6 });
      p.text('M', 119, 114, { bold: true }); p.text('N', 242, 114, { bold: true });
    },
    labels: [box('Student', 57, 129), box('Course', 303, 129), box('takes', 180, 128, 18), box('roll no.', 42, 38, 17), box('name', 132, 38, 17), box('course title', 286, 38, 17), box('email', 78, 218, 17), { text: 'Relationship', x: 180, y: 196, to: [180, 158] }, { text: 'Key', x: 0, y: 84, to: [30, 44] }],
  },
  {
    ...base, id: 'process-states', name: 'Process states', topic: 'Operating systems', tags: 'os scheduling ready running waiting', height: 262,
    draw(p) {
      p.arrow([[60, 62], [118, 98]]); p.arrow([[192, 112], [253, 112]]); p.arrow([[256, 132], [195, 132]]); p.arrow([[305, 100], [305, 63]]);
      p.arrow([[298, 143], [258, 207]]); p.arrow([[186, 208], [156, 145]]);
      states.draw(p);
    },
    labels: [...states.labels, box('chosen', 224, 103, 16), box('time up', 224, 153, 16), { text: 'needs\ninput', x: 286, y: 180, size: 16 }, { text: 'input ready', x: 84, y: 186, size: 16 }],
  },
];
