/**
 * Training Loggen — 3-Schritt-Wizard.
 * Steps: 1) Übung wählen → 2) Sätze erfassen (mehrere TrainingseintraegeEntry) → 3) Zusammenfassung.
 * Reads: uebungen. Writes: trainingseintraege (createTrainingseintraegeEntry).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */
import { useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import { IconBarbell, IconPlus, IconCheck, IconFlame } from '@tabler/icons-react';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
import { useDashboardData } from '@/hooks/useDashboardData';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';
import type { Uebungen } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { tx } from '@/i18n';

const RPE_OPTIONS = LOOKUP_OPTIONS['trainingseintraege']?.['rpe'] ?? [];

interface LoggedSet {
  record_id: string;
  satznummer: number;
  gewicht_kg: number;
  wiederholungen: number;
  rpeKey: string;
  notiz: string;
  datum: string;
}

export default function TrainingLoggenPage() {
  const [searchParams] = useSearchParams();
  const initialStep = parseInt(searchParams.get('step') ?? '1', 10);
  const initialUebungId = searchParams.get('uebungId') ?? null;

  const { uebungen, loading, error, fetchAll } = useDashboardData();

  const [step, setStep] = useState(initialUebungId ? Math.max(initialStep, 2) : initialStep);
  const [selectedUebungId, setSelectedUebungId] = useState<string | null>(initialUebungId);

  // Step 2 form state
  const [datum, setDatum] = useState(format(new Date(), "yyyy-MM-dd'T'HH:mm"));
  const [satznummer, setSatznummer] = useState(1);
  const [gewicht, setGewicht] = useState('');
  const [wiederholungen, setWiederholungen] = useState('');
  const [rpeKey, setRpeKey] = useState('none');
  const [notiz, setNotiz] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [loggedSets, setLoggedSets] = useState<LoggedSet[]>([]);

  // Create new Übung state
  const [showCreateUebung, setShowCreateUebung] = useState(false);
  const [newUebungName, setNewUebungName] = useState('');
  const [newUebungMuskel, setNewUebungMuskel] = useState('none');
  const [creatingUebung, setCreatingUebung] = useState(false);

  const selectedUebung: Uebungen | undefined = uebungen.find(u => u.record_id === selectedUebungId);

  const totalVolumen = loggedSets.reduce((sum, s) => sum + s.gewicht_kg * s.wiederholungen, 0);

  const handleSelectUebung = useCallback((id: string) => {
    setSelectedUebungId(id);
    setLoggedSets([]);
    setSatznummer(1);
    setGewicht('');
    setWiederholungen('');
    setRpeKey('none');
    setNotiz('');
    setSaveError(null);
    setStep(2);
  }, []);

  const handleAddSatz = async () => {
    if (!selectedUebungId || !gewicht || !wiederholungen) return;
    setSaving(true);
    setSaveError(null);
    try {
      const result = await LivingAppsService.createTrainingseintraegeEntry({
        datum,
        uebung: createRecordUrl(APP_IDS.UEBUNGEN, selectedUebungId),
        satznummer,
        gewicht_kg: parseFloat(gewicht),
        wiederholungen: parseInt(wiederholungen, 10),
        rpe: rpeKey !== 'none' ? rpeKey : undefined,
        notiz: notiz.trim() || undefined,
      });
      const newSet: LoggedSet = {
        record_id: result.record_id,
        satznummer,
        gewicht_kg: parseFloat(gewicht),
        wiederholungen: parseInt(wiederholungen, 10),
        rpeKey: rpeKey !== 'none' ? rpeKey : '',
        notiz: notiz.trim(),
        datum,
      };
      setLoggedSets(prev => [...prev, newSet]);
      setSatznummer(prev => prev + 1);
      setGewicht('');
      setWiederholungen('');
      setRpeKey('none');
      setNotiz('');
      setDatum(format(new Date(), "yyyy-MM-dd'T'HH:mm"));
    } catch (e: unknown) {
      setSaveError(e instanceof Error ? e.message : tx('Fehler beim Speichern'));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateUebung = async () => {
    if (!newUebungName.trim()) return;
    setCreatingUebung(true);
    try {
      const created = await LivingAppsService.createUebungenEntry({
        name: newUebungName.trim(),
        muskelgruppe: newUebungMuskel !== 'none' ? newUebungMuskel : undefined,
      });
      await fetchAll();
      setShowCreateUebung(false);
      setNewUebungName('');
      setNewUebungMuskel('none');
      handleSelectUebung(created.record_id);
    } finally {
      setCreatingUebung(false);
    }
  };

  const handleReset = () => {
    setSelectedUebungId(null);
    setLoggedSets([]);
    setSatznummer(1);
    setGewicht('');
    setWiederholungen('');
    setRpeKey('none');
    setNotiz('');
    setSaveError(null);
    setStep(1);
  };

  const muskelOptions = LOOKUP_OPTIONS['uebungen']?.['muskelgruppe'] ?? [];

  return (
    <IntentWizardShell
      title={tx('Training loggen')}
      subtitle={tx('Übung wählen und Sätze erfassen')}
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
      {/* Step 1 — Übung wählen */}
      {step === 1 && (
        <EntitySelectStep
          items={uebungen.map(u => ({
            id: u.record_id,
            title: u.fields.name ?? '',
            subtitle: u.fields.beschreibung ?? undefined,
            status: u.fields.muskelgruppe
              ? { key: u.fields.muskelgruppe.key, label: u.fields.muskelgruppe.label }
              : undefined,
            icon: <IconBarbell size={20} className="text-primary" />,
          }))}
          onSelect={handleSelectUebung}
          createLabel={tx('Neue Übung anlegen')}
          onCreateNew={() => setShowCreateUebung(true)}
          createDialog={showCreateUebung && (
            <div className="rounded-2xl border p-4 space-y-3">
              <p className="text-sm font-medium text-foreground">{tx('Neue Übung')}</p>
              <Input
                value={newUebungName}
                onChange={e => setNewUebungName(e.target.value)}
                placeholder={tx('Übungsname')}
              />
              <Select value={newUebungMuskel} onValueChange={setNewUebungMuskel}>
                <SelectTrigger>
                  <SelectValue placeholder={tx('Muskelgruppe (optional)')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{tx('Keine Angabe')}</SelectItem>
                  {muskelOptions.map(o => (
                    <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => { setShowCreateUebung(false); setNewUebungName(''); setNewUebungMuskel('none'); }}
                >
                  {tx('Abbrechen')}
                </Button>
                <Button
                  disabled={!newUebungName.trim() || creatingUebung}
                  onClick={handleCreateUebung}
                >
                  {creatingUebung ? tx('Wird angelegt…') : tx('Anlegen')}
                </Button>
              </div>
            </div>
          )}
          searchPlaceholder={tx('Übung suchen…')}
          emptyText={tx('Keine Übungen gefunden')}
          emptyIcon={<IconBarbell size={32} className="text-muted-foreground" />}
        />
      )}

      {/* Step 2 — Sätze erfassen */}
      {step === 2 && (
        selectedUebungId && selectedUebung ? (
          <div className="space-y-6">
            {/* Übungs-Header */}
            <div className="flex items-center gap-3 p-4 rounded-2xl bg-secondary">
              <IconBarbell size={24} className="text-primary shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold text-foreground truncate">{selectedUebung.fields.name}</p>
                {selectedUebung.fields.muskelgruppe && (
                  <StatusBadge
                    statusKey={selectedUebung.fields.muskelgruppe.key}
                    label={selectedUebung.fields.muskelgruppe.label}
                  />
                )}
              </div>
              <Button variant="ghost" size="sm" className="ml-auto shrink-0" onClick={() => setStep(1)}>
                {tx('Ändern')}
              </Button>
            </div>

            {/* Live-Volumen */}
            {loggedSets.length > 0 && (
              <div className="rounded-2xl border p-4 bg-card space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <IconFlame size={18} className="text-primary" />
                    <span className="text-sm font-medium text-foreground">
                      {tx('Trainingsvolumen')}
                    </span>
                  </div>
                  <span className="text-lg font-bold text-primary">{totalVolumen.toFixed(1)} {tx('kg')}</span>
                </div>
                <div className="divide-y divide-border">
                  {loggedSets.map(s => {
                    const rpeLabel = RPE_OPTIONS.find(o => o.key === s.rpeKey)?.label ?? s.rpeKey;
                    return (
                      <div key={s.record_id} className="flex items-center gap-3 py-2 text-sm">
                        <span className="w-6 text-center font-mono text-muted-foreground">{s.satznummer}</span>
                        <span className="font-medium text-foreground">
                          {s.gewicht_kg} {tx('kg ×')} {s.wiederholungen}
                        </span>
                        {s.rpeKey && (
                          <span className="text-xs text-muted-foreground ml-auto">{rpeLabel}</span>
                        )}
                        {!s.rpeKey && <span className="ml-auto" />}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Mini-Form neuer Satz */}
            <div className="rounded-2xl border p-4 space-y-4">
              <p className="text-sm font-medium text-foreground">
                {tx('Satz')} {satznummer}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">{tx('Datum & Uhrzeit')}</label>
                  <Input
                    type="datetime-local"
                    value={datum}
                    onChange={e => setDatum(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">{tx('Satznummer')}</label>
                  <Input
                    type="number"
                    min={1}
                    value={satznummer}
                    onChange={e => setSatznummer(parseInt(e.target.value, 10) || 1)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">{tx('Gewicht (kg)')}</label>
                  <Input
                    type="number"
                    min={0}
                    step={0.5}
                    placeholder="0"
                    value={gewicht}
                    onChange={e => setGewicht(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">{tx('Wiederholungen')}</label>
                  <Input
                    type="number"
                    min={1}
                    placeholder="0"
                    value={wiederholungen}
                    onChange={e => setWiederholungen(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">{tx('RPE (optional)')}</label>
                <Select value={rpeKey} onValueChange={setRpeKey}>
                  <SelectTrigger>
                    <SelectValue placeholder={tx('RPE wählen…')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{tx('Keine Angabe')}</SelectItem>
                    {RPE_OPTIONS.map(o => (
                      <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">{tx('Notiz (optional)')}</label>
                <Textarea
                  placeholder={tx('z. B. Griffweite, Ausführungshinweis…')}
                  value={notiz}
                  onChange={e => setNotiz(e.target.value)}
                  rows={2}
                />
              </div>

              {saveError && (
                <p className="text-sm text-destructive">{saveError}</p>
              )}

              <Button
                className="w-full"
                disabled={!gewicht || !wiederholungen || saving}
                onClick={handleAddSatz}
              >
                <IconPlus size={16} className="mr-2" />
                {saving ? tx('Wird gespeichert…') : tx('Satz hinzufügen')}
              </Button>
            </div>

            {/* Abschließen */}
            {loggedSets.length > 0 && (
              <Button
                variant="default"
                className="w-full"
                onClick={() => setStep(3)}
              >
                <IconCheck size={16} className="mr-2" />
                {tx('Training abschließen')}
              </Button>
            )}
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">
              {tx('Dieser Schritt braucht eine ausgewählte Übung.')}
            </p>
            <Button variant="outline" onClick={() => setStep(1)}>{tx('Neu starten')}</Button>
          </div>
        )
      )}

      {/* Step 3 — Zusammenfassung */}
      {step === 3 && (
        loggedSets.length > 0 && selectedUebung ? (
          <div className="space-y-6">
            <div className="rounded-2xl border p-4 space-y-4 bg-card">
              <div className="flex items-center gap-3">
                <IconCheck size={22} className="text-primary shrink-0" />
                <p className="font-semibold text-foreground">{tx('Training abgeschlossen!')}</p>
              </div>

              <div className="flex items-center gap-2">
                <IconBarbell size={18} className="text-muted-foreground" />
                <span className="text-sm font-medium text-foreground">{selectedUebung.fields.name}</span>
                {selectedUebung.fields.muskelgruppe && (
                  <StatusBadge
                    statusKey={selectedUebung.fields.muskelgruppe.key}
                    label={selectedUebung.fields.muskelgruppe.label}
                  />
                )}
              </div>

              <div className="divide-y divide-border">
                {loggedSets.map(s => {
                  const rpeLabel = RPE_OPTIONS.find(o => o.key === s.rpeKey)?.label;
                  return (
                    <div key={s.record_id} className="py-3 flex items-start gap-3">
                      <span className="text-xs font-mono text-muted-foreground w-6 text-center pt-0.5">
                        {s.satznummer}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground">
                          {s.gewicht_kg} {tx('kg ×')} {s.wiederholungen} {tx('Wdh.')}
                        </p>
                        {rpeLabel && (
                          <p className="text-xs text-muted-foreground">{rpeLabel}</p>
                        )}
                        {s.notiz && (
                          <p className="text-xs text-muted-foreground mt-0.5 italic">{s.notiz}</p>
                        )}
                      </div>
                      <span className="text-xs text-muted-foreground shrink-0">
                        {(s.gewicht_kg * s.wiederholungen).toFixed(1)} {tx('kg')}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-border">
                <span className="text-sm font-medium text-foreground">
                  {tx('Gesamtvolumen')}
                </span>
                <span className="text-lg font-bold text-primary">{totalVolumen.toFixed(1)} {tx('kg')}</span>
              </div>

              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{loggedSets.length} {tx('Sätze')}</span>
                <span>{loggedSets[0]?.datum.slice(0, 10)}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Button variant="default" className="w-full" onClick={handleReset}>
                {tx('Weiteres Training loggen')}
              </Button>
              <a href="#/" className="w-full">
                <Button variant="outline" className="w-full">
                  {tx('Zurück zum Dashboard')}
                </Button>
              </a>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">
              {tx('Noch keine Sätze erfasst.')}
            </p>
            <Button variant="outline" onClick={() => setStep(selectedUebungId ? 2 : 1)}>
              {tx('Zurück')}
            </Button>
          </div>
        )
      )}
    </IntentWizardShell>
  );
}
