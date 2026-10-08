// Where a workload's TLS material is read from: paths given by configuration, never imposed.
export interface TlsMaterialFiles {
  certFile: string;
  keyFile: string;
  trustFile: string;
}

// The PEM material of a workload: its certificate chain, its private key, and the trust bundle
// its peers' certificates must chain to.
export interface TlsMaterial {
  cert: string;
  key: string;
  ca: string;
}

// The material in use now; it changes when the files are rotated.
export interface TlsMaterialSource {
  readonly current: TlsMaterial;
}

export interface ReloadOptions {
  intervalMs?: number;
  // A rotated file that cannot be used: the previous material stays in use.
  onError?: (error: Error) => void;
}
