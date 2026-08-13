/**
 * Training erfassen — 3-Schritt-Wizard.
 * Steps: 1) Datum wählen & Übung auswählen → 2) Sätze erfassen (wiederholbar) → 3) Zusammenfassung.
 * Reads: uebungen. Writes: trainingseintraege (createTrainingseintraegeEntry).
 * Composes: IntentWizardShell, EntitySelectStep.
 */
import { useState, useCallback } from 'react';
import { format } from 'date-fns';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useDashboardData } from '@/hooks/useDashboardData';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import type { Trainingseintraege } from '@/types/app';
import {
  IconBarbell,
  IconPlus,
  IconCheck,
  IconChartBar,
  IconArrowRight,
  IconWeight,
  IconRepeat,
  IconFlame,
} from '@tabler/icons-react';
import { tx } from '@/i18n';

const RPE_OPTIONS = LOOKUP_OPTIONS['trainingseintraege']?.['rpe'] ?? [];

interface SatzState {
  gewicht_kg: string;
  wiederholungen: string;
  rpeKey: string;
  notiz: string;
}

interface ErfassterSatz {
  record_id: string;
  satznummer: number;
  gewicht_kg: number;
  wiederholungen: number;
  rpeKey: string;
  uebungId: string;
  uebungName: string;
  datum: string;
}

function emptySatz(): SatzState {
  return { gewicht_kg: '', wiederholungen: '', rpeKey: 'none', notiz: '' };
}

