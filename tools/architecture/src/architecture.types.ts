export interface SourceFile {
  path: string;
  content: string;
  imports: string[];
  domain?: string;
}
