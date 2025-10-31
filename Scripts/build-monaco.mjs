import { mkdir, rm } from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

const nodeModulesRoot = path.join(projectRoot, 'node_modules', 'monaco-editor', 'esm');
const destinationDir = path.join(projectRoot, 'wwwroot', 'lib', 'monaco-editor');

const entryPoints = {
  monaco: path.join(projectRoot, 'Scripts', 'monaco-entry.js'),
  'editor.worker': path.join(nodeModulesRoot, 'vs', 'editor', 'editor.worker.js'),
  'html.worker': path.join(nodeModulesRoot, 'vs', 'language', 'html', 'html.worker.js'),
  'css.worker': path.join(nodeModulesRoot, 'vs', 'language', 'css', 'css.worker.js'),
  'json.worker': path.join(nodeModulesRoot, 'vs', 'language', 'json', 'json.worker.js'),
  'ts.worker': path.join(nodeModulesRoot, 'vs', 'language', 'typescript', 'ts.worker.js')
};

async function buildMonaco() {
  if (!existsSync(path.join(projectRoot, 'node_modules', 'monaco-editor'))) {
    console.error('monaco-editor dependency not found. Did you run "npm install"?');
    process.exitCode = 1;
    return;
  }

  await rm(destinationDir, { recursive: true, force: true });
  await mkdir(destinationDir, { recursive: true });

  await esbuild.build({
    entryPoints,
    outdir: destinationDir,
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: ['es2022'],
    splitting: true,
    sourcemap: false,
    minify: true,
    logLevel: 'info',
    loader: {
      '.css': 'css',
      '.ttf': 'file',
      '.woff': 'file',
      '.woff2': 'file',
      '.svg': 'file',
      '.png': 'file',
      '.mp3': 'file'
    },
    entryNames: '[name]',
    chunkNames: 'chunks/[name]-[hash]',
    assetNames: 'assets/[name]-[hash]'
  });

  console.log(`Bundled monaco-editor to ${path.relative(projectRoot, destinationDir)}`);
}

buildMonaco().catch((error) => {
  console.error('Failed to build monaco-editor bundle:', error);
  process.exitCode = 1;
});

