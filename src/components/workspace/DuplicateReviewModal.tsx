import { useMemo } from 'react';
import { Copy, ShieldCheck } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { useSession } from '@/store/session';
import type { PhotoMeta } from '@/types/photo';
import { formatBytes, formatDate, pluralize } from '@/utilities/format';

type Props = { open: boolean; onClose: () => void };

export function DuplicateReviewModal({ open, onClose }: Props) {
  const duplicates = useSession((s) => s.duplicates);
  const photos = useSession((s) => s.photos);
  const setDuplicateKeeper = useSession((s) => s.setDuplicateKeeper);
  const pushToast = useSession((s) => s.pushToast);

  const totalReclaimable = useMemo(() => duplicates.reduce((n, g) => n + g.reclaimableBytes, 0), [duplicates]);

  const keep = (groupId: string, photoId: string, name: string) => {
    setDuplicateKeeper(groupId, photoId);
    pushToast({
      tone: 'success',
      title: 'Original changed',
      detail: `“${name}” is now kept in its subject folder. The other copies stay in Duplicates.`,
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Exact duplicate review"
      eyebrow={`${pluralize(duplicates.length, 'byte-identical set')} · ${formatBytes(totalReclaimable)} reclaimable`}
      size="xl"
      footer={
        <div className="review-footer">
          <ShieldCheck size={15} strokeWidth={1.7} aria-hidden="true" />
          <p>
            Nothing is deleted. Copies stay in the Duplicates folder and are excluded from exports by default — change
            which copy is the original here.
          </p>
        </div>
      }
    >
      {duplicates.length === 0 ? (
        <p className="review-empty">No byte-identical files were found in this collection.</p>
      ) : (
        <div className="dup-groups">
          {duplicates.map((group) => {
            const members = group.photoIds.map((id) => photos[id]).filter((p): p is PhotoMeta => Boolean(p));
            return (
              <section key={group.id} className="dup-group" aria-label={`Duplicate set ${group.hash.slice(0, 8)}`}>
                <header className="dup-group__head">
                  <span className="dup-group__icon" aria-hidden="true">
                    <Copy size={16} strokeWidth={1.6} />
                  </span>
                  <div>
                    <p className="dup-group__title">
                      {pluralize(members.length, 'identical file')}
                      <span className="mono dup-group__hash">sha256 {group.hash.slice(0, 12)}…</span>
                    </p>
                    <p className="dup-group__sub">
                      Keeping one copy would free {formatBytes(group.reclaimableBytes)} of duplicate bytes.
                    </p>
                  </div>
                </header>
                <ul className="dup-members">
                  {members.map((p) => {
                    const isKeeper = p.id === group.keepId;
                    return (
                      <li key={p.id} className={`dup-member${isKeeper ? ' is-keeper' : ''}`}>
                        <span className="dup-member__thumb">
                          {p.thumbUrl ? <img src={p.thumbUrl} alt="" loading="lazy" decoding="async" /> : null}
                        </span>
                        <div className="dup-member__copy">
                          <p className="dup-member__name" title={p.name}>
                            {p.name}
                          </p>
                          <p className="dup-member__meta mono">
                            {formatBytes(p.size)}
                            {p.dateTaken ? ` · ${formatDate(p.dateTaken, true)}` : ''}
                          </p>
                        </div>
                        {isKeeper ? (
                          <span className="tag tag--gold">Kept original</span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => keep(group.id, p.id, p.name)}
                          >
                            Keep this one
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
