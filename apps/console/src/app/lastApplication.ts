import { LAST_APPLICATION_STORAGE_KEY } from './application.constants';

// The application a person last opened in this browser (#460), kept per person so that another
// one signing in here does not inherit it. Storage may be refused (private mode, a policy): the
// console then opens the default application, as before.

export function lastApplication(person: string): string | undefined {
  try {
    return localStorage.getItem(`${LAST_APPLICATION_STORAGE_KEY}:${person}`) ?? undefined;
  } catch {
    return undefined;
  }
}

export function rememberApplication(person: string, application: string): void {
  try {
    localStorage.setItem(`${LAST_APPLICATION_STORAGE_KEY}:${person}`, application);
  } catch {
    // Storage refused: the root opens the default application.
  }
}
