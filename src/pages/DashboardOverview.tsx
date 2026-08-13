import { useState, useMemo, useCallback } from 'react';
import { format, parseISO, startOfWeek, endOfWeek, isWithinInterval, subWeeks, isToday } from 'date-fns';
import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichTrainingseintraege } from '@/lib/enrich';
import type { EnrichedTrainingseintraege } from '@/types/enriched';
import type { Uebungen, Trainingseintraege } from '@/types/app';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { formatDate, formatDateTime } from '@/lib/formatters';
// Pre-generated loading/error surfaces (self-repair flow inside) — keep these
// imports and the two early-returns below; never re-implement them here.
import { DashboardSkeleton, DashboardError } from '@/components/DashboardStates';
import { tx, appLabel, fieldLabel } from '@/i18n';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { DashboardGrid } from '@/components/DashboardGrid';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import { HeroBanner } from '@/components/HeroBanner';
import {
  RecordOverlayHost,
  RecordHeader,
  RecordKeyFacts,
  useRecordOverlayStack,
} from '@/components/widgets/RecordView';
import { ChartWidget, type ChartRow } from '@/components/widgets/ChartWidget';
import { TrainingseintraegeDialog } from '@/components/dialogs/TrainingseintraegeDialog';
import { UebungenDialog } from '@/components/dialogs/UebungenDialog';
import { TrainingseintraegeDetails } from '@/components/details/TrainingseintraegeDetails';
import { UebungenDetails } from '@/components/details/UebungenDetails';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  IconPlus,
  IconBarbell,
  IconFlame,
  IconTrendingUp,
  IconCalendarWeek,
  IconTrash,
  IconPencil,
  IconWeight,
  IconRepeat,
  IconMoodSmile,
} from '@tabler/icons-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

// Pre-generated overlay union — one branch per entity
export type OverlayItem =
  | { type: 'uebungen'; record: Uebungen }
  | { type: 'trainingseintraege'; record: EnrichedTrainingseintraege };

