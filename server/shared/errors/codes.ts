/** Stable API error codes — also used as i18n translation keys (`@/i18n`). */
export const ERROR_CODES = {
  UNAUTHORIZED: 'api.errors.unauthorized',
  FORBIDDEN: 'api.errors.forbidden',
  INTERNAL_SERVER_ERROR: 'api.errors.internalServerError',
  TOO_MANY_REQUESTS: 'api.errors.tooManyRequests',
  VALIDATION_FAILED: 'api.errors.validationFailed',
  VALIDATION_INVALID_INPUT: 'api.errors.validation.invalidInput',

  RATE_LIMIT: {
    UNAVAILABLE: 'api.errors.rateLimit.unavailable',
  },

  NOT_FOUND: {
    WORK: 'api.errors.notFound.work',
    PART: 'api.errors.notFound.part',
    CONVERSATION: 'api.errors.notFound.conversation',
    READING_STATE: 'api.errors.notFound.readingState',
    LLM_PROVIDER: 'api.errors.notFound.llmProvider',
    LLM_MODEL: 'api.errors.notFound.llmModel',
    CLEANUP_JOB: 'api.errors.notFound.cleanupJob',
    WORD_DEFINITION: 'api.errors.notFound.wordDefinition',
    USER_TAG: 'api.errors.notFound.userTag',
    ASSET: 'api.errors.notFound.asset',
    GENERIC: 'api.errors.notFound.generic',
  },

  UPLOAD: {
    FILE_TOO_LARGE: 'api.errors.upload.fileTooLarge',
    FILE_REQUIRED: 'api.errors.upload.fileRequired',
    FILE_NAME_REQUIRED: 'api.errors.upload.fileNameRequired',
    INVALID_HASH: 'api.errors.upload.invalidHash',
    UNSUPPORTED_FORMAT: 'api.errors.upload.unsupportedFormat',
    UNSUPPORTED_MIME: 'api.errors.upload.unsupportedMime',
    CONTENT_INVALID: 'api.errors.upload.contentInvalid',
    EPUB_ONLY: 'api.errors.upload.epubOnly',
    EPUB_NOT_ZIP: 'api.errors.upload.epubNotZip',
  },

  WORK: {
    UPLOAD_EPUB_FAILED: 'api.errors.work.uploadEpubFailed',
    RESERVE_PARSE_FAILED: 'api.errors.work.reserveParseFailed',
    STATE_CHANGED: 'api.errors.work.stateChanged',
  },

  TTS: {
    API_KEY_REQUIRED: 'api.errors.tts.apiKeyRequired',
    NOT_CONFIGURED: 'api.errors.tts.notConfigured',
    TEXT_REQUIRED: 'api.errors.tts.textRequired',
    INVALID_CREDENTIALS: 'api.errors.tts.invalidCredentials',
    SYNTHESIS_FAILED: 'api.errors.tts.synthesisFailed',
  },

  AI: {
    UNAVAILABLE: 'api.errors.ai.unavailable',
    MODEL_NOT_CONFIGURED: 'api.errors.ai.modelNotConfigured',
  },

  LLM: {
    FAMILY_NOT_IMPLEMENTED: 'api.errors.llm.familyNotImplemented',
    UNKNOWN_API_FAMILY: 'api.errors.llm.unknownApiFamily',
    THINKING_NOT_SUPPORTED: 'api.errors.llm.thinkingNotSupported',
    WIRE_VARIANT_INVALID: 'api.errors.llm.wireVariantInvalid',
    MODEL_ID_EXISTS: 'api.errors.llm.modelIdExists',
    MODEL_REFERENCED: 'api.errors.llm.modelReferenced',
    UNKNOWN_SETTING_KEY: 'api.errors.llm.unknownSettingKey',
    MODEL_OR_PROVIDER_DISABLED: 'api.errors.llm.modelOrProviderDisabled',
    PROVIDER_DISABLED: 'api.errors.llm.providerDisabled',
    NO_ENABLED_MODEL: 'api.errors.llm.noEnabledModel',
    API_KEY_DECRYPT_FAILED: 'api.errors.llm.apiKeyDecryptFailed',
    INVALID_API_FAMILY: 'api.errors.llm.invalidApiFamily',
    MODEL_LIST_NOT_SUPPORTED: 'api.errors.llm.modelListNotSupported',
    MODEL_LIST_FETCH_FAILED: 'api.errors.llm.modelListFetchFailed',
  },

  OUTBOUND_URL: {
    INVALID: 'api.errors.outboundUrl.invalid',
    SCHEME: 'api.errors.outboundUrl.scheme',
    CREDENTIALS: 'api.errors.outboundUrl.credentials',
    PRIVATE_NETWORK: 'api.errors.outboundUrl.privateNetwork',
    REDIRECT: 'api.errors.outboundUrl.redirect',
  },

  OSS: {
    NOT_CONFIGURED: 'api.errors.oss.notConfigured',
    UNAVAILABLE: 'api.errors.oss.unavailable',
    /** Requested Range lies outside the object (S3 416 InvalidRange). */
    RANGE_NOT_SATISFIABLE: 'api.errors.oss.rangeNotSatisfiable',
  },

  DICTIONARY: {
    PROVIDER_NOT_IMPLEMENTED: 'api.errors.dictionary.providerNotImplemented',
    PROVIDER_SAVE_NOT_SUPPORTED: 'api.errors.dictionary.providerSaveNotSupported',
    QUERY_DISABLED: 'api.errors.dictionary.queryDisabled',
    UPSTREAM_ERROR: 'api.errors.dictionary.upstreamError',
    REQUEST_TIMEOUT: 'api.errors.dictionary.requestTimeout',
    FETCH_FAILED: 'api.errors.dictionary.fetchFailed',
    TRANSPORT_FAILURE: 'api.errors.dictionary.transportFailure',
    INVALID_JSON: 'api.errors.dictionary.invalidJson',
    MALFORMED_RESPONSE: 'api.errors.dictionary.malformedResponse',
    PAYLOAD_FAILURE: 'api.errors.dictionary.payloadFailure',
  },

  CONVERSATION: {
    MISMATCH_SURFACE: 'api.errors.conversation.mismatchSurface',
    MISMATCH_WORK: 'api.errors.conversation.mismatchWork',
  },

  CONTENT_ASSET: {
    NO_TEXT_TO_SYNTHESIZE: 'api.errors.contentAsset.noTextToSynthesize',
    PART_NOT_IN_WORK: 'api.errors.contentAsset.partNotInWork',
  },

  ASSET_MANAGEMENT: {
    SCAN_SNAPSHOT_EXPIRED: 'api.errors.assetManagement.scanSnapshotExpired',
    SCAN_REPORT_NOT_FOUND: 'api.errors.assetManagement.scanReportNotFound',
    SCAN_INCOMPLETE: 'api.errors.assetManagement.scanIncomplete',
    NO_ORPHANS: 'api.errors.assetManagement.noOrphans',
    SCAN_IN_PROGRESS: 'api.errors.assetManagement.scanInProgress',
    CLEANUP_ALREADY_COMPLETED: 'api.errors.assetManagement.cleanupAlreadyCompleted',
    CLEANUP_RETRY_EXISTING: 'api.errors.assetManagement.cleanupRetryExisting',
    CLEANUP_JOB_NOT_FOUND: 'api.errors.assetManagement.cleanupJobNotFound',
    NO_FAILED_OBJECTS: 'api.errors.assetManagement.noFailedObjects',
  },

  READER: {
    REVISION_CONFLICT: 'api.errors.reader.revisionConflict',
    NO_NEXT_CHAPTER: 'api.errors.reader.noNextChapter',
    UNSUPPORTED_ACTION: 'api.errors.reader.unsupportedAction',
  },

  READER_AUDIO: {
    /** No stored segment row matches the derived identity — the segment does not exist yet. */
    SEGMENT_NOT_FOUND: 'api.errors.readerAudio.segmentNotFound',
    /** Caller manifest hash no longer matches the derived segment — refetch manifest. */
    MANIFEST_STALE: 'api.errors.readerAudio.manifestStale',
  },

  LIBRARY: {
    USER_TAG_NAME_EXISTS: 'api.errors.library.userTagNameExists',
  },

  QUOTA: {
    AI_DAILY_EXCEEDED: 'api.errors.quota.aiDailyExceeded',
    TTS_DAILY_EXCEEDED: 'api.errors.quota.ttsDailyExceeded',
    TTS_MONTHLY_EXCEEDED: 'api.errors.quota.ttsMonthlyExceeded',
    BOOKS_EXCEEDED: 'api.errors.quota.booksExceeded',
  },

  BILLING: {
    USER_NOT_FOUND: 'api.errors.billing.userNotFound',
    SUBSCRIPTION_NOT_FOUND: 'api.errors.billing.subscriptionNotFound',
    PROVIDER_NOT_CONFIGURED: 'api.errors.billing.providerNotConfigured',
    DISCOVERY_FAILED: 'api.errors.billing.discoveryFailed',
    CHECKOUT_FAILED: 'api.errors.billing.checkoutFailed',
    CANCEL_FAILED: 'api.errors.billing.cancelFailed',
    PORTAL_UNAVAILABLE: 'api.errors.billing.portalUnavailable',
    PORTAL_FAILED: 'api.errors.billing.portalFailed',
    MANUAL_SUBSCRIPTION: 'api.errors.billing.manualSubscription',
    PLAN_CHANGE_UNAVAILABLE: 'api.errors.billing.planChangeUnavailable',
    PLAN_CHANGE_WINDOW: 'api.errors.billing.planChangeWindow',
    ALREADY_ON_PLAN: 'api.errors.billing.alreadyOnPlan',
    SUBSCRIPTION_NOT_ALLOWED: 'api.errors.billing.subscriptionNotAllowed',
  },
} as const;

type DeepStringValues<T> = T extends string ? T : { [K in keyof T]: DeepStringValues<T[K]> }[keyof T];

export type ErrorCode = DeepStringValues<typeof ERROR_CODES>;
