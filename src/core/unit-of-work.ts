declare const TxBrand: unique symbol;

/**
 * An open database transaction. Opaque on purpose: modules pass it to each other's
 * public APIs but can't use it directly. Only the Prisma unit of work (src/lib) unwraps it.
 */
export type Tx = { readonly [TxBrand]: true };

/** Runs fn in one transaction: everything inside commits together or not at all. */
export interface UnitOfWork {
  run<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
}
