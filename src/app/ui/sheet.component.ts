import { Component, EventEmitter, Input, Output } from '@angular/core';
import { LucideAngularModule, X } from 'lucide-angular';

// Feuille qui monte du bas, à portée de pouce.
@Component({
  selector: 'app-sheet',
  standalone: true,
  imports: [LucideAngularModule],
  template: `
    @if (open) {
      <div class="fixed inset-0 z-50 flex items-end justify-center">
        <div class="absolute inset-0 bg-slate-900/40" (click)="closed.emit()"></div>
        <div class="animate-sheet relative flex max-h-[90dvh] w-full max-w-xl flex-col rounded-t-3xl bg-white shadow-2xl"
             role="dialog" aria-modal="true" [attr.aria-label]="title">
          <div class="flex items-center justify-between gap-3 py-2 pl-5 pr-2">
            <h2 class="truncate text-lg font-bold">{{ title }}</h2>
            <button type="button" class="icon-btn" (click)="closed.emit()" aria-label="Fermer">
              <lucide-icon [name]="CloseIcon" class="size-5"></lucide-icon>
            </button>
          </div>
          <div class="space-y-4 overflow-y-auto overscroll-contain px-5 pt-1"
               style="padding-bottom: calc(env(safe-area-inset-bottom) + 1.25rem)">
            <ng-content></ng-content>
          </div>
        </div>
      </div>
    }
  `,
})
export class SheetComponent {
  @Input() open = false;
  @Input() title = '';
  @Output() closed = new EventEmitter<void>();
  readonly CloseIcon = X;
}
