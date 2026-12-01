export type { AzureTtsSynthesizeInput, AzureTtsSynthesizeResult, AzureTtsWordTiming } from '@/server/infra/tts/azure';
export { synthesizeAzureTts, synthesizeAzureTtsRest } from '@/server/infra/tts/azure';
export { synthesizeAzureTtsWithSdk } from '@/server/infra/tts/azure-sdk';
export { ticksToMs } from '@/server/infra/tts/azure-ticks';
