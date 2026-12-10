import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { LucideAngularModule, Plus, Trash2 } from 'lucide-angular';
import { switchMap } from 'rxjs';
import { LoaderComponent } from '../../components/loader.component';
import { ConfirmService } from '../../services/confirm.service';
import {
  Energy, ENERGY_LABELS, EnergyService, EnergySettings, EnergyTariff, formatDay, formatEur, MONTH_NAMES,
} from '../../services/energy.service';
import { PageHeaderComponent } from '../../ui/page-header.component';
import { SheetComponent } from '../../ui/sheet.component';
import { ToastService } from '../../ui/toast.service';

type Form = {
  annualKwh: number | null; monthlyInstallment: number | null; contractStartMonth: number; profile: number[];
  shared: boolean; sharedInstallment: number | null; trackingStart: string;
};
type TariffForm = { validFrom: string; priceKwh: number | null; priceKwhOffpeak: number | null; subscriptionMonth: number | null };

@Component({
  selector: 'app-energy-settings',
  standalone: true,
  imports: [FormsModule, LucideAngularModule, LoaderComponent, PageHeaderComponent, SheetComponent],
  template: `
    <app-page-header title="Réglages" [subtitle]="labels[energy()]" [back]="['/foyer/energie']"></app-page-header>

    <main class="page space-y-4 pt-2">
      <div class="segmented">
        @for (e of energies; track e) {
          <button class="segment" [class.segment-on]="energy() === e" (click)="pickEnergy(e)">{{ labels[e] }}</button>
        }
      </div>

      @if (form && settings; as s) {
        <section>
          <h2 class="section-title !mt-2">Estimation</h2>
          <div class="card space-y-3.5">
            <label class="block"><span class="label">Consommation annuelle estimée (kWh)</span>
              <input class="field" type="number" inputmode="decimal" min="0" [(ngModel)]="form.annualKwh" placeholder="Sur l’échéancier ou la facture">
            </label>
            @if (s.lastYearKwh !== null && form.annualKwh !== s.lastYearKwh) {
              <button class="btn btn-soft !min-h-11 !text-sm" (click)="form.annualKwh = s.lastYearKwh">
                Reprendre les 12 derniers mois : {{ s.lastYearKwh.toLocaleString('fr-FR') }} kWh
              </button>
            }
            <label class="flex min-h-11 items-center gap-3 px-1">
              <input type="checkbox" class="size-5 accent-indigo-600" [(ngModel)]="form.shared">
              <span class="text-sm font-medium text-slate-700">Une seule mensualité pour le gaz et l’électricité</span>
            </label>
            <div class="grid grid-cols-2 gap-2.5">
              @if (form.shared) {
                <label class="block"><span class="label">Mensualité commune (€)</span>
                  <input class="field" type="number" inputmode="decimal" step="0.01" min="0" [(ngModel)]="form.sharedInstallment" placeholder="—">
                </label>
              } @else {
                <label class="block"><span class="label">Mensualité (€)</span>
                  <input class="field" type="number" inputmode="decimal" step="0.01" min="0" [(ngModel)]="form.monthlyInstallment" placeholder="—">
                </label>
              }
              <label class="block"><span class="label">Début du contrat</span>
                <select class="field" [(ngModel)]="form.contractStartMonth">
                  @for (name of months; track $index) {
                    <option [ngValue]="$index + 1">{{ name }}</option>
                  }
                </select>
              </label>
            </div>
            <label class="block"><span class="label">Suivi à partir du (gaz et électricité)</span>
              <input class="field" type="date" [(ngModel)]="form.trackingStart">
            </label>
            <p class="text-sm leading-snug text-slate-500">Par exemple le jour de l’emménagement : les jours d’avant ne comptent ni dans le réel ni dans l’estimation. Laissez vide pour tout compter.</p>
          </div>
        </section>

        <section>
          <h2 class="section-title !mt-2">Profil saisonnier</h2>
          <div class="card space-y-3">
            <p class="text-sm leading-snug text-slate-600">Part de la consommation annuelle prévue pour chaque mois, en %.</p>
            <div class="flex h-28 items-end gap-1" aria-hidden="true">
              @for (i of order(); track i) {
                <span class="flex-1 rounded-t-md" [class]="i === thisMonthIndex ? 'bg-indigo-600' : 'bg-indigo-300'"
                      [style.height.%]="barHeight(i)"></span>
              }
            </div>
            <div class="grid grid-cols-4 gap-2">
              @for (i of order(); track i) {
                <label class="block">
                  <span class="mb-1 block px-1 text-xs font-medium text-slate-500">{{ months[i].slice(0, 4) }}{{ months[i].length > 4 ? '.' : '' }}</span>
                  <input class="field !min-h-11 !px-2 text-center" type="number" inputmode="decimal" min="0" max="100" step="0.5"
                         [(ngModel)]="form.profile[i]" [attr.aria-label]="'Part de ' + months[i]">
                </label>
              }
            </div>
            <div class="flex items-center justify-between text-sm">
              <span class="text-slate-500">Total</span>
              <span class="font-bold" [class]="isHundred() ? 'text-emerald-700' : 'text-amber-700'">{{ total() }} %</span>
            </div>
            @if (!isHundred()) {
              <p class="text-xs text-slate-500">Les parts seront ramenées à 100 % dans les calculs.</p>
            }
            <div class="flex gap-2">
              <button class="btn btn-soft !min-h-11 !text-sm" (click)="useProfile(s.defaultProfile)">Profil type {{ energy() === 'gas' ? 'gaz' : 'élec' }}</button>
              @if (s.lastYearProfile; as last) {
                <button class="btn btn-plain !min-h-11 !text-sm" (click)="useProfile(last)">Comme l’an passé</button>
              }
            </div>
          </div>
        </section>

        <button class="btn btn-primary" [disabled]="saving" (click)="save()">Enregistrer</button>

        <section>
          <h2 class="section-title">Tarifs</h2>
          <div class="list">
            @for (t of s.tariffs; track t.id; let first = $first) {
              <div class="flex items-center">
                <div class="row min-w-0 flex-1">
                  <span class="min-w-0 flex-1">
                    <span class="block font-semibold" [class.text-slate-500]="!isCurrent(t, s.tariffs)">
                      {{ price(t.priceKwh) }}{{ t.priceKwhOffpeak !== null ? ' · HC ' + price(t.priceKwhOffpeak) : '' }} · {{ eur(t.subscriptionMonth) }}/mois
                    </span>
                    <span class="block text-sm text-slate-500">Depuis le {{ day(t.validFrom) }}</span>
                  </span>
                  @if (isCurrent(t, s.tariffs)) {
                    <span class="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">En cours</span>
                  }
                </div>
                <button class="icon-btn mr-1" (click)="removeTariff(t)" aria-label="Supprimer ce tarif">
                  <lucide-icon [name]="TrashIcon" class="size-4"></lucide-icon>
                </button>
              </div>
            }
            <button class="row justify-center font-semibold text-indigo-600" (click)="newTariff()">
              <lucide-icon [name]="PlusIcon" class="size-5"></lucide-icon>Nouveau tarif à partir du…
            </button>
          </div>
          <p class="mt-2 px-2 text-sm leading-snug text-slate-500">Chaque jour est chiffré avec le tarif valable ce jour-là : un changement de prix ne modifie pas le passé.</p>
        </section>

        <p class="px-2 text-sm leading-snug text-slate-500">Les relevés sont récupérés chaque matin par le serveur. Les identifiants GRDF et Enedis y restent : ils ne passent jamais par l’app.</p>
      } @else {
        <app-loader></app-loader>
      }
    </main>

    <app-sheet [open]="!!tariff" title="Nouveau tarif" (closed)="tariff = null">
      @if (tariff) {
        <label class="block"><span class="label">Valable à partir du</span>
          <input class="field" type="date" [(ngModel)]="tariff.validFrom">
        </label>
        <label class="block"><span class="label">Prix du kWh TTC (€){{ energy() === 'elec' ? ' — heures pleines si HP/HC' : '' }}</span>
          <input class="field" type="number" inputmode="decimal" step="0.0001" min="0" [(ngModel)]="tariff.priceKwh" placeholder="0,1788">
        </label>
        @if (energy() === 'elec') {
          <label class="block"><span class="label">Prix du kWh heures creuses (€, si HP/HC)</span>
            <input class="field" type="number" inputmode="decimal" step="0.0001" min="0" [(ngModel)]="tariff.priceKwhOffpeak" placeholder="—">
          </label>
        }
        <label class="block"><span class="label">Abonnement TTC (€ par mois)</span>
          <input class="field" type="number" inputmode="decimal" step="0.01" min="0" [(ngModel)]="tariff.subscriptionMonth" placeholder="10">
        </label>
        <button class="btn btn-primary" [disabled]="!tariff.validFrom || tariff.priceKwh === null || tariff.subscriptionMonth === null" (click)="saveTariff()">Ajouter</button>
      }
    </app-sheet>
  `,
})
export class EnergySettingsComponent {
  private service = inject(EnergyService);
  private confirm = inject(ConfirmService);
  private toast = inject(ToastService);
  private router = inject(Router);

