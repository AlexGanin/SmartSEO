export interface TestMock<Arguments extends unknown[], Result> {
  (...arguments_: Arguments): Result;
  calls: Arguments[];
}

export function testMock<Arguments extends unknown[], Result>(
  implementation: (...arguments_: Arguments) => Result,
): TestMock<Arguments, Result> {
  const calls: Arguments[] = [];
  const mock = (...arguments_: Arguments): Result => {
    calls.push(arguments_);
    return implementation(...arguments_);
  };
  mock.calls = calls;
  return mock;
}
