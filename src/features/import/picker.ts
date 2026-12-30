/**
 * Native file pickers. Nothing is read until the user explicitly chooses files,
 * and the input is removed from the DOM as soon as the dialog closes.
 */
import { importFiles } from '@/features/sorting/sessionController';
import { useSession } from '@/store/session';

const IMAGE_EXT = /\.(jpe?g|png|webp|avif|heic|heif|gif|bmp|tiff?)$/i;
const ACCEPT = 'image/jpeg,image/png,image/webp,image/avif';

export type PickerOptions = { directory?: boolean };

/** Opens the OS picker for multiple photographs, or a whole folder where supported. */
export function openPhotoPicker(options: PickerOptions = {}): void {
  if (typeof document === 'undefined') return;
  const { phase, importing, pushToast } = useSession.getState();
  if (importing) {
    pushToast({ tone: 'info', title: 'Still reading photos', detail: 'Wait for the current import to finish.' });
    return;
  }
  if (['preparing', 'orbiting', 'absorbing', 'distributing'].includes(phase)) {
    pushToast({
      tone: 'info',
      title: 'Sorting in progress',
      detail: 'Cancel the current sort before adding more photos.',
    });
    return;
  }

  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = true;
  input.hidden = true;
  input.setAttribute('aria-hidden', 'true');
  if (options.directory) {
    input.setAttribute('webkitdirectory', '');
    input.setAttribute('directory', '');
  } else {
    input.accept = ACCEPT;
  }

  const cleanup = () => {
    input.removeEventListener('change', onChange);
    input.removeEventListener('cancel', onCancel);
    input.remove();
  };
  const onCancel = () => cleanup();
  const onChange = () => {
    const all = Array.from(input.files ?? []);
    cleanup();
    if (all.length === 0) return;
    let files = all;
    if (options.directory) {
      files = all.filter((f) => (f.type && f.type.startsWith('image/')) || IMAGE_EXT.test(f.name));
      const skipped = all.length - files.length;
      if (skipped > 0) {
        useSession.getState().pushToast({
          tone: 'info',
          title: `${skipped} non-image ${skipped === 1 ? 'file' : 'files'} ignored`,
          detail: 'Only photographs were added to the session.',
        });
      }
      if (files.length === 0) {
        useSession
          .getState()
          .pushToast({
            tone: 'warning',
            title: 'No photographs in that folder',
            detail: 'Supported: JPEG, PNG, WebP and AVIF.',
          });
        return;
      }
    }
    void importFiles(files);
  };

  input.addEventListener('change', onChange);
  input.addEventListener('cancel', onCancel);
  document.body.appendChild(input);
  input.click();
}

/** Reads a drag-and-drop event into plain Files (does not touch dropped folders). */
export function filesFromDrop(event: DragEvent): File[] {
  const dt = event.dataTransfer;
  if (!dt) return [];
  const out: File[] = [];
  if (dt.items && dt.items.length > 0) {
    for (const item of Array.from(dt.items)) {
      if (item.kind !== 'file') continue;
      const file = item.getAsFile();
      if (file) out.push(file);
    }
    return out;
  }
  return Array.from(dt.files ?? []);
}
