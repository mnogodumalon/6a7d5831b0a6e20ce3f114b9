import { lookupLabel } from '@/i18n';

// AUTOMATICALLY GENERATED TYPES - DO NOT EDIT

export type LookupValue = { key: string; label: string };
export type GeoLocation = { lat: number; long: number; info?: string };

export type AttachmentType = 'file' | 'note' | 'url' | 'json';
export interface Attachment {
  id: string;
  type: AttachmentType;
  label: string | null;
  value: string | null;
  active: boolean;
  createdat?: string | null;
  updatedat?: string | null;
}

export interface AttachmentInput {
  type: AttachmentType;
  label?: string;
  value: string;
  active?: boolean;
}

export interface Uebungen {
  record_id: string;
  /** The API field. */
  created_at: string;
  updated_at: string | null;
  /** Alias of created_at, filled by the read helpers. The API sends
   *  snake_case only — reading `createdat` off a raw record yields
   *  undefined, which type-checks and then crashes at runtime. */
  createdat: string;
  updatedat: string | null;
  fields: {
    name?: string;
    muskelgruppe?: LookupValue;
    beschreibung?: string;
  };
}

export interface Trainingseintraege {
  record_id: string;
  /** The API field. */
  created_at: string;
  updated_at: string | null;
  /** Alias of created_at, filled by the read helpers. The API sends
   *  snake_case only — reading `createdat` off a raw record yields
   *  undefined, which type-checks and then crashes at runtime. */
  createdat: string;
  updatedat: string | null;
  fields: {
    datum?: string; // Format: YYYY-MM-DD oder ISO String
    uebung?: string; // applookup -> URL zu 'Uebungen' Record
    satznummer?: number;
    gewicht_kg?: number;
    wiederholungen?: number;
    rpe?: LookupValue;
    notiz?: string;
  };
}

export const APP_IDS = {
  UEBUNGEN: '6a7d58272d2d86f50c7988bf',
  TRAININGSEINTRAEGE: '6a7d582b4c5f20200a1436f0',
} as const;


export const LOOKUP_OPTIONS: Record<string, Record<string, {key: string, label: string}[]>> = {
  'uebungen': {
    muskelgruppe: [{ key: "brust", get label() { return lookupLabel('uebungen', 'muskelgruppe', "brust") ?? "Brust"; } }, { key: "ruecken", get label() { return lookupLabel('uebungen', 'muskelgruppe', "ruecken") ?? "Rücken"; } }, { key: "schultern", get label() { return lookupLabel('uebungen', 'muskelgruppe', "schultern") ?? "Schultern"; } }, { key: "bizeps", get label() { return lookupLabel('uebungen', 'muskelgruppe', "bizeps") ?? "Bizeps"; } }, { key: "trizeps", get label() { return lookupLabel('uebungen', 'muskelgruppe', "trizeps") ?? "Trizeps"; } }, { key: "beine", get label() { return lookupLabel('uebungen', 'muskelgruppe', "beine") ?? "Beine"; } }, { key: "gesaess", get label() { return lookupLabel('uebungen', 'muskelgruppe', "gesaess") ?? "Gesäß"; } }, { key: "bauch", get label() { return lookupLabel('uebungen', 'muskelgruppe', "bauch") ?? "Bauch"; } }, { key: "waden", get label() { return lookupLabel('uebungen', 'muskelgruppe', "waden") ?? "Waden"; } }, { key: "ganzkoerper", get label() { return lookupLabel('uebungen', 'muskelgruppe', "ganzkoerper") ?? "Ganzkörper"; } }, { key: "sonstiges", get label() { return lookupLabel('uebungen', 'muskelgruppe', "sonstiges") ?? "Sonstiges"; } }],
  },
  'trainingseintraege': {
    rpe: [{ key: "rpe_7", get label() { return lookupLabel('trainingseintraege', 'rpe', "rpe_7") ?? "7 – Leicht"; } }, { key: "rpe_6", get label() { return lookupLabel('trainingseintraege', 'rpe', "rpe_6") ?? "6 – Sehr leicht"; } }, { key: "rpe_7_5", get label() { return lookupLabel('trainingseintraege', 'rpe', "rpe_7_5") ?? "7,5 – Leicht bis mittel"; } }, { key: "rpe_8", get label() { return lookupLabel('trainingseintraege', 'rpe', "rpe_8") ?? "8 – Mittel"; } }, { key: "rpe_8_5", get label() { return lookupLabel('trainingseintraege', 'rpe', "rpe_8_5") ?? "8,5 – Mittel bis schwer"; } }, { key: "rpe_9", get label() { return lookupLabel('trainingseintraege', 'rpe', "rpe_9") ?? "9 – Schwer"; } }, { key: "rpe_9_5", get label() { return lookupLabel('trainingseintraege', 'rpe', "rpe_9_5") ?? "9,5 – Sehr schwer"; } }, { key: "rpe_10", get label() { return lookupLabel('trainingseintraege', 'rpe', "rpe_10") ?? "10 – Maximale Anstrengung"; } }],
  },
};

// Optimistic LookupValue writes: never re-type a label — resolve the schema
// option instead (its label is a locale-aware getter; falls back to the key).
// WRONG: status: { key: 'offen', label: 'Offen' }   (frozen in one language)
// RIGHT: status: lookupOption('<appKey>', 'status', 'offen')
export function lookupOption(app: string, field: string, key: string): LookupValue {
  return LOOKUP_OPTIONS[app]?.[field]?.find(o => o.key === key) ?? { key, label: key };
}

export const FIELD_TYPES: Record<string, Record<string, string>> = {
  'uebungen': {
    'name': 'string/text',
    'muskelgruppe': 'lookup/select',
    'beschreibung': 'string/textarea',
  },
  'trainingseintraege': {
    'datum': 'date/datetimeminute',
    'uebung': 'applookup/select',
    'satznummer': 'number',
    'gewicht_kg': 'number',
    'wiederholungen': 'number',
    'rpe': 'lookup/select',
    'notiz': 'string/textarea',
  },
};

export const HUB_TOPOLOGY: Record<string, { field: string; entity: string }[]> = {
};

type StripLookup<T> = {
  [K in keyof T]: T[K] extends LookupValue | undefined ? string | LookupValue | undefined
    : T[K] extends LookupValue[] | undefined ? string[] | LookupValue[] | undefined
    : T[K];
};

// Helper Types for creating new records (lookup fields as plain strings for API)
export type CreateUebungen = StripLookup<Uebungen['fields']>;
export type CreateTrainingseintraege = StripLookup<Trainingseintraege['fields']>;