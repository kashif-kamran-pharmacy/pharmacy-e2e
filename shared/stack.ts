// Every port the local stack listens on. Docker's ports are also in infrastructure/docker-compose.yml.
export const ports = {
  backend: 8100,
  partnerApi: 8101, // the external (partner) API app, same database
  web: 3002, // the backend's CORS allowlist only accepts localhost:3000-3002
  postgres: 5433,
  s3: 9090,
  mailpit: 8025,
  smtp: 1025,
};

export const local = (port: number) => `http://localhost:${port}`;

// On localhost the client always signs in to this tenant (tenantUtils.ts falls back to "dev").
export const tenant = "dev";
