import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
import { PrismaService } from '../../../prisma/prisma.service';
import { SystemSettingKey } from '../constants/system-settings.keys';

const SETTINGS_CACHE_TTL_MS = 60_000;

@Injectable()
export class SystemSettingsService {
  private readonly logger = new Logger(SystemSettingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject(CACHE_MANAGER) private readonly cacheManager?: Cache,
  ) {}

  private async getCached<T>(cacheKey: string): Promise<T | undefined> {
    if (!this.cacheManager) {
      return undefined;
    }

    try {
      const cached = await this.cacheManager.get<T>(cacheKey);
      if (cached !== undefined && cached !== null) {
        return cached;
      }
    } catch (error) {
      this.logger.warn(
        `Cache get error for ${cacheKey}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    return undefined;
  }

  private async setCached<T>(cacheKey: string, value: T): Promise<void> {
    if (!this.cacheManager) {
      return;
    }

    try {
      await this.cacheManager.set(cacheKey, value, SETTINGS_CACHE_TTL_MS);
    } catch (error) {
      this.logger.warn(
        `Cache set error for ${cacheKey}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async getNumber(
    key: SystemSettingKey,
    defaultValue: number,
  ): Promise<number> {
    const cacheKey = `settings:num:${key}`;
    const cached = await this.getCached<number>(cacheKey);
    if (cached !== undefined) {
      return cached;
    }

    try {
      const setting = await this.prisma.systemSettings.findUnique({
        where: { key },
      });

      let value = defaultValue;
      if (setting) {
        if (typeof setting.value === 'number') {
          value = setting.value;
        } else if (typeof setting.value === 'string') {
          const parsed = Number(setting.value);
          if (Number.isFinite(parsed)) {
            value = parsed;
          }
        }
      }

      await this.setCached(cacheKey, value);
      return value;
    } catch (error) {
      this.logger.error(
        `Failed to get setting ${key}, returning default ${defaultValue}`,
        error instanceof Error ? error.stack : undefined,
      );
      return defaultValue;
    }
  }

  async getJson<T>(key: SystemSettingKey, defaultValue: T): Promise<T> {
    const cacheKey = `settings:json:${key}`;
    const cached = await this.getCached<T>(cacheKey);
    if (cached !== undefined) {
      return cached;
    }

    try {
      const setting = await this.prisma.systemSettings.findUnique({
        where: { key },
      });

      if (!setting || setting.value === null) {
        await this.setCached(cacheKey, defaultValue);
        return defaultValue;
      }

      // If Prisma returns it as a string instead of an object in some cases (e.g. invalid JSON format)
      // Prisma usually returns the parsed JSON object directly for 'Json' type.
      if (typeof setting.value === 'string') {
        try {
          const parsed = JSON.parse(setting.value) as T;
          await this.setCached(cacheKey, parsed);
          return parsed;
        } catch {
          this.logger.error(
            `Failed to parse JSON string for setting ${key}, returning default`,
          );
          return defaultValue;
        }
      }

      const value = setting.value as unknown as T;
      await this.setCached(cacheKey, value);
      return value;
    } catch (error) {
      this.logger.error(
        `Failed to get JSON setting ${key}, returning default`,
        error instanceof Error ? error.stack : undefined,
      );
      return defaultValue;
    }
  }
}
