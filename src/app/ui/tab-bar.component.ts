import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { House, LucideAngularModule, Users, Wallet } from 'lucide-angular';

@Component({
  selector: 'app-tab-bar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, LucideAngularModule],
  template: `
    <nav class="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/90 backdrop-blur-xl"
         style="padding-bottom: env(safe-area-inset-bottom)">
      <div class="mx-auto flex max-w-xl">
        @for (tab of tabs; track tab.link) {
          <a [routerLink]="tab.link" routerLinkActive="!text-indigo-600"
             class="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-slate-400">
            <lucide-icon [name]="tab.icon" class="size-6"></lucide-icon>
            <span class="text-[11px] font-semibold">{{ tab.label }}</span>
          </a>
        }
      </div>
    </nav>
  `,
})
export class TabBarComponent {
  readonly tabs = [
    { link: '/dashboard', label: 'Budget', icon: Wallet },
    { link: '/shared-expenses', label: 'Partagé', icon: Users },
    { link: '/foyer', label: 'Foyer', icon: House },
  ];
}
