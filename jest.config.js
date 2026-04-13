/** @type {import('jest').Config} */
module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.(t|j)s$': 'ts-jest',
  },
  collectCoverageFrom: ['apps/**/src/**/*.ts', 'libs/**/*.ts'],
  coverageDirectory: './coverage',
  testEnvironment: 'node',
  moduleNameMapper: {
    '^@contracts/(.*)$': '<rootDir>/libs/contracts/$1',
    '^@common/(.*)$': '<rootDir>/libs/common/$1',
    '^@helpers/(.*)$': '<rootDir>/libs/helpers/$1',
  },
};
