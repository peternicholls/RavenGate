// Announce remote transitions without interrupting a person editing the current step.
export function stepFocus(container: HTMLElement) {
	const status = document.createElement('div');
	status.className = 'sr-only';
	status.setAttribute('role', 'status');
	container.prepend(status);
	let previous = '';
	let focused: HTMLElement | null = null;
	function remember(event: FocusEvent) {
		focused = event.target instanceof HTMLElement ? event.target : null;
	}
	container.addEventListener('focusin', remember);
	function update() {
		const heading = container.querySelector<HTMLElement>(':scope > h2, .connect h2, .transfer h2');
		const next = heading?.textContent || '';
		const lost = focused && (!focused.isConnected || focused.matches(':disabled')) && document.activeElement === document.body;
		if (lost) {
			focused = null;
			const target = heading || container.querySelector<HTMLElement>('input:not([hidden]):enabled, button:enabled');
			if (target) {
				if (target === heading) target.tabIndex = -1;
				target.focus();
			}
		} else if (next && next !== previous) {
			// Transfer headings already have a persistent live region.
			if (!heading?.closest('.transfer')) status.textContent = 'Current step: ' + next;
		}
		previous = next;
	}
	const observer = new MutationObserver(update);
	observer.observe(container, { childList: true, subtree: true, characterData: true });
	update();
	return () => {
		observer.disconnect();
		container.removeEventListener('focusin', remember);
		status.remove();
	};
}
