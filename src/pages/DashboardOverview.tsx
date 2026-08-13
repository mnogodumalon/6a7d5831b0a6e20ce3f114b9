import { useState, useMemo, useCallback } from 'react';
import { format } from 'date-fns';
import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichTrainingseintraege } from '@/lib/enrich';
import type { EnrichedTrainingseintraege } from '@/types/enriched';
import type { Uebungen, Trainingseintraege } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS, lookupOption } from '@/types/app';
import { LivingAppsService, extractRecordId, createRecordUrl } from '@/services/livingAppsService';
import { formatDate, formatDateTime } from '@/lib/formatters';
import { DashboardSkeleton, DashboardError } from '@/components/DashboardStates';
import { DashboardGrid } from '@/components/DashboardGrid';
import { WorkList } from '@/components/WorkList';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { ChartWidget, type ChartRow, type ChartSegment } from '@/components/widgets/ChartWidget';
import {
  useRecordOverlayStack,
  RecordOverlayHost,
  RecordHeader,
  RecordAttachments,
} from '@/components/widgets/RecordView';
import { TrainingseintraegeDetails } from '@/components/details/TrainingseintraegeDetails';
import { UebungenDetails } from '@/components/details/UebungenDetails';
import { TrainingseintraegeDialog } from '@/components/dialogs/TrainingseintraegeDialog';
import { UebungenDialog } from '@/components/dialogs/UebungenDialog';
import type { TrainingseintraegeDialogDefaults } from '@/components/dialogs/TrainingseintraegeDialog';
import type { UebungenDialogDefaults } from '@/components/dialogs/UebungenDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import { tx, appLabel } from '@/i18n';
import {
  IconPlus,
  IconBarbell,
  IconFlame,
  IconTrendingUp,
  IconListCheck,
  IconAlertCircle,
} from '@tabler/icons-react';
import { Button } from '@/components/ui/button';

