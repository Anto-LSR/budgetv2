import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { calculateBalance } from '../models/balance';
import { SharedGroup, SharedExpense, UserProfile, Settlement } from '../models/budget.models';
import { ApiService } from './api.service';

@Injectable({
  providedIn: 'root'
})
export class SharedBudgetService {
  private api = inject(ApiService);

  // Groupes
  getGroups(userId: string, includeArchived = false): Observable<SharedGroup[]> {
    return this.api.watch<SharedGroup[]>('/api/groups', []).pipe(
      map(groups => groups.filter(group => {
        const isArchivedByMe = group.archivedBy?.includes(userId) || false;
        return includeArchived ? isArchivedByMe : !isArchivedByMe;
      }))
    );
  }

  archiveGroup(groupId: string, userId: string): Promise<void> {
    return this.api.send('PUT', `/api/groups/${groupId}/archive`);
  }

  unarchiveGroup(groupId: string, userId: string): Promise<void> {
    return this.api.send('DELETE', `/api/groups/${groupId}/archive`);
  }

  getGroup(groupId: string): Observable<SharedGroup | undefined> {
    return this.api.watch<SharedGroup | undefined>(`/api/groups/${groupId}`, undefined);
  }

  createGroup(name: string, userId: string): Promise<{ id: string }> {
    return this.api.send<{ id: string }>('POST', '/api/groups', { name });
  }

  joinGroup(groupId: string, userId: string): Promise<void> {
    return this.api.send('POST', `/api/groups/${groupId}/join`);
  }

  // Dépenses partagées
  getSharedExpenses(groupId: string): Observable<SharedExpense[]> {
    return this.api.watch<SharedExpense[]>(`/api/groups/${groupId}/expenses`, []);
  }

  // La copie dans les dépenses personnelles est faite par le serveur, dans la même transaction.
  addSharedExpense(expense: SharedExpense): Promise<void> {
    return this.api.send('POST', `/api/groups/${expense.groupId}/expenses`, { ...expense, date: new Date(expense.date) });
  }

  getSharedExpense(id: string): Observable<SharedExpense | undefined> {
    return this.api.watch<SharedExpense | undefined>(`/api/shared-expenses/${id}`, undefined);
  }

  updateSharedExpense(id: string, expense: Partial<SharedExpense>): Promise<void> {
    const changes = expense.date ? { ...expense, date: new Date(expense.date) } : expense;
    return this.api.send('PATCH', `/api/shared-expenses/${id}`, changes);
  }

  deleteSharedExpense(id: string): Promise<void> {
    return this.api.send('DELETE', `/api/shared-expenses/${id}`);
  }

  // Utilisateurs (pour afficher les noms dans les groupes)
  getUserProfile(userId: string): Observable<UserProfile | undefined> {
    return this.api.watch<UserProfile | undefined>(`/api/users/${userId}`, undefined);
  }

  // Pour Tricount, on a besoin de calculer l'équilibre
  calculateBalance(members: string[], expenses: SharedExpense[]): { [key: string]: number } {
    return calculateBalance(members, expenses);
  }

  calculateSettlements(balances: { [key: string]: number }): Settlement[] {
    const settlements: Settlement[] = [];
    const debtors = Object.keys(balances)
      .filter(id => balances[id] < -0.01)
      .sort((a, b) => balances[a] - balances[b]);
    const creditors = Object.keys(balances)
      .filter(id => balances[id] > 0.01)
      .sort((a, b) => balances[b] - balances[a]);

    let d = 0;
    let c = 0;

    const currentBalances = { ...balances };

    while (d < debtors.length && c < creditors.length) {
      const debtorId = debtors[d];
      const creditorId = creditors[c];

      const debtAmount = Math.abs(currentBalances[debtorId]);
      const creditAmount = currentBalances[creditorId];

      const settlementAmount = Math.min(debtAmount, creditAmount);

      if (settlementAmount > 0.01) {
        settlements.push({
          from: debtorId,
          to: creditorId,
          amount: parseFloat(settlementAmount.toFixed(2))
        });
      }

      currentBalances[debtorId] += settlementAmount;
      currentBalances[creditorId] -= settlementAmount;

      if (Math.abs(currentBalances[debtorId]) < 0.01) d++;
      if (Math.abs(currentBalances[creditorId]) < 0.01) c++;
    }

    return settlements;
  }

  addRepayment(groupId: string, from: string, to: string, amount: number): Promise<void> {
    return this.api.send('POST', `/api/groups/${groupId}/expenses`, {
      title: 'Remboursement',
      amount,
      paidBy: from,
      splitBetween: [to],
      type: 'repayment',
      date: new Date()
    });
  }

  removeMember(groupId: string, userIdToRemove: string): Promise<void> {
    return this.api.send('DELETE', `/api/groups/${groupId}/members/${userIdToRemove}`);
  }
}
