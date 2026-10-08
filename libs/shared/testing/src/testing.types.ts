export interface TestPostgres {
  url: string;
  stop(): Promise<void>;
}

export interface TestMailpit {
  smtpHost: string;
  smtpPort: number;
  apiUrl: string;
}

export interface StartedTestMailpit extends TestMailpit {
  stop(): Promise<void>;
}

export interface ReceivedEmail {
  ID: string;
  Subject: string;
  To: { Address: string }[];
  From: { Address: string; Name: string };
}

// A workload's test material, as configuration would point at it.
export interface TestWorkloadFiles {
  certFile: string;
  keyFile: string;
  trustFile: string;
}

export interface TestPki {
  directory: string;
  // Creates a CA; returns the path of its certificate.
  ca(name: string): string;
  // Issues a leaf from a CA, with `identity` as URI subject alternative name (null for none);
  // the trust bundle is the issuing CA.
  leaf(ca: string, name: string, identity: string | null): TestWorkloadFiles;
  remove(): void;
}
