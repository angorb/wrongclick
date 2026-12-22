// Starts Wrongclick the way a host page would. Shared by every fixture that calls init().
window.wrongclick = Wrongclick.init({ frames: { allowedOrigins: ["http://widgets.test"] } });
