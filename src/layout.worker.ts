import { prepareNetworkLayout, type NetworkData } from "@seetheforest/atlas";
// This Worker consumes the verified data API. It contains no host physics.
self.onmessage = (event: MessageEvent<NetworkData>) => {
  try {
    self.postMessage({ seed: prepareNetworkLayout(event.data) });
  } catch {
    self.postMessage({ error: true });
  }
};
