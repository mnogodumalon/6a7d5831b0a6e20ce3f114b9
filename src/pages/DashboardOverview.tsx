import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichTrainingseintraege } from '@/lib/enrich';
import type { EnrichedTrainingseintraege } from '@/types/enriched';
import type { Uebungen, Trainingseintraege } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, extractRecordId, createRecordUrl } from '@/services/livingAppsService';
import { formatDate, formatDateTime } from '@/lib/formatters';
import { DashboardSkeleton, DashboardError } from '@/components/DashboardStates';
import { useState, useMemo, useCallback } from 'react';
import { format, parseISO, isToday, subDays, startOfDay } from 'date-fns';
import { tx, appLabel, fieldLabel } from '@/i18n';
import { useClock, gruss, undoToast } from '@/lib/polish';
import { DashboardGrid } from '@/components/DashboardGrid';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import { ChartWidget, ChartSkeleton, type ChartRow } from '@/components/widgets/ChartWidget';
import {
  useRecordOverlayStack,
  RecordOverlayHost,
  RecordHeader,
} from '@/components/widgets/RecordView';
import { TrainingseintraegeDetails } from '@/components/details/TrainingseintraegeDetails';
import { UebungenDetails } from '@/components/details/UebungenDetails';
import { TrainingseintraegeDialog } from '@/components/dialogs/TrainingseintraegeDialog';
import type { TrainingseintraegeDialogDefaults } from '@/components/dialogs/TrainingseintraegeDialog';
import { UebungenDialog } from '@/components/dialogs/UebungenDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { Button } from '@/components/ui/button';
import {
  IconPlus,
  IconBarbell,
  IconTrendingUp,
  IconFlame,
  IconTarget,
  IconHistory,
  IconChartBar,
  IconList,
  IconClock,
  IconRun,
} from '@tabler/icons-react';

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
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editEntry, setEditEntry] = useState<TrainingseintraegeDialogDefaults | undefined>(undefined);
  const [editEntryId, setEditEntryId] = useState<string | undefined>(undefined);
  const [uebungDialogOpen, setUebungDialogOpen] = useState(false);
  const [editUebung, setEditUebung] = useState<Uebungen | undefined>(undefined);

  // Quick-log: prefill selected exercise
  const [quickLogUebungId, setQuickLogUebungId] = useState<string | null>(null);
  const [selectedUebungFilter, setSelectedUebungFilter] = useState<string | null>(null);

  // Today key
  const todayKey = format(clock, 'yyyy-MM-dd');

  // Today's entries
  const todayEntries = useMemo(() =>
    enrichedTrainingseintraege.filter(e =>
      e.fields.datum && e.fields.datum.slice(0, 10) === todayKey
    ).sort((a, b) => (b.fields.datum ?? '').localeCompare(a.fields.datum ?? '')),
    [enrichedTrainingseintraege, todayKey]
  );

  // This week's entries (last 7 days)
  const weekEntries = useMemo(() => {
    const cutoff = format(subDays(clock, 7), 'yyyy-MM-dd');
    return enrichedTrainingseintraege.filter(e =>
      e.fields.datum && e.fields.datum.slice(0, 10) >= cutoff
    );
  }, [enrichedTrainingseintraege, clock]);

  // Max weight per exercise (personal records)
  const personalRecords = useMemo(() => {
    const pr = new Map<string, number>();
    for (const e of enrichedTrainingseintraege) {
      const uid = extractRecordId(e.fields.uebung);
      if (!uid || !e.fields.gewicht_kg) continue;
      if (!pr.has(uid) || e.fields.gewicht_kg > pr.get(uid)!) {
        pr.set(uid, e.fields.gewicht_kg);
      }
    }
    return pr;
  }, [enrichedTrainingseintraege]);

  // Total volume today (kg × reps)
  const todayVolume = useMemo(() =>
    todayEntries.reduce((s, e) => s + (e.fields.gewicht_kg ?? 0) * (e.fields.wiederholungen ?? 0), 0),
    [todayEntries]
  );

  // Distinct training days this week
  const trainingDaysThisWeek = useMemo(() => {
    const days = new Set(weekEntries.map(e => e.fields.datum?.slice(0, 10)).filter(Boolean));
    return days.size;
  }, [weekEntries]);

  // Context greeting line
  const contextLine = useMemo(() => {
    if (todayEntries.length === 0 && uebungen.length === 0) {
      return tx('Leg los — trag deine erste Übung ein!');
    }
    if (todayEntries.length === 0) {
      const lastEntry = [...enrichedTrainingseintraege].sort((a, b) =>
        (b.fields.datum ?? '').localeCompare(a.fields.datum ?? '')
      )[0];
      if (lastEntry?.fields.datum) {
        return tx`Letztes Training: ${formatDate(lastEntry.fields.datum)} — bereit für heute?`;
      }
      return tx('Noch kein Training heute — fang an!');
    }
    const satzCount = todayEntries.length;
    const exSet = new Set(todayEntries.map(e => e.uebungName).filter(Boolean));
    if (exSet.size === 1) {
      const name = [...exSet][0];
      return tx`${satzCount} Sätze ${name} heute — stark!`;
    }
    return tx`${satzCount} Sätze, ${exSet.size} Übungen heute — weiter so!`;
  }, [todayEntries, enrichedTrainingseintraege, uebungen.length]);

  // Open create dialog with optional prefill
  const openCreateDialog = useCallback((uebungId?: string) => {
    const now = format(clock, "yyyy-MM-dd'T'HH:mm");
    const lastSatz = todayEntries
      .filter(e => !uebungId || extractRecordId(e.fields.uebung) === uebungId)
      .reduce((max, e) => Math.max(max, e.fields.satznummer ?? 0), 0);
    setEditEntry({
      datum: now,
      uebung: uebungId,
      satznummer: lastSatz + 1,
    });
    setEditEntryId(undefined);
    setDialogOpen(true);
  }, [clock, todayEntries]);

  const openEditDialog = useCallback((entry: EnrichedTrainingseintraege) => {
    setEditEntry({
      datum: entry.fields.datum,
      uebung: extractRecordId(entry.fields.uebung) ?? undefined,
      satznummer: entry.fields.satznummer,
      gewicht_kg: entry.fields.gewicht_kg,
      wiederholungen: entry.fields.wiederholungen,
      rpe: entry.fields.rpe?.key,
      notiz: entry.fields.notiz,
    });
    setEditEntryId(entry.record_id);
    setDialogOpen(true);
  }, []);

  const handleSubmitEntry = useCallback(async (fields: Trainingseintraege['fields']) => {
    if (editEntryId) {
      await LivingAppsService.updateTrainingseintraegeEntry(editEntryId, fields);
      undoToast(tx`Satz aktualisiert`, async () => {
        // undo: just refetch
        await fetchAll();
      });
    } else {
      await LivingAppsService.createTrainingseintraegeEntry(fields);
      undoToast(tx`Satz eingetragen ✓`);
    }
    await fetchAll();
  }, [editEntryId, fetchAll]);

  const handleDeleteEntry = useCallback(async (id: string) => {
    const entry = enrichedTrainingseintraege.find(e => e.record_id === id);
    await LivingAppsService.deleteTrainingseintraegeEntry(id);
    undoToast(tx`Satz gelöscht`, async () => {
      if (entry) {
        await LivingAppsService.createTrainingseintraegeEntry(entry.fields);
        await fetchAll();
      }
    });
    await fetchAll();
  }, [enrichedTrainingseintraege, fetchAll]);

  // ChartWidget rows: weight trend (all entries)
  const allRows: ChartRow<EnrichedTrainingseintraege>[] = useMemo(() =>
    enrichedTrainingseintraege.map(e => ({
      id: `trainingseintraege:${e.record_id}`,
      data: e,
    })),
    [enrichedTrainingseintraege]
  );

  // Filter rows by selected exercise for trend chart
  const trendRows = useMemo(() => {
    if (!selectedUebungFilter) return allRows;
    return allRows.filter(r => extractRecordId(r.data.fields.uebung) === selectedUebungFilter);
  }, [allRows, selectedUebungFilter]);

  // Volume chart rows (all, for muskelgruppe breakdown)
  const uebungenRows: ChartRow<Uebungen>[] = useMemo(() =>
    uebungen.map(u => ({
      id: `uebungen:${u.record_id}`,
      data: u,
    })),
    [uebungen]
  );

  // Muskelgruppe options (for chart)
  const muskelgruppeOptions = useMemo(() =>
    LOOKUP_OPTIONS['uebungen']?.['muskelgruppe'] ?? [],
    []
  );

  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  // Empty state
  if (uebungen.length === 0 && trainingseintraege.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{gruss(clock)}</h1>
          <p className="text-muted-foreground mt-1">{tx('Willkommen bei FitTrack — dein persönlicher Fitness-Tracker.')}</p>
        </div>
        <div className="flex flex-col items-center justify-center py-16 gap-6 rounded-2xl border border-dashed border-border bg-muted/30">
          <IconBarbell size={48} className="text-muted-foreground" stroke={1.5} />
          <div className="text-center max-w-sm">
            <h2 className="text-lg font-semibold text-foreground mb-2">{tx('Starte dein Training')}</h2>
            <p className="text-sm text-muted-foreground">{tx('Leg zuerst deine Übungen an, dann kannst du Sätze in Sekunden eintragen.')}</p>
          </div>
          <div className="flex gap-3">
            <Button onClick={() => setUebungDialogOpen(true)} className="gap-2">
              <IconPlus size={16} />
              {tx('Erste Übung anlegen')}
            </Button>
            <Button variant="outline" onClick={() => openCreateDialog()} className="gap-2">
              <IconPlus size={16} />
              {tx('Satz eintragen')}
            </Button>
          </div>
        </div>

        <UebungenDialog
          open={uebungDialogOpen}
          onClose={() => setUebungDialogOpen(false)}
          onSubmit={async (fields) => {
            await LivingAppsService.createUebungenEntry(fields);
            await fetchAll();
          }}
          enablePhotoScan={AI_PHOTO_SCAN['Uebungen']}
          enablePhotoLocation={AI_PHOTO_LOCATION['Uebungen']}
        />
        <TrainingseintraegeDialog
          open={dialogOpen}
          onClose={() => setDialogOpen(false)}
          onSubmit={handleSubmitEntry}
          defaultValues={editEntry}
          recordId={editEntryId}
          uebungenList={uebungen}
          enablePhotoScan={AI_PHOTO_SCAN['Trainingseintraege']}
          enablePhotoLocation={AI_PHOTO_LOCATION['Trainingseintraege']}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-foreground truncate">{gruss(clock)}</h1>
          <p className="text-muted-foreground mt-1 text-sm">{contextLine}</p>
        </div>
        <Button onClick={() => openCreateDialog()} className="gap-2 shrink-0">
          <IconPlus size={16} />
          {tx('Satz eintragen')}
        </Button>
      </div>

      <DashboardGrid
        variant="wide"
        kpis={
          <StatStrip>
            <StatStripItem
              title={tx('Heute')}
              value={todayEntries.length}
              icon={<IconFlame size={16} />}
              tone={todayEntries.length > 0 ? 'success' : 'default'}
            />
            <StatStripItem
              title={tx('Sätze')}
              value={todayEntries.length}
              icon={<IconList size={16} />}
              tone="default"
            />
            <StatStripItem
              title={tx('Volumen heute')}
              value={todayVolume > 0 ? `${Math.round(todayVolume)} kg` : '—'}
              icon={<IconBarbell size={16} />}
              tone={todayVolume > 0 ? 'primary' : 'default'}
            />
            <StatStripItem
              title={tx('Trainingstage Woche')}
              value={trainingDaysThisWeek}
              icon={<IconTarget size={16} />}
              tone={trainingDaysThisWeek >= 3 ? 'success' : trainingDaysThisWeek >= 1 ? 'primary' : 'default'}
            />
            <StatStripItem
              title={tx('Übungen gesamt')}
              value={uebungen.length}
              icon={<IconRun size={16} />}
              tone="default"
            />
          </StatStrip>
        }
        primary={
          <div className="space-y-4">
            {/* Quick-Log: Übungen als Schnellwahl-Buttons */}
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <IconBarbell size={16} className="text-primary shrink-0" />
                  {tx('Schnell-Eintrag')}
                </h2>
                <button
                  className="text-xs text-primary hover:underline"
                  onClick={() => setUebungDialogOpen(true)}
                >
                  + {tx('Neue Übung')}
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {uebungen.slice(0, 12).map(u => {
                  const pr = personalRecords.get(u.record_id);
                  const lastSet = [...enrichedTrainingseintraege]
                    .filter(e => extractRecordId(e.fields.uebung) === u.record_id)
                    .sort((a, b) => (b.fields.datum ?? '').localeCompare(a.fields.datum ?? ''))[0];
                  const isActive = quickLogUebungId === u.record_id;
                  return (
                    <button
                      key={u.record_id}
                      onClick={() => {
                        setQuickLogUebungId(u.record_id);
                        openCreateDialog(u.record_id);
                      }}
                      className={`flex flex-col items-start px-3 py-2 rounded-lg border text-left transition-colors min-w-0 ${
                        isActive
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border bg-muted/40 hover:border-primary/50 hover:bg-primary/5 text-foreground'
                      }`}
                    >
                      <span className="text-sm font-medium truncate max-w-[120px]">{u.fields.name}</span>
                      {lastSet && (
                        <span className="text-xs text-muted-foreground mt-0.5">
                          {lastSet.fields.gewicht_kg} {tx('kg ×')} {lastSet.fields.wiederholungen}
                        </span>
                      )}
                      {pr && !lastSet && (
                        <span className="text-xs text-muted-foreground mt-0.5">{tx('PR:')} {pr} {tx('kg')}</span>
                      )}
                    </button>
                  );
                })}
                <button
                  onClick={() => openCreateDialog()}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-border text-muted-foreground hover:border-primary/50 hover:text-primary transition-colors"
                >
                  <IconPlus size={14} />
                  <span className="text-sm">{tx('Manuell')}</span>
                </button>
              </div>
            </div>

            {/* Charts: Gewichtsverlauf pro Übung */}
            {enrichedTrainingseintraege.length >= 3 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Trend: Gewicht über Zeit (alle oder gefiltert) */}
                <div>
                  {/* Exercise filter for trend */}
                  <div className="flex items-center gap-2 mb-2 flex-wrap">
                    <span className="text-xs text-muted-foreground">{tx('Gewichtstrend')}:</span>
                    <button
                      onClick={() => setSelectedUebungFilter(null)}
                      className={`text-xs px-2 py-0.5 rounded-full border transition-colors ${
                        !selectedUebungFilter
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border text-muted-foreground hover:border-primary/30'
                      }`}
                    >
                      {tx('Alle')}
                    </button>
                    {uebungen.slice(0, 6).map(u => (
                      <button
                        key={u.record_id}
                        onClick={() => setSelectedUebungFilter(
                          selectedUebungFilter === u.record_id ? null : u.record_id
                        )}
                        className={`text-xs px-2 py-0.5 rounded-full border transition-colors truncate max-w-[100px] ${
                          selectedUebungFilter === u.record_id
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border text-muted-foreground hover:border-primary/30'
                        }`}
                      >
                        {u.fields.name}
                      </button>
                    ))}
                  </div>
                  <ChartWidget
                    title={tx('Gewicht (kg) über Zeit')}
                    rows={trendRows}
                    dimension={{
                      kind: 'time',
                      accessor: r => r.data.fields.datum ?? null,
                    }}
                    measure={{
                      aggregate: 'avg',
                      label: tx('⌀ Gewicht'),
                      value: r => r.data.fields.gewicht_kg ?? null,
                      format: 'number',
                    }}
                  />
                </div>

                {/* Volumen pro Muskelgruppe */}
                <ChartWidget
                  title={tx('Sätze pro Muskelgruppe')}
                  rows={(() => {
                    // Join: each training entry gets its exercise's Muskelgruppe
                    return enrichedTrainingseintraege.map(e => {
                      const uid = extractRecordId(e.fields.uebung);
                      const ueb = uid ? uebungenMap.get(uid) : undefined;
                      return {
                        id: `te:${e.record_id}`,
                        data: { ...e, _muskelgruppe: ueb?.fields.muskelgruppe },
                      };
                    });
                  })()}
                  dimension={{
                    kind: 'category',
                    accessor: r => (r.data as EnrichedTrainingseintraege & { _muskelgruppe?: { label: string } })._muskelgruppe ?? null,
                  }}
                />
              </div>
            )}
          </div>
        }
        aside={
          <>
            {/* Heutige Session */}
            <WorkList
              title={tx('Heutige Session')}
              items={todayEntries.map(e => {
                const uid = extractRecordId(e.fields.uebung);
                const ueb = uid ? uebungenMap.get(uid) : undefined;
                return {
                  id: e.record_id,
                  title: e.uebungName || ueb?.fields.name || tx('Unbekannte Übung'),
                  secondLine: (
                    <span className="text-muted-foreground text-xs">
                      {tx('Satz')} {e.fields.satznummer} · <span className="font-medium text-foreground">{e.fields.gewicht_kg} {tx('kg')}</span> × {e.fields.wiederholungen} {tx('Wdh.')}
                      {e.fields.rpe && <span className="ml-1 text-muted-foreground">{tx('· RPE')} {e.fields.rpe.label?.split('–')[0]?.trim()}</span>}
                    </span>
                  ),
                  action: {
                    label: tx('Bearbeiten'),
                    onClick: () => openEditDialog(e),
                  },
                };
              })}
              onItemClick={id => {
                const entry = enrichedTrainingseintraege.find(e => e.record_id === id);
                if (entry) overlay.replace({ type: 'trainingseintraege', record: entry });
              }}
              empty={{
                text: tx('Noch keine Sätze heute — leg los!'),
                action: { label: tx('Ersten Satz eintragen'), onClick: () => openCreateDialog() },
              }}
            />

            {/* Letzte Trainings (vergangene Tage) */}
            <WorkList
              title={tx('Letzte 7 Tage')}
              max={8}
              items={weekEntries
                .filter(e => e.fields.datum && e.fields.datum.slice(0, 10) !== todayKey)
                .sort((a, b) => (b.fields.datum ?? '').localeCompare(a.fields.datum ?? ''))
                .slice(0, 8)
                .map(e => ({
                  id: e.record_id,
                  title: e.uebungName || tx('Übung'),
                  secondLine: (
                    <span className="text-muted-foreground text-xs">
                      {e.fields.datum ? formatDate(e.fields.datum) : '—'} · {e.fields.gewicht_kg} {tx('kg ×')} {e.fields.wiederholungen}
                    </span>
                  ),
                  action: {
                    label: tx('Öffnen'),
                    onClick: () => {
                      const entry = enrichedTrainingseintraege.find(r => r.record_id === e.record_id);
                      if (entry) overlay.replace({ type: 'trainingseintraege', record: entry });
                    },
                  },
                }))}
              onItemClick={id => {
                const entry = enrichedTrainingseintraege.find(e => e.record_id === id);
                if (entry) overlay.replace({ type: 'trainingseintraege', record: entry });
              }}
              empty={{
                text: tx('Kein Training in den letzten 7 Tagen'),
                action: { label: tx('Satz eintragen'), onClick: () => openCreateDialog() },
              }}
            />
          </>
        }
      />

      {/* Dialogs */}
      <TrainingseintraegeDialog
        open={dialogOpen}
        onClose={() => { setDialogOpen(false); setQuickLogUebungId(null); }}
        onSubmit={handleSubmitEntry}
        defaultValues={editEntry}
        recordId={editEntryId}
        uebungenList={uebungen}
        enablePhotoScan={AI_PHOTO_SCAN['Trainingseintraege']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Trainingseintraege']}
      />
      <UebungenDialog
        open={uebungDialogOpen}
        onClose={() => { setUebungDialogOpen(false); setEditUebung(undefined); }}
        onSubmit={async (fields) => {
          if (editUebung) {
            await LivingAppsService.updateUebungenEntry(editUebung.record_id, fields);
            undoToast(tx`Übung aktualisiert`);
          } else {
            await LivingAppsService.createUebungenEntry(fields);
            undoToast(tx`Übung angelegt`);
          }
          await fetchAll();
        }}
        defaultValues={editUebung?.fields}
        recordId={editUebung?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Uebungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Uebungen']}
      />

      {/* Overlay Stack */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'trainingseintraege') {
            const r = top.record;
            return (
              <>
                <RecordHeader
                  title={r.uebungName || tx('Trainingseintrag')}
                  subtitle={r.fields.datum ? formatDateTime(r.fields.datum) : undefined}
                  badges={
                    <span className="text-sm text-muted-foreground">
                      {tx('Satz')} {r.fields.satznummer} · {r.fields.gewicht_kg} {tx('kg ×')} {r.fields.wiederholungen} {tx('Wdh.')}
                    </span>
                  }
                />
                <TrainingseintraegeDetails
                  record={r}
                  uebungenList={uebungen}
                  onOpenUebungen={ueb => overlay.push({ type: 'uebungen', record: ueb })}
                />
              </>
            );
          }
          if (top.type === 'uebungen') {
            const r = top.record;
            return (
              <>
                <RecordHeader
                  title={r.fields.name ?? tx('Übung')}
                  subtitle={r.fields.muskelgruppe?.label}
                />
                <UebungenDetails
                  record={r}
                  trainingseintraegeList={trainingseintraege}
                  onOpenTrainingseintraege={entry => {
                    const enriched = enrichedTrainingseintraege.find(e => e.record_id === entry.record_id);
                    if (enriched) overlay.push({ type: 'trainingseintraege', record: enriched });
                  }}
                  onAddTrainingseintraege={() => {
                    openCreateDialog(r.record_id);
                  }}
                />
              </>
            );
          }
          return null;
        }}
        onEdit={top => {
          if (top.type === 'trainingseintraege') {
            openEditDialog(top.record);
          } else if (top.type === 'uebungen') {
            setEditUebung(top.record);
            setUebungDialogOpen(true);
          }
        }}
        footer={top => {
          if (top.type === 'trainingseintraege') {
            return {
              label: tx('Satz löschen'),
              onClick: async () => {
                await handleDeleteEntry(top.record.record_id);
                overlay.close();
              },
            };
          }
          return undefined;
        }}
      />
    </div>
  );
}
