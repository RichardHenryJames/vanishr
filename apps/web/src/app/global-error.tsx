'use client';

/**
 * Last resort when the root layout itself fails, so no providers, fonts or translations exist. Both languages, system colours.
 */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif', display: 'grid', placeItems: 'center', minHeight: '100vh', margin: 0, textAlign: 'center', padding: 24, colorScheme: 'light dark' }}>
        <main>
          <h1>Something went wrong</h1>
          <p lang="hi">कुछ गड़बड़ हो गई</p>
          <button type="button" onClick={reset} style={{ minHeight: 44, padding: '0 20px', borderRadius: 12, font: 'inherit', fontWeight: 700 }}>
            Try again · <span lang="hi">फिर कोशिश करें</span>
          </button>
        </main>
      </body>
    </html>
  );
}
