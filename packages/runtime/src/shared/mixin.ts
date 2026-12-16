/**
 * shared/mixin.ts
 *
 * Installs groups of methods on a class prototype. Large classes (Engine, Store, OpenDevvStore) keep their
 * construction and lifecycle in the class body and declare the rest of their behaviour in topical files:
 *
 *   // runs.ts
 *   export const runsMethods = { async startRun(this: Store, text: string) { ... } };
 *   export type RunsMethods = typeof runsMethods;
 *
 *   // Store.ts
 *   export interface Store extends RunsMethods {}   // types: the methods appear on every Store instance
 *   mixin(Store, runsMethods);                      // runtime: the methods are installed on Store.prototype
 *
 * Methods are defined non-enumerable, writable and configurable, exactly like methods declared in a class body,
 * so `for…in`, spreads and JSON output see the same members as before, and subclasses can override and call
 * `super.method()` as usual.
 */
export function mixin(ctor: { prototype: object }, ...groups: object[]): void {
  for (const group of groups) {
    for (const key of Object.getOwnPropertyNames(group)) {
      if (Object.prototype.hasOwnProperty.call(ctor.prototype, key)) {
        // A clash means two files define the same method; failing loudly beats silently replacing one.
        throw new Error(`mixin: ${key} is already defined on the prototype`);
      }
      const desc = Object.getOwnPropertyDescriptor(group, key)!;
      Object.defineProperty(ctor.prototype, key, { ...desc, enumerable: false });
    }
  }
}
