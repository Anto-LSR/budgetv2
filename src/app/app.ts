import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { ConfirmDialogComponent } from './components/confirm-dialog.component';
import { TabBarComponent } from './ui/tab-bar.component';
import { ToastService } from './ui/toast.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, ConfirmDialogComponent, TabBarComponent],
  template: `
    <router-outlet></router-outlet>
    @if (showTabs()) {
      <app-tab-bar></app-tab-bar>
    }
    @if (toast.message()) {
      <div role="status" class="pointer-events-none fixed inset-x-4 z-[60] flex justify-center"
           style="bottom: calc(env(safe-area-inset-bottom) + 5rem)">
        <p class="rounded-2xl bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-xl">{{ toast.message() }}</p>
      </div>
    }
    <app-confirm-dialog></app-confirm-dialog>
  `,
})
export class App {
  readonly toast = inject(ToastService);
  private router = inject(Router);

  // Pas de barre d'onglets sur la connexion, l'invitation et les formulaires plein écran.
  readonly showTabs = toSignal(
    this.router.events.pipe(
      filter(e => e instanceof NavigationEnd),
      map(e => !/^\/(login|add-expense|shared-expenses\/join|shared-expenses\/[^/]+\/(add|edit))/.test(e.urlAfterRedirects)),
    ),
    { initialValue: false },
  );
}
