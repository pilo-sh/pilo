// For tests that run the adapter in-process (Platform's HTTP scenarios): the server and the
// Stripe handlers, never the process entry point.
export { createAdapterServer } from './server.js';
export { stripeHandlers } from './stripe/stripe-handlers.js';
