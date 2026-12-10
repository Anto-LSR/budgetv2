import { Component, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ChevronLeft, ChevronRight, LucideAngularModule, Settings } from 'lucide-angular';
import { switchMap } from 'rxjs';
import { LoaderComponent } from '../../components/loader.component';
import {
  Energy, ENERGY_LABELS, EnergyMonth, EnergyService, EnergySummary, formatDay, formatEur, formatKwh, formatMonth, formatPct,
} from '../../services/energy.service';
import { PageHeaderComponent } from '../../ui/page-header.component';

const pad = (n: number) => String(n).padStart(2, '0');
const currentMonth = () => {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
};
function shift(month: string, n: number) {
  const [y, m] = month.split('-').map(Number);
  const index = y * 12 + m - 1 + n;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}

// Suivi mensuel gaz / électricité, comparé à l'estimation. Réservé au foyer désigné sur le serveur.
@Component({
  selector: 'app-energy',
  standalone: true,
  imports: [RouterLink, LucideAngularModule, LoaderComponent, PageHeaderComponent],
  template: `
    <app-page-header title="Énergie" [subtitle]="subtitle()" back="/foyer">
      <a class="icon-btn" [routerLink]="['/foyer/energie/reglages']" [queryParams]="{ energie: energy() }" aria-label="Réglages de l’énergie">
        <lucide-icon [name]="SettingsIcon" class="size-6"></lucide-icon>
      </a>
    </app-page-header>

    <main class="page space-y-4 pt-2">
      <div class="segmented">
        @for (e of energies; track e) {
          <button class="segment" [class.segment-on]="energy() === e" (click)="pickEnergy(e)">{{ labels[e] }}</button>
        }
      </div>

      <div class="flex items-center justify-between">
        <button class="icon-btn !text-indigo-600" (click)="move(-1)" aria-label="Mois précédent">
          <lucide-icon [name]="PrevIcon" class="size-6"></lucide-icon>
        </button>
        <div class="text-center">
          <div class="text-[17px] font-semibold">{{ monthLabel() }}</div>
          @if (current(); as d) {
            <div class="text-xs text-slate-500">{{ monthNote(d.month) }}</div>
          }
        </div>
        <button class="icon-btn !text-indigo-600 disabled:!text-slate-300" (click)="move(1)" [disabled]="month() >= thisMonth" aria-label="Mois suivant">
          <lucide-icon [name]="NextIcon" class="size-6"></lucide-icon>
        </button>
      </div>

      @if (current(); as d) {
        @if (d.lastRun?.status === 'error') {
          <p class="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">La dernière récupération ({{ day(d.lastRun!.runDate) }}) a échoué. Les chiffres s’arrêtent au dernier relevé reçu.</p>
        }

        @if (!d.configured || !d.hasTariff) {
          <div class="card space-y-3">
            <p class="text-slate-600">Pour comparer, indiquez {{ !d.configured ? 'votre consommation annuelle estimée' : '' }}{{ !d.configured && !d.hasTariff ? ' et ' : '' }}{{ !d.hasTariff ? 'votre tarif' : '' }}.</p>
            <a class="btn btn-soft" [routerLink]="['/foyer/energie/reglages']" [queryParams]="{ energie: energy() }">Ouvrir les réglages</a>
          </div>
        }

        @if (regul(d); as r) {
          <section class="rounded-3xl px-4 py-4" [class]="r.amount > 0 ? 'bg-amber-100 text-amber-950' : 'bg-emerald-100 text-emerald-950'">
            <div class="text-sm font-semibold">Régul de {{ regulMonth(d) }}, estimée aujourd’hui</div>
            <div class="mt-0.5 text-[30px] font-bold leading-tight">≈ {{ r.amount > 0 ? eur0(r.amount) + ' à payer' : eur0(-r.amount) + ' remboursés' }}</div>
            <p class="mt-1.5 text-sm leading-snug">{{ r.detail }}</p>
            <p class="mt-1.5 text-xs leading-snug opacity-80">
              Le réel jusqu’au {{ day(d.year.lastDay) }}, puis l’estimation des mois restants corrigée de l’écart constaté.
              Pour le gaz, l’écart ne porte que sur le chauffage : l’été reste compté sans chauffage.
            </p>
          </section>
        }

        <section class="card space-y-3.5">
          @if (d.month.kwh !== null) {
            <div class="flex items-start justify-between gap-3">
              <div>
                <div class="text-sm text-slate-500">Consommé {{ d.month.daysWithData < d.month.daysTracked ? 'à ce jour' : 'ce mois' }}</div>
                <div class="text-[34px] font-bold leading-tight tracking-tight">{{ kwh(d.month.kwh) }}</div>
                <div class="text-[17px] font-semibold">{{ eur(d.month.cost) }}</div>
                @if (d.month.kwhOffpeak !== null) {
                  <div class="text-sm text-slate-500">dont {{ kwh(d.month.kwhOffpeak) }} en heures creuses</div>
                }
              </div>
              @if (d.month.gapPct !== null && d.configured) {
                <span class="shrink-0 rounded-full px-3 py-1.5 text-[15px] font-bold" [class]="badge(d.month.gapPct)">{{ pct(d.month.gapPct) }}</span>
              }
            </div>
            <div class="h-px bg-slate-100"></div>
          } @else {
            <p class="text-slate-500">Pas encore de relevé pour ce mois.</p>
          }
          @if (d.configured) {
            <dl class="space-y-1.5 text-sm">
              @if (d.month.kwh !== null && d.month.daysWithData < d.month.daysTracked) {
                <div class="flex justify-between gap-3"><dt class="text-slate-500">Estimé à date ({{ d.month.daysWithData }} j)</dt><dd class="text-right font-semibold">{{ kwh(d.month.estKwhToDate) }} · {{ eur(d.month.estCostToDate) }}</dd></div>
              }
              <div class="flex justify-between gap-3"><dt class="text-slate-500">Estimé sur le mois{{ d.month.daysTracked < d.month.daysInMonth ? ' (' + d.month.daysTracked + ' j suivis)' : '' }}</dt><dd class="text-right font-semibold">{{ kwh(d.month.estKwh) }} · {{ eur(d.month.estCost) }}</dd></div>
              @if (d.tariff; as t) {
                <div class="flex justify-between gap-3"><dt class="text-slate-500">Tarif</dt><dd class="text-right font-semibold">{{ price(t.priceKwh) }}{{ t.priceKwhOffpeak !== null ? ' / HC ' + price(t.priceKwhOffpeak) : '' }} + {{ eur(t.subscriptionMonth) }}/mois</dd></div>
              }
            </dl>
            @if (d.month.gapPct !== null) {
              <p class="rounded-2xl px-3.5 py-2.5 text-sm font-medium leading-snug" [class]="badge(d.month.gapPct)">{{ gapSentence(d.month.gapPct) }}</p>
            }
          }
        </section>

        @if (d.configured && d.sharedInstallment !== null) {
          <section>
            <h2 class="section-title !mt-2">Gaz + électricité · depuis le {{ day(d.year.start, true) }}</h2>
            <div class="card space-y-3.5">
              @if (d.combined; as c) {
                <div class="grid grid-cols-3 gap-2 text-center">
                  <div class="rounded-2xl bg-slate-50 px-1 py-2.5"><div class="text-xs text-slate-500">Réel</div><div class="text-lg font-bold">{{ eur0(c.cost) }}</div></div>
                  <div class="rounded-2xl bg-slate-50 px-1 py-2.5"><div class="text-xs text-slate-500">Estimé</div><div class="text-lg font-bold">{{ eur0(c.estCostToDate) }}</div></div>
                  <div class="rounded-2xl bg-slate-50 px-1 py-2.5"><div class="text-xs text-slate-500">Payé à ce jour</div><div class="text-lg font-bold">{{ eur0(c.paid) }}</div></div>
                </div>
              } @else {
                <p class="text-sm text-slate-500">Réglez aussi {{ energy() === 'gas' ? 'l’électricité' : 'le gaz' }} (estimation et tarif) pour estimer la régularisation commune.</p>
              }
              <p class="text-sm text-slate-600">{{ labels[energy()] }} seul : {{ eur0(d.year.cost) }} réels pour {{ eur0(d.year.estCostToDate) }} estimés ({{ pct(d.year.gapPct ?? 0) || '0 %' }}).</p>
            </div>
          </section>
        } @else if (d.configured) {
          <section>
            <h2 class="section-title !mt-2">Année de contrat · depuis le {{ day(d.year.start, true) }}</h2>
            <div class="card space-y-3.5">
              <div class="grid grid-cols-3 gap-2 text-center">
                <div class="rounded-2xl bg-slate-50 px-1 py-2.5"><div class="text-xs text-slate-500">Réel</div><div class="text-lg font-bold">{{ eur0(d.year.cost) }}</div></div>
                <div class="rounded-2xl bg-slate-50 px-1 py-2.5"><div class="text-xs text-slate-500">Estimé</div><div class="text-lg font-bold">{{ eur0(d.year.estCostToDate) }}</div></div>
                <div class="rounded-2xl bg-slate-50 px-1 py-2.5"><div class="text-xs text-slate-500">Payé à ce jour</div><div class="text-lg font-bold">{{ eur0(d.year.paid) }}</div></div>
              </div>
              @if (d.year.installment === null) {
                <p class="text-sm text-slate-500">Indiquez votre mensualité dans les réglages pour estimer la régularisation.</p>
              }
            </div>
          </section>
        }

        @if (d.configured) {
          <section>
            <h2 class="section-title !mt-2">Mois par mois (kWh)</h2>
            <div class="card">
              <div class="flex h-32 items-end gap-1 border-b border-slate-200" role="img" [attr.aria-label]="chartLabel(d)">
                @for (m of d.months; track m.month) {
                  <button class="flex h-full flex-1 items-end justify-center gap-0.5" (click)="month.set(m.month)" [attr.aria-label]="monthName(m.month)">
                    <span class="w-[38%] max-w-2.5 rounded-t bg-indigo-200" [style.height.%]="bar(d, m.estKwh)"></span>
                    @if (m.kwh !== null) {
                      <span class="w-[38%] max-w-2.5 rounded-t" [class]="m.daysWithData < m.daysTracked ? 'bg-indigo-300' : 'bg-indigo-600'"
                            [style.height.%]="bar(d, m.kwh)"></span>
                    }
                  </button>
                }
              </div>
              <div class="mt-1.5 flex gap-1">
                @for (m of d.months; track m.month) {
                  <span class="flex-1 text-center text-[11px]" [class]="m.month === month() ? 'font-bold text-slate-900' : 'text-slate-500'">{{ monthName(m.month).charAt(0) }}</span>
                }
              </div>
              <div class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                <span class="flex items-center gap-1.5"><span class="size-2.5 rounded-sm bg-indigo-200"></span>Estimation</span>
                <span class="flex items-center gap-1.5"><span class="size-2.5 rounded-sm bg-indigo-600"></span>Réel</span>
                <span class="flex items-center gap-1.5"><span class="size-2.5 rounded-sm bg-indigo-300"></span>Mois incomplet</span>
              </div>
            </div>
          </section>

          @if (withData(d); as rows) {
            @if (rows.length) {
              <section>
                <h2 class="section-title !mt-2">Détail</h2>
                <div class="list">
                  @for (m of rows; track m.month) {
                    <button class="row" (click)="month.set(m.month)">
                      <span class="min-w-0 flex-1">
                        <span class="block font-semibold">{{ monthName(m.month) }}{{ m.daysWithData < m.daysTracked ? ' (' + m.daysWithData + ' j)' : '' }}</span>
                        <span class="block truncate text-sm text-slate-500">{{ kwh(m.kwh) }} · estimé {{ kwh(m.estKwhToDate) }}</span>
                      </span>
                      <span class="text-right">
                        <span class="block font-semibold">{{ eur(m.cost) }}</span>
                        @if (m.gapPct !== null) {
                          <span class="inline-block rounded-full px-2 py-0.5 text-xs font-bold" [class]="badge(m.gapPct)">{{ pct(m.gapPct) }}</span>
                        }
                      </span>
                    </button>
                  }
                </div>
              </section>
            }
          }
        }
      } @else {
        <app-loader></app-loader>
      }
    </main>
  `,
})
export class EnergyComponent {
  private service = inject(EnergyService);
  private router = inject(Router);

