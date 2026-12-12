import type { LozengeProps } from '@forge/react';
import type { ReviewState } from '../app/service';

/** Display helpers shared by the UI. Wording follows docs/06_UX_AND_USER_JOURNEYS.md. */

export const formatDate = (iso: string): string => (iso ? iso.slice(0, 10) : '-');

/** "STEERING_ASSIST_INTERRUPTION" -> "Steering assist interruption" */
export const conceptLabel = (concept: string): string => {
  const words = concept.toLowerCase().split('_').join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** Short id shown to users: the part after the source system. */
export const shortRecordId = (id: string): string => id.split('\u0000').pop() ?? id;

type Appearance = NonNullable<LozengeProps['appearance']>;

/** Triage is review priority only. Never label it severity or risk. */
export const triageAppearance = (priority: string): Appearance =>
  priority === 'P1' ? 'removed' : priority === 'P2' ? 'moved' : priority === 'P3' ? 'inprogress' : 'default';

export const triageLabel = (priority: string): string =>
  priority === 'P1' ? 'P1 Review soon' : priority === 'P2' ? 'P2 Review' : priority === 'P3' ? 'P3 Watch' : 'Insufficient evidence';

export const stateAppearance = (state: ReviewState): Appearance =>
  state === 'candidate' ? 'new' : state === 'dismissed' ? 'default' : state === 'resolved' ? 'success' : 'inprogress';

export const stateLabel = (state: ReviewState): string =>
  state === 'candidate' ? 'Candidate signal' : state.charAt(0).toUpperCase() + state.slice(1);

export const SYNTHETIC_NOTICE =
  'Synthetic demonstration data. These records were invented for the demo and are not real complaints from any manufacturer or supplier.';

export const CANDIDATE_CAVEAT =
  'A candidate signal is a suggestion for human review. It is not a confirmed defect, root cause, supplier fault or safety finding.';