export default function DashboardOverview() {
  const {
    uebungen, trainingseintraege,
    uebungenMap,
    loading, error, fetchAll,
    setTrainingseintraege,
  } = useDashboardData();

  const clock = useClock();
  const overlay = useRecordOverlayStack<OverlayItem>();

  // Dialog state
  const [createEintragOpen, setCreateEintragOpen] = useState(false);
  const [createUebungOpen, setCreateUebungOpen] = useState(false);
  const [editEintrag, setEditEintrag] = useState<EnrichedTrainingseintraege | undefined>();
  const [editUebung, setEditUebung] = useState<Uebungen | undefined>();
  const [deleteTarget, setDeleteTarget] = useState<EnrichedTrainingseintraege | null>(null);
  const [prefillDefaults, setPrefillDefaults] = useState<{ uebung?: string } | undefined>();

  // ChartWidget rows — useMemo BEFORE early returns
  const trainingsRows = useMemo<ChartRow<EnrichedTrainingseintraege>[]>(
    () => {
      const enrichedRows = enrichTrainingseintraege(trainingseintraege, { uebungenMap });
      return enrichedRows.map(e => ({ id: `trainingseintraege:${e.record_id}`, data: e }));
    },
    [trainingseintraege, uebungenMap],
  );

  // Handle delete — useCallback BEFORE early returns
  const handleDelete = useCallback(async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    const snap = [...trainingseintraege];
    setTrainingseintraege(prev => prev.filter(e => e.record_id !== target.record_id));
    setDeleteTarget(null);
    overlay.close();
    undoToast(tx`${target.uebungName || tx('Eintrag')} — gelöscht`, async () => {
      setTrainingseintraege(snap);
    });
    try {
      await LivingAppsService.deleteTrainingseintraegeEntry(target.record_id);
    } catch {
      await fetchAll();
    }
  }, [deleteTarget, trainingseintraege, setTrainingseintraege, overlay, fetchAll]);

  // ─── Every hook goes ABOVE this line ───
  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;
  // ─── Below this line: plain derivations only ───

  const enriched = enrichTrainingseintraege(trainingseintraege, { uebungenMap });

  const weekStart = startOfWeek(clock, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(clock, { weekStartsOn: 1 });

  // Sorted newest first
  const sorted = [...enriched].sort((a, b) => {
    const da = a.fields.datum ?? '';
    const db = b.fields.datum ?? '';
    return db.localeCompare(da);
  });

  const dieseWoche = enriched.filter(e => {
    if (!e.fields.datum) return false;
    try {
      return isWithinInterval(parseISO(e.fields.datum), { start: weekStart, end: weekEnd });
    } catch { return false; }
  });

  const heuteTrainiert = enriched.some(e => {
    if (!e.fields.datum) return false;
    try { return isToday(parseISO(e.fields.datum)); } catch { return false; }
  });

  const letzteWoche = enriched.filter(e => {
    if (!e.fields.datum) return false;
    try {
      const d = parseISO(e.fields.datum);
      const lw = subWeeks(clock, 1);
      return isWithinInterval(d, {
        start: startOfWeek(lw, { weekStartsOn: 1 }),
        end: endOfWeek(lw, { weekStartsOn: 1 }),
      });
    } catch { return false; }
  });

  // Gesamtvolumen diese Woche (kg × Wiederholungen)
  const volumenDieseWoche = dieseWoche.reduce((sum, e) => {
    return sum + (e.fields.gewicht_kg ?? 0) * (e.fields.wiederholungen ?? 0);
  }, 0);

  // Aktive Übungen (in den letzten 14 Tagen)
  const aktiveUebungen = new Set(
    enriched
      .filter(e => {
        if (!e.fields.datum) return false;
        try {
          const d = parseISO(e.fields.datum);
          const vor14 = new Date(clock.getTime() - 14 * 24 * 60 * 60 * 1000);
          return d >= vor14;
        } catch { return false; }
      })
      .map(e => extractRecordId(e.fields.uebung))
      .filter(Boolean)
  ).size;

  // Hero: Wenn heute trainiert wurde, zeige Zusammenfassung
  const heuteEintraege = enriched.filter(e => {
    if (!e.fields.datum) return false;
    try { return isToday(parseISO(e.fields.datum)); } catch { return false; }
  });

  const heuteUebungsNamen = namen(heuteEintraege.map(e => e.uebungName).filter(Boolean));

  // Context line
  const contextLine = (() => {
    if (enriched.length === 0) {
      return tx('Richte dein Training ein — leg los mit der ersten Einheit!');
    }
    if (heuteTrainiert && heuteUebungsNamen) {
      return tx`Heute trainiert: ${heuteUebungsNamen}. Weiter so!`;
    }
    if (dieseWoche.length > 0) {
      const uebungsNamen = namen([...new Set(dieseWoche.map(e => e.uebungName).filter(Boolean))]);
      return tx`Diese Woche ${dieseWoche.length}× trainiert — ${uebungsNamen}.`;
    }
    return tx('Noch kein Training diese Woche — Zeit loszulegen!');
  })();

  return (
    <>
      {/* Page header */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{gruss(clock)}</h1>
          <p className="mt-1 text-muted-foreground">{contextLine}</p>
        </div>
        <Button onClick={() => { setPrefillDefaults(undefined); setCreateEintragOpen(true); }} className="shrink-0">
          <IconPlus size={16} className="mr-2 shrink-0" />
          {tx('Training aufzeichnen')}
        </Button>
      </div>

      <DashboardGrid
        variant="wide"
        hero={
          heuteTrainiert && heuteEintraege.length > 0 ? (
            <HeroBanner
              icon={<IconFlame size={18} />}
              action={{
                label: tx('Übung hinzufügen'),
                onClick: () => { setPrefillDefaults(undefined); setCreateEintragOpen(true); },
              }}
            >
              <b>{tx`Heute ${heuteEintraege.length} Sätze`}</b> — {heuteUebungsNamen}. {tx('Super Leistung!')}
            </HeroBanner>
          ) : undefined
        }
        kpis={
          <StatStrip>
            <StatStripItem
              title={tx('Diese Woche')}
              value={dieseWoche.length}
              icon={<IconCalendarWeek size={16} className="shrink-0" />}
              tone={dieseWoche.length > letzteWoche.length ? 'success' : 'default'}
            />
            <StatStripItem
              title={tx('Volumen (kg)')}
              value={volumenDieseWoche > 0 ? `${Math.round(volumenDieseWoche).toLocaleString()} kg` : '—'}
              icon={<IconWeight size={16} className="shrink-0" />}
            />
            <StatStripItem
              title={tx('Aktive Übungen')}
              value={aktiveUebungen}
              icon={<IconBarbell size={16} className="shrink-0" />}
            />
            <StatStripItem
              title={tx('Übungen gesamt')}
              value={uebungen.length}
              icon={<IconTrendingUp size={16} className="shrink-0" />}
            />
          </StatStrip>
        }
        primary={
          enriched.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-3xl bg-card py-20 shadow-lg text-center gap-4">
              <IconBarbell size={48} className="text-muted-foreground" stroke={1.5} />
              <div>
                <h2 className="text-lg font-semibold">{tx('Noch keine Trainingseinträge')}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{tx('Zeichne deine erste Einheit auf und verfolge deinen Fortschritt.')}</p>
              </div>
              <Button onClick={() => { setPrefillDefaults(undefined); setCreateEintragOpen(true); }}>
                <IconPlus size={16} className="mr-2 shrink-0" />
                {tx('Erste Einheit aufzeichnen')}
              </Button>
            </div>
          ) : (
            <div className="rounded-3xl bg-card shadow-lg overflow-hidden">
              <div className="flex items-center justify-between px-6 py-4 border-b border-border">
                <h2 className="font-semibold text-foreground">{tx('Trainingslog')}</h2>
                <Button variant="ghost" size="sm" onClick={() => { setPrefillDefaults(undefined); setCreateEintragOpen(true); }}>
                  <IconPlus size={14} className="mr-1 shrink-0" />
                  {tx('Eintrag')}
                </Button>
              </div>
              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40">
                    <tr>
                      <th className="text-left px-6 py-3 text-muted-foreground font-medium">{fieldLabel('trainingseintraege', 'datum')}</th>
                      <th className="text-left px-6 py-3 text-muted-foreground font-medium">{fieldLabel('trainingseintraege', 'uebung')}</th>
                      <th className="text-right px-4 py-3 text-muted-foreground font-medium">{fieldLabel('trainingseintraege', 'satznummer')}</th>
                      <th className="text-right px-4 py-3 text-muted-foreground font-medium">{fieldLabel('trainingseintraege', 'gewicht_kg')}</th>
                      <th className="text-right px-4 py-3 text-muted-foreground font-medium">{fieldLabel('trainingseintraege', 'wiederholungen')}</th>
                      <th className="text-left px-4 py-3 text-muted-foreground font-medium">{fieldLabel('trainingseintraege', 'rpe')}</th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {sorted.slice(0, 50).map(e => (
                      <tr
                        key={e.record_id}
                        className="hover:bg-muted/30 cursor-pointer transition-colors"
                        onClick={() => overlay.push({ type: 'trainingseintraege', record: e })}
                      >
                        <td className="px-6 py-3 text-muted-foreground whitespace-nowrap">
                          {formatDateTime(e.fields.datum)}
                        </td>
                        <td className="px-6 py-3 font-medium text-foreground min-w-0">
                          <span className="truncate block max-w-[180px]">{e.uebungName || '—'}</span>
                        </td>
                        <td className="px-4 py-3 text-right text-muted-foreground">{e.fields.satznummer ?? '—'}</td>
                        <td className="px-4 py-3 text-right font-medium">{e.fields.gewicht_kg != null ? `${e.fields.gewicht_kg} kg` : '—'}</td>
                        <td className="px-4 py-3 text-right">{e.fields.wiederholungen ?? '—'}</td>
                        <td className="px-4 py-3">
                          {e.fields.rpe ? (
                            <Badge variant="secondary" className="text-xs whitespace-nowrap">{e.fields.rpe.label}</Badge>
                          ) : '—'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1" onClick={ev => ev.stopPropagation()}>
                            <button
                              className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                              onClick={() => { setEditEintrag(e); }}
                              aria-label={tx('Bearbeiten')}
                            >
                              <IconPencil size={14} className="shrink-0" />
                            </button>
                            <button
                              className="p-1.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                              onClick={() => setDeleteTarget(e)}
                              aria-label={tx('Löschen')}
                            >
                              <IconTrash size={14} className="shrink-0" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* Mobile cards */}
              <div className="md:hidden divide-y divide-border">
                {sorted.slice(0, 30).map(e => (
                  <div
                    key={e.record_id}
                    className="px-4 py-3 flex items-center gap-3 cursor-pointer hover:bg-muted/30 transition-colors"
                    onClick={() => overlay.push({ type: 'trainingseintraege', record: e })}
                  >
                    <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                      <IconBarbell size={16} className="text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-foreground truncate">{e.uebungName || '—'}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {formatDateTime(e.fields.datum)} {tx('· Satz')} {e.fields.satznummer ?? '?'} · {e.fields.gewicht_kg ?? '?'} {tx('kg ×')} {e.fields.wiederholungen ?? '?'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0" onClick={ev => ev.stopPropagation()}>
                      <button
                        className="p-1.5 rounded hover:bg-muted text-muted-foreground"
                        onClick={() => setEditEintrag(e)}
                        aria-label={tx('Bearbeiten')}
                      >
                        <IconPencil size={14} className="shrink-0" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              {sorted.length > 50 && (
                <p className="text-center text-xs text-muted-foreground py-3">
                  {tx`+${sorted.length - 50} weitere Einträge in der Übersicht`}
                </p>
              )}
            </div>
          )
        }
        aside={
          <>
            {/* Volumen pro Muskelgruppe */}
            <ChartWidget<EnrichedTrainingseintraege>
              title={tx('Volumen nach Muskelgruppe')}
              rows={trainingsRows}
              dimension={{
                kind: 'category',
                accessor: r => {
                  const uebId = extractRecordId(r.data.fields.uebung);
                  const ueb = uebId ? uebungenMap.get(uebId) : undefined;
                  return ueb?.fields.muskelgruppe ?? null;
                },
                label: tx('Muskelgruppe'),
              }}
              measure={{
                aggregate: 'sum',
                label: tx('Volumen (kg)'),
                value: r => {
                  const w = r.data.fields.gewicht_kg ?? 0;
                  const reps = r.data.fields.wiederholungen ?? 0;
                  return w * reps || null;
                },
                format: 'number',
              }}
            />
            {/* Letzte Trainings */}
            <WorkList
              title={tx('Letzte Einheiten')}
              items={sorted.slice(0, 8).map(e => ({
                id: e.record_id,
                title: e.uebungName || tx('Unbekannte Übung'),
                secondLine: (
                  <>
                    <span className="text-muted-foreground">{formatDateTime(e.fields.datum)}</span>
                    {e.fields.gewicht_kg != null && (
                      <span className="text-muted-foreground"> · {e.fields.gewicht_kg} {tx('kg ×')} {e.fields.wiederholungen ?? '?'}</span>
                    )}
                  </>
                ),
                action: {
                  label: tx('Bearbeiten'),
                  onClick: () => setEditEintrag(e),
                },
              }))}
              onItemClick={id => {
                const found = sorted.find(e => e.record_id === id);
                if (found) overlay.push({ type: 'trainingseintraege', record: found });
              }}
              empty={{
                text: tx('Noch keine Einträge — starte dein erstes Training!'),
                action: { label: tx('Loslegen'), onClick: () => setCreateEintragOpen(true) },
              }}
            />
          </>
        }
      />

      {/* ── Overlay stack (ONE host) ── */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'uebungen') {
            const ueb = top.record;
            return (
              <>
                <RecordHeader
                  title={ueb.fields.name ?? '—'}
                  badges={ueb.fields.muskelgruppe ? <Badge variant="secondary">{ueb.fields.muskelgruppe.label}</Badge> : undefined}
                />
                <UebungenDetails
                  record={ueb}
                  trainingseintraegeList={trainingseintraege}
                  onOpenTrainingseintraege={r => {
                    const enrichedR = enriched.find(e => e.record_id === r.record_id);
                    if (enrichedR) overlay.push({ type: 'trainingseintraege', record: enrichedR });
                  }}
                  onAddTrainingseintraege={() => {
                    setPrefillDefaults({ uebung: ueb.record_id });
                    setCreateEintragOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'trainingseintraege') {
            const e = top.record;
            return (
              <>
                <RecordHeader
                  title={e.uebungName || tx('Trainingseintraege')}
                  subtitle={formatDateTime(e.fields.datum)}
                  badges={e.fields.rpe ? <Badge variant="outline">{e.fields.rpe.label}</Badge> : undefined}
                  meta={
                    <div className="flex flex-wrap gap-4 text-sm mt-2">
                      {e.fields.satznummer != null && (
                        <span className="flex items-center gap-1 text-muted-foreground">
                          <IconRepeat size={14} className="shrink-0" />
                          {tx`Satz ${e.fields.satznummer}`}
                        </span>
                      )}
                      {e.fields.gewicht_kg != null && (
                        <span className="flex items-center gap-1 text-muted-foreground">
                          <IconWeight size={14} className="shrink-0" />
                          {e.fields.gewicht_kg} {tx('kg')}
                        </span>
                      )}
                      {e.fields.wiederholungen != null && (
                        <span className="flex items-center gap-1 text-muted-foreground">
                          <IconMoodSmile size={14} className="shrink-0" />
                          {e.fields.wiederholungen}× {tx('Wdh.')}
                        </span>
                      )}
                    </div>
                  }
                />
                <TrainingseintraegeDetails
                  record={e}
                  uebungenList={uebungen}
                  onOpenUebungen={ueb => overlay.push({ type: 'uebungen', record: ueb })}
                />
              </>
            );
          }
          return null;
        }}
        footer={top => {
          if (top.type === 'trainingseintraege') {
            return (
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => setEditEintrag(top.record)}
                >
                  <IconPencil size={14} className="mr-1 shrink-0" />
                  {tx('Bearbeiten')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-destructive hover:text-destructive"
                  onClick={() => setDeleteTarget(top.record)}
                >
                  <IconTrash size={14} className="shrink-0" />
                </Button>
              </div>
            );
          }
          if (top.type === 'uebungen') {
            return {
              label: tx('Training aufzeichnen'),
              onClick: () => {
                setPrefillDefaults({ uebung: top.record.record_id });
                setCreateEintragOpen(true);
              },
            };
          }
          return undefined;
        }}
        onEdit={top => {
          if (top.type === 'trainingseintraege') setEditEintrag(top.record);
          if (top.type === 'uebungen') setEditUebung(top.record);
        }}
      />

      {/* ── Trainingseintraege create / edit ── */}
      <TrainingseintraegeDialog
        open={createEintragOpen || editEintrag != null}
        onClose={() => { setCreateEintragOpen(false); setEditEintrag(undefined); setPrefillDefaults(undefined); }}
        onSubmit={async fields => {
          if (editEintrag) {
            await LivingAppsService.updateTrainingseintraegeEntry(editEintrag.record_id, fields);
          } else {
            await LivingAppsService.createTrainingseintraegeEntry(fields);
          }
          await fetchAll();
        }}
        defaultValues={
          editEintrag
            ? editEintrag.fields
            : prefillDefaults
              ? {
                  ...prefillDefaults,
                  datum: format(clock, "yyyy-MM-dd'T'HH:mm"),
                }
              : { datum: format(clock, "yyyy-MM-dd'T'HH:mm") }
        }
        recordId={editEintrag?.record_id}
        uebungenList={uebungen}
        enablePhotoScan={AI_PHOTO_SCAN['Trainingseintraege']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Trainingseintraege']}
      />

      {/* ── Uebungen create / edit ── */}
      <UebungenDialog
        open={createUebungOpen || editUebung != null}
        onClose={() => { setCreateUebungOpen(false); setEditUebung(undefined); }}
        onSubmit={async fields => {
          if (editUebung) {
            await LivingAppsService.updateUebungenEntry(editUebung.record_id, fields);
          } else {
            await LivingAppsService.createUebungenEntry(fields);
          }
          await fetchAll();
        }}
        defaultValues={editUebung?.fields}
        recordId={editUebung?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Uebungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Uebungen']}
      />

      {/* ── Delete confirm ── */}
      <ConfirmDialog
        open={!!deleteTarget}
        title={tx('Eintrag löschen')}
        description={tx('Diesen Trainings­eintrag wirklich löschen?')}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </>
  );
}
