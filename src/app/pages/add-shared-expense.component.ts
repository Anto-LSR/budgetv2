import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LucideAngularModule, Check } from 'lucide-angular';
import { ActivatedRoute, Router } from '@angular/router';
import { SharedBudgetService } from '../services/shared-budget.service';
import { AuthService } from '../services/auth.service';
import { BudgetService } from '../services/budget.service';
import { Observable, switchMap, of, combineLatest, map, take } from 'rxjs';
import { SharedGroup, SharedExpense, UserProfile, Category } from '../models/budget.models';
import { FormsModule } from '@angular/forms';
import { LoaderComponent } from '../components/loader.component';
import { CategoryPickerComponent } from '../ui/category-picker.component';
import { PageHeaderComponent } from '../ui/page-header.component';

@Component({
  selector: 'app-add-shared-expense',
  standalone: true,
  imports: [CommonModule, LucideAngularModule, FormsModule, LoaderComponent, CategoryPickerComponent, PageHeaderComponent],
  template: `
    @if (data$ | async; as data) {
      <app-page-header [title]="isEditMode ? 'Modifier' : 'Ajouter'" [back]="['/shared-expenses', data.group.id]" [subtitle]="data.group.name"></app-page-header>
      <main class="page space-y-4 !pb-10 pt-3">
        @if (!isEditMode) {
          <div class="segmented">
            <button class="segment" [class.segment-on]="expense.type !== 'repayment'" (click)="expense.type = 'expense'">Dépense</button>
            <button class="segment" [class.segment-on]="expense.type === 'repayment'"
                    (click)="expense.type = 'repayment'; expense.title = 'Remboursement'; expense.splitBetween = []">Remboursement</button>
          </div>
        }

        <div class="card space-y-4">
          @if (expense.type !== 'repayment') {
            <label class="block"><span class="label">Titre</span>
              <input class="field" [(ngModel)]="expense.title" placeholder="Courses, restaurant..." autocapitalize="sentences">
            </label>
          }
          <label class="block"><span class="label">Montant (€)</span>
            <input class="field !text-3xl font-bold" type="number" inputmode="decimal" step="0.01" [(ngModel)]="expense.amount" placeholder="0">
          </label>
        </div>

        <div>
          <span class="label">{{ expense.type === 'repayment' ? 'De (qui a remboursé)' : 'Payé par' }}</span>
          <div class="flex flex-wrap gap-2">
            @for (memberId of data.group.members; track memberId) {
              <button class="chip" [class.chip-on]="expense.paidBy === memberId" (click)="expense.paidBy = memberId">{{ data.memberNames[memberId] }}</button>
            }
          </div>
        </div>

        @if (expense.type === 'repayment') {
          <div>
            <span class="label">À (qui reçoit)</span>
            <div class="flex flex-wrap gap-2">
              @for (memberId of data.group.members; track memberId) {
                <button class="chip" [class.chip-on]="expense.splitBetween[0] === memberId" (click)="expense.splitBetween = [memberId]">{{ data.memberNames[memberId] }}</button>
              }
            </div>
          </div>
        } @else {
          <div>
            <div class="flex items-center justify-between">
              <span class="label">Partagé avec</span>
              <button class="min-h-11 px-2 text-sm font-semibold text-indigo-600" (click)="toggleAll(data.group.members)">
                {{ expense.splitBetween.length === data.group.members.length ? 'Tout décocher' : 'Tout cocher' }}
              </button>
            </div>
            <div class="list">
              @for (memberId of data.group.members; track memberId) {
                <button class="row" (click)="toggleMember(memberId)" role="checkbox" [attr.aria-checked]="expense.splitBetween.includes(memberId)">
                  <span class="min-w-0 flex-1 truncate font-medium">{{ data.memberNames[memberId] }}</span>
                  <span class="flex size-6 items-center justify-center rounded-full border-2"
                        [class]="expense.splitBetween.includes(memberId) ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300'">
                    @if (expense.splitBetween.includes(memberId)) { <lucide-icon [name]="CheckIcon" class="size-4"></lucide-icon> }
                  </span>
                </button>
              }
            </div>
          </div>
        }

        @if (!isEditMode && data.currentUser && expense.paidBy === data.currentUser.uid && expense.type !== 'repayment') {
          <label class="card flex min-h-16 items-center justify-between">
            <span><b>Ajouter à mes frais</b><span class="block text-xs text-slate-500">Compté dans mon budget du mois</span></span>
            <input type="checkbox" class="size-6 accent-indigo-600" [(ngModel)]="expense.addToPersonalExpenses">
          </label>
          @if (expense.addToPersonalExpenses) {
            <div class="card">
              <app-category-picker [categories]="data.categories" [(value)]="expense.personalCategoryId"></app-category-picker>
            </div>
          }
        }

        <button class="btn btn-primary" [disabled]="!isFormValid()" (click)="saveExpense(data.group.id!)">Enregistrer</button>
      </main>
    } @else {
      <app-loader [fullScreen]="true"></app-loader>
    }
  `
})
export class AddSharedExpenseComponent {
  private route = inject(ActivatedRoute);
  private sharedService = inject(SharedBudgetService);
  private authService = inject(AuthService);
  private budgetService = inject(BudgetService);
  private router = inject(Router);

