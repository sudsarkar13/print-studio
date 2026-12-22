import '@fontsource/atkinson-hyperlegible-next/500.css';
import '@fontsource/atkinson-hyperlegible-next/700.css';
import '@fontsource/atkinson-hyperlegible-next/800.css';
import '@fontsource/ibm-plex-sans-condensed/500.css';
import '@fontsource/ibm-plex-sans-condensed/700.css';
import './ui/styles.css';
import { createRoot } from 'react-dom/client';
import { PRINT_FONT } from './print/sheet';
import { App } from './ui/App';

// The preview is drawn on a canvas, which silently uses a fallback font if ours has not loaded yet.
// The rupee sign is in a second font file, so ask for it by name.
await Promise.allSettled([500, 700].map((w) => document.fonts.load(`${w} 24px "${PRINT_FONT}"`, 'A₹ā')));
createRoot(document.getElementById('root')!).render(<App />);
