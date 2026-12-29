import { describe, expect, it } from 'vitest';
import { PathRegistry, isSafeArchivePath, safeSegment, splitExtension } from '@/utilities/sanitize';

describe('safeSegment', () => {
  it('keeps ordinary names intact', () => {
    expect(safeSegment('Mountains at dusk')).toBe('Mountains at dusk');
    expect(safeSegment('sunset-01.jpg')).toBe('sunset-01.jpg');
  });

  it('removes traversal, separators and forbidden characters', () => {
    expect(safeSegment('../../etc/passwd')).toBe('etc passwd');
    expect(safeSegment('a/b\\c:d*e?f"g<h>i|j')).toBe('a b c d e f g h i j');
    expect(safeSegment('..')).toBe('Untitled');
    expect(safeSegment(' . . ')).toBe('Untitled');
  });

  it('strips control characters and bidi overrides', () => {
    expect(safeSegment('sun\u0000set\u202e\u2066.jpg')).toBe('sunset.jpg');
  });

  it('prefixes reserved Windows device names', () => {
    expect(safeSegment('CON')).toBe('_CON');
    expect(safeSegment('nul.jpg')).toBe('_nul.jpg');
    expect(safeSegment('LPT1.txt')).toBe('_LPT1.txt');
  });

  it('bounds length while preserving a short extension', () => {
    const long = `${'a'.repeat(140)}.jpeg`;
    const out = safeSegment(long, 'x', 40);
    expect(out.length).toBeLessThanOrEqual(40);
    expect(out.endsWith('.jpeg')).toBe(true);
  });

  it('falls back for empty input', () => {
    expect(safeSegment('', 'Fallback')).toBe('Fallback');
    expect(safeSegment('   ', 'Fallback')).toBe('Fallback');
    expect(safeSegment(undefined as unknown as string, 'Fallback')).toBe('Fallback');
  });
});

describe('splitExtension', () => {
  it('splits sane extensions only', () => {
    expect(splitExtension('photo.JPG')).toEqual({ base: 'photo', ext: '.jpg' });
    expect(splitExtension('archive.tar.gz')).toEqual({ base: 'archive.tar', ext: '.gz' });
    expect(splitExtension('no-extension')).toEqual({ base: 'no-extension', ext: '' });
    expect(splitExtension('.hidden')).toEqual({ base: '.hidden', ext: '' });
    expect(splitExtension('weird.extensiontoolong')).toEqual({ base: 'weird.extensiontoolong', ext: '' });
  });
});

describe('PathRegistry', () => {
  it('joins and sanitises segments', () => {
    const reg = new PathRegistry();
    expect(reg.join('My collection - Organised', 'Food & Drinks', 'sunset-01.jpg')).toBe(
      'My collection - Organised/Food & Drinks/sunset-01.jpg',
    );
    expect(reg.join('Root', '', 'file.jpg')).toBe('Root/file.jpg');
  });

  it('resolves collisions case-insensitively with numbered suffixes', () => {
    const reg = new PathRegistry();
    expect(reg.unique('Root/Food/photo.jpg')).toBe('Root/Food/photo.jpg');
    expect(reg.unique('Root/Food/photo.jpg')).toBe('Root/Food/photo (2).jpg');
    expect(reg.unique('root/food/PHOTO.JPG')).toBe('root/food/PHOTO (3).jpg');
    expect(reg.unique('Root/Food/photo (2).jpg')).toBe('Root/Food/photo (2) (2).jpg');
  });

  it('does not confuse same basename in different folders', () => {
    const reg = new PathRegistry();
    expect(reg.unique('Root/A/photo.jpg')).toBe('Root/A/photo.jpg');
    expect(reg.unique('Root/B/photo.jpg')).toBe('Root/B/photo.jpg');
  });
});

describe('isSafeArchivePath', () => {
  it('accepts clean relative paths', () => {
    expect(isSafeArchivePath('Root/Folder/photo.jpg')).toBe(true);
  });

  it('rejects absolute, drive-letter, traversal and backslash paths', () => {
    expect(isSafeArchivePath('')).toBe(false);
    expect(isSafeArchivePath('/etc/passwd')).toBe(false);
    expect(isSafeArchivePath('\\windows\\system32')).toBe(false);
    expect(isSafeArchivePath('C:/Users/me/photo.jpg')).toBe(false);
    expect(isSafeArchivePath('Root/../secret.jpg')).toBe(false);
    expect(isSafeArchivePath('Root/./photo.jpg')).toBe(false);
    expect(isSafeArchivePath('Root//photo.jpg')).toBe(false);
    expect(isSafeArchivePath('Root\\photo.jpg')).toBe(false);
  });
});
