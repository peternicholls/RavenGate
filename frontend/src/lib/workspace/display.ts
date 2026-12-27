/** Decimal units match camera media, network rates and operating system file sizes. */
export function bytes(size: number): string {
	if (size < 1000) return size + (size === 1 ? ' byte' : ' bytes');
	const units = ['kB', 'MB', 'GB', 'TB'];
	let index = 0;
	size /= 1000;
	while (size >= 1000 && index < units.length - 1) { size /= 1000; index++; }
	return size.toLocaleString('en-GB', { maximumFractionDigits: 1 }) + ' ' + units[index];
}

export function browserSupport() {
	const ua = navigator.userAgent;
	const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) ||
		(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
	const safari = /Safari/i.test(ua) && !/Chrom|Edg|Android|CriOS|FxiOS/i.test(ua);
	const firefox = /Firefox/i.test(ua);
	const available = window.isSecureContext && !!window.crypto?.subtle && typeof RTCPeerConnection !== 'undefined' &&
		!/(MSIE|Trident|Edge\/|Opera Mini)/i.test(ua);
	const folders = available && !mobile && !safari && !firefox && 'webkitdirectory' in document.createElement('input');
	const directory = folders && 'showDirectoryPicker' in window;
	const warning = !available ? 'Use a secure browser window in a recent version of Chrome or Edge to transfer files.'
		: safari || mobile ? 'Safari and mobile support is limited. Keep this page in front. Backgrounding can stop a transfer. Choose individual files and expect no recovery after refresh. Use desktop Chrome or Edge for large batches.'
		: firefox ? 'On Firefox, choose individual files. Received files use memory and a page refresh loses progress.'
		: !directory ? 'Your browser may need memory for received files. Refresh recovery requires access to a destination folder.'
		: '';
	return { available, folders, directory, warning };
}
