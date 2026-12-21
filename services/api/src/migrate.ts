import { closeStore, migrate, persistenceMode } from './store.js';

async function main(): Promise<void> {
  if (persistenceMode() !== 'postgres') {
    console.log('biboystories-api migrate: DATABASE_URL is not set, skipping');
    return;
  }
  const applied = await migrate();
  console.log(
    applied.length > 0
      ? `biboystories-api migrate: applied ${applied.join(', ')}`
      : 'biboystories-api migrate: database is up to date',
  );
}

main()
  .catch((error: unknown) => {
    console.error('biboystories-api migrate failed', error);
    process.exitCode = 1;
  })
  .finally(() => closeStore());
