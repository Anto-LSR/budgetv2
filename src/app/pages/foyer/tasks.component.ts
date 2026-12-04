import { Component, inject, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Bell, Check, LucideAngularModule, Plus } from 'lucide-angular';
import { LoaderComponent } from '../../components/loader.component';
import { ConfirmService } from '../../services/confirm.service';
import { HomeTask, HouseholdService, TaskKind } from '../../services/household.service';
import { SheetComponent } from '../../ui/sheet.component';
import { ToastService } from '../../ui/toast.service';
import { ping } from './ping';

const DAY = 86_400_000;
type Form = { id?: string; name: string; note: string; every: number | null; unit: number; lastDone: string };

const SUGGESTIONS: Record<TaskKind, [string, number][]> = {
  routine: [['Arroser les plantes', 4], ['Changer les draps', 14], ['Passer l’aspirateur', 7], ['Sortir les poubelles', 7]],
  maintenance: [['Entretien de la chaudière', 365], ['Détartrer la bouilloire', 90], ['Nettoyer les filtres de la VMC', 180],
    ['Tester le détecteur de fumée', 180], ['Détartrer le lave-linge', 90]],
};

// « Fait le… » et entretiens de la maison : même principe, une dernière date et une fréquence.
@Component({
  selector: 'app-tasks',
  standalone: true,
  imports: [CommonModule, FormsModule, LucideAngularModule, LoaderComponent, SheetComponent],
  template: `
    @if (tasks(); as all) {
      @if (visible(all); as list) {
        @if (list.length) {
          <div class="list">
            @for (task of list; track task.id) {
              <div class="flex items-center">
                <button class="row min-w-0 flex-1" (click)="edit(task)">
                  <span class="min-w-0 flex-1">
                    <span class="block truncate font-semibold">{{ task.name }}</span>
                    <span class="block truncate text-xs text-slate-500">
                      @if (task.lastDoneAt) {
                        Fait {{ ago(task.lastDoneAt) }}{{ task.lastDoneBy ? ' par ' + task.lastDoneBy.split(' ')[0] : '' }}
                      } @else {
                        Jamais noté
                      }
                    </span>
                    @if (status(task); as s) {
                      <span class="mt-0.5 block text-xs font-semibold" [class]="s.late ? 'text-red-600' : 'text-emerald-600'">{{ s.label }}</span>
                    }
                  </span>
                </button>
                <button class="mr-3 flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-4 text-sm font-semibold text-emerald-700 active:scale-95"
                        (click)="done(task)">
                  <lucide-icon [name]="CheckIcon" class="size-4"></lucide-icon>Fait
                </button>
              </div>
            }
          </div>
        } @else {
          <p class="empty">{{ kind === 'routine' ? 'Rien à suivre pour l’instant.' : 'Aucun entretien enregistré.' }}</p>
        }

        @if (remaining(list); as ideas) {
          @if (ideas.length) {
            <h2 class="section-title">Idées</h2>
            <div class="flex flex-wrap gap-2">
              @for (idea of ideas; track idea[0]) {
                <button class="chip" (click)="create(idea[0], idea[1])">+ {{ idea[0] }}</button>
              }
            </div>
          }
        }
      }
    } @else {
      <app-loader></app-loader>
    }

    <button class="fab" (click)="create()" aria-label="Ajouter">
      <lucide-icon [name]="PlusIcon" class="size-7"></lucide-icon>
    </button>

    <app-sheet [open]="!!form" [title]="form?.id ? 'Modifier' : kind === 'routine' ? 'À suivre' : 'Nouvel entretien'" (closed)="form = null">
      @if (form) {
        <input class="field" [(ngModel)]="form.name" placeholder="Nom" maxlength="150" autocapitalize="sentences">
        <div>
          <span class="label">À refaire tous les (facultatif)</span>
          <div class="flex gap-2">
            <input class="field" type="number" inputmode="numeric" min="1" [(ngModel)]="form.every" placeholder="—">
            <select class="field" [(ngModel)]="form.unit" aria-label="Unité">
              <option [ngValue]="1">jours</option>
              <option [ngValue]="7">semaines</option>
              <option [ngValue]="30">mois</option>
              <option [ngValue]="365">ans</option>
            </select>
          </div>
        </div>
        <label class="block"><span class="label">Dernière fois (facultatif)</span>
          <input class="field" type="date" [(ngModel)]="form.lastDone">
        </label>
        <textarea class="field" rows="2" [(ngModel)]="form.note" maxlength="500"
                  [placeholder]="kind === 'routine' ? 'Note' : 'Référence du filtre, nom de l’artisan...'"></textarea>
        <button class="btn btn-primary" [disabled]="!form.name.trim()" (click)="save()">Enregistrer</button>
        @if (form.id) {
          <button class="btn btn-plain" (click)="notifyTask()">
            <lucide-icon [name]="BellIcon" class="size-5"></lucide-icon>Prévenir le foyer
          </button>
          <button class="btn btn-danger" (click)="remove()">Supprimer</button>
        }
      }
    </app-sheet>
  `,
})
export class TasksComponent {
  @Input({ required: true }) kind!: TaskKind;
  private service = inject(HouseholdService);
  private confirm = inject(ConfirmService);
  private toast = inject(ToastService);

