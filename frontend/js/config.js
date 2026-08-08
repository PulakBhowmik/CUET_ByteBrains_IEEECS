// Configuration for the API layer.
// Flip USE_MOCK_API to false once the Node.js + Express backend is ready.
// No UI/app.js change should ever be needed to switch modes.

const CONFIG = {
  API_BASE_URL: "http://localhost:3000/api",
  USE_MOCK_API: false,
  // Realistic artificial network latency when using the mock layer.
  MOCK_DELAY_MIN_MS: 300,
  MOCK_DELAY_MAX_MS: 700,
  // Service fee added on top of the seat price.
  SERVICE_FEE: 30,
  // How long a hold lasts, used by the mock to compute holdExpiresAt.
  HOLD_DURATION_MINUTES: 5,
  // Default location shown in the header.
  DEFAULT_LOCATION: "Chattogram",
};