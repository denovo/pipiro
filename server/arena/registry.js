import * as paint from '../../src/paint/rules.js';

// Keep rules loaded for in-flight rounds even when new starts are disabled.
export const modes = { paint };
export function enabled(env) {
  return Object.keys(modes).filter(id => env[`ARENA_${id.toUpperCase()}`] !== '0');
}

export function options(mode, env) {
  return mode === 'paint' ? { wells: env.PAINT_WELLS === '1' } : {};
}
