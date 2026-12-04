import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LucideAngularModule, ChevronLeft, Plus, Trash2, Copy, Check, HandCoins, Archive, ArchiveRestore, Crown, X } from 'lucide-angular';
import { ActivatedRoute, Router } from '@angular/router';
import { SharedBudgetService } from '../services/shared-budget.service';
import { AuthService } from '../services/auth.service';
import { ConfirmService } from '../services/confirm.service';
import { Observable, switchMap, of, combineLatest, map, take, tap } from 'rxjs';
import { SharedGroup, SharedExpense, UserProfile, Settlement } from '../models/budget.models';

import { PageHeaderComponent } from '../ui/page-header.component';
import { LoaderComponent } from '../components/loader.component';

@Component({
  selector: 'app-shared-expense-details',
  standalone: true,
  imports: [CommonModule, LucideAngularModule, LoaderComponent, PageHeaderComponent],
  template: `
    @if (data$ | async; as data) {
      <app-page-header [title]="data.group.name" back="/shared-expenses" [subtitle]="data.group.members.length + ' membre(s)'"></app-page-header>
      <main class="page pt-3">
        @if (!data.group.archivedBy?.includes(userId)) {
          <div class="grid grid-cols-2 gap-2">
            <button class="btn btn-soft" (click)="copyInviteLink()">
              <lucide-icon [name]="copied ? CheckIcon : CopyIcon" class="size-4"></lucide-icon>{{ copied ? 'Lien copié' : 'Inviter' }}
            </button>
            <button class="btn btn-plain" (click)="archiveGroup(data.group.id!)">
              <lucide-icon [name]="ArchiveIcon" class="size-4"></lucide-icon>Archiver
            </button>
          </div>
        } @else {
          <button class="btn btn-soft" (click)="unarchiveGroup(data.group.id!)">
            <lucide-icon [name]="ArchiveRestoreIcon" class="size-4"></lucide-icon>Désarchiver
          </button>
        }

        <h2 class="section-title">Équilibre</h2>
        <div class="list">
          @for (memberId of data.group.members; track memberId) {
            <div class="row">
              <span class="avatar" [style.background-color]="userColors[memberId]">
                @if (memberId === data.group.createdBy) {
                  <lucide-icon [name]="CrownIcon" class="size-5"></lucide-icon>
                } @else {
                  {{ (data.memberNames[memberId] || '?')[0].toUpperCase() }}
                }
              </span>
              <span class="min-w-0 flex-1 truncate font-semibold">{{ data.memberNames[memberId] }}</span>
              <span class="whitespace-nowrap font-semibold tabular-nums"
                    [class]="data.balances[memberId] >= -0.01 ? 'text-emerald-600' : 'text-red-600'">
                {{ data.balances[memberId] > 0.01 ? '+' : '' }}{{ data.balances[memberId] | number:'1.2-2' }} €
              </span>
              @if (data.group.createdBy === userId && memberId !== userId) {
                <button class="icon-btn -mr-3" (click)="removeMember(data.group.id!, memberId)" aria-label="Retirer du groupe">
                  <lucide-icon [name]="XIcon" class="size-4"></lucide-icon>
                </button>
              }
            </div>
          }
        </div>

        <h2 class="section-title">Remboursements à faire</h2>
        @for (settlement of data.settlements; track settlement.from + settlement.to) {
          <div class="card mb-2">
            <p class="mb-3">
              <b>{{ data.memberNames[settlement.from] }}</b> doit
              <b class="tabular-nums text-indigo-600">{{ settlement.amount | number:'1.2-2' }} €</b>
              à <b>{{ data.memberNames[settlement.to] }}</b>
            </p>
            <button class="btn btn-soft" (click)="validateRepayment(data.group.id!, settlement)">Marquer comme remboursé</button>
          </div>
        } @empty {
          <p class="card text-center text-sm text-slate-500">Tout est équilibré ✨</p>
        }

        <h2 class="section-title">Dépenses ({{ data.expenses.length }})</h2>
        @if (data.expenses.length) {
          <div class="list">
            @for (expense of data.expenses; track expense.id) {
              <div class="flex items-center">
                <button class="row min-w-0 flex-1"
                        (click)="expense.type !== 'repayment' && router.navigate(['/shared-expenses', data.group.id, 'edit', expense.id])">
                  <span class="avatar" [class.bg-emerald-500]="expense.type === 'repayment'"
                        [style.background-color]="expense.type !== 'repayment' ? userColors[expense.paidBy] : null">
                    @if (expense.type === 'repayment') {
                      <lucide-icon [name]="HandCoinsIcon" class="size-5"></lucide-icon>
                    } @else {
                      {{ (data.memberNames[expense.paidBy] || '?')[0].toUpperCase() }}
                    }
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="block truncate font-semibold">{{ expense.type === 'repayment' ? 'Remboursement' : expense.title }}</span>
                    <span class="block truncate text-xs text-slate-500">
                      @if (expense.type === 'repayment') {
                        {{ data.memberNames[expense.paidBy] || '?' }} → {{ data.memberNames[expense.splitBetween[0]] || '?' }}
                      } @else {
                        Payé par {{ data.memberNames[expense.paidBy] || '?' }}
                      }
                      · {{ expense.date | date:'d MMM' }}
                    </span>
                  </span>
                  <span class="whitespace-nowrap font-semibold tabular-nums">{{ expense.amount | number:'1.2-2' }} €</span>
                </button>
                <button class="icon-btn mr-1" (click)="deleteExpense(expense.id!)" aria-label="Supprimer">
                  <lucide-icon [name]="TrashIcon" class="size-4"></lucide-icon>
                </button>
              </div>
            }
          </div>
        } @else {
          <p class="empty">Aucune dépense pour le moment.</p>
        }
      </main>

      <button class="fab" (click)="router.navigate(['/shared-expenses', data.group.id, 'add'])" aria-label="Ajouter une dépense">
        <lucide-icon [name]="PlusIcon" class="size-7"></lucide-icon>
      </button>
    } @else {
      <app-loader [fullScreen]="true" message="Chargement du groupe..."></app-loader>
    }
  `
})
export class SharedExpenseDetailsComponent {
  private route = inject(ActivatedRoute);
  private sharedService = inject(SharedBudgetService);
  private authService = inject(AuthService);
  private confirmService = inject(ConfirmService);
  readonly router = inject(Router);

