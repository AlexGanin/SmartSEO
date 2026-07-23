/** @type {import("jest").Config} */
module.exports = {
  clearMocks: true,
  collectCoverageFrom: ['.test-dist/src/**/*.js'],
  coverageDirectory: 'coverage',
  coveragePathIgnorePatterns: ['/main.js$'],
  roots: ['<rootDir>/.test-dist/test'],
  testEnvironment: 'node',
  testMatch: ['**/*.spec.js'],
  transform: {},
};
