// See https://svelte.dev/docs/kit/types#app.d.ts
import type { AppContext } from '#lib/server/app.ts';
import type { SessionUser } from '#lib/server/web.ts';

declare global {
	namespace App {
		interface Error {
			message: string;
			code?: string;
		}
		interface Locals {
			app: AppContext;
			user: SessionUser | null;
			sessionId: string | null;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
