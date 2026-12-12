// Resolve recipes and print them as saved builds, for quick screenshots.
import { RECIPES, resolveRecipe } from '../src/recipes.js';
const ids = process.argv.slice(2);
const out = {};
for (const r of RECIPES) if (!ids.length || ids.includes(r.id)) out[r.id] = resolveRecipe(r).world.serialize();
console.log(JSON.stringify(out));
