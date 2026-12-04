import { Component, inject, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { take } from 'rxjs';
import { BudgetService } from '../services/budget.service';
import { PageHeaderComponent } from '../ui/page-header.component';
import { ToastService } from '../ui/toast.service';

@Component({
  selector: 'app-salary',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent],
  template: `
    <app-page-header title="Salaire" back="/dashboard" [subtitle]="(monthDate | date:'MMMM yyyy') || ''"></app-page-header>
    <main class="page space-y-4 pt-3">
      <div class="card flex items-baseline justify-center gap-2 !py-8">
        <input type="number" inputmode="decimal" step="0.01" min="0" [(ngModel)]="amount" placeholder="0"
               aria-label="Salaire net" class="w-48 bg-transparent text-right !text-5xl font-bold outline-none placeholder:text-slate-300">
        <span class="text-3xl font-bold text-slate-300">€</span>
      </div>
      <button class="btn btn-success" [disabled]="amount === null || amount < 0" (click)="save()">Valider le salaire du mois</button>
    </main>
  `
})
export class SalaryComponent {
  private budgetService = inject(BudgetService);
  private router = inject(Router);
  private toast = inject(ToastService);

  monthDate = new Date();
  amount: number | null = null;

  constructor() {
    const params = inject(ActivatedRoute).snapshot.queryParamMap;
    if (params.has('month') && params.has('year')) {
      this.monthDate = new Date(Number(params.get('year')), Number(params.get('month')), 1);
    }
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      this.budgetService.getSalaryByMonth('', this.monthDate.getMonth(), this.monthDate.getFullYear())
        .pipe(take(1))
        .subscribe(salaries => this.amount = salaries[0]?.amount ?? null);
    }
  }

  async save() {
    const saved = await this.toast.run(() => this.budgetService.setSalary({
      amount: this.amount!,
      month: this.monthDate.getMonth(),
      year: this.monthDate.getFullYear(),
      userId: ''
    }), 'Salaire enregistré');
    if (saved) this.router.navigate(['/dashboard']);
  }
}
