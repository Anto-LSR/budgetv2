import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly message = signal('');
  private timer?: ReturnType<typeof setTimeout>;

  show(message: string) {
    this.message.set(message);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.message.set(''), 3500);
  }

  // Exécute une écriture et affiche l'erreur au lieu de l'avaler.
  async run(work: () => Promise<unknown>, success?: string): Promise<boolean> {
    try {
      await work();
      if (success) this.show(success);
      return true;
    } catch (error) {
      console.error(error);
      this.show(error instanceof Error && !error.message.startsWith('Http') ? error.message : 'Échec, réessayez.');
      return false;
    }
  }
}
