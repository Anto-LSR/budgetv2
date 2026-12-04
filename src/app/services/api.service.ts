import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, PLATFORM_ID } from '@angular/core';
import { catchError, firstValueFrom, map, Observable, of, startWith, Subject, switchMap } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private changes$ = new Subject<void>();

  constructor() {
    // Au retour dans l'app (iPhone), on recharge ce que les autres ont changé.
    if (this.isBrowser) {
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && this.changes$.next());
    }
  }

  // Se recharge après chaque écriture faite depuis cet onglet (remplace le temps réel de Firestore).
  watch<T>(url: string, fallback: T): Observable<T> {
    if (!this.isBrowser) return of(fallback);
    return this.changes$.pipe(
      startWith(undefined),
      switchMap(() => this.http.get<T>(url).pipe(
        map(data => reviveDates(data)),
        catchError(error => {
          console.error(error);
          return of(fallback);
        }),
      )),
    );
  }

  async send<T = void>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, body?: unknown): Promise<T> {
    if (!this.isBrowser) return undefined as T;
    try {
      const result = await firstValueFrom(this.http.request<T>(method, url, { body }));
      this.changes$.next();
      return result as T;
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.error?.error) throw new Error(error.error.error);
      throw error;
    }
  }

  notifyChange() {
    this.changes$.next();
  }
}

function reviveDates<T>(data: T): T {
  const revive = (item: any) => {
    for (const key of ['date', 'createdAt']) {
      if (typeof item?.[key] === 'string') item[key] = new Date(item[key]);
    }
    return item;
  };
  return (Array.isArray(data) ? data.map(revive) : revive(data)) as T;
}
