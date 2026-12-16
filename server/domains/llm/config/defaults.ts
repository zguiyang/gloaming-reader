/**
 * LLM-facing re-export of the instance default model resolver.
 * The implementation lives in provider-scope/resolution (it shares the
 * usability check); prefer that path for new callers.
 */
export { resolveInstanceDefaultModelId } from '@/server/domains/provider-scope/resolution';
