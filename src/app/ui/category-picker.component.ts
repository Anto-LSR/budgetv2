import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Category } from '../models/budget.models';

@Component({
  selector: 'app-category-picker',
  standalone: true,
  imports: [FormsModule],
  template: `
    <span class="label">Catégorie</span>
    @if (categories.length > 9) {
      <input type="search" class="field mb-2" placeholder="Rechercher une catégorie" [(ngModel)]="query"
             [ngModelOptions]="{ standalone: true }" enterkeyhint="search">
    }
    <div class="grid max-h-60 grid-cols-3 gap-2 overflow-y-auto p-0.5">
      @for (cat of filtered; track cat.id) {
        <button type="button" (click)="valueChange.emit(cat.id!)" [attr.aria-pressed]="value === cat.id"
                class="flex min-w-0 flex-col items-center gap-1 rounded-2xl bg-slate-100 p-2 active:scale-95"
                [class.ring-2]="value === cat.id" [class.ring-indigo-600]="value === cat.id"
                [class.bg-indigo-50]="value === cat.id">
          <span class="avatar !size-8 text-sm" [style.background-color]="cat.color">{{ cat.name.substring(0, 1) }}</span>
          <span class="w-full truncate text-center text-xs font-semibold text-slate-600">{{ cat.name }}</span>
        </button>
      } @empty {
        <p class="col-span-3 py-4 text-center text-sm text-slate-400">Aucune catégorie trouvée</p>
      }
    </div>
  `,
})
export class CategoryPickerComponent {
  @Input() categories: Category[] = [];
  @Input() value: string | undefined = '';
  @Output() valueChange = new EventEmitter<string>();
  query = '';

  get filtered() {
    const q = this.query.trim().toLowerCase();
    return q ? this.categories.filter(c => c.name.toLowerCase().includes(q)) : this.categories;
  }
}
