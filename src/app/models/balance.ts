import { SharedExpense } from './budget.models';

// Utilisé par le front (affichage) et par le serveur (retrait d'un membre).
export function calculateBalance(members: string[], expenses: SharedExpense[]): { [key: string]: number } {
  const balance: { [key: string]: number } = {};
  members.forEach(m => balance[m] = 0);

  expenses.forEach(expense => {
    // Celui qui a payé a un crédit, les personnes concernées un débit.
    balance[expense.paidBy] += expense.amount;
    const share = expense.type === 'repayment' ? expense.amount : expense.amount / expense.splitBetween.length;
    expense.splitBetween.forEach(m => balance[m] -= share);
  });

  return balance;
}
