/**
 * OpenDevv-v0/workspace/paths.ts
 *
 * Path helpers shared by every workspace kind: normalisation, which folders and binary files to skip while
 * scanning, the size cap for a single file, language detection for syntax colouring, and base64 helpers.
 */
export const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '.cache',
  'coverage',
  'vendor',
  '__pycache__',
  '.venv',
  'venv',
  'target',
  '.idea',
  '.vscode',
  'out',
  '.turbo',
  '.parcel-cache',
]);

export const BINARY =
  /\.(png|jpe?g|gif|webp|ico|bmp|tiff?|pdf|zip|gz|tgz|rar|7z|mp4|mov|webm|mp3|wav|ogg|flac|woff2?|ttf|otf|eot|exe|dll|so|dylib|bin|class|jar|psd|sketch|fig|sqlite|db|wasm)$/i;

export const MAX_FILE = 400 * 1024;

// text files larger than this are listed but never loaded into context

/** The files a scan lists at most (localfs.ts, the native host's files.mjs): past it, a file can exist unlisted. */
export const MAX_SCAN = 4000;

export const normPath = (p?: any) => {
  const out = [];
  for (const seg of String(p || '')
    .replace(/\\/g, '/')
    .split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') out.pop();
    else out.push(seg);
  }
  return out.join('/');
};

export const dirOf = (p?: any) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');

/** In a build or tool folder that scans skip (node_modules, dist, vendor…). */
export const skippedDir = (p?: any) => String(p).split('/').some((s: any) => SKIP_DIRS.has(s));

/** Skipped while scanning: build and tool folders, binaries, and in-flight temporary files (Chrome's .crswap swap
 * files, the desktop app's .opendevv-*.tmp files). */
export const skipPath = (p?: any) =>
  skippedDir(p) || BINARY.test(p) || /\.crswap$|\.opendevv-[\w-]+\.tmp$/i.test(p);

export const langOf = (p?: any) =>
  (({
    js: 'javascript',
    mjs: 'javascript',
    cjs: 'javascript',
    jsx: 'jsx',
    ts: 'typescript',
    tsx: 'tsx',
    css: 'css',
    html: 'html',
    htm: 'html',
    json: 'json',
    md: 'markdown',
    py: 'python',
    rb: 'ruby',
    go: 'go',
    rs: 'rust',
    java: 'java',
    sh: 'shell',
    yml: 'yaml',
    yaml: 'yaml',
    toml: 'toml',
    svg: 'svg',
    txt: 'text',
  }) as any)[(p.split('.').pop() || '').toLowerCase()] || 'text';

export const b64 = (s?: any) => btoa(unescape(encodeURIComponent(s)));

export const unb64 = (s?: any) => decodeURIComponent(escape(atob(String(s).replace(/\n/g, ''))));
