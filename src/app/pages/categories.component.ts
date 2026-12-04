import { Component, inject, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LucideAngularModule, Plus } from 'lucide-angular';
import { Observable, of } from 'rxjs';
import { LoaderComponent } from '../components/loader.component';
import { Category } from '../models/budget.models';
import { BudgetService } from '../services/budget.service';
import { PageHeaderComponent } from '../ui/page-header.component';
import { SheetComponent } from '../ui/sheet.component';
import { ToastService } from '../ui/toast.service';

@Component({
  selector: 'app-categories',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, LoaderComponent, PageHeaderComponent, SheetComponent],
  template: `
    <app-page-header title="Catégories" back="/dashboard"></app-page-header>
    <main class="page pt-3">
      @if (categories$ | async; as categories) {
        @if (categories.length) {
          <div class="list">
            @for (cat of categories; track cat.id) {
              <div class="row">
                <span class="avatar" [style.background-color]="cat.color">{{ cat.name.substring(0, 1) }}</span>
                <span class="min-w-0 flex-1 truncate font-semibold">{{ cat.name }}</span>
              </div>
            }
          </div>
        } @else {
          <p class="empty">Aucune catégorie.</p>
        }
      } @else {
        <app-loader></app-loader>
      }
    </main>

    <button class="fab" (click)="open = true" aria-label="Nouvelle catégorie">
      <lucide-icon [name]="PlusIcon" class="size-7"></lucide-icon>
    </button>

    <app-sheet [open]="open" title="Nouvelle catégorie" (closed)="open = false">
      <input class="field" placeholder="Nom de la catégorie" [(ngModel)]="name" autocapitalize="sentences">
      <div class="flex flex-wrap justify-between gap-2">
        @for (c of colors; track c) {
          <button type="button" class="size-10 rounded-full" [style.background-color]="c" (click)="color = c"
                  [class.ring-4]="color === c" [class.ring-slate-300]="color === c" [attr.aria-label]="'Couleur ' + c"></button>
        }
      </div>
      <button class="btn btn-primary" [disabled]="!name.trim()" (click)="add()">Ajouter</button>
    </app-sheet>
  `
})
export class CategoriesComponent {
  private budgetService = inject(BudgetService);
  private toast = inject(ToastService);

  readonly PlusIcon = Plus;
  readonly colors = ['#4f46e5', '#ef4444', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4'];

  open = false;
  name = '';
  color = this.colors[0];

  categories$: Observable<Category[]> = isPlatformBrowser(inject(PLATFORM_ID)) ? this.budgetService.getCategories('') : of([]);

  async add() {
    const added = await this.toast.run(() => this.budgetService.addCategory({
      name: this.name.trim(), color: this.color, icon: 'tag', userId: ''
    }));
    if (added) {
      this.name = '';
      this.open = false;
    }
  }
}
