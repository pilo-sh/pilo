// The server is configured by its environment only, never by a file it would write.
export const ENV_API_URL = 'PILO_API_URL';
// The bearer credential of the admin API (the contract's `admin-token` scheme): see README.md →
// Credential for what an instance accepts there today.
export const ENV_ADMIN_TOKEN = 'PILO_ADMIN_TOKEN';
export const ENV_ALLOW_WRITES = 'PILO_MCP_ALLOW_WRITES';
// The values that turn writes on; anything else, or nothing, leaves them off.
export const TRUE_VALUES = ['1', 'true', 'yes'];
// Plain HTTP only reaches the local machine (a development instance).
export const LOCAL_HOSTNAMES = ['localhost', '127.0.0.1', '[::1]'];
