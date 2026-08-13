/**
 * Trainingseinheit erfassen — 3-Schritt-Wizard.
 * Steps: 1) Übung wählen → 2) Datum & Sätze erfassen → 3) Zusammenfassung.
 * Reads: uebungen. Writes: trainingseintraege (createTrainingseintraegeEntry).
 * Composes: IntentWizardShell, EntitySelectStep.
 */
import { useState } from 'react';
import { format } from 'date-fns';
import { IconBarbell, IconPlus, IconTrash, IconCheck, IconRefresh } from '@tabler/icons-react';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useDashboardData } from '@/hooks/useDashboardData';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import type { Uebungen } from '@/types/app';
import { tx } from '@/i18n';

interface SatzEntry {
  gewicht_kg: string;
  wiederholungen: string;
  rpeKey: string;
  notiz: string;
}

interface SavedSatz {
  satznummer: number;
  gewicht_kg: number;
  wiederholungen: number;
  rpeKey: string;
  rpeLabel: string;
  notiz: string;
}

const RPE_OPTIONS = LOOKUP_OPTIONS['trainingseintraege']?.['rpe'] ?? [];

export default function TrainingseinheitErfassenPage() {
  const { uebungen, loading, error, fetchAll } = useDashboardData();

  const [step, setStep] = useState(1);
  const [selectedUebung, setSelectedUebung] = useState<Uebungen | null>(null);
  const [showCreateUebung, setShowCreateUebung] = useState(false);
  const [newUebungName, setNewUebungName] = useState('');
  const [newUebungMuskelgruppe, setNewUebungMuskelgruppe] = useState('');

  const [datum, setDatum] = useState(() => format(new Date(), "yyyy-MM-dd'T'HH:mm"));
  const [saetze, setSaetze] = useState<SatzEntry[]>([
    { gewicht_kg: '', wiederholungen: '', rpeKey: 'none', notiz: '' },
  ]);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedSaetze, setSavedSaetze] = useState<SavedSatz[]>([]);

  const MUSKELGRUPPE_OPTIONS = LOOKUP_OPTIONS['uebungen']?.['muskelgruppe'] ?? [];

  const handleSelectUebung = (id: string) => {
    const found = uebungen.find((u) => u.record_id === id);
    if (found) {
      setSelectedUebung(found);
      setStep(2);
    }
  };

  const handleCreateUebung = async () => {
    if (!newUebungName.trim()) return;
    const created = await LivingAppsService.createUebungenEntry({
      name: newUebungName.trim(),
      muskelgruppe: newUebungMuskelgruppe && newUebungMuskelgruppe !== 'none' ? newUebungMuskelgruppe : undefined,
    });
    await fetchAll();
    setShowCreateUebung(false);
    setNewUebungName('');
    setNewUebungMuskelgruppe('');
    const freshList = uebungen;
    const found = freshList.find((u) => u.record_id === created.record_id);
    if (found) {
      setSelectedUebung(found);
      setStep(2);
    }
  };

  const addSatz = () => {
    setSaetze((prev) => [...prev, { gewicht_kg: '', wiederholungen: '', rpeKey: 'none', notiz: '' }]);
  };

  const removeSatz = (idx: number) => {
    setSaetze((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateSatz = (idx: number, field: keyof SatzEntry, value: string) => {
    setSaetze((prev) => prev.map((s, i) => (i === idx ? { ...s, [field]: value } : s)));
  };

  const canSave = datum && saetze.length > 0 && saetze.every((s) => s.gewicht_kg && s.wiederholungen);

  const handleSave = async () => {
    if (!selectedUebung || !canSave) return;
    setSaving(true);
    setSaveError(null);
    const results: SavedSatz[] = [];
    try {
      for (let i = 0; i < saetze.length; i++) {
        const s = saetze[i];
        const rpeValue = s.rpeKey !== 'none' ? s.rpeKey : undefined;
        await LivingAppsService.createTrainingseintraegeEntry({
          datum,
          uebung: createRecordUrl(APP_IDS.UEBUNGEN, selectedUebung.record_id),
          satznummer: i + 1,
          gewicht_kg: parseFloat(s.gewicht_kg),
          wiederholungen: parseInt(s.wiederholungen, 10),
          rpe: rpeValue,
          notiz: s.notiz || undefined,
        });
        const rpeOption = RPE_OPTIONS.find((o) => o.key === s.rpeKey);
        results.push({
          satznummer: i + 1,
          gewicht_kg: parseFloat(s.gewicht_kg),
          wiederholungen: parseInt(s.wiederholungen, 10),
          rpeKey: s.rpeKey,
          rpeLabel: rpeOption?.label ?? '',
          notiz: s.notiz,
        });
      }
      setSavedSaetze(results);
      setStep(3);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : tx('Fehler beim Speichern'));
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setSelectedUebung(null);
    setDatum(format(new Date(), "yyyy-MM-dd'T'HH:mm"));
    setSaetze([{ gewicht_kg: '', wiederholungen: '', rpeKey: 'none', notiz: '' }]);
    setSavedSaetze([]);
    setSaveError(null);
    setStep(1);
  };

  return (
    <IntentWizardShell
      title={tx('Trainingseinheit erfassen')}
      subtitle={tx('Übung wählen, Sätze eintragen, fertig.')}
      steps={[
        { label: tx('Übung') },
        { label: tx('Sätze') },
        { label: tx('Fertig') },
      ]}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* Step 1: Übung wählen */}
      {step === 1 && (
        <EntitySelectStep
          items={uebungen.map((u) => ({
            id: u.record_id,
            title: u.fields.name ?? tx('(Ohne Name)'),
            subtitle: u.fields.muskelgruppe?.label ?? '',
            icon: <IconBarbell size={20} className="text-primary" />,
          }))}
          onSelect={handleSelectUebung}
          createLabel={tx('Neue Übung anlegen')}
          onCreateNew={() => setShowCreateUebung(true)}
          searchPlaceholder={tx('Übung suchen …')}
          emptyText={tx('Keine Übungen gefunden')}
          createDialog={
            showCreateUebung ? (
              <div className="rounded-2xl border bg-card p-4 space-y-3">
                <p className="text-sm font-medium text-foreground">{tx('Neue Übung')}</p>
                <Input
                  value={newUebungName}
                  onChange={(e) => setNewUebungName(e.target.value)}
                  placeholder={tx('Name der Übung')}
                />
                <Select
                  value={newUebungMuskelgruppe || 'none'}
                  onValueChange={(v) => setNewUebungMuskelgruppe(v === 'none' ? '' : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={tx('Muskelgruppe (optional)')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{tx('Keine Angabe')}</SelectItem>
                    {MUSKELGRUPPE_OPTIONS.map((o) => (
                      <SelectItem key={o.key} value={o.key}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="flex gap-2">
                  <Button
                    disabled={!newUebungName.trim()}
                    onClick={handleCreateUebung}
                    className="flex-1"
                  >
                    {tx('Anlegen')}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setShowCreateUebung(false);
                      setNewUebungName('');
                      setNewUebungMuskelgruppe('');
                    }}
                  >
                    {tx('Abbrechen')}
                  </Button>
                </div>
              </div>
            ) : null
          }
        />
      )}

      {/* Step 2: Datum & Sätze erfassen */}
      {step === 2 && (
        selectedUebung ? (
          <div className="space-y-5">
            {/* Übungsinfo */}
            <div className="flex items-center gap-3 rounded-2xl border bg-card p-4">
              <IconBarbell size={24} className="text-primary flex-shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold text-foreground truncate">
                  {selectedUebung.fields.name}
                </p>
                {selectedUebung.fields.muskelgruppe && (
                  <p className="text-sm text-muted-foreground">
                    {selectedUebung.fields.muskelgruppe.label}
                  </p>
                )}
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="ml-auto flex-shrink-0"
                onClick={() => { setSelectedUebung(null); setStep(1); }}
              >
                {tx('Ändern')}
              </Button>
            </div>

            {/* Datum */}
            <div className="space-y-1">
              <label className="text-sm font-medium text-foreground">
                {tx('Datum & Uhrzeit')}
              </label>
              <Input
                type="datetime-local"
                value={datum}
                onChange={(e) => setDatum(e.target.value)}
                className="w-full"
              />
            </div>

            {/* Live-Feedback */}
            <div className="flex items-center justify-between rounded-xl bg-secondary px-4 py-2">
              <span className="text-sm text-muted-foreground">
                {tx('Sätze')}: <span className="font-semibold text-foreground">{saetze.length}</span>
              </span>
              {saetze.length > 0 && saetze[saetze.length - 1].gewicht_kg && (
                <span className="text-sm text-muted-foreground">
                  {tx('Letztes Gewicht')}:{' '}
                  <span className="font-semibold text-foreground">
                    {saetze[saetze.length - 1].gewicht_kg} {tx('kg')}
                  </span>
                </span>
              )}
            </div>

            {/* Satz-Liste */}
            <div className="space-y-3">
              {saetze.map((satz, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border bg-card p-4 space-y-3 overflow-hidden"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-foreground">
                      {tx('Satz')} {idx + 1}
                    </span>
                    {saetze.length > 1 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => removeSatz(idx)}
                        className="text-destructive hover:text-destructive"
                      >
                        <IconTrash size={16} stroke={1.5} />
                      </Button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground">
                        {tx('Gewicht (kg)')} *
                      </label>
                      <Input
                        type="number"
                        min="0"
                        step="0.5"
                        value={satz.gewicht_kg}
                        onChange={(e) => updateSatz(idx, 'gewicht_kg', e.target.value)}
                        placeholder="0"
                        className="w-full"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground">
                        {tx('Wiederholungen')} *
                      </label>
                      <Input
                        type="number"
                        min="1"
                        step="1"
                        value={satz.wiederholungen}
                        onChange={(e) => updateSatz(idx, 'wiederholungen', e.target.value)}
                        placeholder="0"
                        className="w-full"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs text-muted-foreground">
                      {tx('RPE (optional)')}
                    </label>
                    <Select
                      value={satz.rpeKey}
                      onValueChange={(v) => updateSatz(idx, 'rpeKey', v)}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder={tx('RPE wählen …')} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">{tx('Kein RPE')}</SelectItem>
                        {RPE_OPTIONS.map((o) => (
                          <SelectItem key={o.key} value={o.key}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs text-muted-foreground">
                      {tx('Notiz (optional)')}
                    </label>
                    <Textarea
                      value={satz.notiz}
                      onChange={(e) => updateSatz(idx, 'notiz', e.target.value)}
                      placeholder={tx('Anmerkungen zum Satz …')}
                      rows={2}
                      className="w-full resize-none"
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Satz hinzufügen */}
            <Button variant="outline" onClick={addSatz} className="w-full gap-2">
              <IconPlus size={16} stroke={1.5} />
              {tx('Satz hinzufügen')}
            </Button>

            {saveError && (
              <p className="text-sm text-destructive">{saveError}</p>
            )}

            {/* Speichern */}
            <Button
              onClick={handleSave}
              disabled={!canSave || saving}
              className="w-full"
            >
              {saving
                ? tx('Wird gespeichert …')
                : tx('Einheit speichern')}
            </Button>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">
              {tx('Dieser Schritt braucht die Auswahl aus Schritt 1.')}
            </p>
            <Button variant="outline" onClick={() => setStep(1)}>
              {tx('Neu starten')}
            </Button>
          </div>
        )
      )}

      {/* Step 3: Zusammenfassung */}
      {step === 3 && (
        savedSaetze.length > 0 && selectedUebung ? (
          <div className="space-y-5">
            {/* Erfolgs-Header */}
            <div className="flex flex-col items-center gap-2 py-4">
              <div className="rounded-full bg-primary/10 p-3">
                <IconCheck size={28} className="text-primary" stroke={2} />
              </div>
              <p className="text-lg font-semibold text-foreground">
                {tx('Einheit gespeichert!')}
              </p>
            </div>

            {/* Zusammenfassungs-Karte */}
            <div className="rounded-2xl border bg-card p-4 space-y-3 overflow-hidden">
              <div className="flex items-center gap-2">
                <IconBarbell size={20} className="text-primary" />
                <span className="font-semibold text-foreground truncate">
                  {selectedUebung.fields.name}
                </span>
              </div>
              <p className="text-sm text-muted-foreground">
                {datum.replace('T', ' ') + ' Uhr'}
              </p>
              <p className="text-sm text-muted-foreground">
                {tx('Gespeicherte Sätze')}:{' '}
                <span className="font-semibold text-foreground">{savedSaetze.length}</span>
              </p>
            </div>

            {/* Satz-Tabelle */}
            <div className="overflow-x-auto rounded-2xl border bg-card">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="px-4 py-2 text-left font-medium">{tx('Satz')}</th>
                    <th className="px-4 py-2 text-right font-medium">{tx('Gewicht')}</th>
                    <th className="px-4 py-2 text-right font-medium">{tx('Wdh.')}</th>
                    <th className="px-4 py-2 text-left font-medium">{tx('RPE')}</th>
                  </tr>
                </thead>
                <tbody>
                  {savedSaetze.map((s) => (
                    <tr key={s.satznummer} className="border-b last:border-0">
                      <td className="px-4 py-2 font-medium">{s.satznummer}</td>
                      <td className="px-4 py-2 text-right">{s.gewicht_kg} {tx('kg')}</td>
                      <td className="px-4 py-2 text-right">{s.wiederholungen}</td>
                      <td className="px-4 py-2 text-muted-foreground">
                        {s.rpeKey !== 'none' ? s.rpeLabel : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Aktionen */}
            <div className="flex flex-col gap-3">
              <Button onClick={handleReset} variant="outline" className="w-full gap-2">
                <IconRefresh size={16} stroke={1.5} />
                {tx('Neue Einheit erfassen')}
              </Button>
              <a href="#/" className="w-full">
                <Button variant="ghost" className="w-full">
                  {tx('Fertig')}
                </Button>
              </a>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">
              {tx('Dieser Schritt braucht die Eingaben aus Schritt 2.')}
            </p>
            <Button variant="outline" onClick={() => setStep(1)}>
              {tx('Neu starten')}
            </Button>
          </div>
        )
      )}
    </IntentWizardShell>
  );
}
