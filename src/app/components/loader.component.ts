import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-loader',
  standalone: true,
  template: `
    <div class="flex flex-col items-center justify-center gap-3 p-8" [class.min-h-dvh]="fullScreen" role="status">
      <div class="size-9 animate-spin rounded-full border-4 border-slate-200 border-t-indigo-600"></div>
      @if (message) {
        <p class="text-sm font-medium text-slate-500">{{ message }}</p>
      }
    </div>
  `,
})
export class LoaderComponent {
  @Input() fullScreen = false;
  @Input() message = 'Chargement...';
}
