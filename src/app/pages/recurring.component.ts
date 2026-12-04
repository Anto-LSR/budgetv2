import { Component, inject, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { LucideAngularModule, Plus } from 'lucide-angular';
import { combineLatest, map, Observable, of } from 'rxjs';
import { LoaderComponent } from '../components/loader.component';
import { Category, Subscription } from '../models/budget.models';
import { BudgetService } from '../services/budget.service';
import { ConfirmService } from '../services/confirm.service';
import { CategoryPickerComponent } from '../ui/category-picker.component';
import { PageHeaderComponent } from '../ui/page-header.component';
import { SheetComponent } from '../ui/sheet.component';
import { ToastService } from '../ui/toast.service';

type Item = { id?: string; description: string; amount: number | null; categoryId: string; isPaused?: boolean };

// Frais fixes et abonnements (les seconds peuvent être mis en pause).
@Component({
  selector: 'app-recurring',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, LoaderComponent, CategoryPickerComponent, PageHeaderComponent, SheetComponent],
  template: `
    <app-page-header [title]="isSubscription ? 'Abonnements' : 'Frais fixes'" back="/dashboard"></app-page-header>
    <main class="page pt-3">
      @if (vm$ | async; as vm) {
        <div class="card mb-4 flex items-center justify-between">
          <span class="text-slate-500">Total par mois</span>
          <span class="text-2xl font-bold tabular-nums">{{ vm.total | number:'1.2-2' }} €</span>
        </div>
        @if (vm.items.length) {
          <div class="list">
            @for (item of vm.items; track item.id) {
              <button class="row" (click)="edit(item)" [class.opacity-50]="item.isPaused">
                <span class="avatar" [style.background-color]="category(vm.categories, item)?.color || '#94a3b8'">
                  {{ category(vm.categories, item)?.name?.substring(0, 1) }}
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate font-semibold">{{ item.description }}</span>
                  <span class="block truncate text-xs text-slate-500">
                    {{ item.isPaused ? 'En pause · ' : '' }}{{ category(vm.categories, item)?.name }}
                  </span>
                </span>
                <span class="whitespace-nowrap font-semibold tabular-nums">{{ item.amount | number:'1.2-2' }} €</span>
              </button>
            }
          </div>
        } @else {
          <p class="empty">Rien pour l'instant. Touchez + pour ajouter.</p>
        }

        <app-sheet [open]="!!form" [title]="form?.id ? 'Modifier' : 'Ajouter'" (closed)="form = null">
          @if (form) {
            <input class="field" placeholder="Description" [(ngModel)]="form.description" autocapitalize="sentences">
            <input class="field" type="number" inputmode="decimal" step="0.01" placeholder="Montant (€)" [(ngModel)]="form.amount">
            <app-category-picker [categories]="vm.categories" [(value)]="form.categoryId"></app-category-picker>
            <button class="btn btn-primary" [disabled]="!form.description.trim() || !(form.amount! > 0) || !form.categoryId" (click)="save()">
              Enregistrer
            </button>
            @if (form.id) {
              @if (isSubscription) {
                <button class="btn btn-plain" (click)="togglePause()">{{ form.isPaused ? 'Reprendre' : 'Mettre en pause' }}</button>
              }
              <button class="btn btn-danger" (click)="remove()">Supprimer</button>
            }
          }
        </app-sheet>
      } @else {
        <app-loader></app-loader>
      }
    </main>

    <button class="fab" (click)="add()" aria-label="Ajouter">
      <lucide-icon [name]="PlusIcon" class="size-7"></lucide-icon>
    </button>
  `
})
export class RecurringComponent {
  private budgetService = inject(BudgetService);
  private confirmService = inject(ConfirmService);
  private toast = inject(ToastService);

  readonly isSubscription = inject(ActivatedRoute).snapshot.data['kind'] === 'subscriptions';
  readonly PlusIcon = Plus;
  form: Item | null = null;

  vm$: Observable<{ items: Item[]; categories: Category[]; total: number }> = isPlatformBrowser(inject(PLATFORM_ID))
    ? combineLatest([
        (this.isSubscription ? this.budgetService.getSubscriptions('') : this.budgetService.getFixedCharges('')) as Observable<Item[]>,
        this.budgetService.getCategories(''),
      ]).pipe(map(([items, categories]) => ({
        items,
        categories,
        total: items.filter(i => !i.isPaused).reduce((sum, i) => sum + (i.amount || 0), 0),
      })))
    : of({ items: [], categories: [], total: 0 });

  category(categories: Category[], item: Item) {
    return categories.find(c => c.id === item.categoryId);
  }

  add() {
    this.form = { description: '', amount: null, categoryId: '', isPaused: false };
  }

  edit(item: Item) {
    this.form = { ...item };
  }

  async save() {
    const { id, ...data } = this.form!;
    const item = { ...data, userId: '' } as Subscription;
    const saved = await this.toast.run(() => {
      if (this.isSubscription) {
        return id ? this.budgetService.updateSubscription(id, item) : this.budgetService.addSubscription(item);
      }
      return id ? this.budgetService.updateFixedCharge(id, item) : this.budgetService.addFixedCharge(item);
    }, 'Enregistré');
    if (saved) this.form = null;
  }

  async togglePause() {
    const { id, isPaused } = this.form!;
    if (await this.toast.run(() => this.budgetService.updateSubscription(id!, { isPaused: !isPaused }))) this.form = null;
  }

  async remove() {
    const id = this.form!.id!;
    this.form = null;
    const confirmed = await this.confirmService.confirm({
      title: 'Supprimer', message: 'Supprimer cet élément ?', confirmText: 'Supprimer', type: 'danger'
    });
    if (!confirmed) return;
    await this.toast.run(() => this.isSubscription
      ? this.budgetService.deleteSubscription(id)
      : this.budgetService.deleteFixedCharge(id), 'Supprimé');
  }
}
