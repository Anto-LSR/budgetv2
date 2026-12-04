import { Component, DestroyRef, inject, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Bell, Check, LucideAngularModule, Plus, ReceiptEuro, Trash2, X } from 'lucide-angular';
import { interval, take } from 'rxjs';
import { LoaderComponent } from '../../components/loader.component';
import { Category } from '../../models/budget.models';
import { AuthService } from '../../services/auth.service';
import { BudgetService } from '../../services/budget.service';
import { ConfirmService } from '../../services/confirm.service';
import { Household, HouseholdService, ShoppingItem, ShoppingList } from '../../services/household.service';
import { SharedBudgetService } from '../../services/shared-budget.service';
import { CategoryPickerComponent } from '../../ui/category-picker.component';
import { SheetComponent } from '../../ui/sheet.component';
import { ToastService } from '../../ui/toast.service';
import { ping } from './ping';
import { plain, suggest } from './suggest';

@Component({
  selector: 'app-shopping',
  standalone: true,
  inputs: ['household'],
  imports: [CommonModule, FormsModule, LucideAngularModule, LoaderComponent, SheetComponent, CategoryPickerComponent],
  template: `
    @if (data(); as data) {
      @if (current(data.lists); as list) {
        <div class="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 py-1">
          @for (l of data.lists; track l.id) {
            <button class="chip" [class.chip-on]="l.id === list.id" (click)="listId = l.id">{{ l.name }}</button>
          }
          <button class="chip" (click)="newList = true; newListName = ''" aria-label="Nouvelle liste">+ Liste</button>
        </div>

        <form class="mb-2 flex gap-2" (ngSubmit)="add(list, draft)">
          <input class="field !bg-white" name="draft" [(ngModel)]="draft" placeholder="Ajouter un article"
                 maxlength="150" autocapitalize="sentences" enterkeyhint="done" autocomplete="off">
          <button type="submit" class="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-white disabled:opacity-40"
                  [disabled]="!draft.trim()" aria-label="Ajouter">
            <lucide-icon [name]="PlusIcon" class="size-6"></lucide-icon>
          </button>
        </form>

        @if (matches(data.frequent, list); as matches) {
          @if (matches.length) {
            <div class="list mb-2" aria-label="Propositions">
              @for (name of matches; track name) {
                <!-- pointerdown bloqué : le champ garde le focus et le clavier reste ouvert. -->
                <button type="button" class="row !min-h-12 !py-2" (pointerdown)="$event.preventDefault()"
                        (mousedown)="$event.preventDefault()" (click)="pick(list, name)">
                  <lucide-icon [name]="isListed(list, name) ? CheckIcon : PlusIcon" class="size-5 shrink-0"
                               [class]="isListed(list, name) ? 'text-slate-400' : 'text-indigo-600'"></lucide-icon>
                  <span class="min-w-0 flex-1 break-words font-medium">{{ name }}</span>
                  @if (isListed(list, name)) {
                    <span class="shrink-0 text-xs text-slate-400">déjà dans la liste</span>
                  }
                </button>
              }
            </div>
          }
        }

        @if (suggestions(data.frequent, list); as suggestions) {
          @if (suggestions.length) {
            <div class="flex items-center justify-between">
              <h2 class="section-title !mt-3">Fréquents</h2>
              <button class="min-h-11 px-2 text-sm font-semibold text-indigo-600" (click)="editFrequent = !editFrequent">
                {{ editFrequent ? 'Terminé' : 'Modifier' }}
              </button>
            </div>
            <div class="flex flex-wrap gap-2">
              @for (name of suggestions; track name) {
                <button class="chip flex items-center gap-1" (click)="editFrequent ? forget(name) : add(list, name)">
                  <lucide-icon [name]="editFrequent ? XIcon : PlusIcon" class="size-4" [class.text-red-500]="editFrequent"></lucide-icon>
                  {{ name }}
                </button>
              }
            </div>
          }
        }

        <h2 class="section-title">À acheter ({{ todo(list).length }})</h2>
        @if (todo(list).length) {
          <div class="list">
            @for (item of todo(list); track item.id) {
              <div class="flex items-center">
                <button class="row min-w-0 flex-1" (click)="toggle(item)" role="checkbox" aria-checked="false">
                  <span class="size-7 shrink-0 rounded-full border-2 border-slate-300"></span>
                  <span class="min-w-0 flex-1 break-words font-medium">{{ item.name }}</span>
                </button>
                <button class="icon-btn mr-1" (click)="remove(item)" aria-label="Retirer">
                  <lucide-icon [name]="XIcon" class="size-4"></lucide-icon>
                </button>
              </div>
            }
          </div>
          <button class="btn btn-plain mt-3" (click)="notifyList(list)">
            <lucide-icon [name]="BellIcon" class="size-5"></lucide-icon>Prévenir le foyer
          </button>
        } @else {
          <p class="empty">La liste est vide.</p>
        }

        @if (done(list).length) {
          <h2 class="section-title">Dans le panier ({{ done(list).length }})</h2>
          <div class="list">
            @for (item of done(list); track item.id) {
              <button class="row" (click)="toggle(item)" role="checkbox" aria-checked="true">
                <span class="flex size-7 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
                  <lucide-icon [name]="CheckIcon" class="size-4"></lucide-icon>
                </span>
                <span class="min-w-0 flex-1 break-words text-slate-400 line-through">{{ item.name }}</span>
              </button>
            }
          </div>
          <div class="mt-3 grid grid-cols-[1fr_2fr] gap-2">
            <button class="btn btn-plain" (click)="clear(list)">Vider</button>
            <button class="btn btn-soft" (click)="openExpense()">
              <lucide-icon [name]="ReceiptIcon" class="size-5"></lucide-icon>Noter la dépense
            </button>
          </div>
        }

        @if (data.lists.length > 1) {
          <button class="btn mt-6 text-red-600" (click)="deleteList(list)">
            <lucide-icon [name]="TrashIcon" class="size-4"></lucide-icon>Supprimer la liste « {{ list.name }} »
          </button>
        }

        <app-sheet [open]="expenseOpen" title="Noter la dépense" (closed)="expenseOpen = false">
          <p class="text-sm text-slate-500">Payée par vous, partagée à parts égales dans « {{ household.name }} ».</p>
          <input class="field" [(ngModel)]="expenseTitle" aria-label="Titre">
          <input class="field !text-3xl font-bold" type="number" inputmode="decimal" step="0.01" [(ngModel)]="amount" placeholder="Total (€)">
          <label class="flex min-h-11 items-center justify-between">
            <span class="font-medium">Ajouter aussi à mon budget</span>
            <input type="checkbox" class="size-6 accent-indigo-600" [(ngModel)]="personal">
          </label>
          @if (personal) {
            <app-category-picker [categories]="categories" [(value)]="categoryId"></app-category-picker>
          }
          <button class="btn btn-primary" [disabled]="saving || !(amount! > 0) || !expenseTitle.trim() || (personal && !categoryId)"
                  (click)="saveExpense(list)">Enregistrer et vider le panier</button>
        </app-sheet>
      }

      <app-sheet [open]="newList" title="Nouvelle liste" (closed)="newList = false">
        <input class="field" [(ngModel)]="newListName" placeholder="Bricolage, pharmacie..." maxlength="100">
        <button class="btn btn-primary" [disabled]="!newListName.trim()" (click)="createList()">Créer</button>
      </app-sheet>
    } @else {
      <app-loader></app-loader>
    }
  `,
})
export class ShoppingComponent {
  household!: Household;
  private service = inject(HouseholdService);
  private shared = inject(SharedBudgetService);
  private auth = inject(AuthService);
  private budget = inject(BudgetService);
  private confirm = inject(ConfirmService);
  private toast = inject(ToastService);