  data$: Observable<{
    group: SharedGroup,
    expenses: SharedExpense[],
    balances: { [key: string]: number },
    settlements: Settlement[],
    memberNames: { [key: string]: string }
  }>;

  copied = false;

  readonly ChevronLeftIcon = ChevronLeft;
  readonly PlusIcon = Plus;
  readonly TrashIcon = Trash2;
  readonly CopyIcon = Copy;
  readonly CheckIcon = Check;
  readonly ArchiveIcon = Archive;
  readonly ArchiveRestoreIcon = ArchiveRestore;
  readonly HandCoinsIcon = HandCoins;
  readonly CrownIcon = Crown;
  readonly XIcon = X;

  userId: string = '';

  userColors: { [key: string]: string } = {};
  private availableColors = [
    '#4f46e5', // indigo-600
    '#059669', // emerald-600
    '#dc2626', // red-600
    '#ea580c', // orange-600
    '#d97706', // amber-600
    '#7c3aed', // violet-600
    '#2563eb', // blue-600
    '#db2777', // pink-600
    '#0891b2'  // cyan-600
  ];

  constructor() {
    this.authService.user$.subscribe(user => {
      if (user) this.userId = user.uid;
    });
    this.data$ = this.route.params.pipe(
      switchMap(params => {
        const groupId = params['id'];
        return combineLatest({
          group: this.sharedService.getGroup(groupId),
          expenses: this.sharedService.getSharedExpenses(groupId)
        });
      }),
      switchMap(({ group, expenses }) => {
        if (!group) return of(null);

        // Récupérer les noms des membres (simulé ou via une collection users)
        // Pour cet exercice, on va faire un mock si les profils ne sont pas chargés
        const memberNames: { [key: string]: string } = {};

        // Dans un vrai cas, on ferait des getDoc pour chaque membre ou on aurait une collection users
        // Ici on simplifie en utilisant les UIDs ou des noms par défaut
        group.members.forEach(m => {
          memberNames[m] = m.substring(0, 5); // Fallback
        });

        // Tentative de récupérer les vrais noms depuis la collection 'users'
        const userQueries = group.members.map(m => this.sharedService.getUserProfile(m).pipe(take(1)));

        return combineLatest(userQueries).pipe(
          map(profiles => {
            profiles.forEach((p, index) => {
              if (p) {
                memberNames[group.members[index]] = p.displayName || p.email || group.members[index];
              }
            });

            const balances = this.sharedService.calculateBalance(group.members, expenses);

            // Assigner des couleurs aux membres
            const userColors: { [key: string]: string } = {};
            group.members.forEach((m, i) => {
              if (m === this.userId) {
                userColors[m] = '#4f46e5'; // Toujours indigo pour l'utilisateur actuel
              } else {
                // Éviter d'utiliser la couleur de l'utilisateur actuel pour les autres si possible
                const colorIndex = (i + 1) % this.availableColors.length;
                userColors[m] = this.availableColors[colorIndex === 0 ? 1 : colorIndex];
              }
            });
            this.userColors = userColors;

            this.memberNamesFallback = memberNames;
            return {
              group,
              expenses,
              balances,
              settlements: this.sharedService.calculateSettlements(balances),
              memberNames
            };
          })
        );
      }),
      map(data => data as any)
    );
  }

