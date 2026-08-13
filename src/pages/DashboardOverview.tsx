import { useState, useMemo, useCallback } from 'react';
import { format, parseISO, isToday, isThisWeek, subDays, startOfWeek, endOfWeek } from 'date-fns';
import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichTrainingseintraege } from '@/lib/enrich';
import type { EnrichedTrainingseintraege } from '@/types/enriched';
import type { Uebungen, Trainingseintraege } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, extractRecordId, createRecordUrl } from '@/services/livingAppsService';
import { formatDate, formatDateTime } from '@/lib/formatters';
import { DashboardSkeleton, DashboardError } from '@/components/DashboardStates';
import { DashboardGrid } from '@/components/DashboardGrid';
import { WorkList } from '@/components/WorkList';
import { StatCard, StatCardRow, StatStrip, StatStripItem } from '@/components/StatCard';
import { HeroBanner } from '@/components/HeroBanner';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import { tx, appLabel, fieldLabel, dateFnsLocale } from '@/i18n';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import {
  useRecordOverlayStack,
  RecordOverlayHost,
  RecordHeader,
  RecordOverlay,
} from '@/components/widgets/RecordView';
import { ChartWidget, type ChartRow, type ChartSegment } from '@/components/widgets/ChartWidget';
import { TrainingseintraegeDialog } from '@/components/dialogs/TrainingseintraegeDialog';
import { UebungenDialog } from '@/components/dialogs/UebungenDialog';
import { TrainingseintraegeDetails } from '@/components/details/TrainingseintraegeDetails';
import { UebungenDetails } from '@/components/details/UebungenDetails';
import {
  IconBarbell,
  IconPlus,
  IconFlame,
  IconChartBar,
  IconClockHour4,
  IconTrendingUp,
} from '@tabler/icons-react';
import { Button } from '@/components/ui/button';

export type OverlayItem =
  | { type: 'uebungen'; record: Uebungen }
  | { type: 'trainingseintraege'; record: EnrichedTrainingseintraege };

