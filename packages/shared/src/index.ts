export * from './enums.js';
export * from './order-status.js';
export * from './permissions.js';
export * from './limits.js';
export * from './site-content.js';
export * from './money.js';
export * from './schemas.js';
export * from './dto.js';
export * from './socket.js';

/** Header HTTP que indica em qual tenant a requisição opera. */
export const TENANT_HEADER = 'x-tenant-id';

/** Header HTTP alternativo ao `Authorization: Bearer` para autenticação de terminais. */
export const TERMINAL_TOKEN_HEADER = 'x-terminal-token';
