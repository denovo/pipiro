import { COLORS, RECIPES, SIZE } from '../rules.js';
import { SPECIALS } from '../solo.js';

const name = face => COLORS[face].name;
const recipeFor = tile => RECIPES.find(recipe => recipe.tile === tile.color);

export function preview(board, direction, next) {
  if (!next) return null;
  const { x, y, faces, event } = next;
  const tile = board[y * SIZE + x];
  const points = event?.points ?? 0;
  const wild = ['vortex', 'prism'].includes(tile.special);
  return Object.freeze({
    tileId: tile.id, direction, top: faces.top, bottom: faces.bottom,
    kind: event?.kind ?? tile.kind,
    requiredFace: wild ? undefined : tile.kind === 'mix' ? recipeFor(tile)?.face : tile.color,
    points, willScore: points > 0 && (event?.kind === 'match' || event?.kind === 'mix'),
    combo: Boolean(event?.combo), special: tile.special,
    pose: Object.freeze({ x, y, faces: Object.freeze({ ...faces }) }),
  });
}

export function recipeText({ face, tile, name: blend }) {
  return `${name(face)} underneath + striped ${name(tile)} = ${blend}`;
}

export function requirement(tile) {
  if (tile.kind === 'mix') return recipeText(recipeFor(tile));
  if (tile.kind) return `Match ${name(tile.color)} on top.`;
}

export function describe(move, board, teaching) {
  const { direction, top, bottom, tileId, special, combo, willScore, points } = move;
  let text = `Roll ${direction}: ${name(top)} on top, ${name(bottom)} below`;
  if (special) text += ` · ${SPECIALS[special].name}`;
  if (special === 'vortex') return `${text} turns clockwise`;
  if (willScore) {
    const what = move.kind === 'match' ? 'colour match' : combo ? 'blend combo' : 'bonus blend';
    text += ` · ${what}${teaching ? '' : ` for ${points} points`}`;
  }
  if (board && move.requiredFace && (!willScore || move.kind === 'mix')) text += ` · ${requirement(board[tileId])}`;
  return text;
}
