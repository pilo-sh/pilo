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
