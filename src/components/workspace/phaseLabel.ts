import type { Phase } from '@/types/photo';

export function phaseLabel(phase: Phase): string {
  switch (phase) {
    case 'idle':
      return 'Ready to organise';
    case 'importing':
      return 'Reading photos';
    case 'preparing':
      return 'Preparing orbit';
    case 'orbiting':
      return 'In orbit';
    case 'absorbing':
      return 'Crossing the horizon';
    case 'analysing':
      return 'Analysing';
    case 'classifying':
      return 'Classifying';
    case 'distributing':
      return 'Landing in folders';
    case 'review':
      return 'Review';
    case 'exporting':
      return 'Exporting';
    case 'complete':
      return 'Organised';
    case 'cancelled':
      return 'Cancelled';
    case 'error':
      return 'Needs attention';
    default:
      return 'Working';
  }
}