  readonly CheckIcon = Check;
  readonly PlusIcon = Plus;
  readonly BellIcon = Bell;

  tasks = toSignal(this.service.tasks());
  form: Form | null = null;

  // Les plus urgentes d'abord.
  visible(all: HomeTask[]) {
    return all.filter(t => t.kind === this.kind).sort((a, b) => this.dueTime(a) - this.dueTime(b));
  }

  private dueTime(task: HomeTask) {
    if (!task.intervalDays) return Number.MAX_SAFE_INTEGER;
    return new Date(task.lastDoneAt ?? task.createdAt).getTime() + task.intervalDays * DAY;
  }

  private days(from: number, to: number) {
    return Math.round((new Date(to).setHours(0, 0, 0, 0) - new Date(from).setHours(0, 0, 0, 0)) / DAY);
  }

  ago(date: string) {
    const n = this.days(new Date(date).getTime(), Date.now());
    return n <= 0 ? 'aujourd’hui' : n === 1 ? 'hier' : `il y a ${n} jours`;
  }

  status(task: HomeTask) {
    if (!task.intervalDays) return null;
    const n = this.days(Date.now(), this.dueTime(task));
    if (n < 0) return { late: true, label: `En retard de ${-n} j` };
    return { late: n === 0, label: n === 0 ? 'À faire aujourd’hui' : `Dans ${n} j` };
  }

  remaining(list: HomeTask[]) {
    const names = new Set(list.map(t => t.name.toLowerCase()));
    return SUGGESTIONS[this.kind].filter(([name]) => !names.has(name.toLowerCase()));
  }

  create(name = '', intervalDays?: number) {
    this.form = { name, note: '', lastDone: '', ...this.split(intervalDays) };
  }

  edit(task: HomeTask) {
    this.form = {
      id: task.id, name: task.name, note: task.note,
      lastDone: task.lastDoneAt ? new Date(task.lastDoneAt).toLocaleDateString('sv-SE') : '',
      ...this.split(task.intervalDays ?? undefined),
    };
  }

  private split(days?: number) {
    if (!days) return { every: null, unit: 1 };
    const unit = [365, 30, 7].find(u => days % u === 0) ?? 1;
    return { every: days / unit, unit };
  }

  done(task: HomeTask) {
    this.toast.run(() => this.service.taskDone(task.id), `${task.name} : noté`);
  }

  async save() {
    const f = this.form!;
    const ok = await this.toast.run(() => this.service.saveTask({
      kind: this.kind,
      name: f.name,
      note: f.note,
      intervalDays: f.every ? f.every * f.unit : null,
      lastDoneAt: f.lastDone ? new Date(`${f.lastDone}T12:00`) : null,
    }, f.id));
    if (ok) this.form = null;
  }

  notifyTask() {
    ping(this.service, this.toast, `À faire : ${this.form!.name}`);
  }

  async remove() {
    const { id, name } = this.form!;
    this.form = null;
    const confirmed = await this.confirm.confirm({ title: 'Supprimer', message: `Supprimer « ${name} » ?`, confirmText: 'Supprimer', type: 'danger' });
    if (confirmed) await this.toast.run(() => this.service.deleteTask(id!));
  }
}