export default function TrainingErfassenPage() {
  const WIZARD_STEPS = [
  { label: tx('Datum & Übung') },
  { label: tx('Sätze erfassen') },
  { label: tx('Zusammenfassung') },
];

  const { uebungen, fetchAll, loading, error } = useDashboardData();

  // Step management
  const [step, setStep] = useState(1);

  // Step 1 state
  const [datum, setDatum] = useState(() => format(new Date(), "yyyy-MM-dd'T'HH:mm"));
  const [selectedUebungId, setSelectedUebungId] = useState<string | null>(null);
  const [showCreateUebung, setShowCreateUebung] = useState(false);
  const [neueUebungName, setNeueUebungName] = useState('');
  const [neueUebungMuskelgruppe, setNeueUebungMuskelgruppe] = useState('none');

  // Step 2 state
  const [satzForm, setSatzForm] = useState<SatzState>(emptySatz());
  const [satzSaving, setSatzSaving] = useState(false);
  const [satzError, setSatzError] = useState<string | null>(null);
  const [erfassteSaetze, setErfassteSaetze] = useState<ErfassterSatz[]>([]);

  // Create-Übung state
  const [creatingUebung, setCreatingUebung] = useState(false);

  const selectedUebung = uebungen.find(u => u.record_id === selectedUebungId);

  const saetzeForCurrentUebung = erfassteSaetze.filter(s => s.uebungId === selectedUebungId);

  const handleUebungSelect = useCallback((id: string) => {
    setSelectedUebungId(id);
    setSatzForm(emptySatz());
    setSatzError(null);
    setStep(2);
  }, []);

  const handleCreateUebung = async () => {
    if (!neueUebungName.trim()) return;
    setCreatingUebung(true);
    try {
      const created = await LivingAppsService.createUebungenEntry({
        name: neueUebungName.trim(),
        ...(neueUebungMuskelgruppe !== 'none' ? { muskelgruppe: neueUebungMuskelgruppe } : {}),
      });
      await fetchAll();
      setShowCreateUebung(false);
      setNeueUebungName('');
      setNeueUebungMuskelgruppe('none');
      setSelectedUebungId(created.record_id);
      setSatzForm(emptySatz());
      setSatzError(null);
      setStep(2);
    } finally {
      setCreatingUebung(false);
    }
  };

  const handleSatzSpeichern = async () => {
    if (!selectedUebungId || !satzForm.gewicht_kg || !satzForm.wiederholungen) return;
    setSatzSaving(true);
    setSatzError(null);
    try {
      const satznummer = saetzeForCurrentUebung.length + 1;
      const payload = {
        datum,
        uebung: createRecordUrl(APP_IDS.UEBUNGEN, selectedUebungId),
        satznummer,
        gewicht_kg: parseFloat(satzForm.gewicht_kg),
        wiederholungen: parseInt(satzForm.wiederholungen, 10),
        ...(satzForm.rpeKey !== 'none' ? { rpe: satzForm.rpeKey } : {}),
        ...(satzForm.notiz.trim() ? { notiz: satzForm.notiz.trim() } : {}),
      } as Parameters<typeof LivingAppsService.createTrainingseintraegeEntry>[0];
      const result = await LivingAppsService.createTrainingseintraegeEntry(payload);
      setErfassteSaetze(prev => [
        ...prev,
        {
          record_id: result.record_id,
          satznummer,
          gewicht_kg: parseFloat(satzForm.gewicht_kg),
          wiederholungen: parseInt(satzForm.wiederholungen, 10),
          rpeKey: satzForm.rpeKey,
          uebungId: selectedUebungId,
          uebungName: selectedUebung?.fields.name ?? '',
          datum,
        },
      ]);
      setSatzForm(emptySatz());
    } catch (e) {
      setSatzError(tx('Satz konnte nicht gespeichert werden. Bitte erneut versuchen.'));
    } finally {
      setSatzSaving(false);
    }
  };

  const handleUebungAbschliessen = () => {
    setSelectedUebungId(null);
    setSatzForm(emptySatz());
    setSatzError(null);
    setStep(1);
  };

  const handleTrainingBeenden = () => {
    setStep(3);
  };

  const handleNeuesTraining = () => {
    setDatum(format(new Date(), "yyyy-MM-dd'T'HH:mm"));
    setSelectedUebungId(null);
    setSatzForm(emptySatz());
    setSatzError(null);
    setErfassteSaetze([]);
    setStep(1);
  };

  // Summary stats
  const uebungenIds = [...new Set(erfassteSaetze.map(s => s.uebungId))];
  const gesamtSaetze = erfassteSaetze.length;
  const gesamtVolumen = erfassteSaetze.reduce((sum, s) => sum + s.gewicht_kg * s.wiederholungen, 0);

  const muskelgruppeOptions = LOOKUP_OPTIONS['uebungen']?.['muskelgruppe'] ?? [];

  return (
    <IntentWizardShell
      title={tx('Training erfassen')}
      subtitle={tx('Übungen und Sätze Schritt für Schritt festhalten')}
      steps={WIZARD_STEPS}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* Step 1 — Datum & Übung wählen */}
      {step === 1 && (
        <div className="space-y-6">
          <div className="rounded-2xl border bg-card p-4 space-y-3">
            <label className="text-sm font-medium text-foreground">{tx('Datum & Uhrzeit')}</label>
            <Input
              type="datetime-local"
              value={datum}
              onChange={e => setDatum(e.target.value)}
              className="w-full"
            />
          </div>

          {erfassteSaetze.length > 0 && (
            <div className="rounded-2xl border bg-secondary/40 p-4 space-y-2">
              <p className="text-sm font-medium text-foreground">{tx('Bereits erfasste Übungen')}</p>
              {uebungenIds.map(uid => {
                const s = erfassteSaetze.filter(e => e.uebungId === uid);
                return (
                  <div key={uid} className="flex items-center justify-between text-sm text-muted-foreground">
                    <span className="truncate min-w-0">{s[0]?.uebungName}</span>
                    <span className="ml-2 shrink-0">{s.length} {tx('Sätze')}</span>
                  </div>
                );
              })}
              <Button
                variant="outline"
                size="sm"
                className="w-full mt-2"
                onClick={handleTrainingBeenden}
              >
                <IconCheck size={16} className="mr-2" />
                {tx('Training beenden')}
              </Button>
            </div>
          )}

          <EntitySelectStep
            items={uebungen.map(u => ({
              id: u.record_id,
              title: u.fields.name ?? '',
              subtitle: u.fields.muskelgruppe?.label,
              icon: <IconBarbell size={20} className="text-primary" />,
            }))}
            onSelect={handleUebungSelect}
            createLabel={tx('Neue Übung anlegen')}
            onCreateNew={() => setShowCreateUebung(true)}
            searchPlaceholder={tx('Übung suchen …')}
            createDialog={showCreateUebung && (
              <div className="rounded-2xl border bg-card p-4 space-y-3">
                <p className="text-sm font-medium text-foreground">{tx('Neue Übung anlegen')}</p>
                <Input
                  value={neueUebungName}
                  onChange={e => setNeueUebungName(e.target.value)}
                  placeholder={tx('Name der Übung')}
                />
                <Select
                  value={neueUebungMuskelgruppe}
                  onValueChange={setNeueUebungMuskelgruppe}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={tx('Muskelgruppe (optional)')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{tx('Keine Angabe')}</SelectItem>
                    {muskelgruppeOptions.map(opt => (
                      <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="flex gap-2">
                  <Button
                    disabled={!neueUebungName.trim() || creatingUebung}
                    onClick={handleCreateUebung}
                    className="flex-1"
                  >
                    {tx('Anlegen')}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => { setShowCreateUebung(false); setNeueUebungName(''); setNeueUebungMuskelgruppe('none'); }}
                  >
                    {tx('Abbrechen')}
                  </Button>
                </div>
              </div>
            )}
          />
        </div>
      )}

      {/* Step 2 — Sätze erfassen */}
      {step === 2 && (
        selectedUebungId ? (
          <div className="space-y-6">
            {/* Übungs-Header */}
            <div className="rounded-2xl border bg-card p-4 flex items-center gap-3">
              <div className="rounded-xl bg-primary/10 p-2">
                <IconBarbell size={22} className="text-primary" />
              </div>
              <div className="min-w-0">
                <p className="font-semibold truncate">{selectedUebung?.fields.name}</p>
                {selectedUebung?.fields.muskelgruppe?.label && (
                  <p className="text-xs text-muted-foreground">{selectedUebung.fields.muskelgruppe.label}</p>
                )}
              </div>
              <div className="ml-auto shrink-0 text-right">
                <p className="text-2xl font-bold text-primary">{saetzeForCurrentUebung.length}</p>
                <p className="text-xs text-muted-foreground">{tx('Sätze')}</p>
              </div>
            </div>

            {/* Bisherige Sätze */}
            {saetzeForCurrentUebung.length > 0 && (
              <div className="rounded-2xl border overflow-hidden">
                <div className="bg-secondary/40 px-4 py-2 text-xs font-medium text-muted-foreground grid grid-cols-4 gap-2">
                  <span>{tx('Satz')}</span>
                  <span>{tx('Gewicht')}</span>
                  <span>{tx('Wdh.')}</span>
                  <span>{tx('RPE')}</span>
                </div>
                {saetzeForCurrentUebung.map(s => (
                  <div key={s.record_id} className="px-4 py-3 grid grid-cols-4 gap-2 text-sm border-t first:border-0">
                    <span className="font-medium">#{s.satznummer}</span>
                    <span>{s.gewicht_kg} {tx('kg')}</span>
                    <span>{s.wiederholungen}x</span>
                    <span className="text-muted-foreground">
                      {s.rpeKey !== 'none' ? RPE_OPTIONS.find(r => r.key === s.rpeKey)?.label ?? s.rpeKey : '–'}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Neuer Satz Formular */}
            <div className="rounded-2xl border bg-card p-4 space-y-4">
              <p className="text-sm font-medium text-foreground">
                {tx('Satz')} {saetzeForCurrentUebung.length + 1} {tx('erfassen')}
              </p>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground flex items-center gap-1">
                    <IconWeight size={12} />
                    {tx('Gewicht (kg)')}
                  </label>
                  <Input
                    type="number"
                    step="0.5"
                    min="0"
                    value={satzForm.gewicht_kg}
                    onChange={e => setSatzForm(prev => ({ ...prev, gewicht_kg: e.target.value }))}
                    placeholder="60"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground flex items-center gap-1">
                    <IconRepeat size={12} />
                    {tx('Wiederholungen')}
                  </label>
                  <Input
                    type="number"
                    min="1"
                    value={satzForm.wiederholungen}
                    onChange={e => setSatzForm(prev => ({ ...prev, wiederholungen: e.target.value }))}
                    placeholder="10"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-muted-foreground flex items-center gap-1">
                  <IconFlame size={12} />
                  {tx('RPE (Anstrengung)')}
                </label>
                <Select
                  value={satzForm.rpeKey}
                  onValueChange={v => setSatzForm(prev => ({ ...prev, rpeKey: v }))}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={tx('RPE optional')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{tx('Nicht angeben')}</SelectItem>
                    {RPE_OPTIONS.map(opt => (
                      <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">{tx('Notiz (optional)')}</label>
                <Textarea
                  value={satzForm.notiz}
                  onChange={e => setSatzForm(prev => ({ ...prev, notiz: e.target.value }))}
                  placeholder={tx('z. B. Technik-Hinweis …')}
                  rows={2}
                  className="resize-none"
                />
              </div>

              {satzError && (
                <p className="text-sm text-destructive">{satzError}</p>
              )}

              <Button
                className="w-full"
                disabled={!satzForm.gewicht_kg || !satzForm.wiederholungen || satzSaving}
                onClick={handleSatzSpeichern}
              >
                <IconPlus size={16} className="mr-2" />
                {satzSaving ? tx('Speichern …') : tx('Satz speichern')}
              </Button>
            </div>

            {/* Aktions-Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Button
                variant="outline"
                onClick={handleUebungAbschliessen}
                disabled={satzSaving}
              >
                <IconArrowRight size={16} className="mr-2" />
                {tx('Nächste Übung')}
              </Button>
              <Button
                variant="default"
                onClick={handleTrainingBeenden}
                disabled={erfassteSaetze.length === 0 || satzSaving}
              >
                <IconCheck size={16} className="mr-2" />
                {tx('Training beenden')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">{tx('Dieser Schritt braucht eine Übungsauswahl aus Schritt 1.')}</p>
            <Button variant="outline" onClick={() => setStep(1)}>{tx('Neu starten')}</Button>
          </div>
        )
      )}

      {/* Step 3 — Zusammenfassung */}
      {step === 3 && (
        <div className="space-y-6">
          <div className="rounded-2xl border bg-card p-4 space-y-4">
            <div className="flex items-center gap-2">
              <IconChartBar size={20} className="text-primary" />
              <h3 className="font-semibold text-foreground">{tx('Training abgeschlossen')}</h3>
            </div>
            <div className="text-sm text-muted-foreground">
              {datum && (
                <p>{tx('Datum')}: <span className="text-foreground font-medium">{datum.replace('T', ' ')}</span></p>
              )}
            </div>

            {/* Stats */}
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-secondary/50 p-3 text-center">
                <p className="text-2xl font-bold text-primary">{uebungenIds.length}</p>
                <p className="text-xs text-muted-foreground">{tx('Übungen')}</p>
              </div>
              <div className="rounded-xl bg-secondary/50 p-3 text-center">
                <p className="text-2xl font-bold text-primary">{gesamtSaetze}</p>
                <p className="text-xs text-muted-foreground">{tx('Sätze')}</p>
              </div>
              <div className="rounded-xl bg-secondary/50 p-3 text-center">
                <p className="text-2xl font-bold text-primary">{gesamtVolumen.toLocaleString('de-DE')}</p>
                <p className="text-xs text-muted-foreground">{tx('kg Volumen')}</p>
              </div>
            </div>
          </div>

          {/* Übungen-Breakdown */}
          {uebungenIds.length > 0 && (
            <div className="space-y-3">
              {uebungenIds.map(uid => {
                const saetze = erfassteSaetze.filter(s => s.uebungId === uid);
                const volumen = saetze.reduce((sum, s) => sum + s.gewicht_kg * s.wiederholungen, 0);
                return (
                  <div key={uid} className="rounded-2xl border bg-card overflow-hidden">
                    <div className="px-4 py-3 bg-secondary/30 flex items-center justify-between">
                      <div className="flex items-center gap-2 min-w-0">
                        <IconBarbell size={16} className="text-primary shrink-0" />
                        <span className="font-medium text-sm truncate">{saetze[0]?.uebungName}</span>
                      </div>
                      <span className="text-xs text-muted-foreground shrink-0 ml-2">{saetze.length} {tx('Sätze')} · {volumen.toLocaleString('de-DE')} {tx('kg')}</span>
                    </div>
                    {saetze.map(s => (
                      <div key={s.record_id} className="px-4 py-2 grid grid-cols-4 gap-2 text-sm border-t text-muted-foreground">
                        <span className="text-foreground font-medium">#{s.satznummer}</span>
                        <span>{s.gewicht_kg} {tx('kg')}</span>
                        <span>{s.wiederholungen}x</span>
                        <span className="truncate">
                          {s.rpeKey !== 'none' ? RPE_OPTIONS.find(r => r.key === s.rpeKey)?.label ?? s.rpeKey : '–'}
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}

          {erfassteSaetze.length === 0 && (
            <div className="rounded-2xl border bg-secondary/30 p-6 text-center">
              <p className="text-sm text-muted-foreground">{tx('Keine Sätze erfasst.')}</p>
            </div>
          )}

          {/* Navigation */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Button variant="default" onClick={handleNeuesTraining}>
              <IconPlus size={16} className="mr-2" />
              {tx('Neues Training')}
            </Button>
            <Button variant="outline" asChild>
              <a href="#/">{tx('Zurück zum Dashboard')}</a>
            </Button>
          </div>
        </div>
      )}
    </IntentWizardShell>
  );
}
