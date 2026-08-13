/**
 * Training Erfassen — 3-Schritt-Wizard zum Erfassen einer Trainingseinheit.
 * Steps: 1) Datum & Übung wählen → 2) Sätze eingeben → 3) Zusammenfassung & Speichern.
 * Reads: uebungen. Writes: trainingseintraege (createTrainingseintraegeEntry).
 * Composes: IntentWizardShell, EntitySelectStep.
 */

import { useState, useMemo } from 'react';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDashboardData } from '@/hooks/useDashboardData';
import { LOOKUP_OPTIONS, APP_IDS } from '@/types/app';
import type { Uebungen } from '@/types/app';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';
import { tx } from '@/i18n';
import { IconPlus, IconTrash, IconBarbell, IconCheck, IconRefresh } from '@tabler/icons-react';
import { format } from 'date-fns';

interface Satz {
  satznummer: number;
  gewicht_kg: string;
  wiederholungen: string;
  rpeKey: string;
  notiz: string;
}

interface UebungSession {
  uebungId: string;
  uebungName: string;
  saetze: Satz[];
}

const RPE_OPTIONS = LOOKUP_OPTIONS['trainingseintraege']?.['rpe'] ?? [];

function defaultSatz(nr: number): Satz {
  return { satznummer: nr, gewicht_kg: '', wiederholungen: '', rpeKey: 'none', notiz: '' };
}

