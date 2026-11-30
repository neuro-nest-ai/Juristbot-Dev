// The service supplies the migration implementation so this module remains independent
// from request handlers while keeping database connection ownership at the boundary.
let migrationRunner;

function registerMarketplaceMigrations(runner) { migrationRunner = runner; }
async function ensureMarketplaceTables(db) {
  if (!migrationRunner) throw new Error('Marketplace migrations have not been registered.');
  return migrationRunner(db);
}

module.exports = { ensureMarketplaceTables, registerMarketplaceMigrations };
