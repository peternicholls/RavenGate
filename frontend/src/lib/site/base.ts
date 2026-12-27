// A build-time mount shared by static links, API clients and invitation URLs.
// The default standalone site runs at the origin root.
export const siteBase: string = import.meta.env.VITE_RAVENGATE_BASE ?? '';
