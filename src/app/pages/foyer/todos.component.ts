import { Component, DestroyRef, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Check, LucideAngularModule, Plus, X } from 'lucide-angular';
import { interval } from 'rxjs';
import { LoaderComponent } from '../../components/loader.component';
import { HouseholdService, Todo } from '../../services/household.service';
import { ToastService } from '../../ui/toast.service';

@Component({
  selector: 'app-todos',
  standalone: true,
  imports: [FormsModule, LucideAngularModule, LoaderComponent],
  template: `
    @if (todos(); as todos) {
      <form class="mb-3 flex gap-2" (ngSubmit)="add()">
        <input class="field !bg-white" name="draft" [(ngModel)]="draft" placeholder="Ajouter une chose à faire"
               maxlength="200" autocapitalize="sentences" enterkeyhint="done" autocomplete="off">
        <button type="submit" class="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-white disabled:opacity-40"
                [disabled]="!draft.trim()" aria-label="Ajouter">
          <lucide-icon [name]="PlusIcon" class="size-6"></lucide-icon>
        </button>
      </form>

      @if (open(todos).length) {
        <div class="list">
          @for (todo of open(todos); track todo.id) {
            <div class="flex items-center">
              <button class="row min-w-0 flex-1" (click)="toggle(todo)" role="checkbox" aria-checked="false">
                <span class="size-7 shrink-0 rounded-full border-2 border-slate-300"></span>
                <span class="min-w-0 flex-1 break-words font-medium">{{ todo.title }}</span>
              </button>
              <button class="icon-btn mr-1" (click)="remove(todo)" aria-label="Supprimer">
                <lucide-icon [name]="XIcon" class="size-4"></lucide-icon>
              </button>
            </div>
          }
        </div>
      } @else {
        <p class="empty">Rien à faire pour le moment.</p>
      }

      @if (done(todos).length) {
        <h2 class="section-title">Terminé ({{ done(todos).length }})</h2>
        <div class="list">
          @for (todo of done(todos); track todo.id) {
            <button class="row" (click)="toggle(todo)" role="checkbox" aria-checked="true">
              <span class="flex size-7 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
                <lucide-icon [name]="CheckIcon" class="size-4"></lucide-icon>
              </span>
              <span class="min-w-0 flex-1 break-words text-slate-400 line-through">{{ todo.title }}</span>
            </button>
          }
        </div>
        <button class="btn btn-plain mt-3" (click)="clear()">Vider les terminés</button>
      }
    } @else {
      <app-loader></app-loader>
    }
  `,
})
export class TodosComponent {
  private service = inject(HouseholdService);
  private toast = inject(ToastService);

  readonly PlusIcon = Plus;
  readonly XIcon = X;
  readonly CheckIcon = Check;

  todos = toSignal(this.service.todos());
  draft = '';

  constructor() {
    // Les changements des autres arrivent tout seuls.
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      interval(15_000).pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe(() => {
        if (document.visibilityState === 'visible') this.service.refresh();
      });
    }
  }

  open(todos: Todo[]) {
    return todos.filter(t => !t.done);
  }
  done(todos: Todo[]) {
    return todos.filter(t => t.done);
  }

  async add() {
    const title = this.draft.trim();
    if (!title) return;
    this.draft = '';
    // En cas d'échec, le texte revient dans le champ.
    if (!await this.toast.run(() => this.service.addTodo(title))) this.draft ||= title;
  }
  toggle(todo: Todo) {
    todo.done = !todo.done; // réponse immédiate au doigt
    this.toast.run(() => this.service.checkTodo(todo.id, todo.done)).then(ok => ok || this.service.refresh());
  }
  remove(todo: Todo) {
    this.toast.run(() => this.service.deleteTodo(todo.id));
  }
  clear() {
    this.toast.run(() => this.service.clearTodos());
  }
}
