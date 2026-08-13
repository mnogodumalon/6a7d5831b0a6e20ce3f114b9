/**
 * Trainingseinheit erfassen — 3-Schritt-Wizard.
 * Steps: 1) Datum & Uhrzeit wählen → 2) Übungen & Sätze zusammenstellen → 3) Zusammenfassung & Speichern.
 * Reads: uebungen. Writes: trainingseintraege (createTrainingseintraegeEntry).
 * Composes: IntentWizardShell, EntitySelectStep.
 */

import { useState } from 'react';
import { format } from 'date-fns';
import { IconBarbell, IconPlus, IconTrash, IconCheck } from '@tabler/icons-react';
import { tx } from '@/i18n';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDashboardData } from '@/hooks/useDashboardData';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import type { Uebungen } from '@/types/app';

interface Satz {
  satznummer: number;
  gewicht_kg: string;
  wiederholungen: string;
  rpeKey: string;
  notiz: string;
}

interface UebungEintrag {
  uebungId: string;
  uebungName: string;
  saetze: Satz[];
}

const RPE_OPTIONS = LOOKUP_OPTIONS['trainingseintraege']?.['rpe'] ?? [];

function getDefaultDatetime(): string {
  return format(new Date(), "yyyy-MM-dd'T'HH:mm");
}

