import { useMemo } from 'react';
import { FolderOpen, SkipForward } from 'lucide-react';
import { skipAnimation } from '@/features/sorting/sessionController';
import { useSession } from '@/store/session';
import { deliveries } from '@/graphics/thumbnailField';

import { pluralize } from '@/utilities/format';

export function SortingView() {
  const {
    progress,
    phase,
    modelState,
    modelProgress,
    folders,
    flightIds,
    landedByFolder,
    photos,
    waveIndex,
    animate,
    reducedMotion,
    sceneAvailable,
  } = useSession();
  const skip = useSession((s) => s.skipMotion);
  const mobile = useSession((s) => s.compactWaves);
  const waves = useMemo(() => deliveries(folders, mobile, flightIds), [folders, mobile, flightIds]);
  const incoming = phase === 'importing',
    releasing = phase === 'distributing',
    loading = modelState === 'loading' && !incoming;
  const finishing = releasing || phase === 'absorbing';
  const label = incoming
    ? 'Reading your photos'
    : loading
      ? 'Preparing the organiser'
      : finishing
        ? 'Creating your folders'
        : 'Recognising scenes';
  const ratio = incoming ? progress.ratio : loading ? modelProgress : finishing ? null : progress.ratio;
  return (
    <section className="sorting" data-phase={phase}>
      <div className="stage">
        <div data-field className="sort-field" />
        {releasing && (
          <div className="destinations">
            {waves[waveIndex]?.folders.map((folder, i) => {
              const ids = landedByFolder[folder.id] ?? [];
              return (
                <div
                  className="destination"
                  key={folder.id}
                  data-folder={folder.id}
                  style={{ animationDelay: i * 42 + 'ms' }}
                >
                  <div data-dest={folder.id}>
                    {ids.length ? (
                      <img key={ids.length} src={photos[ids[ids.length - 1]].thumbUrl} alt="" />
                    ) : (
                      <FolderOpen />
                    )}
                  </div>
                  <div>
                    <strong>{folder.title}</strong>
                    <small>{pluralize(folder.photoIds.length, 'photo')}</small>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div className="status">
        <h1 role="status">{label}</h1>
        <progress
          aria-label={label}
          max={1}
          value={ratio === null || (loading && (ratio <= 0 || ratio >= 1)) ? undefined : ratio}
        />
        <p>
          {loading
            ? 'Preparing tools on this device. Your photos stay here.'
            : finishing
              ? pluralize(progress.analysed, 'photo') + ' in your collection'
              : incoming
                ? progress.analysed + progress.failed + ' of ' + progress.total + ' files read'
                : progress.classified + ' of ' + progress.analysed + ' photos recognised'}
        </p>
        {!skip && !incoming && sceneAvailable && animate && !reducedMotion && (
          <button
            className="text"
            onClick={() => {
              skipAnimation();
            }}
          >
            <SkipForward />
            {finishing ? 'Review results' : 'Skip animation'}
          </button>
        )}
      </div>
    </section>
  );
}
