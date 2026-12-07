import type { Page } from '@playwright/test'

// Replaces the Cloudflare script with a stub. The stub records how the app uses the API and
// gives a new token after each reset, like the real widget.
const TURNSTILE_STUB = `
  window.__turnstile = { renders: [], resets: 0 };
  window.turnstile = {
    render(container, options) {
      window.__turnstile.renders.push({ sitekey: options.sitekey, action: options.action });
      container.setAttribute('data-test', 'turnstile-widget');
      window.__turnstile.callback = options.callback;
      options.callback('stub-token-0');
      return 'widget-1';
    },
    reset() {
      window.__turnstile.resets += 1;
      window.__turnstile.callback('stub-token-' + window.__turnstile.resets);
    },
    remove() {},
  };
`

export async function stubTurnstile(page: Page) {
  await page.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({ contentType: 'application/javascript', body: TURNSTILE_STUB }),
  )
}

/** The body that Supabase Auth returns when a sign-in succeeds. */
export function sessionResponse(email: string) {
  return {
    access_token: 'fake-access-token',
    token_type: 'bearer',
    expires_in: 31536000,
    expires_at: Math.floor(Date.now() / 1000) + 31536000,
    refresh_token: 'fake-refresh-token',
    user: {
      id: '00000000-0000-0000-0000-000000000001',
      aud: 'authenticated',
      role: 'authenticated',
      email,
      app_metadata: {},
      user_metadata: {},
      created_at: new Date().toISOString(),
    },
  }
}

/** Answers the data requests of the home page with empty results. */
export async function mockEmptyData(page: Page) {
  await page.route('**/rest/v1/**', (route) => route.fulfill({ json: [] }))
}

/**
 * Replaces the WebAuthn API of the browser. `navigator.credentials.get` gives a fixed
 * credential, or rejects like a browser does when the user closes the prompt.
 */
export async function stubPasskeyPrompt(page: Page, outcome: 'success' | 'cancel') {
  await page.addInitScript((outcome) => {
    class FakeCredential {
      id = 'credential-1'
      type = 'public-key'
      toJSON() {
        return { id: this.id, rawId: this.id, type: this.type, response: { signature: 'sig' } }
      }
    }
    Object.assign(FakeCredential, {
      parseRequestOptionsFromJSON: (options: unknown) => options,
    })
    Object.defineProperty(window, 'PublicKeyCredential', {
      configurable: true,
      value: FakeCredential,
    })
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: {
        create: async () => null,
        get: async () => {
          if (outcome === 'cancel') {
            throw new DOMException('The operation was cancelled.', 'NotAllowedError')
          }
          return new FakeCredential()
        },
      },
    })
  }, outcome)
}
