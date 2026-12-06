// save-migrate-v4.js — STUB. Step B of the redesign (docs/redesign/PLAN.md §4.3) replaces this
// file with the real migration: dimension lines prepended to saved programs, library pins
// cleared, results marked stale, removed jobs dropped. Until then a version-3 save passes
// through unchanged apart from its version number.
// TODO(step B): replace with the real migrateV3toV4.

/**
 * @param {object} save  a version-3 save (already checked for shape; a copy the caller owns)
 * @param {*} info       the campaign (progress.js saveInfo())
 * @returns {object}     the save as version 4
 */
export function migrateV3toV4(save, info) {    // eslint-disable-line no-unused-vars
  return { ...save, version: 4 };
}