  readonly PlusIcon = Plus;
  readonly TrashIcon = Trash2;
  readonly energies: Energy[] = ['gas', 'elec'];
  readonly labels = ENERGY_LABELS;
  readonly months = MONTH_NAMES;
  readonly thisMonthIndex = new Date().getMonth();

  energy = signal<Energy>(inject(ActivatedRoute).snapshot.queryParamMap.get('energie') === 'elec' ? 'elec' : 'gas');
  settings: EnergySettings | null = null;
  form: Form | null = null;
  tariff: TariffForm | null = null;
  saving = false;
  private reload = false;

  constructor() {
    toObservable(this.energy).pipe(
      switchMap(energy => this.service.settings(energy)),
      takeUntilDestroyed(inject(DestroyRef)),
    ).subscribe(s => {
      if (!s || s.energy !== this.energy()) return;
      this.settings = s;
      // Après un ajout de tarif, le formulaire en cours de saisie n'est pas écrasé ; après l'enregistrement, si.
      if (!this.form || this.reload) {
        this.reload = false;
        this.form = {
          annualKwh: s.annualKwh || null,
          monthlyInstallment: s.monthlyInstallment,
          contractStartMonth: s.contractStartMonth,
          profile: [...s.profile],
          shared: s.sharedInstallment !== null,
          sharedInstallment: s.sharedInstallment,
          trackingStart: s.trackingStart ?? '',
        };
      }
    });
  }

