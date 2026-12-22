/** Shrinks the downloaded plates (plates/*.png) into what the app carries (public/anatomy/*.webp). */
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';

const [from, to] = ['plates', 'public/anatomy'];
mkdirSync(to, { recursive: true });
const numbers = readdirSync(from).filter((f) => f.endsWith('.png')).map((f) => parseInt(f)).sort((a, b) => a - b);
let bytes = 0;
let next = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (next < numbers.length) {
    const n = numbers[next++];
    const out = `${to}/${n}.webp`;
    if (!existsSync(out)) {
      const image = await loadImage(`${from}/${n}.png`);
      const canvas = createCanvas(image.width, image.height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, image.width, image.height);
      ctx.drawImage(image, 0, 0);
      writeFileSync(out, await canvas.encode('webp', 75));
    }
    bytes += statSync(out).size;
  }
}));
writeFileSync(`${to}/index.json`, JSON.stringify(numbers));
console.log(`${numbers.length} plates, ${(bytes / 1e6).toFixed(0)} MB`);
