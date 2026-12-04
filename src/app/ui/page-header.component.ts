import { Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ChevronLeft, LucideAngularModule } from 'lucide-angular';

// Grand titre façon iOS, sous l'encoche. Les boutons d'action sont projetés à droite.
@Component({
  selector: 'app-page-header',
  standalone: true,
  imports: [RouterLink, LucideAngularModule],
  template: `
    <header class="sticky top-0 z-20 bg-slate-100/90 backdrop-blur-xl" style="padding-top: env(safe-area-inset-top)">
      <div class="mx-auto max-w-xl px-4">
        @if (back) {
          <a [routerLink]="back" class="-ml-2 flex min-h-11 w-fit items-center pr-3 font-medium text-indigo-600">
            <lucide-icon [name]="BackIcon" class="size-6"></lucide-icon>Retour
          </a>
        }
        <div class="flex min-h-14 items-center justify-between gap-3 pb-1" [class.pt-3]="!back">
          <div class="min-w-0">
            <h1 class="truncate text-3xl font-bold tracking-tight">{{ title }}</h1>
            @if (subtitle) {
              <p class="truncate text-sm text-slate-500">{{ subtitle }}</p>
            }
          </div>
          <div class="flex shrink-0 items-center"><ng-content></ng-content></div>
        </div>
      </div>
    </header>
  `,
})
export class PageHeaderComponent {
  @Input({ required: true }) title!: string;
  @Input() subtitle = '';
  @Input() back: string | unknown[] | null = null;
  readonly BackIcon = ChevronLeft;
}
