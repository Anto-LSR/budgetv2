import { Component, inject, PLATFORM_ID, OnInit } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { BudgetService } from '../services/budget.service';
import { AuthService } from '../services/auth.service';
import { LucideAngularModule, ChevronLeft, ChevronRight } from 'lucide-angular';
import { ActivatedRoute } from '@angular/router';
import { combineLatest, map, Observable, of, switchMap, take, BehaviorSubject } from 'rxjs';
import { Category, Expense, UserProfile } from '../models/budget.models';

interface CategoryStat {
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  total: number;
  percentage: number;
}

import { PageHeaderComponent } from '../ui/page-header.component';
import { LoaderComponent } from '../components/loader.component';

@Component({
  selector: 'app-stats',
  standalone: true,
  imports: [CommonModule, LucideAngularModule, LoaderComponent, PageHeaderComponent],
  template: `
    <app-page-header title="Statistiques" back="/dashboard"></app-page-header>
    <main class="page space-y-4 pt-3">
      <div class="segmented">
        <button class="segment" [class.segment-on]="viewRange === 'month'" (click)="setRange('month')">Mois</button>
        <button class="segment" [class.segment-on]="viewRange === 'year'" (click)="setRange('year')">Année</button>
      </div>
      <div class="flex items-center justify-between">
        <button class="icon-btn" (click)="previous()" aria-label="Précédent"><lucide-icon [name]="ChevronLeftIcon" class="size-6"></lucide-icon></button>
        <p class="text-lg font-semibold capitalize">{{ currentDate | date: (viewRange === 'month' ? 'MMMM yyyy' : 'yyyy') }}</p>
        <button class="icon-btn" (click)="next()" aria-label="Suivant"><lucide-icon [name]="ChevronRightIcon" class="size-6"></lucide-icon></button>
      </div>

      @if (stats$ | async; as stats) {
        @if (stats.length) {
          <section class="rounded-3xl bg-slate-900 p-5 text-white">
            <p class="text-sm text-slate-400">Total des dépenses</p>
            <p class="text-4xl font-bold tabular-nums">{{ total(stats) | number:'1.2-2' }} €</p>
          </section>
          <section class="card space-y-4">
            @for (stat of stats; track stat.categoryId) {
              <div>
                <div class="mb-1.5 flex items-baseline justify-between gap-2">
                  <span class="truncate font-semibold">{{ stat.categoryName }}</span>
                  <span class="whitespace-nowrap text-sm tabular-nums text-slate-500">{{ stat.total | number:'1.2-2' }} € · {{ stat.percentage }} %</span>
                </div>
                <div class="h-2.5 overflow-hidden rounded-full bg-slate-100">
                  <div class="h-full rounded-full" [style.width.%]="stat.percentage" [style.background-color]="stat.categoryColor"></div>
                </div>
              </div>
            }
          </section>
        } @else {
          <p class="empty">Aucune dépense sur cette période.</p>
        }
      } @else {
        <app-loader></app-loader>
      }
    </main>
  `
})
export class StatsComponent implements OnInit {
  private budgetService = inject(BudgetService);
  private authService = inject(AuthService);
  private route = inject(ActivatedRoute);
  private platformId = inject(PLATFORM_ID);

  readonly ChevronLeftIcon = ChevronLeft;
  readonly ChevronRightIcon = ChevronRight;

  currentDate = new Date();
  viewRange: 'month' | 'year' = 'month';
  private dateSubject = new BehaviorSubject<Date>(new Date());

  stats$: Observable<CategoryStat[]> = of([]);

  ngOnInit() {
    if (!isPlatformBrowser(this.platformId)) return;

    // Récupérer les paramètres si présents (optionnel pour l'instant)
    const month = this.route.snapshot.queryParamMap.get('month');
    const year = this.route.snapshot.queryParamMap.get('year');
    if (month && year) {
        this.currentDate = new Date(parseInt(year), parseInt(month), 1);
        this.dateSubject.next(this.currentDate);
    }
  }

  // Refactor stats$ to react to range changes correctly
  private rangeSubject = new BehaviorSubject<'month' | 'year'>('month');

  constructor() {
    this.stats$ = combineLatest([
        this.authService.user$,
        this.dateSubject,
        this.rangeSubject
    ]).pipe(
        switchMap(([user, date, range]) => {
            if (!user) return of([]);

            const expenses$ = range === 'month'
                ? this.budgetService.getExpensesByMonth(user.uid, date.getMonth(), date.getFullYear())
                : this.budgetService.getExpensesByYear(user.uid, date.getFullYear());

            const categories$ = this.budgetService.getCategories(user.uid);

            return combineLatest([expenses$, categories$]).pipe(
                map(([expenses, categories]) => {
                    const onlyExpenses = expenses.filter(e => (e.type || 'expense') === 'expense');
                    const total = onlyExpenses.reduce((acc, curr) => acc + curr.amount, 0);
                    if (total === 0) return [];

                    const grouped = onlyExpenses.reduce((acc, curr) => {
                        acc[curr.categoryId] = (acc[curr.categoryId] || 0) + curr.amount;
                        return acc;
                    }, {} as Record<string, number>);

                    return Object.entries(grouped)
                        .map(([catId, amount]) => {
                            const cat = categories.find(c => c.id === catId);
                            return {
                                categoryId: catId,
                                categoryName: cat?.name || 'Inconnu',
                                categoryColor: cat?.color || '#94a3b8',
                                total: amount,
                                percentage: parseFloat(((amount / total) * 100).toFixed(1))
                            };
                        })
                        .sort((a, b) => b.total - a.total);
                })
            );
        })
    );
  }

  total(stats: CategoryStat[]) {
    return stats.reduce((sum, s) => sum + s.total, 0);
  }

  setRange(range: 'month' | 'year') {
    this.viewRange = range;
    this.rangeSubject.next(range);
  }

  previous() {
    if (this.viewRange === 'month') {
      this.currentDate = new Date(this.currentDate.setMonth(this.currentDate.getMonth() - 1));
    } else {
      this.currentDate = new Date(this.currentDate.setFullYear(this.currentDate.getFullYear() - 1));
    }
    this.dateSubject.next(new Date(this.currentDate));
  }

  next() {
    if (this.viewRange === 'month') {
      this.currentDate = new Date(this.currentDate.setMonth(this.currentDate.getMonth() + 1));
    } else {
      this.currentDate = new Date(this.currentDate.setFullYear(this.currentDate.getFullYear() + 1));
    }
    this.dateSubject.next(new Date(this.currentDate));
  }
}