  readonly PlusIcon = Plus;
  readonly XIcon = X;
  readonly CheckIcon = Check;
  readonly BellIcon = Bell;
  readonly TrashIcon = Trash2;
  readonly ReceiptIcon = ReceiptEuro;

  data = toSignal(this.service.shopping());
  listId = '';
  draft = '';
  editFrequent = false;
  newList = false;
  newListName = '';

  expenseOpen = false;
  expenseTitle = 'Courses';
  amount: number | null = null;
  personal = false;
  categoryId: string | undefined = '';
  categories: Category[] = [];
  saving = false;

  constructor() {
    // Pendant les courses, les ajouts des autres arrivent tout seuls.
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      interval(15_000).pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe(() => {
        if (document.visibilityState === 'visible') this.service.refresh();
      });
    }
  }

  current(lists: ShoppingList[]) {
    return lists.find(l => l.id === this.listId) ?? lists[0];
  }
  todo(list: ShoppingList) {
    return list.items.filter(i => !i.checked);
  }
  done(list: ShoppingList) {
    return list.items.filter(i => i.checked);
  }
  suggestions(frequent: string[], list: ShoppingList) {
    const present = new Set(this.todo(list).map(i => i.name.toLowerCase()));
    return frequent.filter(name => !present.has(name.toLowerCase())).slice(0, 12);
  }

  // Les articles déjà à acheter passent en dernier.
  matches(frequent: string[], list: ShoppingList) {
    return suggest(frequent, this.draft).sort((a, b) => Number(this.isListed(list, a)) - Number(this.isListed(list, b)));
  }
  isListed(list: ShoppingList, name: string) {
    return this.todo(list).some(item => plain(item.name) === plain(name));
  }
  pick(list: ShoppingList, name: string) {
    this.draft = '';
    if (!this.isListed(list, name)) this.add(list, name);
  }

  async add(list: ShoppingList, name: string) {
    if (!name.trim()) return;
    if (name === this.draft) this.draft = '';
    await this.toast.run(() => this.service.addItem(list.id, name.trim()));
  }
  toggle(item: ShoppingItem) {
    item.checked = !item.checked; // réponse immédiate au doigt
    this.toast.run(() => this.service.checkItem(item.id, item.checked)).then(ok => ok || this.service.refresh());
  }
  remove(item: ShoppingItem) {
    this.toast.run(() => this.service.deleteItem(item.id));
  }
  forget(name: string) {
    this.toast.run(() => this.service.forgetFrequent(name));
  }
  clear(list: ShoppingList) {
    this.toast.run(() => this.service.clearChecked(list.id));
  }
  notifyList(list: ShoppingList) {
    ping(this.service, this.toast, `La liste « ${list.name} » a besoin de vous`);
  }

  async createList() {
    const ok = await this.toast.run(async () => { this.listId = (await this.service.addList(this.newListName)).id; });
    if (ok) this.newList = false;
  }
  async deleteList(list: ShoppingList) {
    const confirmed = await this.confirm.confirm({
      title: 'Supprimer la liste', message: `« ${list.name} » et ses articles seront supprimés.`, confirmText: 'Supprimer', type: 'danger',
    });
    if (confirmed) await this.toast.run(() => this.service.deleteList(list.id));
  }

  openExpense() {
    this.expenseOpen = true;
    this.amount = null;
    this.budget.getCategories('').pipe(take(1)).subscribe(c => this.categories = c);
  }

  saveExpense(list: ShoppingList) {
    this.saving = true;
    this.shared.getGroup(this.household.id).pipe(take(1)).subscribe(group => {
      this.auth.user$.pipe(take(1)).subscribe(async user => {
        const ok = !!group && !!user && await this.toast.run(async () => {
          await this.shared.addSharedExpense({
            groupId: group.id!,
            title: this.expenseTitle.trim(),
            amount: this.amount!,
            paidBy: user.uid,
            splitBetween: group.members,
            date: new Date(),
            createdAt: new Date(),
            addToPersonalExpenses: this.personal,
            personalCategoryId: this.personal ? this.categoryId : undefined,
          });
          await this.service.clearChecked(list.id);
        }, 'Dépense ajoutée');
        this.saving = false;
        if (ok) this.expenseOpen = false;
      });
    });
  }
}
