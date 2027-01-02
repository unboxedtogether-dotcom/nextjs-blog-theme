import { PREVIEW_CONTEXTS } from './config.mjs';

// Shared by every challenge page: a production build leaves the page out, so
// its address gives the ordinary "not found" page.
export function previewOnly() {
  return PREVIEW_CONTEXTS.includes(process.env.CONTEXT) ? { props: {} } : { notFound: true };
}
