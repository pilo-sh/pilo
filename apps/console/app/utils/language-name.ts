// A language's name in the console's language, with its code: « English (en) ». The code alone
// when the browser does not know it.
export function languageName(code: string, locale: string): string {
  try {
    const name = new Intl.DisplayNames([locale], { type: 'language' }).of(code);
    return name && name !== code
      ? `${name.charAt(0).toUpperCase()}${name.slice(1)} (${code})`
      : code;
  } catch {
    return code;
  }
}
