// The application a row belongs to stays in persistence (#324): a repository restores a domain
// object from a row without it, so it never reaches a domain state, an event or a response.
export function withoutApplication<Row extends { applicationId: string }>({
  applicationId: _applicationId,
  ...rest
}: Row): Omit<Row, 'applicationId'> {
  return rest;
}
