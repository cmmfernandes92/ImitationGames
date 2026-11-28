/**
 * The ring boundaries (ADR 2), as executable rules. `npm run lint:deps` fails the build on any
 * violation. Rings by path:
 *   domain       packages/core/src/domain, packages/mechanics/src, packages/modules/<m>/src/domain
 *   ports        packages/core/src/ports
 *   application  packages/core/src/application, packages/modules/<m>/src/{phases,scripted,module.ts,…}
 *   adapters     packages/adapters/src, packages/modules/<m>/src/presentation, packages/client/src
 *   contract     packages/modules/<m>/src/contract.ts: the types a module publishes for its presentation (ADR 24)
 *   roots        apps/server/src, apps/cli/src (the only code that knows concrete adapters)
 * Inside the client (ADR 24): src/modules/<m>/ is one module's presentation; everything else is shared
 * and knows no module, except src/modules/registry.ts, which maps a module id to its presentation.
 */
const CORE_DOMAIN = "^packages/core/src/domain/";
const MECHANICS = "^packages/mechanics/src/";
// $1 in a `to` refers to the module captured by the `from` path.
const MODULE_DOMAIN = "^packages/modules/([^/]+)/src/domain/";

module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "core-domain-imports-nothing",
      comment: "The core domain is pure types and rules: it imports nothing outside itself.",
      severity: "error",
      from: { path: CORE_DOMAIN },
      to: { pathNot: CORE_DOMAIN },
    },
    {
      name: "mechanics-is-domain",
      comment: "Shared mechanics are pure and see only the core domain (ADR 12).",
      severity: "error",
      from: { path: MECHANICS },
      to: { pathNot: [CORE_DOMAIN, MECHANICS] },
    },
    {
      name: "module-domain-is-domain",
      comment: "A module's rules see only the core domain, the mechanics and Zod.",
      severity: "error",
      from: { path: MODULE_DOMAIN },
      to: { pathNot: [CORE_DOMAIN, MECHANICS, "^packages/modules/$1/src/domain/", "^node_modules/zod/"] },
    },
    {
      name: "phases-use-only-their-context",
      comment: "Phases reach the world only through the phase context (ADR 4).",
      severity: "error",
      from: { path: "^packages/modules/([^/]+)/src/phases/" },
      to: { pathNot: [CORE_DOMAIN, MECHANICS, "^packages/modules/$1/src/(domain|phases)/"] },
    },
    {
      name: "ports-see-only-the-domain",
      severity: "error",
      from: { path: "^packages/core/src/ports/" },
      to: { pathNot: [CORE_DOMAIN, "^packages/core/src/ports/"] },
    },
    {
      name: "application-points-inward",
      comment: "The core application sees the domain and ports, never adapters, modules or apps.",
      severity: "error",
      from: { path: "^packages/core/src/application/" },
      to: { pathNot: [CORE_DOMAIN, "^packages/core/src/ports/", "^packages/core/src/application/"] },
    },
    {
      name: "inner-rings-use-no-platform",
      comment: "Core, mechanics and modules use no Node or browser APIs; time comes through the Clock port (principle 5).",
      severity: "error",
      from: { path: ["^packages/core/src/", MECHANICS, "^packages/modules/"] },
      to: { dependencyTypes: ["core"] },
    },
    {
      name: "modules-know-no-adapters",
      severity: "error",
      from: { path: "^packages/modules/" },
      to: { path: ["^packages/adapters/", "^packages/client/", "^apps/"] },
    },
    {
      name: "adapters-are-module-agnostic",
      comment: "Adapters serve any module; only composition roots pick one.",
      severity: "error",
      from: { path: "^packages/adapters/src/" },
      to: { path: ["^packages/modules/", "^packages/mechanics/", "^packages/client/", "^apps/"] },
    },
    {
      name: "modules-stay-apart",
      comment: "Modules plug into the core only; they never import each other.",
      severity: "error",
      from: { path: "^packages/modules/([^/]+)/" },
      to: { path: "^packages/modules/", pathNot: "^packages/modules/$1/" },
    },
    {
      name: "only-roots-know-adapters",
      comment: "A composition root per runnable container is the only code that knows concrete adapters (ADR 2).",
      severity: "error",
      from: { pathNot: ["^apps/", "^packages/adapters/"] },
      to: { path: "^packages/adapters/" },
    },
    {
      name: "nothing-imports-a-root",
      severity: "error",
      from: { pathNot: "^apps/" },
      to: { path: "^apps/" },
    },
    {
      name: "roots-stay-apart",
      severity: "error",
      from: { path: "^apps/server/" },
      to: { path: "^apps/cli/" },
    },
    {
      name: "client-imports-only-core-types",
      comment: "The client never imports server code; from the core it takes types only (ADR 2), and from a module only its contract (ADR 24).",
      severity: "error",
      from: { path: "^packages/client/src/" },
      to: {
        pathNot: ["^packages/client/", "^packages/core/src/domain/", "^packages/core/src/ports/", "^packages/modules/[^/]+/src/contract\\.ts$", "^node_modules/"],
      },
    },
    {
      name: "client-takes-types-not-code",
      severity: "error",
      from: { path: "^packages/client/src/" },
      to: { path: ["^packages/core/", "^packages/modules/"], dependencyTypesNot: ["type-only"] },
    },
    {
      name: "client-module-sees-only-its-own-contract",
      comment: "A module's presentation takes types from its own module's contract, never another's (ADR 24).",
      severity: "error",
      from: { path: "^packages/client/src/modules/([^/]+)/" },
      to: { path: "^packages/modules/", pathNot: "^packages/modules/$1/src/contract\\.ts$" },
    },
    {
      name: "shared-client-knows-no-module",
      comment: "Shared client code never imports a module's contract or its presentation folder; only the registry does (ADR 24).",
      severity: "error",
      from: { path: "^packages/client/src/", pathNot: ["^packages/client/src/modules/"] },
      to: { path: ["^packages/modules/", "^packages/client/src/modules/[^/]+/"] },
    },
    {
      name: "client-modules-stay-apart",
      comment: "One module's presentation never imports another's (ADR 24).",
      severity: "error",
      from: { path: "^packages/client/src/modules/([^/]+)/" },
      to: { path: "^packages/client/src/modules/[^/]+/", pathNot: "^packages/client/src/modules/$1/" },
    },
  ],
  options: {
    parser: "swc",
    tsPreCompilationDeps: true,
    exclude: { path: ["/test/", "/dist/", "vite\\.config\\.ts$"] },
    doNotFollow: { path: "node_modules" },
    enhancedResolveOptions: { exportsFields: ["exports"], conditionNames: ["import", "default"] },
  },
};
