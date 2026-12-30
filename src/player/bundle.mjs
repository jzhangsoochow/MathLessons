import fs from 'node:fs';
import { createGraphModel } from '../core/graph-model.mjs';

// Studio and the offline exporter serve exactly the same classic scripts.
// No build step, module loader or network request is needed in the classroom.
const read = name => fs.readFileSync(new URL(name, import.meta.url), 'utf8');
export function playerScript() {
  // expr.mjs is self-contained. Embed it as a classic script so the browser
  // evaluates exactly what the validator checked (including parser limits).
  const parser = read('../core/expr.mjs').replace(/^export (?=(function|const) )/gm, '');
  const parts = ['window.MathLessonExpression = (function(){\n' + parser +
    '\nreturn tryCompileExpr;\n})();', ...['classroom.js', 'labs.js', 'player.js'].map(read)];
  return 'window.MathLessonGraphModel = (' + createGraphModel.toString() + ')();\n' + parts.join('\n;\n');
}
export const playerStyles = () => ['player.css', 'classroom.css', 'reader.css'].map(read).join('\n');
