/* global module */
module.exports = {
  clearMocks: true,
  extensionsToTreatAsEsm: ['.ts'],
  moduleFileExtensions: ['js', 'ts'],
  roots: ['<rootDir>/.test-dist/test'],
  testEnvironment: 'node',
  testMatch: ['**/*.spec.js'],
  transform: {},
};
