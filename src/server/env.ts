export interface Env {
  HYPERDRIVE: Hyperdrive;
  ASSETS: Fetcher;
  APP_ENV: 'development' | 'staging' | 'production' | 'test';
  APP_TZ: string;
}
