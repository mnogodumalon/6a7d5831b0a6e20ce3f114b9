/**
 * Neue Übung anlegen — 3-Schritt-Wizard.
 * Steps: 1) Übung definieren (Name, Muskelgruppe, Beschreibung) →
 *         2) Ersten Satz loggen (Trainingseintraege mit Rückbezug auf neue Übung, mehrfach möglich) →
 *         3) Abschluss (Zusammenfassung, Navigation).
 * Reads: keine (keine bestehenden Entities nötig).
 * Writes: uebungen (createUebungenEntry), trainingseintraege (createTrainingseintraegeEntry).
 * Composes: IntentWizardShell.
 */

import { useState } from 'react';
import { format } from 'date-fns';
import { IconDumbbell, IconPlus, IconCheck, IconChevronRight, IconArrowRight } from '@tabler/icons-react';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { useDashboardData } from '@/hooks/useDashboardData';
import { tx } from '@/i18n';

const MUSKELGRUPPEN = LOOKUP_OPTIONS['uebungen']?.['muskelgruppe'] ?? [];
const RPE_OPTIONS = LOOKUP_OPTIONS['trainingseintraege']?.['rpe'] ?? [];

export default function NeueUebungPage() {
  const { loading, error, fetchAll } = useDashboardData();

  const [step, setStep] = useState(1);

  // Step 1 state
  const [name, setName] = useState('');
  const [muskelgruppe, setMuskelgruppe] = useState('');
  const [beschreibung, setBeschreibung] = useState('');
  const [step1Saving, setStep1Saving] = useState(false);
  const [step1Error, setStep1Error] = useState<string | null>(null);

  // Created Übung
  const [neueUebungId, setNeueUebungId] = useState<string | null>(null);
  const [neueUebungName, setNeueUebungName] = useState('');
  const [neueUebungMuskelgruppe, setNeueUebungMuskelgruppe] = useState('');

  // Step 2 state — current Satz form
  const [datum, setDatum] = useState(format(new Date(), "yyyy-MM-dd'T'HH:mm"));
  const [gewicht, setGewicht] = useState('');
  const [wiederholungen, setWiederholungen] = useState('');
  const [rpeKey, setRpeKey] = useState('none');
  const [notiz, setNotiz] = useState('');
  const [satznummer, setSatznummer] = useState(1);
  const [saetzeGeloggt, setSaetzeGeloggt] = useState(0);
  const [step2Saving, setStep2Saving] = useState(false);
  const [step2Error, setStep2Error] = useState<string | null>(null);
  const [satzErfolg, setSatzErfolg] = useState(false);

  const handleStep1Submit = async () => {
    if (!name.trim() || !muskelgruppe) return;
    setStep1Saving(true);
    setStep1Error(null);
    try {
      const created = await LivingAppsService.createUebungenEntry({
        name: name.trim(),
        muskelgruppe,
        beschreibung: beschreibung.trim() || undefined,
      });
      await fetchAll();
      setNeueUebungId(created.record_id);
      setNeueUebungName(name.trim());
      setNeueUebungMuskelgruppe(muskelgruppe);
      setStep(2);
    } catch (e) {
      setStep1Error(tx('Fehler beim Anlegen der Übung. Bitte erneut versuchen.'));
    } finally {
      setStep1Saving(false);
    }
  };

  const handleSatzLoggen = async () => {
    if (!neueUebungId || !datum || !gewicht || !wiederholungen) return;
    setStep2Saving(true);
    setStep2Error(null);
    setSatzErfolg(false);
    try {
      await LivingAppsService.createTrainingseintraegeEntry({
        datum,
        uebung: createRecordUrl(APP_IDS.UEBUNGEN, neueUebungId),
        satznummer,
        gewicht_kg: parseFloat(gewicht),
        wiederholungen: parseInt(wiederholungen, 10),
        ...(rpeKey !== 'none' ? { rpe: rpeKey } : {}),
        ...(notiz.trim() ? { notiz: notiz.trim() } : {}),
      });
      await fetchAll();
      setSaetzeGeloggt(prev => prev + 1);
      setSatznummer(prev => prev + 1);
      setGewicht('');
      setWiederholungen('');
      setRpeKey('none');
      setNotiz('');
      setSatzErfolg(true);
      setTimeout(() => setSatzErfolg(false), 2000);
    } catch (e) {
      setStep2Error(tx('Fehler beim Loggen des Satzes. Bitte erneut versuchen.'));
    } finally {
      setStep2Saving(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setName('');
    setMuskelgruppe('');
    setBeschreibung('');
    setNeueUebungId(null);
    setNeueUebungName('');
    setNeueUebungMuskelgruppe('');
    setDatum(format(new Date(), "yyyy-MM-dd'T'HH:mm"));
    setGewicht('');
    setWiederholungen('');
    setRpeKey('none');
    setNotiz('');
    setSatznummer(1);
    setSaetzeGeloggt(0);
    setStep1Error(null);
    setStep2Error(null);
  };

  const muskelgruppeLabel = MUSKELGRUPPEN.find(m => m.key === neueUebungMuskelgruppe)?.label ?? neueUebungMuskelgruppe;

  return (
    <IntentWizardShell
      title={tx('Neue Übung anlegen')}
      subtitle={tx('Übung definieren und ersten Satz direkt loggen')}
      steps={[
        { label: tx('Übung') },
        { label: tx('Satz loggen') },
        { label: tx('Abschluss') },
      ]}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* ── Step 1: Übung definieren ─────────────────────────────────── */}
      {step === 1 && (
        <div className="space-y-6 max-w-lg mx-auto">
          <div className="flex items-center gap-3 mb-2">
            <div className="rounded-xl bg-primary/10 p-2">
              <IconDumbbell size={22} className="text-primary" stroke={1.5} />
            </div>
            <div>
              <h2 className="font-semibold text-foreground">{tx('Übung definieren')}</h2>
              <p className="text-sm text-muted-foreground">{tx('Gib deiner Übung einen Namen und wähle die Muskelgruppe.')}</p>
            </div>
          </div>

          <div className="rounded-2xl border bg-card p-5 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="uebung-name">{tx('Name der Übung')} <span className="text-destructive">*</span></Label>
              <Input
                id="uebung-name"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder={tx('z. B. Bankdrücken, Kniebeugen …')}
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="muskelgruppe">{tx('Muskelgruppe')} <span className="text-destructive">*</span></Label>
              <Select value={muskelgruppe} onValueChange={setMuskelgruppe}>
                <SelectTrigger id="muskelgruppe">
                  <SelectValue placeholder={tx('Muskelgruppe wählen …')} />
                </SelectTrigger>
                <SelectContent>
                  {MUSKELGRUPPEN.map(opt => (
                    <SelectItem key={opt.key} value={opt.key}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="beschreibung">{tx('Beschreibung')} <span className="text-muted-foreground text-xs">({tx('optional')})</span></Label>
              <Textarea
                id="beschreibung"
                value={beschreibung}
                onChange={e => setBeschreibung(e.target.value)}
                placeholder={tx('Ausführungshinweise, Variationen …')}
                rows={3}
              />
            </div>

            {step1Error && (
              <p className="text-sm text-destructive">{step1Error}</p>
            )}

            <Button
              className="w-full"
              disabled={!name.trim() || !muskelgruppe || step1Saving}
              onClick={handleStep1Submit}
            >
              {step1Saving ? tx('Wird angelegt …') : (
                <span className="flex items-center gap-2">
                  {tx('Übung anlegen')} <IconChevronRight size={16} stroke={2} />
                </span>
              )}
            </Button>
          </div>
        </div>
      )}

      {/* ── Step 2: Ersten Satz loggen ───────────────────────────────── */}
      {step === 2 && (
        <div className="space-y-6 max-w-lg mx-auto">
          {neueUebungId ? (
            <>
              {/* Kontext-Header */}
              <div className="rounded-2xl border bg-card p-4 flex items-center gap-3">
                <div className="rounded-xl bg-primary/10 p-2 shrink-0">
                  <IconDumbbell size={20} className="text-primary" stroke={1.5} />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-foreground truncate">{neueUebungName}</p>
                  <p className="text-sm text-muted-foreground">{muskelgruppeLabel}</p>
                </div>
                {saetzeGeloggt > 0 && (
                  <div className="ml-auto shrink-0 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                    {saetzeGeloggt === 1 ? tx('1 Satz geloggt') : `${saetzeGeloggt} ${tx('Sätze geloggt')}`}
                  </div>
                )}
              </div>

              {/* Satz-Form */}
              <div className="rounded-2xl border bg-card p-5 space-y-4">
                <div className="flex items-center gap-2 mb-1">
                  <span className="rounded-full bg-primary text-primary-foreground w-6 h-6 flex items-center justify-center text-xs font-bold shrink-0">
                    {satznummer}
                  </span>
                  <span className="font-medium text-foreground">{tx('Satz')} {satznummer}</span>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="datum">{tx('Datum & Uhrzeit')} <span className="text-destructive">*</span></Label>
                  <Input
                    id="datum"
                    type="datetime-local"
                    value={datum}
                    onChange={e => setDatum(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="gewicht">{tx('Gewicht (kg)')} <span className="text-destructive">*</span></Label>
                    <Input
                      id="gewicht"
                      type="number"
                      min="0"
                      step="0.5"
                      value={gewicht}
                      onChange={e => setGewicht(e.target.value)}
                      placeholder="60"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="wiederholungen">{tx('Wiederholungen')} <span className="text-destructive">*</span></Label>
                    <Input
                      id="wiederholungen"
                      type="number"
                      min="1"
                      step="1"
                      value={wiederholungen}
                      onChange={e => setWiederholungen(e.target.value)}
                      placeholder="10"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="rpe">{tx('RPE')} <span className="text-muted-foreground text-xs">({tx('optional')})</span></Label>
                  <Select value={rpeKey} onValueChange={setRpeKey}>
                    <SelectTrigger id="rpe">
                      <SelectValue placeholder={tx('Anstrengung wählen …')} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{tx('Keine Angabe')}</SelectItem>
                      {RPE_OPTIONS.map(opt => (
                        <SelectItem key={opt.key} value={opt.key}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="notiz">{tx('Notiz')} <span className="text-muted-foreground text-xs">({tx('optional')})</span></Label>
                  <Textarea
                    id="notiz"
                    value={notiz}
                    onChange={e => setNotiz(e.target.value)}
                    placeholder={tx('Anmerkungen zum Satz …')}
                    rows={2}
                  />
                </div>

                {step2Error && (
                  <p className="text-sm text-destructive">{step2Error}</p>
                )}

                {satzErfolg && (
                  <div className="flex items-center gap-2 text-sm text-green-600 font-medium">
                    <IconCheck size={16} stroke={2} />
                    {tx('Satz erfolgreich geloggt!')}
                  </div>
                )}

                <Button
                  className="w-full"
                  disabled={!datum || !gewicht || !wiederholungen || step2Saving}
                  onClick={handleSatzLoggen}
                >
                  {step2Saving ? tx('Wird gespeichert …') : (
                    <span className="flex items-center gap-2">
                      <IconPlus size={16} stroke={2} />
                      {tx('Satz hinzufügen')}
                    </span>
                  )}
                </Button>
              </div>

              {/* Navigation */}
              <div className="flex flex-col gap-2">
                <Button variant="outline" className="w-full" onClick={() => setStep(3)}>
                  <span className="flex items-center gap-2">
                    {saetzeGeloggt > 0 ? tx('Fertig – zum Abschluss') : tx('Überspringen')}
                    <IconArrowRight size={16} stroke={2} />
                  </span>
                </Button>
              </div>
            </>
          ) : (
            <div className="text-center py-12 space-y-3">
              <p className="text-sm text-muted-foreground">{tx('Dieser Schritt braucht eine angelegte Übung aus Schritt 1.')}</p>
              <Button variant="outline" onClick={() => setStep(1)}>{tx('Neu starten')}</Button>
            </div>
          )}
        </div>
      )}

      {/* ── Step 3: Abschluss ───────────────────────────────────────── */}
      {step === 3 && (
        <div className="space-y-6 max-w-lg mx-auto">
          {neueUebungId ? (
            <>
              <div className="rounded-2xl border bg-card p-6 space-y-4 text-center">
                <div className="flex justify-center">
                  <div className="rounded-full bg-primary/10 p-4">
                    <IconCheck size={32} className="text-primary" stroke={2} />
                  </div>
                </div>
                <h2 className="text-lg font-semibold text-foreground">{tx('Übung angelegt!')}</h2>

                <div className="rounded-xl bg-secondary p-4 space-y-2 text-left">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">{tx('Übung')}</span>
                    <span className="font-medium text-foreground">{neueUebungName}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">{tx('Muskelgruppe')}</span>
                    <span className="font-medium text-foreground">{muskelgruppeLabel}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">{tx('Geloggte Sätze')}</span>
                    <span className="font-medium text-foreground">
                      {saetzeGeloggt === 0
                        ? tx('Keine (übersprungen)')
                        : saetzeGeloggt === 1
                          ? tx('1 Satz')
                          : `${saetzeGeloggt} ${tx('Sätze')}`}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <Button className="w-full" onClick={handleReset}>
                  {tx('Weitere Übung anlegen')}
                </Button>
                <Button variant="outline" className="w-full" asChild>
                  <a href="#/">{tx('Zurück zum Dashboard')}</a>
                </Button>
              </div>
            </>
          ) : (
            <div className="text-center py-12 space-y-3">
              <p className="text-sm text-muted-foreground">{tx('Dieser Schritt braucht die Auswahl aus Schritt 1.')}</p>
              <Button variant="outline" onClick={() => setStep(1)}>{tx('Neu starten')}</Button>
            </div>
          )}
        </div>
      )}
    </IntentWizardShell>
  );
}
