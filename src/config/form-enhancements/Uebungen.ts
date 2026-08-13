import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: [
    'name',
    'muskelgruppe',
    'beschreibung',
  ],
  defaults: {
    'muskelgruppe': { kind: 'lookup', key: 'brust', label: 'Brust' },
  },
  computed: {},
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