  pickEnergy(energy: Energy) {
    if (energy === this.energy()) return;
    this.settings = null;
    this.form = null;
    this.energy.set(energy);
    this.router.navigate([], { queryParams: { energie: energy }, replaceUrl: true });
  }

  // Les mois dans l'ordre de l'année de contrat.
  order() {
    const start = (this.form?.contractStartMonth ?? 1) - 1;
    return Array.from({ length: 12 }, (_, i) => (start + i) % 12);
  }

  total() {
    return Math.round((this.form?.profile ?? []).reduce((s, v) => s + (Number(v) || 0), 0) * 10) / 10;
  }

  isHundred() {
    return Math.abs(this.total() - 100) < 0.05;
  }

  barHeight(i: number) {
    const max = Math.max(1, ...this.form!.profile.map(v => Number(v) || 0));
    return Math.max(2, ((Number(this.form!.profile[i]) || 0) / max) * 100);
  }

  useProfile(profile: number[]) {
    this.form!.profile = [...profile];
  }

  async save() {
    const f = this.form!;
    if (!f.annualKwh || f.annualKwh <= 0) {
      this.toast.show('Indiquez la consommation annuelle estimée');
      return;
    }
    if (this.total() <= 0) {
      this.toast.show('Le profil saisonnier est vide');
      return;
    }
    const amount = (v: number | null) => (v === null || (v as unknown) === '' ? null : Number(v));
    if (f.shared && amount(f.sharedInstallment) === null) {
      this.toast.show('Indiquez la mensualité commune');
      return;
    }
    this.saving = true;
    this.reload = true;
    const ok = await this.toast.run(async () => {
      await this.service.saveSettings({
        energy: this.energy(),
        annualKwh: Number(f.annualKwh),
        monthlyInstallment: f.shared ? null : amount(f.monthlyInstallment),
        contractStartMonth: f.contractStartMonth,
        profile: f.profile.map(v => Number(v) || 0),
      });
      await this.service.saveSharedInstallment(f.shared ? amount(f.sharedInstallment) : null);
      await this.service.saveTrackingStart(f.trackingStart || null);
    }, 'Réglages enregistrés');
    if (!ok) this.reload = false;
    this.saving = false;
  }

  newTariff() {
    const latest = this.settings?.tariffs[0];
    this.tariff = {
      validFrom: new Date().toLocaleDateString('sv-SE'),
      priceKwh: null,
      priceKwhOffpeak: null,
      subscriptionMonth: latest?.subscriptionMonth ?? null,
    };
  }

  async saveTariff() {
    const t = this.tariff!;
    const ok = await this.toast.run(() => this.service.addTariff(this.energy(), {
      validFrom: t.validFrom,
      priceKwh: Number(t.priceKwh),
      priceKwhOffpeak: t.priceKwhOffpeak === null || (t.priceKwhOffpeak as unknown) === '' ? null : Number(t.priceKwhOffpeak),
      subscriptionMonth: Number(t.subscriptionMonth),
    }), 'Tarif ajouté');
    if (ok) this.tariff = null;
  }

  async removeTariff(t: EnergyTariff) {
    const confirmed = await this.confirm.confirm({
      title: 'Supprimer ce tarif',
      message: `Le tarif valable depuis le ${this.day(t.validFrom)} ne sera plus utilisé dans les calculs.`,
      confirmText: 'Supprimer',
      type: 'danger',
    });
    if (confirmed) await this.toast.run(() => this.service.deleteTariff(t.id), 'Tarif supprimé');
  }

  isCurrent(t: EnergyTariff, all: EnergyTariff[]) {
    const today = new Date().toLocaleDateString('sv-SE');
    return all.find(x => x.validFrom <= today)?.id === t.id;
  }

  day = (d: string) => formatDay(d, { day: 'numeric', month: 'long', year: 'numeric' });
  eur = formatEur;
  price = (p: number) => `${p.toLocaleString('fr-FR', { maximumFractionDigits: 5 })} €/kWh`;
}
