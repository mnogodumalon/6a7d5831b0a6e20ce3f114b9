import type { Trainingseintraege, Uebungen } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import {
  RecordSection, RecordField, RecordRelation, RecordAttachments,
} from '@/components/widgets/RecordView';
import { t, appLabel, fieldLabel } from '@/i18n';

export interface TrainingseintraegeDetailsProps {
  /** Der Record — enriched oder roh; alle Felder werden hier gerendert. */
  record: Trainingseintraege;
  /** N:1-Ziel „Uebungen": volle Liste (Hook-Array) — der Block löst Name + Schlüsselfelder selbst auf. */
  uebungenList: Uebungen[];
  /** Klick auf die Uebungen-Relation → overlay.push auf dessen Detail. */
  onOpenUebungen?: (record: Uebungen) => void;
}

export function TrainingseintraegeDetails({
  record,
  uebungenList,
  onOpenUebungen,
}: TrainingseintraegeDetailsProps) {
  const uebungTarget = uebungenList.find(r => r.record_id === extractRecordId(record.fields.uebung));
  return (
    <>
      <RecordSection title={t('details')} cols={2}>
        <RecordField label={fieldLabel('trainingseintraege', 'datum')} value={record.fields.datum} format="datetime" />
        <RecordField label={fieldLabel('trainingseintraege', 'satznummer')} value={record.fields.satznummer} format="text" />
        <RecordField label={fieldLabel('trainingseintraege', 'gewicht_kg')} value={record.fields.gewicht_kg} format="text" />
        <RecordField label={fieldLabel('trainingseintraege', 'wiederholungen')} value={record.fields.wiederholungen} format="text" />
        <RecordField label={fieldLabel('trainingseintraege', 'rpe')} value={record.fields.rpe} format="pill" />
        <RecordField label={fieldLabel('trainingseintraege', 'notiz')} value={record.fields.notiz} format="longtext" className="md:col-span-2" />
      </RecordSection>

      {/* N:1 — verknüpfte Records: IMMER klickbar, nie eine Text-Sackgasse. */}
      <RecordSection title={t('relations')} cols={1}>
        <RecordRelation
          label={fieldLabel('trainingseintraege', 'uebung')}
          name={uebungTarget?.fields.name ?? '—'}
          meta={undefined}
          onClick={uebungTarget && onOpenUebungen ? () => onOpenUebungen!(uebungTarget!) : undefined}
        />
      </RecordSection>

      <RecordAttachments appId={APP_IDS.TRAININGSEINTRAEGE} recordId={record.record_id} />
    </>
  );
}
