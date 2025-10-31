import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';

// Import codicons (icon font used by Monaco Editor UI)
import 'monaco-editor/esm/vs/base/browser/ui/codicons/codicon/codicon.css';

// Import editor contributions for core commands
import 'monaco-editor/esm/vs/editor/contrib/wordOperations/browser/wordOperations';
import 'monaco-editor/esm/vs/editor/contrib/find/browser/findController';
import 'monaco-editor/esm/vs/editor/contrib/multicursor/browser/multicursor';
import 'monaco-editor/esm/vs/editor/contrib/linesOperations/browser/linesOperations';
import 'monaco-editor/esm/vs/editor/contrib/suggest/browser/suggestController';

// Import language contributions
import 'monaco-editor/esm/vs/basic-languages/html/html.contribution';
import 'monaco-editor/esm/vs/basic-languages/razor/razor.contribution';
import 'monaco-editor/esm/vs/language/html/monaco.contribution';
import 'monaco-editor/esm/vs/language/css/monaco.contribution';
import 'monaco-editor/esm/vs/language/json/monaco.contribution';
import 'monaco-editor/esm/vs/language/typescript/monaco.contribution';

const workerFactories = {
  editor: () => new Worker(new URL('./editor.worker.js', import.meta.url), { type: 'module' }),
  html: () => new Worker(new URL('./html.worker.js', import.meta.url), { type: 'module' }),
  css: () => new Worker(new URL('./css.worker.js', import.meta.url), { type: 'module' }),
  json: () => new Worker(new URL('./json.worker.js', import.meta.url), { type: 'module' }),
  typescript: () => new Worker(new URL('./ts.worker.js', import.meta.url), { type: 'module' })
};

globalThis.MonacoEnvironment = globalThis.MonacoEnvironment ?? {};

globalThis.MonacoEnvironment.getWorker = function getWorker(_moduleId, label) {
  switch (label) {
    case 'json':
      return workerFactories.json();
    case 'css':
    case 'scss':
    case 'less':
      return workerFactories.css();
    case 'html':
    case 'handlebars':
    case 'razor':
      return workerFactories.html();
    case 'typescript':
    case 'javascript':
      return workerFactories.typescript();
    default:
      return workerFactories.editor();
  }
};

export * from 'monaco-editor/esm/vs/editor/editor.api';
export default monaco;