export default function DashboardOverview() {
  const {
    uebungen, trainingseintraege,
    uebungenMap,
    loading, error, fetchAll,
  } = useDashboardData();

  const enrichedTrainingseintraege = enrichTrainingseintraege(trainingseintraege, { uebungenMap });

  const clock = useClock();
  const overlay = useRecordOverlayStack<OverlayItem>();

  // Dialog state
  const [trDialogOpen, setTrDialogOpen] = useState(false);
  const [trEditRecord, setTrEditRecord] = useState<EnrichedTrainingseintraege | undefined>(undefined);
  const [trDefaults, setTrDefaults] = useState<{ uebung?: string; datum?: string } | undefined>(undefined);
  const [uebDialogOpen, setUebDialogOpen] = useState(false);
  const [uebEditRecord, setUebEditRecord] = useState<Uebungen | undefined>(undefined);

  // Satellite add context: uebung pre-selected for adding a Trainingseintrag
  const [addForUebung, setAddForUebung] = useState<string | undefined>(undefined);

  // Filter state
  const [filterUebung, setFilterUebung] = useState<string | null>(null);
  const [muskelSel, setMuskelSel] = useState<ChartSegment<EnrichedTrainingseintraege> | null>(null);

  // Chart rows for volume per muscle group (category chart)
  const chartRows = useMemo<ChartRow<EnrichedTrainingseintraege>[]>(
    () => enrichedTrainingseintraege.map(r => ({ id: `trainingseintraege:${r.record_id}`, data: r })),
    [enrichedTrainingseintraege],
  );

  // Chart rows for trend over time
  const trendRows = useMemo<ChartRow<EnrichedTrainingseintraege>[]>(
    () => enrichedTrainingseintraege.map(r => ({ id: `trainingseintraege:${r.record_id}`, data: r })),
    [enrichedTrainingseintraege],
  );

  // Today's training entries
  const todayKey = format(clock, 'yyyy-MM-dd');
  const todayEntries = useMemo(
    () => enrichedTrainingseintraege.filter(r => r.fields.datum?.startsWith(todayKey)),
    [enrichedTrainingseintraege, todayKey],
  );

  // This week's entries
  const weekStart = format(startOfWeek(clock, { locale: dateFnsLocale() }), 'yyyy-MM-dd');
  const weekEnd = format(endOfWeek(clock, { locale: dateFnsLocale() }), 'yyyy-MM-dd');
  const weekEntries = useMemo(
    () => enrichedTrainingseintraege.filter(r => {
      const d = r.fields.datum?.slice(0, 10) ?? '';
      return d >= weekStart && d <= weekEnd;
    }),
    [enrichedTrainingseintraege, weekStart, weekEnd],
  );

  // Recent entries (last 7 days) for the WorkList, filtered by uebung/muskel
  const recentEntries = useMemo(() => {
    const sevenDaysAgo = format(subDays(clock, 7), 'yyyy-MM-dd');
    return enrichedTrainingseintraege
      .filter(r => {
        const d = r.fields.datum?.slice(0, 10) ?? '';
        if (d < sevenDaysAgo) return false;
        if (filterUebung && extractRecordId(r.fields.uebung) !== filterUebung) return false;
        if (muskelSel) return muskelSel.test({ id: `trainingseintraege:${r.record_id}`, data: r });
        return true;
      })
      .sort((a, b) => (b.fields.datum ?? '').localeCompare(a.fields.datum ?? ''));
  }, [enrichedTrainingseintraege, clock, filterUebung, muskelSel]);

  // Unique exercises trained this week
  const weekUebungen = useMemo(() => {
    const ids = new Set(weekEntries.map(r => extractRecordId(r.fields.uebung)).filter(Boolean));
    return ids.size;
  }, [weekEntries]);

  // Total volume (kg × reps) today
  const todayVolume = useMemo(
    () => todayEntries.reduce((sum, r) => sum + ((r.fields.gewicht_kg ?? 0) * (r.fields.wiederholungen ?? 0)), 0),
    [todayEntries],
  );

  // Context line: name recent exercises
  const recentUebungNames = useMemo(() => {
    const names = todayEntries
      .map(r => r.uebungName)
      .filter(Boolean)
      .filter((v, i, a) => a.indexOf(v) === i);
    return namen(names);
  }, [todayEntries]);

  // Open overlay handlers
  const openTrainingOverlay = useCallback((r: EnrichedTrainingseintraege) => {
    overlay.replace({ type: 'trainingseintraege', record: r });
  }, [overlay]);

  const openUebungOverlay = useCallback((r: Uebungen) => {
    overlay.replace({ type: 'uebungen', record: r });
  }, [overlay]);

  // Delete training entry
  const handleDeleteTraining = useCallback(async (r: EnrichedTrainingseintraege) => {
    const snapshot = [...trainingseintraege];
    try {
      await LivingAppsService.deleteTrainingseintraegeEntry(r.record_id);
      fetchAll();
      undoToast(tx`${r.uebungName} — Eintrag gelöscht`);
    } catch {
      fetchAll();
    }
    void snapshot;
  }, [trainingseintraege, fetchAll]);

  // Hooks go above early returns — DONE. Now plain derivations.

  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  const isEmpty = trainingseintraege.length === 0 && uebungen.length === 0;

  if (isEmpty) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-6 text-center">
        <IconBarbell size={48} className="text-muted-foreground" stroke={1.5} />
        <div>
          <h2 className="text-xl font-semibold mb-2">{tx('Richte dein Training ein')}</h2>
          <p className="text-muted-foreground max-w-sm">{tx('Lege zuerst deine Übungen an, dann kannst du dein Training tracken.')}</p>
        </div>
        <Button onClick={() => setUebDialogOpen(true)}>
          <IconPlus size={16} className="shrink-0 mr-1" />
          {tx('Erste Übung anlegen')}
        </Button>
        <UebungenDialog
          open={uebDialogOpen}
          onClose={() => setUebDialogOpen(false)}
          onSubmit={async (fields) => { await LivingAppsService.createUebungenEntry(fields); fetchAll(); }}
          enablePhotoScan={AI_PHOTO_SCAN['Uebungen']}
          enablePhotoLocation={AI_PHOTO_LOCATION['Uebungen']}
        />
      </div>
    );
  }

  const grussText = gruss(clock);
  const contextLine = todayEntries.length > 0
    ? tx`Heute: ${recentUebungNames} — ${String(todayEntries.length)} Sätze absolviert`
    : weekEntries.length > 0
      ? tx`Diese Woche ${String(weekUebungen)} Übungen trainiert — weiter so!`
      : tx`Noch kein Training diese Woche — los geht\'s!`;

  return (
    <>
      {/* Page header */}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{grussText}</h1>
          <p className="text-muted-foreground mt-1">{contextLine}</p>
        </div>
        <Button
          onClick={() => {
            setTrEditRecord(undefined);
            setTrDefaults({ datum: format(clock, "yyyy-MM-dd'T'HH:mm") });
            setTrDialogOpen(true);
          }}
          className="shrink-0"
        >
          <IconPlus size={16} className="shrink-0 mr-1" />
          {tx('Training eintragen')}
        </Button>
      </div>

      <DashboardGrid
        variant="wide"
        kpis={
          <StatStrip>
            <StatStripItem
              title={tx('Heute Sätze')}
              value={todayEntries.length}
              icon={<IconFlame size={16} className="shrink-0" />}
              tone={todayEntries.length > 0 ? 'success' : 'default'}
            />
            <StatStripItem
              title={tx('Volumen heute (kg)')}
              value={todayVolume > 0 ? `${todayVolume.toLocaleString()} kg` : '—'}
              icon={<IconBarbell size={16} className="shrink-0" />}
              tone={todayVolume > 0 ? 'primary' : 'default'}
            />
            <StatStripItem
              title={tx('Diese Woche')}
              value={weekEntries.length}
              icon={<IconTrendingUp size={16} className="shrink-0" />}
              tone={weekEntries.length > 0 ? 'primary' : 'default'}
            />
            <StatStripItem
              title={tx('Übungen diese Woche')}
              value={weekUebungen}
              icon={<IconChartBar size={16} className="shrink-0" />}
              tone={weekUebungen > 0 ? 'default' : 'default'}
            />
          </StatStrip>
        }
        primary={
          <div className="grid gap-6 md:grid-cols-2">
            {/* Volumen pro Muskelgruppe — filter mode replaces a separate filter */}
            <ChartWidget<EnrichedTrainingseintraege>
              title={tx('Sätze pro Muskelgruppe')}
              rows={chartRows}
              dimension={{
                kind: 'category',
                accessor: r => {
                  const uebId = extractRecordId(r.data.fields.uebung);
                  const ueb = uebId ? uebungenMap.get(uebId) : undefined;
                  return ueb?.fields.muskelgruppe ?? null;
                },
                label: tx('Muskelgruppe'),
              }}
              interaction={{ mode: 'filter', selectedKey: muskelSel?.key ?? null, onSelect: setMuskelSel }}
            />

            {/* Training-Trend über Zeit */}
            <ChartWidget<EnrichedTrainingseintraege>
              title={tx('Trainingseinheiten pro Woche')}
              rows={trendRows}
              dimension={{
                kind: 'time',
                accessor: r => r.data.fields.datum ?? null,
                bucket: 'week',
                label: tx('Datum'),
              }}
              timeEnd={format(clock, 'yyyy-MM-dd')}
            />

            {/* Gewicht-Volumen Trend (kg × Reps) pro Monat */}
            <ChartWidget<EnrichedTrainingseintraege>
              title={tx('Trainingsvolumen pro Monat (kg)')}
              rows={chartRows}
              dimension={{
                kind: 'time',
                accessor: r => r.data.fields.datum ?? null,
                bucket: 'month',
                label: tx('Monat'),
              }}
              measure={{
                aggregate: 'sum',
                label: tx('Volumen'),
                value: r => {
                  const kg = r.data.fields.gewicht_kg ?? 0;
                  const reps = r.data.fields.wiederholungen ?? 0;
                  return kg * reps || null;
                },
                format: 'number',
              }}
              timeEnd={format(clock, 'yyyy-MM-dd')}
            />

            {/* RPE-Verteilung */}
            <ChartWidget<EnrichedTrainingseintraege>
              title={tx('Sätze nach Anstrengungsgrad (RPE)')}
              rows={chartRows}
              dimension={{
                kind: 'category',
                accessor: r => r.data.fields.rpe ?? null,
                label: tx('RPE'),
              }}
            />
          </div>
        }
        aside={
          <>
            {/* Recent training entries */}
            <WorkList
              title={muskelSel ? tx`Sätze — ${muskelSel.label}` : tx('Letzte 7 Tage')}
              items={recentEntries.slice(0, 12).map(r => ({
                id: r.record_id,
                title: r.uebungName || tx('Unbekannte Übung'),
                secondLine: (
                  <>
                    <span className="text-muted-foreground">
                      {r.fields.gewicht_kg != null && r.fields.wiederholungen != null
                        ? tx`${r.fields.gewicht_kg} kg × ${r.fields.wiederholungen} Wdh.`
                        : ''}
                      {r.fields.satznummer != null ? tx` · Satz ${r.fields.satznummer}` : ''}
                    </span>
                    {' · '}
                    <span className="text-muted-foreground text-xs">{formatDateTime(r.fields.datum)}</span>
                  </>
                ),
                action: {
                  label: tx('Bearbeiten'),
                  onClick: () => {
                    setTrEditRecord(r);
                    setTrDialogOpen(true);
                  },
                },
              }))}
              onItemClick={id => {
                const r = enrichedTrainingseintraege.find(x => x.record_id === id);
                if (r) openTrainingOverlay(r);
              }}
              empty={{
                text: tx('Noch keine Einträge in den letzten 7 Tagen'),
                action: {
                  label: tx('Training eintragen'),
                  onClick: () => {
                    setTrDefaults({ datum: format(clock, "yyyy-MM-dd'T'HH:mm") });
                    setTrDialogOpen(true);
                  },
                },
              }}
            />

            {/* Übungen-Liste */}
            <WorkList
              title={appLabel('uebungen')}
              items={uebungen.map(u => ({
                id: u.record_id,
                title: u.fields.name ?? '—',
                secondLine: (
                  <span className="text-muted-foreground">{u.fields.muskelgruppe?.label ?? '—'}</span>
                ),
                action: {
                  label: tx('Eintrag +'),
                  onClick: () => {
                    setTrDefaults({
                      uebung: u.record_id,
                      datum: format(clock, "yyyy-MM-dd'T'HH:mm"),
                    });
                    setTrEditRecord(undefined);
                    setTrDialogOpen(true);
                  },
                },
              }))}
              onItemClick={id => {
                const u = uebungen.find(x => x.record_id === id);
                if (u) openUebungOverlay(u);
              }}
              empty={{
                text: tx('Noch keine Übungen angelegt'),
                action: { label: tx('Übung anlegen'), onClick: () => setUebDialogOpen(true) },
              }}
            />
          </>
        }
      />

      {/* Trainingseintraege Dialog */}
      <TrainingseintraegeDialog
        open={trDialogOpen}
        onClose={() => { setTrDialogOpen(false); setTrEditRecord(undefined); setTrDefaults(undefined); setAddForUebung(undefined); }}
        onSubmit={async (fields) => {
          if (trEditRecord) {
            await LivingAppsService.updateTrainingseintraegeEntry(trEditRecord.record_id, fields);
            undoToast(tx('Eintrag aktualisiert'));
          } else {
            await LivingAppsService.createTrainingseintraegeEntry(fields);
            undoToast(tx('Eintrag gespeichert'));
          }
          fetchAll();
        }}
        defaultValues={trEditRecord?.fields ?? trDefaults}
        recordId={trEditRecord?.record_id}
        uebungenList={uebungen}
        enablePhotoScan={AI_PHOTO_SCAN['Trainingseintraege']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Trainingseintraege']}
      />

      {/* Uebungen Dialog */}
      <UebungenDialog
        open={uebDialogOpen}
        onClose={() => { setUebDialogOpen(false); setUebEditRecord(undefined); }}
        onSubmit={async (fields) => {
          if (uebEditRecord) {
            await LivingAppsService.updateUebungenEntry(uebEditRecord.record_id, fields);
            undoToast(tx('Übung aktualisiert'));
          } else {
            await LivingAppsService.createUebungenEntry(fields);
            undoToast(tx('Übung gespeichert'));
          }
          fetchAll();
        }}
        defaultValues={uebEditRecord?.fields}
        recordId={uebEditRecord?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Uebungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Uebungen']}
      />

      {/* Record Overlay Host */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'trainingseintraege') {
            const r = top.record;
            return (
              <>
                <RecordHeader
                  title={r.uebungName || tx('Trainingseintrag')}
                  subtitle={formatDateTime(r.fields.datum)}
                />
                <TrainingseintraegeDetails
                  record={r}
                  uebungenList={uebungen}
                  onOpenUebungen={u => overlay.push({ type: 'uebungen', record: u })}
                />
              </>
            );
          }
          if (top.type === 'uebungen') {
            const u = top.record;
            return (
              <>
                <RecordHeader
                  title={u.fields.name ?? tx('Übung')}
                  subtitle={u.fields.muskelgruppe?.label}
                />
                <UebungenDetails
                  record={u}
                  trainingseintraegeList={trainingseintraege}
                  onOpenTrainingseintraege={r => {
                    const enriched = enrichedTrainingseintraege.find(e => e.record_id === r.record_id);
                    if (enriched) overlay.push({ type: 'trainingseintraege', record: enriched });
                  }}
                  onAddTrainingseintraege={() => {
                    setAddForUebung(u.record_id);
                    setTrDefaults({
                      uebung: u.record_id,
                      datum: format(clock, "yyyy-MM-dd'T'HH:mm"),
                    });
                    setTrEditRecord(undefined);
                    setTrDialogOpen(true);
                  }}
                />
              </>
            );
          }
          return null;
        }}
        onEdit={top => {
          if (top.type === 'trainingseintraege') {
            setTrEditRecord(top.record);
            setTrDialogOpen(true);
          } else if (top.type === 'uebungen') {
            setUebEditRecord(top.record);
            setUebDialogOpen(true);
          }
        }}
      />
    </>
  );
}
