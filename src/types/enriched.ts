import type { Trainingseintraege } from './app';

export type EnrichedTrainingseintraege = Trainingseintraege & {
  uebungName: string;
};