  async deleteExpense(id: string) {
    const confirmed = await this.confirmService.confirm({
      title: 'Supprimer l\'élément',
      message: 'Êtes-vous sûr de vouloir supprimer cet élément ?',
      confirmText: 'Supprimer',
      type: 'danger'
    });

    if (confirmed) {
      await this.sharedService.deleteSharedExpense(id);
    }
  }

  async validateRepayment(groupId: string, settlement: Settlement) {
    const confirmed = await this.confirmService.confirm({
      title: 'Confirmer le remboursement',
      message: `Confirmer le remboursement de ${settlement.amount.toFixed(2)}€ de ${this.memberNamesFallback[settlement.from]} à ${this.memberNamesFallback[settlement.to]} ?`,
      confirmText: 'Confirmer'
    });

    if (confirmed) {
      await this.sharedService.addRepayment(groupId, settlement.from, settlement.to, settlement.amount);
    }
  }

  // Stockage temporaire des noms pour la boîte de dialogue de confirmation
  private memberNamesFallback: { [key: string]: string } = {};

  async archiveGroup(groupId: string) {
    const confirmed = await this.confirmService.confirm({
      title: 'Archiver le groupe',
      message: 'Le groupe sera déplacé dans vos archives. Vous pourrez le réactiver plus tard. Les autres membres continueront à le voir.',
      confirmText: 'Archiver'
    });

    if (confirmed) {
      if (this.userId) {
        await this.sharedService.archiveGroup(groupId, this.userId);
        this.router.navigate(['/shared-expenses']);
      }
    }
  }

  unarchiveGroup(groupId: string) {
    if (this.userId) {
      this.sharedService.unarchiveGroup(groupId, this.userId);
    }
  }

  async removeMember(groupId: string, memberId: string) {
    const confirmed = await this.confirmService.confirm({
      title: 'Supprimer un membre',
      message: 'Êtes-vous sûr de vouloir retirer ce membre du groupe ?',
      confirmText: 'Supprimer',
      cancelText: 'Annuler',
      type: 'danger'
    });

    if (confirmed) {
      try {
        await this.sharedService.removeMember(groupId, memberId);
      } catch (error: any) {
        alert(error.message || 'Une erreur est survenue lors de la suppression du membre.');
      }
    }
  }

  copyInviteLink() {
    const groupId = this.route.snapshot.params['id'];
    const url = `${window.location.origin}/shared-expenses/join/${groupId}`;
    navigator.clipboard.writeText(url).then(() => {
      this.copied = true;
      setTimeout(() => this.copied = false, 2000);
    });
  }
}
