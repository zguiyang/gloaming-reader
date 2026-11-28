type UserCreateAfterHook = (user: { id: string }) => Promise<void> | void;

const afterHooks: UserCreateAfterHook[] = [];

/** Register work to run after Better Auth persists a new user (e.g. seed defaults). */
export function registerUserCreateAfterHook(hook: UserCreateAfterHook): void {
  afterHooks.push(hook);
}

export async function runUserCreateAfterHooks(user: { id: string }): Promise<void> {
  for (const hook of afterHooks) {
    await hook(user);
  }
}
