import { Component, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { LogIn, LucideAngularModule } from 'lucide-angular';
import { AuthService } from '../services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [LucideAngularModule],
  template: `
    <div class="mx-auto flex min-h-dvh max-w-sm flex-col justify-between px-6"
         style="padding-top: env(safe-area-inset-top); padding-bottom: calc(env(safe-area-inset-bottom) + 1.5rem)">
      <div class="flex flex-1 flex-col items-center justify-center text-center">
        <img src="apple-touch-icon.png" alt="" class="mb-5 size-24 rounded-[1.75rem] shadow-lg shadow-indigo-600/20">
        <h1 class="text-3xl font-bold tracking-tight">Budget & Foyer</h1>
        <p class="mt-2 text-slate-500">Vos comptes et la maison, au même endroit.</p>
      </div>
      @if (isBrowser) {
        <button (click)="login()" class="btn btn-primary">
          <lucide-icon [name]="LogInIcon" class="size-5"></lucide-icon>
          Se connecter avec Google
        </button>
      }
    </div>
  `
})
export class LoginComponent {
  private authService = inject(AuthService);
  private router = inject(Router);
  private platformId = inject(PLATFORM_ID);

  isBrowser = isPlatformBrowser(this.platformId);
  readonly LogInIcon = LogIn;

  async login() {
    if (!this.isBrowser) return;
    try {
      await this.authService.loginWithGoogle();
      this.router.navigate(['/dashboard']);
    } catch (error: any) {
      console.error('Login error', error);
      alert(error.message || 'Une erreur est survenue lors de la connexion.');
    }
  }
}
