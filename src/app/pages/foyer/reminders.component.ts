import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Bell, LucideAngularModule, Plus } from 'lucide-angular';
import { LoaderComponent } from '../../components/loader.component';
import { ConfirmService } from '../../services/confirm.service';
import { HouseholdService, Reminder, Repeat } from '../../services/household.service';
import { SheetComponent } from '../../ui/sheet.component';
import { ToastService } from '../../ui/toast.service';
import { ping } from './ping';

type Form = { id?: string; title: string; dueAt: string; repeat: Repeat };

@Component({
  selector: 'app-reminders',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, LoaderComponent, SheetComponent],
  template: `
    @if (reminders(); as list) {
      @if (list.length) {
        <div class="list">
          @for (reminder of list; track reminder.id) {
            <button class="row" (click)="edit(reminder)" [class.opacity-50]="past(reminder)">
              <span class="avatar bg-amber-500"><lucide-icon [name]="BellIcon" class="size-5"></lucide-icon></span>
              <span class="min-w-0 flex-1">
                <span class="block truncate font-semibold">{{ reminder.title }}</span>
                <span class="block truncate text-xs text-slate-500">
                  {{ reminder.dueAt | date:'EEE d MMM, HH:mm' }}{{ reminder.repeat !== 'none' ? ' · ' + labels[reminder.repeat] : '' }}
                  {{ past(reminder) ? ' · passé' : '' }}
                </span>
              </span>
            </button>
          }
        </div>
      } @else {
        <p class="empty">Aucun rappel. Touchez + pour en créer un.</p>
      }
    } @else {
      <app-loader></app-loader>
    }

    <button class="fab" (click)="create()" aria-label="Nouveau rappel">
      <lucide-icon [name]="PlusIcon" class="size-7"></lucide-icon>
    </button>

    <app-sheet [open]="!!form" [title]="form?.id ? 'Modifier le rappel' : 'Nouveau rappel'" (closed)="form = null">
      @if (form) {
        <input class="field" [(ngModel)]="form.title" placeholder="Prendre rendez-vous..." maxlength="150" autocapitalize="sentences">
        <label class="block"><span class="label">Quand</span>
          <input class="field" type="datetime-local" [(ngModel)]="form.dueAt">
        </label>
        <label class="block"><span class="label">Répétition</span>
          <select class="field" [(ngModel)]="form.repeat">
            @for (r of repeats; track r) {
              <option [ngValue]="r">{{ labels[r] }}</option>
            }
          </select>
        </label>
        <p class="px-1 text-sm text-slate-500">Tout le foyer reçoit la notification à l’heure prévue.</p>
        <button class="btn btn-primary" [disabled]="!form.title.trim() || !form.dueAt" (click)="save()">Enregistrer</button>
        @if (form.id) {
          <button class="btn btn-plain" (click)="notifyNow()">
            <lucide-icon [name]="BellIcon" class="size-5"></lucide-icon>Prévenir maintenant
          </button>
          <button class="btn btn-danger" (click)="remove()">Supprimer</button>
        }
      }
    </app-sheet>
  `,
})
export class RemindersComponent {
  private service = inject(HouseholdService);
  private confirm = inject(ConfirmService);
  private toast = inject(ToastService);

  readonly BellIcon = Bell;
  readonly PlusIcon = Plus;
  readonly repeats: Repeat[] = ['none', 'daily', 'weekly', 'monthly', 'yearly'];
  readonly labels: Record<Repeat, string> = {
    none: 'Une seule fois', daily: 'Tous les jours', weekly: 'Toutes les semaines', monthly: 'Tous les mois', yearly: 'Tous les ans',
  };

  reminders = toSignal(this.service.reminders());
  form: Form | null = null;

  past(r: Reminder) {
    return r.repeat === 'none' && new Date(r.dueAt).getTime() < Date.now();
  }

  create() {
    const tomorrow = new Date(Date.now() + 86_400_000);
    tomorrow.setHours(9, 0, 0, 0);
    this.form = { title: '', dueAt: this.local(tomorrow), repeat: 'none' };
  }

  edit(r: Reminder) {
    this.form = { id: r.id, title: r.title, dueAt: this.local(new Date(r.dueAt)), repeat: r.repeat };
  }

  // Format attendu par le champ datetime-local, à l'heure du téléphone.
  private local(d: Date) {
    return d.toLocaleString('sv-SE').slice(0, 16).replace(' ', 'T');
  }

  async save() {
    const { id, ...f } = this.form!;
    if (f.repeat === 'none' && new Date(f.dueAt).getTime() < Date.now()) {
      this.toast.show('Choisissez une date à venir');
      return;
    }
    if (await this.toast.run(() => this.service.saveReminder({ ...f, dueAt: new Date(f.dueAt) }, id), 'Rappel enregistré')) {
      this.form = null;
    }
  }

  notifyNow() {
    ping(this.service, this.toast, `Rappel : ${this.form!.title}`);
  }

  async remove() {
    const { id, title } = this.form!;
    this.form = null;
    const confirmed = await this.confirm.confirm({ title: 'Supprimer', message: `Supprimer « ${title} » ?`, confirmText: 'Supprimer', type: 'danger' });
    if (confirmed) await this.toast.run(() => this.service.deleteReminder(id!));
  }
}
