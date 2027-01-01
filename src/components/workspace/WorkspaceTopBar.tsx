import { useState } from 'react';
import { ArrowLeft, Trash2 } from 'lucide-react';
import { Logo } from '../brand/Logo';
import { Sound } from '../ui/Sound';
import { Modal } from '../ui/Modal';
import { useSession } from '@/store/session';
import { cancelImport, cancelSorting, isActivePhase, returnToLanding } from '@/features/sorting/sessionController';
export function WorkspaceTopBar() {
  const { phase, collectionName, setCollectionName, demoLoaded } = useSession();
  const [confirm, setConfirm] = useState(false);
  const active = isActivePhase(phase);
  const cancel = () => (phase === 'importing' ? cancelImport() : cancelSorting());
  return (
    <header className="workspace-top">
      <div className="wrap">
        <div className="row">
          {!active && (
            <button
              className="icon"
              disabled={phase === 'exporting'}
              aria-label="Back to homepage"
              onClick={() => {
                history.replaceState(null, '', location.pathname);
                useSession.getState().setStage('landing');
              }}
            >
              <ArrowLeft />
            </button>
          )}
          <Logo />
        </div>
        {demoLoaded ? (
          <span className="demo">Demo collection</span>
        ) : (
          <input
            aria-label="Collection name"
            maxLength={60}
            value={collectionName}
            disabled={active || phase === 'exporting'}
            onChange={(e) => setCollectionName(e.target.value)}
            onBlur={() => {
              if (!collectionName.trim()) setCollectionName('My collection');
            }}
          />
        )}
        <div className="row">
          <Sound />
          {active ? (
            <button className="small" onClick={cancel}>
              {phase === 'importing' ? 'Cancel import' : 'Cancel processing'}
            </button>
          ) : (
            <button
              disabled={phase === 'exporting'}
              aria-label="Clear collection"
              className="text leave"
              onClick={() => setConfirm(true)}
            >
              <Trash2 /> <span>Clear collection</span>
            </button>
          )}
        </div>
        {confirm && (
          <Modal
            size="md"
            title="Clear this collection?"
            onClose={() => setConfirm(false)}
            footer={
              <>
                <button onClick={() => setConfirm(false)}>Stay</button>
                <button
                  className="primary"
                  onClick={() => {
                    history.replaceState(null, '', location.pathname);
                    returnToLanding();
                  }}
                >
                  Clear collection
                </button>
              </>
            }
          >
            Your temporary folders and edits will be lost. Originals and downloads will stay on your device.
          </Modal>
        )}
      </div>
    </header>
  );
}
