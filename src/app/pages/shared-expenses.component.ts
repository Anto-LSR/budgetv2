import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LucideAngularModule, Plus, Archive, ArchiveRestore } from 'lucide-angular';
import { Router } from '@angular/router';
import { SharedBudgetService } from '../services/shared-budget.service';
import { AuthService } from '../services/auth.service';
import { Observable, switchMap, of, BehaviorSubject, combineLatest } from 'rxjs';
import { SharedGroup } from '../models/budget.models';
import { FormsModule } from '@angular/forms';

import { PageHeaderComponent } from '../ui/page-header.component';
import { SheetComponent } from '../ui/sheet.component';
import { LoaderComponent } from '../components/loader.component';

@Component({
  selector: 'app-shared-expenses',
  standalone: true,
  imports: [CommonModule, LucideAngularModule, FormsModule, LoaderComponent, PageHeaderComponent, SheetComponent],
  template: `
    <app-page-header title="Partagé" subtitle="Les comptes à plusieurs"></app-page-header>
    <main class="page pt-3">
      <div class="segmented mb-4">
        <button class="segment" [class.segment-on]="!showArchived" (click)="showArchived = false">Actifs</button>
        <button class="segment" [class.segment-on]="showArchived" (click)="showArchived = true">Archivés</button>
      </div>

      @if (groups$ | async; as groups) {
        @if (groups.length) {
          <div class="list">
            @for (group of groups; track group.id) {
              <div class="flex items-center">
                <button class="row min-w-0 flex-1" (click)="goToGroup(group.id!)">
                  <span class="avatar bg-indigo-500">{{ group.name.substring(0, 1).toUpperCase() }}</span>
                  <span class="min-w-0 flex-1">
                    <span class="block truncate font-semibold">{{ group.name }}</span>
                    <span class="block text-xs text-slate-500">{{ group.members.length }} membre(s)</span>
                  </span>
                </button>
                <button class="icon-btn mr-2" (click)="showArchived ? unarchiveGroup(group.id!) : archiveGroup(group.id!)"
                        [attr.aria-label]="showArchived ? 'Réactiver' : 'Archiver'">
                  <lucide-icon [name]="showArchived ? ArchiveRestoreIcon : ArchiveIcon" class="size-5"></lucide-icon>
                </button>
              </div>
            }
          </div>
        } @else {
          <p class="empty">{{ showArchived ? 'Aucun groupe archivé.' : 'Aucun groupe. Touchez + pour en créer un.' }}</p>
        }
      } @else {
        <app-loader></app-loader>
      }
    </main>

    <button class="fab" (click)="showCreateModal = true" aria-label="Nouveau groupe">
      <lucide-icon [name]="PlusIcon" class="size-7"></lucide-icon>
    </button>

    <app-sheet [open]="showCreateModal" title="Nouveau groupe" (closed)="showCreateModal = false">
      <input class="field" [(ngModel)]="newGroupName" placeholder="Maison, vacances..." autocapitalize="sentences">
      <button class="btn btn-primary" [disabled]="!newGroupName.trim()" (click)="createGroup()">Créer le groupe</button>
    </app-sheet>
  `
})
export class SharedExpensesComponent {
  private sharedService = inject(SharedBudgetService);
  private authService = inject(AuthService);
  private router = inject(Router);

  showArchived$ = new BehaviorSubject<boolean>(false);
  groups$: Observable<SharedGroup[]>;
  showCreateModal = false;
  newGroupName = '';

  get showArchived() { return this.showArchived$.value; }
  set showArchived(value: boolean) { this.showArchived$.next(value); }

  readonly PlusIcon = Plus;
  readonly ArchiveIcon = Archive;
  readonly ArchiveRestoreIcon = ArchiveRestore;

  constructor() {
    this.groups$ = combineLatest([
      this.authService.user$,
      this.showArchived$
    ]).pipe(
      switchMap(([user, showArchived]) => {
        if (user) {
          return this.sharedService.getGroups(user.uid, showArchived);
        }
        return of([]);
      })
    );
  }

  async unarchiveGroup(groupId: string) {
    const user = await new Promise<any>(resolve => this.authService.user$.subscribe(resolve));
    if (user) {
      await this.sharedService.unarchiveGroup(groupId, user.uid);
    }
  }

  async archiveGroup(groupId: string) {
    const user = await new Promise<any>(resolve => this.authService.user$.subscribe(resolve));
    if (user) {
      await this.sharedService.archiveGroup(groupId, user.uid);
    }
  }

  async createGroup() {
    const user = await new Promise<any>(resolve => this.authService.user$.subscribe(resolve));
    if (user && this.newGroupName) {
      const doc = await this.sharedService.createGroup(this.newGroupName, user.uid);
      this.showCreateModal = false;
      this.newGroupName = '';
      this.router.navigate(['/shared-expenses', doc.id]);
    }
  }

  goToGroup(groupId: string) {
    this.router.navigate(['/shared-expenses', groupId]);
  }
}
