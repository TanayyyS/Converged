/**
 * Filename and archive-path hardening.
 * Every path segment that reaches a ZIP or a directory handle is produced here:
 * no traversal, no absolute paths, no control characters, no reserved Windows
 * device names, bounded length, and deterministic collision resolution.
 */

const RESERVED_WINDOWS = new Set([
  'con', 'prn', 'aux', 'nul',
  'com1', 'com2', 'com3', 'com4', 'com5', 'com6', 'com7', 'com8', 'com9',
  'lpt1', 'lpt2', 'lpt3', 'lpt4', 'lpt5', 'lpt6', 'lpt7', 'lpt8', 'lpt9',
]);

/** Replace characters that are unsafe in either ZIP entries or host filesystems. */
export function safeSegment(input: string, fallback = 'Untitled', maxLength = 96): string {
  let s = (input ?? '').normalize('NFKC');
  // Strip control chars and bidi override characters.
  // eslint-disable-next-line no-control-regex -- deliberately matching C0/C1 control characters
  s = s.replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
  // Windows + POSIX forbidden characters.
  s = s.replace(/[<>:"/\\|?*]/g, ' ');
  // Collapse dots so ".." and hidden names cannot survive.
  s = s.replace(/\.{2,}/g, '.');
  s = s.replace(/^[\s.]+|[\s.]+$/g, '');
  s = s.replace(/\s+/g, ' ');
  if (!s) s = fallback;
  if (RESERVED_WINDOWS.has(s.split('.')[0].toLowerCase())) s = `_${s}`;
  if (s.length > maxLength) {
    const dot = s.lastIndexOf('.');
    const ext = dot > 0 && s.length - dot <= 10 ? s.slice(dot) : '';
    s = s.slice(0, maxLength - ext.length).trimEnd() + ext;
  }
  return s || fallback;
}

/** Split a name into a base and a short extension (keeps only sane extensions). */
export function splitExtension(name: string): { base: string; ext: string } {
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return { base: name, ext: '' };
  const ext = name.slice(dot + 1).toLowerCase();
  if (!/^[a-z0-9]{1,6}$/.test(ext)) return { base: name, ext: '' };
  return { base: name.slice(0, dot), ext: `.${ext}` };
}

/**
 * Tracks used paths (case-insensitive, as Windows/macOS filesystems are) and
 * appends " (2)", " (3)"… before the extension on collision.
 */
export class PathRegistry {
  private used = new Set<string>();

  join(...segments: string[]): string {
    return segments.filter(Boolean).map((s, i) => (i === 0 ? safeSegment(s, 'Converged', 80) : safeSegment(s))).join('/');
  }

  unique(path: string): string {
    const key = path.toLowerCase();
    if (!this.used.has(key)) {
      this.used.add(key);
      return path;
    }
    const slash = path.lastIndexOf('/');
    const dir = slash >= 0 ? path.slice(0, slash + 1) : '';
    const { base, ext } = splitExtension(path.slice(slash + 1));
    for (let i = 2; i < 100_000; i++) {
      const candidate = `${dir}${base} (${i})${ext}`;
      if (!this.used.has(candidate.toLowerCase())) {
        this.used.add(candidate.toLowerCase());
        return candidate;
      }
    }
    const fallback = `${dir}${base}-${Date.now()}${ext}`;
    this.used.add(fallback.toLowerCase());
    return fallback;
  }
}

/** Returns true when a relative archive path is safe to write. */
export function isSafeArchivePath(path: string): boolean {
  if (!path || path.startsWith('/') || path.startsWith('\\')) return false;
  if (/^[a-zA-Z]:/.test(path)) return false;
  return path.split('/').every((seg) => seg !== '' && seg !== '.' && seg !== '..' && !seg.includes('\\'));
}
