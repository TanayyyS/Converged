import { PrepareView } from './PrepareView';
import { ResultsView } from './ResultsView';
import { SortingView } from './SortingView';
import { WorkspaceTopBar } from './WorkspaceTopBar';
import { isActivePhase } from '@/features/sorting/sessionController';
import { useSession } from '@/store/session';

/**
 * Workspace router. The top bar is always mounted so the collection name,
 * cancel affordance and animation toggles stay reachable in every phase.
 */
export function Workspace() {
  const phase = useSession((s) => s.phase);
  const active = isActivePhase(phase);
  const showingResults = phase === 'complete' || phase === 'exporting';

  return (
    <div className="workspace">
      <WorkspaceTopBar />
      <main id="main-content" className="workspace__main" tabIndex={-1}>
        {showingResults ? <ResultsView /> : active ? <SortingView /> : <PrepareView />}
      </main>
    </div>
  );
}
