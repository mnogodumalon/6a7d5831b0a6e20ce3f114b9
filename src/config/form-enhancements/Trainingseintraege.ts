import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: [
    'datum',
    'uebung',
    'satznummer',
    'gewicht_kg',
    'wiederholungen',
    'rpe',
    'notiz',
  ],
  defaults: {
    'datum': { kind: 'today', withTime: true },
    'satznummer': { kind: 'literal', value: 1 },
  },
  computed: {
    '_trainingsvolumen': { op: 'mul', left: { kind: 'field', key: 'gewicht_kg' }, right: { kind: 'field', key: 'wiederholungen' } },
  },
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