  readonly SettingsIcon = Settings;
  readonly PrevIcon = ChevronLeft;
  readonly NextIcon = ChevronRight;
  readonly energies: Energy[] = ['gas', 'elec'];
  readonly labels = ENERGY_LABELS;
  readonly thisMonth = currentMonth();

  energy = signal<Energy>(inject(ActivatedRoute).snapshot.queryParamMap.get('energie') === 'elec' ? 'elec' : 'gas');
  month = signal(this.thisMonth);

  private data = toSignal(toObservable(computed(() => ({ energy: this.energy(), month: this.month() }))).pipe(
    switchMap(({ energy, month }) => this.service.summary(energy, month)),
  ));
  // On n'affiche que la réponse qui correspond à ce qui est demandé (pas l'ancien mois pendant le chargement).
  current = computed<EnergySummary | null>(() => {
    const d = this.data();
    return d && d.energy === this.energy() && d.month.month === this.month() ? d : null;
  });
  monthLabel = computed(() => formatMonth(this.month()));
  subtitle = computed(() => {
    const d = this.current();
    if (!d?.year.lastDay) return ENERGY_LABELS[this.energy()];
    return `Relevés jusqu’au ${formatDay(d.year.lastDay)}`;
  });

  pickEnergy(energy: Energy) {
    this.energy.set(energy);
    this.router.navigate([], { queryParams: { energie: energy }, replaceUrl: true });
  }

