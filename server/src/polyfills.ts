/**
 * Polyfill for Symbol.metadata (TC39 proposal, Stage 3).
 * Node.js v26.13.1 does not yet implement Symbol.metadata,
 * but @colyseus/schema v3 requires it for schema metadata initialization.
 */
if (typeof Symbol.metadata === 'undefined') {
  (Symbol as any).metadata = Symbol.for('Symbol.metadata');
}