// Pre-generated overlay union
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

  // Dialog state
  const [teDialogOpen, setTeDialogOpen] = useState(false);
  const [teDialogDefaults, setTeDialogDefaults] = useState<TrainingseintraegeDialogDefaults | undefined>(undefined);
  const [teEditRecord, setTeEditRecord] = useState<EnrichedTrainingseintraege | undefined>(undefined);

  const [uebDialogOpen, setUebDialogOpen] = useState(false);
  const [uebDialogDefaults, setUebDialogDefaults] = useState<UebungenDialogDefaults | undefined>(undefined);
  const [uebEditRecord, setUebEditRecord] = useState<Uebungen | undefined>(undefined);

  // Chart filter state
  const [muskelSel, setMuskelSel] = useState<ChartSegment<EnrichedTrainingseintraege> | null>(null);

  const enrichedTrainingseintraege = useMemo(
    () => enrichTrainingseintraege(trainingseintraege, { uebungenMap }),
    [trainingseintraege, uebungenMap]
  );

  const todayKey = format(clock, 'yyyy-MM-dd');

  // Derived: einträge der letzten 7 Tage
  const recentEntries = useMemo(() => {
    return [...enrichedTrainingseintraege]
      .filter(r => r.fields.datum)
      .sort((a, b) => (b.fields.datum ?? '').localeCompare(a.fields.datum ?? ''));
  }, [enrichedTrainingseintraege]);

  // Einträge heute
  const todayEntries = useMemo(() => {
    return recentEntries.filter(r => (r.fields.datum ?? '').startsWith(todayKey));
  }, [recentEntries, todayKey]);

  // Unique trainingstage
  const trainingstage = useMemo(() => {
    const days = new Set(
      enrichedTrainingseintraege.map(r => (r.fields.datum ?? '').slice(0, 10)).filter(Boolean)
    );
    return days.size;
  }, [enrichedTrainingseintraege]);

  // Letzte 7 Tage
  const last7days = useMemo(() => {
    const cutoff = format(new Date(clock.getTime() - 7 * 24 * 60 * 60 * 1000), 'yyyy-MM-dd');
    return enrichedTrainingseintraege.filter(r => (r.fields.datum ?? '') >= cutoff);
  }, [enrichedTrainingseintraege, clock]);

  // Chart rows
  const chartRows: ChartRow<EnrichedTrainingseintraege>[] = useMemo(
    () => enrichedTrainingseintraege.map(r => ({ id: `te:${r.record_id}`, data: r })),
    [enrichedTrainingseintraege]
  );

  // Muskelgruppe-Mapping via Übungen
  const getMuscleFromEntry = useCallback((entry: EnrichedTrainingseintraege) => {
    const uebungId = extractRecordId(entry.fields.uebung);
    if (!uebungId) return null;
    const ueb = uebungenMap.get(uebungId);
    return ueb?.fields.muskelgruppe ?? null;
  }, [uebungenMap]);

  // Aside-Einträge: gefiltert nach Muskelgruppe falls selektiert
  const filteredEntries = useMemo(() => {
    if (!muskelSel) return recentEntries;
    return recentEntries.filter(r => muskelSel.test({ id: `te:${r.record_id}`, data: r }));
  }, [recentEntries, muskelSel]);

  // Context line: Benennung der aktuellen Trainingsphase
  const contextLine = useMemo(() => {
    if (enrichedTrainingseintraege.length === 0) return tx('Starte dein erstes Training!');
    if (todayEntries.length > 0) {
      const names = [...new Set(todayEntries.map(e => e.uebungName).filter(Boolean))];
      return tx`Heute: ${namen(names)} – ${todayEntries.length} Sätze`;
    }
    const latestEntry = recentEntries[0];
    if (latestEntry) {
      return tx`Letztes Training: ${formatDateTime(latestEntry.fields.datum)}`;
    }
    return tx('Bereit für das nächste Training?');
  }, [enrichedTrainingseintraege, todayEntries, recentEntries]);

  // ─── Early returns — alle Hooks MÜSSEN oben sein ───
  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  // ─── Handlers ───
  function openCreateTE(defaults?: TrainingseintraegeDialogDefaults) {
    setTeEditRecord(undefined);
    setTeDialogDefaults(defaults);
    setTeDialogOpen(true);
  }

  function openEditTE(record: EnrichedTrainingseintraege) {
    setTeEditRecord(record);
    setTeDialogDefaults(record.fields as TrainingseintraegeDialogDefaults);
    setTeDialogOpen(true);
  }

  function openCreateUeb() {
    setUebEditRecord(undefined);
    setUebDialogDefaults(undefined);
    setUebDialogOpen(true);
  }

  function openEditUeb(record: Uebungen) {
    setUebEditRecord(record);
    setUebDialogDefaults(record.fields as UebungenDialogDefaults);
    setUebDialogOpen(true);
  }

  // Empty state
  if (uebungen.length === 0 && enrichedTrainingseintraege.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{gruss(clock)}</h1>
          <p className="text-muted-foreground mt-1">{tx('Richte dein FitTrack ein und starte dein erstes Training!')}</p>
        </div>
        <div className="flex flex-col items-center justify-center py-24 gap-4 text-center">
          <IconBarbell size={48} className="text-muted-foreground" stroke={1.5} />
          <h2 className="text-xl font-semibold">{tx('Noch keine Übungen angelegt')}</h2>
          <p className="text-muted-foreground max-w-sm">{tx('Lege zuerst deine Übungen an, dann kannst du Trainingseinträge erfassen.')}</p>
          <div className="flex gap-3 flex-wrap justify-center">
            <Button onClick={openCreateUeb}>
              <IconPlus size={16} className="mr-2 shrink-0" />
              {tx('Erste Übung anlegen')}
            </Button>
            <Button variant="outline" onClick={() => openCreateTE()}>
              <IconPlus size={16} className="mr-2 shrink-0" />
              {tx('Training erfassen')}
            </Button>
          </div>
        </div>

        <TrainingseintraegeDialog
          open={teDialogOpen}
          onClose={() => setTeDialogOpen(false)}
          onSubmit={async (fields) => { await LivingAppsService.createTrainingseintraegeEntry(fields); fetchAll(); }}
          defaultValues={teDialogDefaults}
          uebungenList={uebungen}
          enablePhotoScan={AI_PHOTO_SCAN['Trainingseintraege']}
          enablePhotoLocation={AI_PHOTO_LOCATION['Trainingseintraege']}
        />
        <UebungenDialog
          open={uebDialogOpen}
          onClose={() => setUebDialogOpen(false)}
          onSubmit={async (fields) => { await LivingAppsService.createUebungenEntry(fields); fetchAll(); }}
          defaultValues={uebDialogDefaults}
          enablePhotoScan={AI_PHOTO_SCAN['Uebungen']}
          enablePhotoLocation={AI_PHOTO_LOCATION['Uebungen']}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{gruss(clock)}</h1>
          <p className="text-muted-foreground mt-1">{contextLine}</p>
        </div>
        <div className="flex gap-2 flex-wrap shrink-0">
          <Button variant="outline" size="sm" onClick={openCreateUeb}>
            <IconPlus size={16} className="mr-1.5 shrink-0" />
            {appLabel('uebungen')}
          </Button>
          <Button size="sm" onClick={() => openCreateTE()}>
            <IconPlus size={16} className="mr-1.5 shrink-0" />
            {tx('Training erfassen')}
          </Button>
        </div>
      </div>

      <DashboardGrid
        variant="wide"
        kpis={
          <StatStrip>
            <StatStripItem
              title={tx('Übungen')}
              value={uebungen.length}
              icon={<IconBarbell size={16} className="shrink-0" />}
            />
            <StatStripItem
              title={tx('Trainingstage')}
              value={trainingstage}
              icon={<IconListCheck size={16} className="shrink-0" />}
            />
            <StatStripItem
              title={tx('Heute')}
              value={todayEntries.length}
              tone={todayEntries.length > 0 ? 'success' : 'default'}
              icon={<IconFlame size={16} className="shrink-0" />}
            />
            <StatStripItem
              title={tx('Letzte 7 Tage')}
              value={last7days.length}
              tone={last7days.length > 0 ? 'primary' : 'default'}
              icon={<IconTrendingUp size={16} className="shrink-0" />}
            />
          </StatStrip>
        }
        primary={
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Chart 1: Sätze pro Muskelgruppe */}
            <ChartWidget
              title={tx('Sätze pro Muskelgruppe')}
              rows={chartRows}
              dimension={{
                kind: 'category',
                accessor: r => getMuscleFromEntry(r.data),
              }}
              interaction={{
                mode: 'filter',
                selectedKey: muskelSel?.key ?? null,
                onSelect: setMuskelSel,
              }}
            />

            {/* Chart 2: Trainingsvolumen über Zeit */}
            <ChartWidget
              title={tx('Trainingseinträge über Zeit')}
              rows={chartRows}
              dimension={{
                kind: 'time',
                accessor: r => r.data.fields.datum ?? null,
              }}
              measure={{
                aggregate: 'sum',
                label: tx('Gesamtgewicht (kg)'),
                value: r => r.data.fields.gewicht_kg ?? null,
                format: 'number',
              }}
            />
          </div>
        }
        aside={
          <>
            <WorkList
              title={tx('Letzte Trainings')}
              items={filteredEntries.slice(0, 10).map(r => ({
                id: r.record_id,
                title: r.uebungName || tx('Unbekannte Übung'),
                secondLine: (
                  <>
                    <span className="text-muted-foreground">
                      {formatDateTime(r.fields.datum)}
                    </span>
                    {r.fields.gewicht_kg != null && (
                      <span className="text-muted-foreground">
                        {' · '}{r.fields.gewicht_kg} {tx('kg ×')} {r.fields.wiederholungen}
                      </span>
                    )}
                  </>
                ),
                action: {
                  label: tx('Bearbeiten'),
                  onClick: () => openEditTE(r),
                },
              }))}
              onItemClick={id => {
                const r = enrichedTrainingseintraege.find(e => e.record_id === id);
                if (r) overlay.replace({ type: 'trainingseintraege', record: r });
              }}
              empty={{
                text: tx('Noch keine Trainingseinträge – starte dein erstes Training!'),
                action: { label: tx('Training erfassen'), onClick: () => openCreateTE() },
              }}
            />

            <WorkList
              title={appLabel('uebungen')}
              items={uebungen.slice(0, 8).map(u => ({
                id: u.record_id,
                title: u.fields.name ?? '—',
                secondLine: (
                  <span className="text-muted-foreground">
                    {u.fields.muskelgruppe?.label ?? ''}
                  </span>
                ),
                action: {
                  label: tx('Bearbeiten'),
                  onClick: () => openEditUeb(u),
                },
              }))}
              onItemClick={id => {
                const u = uebungen.find(e => e.record_id === id);
                if (u) overlay.replace({ type: 'uebungen', record: u });
              }}
              empty={{
                text: tx('Keine Übungen vorhanden'),
                action: { label: tx('Übung anlegen'), onClick: openCreateUeb },
              }}
            />
          </>
        }
      />

      {/* Overlay */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'trainingseintraege') {
            const r = top.record;
            return (
              <>
                <RecordHeader
                  title={r.uebungName || tx('Training')}
                  subtitle={formatDateTime(r.fields.datum)}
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
            const u = top.record;
            return (
              <>
                <RecordHeader
                  title={u.fields.name ?? '—'}
                  subtitle={u.fields.muskelgruppe?.label}
                />
                <UebungenDetails
                  record={u}
                  trainingseintraegeList={trainingseintraege}
                  onOpenTrainingseintraege={te => {
                    const enriched = enrichedTrainingseintraege.find(e => e.record_id === te.record_id);
                    if (enriched) overlay.push({ type: 'trainingseintraege', record: enriched });
                  }}
                  onAddTrainingseintraege={() => {
                    setTeDialogOpen(false);
                    openCreateTE({ uebung: u.record_id });
                  }}
                />
              </>
            );
          }
          return null;
        }}
        onEdit={top => {
          if (top.type === 'trainingseintraege') openEditTE(top.record);
          if (top.type === 'uebungen') openEditUeb(top.record);
        }}
      />

      {/* Trainingseinträge Dialog */}
      <TrainingseintraegeDialog
        open={teDialogOpen}
        onClose={() => { setTeDialogOpen(false); setTeEditRecord(undefined); }}
        onSubmit={async (fields) => {
          if (teEditRecord) {
            const prev = trainingseintraege.find(r => r.record_id === teEditRecord.record_id);
            setTrainingseintraege(ts => ts.map(r =>
              r.record_id === teEditRecord.record_id ? { ...r, fields: { ...r.fields, ...fields as Trainingseintraege['fields'] } } : r
            ));
            try {
              await LivingAppsService.updateTrainingseintraegeEntry(teEditRecord.record_id, fields);
              undoToast(tx`${teEditRecord.uebungName} – ${tx('gespeichert')}`, async () => {
                if (prev) {
                  setTrainingseintraege(ts => ts.map(r => r.record_id === teEditRecord.record_id ? prev : r));
                  await LivingAppsService.updateTrainingseintraegeEntry(teEditRecord.record_id, prev.fields);
                }
              });
            } catch { fetchAll(); }
          } else {
            await LivingAppsService.createTrainingseintraegeEntry(fields);
            undoToast(tx('Training erfasst'));
            fetchAll();
          }
        }}
        defaultValues={teDialogDefaults}
        recordId={teEditRecord?.record_id}
        uebungenList={uebungen}
        enablePhotoScan={AI_PHOTO_SCAN['Trainingseintraege']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Trainingseintraege']}
      />

      {/* Übungen Dialog */}
      <UebungenDialog
        open={uebDialogOpen}
        onClose={() => { setUebDialogOpen(false); setUebEditRecord(undefined); }}
        onSubmit={async (fields) => {
          if (uebEditRecord) {
            const prev = uebungen.find(r => r.record_id === uebEditRecord.record_id);
            setUebungen(us => us.map(u =>
              u.record_id === uebEditRecord.record_id ? { ...u, fields: { ...u.fields, ...fields as Uebungen['fields'] } } : u
            ));
            try {
              await LivingAppsService.updateUebungenEntry(uebEditRecord.record_id, fields);
              undoToast(tx`${uebEditRecord.fields.name ?? ''} – ${tx('gespeichert')}`, async () => {
                if (prev) {
                  setUebungen(us => us.map(u => u.record_id === uebEditRecord.record_id ? prev : u));
                  await LivingAppsService.updateUebungenEntry(uebEditRecord.record_id, prev.fields);
                }
              });
            } catch { fetchAll(); }
          } else {
            await LivingAppsService.createUebungenEntry(fields);
            undoToast(tx('Übung angelegt'));
            fetchAll();
          }
        }}
        defaultValues={uebDialogDefaults}
        recordId={uebEditRecord?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Uebungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Uebungen']}
      />
    </div>
  );
}
