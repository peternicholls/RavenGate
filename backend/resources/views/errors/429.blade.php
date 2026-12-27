<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <meta name="referrer" content="no-referrer">
    <title>Try again shortly — RavenGate</title>
    <link rel="icon" href="{{ request()->getBaseUrl() }}/mark.svg">
    <style>
        body { margin: 0; font: 1.1rem/1.55 system-ui, sans-serif; background: #f7fafc; color: #172c40 }
        main { margin: min(13vh, 8rem) auto; width: min(90%, 36rem) }
        h1 { line-height: 1.1; font-size: clamp(2rem, 6vw, 3.2rem); letter-spacing: -.04em }
        strong { display: flex; gap: .6rem; align-items: center }
        a { color: #ae381b; font-weight: 650; text-underline-offset: .2em }
    </style>
</head>
<body>
<main>
    <strong><img src="{{ request()->getBaseUrl() }}/mark.svg" width="34" height="34" alt=""> RavenGate</strong>
    <h1>Try again shortly</h1>
    <p>This network has made several requests in a short time. Wait a minute, then try again.</p>
    @if (request()->is('auth/*'))
        <p>Keep this tab open if you followed a private invitation. Start sign-in again from the link below.</p>
        <a href="{{ request()->getBaseUrl() }}/login">Return to sign in</a>
    @else
        <a href="{{ request()->getBaseUrl() }}/">Return to RavenGate</a>
    @endif
</main>
</body>
</html>