  data$: Observable<{
    group: SharedGroup,
    memberNames: { [key: string]: string },
    currentUser: UserProfile | null,
    categories: Category[]
  }>;

  isEditMode = false;
  expenseId: string | null = null;

  expense: any = {
    title: '',
    amount: null,
    paidBy: '',
    splitBetween: [],
    date: new Date(),
    addToPersonalExpenses: false,
    personalCategoryId: '',
    type: 'expense'
  };

  readonly CheckIcon = Check;

  constructor() {
    this.data$ = this.route.params.pipe(
      switchMap(params => {
        const groupId = params['id'];
        this.expenseId = params['expenseId'] || null;
        this.isEditMode = !!this.expenseId;

        return combineLatest({
          group: this.sharedService.getGroup(groupId).pipe(take(1)),
          existingExpense: this.isEditMode ? this.sharedService.getSharedExpense(this.expenseId!).pipe(take(1)) : of(null)
        });
      }),
      switchMap(({ group, existingExpense }) => {
        if (!group) return of(null);

        if (existingExpense) {
          this.expense = { ...existingExpense };
        }

        const memberNames: { [key: string]: string } = {};
        const userQueries = group.members.map(m => this.sharedService.getUserProfile(m).pipe(take(1)));

        return combineLatest([
          combineLatest(userQueries),
          this.authService.user$.pipe(take(1))
        ]).pipe(
          switchMap(([profiles, currentUser]) => {
            profiles.forEach((p, index) => {
              if (p) {
                memberNames[group.members[index]] = p.displayName || p.email || group.members[index];
              } else {
                memberNames[group.members[index]] = group.members[index].substring(0, 5);
              }
            });

            // Init defaults
            if (!this.isEditMode && currentUser && !this.expense.paidBy) {
              this.expense.paidBy = currentUser.uid;
              this.expense.splitBetween = [...group.members];
            }

            const categories$ = currentUser ? this.budgetService.getCategories(currentUser.uid).pipe(take(1)) : of([]);

            return categories$.pipe(
              map(categories => ({
                group,
                memberNames,
                currentUser,
                categories
              }))
            );
          })
        );
      }),
      map(data => data as any)
    );
  }

  toggleMember(memberId: string) {
    const index = this.expense.splitBetween.indexOf(memberId);
    if (index > -1) {
      this.expense.splitBetween.splice(index, 1);
    } else {
      this.expense.splitBetween.push(memberId);
    }
  }

  toggleAll(allMembers: string[]) {
    if (this.expense.splitBetween.length === allMembers.length) {
      this.expense.splitBetween = [];
    } else {
      this.expense.splitBetween = [...allMembers];
    }
  }

  isFormValid() {
    if (this.expense.type === 'repayment') {
      return this.expense.amount > 0 && this.expense.paidBy && this.expense.splitBetween.length === 1 && this.expense.paidBy !== this.expense.splitBetween[0];
    }
    const baseValid = this.expense.title && this.expense.amount > 0 && this.expense.paidBy && this.expense.splitBetween.length > 0;
    if (this.expense.addToPersonalExpenses) {
      return baseValid && this.expense.personalCategoryId;
    }
    return baseValid;
  }

  async saveExpense(groupId: string) {
    if (!this.isFormValid()) return;

    if (this.isEditMode && this.expenseId) {
      await this.sharedService.updateSharedExpense(this.expenseId, {
        title: this.expense.title,
        amount: this.expense.amount,
        paidBy: this.expense.paidBy,
        splitBetween: this.expense.splitBetween,
        date: this.expense.date,
        type: this.expense.type || 'expense'
      });
    } else {
      await this.sharedService.addSharedExpense({
        ...this.expense,
        type: this.expense.type || 'expense',
        groupId
      });
    }

    this.router.navigate(['/shared-expenses', groupId]);
  }
}
