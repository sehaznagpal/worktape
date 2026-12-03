// Works out what the user typed into the tracklist's Add bar:
//   "/..." or "~..."                     -> a path (file, folder or app; checked by main)
//   "http(s)://..." or "www...."          -> always a link (even on .app domains, e.g. x.vercel.app)
//   a bare domain like figma.com / mail.google.com -> a link
//   anything else                         -> search installed apps
// Bare names ending in .app are never links (Notes.app is an app, not a website).

// Last labels that are file extensions, not top-level domains, so "notes.txt" isn't a link.
const FILE_EXTS = new Set([
  'txt',
  'md',
  'pdf',
  'png',
  'jpg',
  'jpeg',
  'gif',
  'heic',
  'svg',
  'webp',
  'mov',
  'mp4',
  'mp3',
  'wav',
  'zip',
  'dmg',
  'pkg',
  'json',
  'js',
  'ts',
  'jsx',
  'tsx',
  'css',
  'html',
  'htm',
  'py',
  'rb',
  'sh',
  'swift',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'key',
  'pages',
  'numbers',
  'csv',
  'rtf',
  'fig',
  'sketch',
]);

const LABEL = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i;

// "figma.com/file/x" -> "figma.com"; "https://a.b.c:8080/x" -> "a.b.c"
function hostOf(text) {
  return text
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
    .split(/[/?#]/)[0]
    .replace(/:\d+$/, '')
    .toLowerCase();
}

export function looksLikeDomain(text) {
  if (/\s/.test(text) || /\.app$/i.test(text)) return false;
  const host = hostOf(text);
  const labels = host.split('.');
  if (labels.length < 2 || !labels.every((l) => LABEL.test(l))) return false;
  const tld = labels[labels.length - 1];
  return /^[a-z]{2,24}$/.test(tld) && !FILE_EXTS.has(tld);
}

export function classify(raw) {
  const text = String(raw || '').trim();
  if (!text) return { kind: 'empty' };
  if (/^[/~]/.test(text)) return { kind: 'path', value: text };

  const explicit = /^https?:\/\//i.test(text) || /^www\./i.test(text);
  if ((explicit && !/\s/.test(text)) || looksLikeDomain(text)) {
    const url = /^https?:\/\//i.test(text) ? text : `https://${text}`;
    try {
      const u = new URL(url);
      const host = u.hostname.replace(/^www\./, '');
      return { kind: 'link', url: u.href, host, display: text.replace(/^https?:\/\//i, '').replace(/\/$/, '') };
    } catch {
      // fall through to app search
    }
  }
  // "Notes.app" searches for Notes.
  return { kind: 'search', value: text, query: text.replace(/\.app$/i, '') };
}
