/**
 * Side-effect registration for cross-cutting runtime hooks.
 * Import once from HTTP/auth entrypoints so domain handlers attach to infra hooks
 * without infra importing domains.
 */
import '@/server/domains/llm/config/user/register-auth-hooks';
