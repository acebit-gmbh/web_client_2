import '@testing-library/jest-dom/vitest'
import { vi } from 'vitest'

// Node 25 and later define localStorage and sessionStorage on the global object
// (localStorage stays undefined without --localstorage-file). Vitest copies a
// property of the jsdom window onto the global only where the global lacks it,
// so the tests would get Node's storage instead of the page's. Use the jsdom
// window's storage, as the app does in a browser.
const dom = (globalThis as { jsdom?: { window: Window } }).jsdom
if (dom) {
  for (const key of ['localStorage', 'sessionStorage'] as const) {
    Object.defineProperty(globalThis, key, {
      value: dom.window[key],
      configurable: true,
      writable: true,
    })
  }
}

// jsdom doesn't implement matchMedia, but useTheme calls it on mount.
if (!window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
}
