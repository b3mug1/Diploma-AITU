// Accounts of the throw-away test database. The password is random for every run:
// playwright.config.js creates it, and the API, the setup and the browser tests all read it from the environment.
export const PASSWORD = process.env.E2E_PASSWORD;
export const ADMIN = 'e2e-admin';
export const STUDENT = 'e2e-student';
export const TECH = 'e2e-tech';
