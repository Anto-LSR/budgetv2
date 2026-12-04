import { Component, inject, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, of } from 'rxjs';
import { Category } from '../models/budget.models';
import { BudgetService } from '../services/budget.service';
import { CategoryPickerComponent } from '../ui/category-picker.component';
import { PageHeaderComponent } from '../ui/page-header.component';
import { ToastService } from '../ui/toast.service';

@Component({
  selector: 'app-add-expense',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, CategoryPickerComponent, PageHeaderComponent],
  template: `
    <app-page-header [title]="isIncome ? 'Nouveau revenu' : 'Nouvelle dépense'" back="/dashboard"></app-page-header>

    <form class="page space-y-4 !pb-10" (ngSubmit)="save()">
      <div class="segmented">
        <button type="button" class="segment" [class.segment-on]="!isIncome" (click)="expense.type = 'expense'">Dépense</button>
        <button type="button" class="segment" [class.segment-on]="isIncome" (click)="expense.type = 'income'">Revenu</button>
      </div>

      <div class="card flex items-baseline justify-center gap-2 !py-6">
        <input type="number" inputmode="decimal" step="0.01" min="0" name="amount" [(ngModel)]="expense.amount"
               placeholder="0" aria-label="Montant"
               class="w-48 bg-transparent text-right !text-5xl font-bold outline-none placeholder:text-slate-300"
               [class.text-emerald-600]="isIncome">
        <span class="text-3xl font-bold text-slate-300">€</span>
      </div>

      <div class="card space-y-4">
        <label class="block">
          <span class="label">Description</span>
          <input type="text" name="description" [(ngModel)]="expense.description" class="field"
                 placeholder="Courses, restaurant, loyer..." autocapitalize="sentences" enterkeyhint="done">
        </label>
        <app-category-picker [categories]="(categories$ | async) || []" [(value)]="expense.categoryId"></app-category-picker>
        <a routerLink="/categories" class="block px-1 text-sm font-semibold text-indigo-600">+ Nouvelle catégorie</a>
        <label class="block">
          <span class="label">Date</span>
          <input type="date" name="date" [(ngModel)]="expense.date" class="field">
        </label>
      </div>

      <button type="submit" class="btn" [class]="isIncome ? 'btn-success' : 'btn-primary'"
              [disabled]="saving || !(expense.amount! > 0) || !expense.description.trim() || !expense.categoryId || !expense.date">
        Enregistrer
      </button>
    </form>
  `
})
export class AddExpenseComponent {
  private budgetService = inject(BudgetService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  saving = false;
  expense = {
    amount: null as number | null,
    description: '',
    date: new Date().toLocaleDateString('sv-SE'), // AAAA-MM-JJ à l'heure locale
    categoryId: '',
    userId: '',
    type: (inject(ActivatedRoute).snapshot.queryParamMap.get('type') === 'income' ? 'income' : 'expense') as 'expense' | 'income'
  };

  categories$: Observable<Category[]> = this.isBrowser ? this.budgetService.getCategories('') : of([]);

  get isIncome() {
    return this.expense.type === 'income';
  }

  async save() {
    this.saving = true;
    const saved = await this.toast.run(() => this.budgetService.addExpense(this.expense as any), 'Enregistré');
    this.saving = false;
    if (saved) this.router.navigate(['/dashboard']);
  }
}
