import { useState, useMemo, useCallback } from 'react';
import { format, parseISO, isToday, startOfToday, isBefore, isAfter, startOfWeek, endOfWeek } from 'date-fns';
import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichTrainingseintraege } from '@/lib/enrich';
import type { EnrichedTrainingseintraege } from '@/types/enriched';
import type { Uebungen, Trainingseintraege } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, extractRecordId, createRecordUrl } from '@/services/livingAppsService';
import { formatDate, formatDateTime } from '@/lib/formatters';
import { DashboardSkeleton, DashboardError } from '@/components/DashboardStates';
import { DashboardGrid } from '@/components/DashboardGrid';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import { HeroBanner } from '@/components/HeroBanner';
import { CalendarWidget, type CalendarEvent } from '@/components/widgets/CalendarWidget';
import { ChartWidget, type ChartRow } from '@/components/widgets/ChartWidget';
import {
  RecordOverlayHost,
  RecordHeader,
  useRecordOverlayStack,
} from '@/components/widgets/RecordView';
import { TrainingseintraegeDialog } from '@/components/dialogs/TrainingseintraegeDialog';
import { UebungenDialog } from '@/components/dialogs/UebungenDialog';
import { TrainingseintraegeDetails } from '@/components/details/TrainingseintraegeDetails';
import { UebungenDetails } from '@/components/details/UebungenDetails';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { tx, appLabel, dateFnsLocale, coreLocale } from '@/i18n';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import { IconPlus, IconDumbbell, IconBarbell, IconFlame, IconCalendar, IconAlertTriangle } from '@tabler/icons-react';

export type OverlayItem =
  | { type: 'uebungen'; record: Uebungen }
  | { type: 'trainingseintraege'; record: EnrichedTrainingseintraege };

