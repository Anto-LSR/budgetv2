import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { SharedBudgetService } from '../services/shared-budget.service';
import { AuthService } from '../services/auth.service';
import { take } from 'rxjs';

@Component({
  selector: 'app-join-group',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="flex min-h-dvh items-center justify-center p-6 text-center">
      <div class="card w-full max-w-sm !p-8">
        <h1 class="mb-2 text-2xl font-bold">Rejoindre le groupe</h1>
        <p class="mb-6 text-slate-500">Ajout en cours…</p>
        <div class="mx-auto size-9 animate-spin rounded-full border-4 border-slate-200 border-t-indigo-600"></div>
      </div>
    </div>
  `
})
export class JoinGroupComponent {
  private route = inject(ActivatedRoute);
  private sharedService = inject(SharedBudgetService);
  private authService = inject(AuthService);
  private router = inject(Router);

  constructor() {
    this.join();
  }

  async join() {
    const groupId = this.route.snapshot.params['id'];
    this.authService.user$.pipe(take(1)).subscribe(async user => {
      if (user) {
        await this.sharedService.joinGroup(groupId, user.uid);
        this.router.navigate(['/shared-expenses', groupId]);
      } else {
        // Rediriger vers le login s'il n'est pas connecté, puis il reviendra ici
        this.router.navigate(['/login'], { queryParams: { returnUrl: window.location.pathname } });
      }
    });
  }
}
