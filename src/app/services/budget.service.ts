import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Category, Expense, FixedCharge, Salary, Subscription } from '../models/budget.models';
import { ApiService } from './api.service';

// Le serveur déduit l'utilisateur du jeton : les paramètres userId ne sont pas transmis.
@Injectable({
  providedIn: 'root'
})
export class BudgetService {
  private api = inject(ApiService);

  // Catégories
  getCategories(userId: string): Observable<Category[]> {
    return this.api.watch<Category[]>('/api/categories', []);
  }

  addCategory(category: Category) {
    return this.api.send('POST', '/api/categories', category);
  }

  async ensureDefaultCategories(userId: string) {
    await this.api.send('POST', '/api/categories/defaults');
  }

  // Dépenses
  getExpenses(userId: string): Observable<Expense[]> {
    return this.api.watch<Expense[]>('/api/expenses', []);
  }

  getExpensesByMonth(userId: string, month: number, year: number): Observable<Expense[]> {
    return this.expensesBetween(new Date(year, month, 1), new Date(year, month + 1, 0, 23, 59, 59, 999));
  }

  getExpensesByYear(userId: string, year: number): Observable<Expense[]> {
    return this.expensesBetween(new Date(year, 0, 1), new Date(year, 11, 31, 23, 59, 59, 999));
  }

  private expensesBetween(from: Date, to: Date): Observable<Expense[]> {
    return this.api.watch<Expense[]>(`/api/expenses?from=${from.toISOString()}&to=${to.toISOString()}`, []);
  }

  addExpense(expense: Expense) {
    return this.api.send('POST', '/api/expenses', { ...expense, date: new Date(expense.date) });
  }

  deleteExpense(id: string) {
    return this.api.send('DELETE', `/api/expenses/${id}`);
  }

  // Frais fixes
  getFixedCharges(userId: string): Observable<FixedCharge[]> {
    return this.api.watch<FixedCharge[]>('/api/fixed-charges', []);
  }

  addFixedCharge(charge: FixedCharge) {
    return this.api.send('POST', '/api/fixed-charges', charge);
  }

  deleteFixedCharge(id: string) {
    return this.api.send('DELETE', `/api/fixed-charges/${id}`);
  }

  updateFixedCharge(id: string, charge: Partial<FixedCharge>) {
    return this.api.send('PATCH', `/api/fixed-charges/${id}`, charge);
  }

  // Abonnements
  getSubscriptions(userId: string): Observable<Subscription[]> {
    return this.api.watch<Subscription[]>('/api/subscriptions', []);
  }

  addSubscription(subscription: Subscription) {
    return this.api.send('POST', '/api/subscriptions', subscription);
  }

  deleteSubscription(id: string) {
    return this.api.send('DELETE', `/api/subscriptions/${id}`);
  }

  updateSubscription(id: string, subscription: Partial<Subscription>) {
    return this.api.send('PATCH', `/api/subscriptions/${id}`, subscription);
  }

  // Salaires
  getSalaryByMonth(userId: string, month: number, year: number): Observable<Salary[]> {
    return this.api.watch<Salary[]>(`/api/salaries?month=${month}&year=${year}`, []);
  }

  setSalary(salary: Salary) {
    return this.api.send('PUT', '/api/salaries', salary);
  }

  applyFixedCharges(userId: string, month: number, year: number) {
    return this.api.send('POST', '/api/fixed-charges/apply', {
      from: new Date(year, month, 1),
      to: new Date(year, month + 1, 0, 23, 59, 59, 999),
    });
  }
}
