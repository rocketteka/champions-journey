import { flushNativeProgress } from './progress-bridge'

/** Dismiss the native lesson sheet; the browser returns to its own map. */
export async function returnToMap(): Promise<void> {
  const bridge = window.webkit?.messageHandlers?.robolabLesson
  if (bridge) {
    await flushNativeProgress()
    await bridge.postMessage({ method: 'close' })
  }
  else location.href = '/index.html'
}
