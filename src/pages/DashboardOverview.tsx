import { useState, useMemo, useCallback } from 'react';
import { format, parseISO, isThisWeek, startOfWeek, differenceInDays } from 'date-fns';
import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichTrainingseintraege } from '@/lib/enrich';
import type { EnrichedTrainingseintraege } from '@/types/enriched';
import type { Uebungen, Trainingseintraege } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, extractRecordId, createRecordUrl } from '@/services/livingAppsService';
import { formatDate } from '@/lib/formatters';
import { DashboardSkeleton, DashboardError } from '@/components/DashboardStates';
import { DashboardGrid } from '@/components/DashboardGrid';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import { tx, appLabel } from '@/i18n';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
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
import {
  ChartWidget,
  type ChartRow,
  type ChartSegment,
} from '@/components/widgets/ChartWidget';
import { Button } from '@/components/ui/button';
import {
  IconPlus,
  IconDumbbell,
  IconBarbell,
  IconFlame,
  IconCalendarWeek,
  IconTrophy,
  IconChartBar,
} from '@tabler/icons-react';

export type OverlayItem =
  | { type: 'uebungen'; record: Uebungen }
  | { type: 'trainingseintraege'; record: EnrichedTrainingseintraege };

export default function DashboardOverview() {
  const {
    uebungen,
    trainingseintraege,
    uebungenMap,
    loading,
    error,
    fetchAll,
    setTrainingseintraege,
  } = useDashboardData();

  const clock = useClock();
  const overlay = useRecordOverlayStack<OverlayItem>();

  // Dialog state
  const [eintraegeDialogOpen, setEintraegeDialogOpen] = useState(false);
  const [eintraegeDefaults, setEintraegeDefaults] = useState<TrainingseintraegeDialogDefaults | undefined>();
  const [eintraegeEditId, setEintraegeEditId] = useState<string | undefined>();
  const [uebungDialogOpen, setUebungDialogOpen] = useState(false);
  const [uebungEditRecord, setUebungEditRecord] = useState<Uebungen | undefined>();

  // ChartWidget filter state
  const [muskelSel, setMuskelSel] = useState<ChartSegment<EnrichedTrainingseintraege> | null>(null);

  const enrichedTrainingseintraege = useMemo(
    () => enrichTrainingseintraege(trainingseintraege, { uebungenMap }),
    [trainingseintraege, uebungenMap]
  );

  // Today key
  const todayKey = format(clock, 'yyyy-MM-dd');
  const weekStart = startOfWeek(clock, { weekStartsOn: 1 });

  // KPI: Sätze diese Woche
  const saetzeWoche = useMemo(
    () => enrichedTrainingseintraege.filter(e => {
      if (!e.fields.datum) return false;
      try {
        const d = parseISO(e.fields.datum);
        return isThisWeek(d, { weekStartsOn: 1 });
      } catch { return false; }
    }),
    [enrichedTrainingseintraege]
  );

  // KPI: Unique Übungen gesamt
  const uebungenAnzahl = uebungen.length;

  // KPI: Trainingstage diese Woche
  const trainingstageWoche = useMemo(() => {
    const days = new Set<string>();
    saetzeWoche.forEach(e => {
      const d2 = e.fields.datum;
      if (d2) days.add(format(parseISO(d2), 'yyyy-MM-dd'));
    });
    return days.size;
  }, [saetzeWoche]);

  // Last 10 entries sorted desc for WorkList
  const letzteEintraege = useMemo(
    () =>
      [...enrichedTrainingseintraege]
        .sort((a, b) => (b.fields.datum ?? '').localeCompare(a.fields.datum ?? ''))
        .slice(0, 10),
    [enrichedTrainingseintraege]
  );

  // ChartWidget rows — muskelgruppe from linked Übung
  const chartRows = useMemo<ChartRow<EnrichedTrainingseintraege>[]>(
    () =>
      enrichedTrainingseintraege.map(e => ({
        id: `trainingseintraege:${e.record_id}`,
        data: e,
      })),
    [enrichedTrainingseintraege]
  );

  // ChartWidget rows for trend over time
  const trendRows = useMemo<ChartRow<Trainingseintraege>[]>(
    () =>
      trainingseintraege.map(e => ({
        id: `te:${e.record_id}`,
        data: e,
      })),
    [trainingseintraege]
  );

  // Uebungen ChartWidget rows for distribution
  const uebungenRows = useMemo<ChartRow<Uebungen>[]>(
    () => uebungen.map(u => ({ id: `u:${u.record_id}`, data: u })),
    [uebungen]
  );

  // Context line: which exercises were done today
  const heuteEintraege = useMemo(
    () => enrichedTrainingseintraege.filter(e => e.fields.datum?.startsWith(todayKey)),
    [enrichedTrainingseintraege, todayKey]
  );

  const contextLine = useMemo(() => {
    if (heuteEintraege.length === 0) {
      if (saetzeWoche.length === 0) return tx('Noch kein Training diese Woche — leg los!');
      return tx`${saetzeWoche.length} Sätze diese Woche — heute noch nichts eingetragen.`;
    }
    const uebungsNamen = [...new Set(heuteEintraege.map(e => e.uebungName).filter(Boolean))];
    return tx`Heute: ${namen(uebungsNamen)} — ${heuteEintraege.length} Sätze.`;
  }, [heuteEintraege, saetzeWoche]);

  // Open overlay helpers
  const openEintraegeOverlay = useCallback((rec: EnrichedTrainingseintraege) => {
    overlay.replace({ type: 'trainingseintraege', record: rec });
  }, [overlay]);

  const openUebungOverlay = useCallback((rec: Uebungen) => {
    overlay.push({ type: 'uebungen', record: rec });
  }, [overlay]);

  const openCreateEintrag = useCallback((defaults?: TrainingseintraegeDialogDefaults) => {
    setEintraegeDefaults(defaults);
    setEintraegeEditId(undefined);
    setEintraegeDialogOpen(true);
  }, []);

  const openEditEintrag = useCallback((rec: EnrichedTrainingseintraege) => {
    setEintraegeDefaults({
      datum: rec.fields.datum,
      uebung: extractRecordId(rec.fields.uebung) ?? undefined,
      satznummer: rec.fields.satznummer,
      gewicht_kg: rec.fields.gewicht_kg,
      wiederholungen: rec.fields.wiederholungen,
      rpe: rec.fields.rpe,
      notiz: rec.fields.notiz,
    });
    setEintraegeEditId(rec.record_id);
    setEintraegeDialogOpen(true);
  }, []);

  // Early returns AFTER all hooks
  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  // Aside WorkList: filtered by muskelSel if set
  const visibleEintraege = muskelSel
    ? letzteEintraege.filter(e => muskelSel.test({ id: `trainingseintraege:${e.record_id}`, data: e }))
    : letzteEintraege;

  return (
    <>
      {/* Page header */}
      <div className="flex items-start justify-between gap-4 mb-6">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-foreground">{gruss(clock)}</h1>
          <p className="mt-1 text-sm text-muted-foreground truncate">{contextLine}</p>
        </div>
        <Button onClick={() => openCreateEintrag()} className="shrink-0 gap-2">
          <IconPlus size={16} className="shrink-0" />
          <span className="hidden sm:inline">{tx('Satz erfassen')}</span>
        </Button>
      </div>

      <DashboardGrid
        variant="wide"
        kpis={
          <StatStrip>
            <StatStripItem
              title={tx('Sätze diese Woche')}
              value={saetzeWoche.length}
              icon={<IconBarbell size={16} />}
              tone={saetzeWoche.length > 0 ? 'primary' : 'default'}
            />
            <StatStripItem
              title={tx('Trainingstage')}
              value={trainingstageWoche}
              icon={<IconCalendarWeek size={16} />}
              tone={trainingstageWoche >= 3 ? 'success' : trainingstageWoche > 0 ? 'primary' : 'default'}
            />
            <StatStripItem
              title={tx('Übungen im Katalog')}
              value={uebungenAnzahl}
              icon={<IconDumbbell size={16} />}
              tone="default"
            />
            <StatStripItem
              title={tx('Einträge gesamt')}
              value={enrichedTrainingseintraege.length}
              icon={<IconChartBar size={16} />}
              tone="default"
            />
          </StatStrip>
        }
        primary={
          enrichedTrainingseintraege.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-[27px] bg-card shadow-lg px-8 py-16 text-center gap-4">
              <IconDumbbell size={48} className="text-muted-foreground" />
              <div>
                <p className="font-semibold text-foreground text-lg">{tx('Noch keine Trainingseinträge')}</p>
                <p className="text-sm text-muted-foreground mt-1">{tx('Erfasse deinen ersten Satz und beginne dein Tracking.')}</p>
              </div>
              <Button onClick={() => openCreateEintrag()} className="gap-2 mt-2">
                <IconPlus size={16} className="shrink-0" />
                {tx('Ersten Satz erfassen')}
              </Button>
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-2">
              {/* Muskelgruppe-Verteilung mit Filter-Modus */}
              <ChartWidget<EnrichedTrainingseintraege>
                title={tx('Sätze nach Muskelgruppe')}
                rows={chartRows}
                dimension={{
                  kind: 'category',
                  accessor: r => {
                    const uebungId = extractRecordId(r.data.fields.uebung);
                    if (!uebungId) return null;
                    const uebung = uebungenMap.get(uebungId);
                    return uebung?.fields.muskelgruppe ?? null;
                  },
                  label: tx('Muskelgruppe'),
                }}
                interaction={{
                  mode: 'filter',
                  selectedKey: muskelSel?.key ?? null,
                  onSelect: setMuskelSel,
                }}
              />

              {/* Verlauf Sätze pro Woche */}
              <ChartWidget<Trainingseintraege>
                title={tx('Trainingseinträge pro Woche')}
                rows={trendRows}
                dimension={{
                  kind: 'time',
                  accessor: r => r.data.fields.datum ?? null,
                  bucket: 'week',
                  label: tx('Datum'),
                }}
                timeEnd={format(clock, 'yyyy-MM-dd')}
              />

              {/* Durchschnittliches Gewicht nach Übung (top Übungen) */}
              <ChartWidget<EnrichedTrainingseintraege>
                title={tx('Ø Gewicht nach Übung (kg)')}
                rows={chartRows}
                dimension={{
                  kind: 'category',
                  accessor: r => r.data.uebungName || null,
                  label: tx('Übung'),
                }}
                measure={{
                  aggregate: 'avg',
                  label: tx('Ø Gewicht'),
                  value: r => r.data.fields.gewicht_kg ?? null,
                  format: 'number',
                }}
              />

              {/* Übungen nach Muskelgruppe im Katalog */}
              <ChartWidget<Uebungen>
                title={tx('Übungskatalog nach Muskelgruppe')}
                rows={uebungenRows}
                dimension={{
                  kind: 'category',
                  accessor: r => r.data.fields.muskelgruppe ?? null,
                  label: tx('Muskelgruppe'),
                }}
              />
            </div>
          )
        }
        aside={
          <>
            <WorkList
              title={muskelSel ? tx`Einträge — ${muskelSel.label}` : tx('Letzte Trainingseinträge')}
              items={visibleEintraege.map(e => ({
                id: e.record_id,
                title: e.uebungName || tx('Unbekannte Übung'),
                secondLine: (
                  <>
                    <span className="text-muted-foreground">
                      {e.fields.datum ? formatDate(e.fields.datum) : '—'}
                    </span>
                    {e.fields.gewicht_kg != null && (
                      <span className="text-muted-foreground">
                        {' · '}{e.fields.gewicht_kg} {tx('kg ×')} {e.fields.wiederholungen ?? '?'}
                      </span>
                    )}
                  </>
                ),
                action: {
                  label: tx('Bearbeiten'),
                  onClick: () => openEditEintrag(e),
                },
              }))}
              onItemClick={id => {
                const rec = enrichedTrainingseintraege.find(e => e.record_id === id);
                if (rec) openEintraegeOverlay(rec);
              }}
              empty={{
                text: saetzeWoche.length > 0
                  ? tx('Alle Sätze für diesen Filter angezeigt.')
                  : tx('Noch keine Einträge — erfasse deinen ersten Satz!'),
                action: { label: tx('Satz erfassen'), onClick: () => openCreateEintrag() },
              }}
            />

            <WorkList
              title={appLabel('uebungen')}
              items={uebungen.slice(0, 8).map(u => ({
                id: u.record_id,
                title: u.fields.name ?? '—',
                secondLine: (
                  <span className="text-muted-foreground">
                    {u.fields.muskelgruppe?.label ?? '—'}
                  </span>
                ),
                action: {
                  label: tx('Satz erfassen'),
                  onClick: () => openCreateEintrag({
                    uebung: u.record_id,
                    datum: format(clock, "yyyy-MM-dd'T'HH:mm"),
                  }),
                },
              }))}
              onItemClick={id => {
                const rec = uebungen.find(u => u.record_id === id);
                if (rec) openUebungOverlay(rec);
              }}
              empty={{
                text: tx('Noch keine Übungen — lege zuerst Übungen an.'),
                action: { label: tx('Übung anlegen'), onClick: () => setUebungDialogOpen(true) },
              }}
            />
          </>
        }
      />

      {/* Overlay stack — ONE host */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'trainingseintraege') {
            const rec = top.record;
            return (
              <>
                <RecordHeader
                  title={rec.uebungName || appLabel('trainingseintraege')}
                  subtitle={rec.fields.datum ? formatDate(rec.fields.datum) : undefined}
                  badges={
                    rec.fields.rpe ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                        <IconFlame size={12} />
                        {rec.fields.rpe.label}
                      </span>
                    ) : undefined
                  }
                />
                <TrainingseintraegeDetails
                  record={rec}
                  uebungenList={uebungen}
                  onOpenUebungen={u => overlay.push({ type: 'uebungen', record: u })}
                />
              </>
            );
          }
          if (top.type === 'uebungen') {
            const rec = top.record;
            return (
              <>
                <RecordHeader
                  title={rec.fields.name ?? appLabel('uebungen')}
                  subtitle={rec.fields.muskelgruppe?.label}
                  badges={
                    rec.fields.muskelgruppe ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground">
                        <IconTrophy size={12} />
                        {rec.fields.muskelgruppe.label}
                      </span>
                    ) : undefined
                  }
                />
                <UebungenDetails
                  record={rec}
                  trainingseintraegeList={trainingseintraege}
                  onOpenTrainingseintraege={te => {
                    const enriched = enrichedTrainingseintraege.find(e => e.record_id === te.record_id);
                    if (enriched) overlay.push({ type: 'trainingseintraege', record: enriched });
                  }}
                  onAddTrainingseintraege={() => {
                    overlay.close();
                    openCreateEintrag({
                      uebung: rec.record_id,
                      datum: format(clock, "yyyy-MM-dd'T'HH:mm"),
                    });
                  }}
                />
              </>
            );
          }
          return null;
        }}
        onEdit={top => {
          if (top.type === 'trainingseintraege') {
            overlay.close();
            openEditEintrag(top.record);
          } else if (top.type === 'uebungen') {
            overlay.close();
            setUebungEditRecord(top.record);
            setUebungDialogOpen(true);
          }
        }}
      />

      {/* Trainingseintraege Dialog */}
      <TrainingseintraegeDialog
        open={eintraegeDialogOpen}
        onClose={() => setEintraegeDialogOpen(false)}
        onSubmit={async fields => {
          if (eintraegeEditId) {
            await LivingAppsService.updateTrainingseintraegeEntry(eintraegeEditId, fields);
          } else {
            await LivingAppsService.createTrainingseintraegeEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={eintraegeDefaults}
        recordId={eintraegeEditId}
        uebungenList={uebungen}
        enablePhotoScan={AI_PHOTO_SCAN['Trainingseintraege']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Trainingseintraege']}
      />

      {/* Uebungen Dialog */}
      <UebungenDialog
        open={uebungDialogOpen}
        onClose={() => {
          setUebungDialogOpen(false);
          setUebungEditRecord(undefined);
        }}
        onSubmit={async fields => {
          if (uebungEditRecord) {
            await LivingAppsService.updateUebungenEntry(uebungEditRecord.record_id, fields);
          } else {
            await LivingAppsService.createUebungenEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={uebungEditRecord?.fields}
        recordId={uebungEditRecord?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Uebungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Uebungen']}
      />
    </>
  );
}
