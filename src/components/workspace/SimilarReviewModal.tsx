import { useMemo } from 'react';
import { EyeOff, Sparkles } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { useSession } from '@/store/session';
import type { PhotoMeta, SimilarityKind } from '@/types/photo';
import { formatBytes, formatDate, pluralize } from '@/utilities/format';

type Props = { open: boolean; onClose: () => void };

const KIND_LABEL: Record<SimilarityKind, string> = {
  similar: 'Look-alike scenes',
  burst: 'Burst sequence',
  edited: 'Edited copies',
  uncertain: 'Possible match',
};

export function SimilarReviewModal({ open, onClose }: Props) {
  const groups = useSession((s) => s.similarGroups);
  const photos = useSession((s) => s.photos);
  const setExcludedFromGroup = useSession((s) => s.setExcludedFromGroup);
  const pushToast = useSession((s) => s.pushToast);

  const excludedTotal = useMemo(() => groups.reduce((n, g) => n + g.excludedIds.length, 0), [groups]);

  const toggleExcluded = (groupId: string, photoId: string, current: string[]) => {
    const next = current.includes(photoId) ? current.filter((id) => id !== photoId) : [...current, photoId];
    setExcludedFromGroup(groupId, next);
  };

  const keepSuggested = (groupId: string, suggested: string, ids: string[]) => {
    setExcludedFromGroup(groupId, ids.filter((id) => id !== suggested));
    pushToast({
      tone: 'success',
      title: 'Suggested photo kept',
      detail: 'The rest of that group is excluded from export. You can change this any time.',
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Similar photo review"
      eyebrow={`${pluralize(groups.length, 'group')} flagged · ${pluralize(excludedTotal, 'photo')} excluded from export`}
      size="xl"
      footer={
        <div className="review-footer">
          <EyeOff size={15} strokeWidth={1.7} aria-hidden="true" />
          <p>
            Excluding a photo only leaves it out of the export. It stays in your folders and on disk, and nothing is
            deleted. Originals are never modified.
          </p>
        </div>
      }
    >
      {groups.length === 0 ? (
        <p className="review-empty">
          No bursts, edited copies or look-alike scenes were flagged. Everything stays where it landed.
        </p>
      ) : (
        <div className="sim-groups">
          {groups.map((group) => {
            const members = group.photoIds.map((id) => photos[id]).filter((p): p is PhotoMeta => Boolean(p));
            const suggested = photos[group.suggestedKeepId];
            return (
              <section key={group.id} className="sim-group" aria-label={KIND_LABEL[group.kind]}>
                <header className="sim-group__head">
                  <span className={`chip chip--${group.kind === 'burst' ? 'gold' : 'muted'}`}>{KIND_LABEL[group.kind]}</span>
                  <p className="sim-group__suggested">
                    Suggested keep: <strong>{suggested?.name ?? '—'}</strong>
                  </p>
                  <button
                    type="button"
                    className="btn btn-quiet btn-sm sim-group__keep"
                    onClick={() => keepSuggested(group.id, group.suggestedKeepId, group.photoIds)}
                  >
                    <Sparkles size={14} strokeWidth={1.7} aria-hidden="true" />
                    Keep suggested
                  </button>
                </header>
                <ul className="sim-members">
                  {members.map((p) => {
                    const isExcluded = group.excludedIds.includes(p.id);
                    const evidence = group.evidence
                      .filter((e) => e.a === p.id || e.b === p.id)
                      .sort((a, b) => b.cosine - a.cosine)[0];
                    return (
                      <li key={p.id} className={`sim-member${isExcluded ? ' is-excluded' : ''}`}>
                        <span className="sim-member__thumb">
                          {p.thumbUrl ? <img src={p.thumbUrl} alt="" loading="lazy" decoding="async" /> : null}
                        </span>
                        <div className="sim-member__copy">
                          <p className="sim-member__name" title={p.name}>
                            {p.name}
                            {p.id === group.suggestedKeepId && <span className="tag tag--gold">Suggested</span>}
                          </p>
                          <p className="sim-member__meta mono">
                            {formatBytes(p.size)}
                            {p.dateTaken ? ` · ${formatDate(p.dateTaken, true)}` : ''}
                          </p>
                          {evidence && (
                            <p className="sim-member__evidence">
                              Match {Math.round(evidence.cosine * 100)}% cosine · {evidence.hamming} bits apart
                              {evidence.secondsApart !== null
                                ? ` · ${evidence.secondsApart < 60 ? `${Math.round(evidence.secondsApart)}s apart` : `${Math.round(evidence.secondsApart / 60)} min apart`}`
                                : ''}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          className={`btn btn-sm ${isExcluded ? 'btn-ghost' : 'btn-quiet'} sim-member__toggle`}
                          aria-pressed={isExcluded}
                          onClick={() => toggleExcluded(group.id, p.id, group.excludedIds)}
                        >
                          {isExcluded ? 'Excluded' : 'Exclude from export'}
                        </button>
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
