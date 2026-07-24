/** @type {import("jest").Config} */
module.exports = {
  clearMocks: true,
  collectCoverageFrom: ['.test-dist/src/**/*.js'],
  coverageDirectory: 'coverage/unit',
  coveragePathIgnorePatterns: ['/main.js$', '/generated/'],
  roots: ['<rootDir>/.test-dist/test/unit'],
  testEnvironment: 'node',
  testMatch: ['**/*.spec.js'],
  transform: {},
};
