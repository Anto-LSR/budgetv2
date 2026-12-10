import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from './api.service';

export type Energy = 'gas' | 'elec';

export type EnergyMonth = {
  month: string;
  daysInMonth: number;
  daysTracked: number;
  daysWithData: number;
  lastDay: string | null;
  kwh: number | null;
  kwhOffpeak: number | null;
  cost: number | null;
  estKwh: number;
  estCost: number | null;
  estKwhToDate: number;
  estCostToDate: number | null;
  gapPct: number | null;
};

export type EnergyYear = {
  start: string;
  end: string;
  lastDay: string | null;
  kwh: number;
  cost: number | null;
  estKwhToDate: number;
  estCostToDate: number | null;
  estCostYear: number | null;
  installment: number | null;
  paid: number | null;
  projection: number | null;
  regul: number | null;
  gapPct: number | null;
};

// Contrat bi-énergie : une mensualité et une régul pour le gaz et l'électricité ensemble.
export type EnergyCombined = {
  installment: number;
  paid: number;
  cost: number | null;
  estCostToDate: number | null;
  projection: number | null;
  regul: number | null;
  parts: Record<Energy, number | null>;
};

export type EnergyTariff = {
  id: string; validFrom: string; priceKwh: number; priceKwhOffpeak: number | null; subscriptionMonth: number;
};

export type EnergySummary = {
  energy: Energy;
  configured: boolean;
  hasTariff: boolean;
  offpeak: boolean;
  tariff: EnergyTariff | null;
  lastRun: { runDate: string; status: 'running' | 'ok' | 'error'; message: string } | null;
  sharedInstallment: number | null;
  trackingStart: string | null;
  combined: EnergyCombined | null;
  month: EnergyMonth;
  year: EnergyYear;
  months: EnergyMonth[];
};

export type EnergySettings = {
  energy: Energy;
  annualKwh: number;
  monthlyInstallment: number | null;
  contractStartMonth: number;
  profile: number[];
  defaultProfile: number[];
  lastYearProfile: number[] | null;
  lastYearKwh: number | null;
  sharedInstallment: number | null;
  trackingStart: string | null;
  tariffs: EnergyTariff[];
};

@Injectable({ providedIn: 'root' })
export class EnergyService {
  private api = inject(ApiService);
  private url = '/api/household/energy';

  status() {
    return this.api.watch<{ attention: boolean } | null>(`${this.url}/status`, null);
  }
  summary(energy: Energy, month: string): Observable<EnergySummary | null> {
    return this.api.watch<EnergySummary | null>(`${this.url}?energy=${energy}&month=${month}`, null);
  }
  settings(energy: Energy): Observable<EnergySettings | null> {
    return this.api.watch<EnergySettings | null>(`${this.url}/settings?energy=${energy}`, null);
  }
  saveSettings(settings: Pick<EnergySettings, 'energy' | 'annualKwh' | 'monthlyInstallment' | 'contractStartMonth' | 'profile'>) {
    return this.api.send('PUT', `${this.url}/settings`, settings);
  }
  saveSharedInstallment(monthlyInstallment: number | null) {
    return this.api.send('PUT', `${this.url}/shared`, { monthlyInstallment });
  }
  saveTrackingStart(trackingStart: string | null) {
    return this.api.send('PUT', `${this.url}/start`, { trackingStart });
  }
  addTariff(energy: Energy, tariff: Omit<EnergyTariff, 'id'>) {
    return this.api.send('POST', `${this.url}/tariffs`, { energy, ...tariff });
  }
  deleteTariff(id: string) {
    return this.api.send('DELETE', `${this.url}/tariffs/${id}`);
  }
}

// Affichage à la française.
const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const whole = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

export const formatEur = (n: number | null) => (n === null ? '—' : euros.format(n));
export const formatKwh = (n: number | null) => (n === null ? '—' : `${whole.format(n)} kWh`);
export const formatPct = (n: number | null) => (n === null ? '' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${whole.format(Math.abs(n))} %`);

export function formatDay(day: string | null, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) {
  return day ? new Date(`${day}T00:00:00Z`).toLocaleDateString('fr-FR', { ...options, timeZone: 'UTC' }) : '';
}

export function formatMonth(month: string, withYear = true) {
  const label = new Date(`${month}-01T00:00:00Z`).toLocaleDateString('fr-FR', {
    month: 'long', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC',
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export const ENERGY_LABELS: Record<Energy, string> = { gas: 'Gaz', elec: 'Électricité' };
export const MONTH_NAMES = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
