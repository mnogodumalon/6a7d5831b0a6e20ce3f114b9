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
    // Datum: heute + aktuelle Uhrzeit (datetimeminute braucht withTime: true)
    'datum': { kind: 'today', withTime: true },
    // Satznummer: erster Satz als Vorbelegung
    'satznummer': { kind: 'literal', value: 1 },
  },
  computed: {
    // Trainingseinträge sind Messdaten – keine Berechnung sinnvoll.
    // RPE, Gewicht, Wiederholungen sind freie Eingaben ohne mathematische Abhängigkeit.
    // Ein Trainingsvolumen (Gewicht × Wiederholungen × Sätze) könnte zwar
    // berechnet werden, ist aber eher reporting-affin und nicht hier.
  },
};

// Build-time-populated field dependencies for MODUS-2 arrow functions in
// `computed`. The sub-agent leaves this empty; scripts/parse-formulas.mjs
// fills it after Step 0 by regex-extracting ctx.* calls from each function
// body. The dialog feeds these into classifyComputed so MODUS-2 entries get
// inline anchors instead of always landing in the aggregate section.
export const computedDeps: Record<string, string[]> = {};

// Build-time-populated applookup (ownKey → lookupKey) pairs found in MODUS-2
// arrow functions. Filled by scripts/parse-formulas.mjs from regex matches
// on `ctx.applookup('x','y')` and `ctx.applookupAny('x','y')`. The dialog
// merges this with MODUS-1 refs extracted at render time, so every numeric
// field the formula pulls from a selected lookup is surfaced as an inline
// hint next to the lookup combobox.
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
