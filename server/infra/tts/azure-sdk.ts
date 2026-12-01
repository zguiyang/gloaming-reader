import * as sdk from 'microsoft-cognitiveservices-speech-sdk';

import { createLogger } from '@/server/infra/logging/logger';
import type { AzureTtsSynthesizeInput, AzureTtsSynthesizeResult, AzureTtsWordTiming } from '@/server/infra/tts/azure';
import { ticksToMs } from '@/server/infra/tts/azure-ticks';
import { HTTP_STATUS } from '@/server/shared/constants';
import { AppError } from '@/server/shared/errors/app-error';
import { ERROR_CODES } from '@/server/shared/errors/codes';

const azureSdkTtsLogger = createLogger('AzureTtsSdk');

/** Azure Speech regional endpoints are lowercase alphanumeric plus hyphens (`westus2`). */
const AZURE_REGION_PATTERN = /^[a-z0-9-]+$/i;
const AZURE_TTS_TIMEOUT_MS = 30_000;

export { ticksToMs } from '@/server/infra/tts/azure-ticks';

function assertValidRegion(region: string): void {
  if (!AZURE_REGION_PATTERN.test(region)) {
    azureSdkTtsLogger.error({ region }, 'Refusing TTS SDK request with invalid Azure region');
    throw new AppError(HTTP_STATUS.BAD_GATEWAY, ERROR_CODES.TTS.NOT_CONFIGURED);
  }
}

function mapWordBoundary(event: sdk.SpeechSynthesisWordBoundaryEventArgs): AzureTtsWordTiming {
  return {
    text: event.text,
    audioOffsetMs: ticksToMs(event.audioOffset),
    durationMs: ticksToMs(event.duration),
    textOffset: event.textOffset,
  };
}

/**
 * On-demand Azure neural TTS via Speech SDK WebSocket — the path that can emit
 * WordBoundary timings for reader listen-highlight. Prefer this over short REST
 * when deploying on a conventional Node host (VPS); Workers-style runtimes should
 * keep the REST-only synthesizer.
 */
export async function synthesizeAzureTtsWithSdk(input: AzureTtsSynthesizeInput): Promise<AzureTtsSynthesizeResult> {
  assertValidRegion(input.region);

  const speechConfig = sdk.SpeechConfig.fromSubscription(input.subscriptionKey, input.region);
  speechConfig.speechSynthesisVoiceName = input.voice;
  speechConfig.speechSynthesisOutputFormat = sdk.SpeechSynthesisOutputFormat.Audio16Khz32KBitRateMonoMp3;
  // Request word (+ punctuation) boundaries for follow-along highlight.
  speechConfig.setProperty(sdk.PropertyId.SpeechServiceResponse_RequestWordBoundary, 'true');

  // null audio config → audio bytes arrive on the synthesis result (no speaker device).
  const synthesizer = new sdk.SpeechSynthesizer(speechConfig, null);
  const wordTimings: AzureTtsWordTiming[] = [];

  synthesizer.wordBoundary = (_sender, event) => {
    wordTimings.push(mapWordBoundary(event));
  };

  try {
    const result = await new Promise<sdk.SpeechSynthesisResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new AppError(HTTP_STATUS.BAD_GATEWAY, ERROR_CODES.TTS.SYNTHESIS_FAILED));
      }, AZURE_TTS_TIMEOUT_MS);

      synthesizer.speakTextAsync(
        input.text,
        (synthesisResult) => {
          clearTimeout(timer);
          resolve(synthesisResult);
        },
        (error) => {
          clearTimeout(timer);
          reject(new Error(typeof error === 'string' ? error : String(error)));
        },
      );
    });

    if (result.reason !== sdk.ResultReason.SynthesizingAudioCompleted) {
      const cancel = sdk.CancellationDetails.fromResult(result);
      azureSdkTtsLogger.error(
        {
          reason: sdk.ResultReason[result.reason],
          cancelReason: cancel ? sdk.CancellationReason[cancel.reason] : undefined,
          errorDetails: cancel?.errorDetails?.slice(0, 500),
        },
        'Azure TTS SDK synthesis did not complete',
      );
      throw new AppError(HTTP_STATUS.BAD_GATEWAY, ERROR_CODES.TTS.SYNTHESIS_FAILED);
    }

    const audioData = result.audioData;
    if (!audioData || audioData.byteLength === 0) {
      azureSdkTtsLogger.error('Azure TTS SDK returned empty audio');
      throw new AppError(HTTP_STATUS.BAD_GATEWAY, ERROR_CODES.TTS.SYNTHESIS_FAILED);
    }

    return {
      audio: Buffer.from(audioData),
      mimeType: 'audio/mpeg',
      wordTimings,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    azureSdkTtsLogger.error({ err: error }, 'Azure TTS SDK synthesis failed');
    throw new AppError(HTTP_STATUS.BAD_GATEWAY, ERROR_CODES.TTS.SYNTHESIS_FAILED);
  } finally {
    synthesizer.close();
  }
}
