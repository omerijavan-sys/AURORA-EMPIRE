// vinext runs route handlers inside workerd, where `cloudflare:workers` exposes the Worker's bindings.
declare module "cloudflare:workers" {
  export const env: Record<string, unknown>;
}
