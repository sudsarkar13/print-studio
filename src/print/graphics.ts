/** Built-in graphics from Phosphor Icons (MIT). Solid shapes, because thin strokes print faintly. */
import data from './graphics.data.json';

export interface Graphic {
  id: string;
  name: string;
  category: string;
  /** Extra words that find it in a search. */
  tags: string;
  /** Fills a 256 by 256 square. */
  path: string;
}
export type GraphicId = string;

export const GRAPHICS: readonly Graphic[] = data;
const byId = new Map(GRAPHICS.map((g) => [g.id, g]));

/** Names used before the library grew, which saved pages may still hold. */
const OLD_IDS: Record<string, string> = {
  store: 'storefront', bag: 'shopping-bag', flower: 'flower-lotus', handHeart: 'hand-heart', smile: 'smiley', paw: 'paw-print',
  box: 'package', glass: 'wine', arrowUp: 'arrow-fat-up',
};
export const graphicOf = (id: GraphicId): Graphic => byId.get(id) ?? byId.get(OLD_IDS[id] ?? 'heart')!;
