// Single source of truth for the project namespace prefix.
//
// Plain CommonJS on purpose: the prefix is needed by tooling that runs OUTSIDE
// the TS build and cannot import the `src` tree — PostCSS config (postcss.config.cjs)
// and the CSS audit script (scripts/audit-css-vars.mjs) — as well as by the TS
// source itself (src/constants re-exports this). Keeping it here lets all of
// them read the exact same literal, so changing the prefix is a one-line edit.
//
// Stylesheets write `__PREFIX__`, which postcss.config.cjs replaces with this value.
// Restart the dev server after changing it.
exports.PROJECT_PREFIX = 'aie';
