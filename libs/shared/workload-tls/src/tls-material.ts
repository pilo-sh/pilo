import { readFileSync } from 'node:fs';
import { createSecureContext } from 'node:tls';
import { X509Certificate, createPrivateKey } from 'node:crypto';
import { PEM_CERTIFICATE_MARKER, TLS_RELOAD_INTERVAL_MS } from './workload-tls.constants.js';
import type {
  ReloadOptions,
  TlsMaterial,
  TlsMaterialFiles,
  TlsMaterialSource,
} from './workload-tls.types.js';

// Reads and checks a workload's material: a certificate, the private key that matches it, and a
// trust bundle with at least one certificate. Anything else throws; messages never carry PEM.
export function readTlsMaterial(files: TlsMaterialFiles): TlsMaterial {
  const material = {
    cert: readFileSync(files.certFile, 'utf8'),
    key: readFileSync(files.keyFile, 'utf8'),
    ca: readFileSync(files.trustFile, 'utf8'),
  };
  if (!material.ca.includes(PEM_CERTIFICATE_MARKER)) {
    throw new Error('The trust bundle holds no certificate');
  }
  if (!new X509Certificate(material.cert).checkPrivateKey(createPrivateKey(material.key))) {
    throw new Error('The private key is not the certificate key');
  }
  // Throws on an unusable chain or trust bundle.
  createSecureContext(material);
  return material;
}

// A workload's material, re-read periodically so that short-lived certificates rotate without a
// restart. A rotated set that is incomplete or invalid (e.g. caught mid-replacement) is ignored
// and the previous material stays in use until the next read.
export class ReloadingTlsMaterial implements TlsMaterialSource {
  private material: TlsMaterial;
  private readonly listeners = new Set<(material: TlsMaterial) => void>();
  private readonly timer: NodeJS.Timeout;

  // Throws when the material cannot be used: a workload never starts without it.
  constructor(
    private readonly files: TlsMaterialFiles,
    private readonly options: ReloadOptions = {},
  ) {
    this.material = readTlsMaterial(files);
    this.timer = setInterval(() => this.reload(), options.intervalMs ?? TLS_RELOAD_INTERVAL_MS);
    this.timer.unref();
  }

  get current(): TlsMaterial {
    return this.material;
  }

  onChange(listener: (material: TlsMaterial) => void): void {
    this.listeners.add(listener);
  }

  // True when new material was taken into use.
  reload(): boolean {
    let next: TlsMaterial;
    try {
      next = readTlsMaterial(this.files);
    } catch (error) {
      this.options.onError?.(error instanceof Error ? error : new Error('Unreadable TLS material'));
      return false;
    }
    if (
      next.cert === this.material.cert &&
      next.key === this.material.key &&
      next.ca === this.material.ca
    ) {
      return false;
    }
    this.material = next;
    for (const listener of this.listeners) {
      listener(next);
    }
    return true;
  }

  close(): void {
    clearInterval(this.timer);
    this.listeners.clear();
  }
}
