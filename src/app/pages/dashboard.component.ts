import { Component, inject, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ArrowUpDown, ChevronLeft, ChevronRight, Coins, LogOut, LucideAngularModule, Plus, Repeat, ChartColumn, Search, Tag, Zap } from 'lucide-angular';
import { BehaviorSubject, combineLatest, filter, map, Observable, of, shareReplay, switchMap, take } from 'rxjs';
import { LoaderComponent } from '../components/loader.component';
import { Category, Expense } from '../models/budget.models';
import { AuthService } from '../services/auth.service';
import { BudgetService } from '../services/budget.service';
import { ConfirmService } from '../services/confirm.service';
import { PageHeaderComponent } from '../ui/page-header.component';
import { SheetComponent } from '../ui/sheet.component';
import { ToastService } from '../ui/toast.service';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, LucideAngularModule, LoaderComponent, PageHeaderComponent, SheetComponent],
  template: `
    @if (vm$ | async; as vm) {
      <app-page-header title="Budget" [subtitle]="'Bonjour ' + (vm.name || '')">
        <button class="icon-btn" (click)="logout()" aria-label="Se déconnecter">
          <lucide-icon [name]="LogOutIcon" class="size-5"></lucide-icon>
        </button>
      </app-page-header>

      <main class="page">
        <div class="my-3 flex items-center justify-between">
          <button class="icon-btn" (click)="moveMonth(-1)" aria-label="Mois précédent">
            <lucide-icon [name]="PrevIcon" class="size-6"></lucide-icon>
          </button>
          <p class="text-lg font-semibold capitalize">{{ month | date:'MMMM yyyy' }}</p>
          <button class="icon-btn" (click)="moveMonth(1)" aria-label="Mois suivant">
            <lucide-icon [name]="NextIcon" class="size-6"></lucide-icon>
          </button>
        </div>

        <section class="rounded-3xl bg-slate-900 p-5 text-white">
          <p class="text-sm text-slate-400">Reste ce mois</p>
          <p class="text-4xl font-bold tabular-nums" [class.text-red-400]="vm.remaining < 0">{{ vm.remaining | number:'1.2-2' }} €</p>
          <div class="mt-4 grid grid-cols-2 gap-3">
            <button class="rounded-2xl bg-white/10 p-3 text-left active:bg-white/20" (click)="go('/salary')">
              <span class="text-xs text-slate-400">Entrées ›</span>
              <span class="block font-semibold tabular-nums text-emerald-300">{{ vm.income | number:'1.2-2' }} €</span>
            </button>
            <button class="rounded-2xl bg-white/10 p-3 text-left active:bg-white/20" (click)="go('/stats')">
              <span class="text-xs text-slate-400">Dépenses ›</span>
              <span class="block font-semibold tabular-nums">{{ vm.spent | number:'1.2-2' }} €</span>
            </button>
          </div>
          @if (vm.fixed) {
            <p class="mt-3 text-xs text-slate-400">dont {{ vm.fixed | number:'1.2-2' }} € de frais fixes et abonnements</p>
          }
        </section>

        <div class="mt-4 grid grid-cols-4 gap-2">
          @for (action of actions; track action.label) {
            <button class="card flex flex-col items-center gap-1.5 !px-1 !py-3 active:scale-95" (click)="go(action.link)">
              <lucide-icon [name]="action.icon" class="size-6 text-indigo-600"></lucide-icon>
              <span class="text-xs font-semibold text-slate-600">{{ action.label }}</span>
            </button>
          }
        </div>

        <button class="btn btn-soft mt-3" (click)="applyFixedCharges()">
          <lucide-icon [name]="ZapIcon" class="size-5"></lucide-icon>
          Appliquer les frais fixes du mois
        </button>

        <h2 class="section-title">Dépenses du mois</h2>
        <div class="mb-3 flex gap-2">
          <label class="relative flex-1">
            <span class="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400">
              <lucide-icon [name]="SearchIcon" class="size-4"></lucide-icon>
            </span>
            <input type="search" class="field !bg-white !pl-9" placeholder="Rechercher" enterkeyhint="search"
                   [ngModel]="search$.value" (ngModelChange)="search$.next($event)">
          </label>
          <button class="chip flex items-center gap-1" (click)="sortByAmount$.next(!sortByAmount$.value)">
            <lucide-icon [name]="SortIcon" class="size-4"></lucide-icon>
            {{ sortByAmount$.value ? 'Montant' : 'Date' }}
          </button>
        </div>

        @if (vm.list.length) {
          <div class="list">
            @for (expense of vm.list; track expense.id) {
              <button class="row" (click)="selected = expense">
                <span class="avatar" [style.background-color]="category(vm.categories, expense)?.color || '#94a3b8'">
                  {{ category(vm.categories, expense)?.name?.substring(0, 1) }}
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate font-semibold">{{ expense.description }}</span>
                  <span class="block truncate text-xs text-slate-500">{{ category(vm.categories, expense)?.name }} · {{ expense.date | date:'d MMM' }}</span>
                </span>
                <span class="whitespace-nowrap font-semibold tabular-nums" [class.text-emerald-600]="expense.type === 'income'">
                  {{ expense.type === 'income' ? '+' : '−' }}{{ expense.amount | number:'1.2-2' }} €
                </span>
              </button>
            }
          </div>
        } @else {
          <p class="empty">Aucune dépense à afficher.</p>
        }
      </main>

      <a class="fab" routerLink="/add-expense" aria-label="Ajouter une dépense ou un revenu">
        <lucide-icon [name]="PlusIcon" class="size-7"></lucide-icon>
      </a>

      <app-sheet [open]="!!selected" [title]="selected?.description || ''" (closed)="selected = null">
        @if (selected) {
          <p class="text-center text-4xl font-bold tabular-nums">{{ selected.amount | number:'1.2-2' }} €</p>
          <p class="text-center text-sm text-slate-500">
            {{ category(vm.categories, selected)?.name }} · {{ selected.date | date:'EEEE d MMMM' }}
          </p>
          <button class="btn btn-danger" (click)="deleteExpense(selected.id!)">Supprimer</button>
        }
      </app-sheet>
    } @else {
      <app-loader [fullScreen]="true" message="Chargement..."></app-loader>
    }
  `
})
export class DashboardComponent {
  private authService = inject(AuthService);
  private budgetService = inject(BudgetService);
  private confirmService = inject(ConfirmService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly PlusIcon = Plus;
  readonly LogOutIcon = LogOut;
  readonly PrevIcon = ChevronLeft;
  readonly NextIcon = ChevronRight;
  readonly ZapIcon = Zap;
  readonly SearchIcon = Search;
  readonly SortIcon = ArrowUpDown;

  readonly actions = [
    { label: 'Salaire', link: '/salary', icon: Coins },
    { label: 'Frais fixes', link: '/fixed-charges', icon: Zap },
    { label: 'Abos', link: '/subscriptions', icon: Repeat },
    { label: 'Catégories', link: '/categories', icon: Tag },
  ];

  selected: Expense | null = null;
  private month$ = new BehaviorSubject(new Date());
  search$ = new BehaviorSubject('');
  sortByAmount$ = new BehaviorSubject(false);

  get month() {
    return this.month$.value;
  }

  private user$ = (this.isBrowser ? this.authService.user$ : of(null)).pipe(
    filter(user => !!user),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  // Un seul flux pour l'écran : chaque requête n'est faite qu'une fois.
  private data$ = combineLatest([this.user$, this.month$]).pipe(
    switchMap(([user, date]) => combineLatest({
      name: of(user!.displayName?.split(' ')[0]),
      expenses: this.budgetService.getExpensesByMonth(user!.uid, date.getMonth(), date.getFullYear()),
      salaries: this.budgetService.getSalaryByMonth(user!.uid, date.getMonth(), date.getFullYear()),
      categories: this.budgetService.getCategories(user!.uid),
    })),
  );

  vm$: Observable<any> = combineLatest([this.data$, this.search$, this.sortByAmount$]).pipe(
    map(([data, search, byAmount]) => {
      const sum = (list: Expense[]) => list.reduce((total, e) => total + e.amount, 0);
      const spent = sum(data.expenses.filter(e => e.type !== 'income'));
      const income = (data.salaries[0]?.amount || 0) + sum(data.expenses.filter(e => e.type === 'income'));
      const term = search.trim().toLowerCase();
      const list = data.expenses
        .filter(e => !e.isFixedCharge)
        .filter(e => !term || e.description.toLowerCase().includes(term)
          || this.category(data.categories, e)?.name.toLowerCase().includes(term))
        .sort((a, b) => byAmount ? b.amount - a.amount : b.date.getTime() - a.date.getTime());
      return {
        name: data.name,
        categories: data.categories,
        spent,
        income,
        remaining: income - spent,
        fixed: sum(data.expenses.filter(e => e.isFixedCharge)),
        list,
      };
    }),
  );

  constructor() {
    if (this.isBrowser) {
      this.user$.pipe(take(1)).subscribe(user => this.toast.run(() => this.budgetService.ensureDefaultCategories(user!.uid)));
    }
  }

  category(categories: Category[], expense: Expense) {
    return categories.find(c => c.id === expense.categoryId);
  }

  moveMonth(step: number) {
    this.month$.next(new Date(this.month.getFullYear(), this.month.getMonth() + step, 1));
  }

  go(link: string) {
    this.router.navigate([link], { queryParams: { month: this.month.getMonth(), year: this.month.getFullYear() } });
  }

  async logout() {
    const confirmed = await this.confirmService.confirm({ title: 'Se déconnecter', message: 'Voulez-vous vous déconnecter ?' });
    if (!confirmed) return;
    await this.authService.logout();
    this.router.navigate(['/login']);
  }

  async deleteExpense(id: string) {
    this.selected = null;
    const confirmed = await this.confirmService.confirm({
      title: 'Supprimer la dépense',
      message: 'Cette action est irréversible.',
      confirmText: 'Supprimer',
      type: 'danger'
    });
    if (confirmed) await this.toast.run(() => this.budgetService.deleteExpense(id), 'Supprimée');
  }

  async applyFixedCharges() {
    const confirmed = await this.confirmService.confirm({
      title: 'Appliquer les frais fixes',
      message: 'Les frais fixes déjà appliqués ce mois-ci seront remplacés, sans doublon.',
      confirmText: 'Appliquer'
    });
    if (!confirmed) return;
    await this.toast.run(
      () => this.budgetService.applyFixedCharges('', this.month.getMonth(), this.month.getFullYear()),
      'Frais fixes appliqués',
    );
  }
}