export default function TrainingseinheitErfassenPage() {
  const { uebungen, fetchAll, loading, error } = useDashboardData();

  const [step, setStep] = useState(1);
  const [datum, setDatum] = useState<string>(getDefaultDatetime());

  const [currentUebungId, setCurrentUebungId] = useState<string | null>(null);
  const [uebungEintraege, setUebungEintraege] = useState<UebungEintrag[]>([]);
  const [currentSaetze, setCurrentSaetze] = useState<Satz[]>([
    { satznummer: 1, gewicht_kg: '', wiederholungen: '', rpeKey: 'none', notiz: '' },
  ]);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedCount, setSavedCount] = useState<number | null>(null);

  // Neue Übung anlegen
  const [showCreateUebung, setShowCreateUebung] = useState(false);
  const [newUebungName, setNewUebungName] = useState('');
  const [newUebungMuskelgruppe, setNewUebungMuskelgruppe] = useState('');
  const [creatingUebung, setCreatingUebung] = useState(false);

  const totalSaetze = uebungEintraege.reduce((sum, u) => sum + u.saetze.length, 0);

  function handleUebungSelect(id: string) {
    const uebung = uebungen.find((u: Uebungen) => u.record_id === id);
    if (!uebung) return;
    setCurrentUebungId(id);
    setCurrentSaetze([
      { satznummer: 1, gewicht_kg: '', wiederholungen: '', rpeKey: 'none', notiz: '' },
    ]);
    setShowCreateUebung(false);
  }

  function addSatz() {
    setCurrentSaetze(prev => [
      ...prev,
      { satznummer: prev.length + 1, gewicht_kg: '', wiederholungen: '', rpeKey: 'none', notiz: '' },
    ]);
  }

  function removeSatz(index: number) {
    setCurrentSaetze(prev => {
      const next = prev.filter((_, i) => i !== index).map((s, i) => ({ ...s, satznummer: i + 1 }));
      return next;
    });
  }

  function updateSatz(index: number, field: keyof Satz, value: string | number) {
    setCurrentSaetze(prev =>
      prev.map((s, i) => (i === index ? { ...s, [field]: value } : s))
    );
  }

  function addUebungToList() {
    if (!currentUebungId) return;
    const uebung = uebungen.find((u: Uebungen) => u.record_id === currentUebungId);
    if (!uebung) return;

    const validSaetze = currentSaetze.filter(
      s => s.gewicht_kg !== '' && s.wiederholungen !== ''
    );
    if (validSaetze.length === 0) return;

    setUebungEintraege(prev => [
      ...prev,
      {
        uebungId: currentUebungId,
        uebungName: uebung.fields.name ?? currentUebungId,
        saetze: validSaetze,
      },
    ]);
    setCurrentUebungId(null);
    setCurrentSaetze([
      { satznummer: 1, gewicht_kg: '', wiederholungen: '', rpeKey: 'none', notiz: '' },
    ]);
  }

  function removeUebungEintrag(index: number) {
    setUebungEintraege(prev => prev.filter((_, i) => i !== index));
  }

  async function handleCreateUebung() {
    if (!newUebungName) return;
    setCreatingUebung(true);
    try {
      const created = await LivingAppsService.createUebungenEntry({
        name: newUebungName,
        ...(newUebungMuskelgruppe && newUebungMuskelgruppe !== 'none'
          ? { muskelgruppe: newUebungMuskelgruppe }
          : {}),
      });
      await fetchAll();
      setShowCreateUebung(false);
      setNewUebungName('');
      setNewUebungMuskelgruppe('');
      handleUebungSelect(created.record_id);
    } finally {
      setCreatingUebung(false);
    }
  }

  async function handleSpeichern() {
    if (savedCount !== null) return; // Idempotenz: bereits gespeichert
    setSaving(true);
    setSaveError(null);
    try {
      const allCreates = uebungEintraege.flatMap(ue =>
        ue.saetze.map(s =>
          LivingAppsService.createTrainingseintraegeEntry({
            datum,
            uebung: createRecordUrl(APP_IDS.UEBUNGEN, ue.uebungId),
            satznummer: Number(s.satznummer),
            gewicht_kg: Number(s.gewicht_kg),
            wiederholungen: Number(s.wiederholungen),
            ...(s.rpeKey && s.rpeKey !== 'none' ? { rpe: s.rpeKey } : {}),
            ...(s.notiz ? { notiz: s.notiz } : {}),
          })
        )
      );
      await Promise.all(allCreates);
      const total = uebungEintraege.reduce((sum, ue) => sum + ue.saetze.length, 0);
      setSavedCount(total);
      await fetchAll();
    } catch (e: unknown) {
      setSaveError(e instanceof Error ? e.message : tx('Fehler beim Speichern'));
    } finally {
      setSaving(false);
    }
  }

  function handleReset() {
    setStep(1);
    setDatum(getDefaultDatetime());
    setCurrentUebungId(null);
    setUebungEintraege([]);
    setCurrentSaetze([{ satznummer: 1, gewicht_kg: '', wiederholungen: '', rpeKey: 'none', notiz: '' }]);
    setSavedCount(null);
    setSaveError(null);
  }

  const canProceedStep1 = datum.length > 0;
  const currentSaetzeValid = currentSaetze.some(s => s.gewicht_kg !== '' && s.wiederholungen !== '');
  const hasUebungen = uebungEintraege.length > 0 || (currentUebungId !== null && currentSaetzeValid);
  const canProceedStep2 = uebungEintraege.length > 0 || (currentUebungId !== null && currentSaetzeValid);

  const MUSKELGRUPPE_OPTIONS = LOOKUP_OPTIONS['uebungen']?.['muskelgruppe'] ?? [];

  return (
    <IntentWizardShell
      title={tx('Trainingseinheit erfassen')}
      subtitle={tx('Datum, Übungen und Sätze in einem Schritt festhalten')}
      steps={[
        { label: tx('Datum') },
        { label: tx('Übungen') },
        { label: tx('Speichern') },
      ]}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* Step 1: Datum & Uhrzeit */}
      {step === 1 && (
        <div className="space-y-6">
          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground">
              {tx('Datum & Uhrzeit der Trainingseinheit')}
            </label>
            <Input
              type="datetime-local"
              value={datum}
              onChange={e => setDatum(e.target.value)}
              className="max-w-xs"
            />
          </div>
          <Button
            disabled={!canProceedStep1}
            onClick={() => setStep(2)}
            className="w-full sm:w-auto"
          >
            {tx('Weiter zu Übungen')}
          </Button>
        </div>
      )}

      {/* Step 2: Übungen & Sätze */}
      {step === 2 && (
        <div className="space-y-6">
          {/* Live-Feedback */}
          <div className="flex gap-4 text-sm text-muted-foreground">
            <span>
              {tx('Übungen')}{': '}<strong>{uebungEintraege.length + (currentUebungId ? 1 : 0)}</strong>
            </span>
            <span>
              {tx('Sätze gesamt')}{': '}<strong>{totalSaetze + (currentUebungId ? currentSaetze.filter(s => s.gewicht_kg && s.wiederholungen).length : 0)}</strong>
            </span>
          </div>

          {/* Bereits hinzugefügte Übungen */}
          {uebungEintraege.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-medium text-foreground">{tx('Erfasste Übungen')}</h3>
              {uebungEintraege.map((ue, idx) => (
                <div key={idx} className="rounded-2xl border bg-card p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{ue.uebungName}</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => removeUebungEintrag(idx)}
                    >
                      <IconTrash size={16} />
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-sm text-muted-foreground">
                    {ue.saetze.map((s, si) => (
                      <span key={si}>
                        {tx('Satz')} {s.satznummer}: {s.gewicht_kg} {tx('kg ×')} {s.wiederholungen}
                        {s.rpeKey && s.rpeKey !== 'none' ? ` · RPE ${s.rpeKey.replace('rpe_', '').replace('_', '.')}` : ''}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Übung auswählen */}
          {!currentUebungId ? (
            <div className="space-y-3">
              <h3 className="text-sm font-medium text-foreground">
                {hasUebungen ? tx('Weitere Übung hinzufügen') : tx('Übung wählen')}
              </h3>
              <EntitySelectStep
                items={uebungen.map((u: Uebungen) => ({
                  id: u.record_id,
                  title: u.fields.name ?? u.record_id,
                  subtitle: u.fields.muskelgruppe?.label,
                  icon: <IconBarbell size={20} className="text-primary" />,
                }))}
                onSelect={handleUebungSelect}
                createLabel={tx('Neue Übung anlegen')}
                onCreateNew={() => setShowCreateUebung(true)}
                createDialog={showCreateUebung && (
                  <div className="rounded-2xl border bg-card p-4 space-y-3">
                    <h4 className="font-medium text-sm">{tx('Neue Übung')}</h4>
                    <Input
                      value={newUebungName}
                      onChange={e => setNewUebungName(e.target.value)}
                      placeholder={tx('Übungsname')}
                    />
                    <Select
                      value={newUebungMuskelgruppe}
                      onValueChange={setNewUebungMuskelgruppe}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder={tx('Muskelgruppe (optional)')} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">{tx('Keine Muskelgruppe')}</SelectItem>
                        {MUSKELGRUPPE_OPTIONS.map(opt => (
                          <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <div className="flex gap-2">
                      <Button
                        disabled={!newUebungName || creatingUebung}
                        onClick={handleCreateUebung}
                      >
                        {tx('Anlegen')}
                      </Button>
                      <Button variant="outline" onClick={() => setShowCreateUebung(false)}>
                        {tx('Abbrechen')}
                      </Button>
                    </div>
                  </div>
                )}
              />
            </div>
          ) : (
            /* Sätze für gewählte Übung eingeben */
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <IconBarbell size={18} className="text-primary" />
                <h3 className="font-medium">
                  {uebungen.find((u: Uebungen) => u.record_id === currentUebungId)?.fields.name ?? currentUebungId}
                </h3>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => { setCurrentUebungId(null); setCurrentSaetze([{ satznummer: 1, gewicht_kg: '', wiederholungen: '', rpeKey: 'none', notiz: '' }]); }}
                  className="ml-auto"
                >
                  {tx('Andere Übung')}
                </Button>
              </div>

              <div className="space-y-3">
                {currentSaetze.map((s, idx) => (
                  <div key={idx} className="rounded-xl border bg-card p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-muted-foreground">
                        {tx('Satz')} {s.satznummer}
                      </span>
                      {currentSaetze.length > 1 && (
                        <Button variant="ghost" size="sm" onClick={() => removeSatz(idx)}>
                          <IconTrash size={14} />
                        </Button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-xs text-muted-foreground">{tx('Gewicht (kg)')}</label>
                        <Input
                          type="number"
                          min="0"
                          step="0.5"
                          value={s.gewicht_kg}
                          onChange={e => updateSatz(idx, 'gewicht_kg', e.target.value)}
                          placeholder="0"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground">{tx('Wiederholungen')}</label>
                        <Input
                          type="number"
                          min="1"
                          value={s.wiederholungen}
                          onChange={e => updateSatz(idx, 'wiederholungen', e.target.value)}
                          placeholder="0"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground">{tx('RPE (optional)')}</label>
                      <Select
                        value={s.rpeKey}
                        onValueChange={val => updateSatz(idx, 'rpeKey', val)}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder={tx('RPE wählen')} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">{tx('Kein RPE')}</SelectItem>
                          {RPE_OPTIONS.map(opt => (
                            <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground">{tx('Notiz (optional)')}</label>
                      <Input
                        value={s.notiz}
                        onChange={e => updateSatz(idx, 'notiz', e.target.value)}
                        placeholder={tx('z.B. Pausenzeit, Technikhinweis')}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <Button variant="outline" onClick={addSatz} className="w-full">
                <IconPlus size={16} className="mr-1" />
                {tx('Satz hinzufügen')}
              </Button>

              <div className="flex gap-2 flex-wrap">
                <Button
                  disabled={!currentSaetzeValid}
                  onClick={addUebungToList}
                >
                  {tx('Übung übernehmen')}
                </Button>
              </div>
            </div>
          )}

          <div className="flex gap-2 flex-wrap pt-2 border-t">
            <Button variant="outline" onClick={() => setStep(1)}>
              {tx('Zurück')}
            </Button>
            <Button
              disabled={!canProceedStep2}
              onClick={() => {
                // Falls noch eine ungespeicherte Übung offen ist, zuerst übernehmen
                if (currentUebungId && currentSaetzeValid) {
                  addUebungToList();
                }
                setStep(3);
              }}
            >
              {tx('Weiter zur Zusammenfassung')}
            </Button>
          </div>
        </div>
      )}

      {/* Step 3: Zusammenfassung & Speichern */}
      {step === 3 && (
        <div className="space-y-6">
          {uebungEintraege.length === 0 ? (
            <div className="text-center py-12 space-y-3">
              <p className="text-sm text-muted-foreground">
                {tx('Keine Übungen erfasst. Bitte gehe zurück und füge mindestens eine Übung hinzu.')}
              </p>
              <Button variant="outline" onClick={() => setStep(2)}>
                {tx('Zurück zu Übungen')}
              </Button>
            </div>
          ) : savedCount !== null ? (
            /* Erfolgsmeldung */
            <div className="text-center py-8 space-y-4">
              <div className="flex justify-center">
                <div className="rounded-full bg-primary/10 p-4">
                  <IconCheck size={32} className="text-primary" />
                </div>
              </div>
              <div>
                <h3 className="font-semibold text-lg">{tx('Training gespeichert!')}</h3>
                <p className="text-sm text-muted-foreground mt-1">
                  {tx(tx`${savedCount} Sätze in ${uebungEintraege.length} Übungen erfasst`)}
                </p>
              </div>
              <div className="flex gap-2 justify-center flex-wrap">
                <Button onClick={handleReset}>
                  {tx('Neue Trainingseinheit')}
                </Button>
                <a href="#/">
                  <Button variant="outline">{tx('Zurück zum Dashboard')}</Button>
                </a>
              </div>
            </div>
          ) : (
            /* Zusammenfassung */
            <>
              <div>
                <p className="text-xs text-muted-foreground">{tx('Datum')}</p>
                <p className="font-medium">{datum.replace('T', ' ')}</p>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-medium">{tx('Übungen')}</h3>
                {uebungEintraege.map((ue, idx) => (
                  <div key={idx} className="rounded-2xl border bg-card p-4 space-y-2 overflow-hidden">
                    <p className="font-medium truncate">{ue.uebungName}</p>
                    <div className="space-y-1">
                      {ue.saetze.map((s, si) => (
                        <div key={si} className="flex flex-wrap gap-3 text-sm text-muted-foreground">
                          <span className="text-foreground font-medium min-w-0">{tx('Satz')} {s.satznummer}:</span>
                          <span>{s.gewicht_kg} {tx('kg')}</span>
                          <span>× {s.wiederholungen}</span>
                          {s.rpeKey && s.rpeKey !== 'none' && (
                            <span>{tx('RPE')} {RPE_OPTIONS.find(o => o.key === s.rpeKey)?.label ?? s.rpeKey}</span>
                          )}
                          {s.notiz && <span className="italic truncate max-w-full">{s.notiz}</span>}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="text-sm text-muted-foreground">
                {tx('Gesamt')}{': '}<strong>{uebungEintraege.reduce((sum, ue) => sum + ue.saetze.length, 0)}</strong>{' '}{tx('Sätze')}
              </div>

              {saveError && (
                <p className="text-sm text-destructive">{saveError}</p>
              )}

              <div className="flex gap-2 flex-wrap">
                <Button variant="outline" onClick={() => setStep(2)}>
                  {tx('Zurück')}
                </Button>
                <Button
                  disabled={saving}
                  onClick={handleSpeichern}
                >
                  {saving ? tx('Wird gespeichert…') : tx('Training speichern')}
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </IntentWizardShell>
  );
}
