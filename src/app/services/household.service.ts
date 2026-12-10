import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from './api.service';

export type Household = { id: string; name: string };
export type Todo = { id: string; title: string; done: boolean };
export type ShoppingItem = { id: string; name: string; checked: boolean };
export type ShoppingList = { id: string; name: string; items: ShoppingItem[] };
export type Shopping = { lists: ShoppingList[]; frequent: string[] };
export type TaskKind = 'routine' | 'maintenance';
export type HomeTask = {
  id: string; kind: TaskKind; name: string; note: string; intervalDays: number | null;
  lastDoneAt: string | null; lastDoneBy: string | null; createdAt: Date;
};
export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
export type Reminder = { id: string; title: string; dueAt: string; repeat: Repeat; sentAt: string | null };

@Injectable({ providedIn: 'root' })
export class HouseholdService {
  private api = inject(ApiService);
  private url = '/api/household';

  household() {
    return this.api.watch<{ household: Household | null; energy?: boolean } | null>(this.url, null);
  }
  choose(groupId: string) {
    return this.api.send('PUT', this.url, { groupId });
  }
  leave() {
    return this.api.send('DELETE', this.url);
  }

  shopping(): Observable<Shopping | null> {
    return this.api.watch<Shopping | null>(`${this.url}/shopping`, null);
  }
  refresh() {
    this.api.notifyChange();
  }
  addList(name: string) {
    return this.api.send<{ id: string }>('POST', `${this.url}/lists`, { name });
  }
  deleteList(id: string) {
    return this.api.send('DELETE', `${this.url}/lists/${id}`);
  }
  addItem(listId: string, name: string) {
    return this.api.send('POST', `${this.url}/lists/${listId}/items`, { name });
  }
  checkItem(id: string, checked: boolean) {
    return this.api.send('PATCH', `${this.url}/items/${id}`, { checked });
  }
  deleteItem(id: string) {
    return this.api.send('DELETE', `${this.url}/items/${id}`);
  }
  clearChecked(listId: string) {
    return this.api.send('DELETE', `${this.url}/lists/${listId}/checked`);
  }
  forgetFrequent(name: string) {
    return this.api.send('DELETE', `${this.url}/frequent/${encodeURIComponent(name)}`);
  }

  todos() {
    return this.api.watch<Todo[] | null>(`${this.url}/todos`, null);
  }
  addTodo(title: string) {
    return this.api.send('POST', `${this.url}/todos`, { title });
  }
  checkTodo(id: string, done: boolean) {
    return this.api.send('PATCH', `${this.url}/todos/${id}`, { done });
  }
  deleteTodo(id: string) {
    return this.api.send('DELETE', `${this.url}/todos/${id}`);
  }
  clearTodos() {
    return this.api.send('DELETE', `${this.url}/todos/done`);
  }

  tasks() {
    return this.api.watch<HomeTask[] | null>(`${this.url}/tasks`, null);
  }
  saveTask(task: object, id?: string) {
    return id ? this.api.send('PATCH', `${this.url}/tasks/${id}`, task) : this.api.send('POST', `${this.url}/tasks`, task);
  }
  taskDone(id: string) {
    return this.api.send('POST', `${this.url}/tasks/${id}/done`);
  }
  deleteTask(id: string) {
    return this.api.send('DELETE', `${this.url}/tasks/${id}`);
  }

  reminders() {
    return this.api.watch<Reminder[] | null>(`${this.url}/reminders`, null);
  }
  saveReminder(reminder: object, id?: string) {
    return id
      ? this.api.send('PATCH', `${this.url}/reminders/${id}`, reminder)
      : this.api.send('POST', `${this.url}/reminders`, reminder);
  }
  deleteReminder(id: string) {
    return this.api.send('DELETE', `${this.url}/reminders/${id}`);
  }

  notifications() {
    return this.api.watch<{ topic: string; server: string } | null>(`${this.url}/notifications`, null);
  }
  testNotification() {
    return this.api.send('POST', `${this.url}/notifications/test`);
  }
  ping(message: string) {
    return this.api.send<{ sent: number }>('POST', `${this.url}/ping`, { message });
  }
}
