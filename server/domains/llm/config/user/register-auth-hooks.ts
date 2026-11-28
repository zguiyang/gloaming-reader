import { provisionDefaultLlmSettingsForUser } from '@/server/domains/llm/config/user/bootstrap';
import { registerUserCreateAfterHook } from '@/server/infra/auth/user-create-hooks';

registerUserCreateAfterHook(async (user) => {
  await provisionDefaultLlmSettingsForUser(user.id);
});