  move(n: number) {
    const next = shift(this.month(), n);
    if (next <= this.thisMonth) this.month.set(next);
  }

  monthNote(m: EnergyMonth) {
    if (m.kwh === null) return 'Aucun relevé';
    if (m.daysWithData < m.daysTracked) return `${m.daysWithData} jour(s) relevé(s) sur ${m.daysTracked}`;
    return 'Mois complet';
  }

  withData(d: EnergySummary) {
    return d.months.filter(m => m.kwh !== null).reverse();
  }

  bar(d: EnergySummary, value: number) {
    const max = Math.max(1, ...d.months.map(m => Math.max(m.estKwh, m.kwh ?? 0)));
    return Math.max(1.5, (value / max) * 100);
  }

  chartLabel(d: EnergySummary) {
    return d.months.map(m => `${this.monthName(m.month)} : estimé ${formatKwh(m.estKwh)}${m.kwh !== null ? `, réel ${formatKwh(m.kwh)}` : ''}`).join(' ; ');
  }

  // La régul tombe le mois qui suit la fin de l'année de contrat.
  regulMonth(d: EnergySummary) {
    return formatMonth(shift(d.year.end.slice(0, 7), 1));
  }

  regul(d: EnergySummary): { amount: number; detail: string } | null {
    const c = d.combined;
    if (c && c.regul !== null) {
      return {
        amount: c.regul,
        detail: `Coût prévu sur l’année : gaz ${this.eur0(c.parts.gas)} + électricité ${this.eur0(c.parts.elec)} = ${this.eur0(c.projection)}, pour ${this.eur0(c.installment * 12)} de mensualités (${this.eur(c.installment)} × 12).`,
      };
    }
    if (d.sharedInstallment === null && d.year.regul !== null && d.year.installment !== null) {
      return {
        amount: d.year.regul,
        detail: `Coût prévu sur l’année : ${this.eur0(d.year.projection)}, pour ${this.eur0(d.year.installment * 12)} de mensualités (${this.eur(d.year.installment)} × 12).`,
      };
    }
    return null;
  }

  // L'écart dit en clair : « +118 % » = 118 % de plus que prévu, soit 2,2 fois l'estimation.
  gapSentence(gap: number) {
    if (Math.abs(gap) < 0.5) return 'Pile dans l’estimation à date.';
    const share = Math.round(Math.abs(gap)).toLocaleString('fr-FR');
    if (gap < 0) return `${share} % de moins que l’estimation à date.`;
    const times = (1 + gap / 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
    return gap >= 100
      ? `${share} % de plus que l’estimation à date : ${times} fois ce qui était prévu.`
      : `${share} % de plus que l’estimation à date.`;
  }

  badge(gap: number) {
    return gap > 0 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800';
  }

  monthName = (month: string) => formatMonth(month, false);
  day = (d: string | null, long = false) => formatDay(d, long ? { day: 'numeric', month: 'long' } : undefined);
  kwh = formatKwh;
  eur = formatEur;
  eur0 = (n: number | null) => (n === null ? '—' : new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n));
  pct = formatPct;
  price = (p: number) => `${p.toLocaleString('fr-FR', { maximumFractionDigits: 5 })} €/kWh`;
}
