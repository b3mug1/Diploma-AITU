import { seed } from './helpers.mjs';

export default async function globalSetup() {
  const { techId } = await seed();
  process.env.E2E_TECH_ID = String(techId);
}
