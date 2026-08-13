import type { Uebungen, Trainingseintraege } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import {
  RecordSection, RecordField, RecordRelation, RecordAttachments,
} from '@/components/widgets/RecordView';
import { t, appLabel, fieldLabel } from '@/i18n';
import { SatelliteSection } from '@/components/SatelliteSection';

export interface UebungenDetailsProps {
  /** Der Record — enriched oder roh; alle Felder werden hier gerendert. */
  record: Uebungen;
  /** 1:N „Trainingseinträge": VOLLE Liste — der Block filtert auf diesen Record. */
  trainingseintraegeList: Trainingseintraege[];
  /** Zeilen-Klick → overlay.push auf das Trainingseintraege-Detail (nie der Edit-Dialog). */
  onOpenTrainingseintraege: (record: Trainingseintraege) => void;
  /** Kontextuelles „+": öffnet den Trainingseintraege-Dialog mit diesem Record vorgesetzt. */
  onAddTrainingseintraege: () => void;
}

export function UebungenDetails({
  record,
  trainingseintraegeList,
  onOpenTrainingseintraege,
  onAddTrainingseintraege,
}: UebungenDetailsProps) {
  return (
    <>
      <RecordSection title={t('details')} cols={2}>
        <RecordField label={fieldLabel('uebungen', 'name')} value={record.fields.name} format="text" />
        <RecordField label={fieldLabel('uebungen', 'muskelgruppe')} value={record.fields.muskelgruppe} format="pill" />
        <RecordField label={fieldLabel('uebungen', 'beschreibung')} value={record.fields.beschreibung} format="longtext" className="md:col-span-2" />
      </RecordSection>

      <SatelliteSection
        title={appLabel('trainingseintraege')}
        items={trainingseintraegeList.filter(r => extractRecordId(r.fields.uebung) === record.record_id)}
        map={r => ({ name: appLabel('trainingseintraege'), meta: r.fields.datum })}
        onOpen={onOpenTrainingseintraege}
        onAdd={onAddTrainingseintraege}
        getKey={r => r.record_id}
      />

      <RecordAttachments appId={APP_IDS.UEBUNGEN} recordId={record.record_id} />
    </>
  );
}