export default function TrainingErfassenPage() {
  const { uebungen, loading, error, fetchAll } = useDashboardData();

  const [step, setStep] = useState(1);
  const [datum, setDatum] = useState<string>(() => format(new Date(), "yyyy-MM-dd'T'HH:mm"));
  const [session, setSession] = useState<UebungSession[]>([]);
  const [currentUebungId, setCurrentUebungId] = useState<string | null>(null);
  const [saetze, setSaetze] = useState<Satz[]>([defaultSatz(1)]);
  const [showCreateUebung, setShowCreateUebung] = useState(false);
  const [newUebungName, setNewUebungName] = useState('');
  const [newUebungMuskel, setNewUebungMuskel] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedCount, setSavedCount] = useState<number | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const MUSKELGRUPPE_OPTIONS = LOOKUP_OPTIONS['uebungen']?.['muskelgruppe'] ?? [];

  const uebungenByMuskel = useMemo(() => {
    const groups: Record<string, Uebungen[]> = {};
    for (const u of uebungen) {
      const key = u.fields.muskelgruppe?.key ?? 'sonstiges';
      if (!groups[key]) groups[key] = [];
      groups[key].push(u);
    }
    return groups;
  }, [uebungen]);

  const selectedUebung = useMemo(
    () => uebungen.find(u => u.record_id === currentUebungId) ?? null,
    [uebungen, currentUebungId]
  );

  const sessionVolume = useMemo(() => {
    return session.reduce((total, ue) =>
      total + ue.saetze.reduce((s, satz) =>
        s + (parseFloat(satz.gewicht_kg) || 0) * (parseInt(satz.wiederholungen) || 0), 0
      ), 0
    );
  }, [session]);

  const currentVolume = useMemo(() => {
    return saetze.reduce((s, satz) =>
      s + (parseFloat(satz.gewicht_kg) || 0) * (parseInt(satz.wiederholungen) || 0), 0
    );
  }, [saetze]);

  const handleUebungSelect = (id: string) => {
    setCurrentUebungId(id);
    setSaetze([defaultSatz(1)]);
    setStep(2);
  };

  const handleAddSatz = () => {
    setSaetze(prev => [...prev, defaultSatz(prev.length + 1)]);
  };

  const handleRemoveSatz = (idx: number) => {
    setSaetze(prev => {
      const updated = prev.filter((_, i) => i !== idx);
      return updated.map((s, i) => ({ ...s, satznummer: i + 1 }));
    });
  };

  const handleSatzChange = (idx: number, field: keyof Satz, value: string) => {
    setSaetze(prev => prev.map((s, i) => i === idx ? { ...s, [field]: value } : s));
  };

  const handleUebungZuSession = () => {
    if (!currentUebungId || !selectedUebung) return;
    const name = selectedUebung.fields.name ?? currentUebungId;
    setSession(prev => [...prev, { uebungId: currentUebungId, uebungName: name, saetze: [...saetze] }]);
    setCurrentUebungId(null);
    setSaetze([defaultSatz(1)]);
    setStep(1);
  };

  const handleWeiterZuZusammenfassung = () => {
    if (!currentUebungId || !selectedUebung) return;
    const name = selectedUebung.fields.name ?? currentUebungId;
    setSession(prev => [...prev, { uebungId: currentUebungId, uebungName: name, saetze: [...saetze] }]);
    setStep(3);
  };

  const handleSpeichern = async () => {
    setSaving(true);
    setSaveError(null);
    let count = 0;
    try {
      for (const ue of session) {
        for (const satz of ue.saetze) {
          await LivingAppsService.createTrainingseintraegeEntry({
            datum,
            uebung: createRecordUrl(APP_IDS.UEBUNGEN, ue.uebungId),
            satznummer: satz.satznummer,
            gewicht_kg: parseFloat(satz.gewicht_kg) || undefined,
            wiederholungen: parseInt(satz.wiederholungen) || undefined,
            rpe: satz.rpeKey !== 'none' ? satz.rpeKey : undefined,
            notiz: satz.notiz || undefined,
          });
          count++;
        }
      }
      setSavedCount(count);
      await fetchAll();
    } catch (e: unknown) {
      setSaveError(e instanceof Error ? e.message : tx('Fehler beim Speichern'));
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setDatum(format(new Date(), "yyyy-MM-dd'T'HH:mm"));
    setSession([]);
    setCurrentUebungId(null);
    setSaetze([defaultSatz(1)]);
    setSavedCount(null);
    setSaveError(null);
  };

  const canProceedStep2 = saetze.length > 0 && saetze.every(s => s.gewicht_kg && s.wiederholungen);

  const uebungItems = uebungen.map(u => ({
    id: u.record_id,
    title: u.fields.name ?? u.record_id,
    subtitle: u.fields.muskelgruppe?.label ?? '',
    icon: <IconBarbell size={20} className="text-primary" />,
  }));

  const muskelItems = useMemo(() => {
    return Object.entries(uebungenByMuskel).map(([key, items]) => {
      const label = MUSKELGRUPPE_OPTIONS.find(o => o.key === key)?.label ?? key;
      return {
        groupKey: key,
        groupLabel: label,
        items: items.map(u => ({
          id: u.record_id,
          title: u.fields.name ?? u.record_id,
          subtitle: label,
          icon: <IconBarbell size={20} className="text-primary" />,
        })),
      };
    });
  }, [uebungenByMuskel, MUSKELGRUPPE_OPTIONS]);

  const allItems = muskelItems.flatMap(g => g.items);

  return (
    <IntentWizardShell
      title={tx('Training erfassen')}
      subtitle={tx('Dokumentiere deine Trainingseinheit Schritt für Schritt')}
      steps={[
        { label: tx('Übung wählen') },
        { label: tx('Sätze eingeben') },
        { label: tx('Speichern') },
      ]}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* Schritt 1: Datum & Übung wählen */}
      {step === 1 && (
        <div className="space-y-5">
          {/* Datum */}
          <div className="rounded-2xl border bg-card p-4 space-y-2">
            <label className="text-sm font-medium text-foreground">{tx('Datum & Uhrzeit')}</label>
            <Input
              type="datetime-local"
              value={datum}
              onChange={e => setDatum(e.target.value)}
              className="w-full"
            />
          </div>

          {/* Session-Fortschritt */}
          {session.length > 0 && (
            <div className="rounded-2xl border bg-secondary/40 p-4">
              <p className="text-sm font-semibold text-foreground mb-2">
                {tx('Bisherige Übungen dieser Session')}
              </p>
              <ul className="space-y-1">
                {session.map((ue, i) => (
                  <li key={i} className="flex items-center gap-2 text-sm text-muted-foreground">
                    <IconCheck size={14} className="text-primary" />
                    <span className="font-medium text-foreground">{ue.uebungName}</span>
                    <span>— {ue.saetze.length} {tx('Sätze')}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground mt-2">
                {tx('Gesamtvolumen bisher')}: <strong>{sessionVolume.toFixed(1)} {tx('kg')}</strong>
              </p>
            </div>
          )}

          {/* Übungsauswahl */}
          <div>
            <p className="text-sm font-medium text-foreground mb-2">{tx('Übung wählen')}</p>
            <EntitySelectStep
              items={allItems}
              onSelect={handleUebungSelect}
              createLabel={tx('Neue Übung anlegen')}
              onCreateNew={() => setShowCreateUebung(true)}
              searchPlaceholder={tx('Übung suchen …')}
              emptyText={tx('Keine Übungen gefunden')}
              createDialog={showCreateUebung && (
                <div className="rounded-2xl border bg-card p-4 space-y-3 mt-2">
                  <p className="text-sm font-semibold text-foreground">{tx('Neue Übung anlegen')}</p>
                  <Input
                    value={newUebungName}
                    onChange={e => setNewUebungName(e.target.value)}
                    placeholder={tx('Übungsname')}
                  />
                  <Select value={newUebungMuskel} onValueChange={setNewUebungMuskel}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder={tx('Muskelgruppe wählen')} />
                    </SelectTrigger>
                    <SelectContent>
                      {MUSKELGRUPPE_OPTIONS.map(o => (
                        <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      className="flex-1"
                      onClick={() => { setShowCreateUebung(false); setNewUebungName(''); setNewUebungMuskel(''); }}
                    >
                      {tx('Abbrechen')}
                    </Button>
                    <Button
                      className="flex-1"
                      disabled={!newUebungName}
                      onClick={async () => {
                        const created = await LivingAppsService.createUebungenEntry({
                          name: newUebungName,
                          muskelgruppe: newUebungMuskel || undefined,
                        });
                        await fetchAll();
                        setShowCreateUebung(false);
                        setNewUebungName('');
                        setNewUebungMuskel('');
                        handleUebungSelect(created.record_id);
                      }}
                    >
                      {tx('Anlegen & wählen')}
                    </Button>
                  </div>
                </div>
              )}
            />
          </div>
        </div>
      )}

      {/* Schritt 2: Sätze eingeben */}
      {step === 2 && (
        currentUebungId ? (
          <div className="space-y-5">
            {/* Kontext */}
            <div className="rounded-2xl border bg-card p-4 flex items-center gap-3">
              <IconBarbell size={22} className="text-primary shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold text-foreground truncate">
                  {selectedUebung?.fields.name ?? currentUebungId}
                </p>
                <p className="text-xs text-muted-foreground">
                  {selectedUebung?.fields.muskelgruppe?.label ?? ''}
                  {' · '}{datum.replace('T', ' ')}
                </p>
              </div>
            </div>

            {/* Live-Feedback */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border bg-secondary/40 p-3 text-center">
                <p className="text-2xl font-bold text-primary">{saetze.length}</p>
                <p className="text-xs text-muted-foreground">{tx('Sätze')}</p>
              </div>
              <div className="rounded-2xl border bg-secondary/40 p-3 text-center">
                <p className="text-2xl font-bold text-primary">{currentVolume.toFixed(1)}</p>
                <p className="text-xs text-muted-foreground">{tx('kg Volumen')}</p>
              </div>
            </div>

            {/* Satz-Tabelle */}
            <div className="overflow-x-auto rounded-2xl border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-secondary/50">
                    <th className="text-left px-3 py-2 font-medium text-muted-foreground">#</th>
                    <th className="text-left px-3 py-2 font-medium text-muted-foreground">{tx('kg')}</th>
                    <th className="text-left px-3 py-2 font-medium text-muted-foreground">{tx('Wdh.')}</th>
                    <th className="text-left px-3 py-2 font-medium text-muted-foreground">{tx('RPE')}</th>
                    <th className="text-left px-3 py-2 font-medium text-muted-foreground">{tx('Notiz')}</th>
                    <th className="px-3 py-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {saetze.map((satz, idx) => (
                    <tr key={idx} className="border-t">
                      <td className="px-3 py-2 text-muted-foreground font-medium">{satz.satznummer}</td>
                      <td className="px-2 py-2">
                        <Input
                          type="number"
                          min="0"
                          step="0.5"
                          value={satz.gewicht_kg}
                          onChange={e => handleSatzChange(idx, 'gewicht_kg', e.target.value)}
                          placeholder="0"
                          className="w-20 text-center"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <Input
                          type="number"
                          min="1"
                          value={satz.wiederholungen}
                          onChange={e => handleSatzChange(idx, 'wiederholungen', e.target.value)}
                          placeholder="0"
                          className="w-20 text-center"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <Select
                          value={satz.rpeKey}
                          onValueChange={val => handleSatzChange(idx, 'rpeKey', val)}
                        >
                          <SelectTrigger className="w-28">
                            <SelectValue placeholder={tx('–')} />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">{tx('–')}</SelectItem>
                            {RPE_OPTIONS.map(o => (
                              <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="px-2 py-2">
                        <Input
                          value={satz.notiz}
                          onChange={e => handleSatzChange(idx, 'notiz', e.target.value)}
                          placeholder={tx('Optional')}
                          className="w-32"
                        />
                      </td>
                      <td className="px-2 py-2">
                        {saetze.length > 1 && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleRemoveSatz(idx)}
                            className="text-destructive"
                          >
                            <IconTrash size={16} />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Button variant="outline" className="w-full" onClick={handleAddSatz}>
              <IconPlus size={16} className="mr-2" />
              {tx('Satz hinzufügen')}
            </Button>

            <div className="flex flex-col gap-2 pt-2">
              <Button
                disabled={!canProceedStep2}
                onClick={handleWeiterZuZusammenfassung}
                className="w-full"
              >
                {tx('Weiter zur Zusammenfassung')}
              </Button>
              <Button
                variant="outline"
                disabled={!canProceedStep2}
                onClick={handleUebungZuSession}
                className="w-full"
              >
                <IconPlus size={16} className="mr-2" />
                {tx('Weitere Übung hinzufügen')}
              </Button>
              <Button variant="ghost" onClick={() => setStep(1)} className="w-full">
                {tx('Zurück')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">
              {tx('Bitte wähle zuerst eine Übung in Schritt 1.')}
            </p>
            <Button variant="outline" onClick={() => setStep(1)}>
              {tx('Zurück zu Schritt 1')}
            </Button>
          </div>
        )
      )}

      {/* Schritt 3: Zusammenfassung & Speichern */}
      {step === 3 && (
        savedCount !== null ? (
          <div className="text-center py-12 space-y-6">
            <div className="flex flex-col items-center gap-3">
              <div className="rounded-full bg-primary/10 p-4">
                <IconCheck size={36} className="text-primary" />
              </div>
              <p className="text-lg font-semibold text-foreground">
                {tx('Training gespeichert!')}
              </p>
              <p className="text-sm text-muted-foreground">
                {savedCount} {tx('Sätze erfolgreich gespeichert')}
              </p>
            </div>
            <div className="flex flex-col gap-2 max-w-xs mx-auto">
              <Button onClick={handleReset} className="w-full">
                <IconRefresh size={16} className="mr-2" />
                {tx('Neue Trainingseinheit erfassen')}
              </Button>
              <a href="#/" className="w-full">
                <Button variant="outline" className="w-full">{tx('Zurück zum Dashboard')}</Button>
              </a>
            </div>
          </div>
        ) : session.length === 0 ? (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">
              {tx('Keine Übungen in dieser Session. Bitte füge mindestens eine Übung hinzu.')}
            </p>
            <Button variant="outline" onClick={() => setStep(1)}>
              {tx('Zurück zu Schritt 1')}
            </Button>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Datum */}
            <div className="rounded-2xl border bg-card p-4">
              <p className="text-xs text-muted-foreground mb-1">{tx('Datum')}</p>
              <p className="font-semibold text-foreground">{datum.replace('T', ' ')}</p>
            </div>

            {/* Gesamtvolumen */}
            <div className="rounded-2xl border bg-primary/5 p-4 text-center">
              <p className="text-3xl font-bold text-primary">{sessionVolume.toFixed(1)} {tx('kg')}</p>
              <p className="text-xs text-muted-foreground mt-1">{tx('Gesamtvolumen der Session')}</p>
            </div>

            {/* Übungen */}
            <div className="space-y-3">
              {session.map((ue, ueIdx) => (
                <div key={ueIdx} className="rounded-2xl border bg-card overflow-hidden">
                  <div className="flex items-center gap-2 px-4 py-3 bg-secondary/40 border-b">
                    <IconBarbell size={16} className="text-primary" />
                    <p className="font-semibold text-foreground text-sm truncate">{ue.uebungName}</p>
                    <span className="ml-auto text-xs text-muted-foreground">
                      {ue.saetze.length} {tx('Sätze')}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b">
                          <th className="text-left px-3 py-2 text-xs font-medium text-muted-foreground">#</th>
                          <th className="text-left px-3 py-2 text-xs font-medium text-muted-foreground">{tx('Gewicht')}</th>
                          <th className="text-left px-3 py-2 text-xs font-medium text-muted-foreground">{tx('Wdh.')}</th>
                          <th className="text-left px-3 py-2 text-xs font-medium text-muted-foreground">{tx('RPE')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ue.saetze.map((satz, satzIdx) => (
                          <tr key={satzIdx} className={satzIdx > 0 ? 'border-t' : ''}>
                            <td className="px-3 py-2 text-muted-foreground">{satz.satznummer}</td>
                            <td className="px-3 py-2 font-medium">{satz.gewicht_kg} {tx('kg')}</td>
                            <td className="px-3 py-2">{satz.wiederholungen}</td>
                            <td className="px-3 py-2 text-muted-foreground">
                              {satz.rpeKey !== 'none'
                                ? RPE_OPTIONS.find(o => o.key === satz.rpeKey)?.label ?? satz.rpeKey
                                : '–'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>

            {saveError && (
              <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                {saveError}
              </div>
            )}

            <div className="flex flex-col gap-2 pt-2">
              <Button
                className="w-full"
                disabled={saving}
                onClick={handleSpeichern}
              >
                {saving ? tx('Wird gespeichert …') : tx('Training speichern')}
              </Button>
              <Button variant="outline" onClick={() => setStep(1)} className="w-full">
                {tx('Weitere Übung hinzufügen')}
              </Button>
            </div>
          </div>
        )
      )}
    </IntentWizardShell>
  );
}
