// Refuses to run the backend, migrations or seed unless every target is local and every real integration is off.
// run.ts calls check() before starting anything; the backend also preloads this file, so it re-checks its own env.
function check(env) {
  const errors = [];
  const allowed = (env.E2E_ALLOWED_HOSTS || "localhost,127.0.0.1").split(",").map((h) => h.trim());
  const isLocal = (url) => {
    try {
      return allowed.includes(new URL(url).hostname.replace(/^\[|\]$/g, ""));
    } catch {
      return false;
    }
  };

  if (!allowed.includes(env.DATABASE_HOST)) errors.push(`DATABASE_HOST=${env.DATABASE_HOST} is not local`);
  if (!/_e2e$/.test(env.DATABASE_NAME || "")) errors.push(`DATABASE_NAME "${env.DATABASE_NAME}" must end with _e2e`);
  if (env.USE_AWS_SECRETS_MANAGER !== "false") errors.push("USE_AWS_SECRETS_MANAGER must be false");
  if (["production", "staging"].includes(env.NODE_ENV)) errors.push(`NODE_ENV=${env.NODE_ENV} is not allowed`);
  for (const key of ["AWS_ENDPOINT_URL", "AWS_ENDPOINT_URL_S3", "BASE_URL", "FRONTEND_URL"])
    if (!isLocal(env[key])) errors.push(`${key} must be set and local, or calls reach the real service`);
  if (env.AWS_ACCESS_KEY_ID !== "e2e" || env.AWS_SECRET_ACCESS_KEY !== "e2e") errors.push("AWS keys must be the fake e2e ones");
  for (const key of ["AWS_PROFILE", "AWS_SESSION_TOKEN", "DATABASE_SECRET_NAME", "APP_SECRET_NAME"])
    if (env[key]) errors.push(`${key} must be empty`);
  if (!/^e2e/.test(env.SENDGRID_API_KEY || "")) errors.push("SENDGRID_API_KEY must be the fake e2e one (mail goes to Mailpit)");
  if (env.STRIPE_SECRET_KEY && !env.STRIPE_SECRET_KEY.startsWith("sk_test_")) errors.push("STRIPE_SECRET_KEY must be empty or a test key");
  if (env.AUTHORIZENET_API_LOGIN_ID && env.AUTHORIZENET_ENVIRONMENT !== "sandbox") errors.push("Authorize.Net must use sandbox");
  // Real integrations stay off until a local stand-in exists for them.
  for (const key of [
    "PHAXIO_API_KEY", "WESTFAX_API_KEY", "FAXPLUS_API_TOKEN", "BEDROCK_API_KEY", "EMR_GATEWAY_URL",
    "SI_CLIENT_SECRET", "FEDEX_CLIENT_SECRET", "UPS_CLIENT_SECRET", "USPS_CLIENT_SECRET",
    "STAGING_CONTROL_LAMBDA_NAME", "CLOUDWATCH_LOG_GROUP",
  ])
    if (env[key]) errors.push(`${key} must be empty`);
  return errors;
}

module.exports = { check };

if (process.env.E2E_GUARD === "preload") {
  const errors = check(process.env);
  if (errors.length) {
    console.error(`[e2e guard] refusing to start:\n  ${errors.join("\n  ")}`);
    process.exit(1);
  }
}
