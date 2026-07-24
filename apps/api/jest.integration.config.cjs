/** @type {import("jest").Config} */
module.exports = {
  clearMocks: true,
  roots: ['<rootDir>/.test-dist/test/integration'],
  testEnvironment: 'node',
  testMatch: ['**/*.spec.js'],
  testTimeout: 30000,
  maxWorkers: 1,
  transform: {},
};
