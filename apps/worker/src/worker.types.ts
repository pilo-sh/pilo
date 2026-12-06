// Body of a worker health answer (#316).
export interface WorkerHealthStatus {
  status: 'ok' | 'unavailable';
}