export default function DashboardOverview() {
  const {
    uebungen, setUebungen,
    trainingseintraege, setTrainingseintraege,
    uebungenMap,
    loading, error, fetchAll,
  } = useDashboardData();

  const clock = useClock();
  const overlay = useRecordOverlayStack<OverlayItem>();

  const enrichedTrainingseintraege = enrichTrainingseintraege(trainingseintraege, { uebungenMap });

  // Dialog state
  const [teDialogOpen, setTeDialogOpen] = useState(false);
  const [ueDialogOpen, setUeDialogOpen] = useState(false);
  const [teDefaults, setTeDefaults] = useState<{ datum?: string; uebung?: string } | undefined>(undefined);
  const [editingTe, setEditingTe] = useState<EnrichedTrainingseintraege | null>(null);
  const [editingUe, setEditingUe] = useState<Uebungen | null>(null);

  // Filter state
  const [muskelFilter, setMuskelFilter] = useState<string | null>(null);

  // Today's key
  const todayKey = format(clock, 'yyyy-MM-dd');

  // This week's entries
  const weekStart = startOfWeek(clock, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(clock, { weekStartsOn: 1 });

  const thisWeekEntries = useMemo(() =>
    enrichedTrainingseintraege.filter(r => {
      if (!r.fields.datum) return false;
      try {
        const d = parseISO(r.fields.datum);
        return !isBefore(d, weekStart) && !isAfter(d, weekEnd);
      } catch { return false; }
    }),
    [enrichedTrainingseintraege, weekStart, weekEnd]
  );

  const todayEntries = useMemo(() =>
    enrichedTrainingseintraege.filter(r => {
      if (!r.fields.datum) return false;
      try { return isToday(parseISO(r.fields.datum)); } catch { return false; }
    }),
    [enrichedTrainingseintraege]
  );

  // Unique training days this week
  const uniqueTrainingDaysThisWeek = useMemo(() => {
    const days = new Set<string>();
    thisWeekEntries.forEach(r => {
      if (!r.fields.datum) return;
      days.add(format(parseISO(r.fields.datum), 'yyyy-MM-dd'));
    });
    return days.size;
  }, [thisWeekEntries]);

  // Unique exercises logged this week
  const uniqueExercisesThisWeek = useMemo(() => {
    const ids = new Set<string>();
    thisWeekEntries.forEach(r => {
      const id = extractRecordId(r.fields.uebung);
      if (id) ids.add(id);
    });
    return ids.size;
  }, [thisWeekEntries]);

  // Total volume (kg * reps) this week
  const totalVolumeThisWeek = useMemo(() =>
    thisWeekEntries.reduce((sum, r) => {
      const kg = r.fields.gewicht_kg ?? 0;
      const reps = r.fields.wiederholungen ?? 0;
      return sum + kg * reps;
    }, 0),
    [thisWeekEntries]
  );

  // Entries without exercise assigned (data quality)
  const entriesWithoutExercise = useMemo(() =>
    trainingseintraege.filter(r => !r.fields.uebung),
    [trainingseintraege]
  );

  // Calendar events — one chip per training set
  const calendarEvents = useMemo((): CalendarEvent[] =>
    enrichedTrainingseintraege.map(r => {
      const uebungName = r.uebungName || tx('Unbekannte Übung');
      const datum = r.fields.datum ?? '';
      return {
        id: `te:${r.record_id}`,
        start: datum,
        title: uebungName,
        subtitle: r.fields.gewicht_kg != null && r.fields.wiederholungen != null
          ? tx`${r.fields.gewicht_kg} kg × ${r.fields.wiederholungen}`
          : undefined,
        tone: r.fields.rpe?.key === 'rpe_9' || r.fields.rpe?.key === 'rpe_9_5' || r.fields.rpe?.key === 'rpe_10'
          ? 'destructive'
          : r.fields.rpe?.key === 'rpe_8' || r.fields.rpe?.key === 'rpe_8_5'
          ? 'warning'
          : 'primary',
      };
    }),
    [enrichedTrainingseintraege]
  );

  // Chart rows — Trainingseinträge with muskelgruppe via uebung
  const chartRows = useMemo((): ChartRow<{ muskelgruppe: unknown }>[] =>
    enrichedTrainingseintraege.flatMap(r => {
      const uebungId = extractRecordId(r.fields.uebung);
      const uebung = uebungId ? uebungenMap.get(uebungId) : undefined;
      if (!uebung) return [];
      return [{
        id: `te:${r.record_id}`,
        data: { muskelgruppe: uebung.fields.muskelgruppe },
      }];
    }),
    [enrichedTrainingseintraege, uebungenMap]
  );

  // Recent entries for the WorkList (last 5)
  const recentEntries = useMemo(() =>
    [...enrichedTrainingseintraege]
      .filter(r => r.fields.datum)
      .sort((a, b) => (b.fields.datum ?? '').localeCompare(a.fields.datum ?? ''))
      .slice(0, 6),
    [enrichedTrainingseintraege]
  );

  // Open create dialog from calendar empty click
  const handleEmptyClick = useCallback((date: Date) => {
    setTeDefaults({ datum: format(date, "yyyy-MM-dd'T'HH:mm") });
    setEditingTe(null);
    setTeDialogOpen(true);
  }, []);

  // Open overlay from calendar event click
  const handleEventClick = useCallback((ev: CalendarEvent) => {
    const id = ev.id.split(':')[1];
    const found = enrichedTrainingseintraege.find(r => r.record_id === id);
    if (found) overlay.replace({ type: 'trainingseintraege', record: found });
  }, [enrichedTrainingseintraege, overlay]);

  // Optimistic reschedule via drag
  const handleEventDrop = useCallback(async (eventId: string, newStart: string) => {
    const id = eventId.split(':')[1];
    const prev = trainingseintraege.find(r => r.record_id === id);
    if (!prev) return;
    const prevEnriched = enrichedTrainingseintraege.find(r => r.record_id === id);
    const snapshot = prev.fields.datum;
    setTrainingseintraege(ts => ts.map(r => r.record_id === id ? { ...r, fields: { ...r.fields, datum: newStart } } : r));
    try {
      await LivingAppsService.updateTrainingseintraegeEntry(id, { datum: newStart });
      undoToast(tx`${prevEnriched?.uebungName ?? id} — verschoben`, () => {
        setTrainingseintraege(ts => ts.map(r => r.record_id === id ? { ...r, fields: { ...r.fields, datum: snapshot } } : r));
        void LivingAppsService.updateTrainingseintraegeEntry(id, { datum: snapshot ?? undefined });
      });
    } catch {
      fetchAll();
    }
  }, [trainingseintraege, setTrainingseintraege, fetchAll]);

  // Context line
  const todayNames = todayEntries.map(r => r.uebungName).filter(Boolean);
  const contextLine = todayEntries.length > 0
    ? tx`Heute: ${namen(todayNames)} — ${todayEntries.length} ${todayEntries.length === 1 ? tx('Satz') : tx('Sätze')} geloggt.`
    : uniqueTrainingDaysThisWeek > 0
    ? tx`${uniqueTrainingDaysThisWeek} Trainingstage diese Woche — weiter so!`
    : tx`Noch kein Training diese Woche. Leg los!`;

  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  const muskelOptions = LOOKUP_OPTIONS['uebungen']?.['muskelgruppe'] ?? [];

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{gruss(clock)}</h1>
          <p className="text-muted-foreground mt-1">{contextLine}</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={() => { setEditingUe(null); setUeDialogOpen(true); }}
            className="inline-flex items-center gap-1.5 text-sm font-medium px-3 py-2 rounded-md border border-input bg-background hover:bg-accent transition-colors"
          >
            <IconPlus size={15} className="shrink-0" />
            {tx('Übung anlegen')}
          </button>
          <button
            onClick={() => { setTeDefaults({ datum: format(clock, "yyyy-MM-dd'T'HH:mm") }); setEditingTe(null); setTeDialogOpen(true); }}
            className="inline-flex items-center gap-1.5 text-sm font-medium px-3 py-2 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            <IconBarbell size={15} className="shrink-0" />
            {tx('Satz loggen')}
          </button>
        </div>
      </div>

      <DashboardGrid
        variant="wide"
        hero={entriesWithoutExercise.length > 0 && (
          <HeroBanner
            icon={<IconAlertTriangle size={18} />}
            action={{
              label: tx('Sätze bearbeiten'),
              onClick: () => {
                const first = enrichedTrainingseintraege.find(r => !r.fields.uebung);
                if (first) overlay.replace({ type: 'trainingseintraege', record: first });
              },
            }}
          >
            {tx`${entriesWithoutExercise.length} ${entriesWithoutExercise.length === 1 ? tx('Eintrag') : tx('Einträge')} ohne Übung — bitte ergänzen.`}
          </HeroBanner>
        )}
        kpis={
          <StatStrip>
            <StatStripItem
              title={tx('Diese Woche')}
              value={uniqueTrainingDaysThisWeek}
              icon={<IconCalendar size={16} />}
              tone={uniqueTrainingDaysThisWeek >= 3 ? 'success' : uniqueTrainingDaysThisWeek > 0 ? 'primary' : 'default'}
            />
            <StatStripItem
              title={tx('Übungen')}
              value={uniqueExercisesThisWeek}
              icon={<IconDumbbell size={16} />}
              tone={uniqueExercisesThisWeek > 0 ? 'primary' : 'default'}
            />
            <StatStripItem
              title={tx('Volumen (kg)')}
              value={totalVolumeThisWeek > 999 ? `${Math.round(totalVolumeThisWeek / 1000 * 10) / 10}k` : Math.round(totalVolumeThisWeek)}
              icon={<IconFlame size={16} />}
              tone={totalVolumeThisWeek > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title={tx('Übungen gesamt')}
              value={uebungen.length}
              icon={<IconBarbell size={16} />}
            />
          </StatStrip>
        }
        primary={
          <CalendarWidget
            events={calendarEvents}
            defaultView="week"
            locale={dateFnsLocale()}
            onEventClick={handleEventClick}
            onEmptyClick={handleEmptyClick}
            onEventDrop={handleEventDrop}
          />
        }
        aside={
          <>
            <WorkList
              title={tx('Letzte Einträge')}
              items={recentEntries.map(r => ({
                id: r.record_id,
                title: r.uebungName || tx('Unbekannte Übung'),
                secondLine: (
                  <>
                    <span className="text-muted-foreground">
                      {formatDateTime(r.fields.datum)}
                    </span>
                    {r.fields.gewicht_kg != null && (
                      <span className="text-muted-foreground"> · {r.fields.gewicht_kg} {tx('kg ×')} {r.fields.wiederholungen}</span>
                    )}
                  </>
                ),
                action: {
                  label: tx('Bearbeiten'),
                  onClick: () => {
                    setEditingTe(r);
                    setTeDefaults(undefined);
                    setTeDialogOpen(true);
                  },
                },
              }))}
              onItemClick={id => {
                const found = enrichedTrainingseintraege.find(r => r.record_id === id);
                if (found) overlay.push({ type: 'trainingseintraege', record: found });
              }}
              empty={{
                text: tx('Noch kein Training geloggt. Starte deinen ersten Satz!'),
                action: { label: tx('Satz loggen'), onClick: () => { setTeDefaults({ datum: format(clock, "yyyy-MM-dd'T'HH:mm") }); setTeDialogOpen(true); } },
              }}
            />
            <ChartWidget
              title={tx('Sätze pro Muskelgruppe')}
              rows={chartRows}
              dimension={{
                kind: 'category',
                accessor: row => row.data.muskelgruppe,
                label: tx('Muskelgruppe'),
              }}
              locale={coreLocale}
            />
          </>
        }
      />

      {/* Trainingseintraege Dialog */}
      <TrainingseintraegeDialog
        open={teDialogOpen}
        onClose={() => { setTeDialogOpen(false); setEditingTe(null); setTeDefaults(undefined); }}
        onSubmit={async fields => {
          if (editingTe) {
            await LivingAppsService.updateTrainingseintraegeEntry(editingTe.record_id, fields);
            undoToast(tx`${editingTe.uebungName ?? tx('Eintrag')} — aktualisiert`);
          } else {
            await LivingAppsService.createTrainingseintraegeEntry(fields);
            undoToast(tx('Satz geloggt'));
          }
          fetchAll();
        }}
        defaultValues={editingTe ? editingTe.fields : teDefaults}
        recordId={editingTe?.record_id}
        uebungenList={uebungen}
        enablePhotoScan={AI_PHOTO_SCAN['Trainingseintraege']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Trainingseintraege']}
      />

      {/* Uebungen Dialog */}
      <UebungenDialog
        open={ueDialogOpen}
        onClose={() => { setUeDialogOpen(false); setEditingUe(null); }}
        onSubmit={async fields => {
          if (editingUe) {
            await LivingAppsService.updateUebungenEntry(editingUe.record_id, fields);
            undoToast(tx`${editingUe.fields.name ?? tx('Übung')} — aktualisiert`);
          } else {
            await LivingAppsService.createUebungenEntry(fields);
            undoToast(tx('Übung angelegt'));
          }
          fetchAll();
        }}
        defaultValues={editingUe ? editingUe.fields : undefined}
        recordId={editingUe?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Uebungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Uebungen']}
      />

      {/* Record Overlay */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'trainingseintraege') {
            const r = top.record as EnrichedTrainingseintraege;
            return (
              <>
                <RecordHeader
                  title={r.uebungName || tx('Trainingsset')}
                  subtitle={formatDateTime(r.fields.datum)}
                />
                <TrainingseintraegeDetails
                  record={r}
                  uebungenList={uebungen}
                  onOpenUebungen={ue => overlay.push({ type: 'uebungen', record: ue })}
                />
              </>
            );
          }
          if (top.type === 'uebungen') {
            const r = top.record as Uebungen;
            return (
              <>
                <RecordHeader
                  title={r.fields.name ?? appLabel('uebungen')}
                  subtitle={r.fields.muskelgruppe?.label}
                />
                <UebungenDetails
                  record={r}
                  trainingseintraegeList={trainingseintraege}
                  onOpenTrainingseintraege={te => {
                    const enriched = enrichedTrainingseintraege.find(e => e.record_id === te.record_id);
                    if (enriched) overlay.push({ type: 'trainingseintraege', record: enriched });
                  }}
                  onAddTrainingseintraege={() => {
                    setTeDefaults({ uebung: r.record_id, datum: format(clock, "yyyy-MM-dd'T'HH:mm") });
                    setEditingTe(null);
                    setTeDialogOpen(true);
                  }}
                />
              </>
            );
          }
          return null;
        }}
        onEdit={top => {
          if (top.type === 'trainingseintraege') {
            setEditingTe(top.record as EnrichedTrainingseintraege);
            setTeDefaults(undefined);
            setTeDialogOpen(true);
          }
          if (top.type === 'uebungen') {
            setEditingUe(top.record as Uebungen);
            setUeDialogOpen(true);
          }
        }}
        footer={top => {
          if (top.type === 'trainingseintraege') {
            return {
              label: tx('Satz duplizieren'),
              onClick: async () => {
                const r = top.record as EnrichedTrainingseintraege;
                await LivingAppsService.createTrainingseintraegeEntry({
                  ...r.fields,
                  datum: format(clock, "yyyy-MM-dd'T'HH:mm"),
                  uebung: r.fields.uebung ? createRecordUrl(APP_IDS.UEBUNGEN, extractRecordId(r.fields.uebung) ?? '') : undefined,
                });
                fetchAll();
                undoToast(tx`${r.uebungName ?? tx('Satz')} — dupliziert`);
              },
            };
          }
          return undefined;
        }}
      />
    </div>
  );
}
