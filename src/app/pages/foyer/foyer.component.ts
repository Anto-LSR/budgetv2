import { Component, inject, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { BellRing, LucideAngularModule, Settings, Zap } from 'lucide-angular';
import { distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { LoaderComponent } from '../../components/loader.component';
import { AuthService } from '../../services/auth.service';
import { ConfirmService } from '../../services/confirm.service';
import { EnergyService } from '../../services/energy.service';
import { HouseholdService } from '../../services/household.service';
import { SharedBudgetService } from '../../services/shared-budget.service';
import { PageHeaderComponent } from '../../ui/page-header.component';
import { SheetComponent } from '../../ui/sheet.component';
import { ToastService } from '../../ui/toast.service';
import { RemindersComponent } from './reminders.component';
import { ShoppingComponent } from './shopping.component';
import { TasksComponent } from './tasks.component';
import { TodosComponent } from './todos.component';

type Section = 'courses' | 'afaire' | 'fait' | 'rappels' | 'entretien';

@Component({
  selector: 'app-foyer',
  standalone: true,
  imports: [CommonModule, RouterLink, LucideAngularModule, LoaderComponent, PageHeaderComponent, SheetComponent,
    ShoppingComponent, TodosComponent, TasksComponent, RemindersComponent],
  template: `
    @if (state(); as state) {
      @if (state.household; as household) {
        <app-page-header title="Foyer" [subtitle]="household.name">
          @if (state.energy) {
            <a class="icon-btn relative" routerLink="/foyer/energie"
               [attr.aria-label]="energyStatus()?.attention ? 'Énergie (écart à surveiller)' : 'Énergie'">
              <lucide-icon [name]="ZapIcon" class="size-6"></lucide-icon>
              @if (energyStatus()?.attention) {
                <span class="absolute right-2.5 top-2.5 size-2.5 rounded-full bg-amber-500 ring-2 ring-slate-100"></span>
              }
            </a>
          }
          <button class="icon-btn" (click)="settings = true" aria-label="Notifications et réglages">
            <lucide-icon [name]="SettingsIcon" class="size-6"></lucide-icon>
          </button>
        </app-page-header>
        <main class="page pt-2">
          <div class="segmented mb-4">
            @for (s of sections; track s.id) {
              <button class="segment !px-1 !text-[13px]" [class.segment-on]="section === s.id" (click)="show(s.id)">{{ s.label }}</button>
            }
          </div>
          @switch (section) {
            @case ('courses') { <app-shopping [household]="household"></app-shopping> }
            @case ('afaire') { <app-todos></app-todos> }
            @case ('fait') { <app-tasks kind="routine"></app-tasks> }
            @case ('rappels') { <app-reminders></app-reminders> }
            @case ('entretien') { <app-tasks kind="maintenance"></app-tasks> }
          }
        </main>

        <app-sheet [open]="settings" title="Notifications" (closed)="settings = false">
          @if (ntfy(); as ntfy) {
            <p class="text-sm text-slate-600">À faire une seule fois sur votre téléphone :</p>
            <ol class="list-decimal space-y-1 pl-5 text-sm text-slate-600">
              <li>Installez l’application <b>ntfy</b> depuis l’App Store.</li>
              <li>Copiez votre canal ci-dessous.</li>
              <li>Dans ntfy, touchez <b>+</b>, collez-le et validez. Autorisez les notifications.</li>
              <li>Revenez ici et envoyez un test.</li>
            </ol>
            <p class="select-all break-all rounded-2xl bg-slate-100 p-3 font-mono text-sm">{{ ntfy.topic }}</p>
            <p class="px-1 text-xs text-slate-500">Ce canal est personnel : ne le partagez pas. Serveur : {{ ntfy.server }}</p>
            <button class="btn btn-primary" (click)="copy(ntfy.topic)">Copier mon canal</button>
            <button class="btn btn-soft" (click)="test()">
              <lucide-icon [name]="BellIcon" class="size-5"></lucide-icon>Envoyer une notification de test
            </button>
          }
          <hr class="border-slate-100">
          <button class="btn btn-danger" (click)="leave()">Changer de groupe foyer</button>
        </app-sheet>
      } @else {
        <app-page-header title="Foyer" subtitle="La maison, à plusieurs"></app-page-header>
        <main class="page pt-3">
          <p class="mb-3 px-1 text-slate-600">Quel groupe est votre foyer ? Ses membres partageront les courses, les rappels et l’entretien.</p>
          @if (groups(); as groups) {
            @if (groups.length) {
              <div class="list">
                @for (group of groups; track group.id) {
                  <button class="row" (click)="choose(group.id!)">
                    <span class="avatar bg-indigo-500">{{ group.name.substring(0, 1).toUpperCase() }}</span>
                    <span class="min-w-0 flex-1">
                      <span class="block truncate font-semibold">{{ group.name }}</span>
                      <span class="block text-xs text-slate-500">{{ group.members.length }} membre(s)</span>
                    </span>
                  </button>
                }
              </div>
            } @else {
              <p class="empty">Créez d’abord un groupe dans l’onglet Partagé.</p>
              <a routerLink="/shared-expenses" class="btn btn-primary mt-3">Aller à Partagé</a>
            }
          }
        </main>
      }
    } @else {
      <app-loader [fullScreen]="true"></app-loader>
    }
  `,
})
export class FoyerComponent {
  private service = inject(HouseholdService);
  private shared = inject(SharedBudgetService);
  private auth = inject(AuthService);
  private confirm = inject(ConfirmService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly SettingsIcon = Settings;
  readonly BellIcon = BellRing;
  readonly ZapIcon = Zap;
  readonly sections: { id: Section; label: string }[] = [
    { id: 'courses', label: 'Courses' },
    { id: 'afaire', label: 'À faire' },
    { id: 'fait', label: 'Fait le…' },
    { id: 'rappels', label: 'Rappels' },
    { id: 'entretien', label: 'Entretien' },
  ];

  section: Section = (inject(ActivatedRoute).snapshot.queryParamMap.get('onglet') as Section) || 'courses';
  settings = false;

  state = toSignal(this.service.household());
  groups = toSignal(this.isBrowser
    ? this.auth.user$.pipe(switchMap(user => user ? this.shared.getGroups(user.uid) : of([])))
    : of([]));
  ntfy = toSignal(this.service.notifications());
  // Seulement pour le foyer qui a le suivi énergie : les autres n'appellent jamais ces routes.
  private energy = inject(EnergyService);
  energyStatus = toSignal(toObservable(this.state).pipe(
    map(state => !!state?.energy),
    distinctUntilChanged(),
    switchMap(enabled => (enabled ? this.energy.status() : of(null))),
  ));

  show(section: Section) {
    this.section = section;
    this.router.navigate([], { queryParams: { onglet: section }, replaceUrl: true });
  }

  choose(groupId: string) {
    this.toast.run(() => this.service.choose(groupId));
  }

  async copy(topic: string) {
    await this.toast.run(() => navigator.clipboard.writeText(topic), 'Canal copié');
  }

  test() {
    this.toast.run(() => this.service.testNotification(), 'Test envoyé');
  }

  async leave() {
    this.settings = false;
    const confirmed = await this.confirm.confirm({
      title: 'Changer de groupe',
      message: 'Vous pourrez choisir un autre groupe. Les données actuelles sont conservées.',
      confirmText: 'Continuer',
    });
    if (confirmed) await this.toast.run(() => this.service.leave());
  }
}
