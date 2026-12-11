/**
 * Whisper (whisperselling.xyz) - Deployment Config
 *
 * HOW IT WORKS:
 * 1. When deployed ONLY on Heroku (or localhost), it automatically connects to the same origin.
 * 2. When frontend is deployed on Vercel (whisperselling.xyz or *.vercel.app)
 *    and backend is deployed on Heroku, set HEROKU_BACKEND_URL below to your Heroku URL
 *    OR your custom Heroku subdomain (e.g., https://api.whisperselling.xyz).
 */

window.WHISPER_CONFIG = {
  // Replace with your Heroku app URL (e.g. "https://whisper-chat-app.herokuapp.com")
  // or your Heroku custom domain ("https://api.whisperselling.xyz")
  HEROKU_BACKEND_URL: "https://api.whisperselling.xyz",

  // Free public STUN servers for WebRTC Voice & Video calls
  ICE_SERVERS: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
    { urls: "stun:stun3.l.google.com:19302" },
    { urls: "stun:stun4.l.google.com:19302" }
  ],

  getBackendUrl: function () {
    const host = window.location.hostname;
    // If running on localhost or directly on Heroku, use same origin
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.endsWith(".herokuapp.com") ||
      host.startsWith("api.")
    ) {
      return window.location.origin;
    }
    // If hosted on Vercel (whisperselling.xyz / *.vercel.app), connect to Heroku backend
    return this.HEROKU_BACKEND_URL;
  }
};
