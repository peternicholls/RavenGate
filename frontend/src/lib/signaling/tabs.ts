import type { Item } from './protocol';

/** What tabs of one browser tell each other. */
export type TabNote =
	/** An item that the connected tab has applied. */
	| { kind: 'item'; item: Item }
	/** Connection setup has started, so its direct connection belongs to one tab. */
	| { kind: 'setup' }
	/** A new tab asks where the others are. */
	| { kind: 'hello' }
	| { kind: 'welcome'; position: number | undefined; setup: boolean };

export interface Tabs {
	/** Runs the task whenever this tab is the connected one, until the signal is aborted. */
	lead(signal: AbortSignal, task: (signal: AbortSignal) => Promise<void>): Promise<void>;
	/** Takes the connection from another tab. */
	take(): void;
	tell(note: TabNote): void;
	listen(listener: (note: TabNote) => void): void;
	close(): void;
}

/** Used when the browser cannot coordinate tabs. The service still allows only one stream. */
export class SeparateTabs implements Tabs {
	lead(signal: AbortSignal, task: (signal: AbortSignal) => Promise<void>): Promise<void> {
		return task(signal);
	}
	take(): void {}
	tell(): void {}
	listen(): void {}
	close(): void {}
}

/** Chooses one connected tab with Web Locks and shares its items through BroadcastChannel. */
export class SharedTabs implements Tabs {
	private readonly channel: BroadcastChannel;
	private takeNow: (() => void) | undefined;

	constructor(private readonly name: string) {
		this.channel = new BroadcastChannel(name);
	}

	async lead(signal: AbortSignal, task: (signal: AbortSignal) => Promise<void>): Promise<void> {
		let steal = false;
		while (!signal.aborted) {
			const waiting = new AbortController();
			const leading = new AbortController();
			this.takeNow = () => {
				steal = true;
				waiting.abort();
			};
			const run = async () => {
				this.takeNow = undefined;
				await task(AbortSignal.any([signal, leading.signal]));
			};
			try {
				// The browser does not allow a signal together with steal.
				await (steal
					? navigator.locks.request(this.name, { steal: true }, run)
					: navigator.locks.request(
							this.name,
							{ signal: AbortSignal.any([signal, waiting.signal]) },
							run
						));
				return;
			} catch (error) {
				// Either this tab stopped waiting, or another tab took the lock while this one held it.
				if (!(error instanceof DOMException && error.name === 'AbortError')) throw error;
				if (!waiting.signal.aborted) steal = false;
				leading.abort();
			}
		}
	}

	take(): void {
		this.takeNow?.();
	}

	tell(note: TabNote): void {
		this.channel.postMessage(note);
	}

	listen(listener: (note: TabNote) => void): void {
		this.channel.onmessage = (event: MessageEvent<TabNote>) => listener(event.data);
	}

	close(): void {
		this.takeNow = undefined;
		this.channel.close();
	}
}

/** The name includes the person, so that two users of one browser profile never share a connection. */
export function createTabs(name: string): Tabs {
	const available =
		typeof navigator !== 'undefined' && 'locks' in navigator && typeof BroadcastChannel !== 'undefined';
	return available ? new SharedTabs(`ravengate:${name}`) : new SeparateTabs();
}
