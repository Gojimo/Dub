// Optional self-hosted PeerServer / ICE configuration. No private long-lived
// TURN secrets should be committed here. Public cloud signaling is the default.
export const peerOptions={secure:true,config:{iceServers:[{urls:'stun:stun.l.google.com:19302'}]}};
