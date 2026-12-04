import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ConfirmService, ConfirmOptions } from '../services/confirm.service';

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div *ngIf="isOpen" class="fixed inset-0 z-[70] flex items-end justify-center p-3"
         style="padding-bottom: calc(env(safe-area-inset-bottom) + 0.75rem)">
      <div class="absolute inset-0 bg-slate-900/40" (click)="cancel()"></div>
      <div class="animate-sheet relative w-full max-w-sm rounded-3xl bg-white p-5 text-center shadow-xl" role="alertdialog" aria-modal="true">
        <h3 class="mb-2 text-lg font-bold">{{ options?.title }}</h3>
        <p class="mb-5 text-sm text-slate-500">{{ options?.message }}</p>
        <div class="flex flex-col gap-2">
          <button (click)="confirm()" class="btn text-white" [class]="options?.type === 'danger' ? 'bg-red-600' : 'bg-indigo-600'">
            {{ options?.confirmText || 'Confirmer' }}
          </button>
          <button (click)="cancel()" class="btn btn-plain">{{ options?.cancelText || 'Annuler' }}</button>
        </div>
      </div>
    </div>
  `
})
export class ConfirmDialogComponent implements OnInit {
  isOpen = false;
  options: ConfirmOptions | null = null;
  private resolveCallback: ((result: boolean) => void) | null = null;

  constructor(private confirmService: ConfirmService) {}

  ngOnInit() {
    this.confirmService.confirm$.subscribe(({ options, resolve }) => {
      this.options = options;
      this.resolveCallback = resolve;
      this.isOpen = true;
    });
  }

  confirm() {
    this.isOpen = false;
    if (this.resolveCallback) this.resolveCallback(true);
  }

  cancel() {
    this.isOpen = false;
    if (this.resolveCallback) this.resolveCallback(false);
  }
}
