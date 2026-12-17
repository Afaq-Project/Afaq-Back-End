import { Test } from '@nestjs/testing';

describe('AppModule Environment Validation (e2e)', () => {
  const originalEnv = process.env;
  const originalNodeEnv = process.env.NODE_ENV;
  let originalDbUrl: string | undefined;

  beforeAll(() => {
    process.env.NODE_ENV = 'production';
    originalDbUrl = process.env.DATABASE_URL;
  });

  afterAll(() => {
    process.env.NODE_ENV = originalNodeEnv;
    if (originalDbUrl !== undefined) {
      process.env.DATABASE_URL = originalDbUrl;
    }
  });

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('should throw an error if DATABASE_URL is missing', async () => {
    delete process.env.DATABASE_URL;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { AppModule } = require('../src/app.module');

    await expect(
      Test.createTestingModule({
        imports: [AppModule],
      }).compile(),
    ).rejects.toThrow();
  });
});
