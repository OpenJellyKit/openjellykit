// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToolRuntimeProvider, type ToolRuntime } from '@/ui';
import MicCameraTest from './Tool';

/*
 * This tool hosts presets (a microphone test page, a webcam test page) that
 * open it with other starting values. Rendered as such a preset, it must
 * start in that state, and a single-device test must never ask for the
 * other device: no camera prompt on a microphone test.
 */

let root: Root;
let container: HTMLElement;
let requests: MediaStreamConstraints[];
let stops: string[];

function fakeStream(kind: 'audio' | 'video') {
  const track = {
    kind,
    label: kind === 'audio' ? 'Fake microphone' : 'Fake camera',
    readyState: 'live',
    getSettings: () => ({}),
    addEventListener: () => {},
    removeEventListener: () => {},
    stop: () => stops.push(kind),
  };
  return {
    getTracks: () => [track],
    getAudioTracks: () => (kind === 'audio' ? [track] : []),
    getVideoTracks: () => (kind === 'video' ? [track] : []),
  };
}

function mount(initialValues: ToolRuntime['initialValues']) {
  act(() => {
    root.render(
      // eslint-disable-next-line react/no-children-prop -- a .test.ts file has no JSX, and the provider's type requires the prop
      createElement(ToolRuntimeProvider, {
        value: {
          id: 'media/some-preset',
          title: 'Preset',
          host: 'media/mic-camera-test',
          initialValues,
        },
        children: createElement(MicCameraTest),
      }),
    );
  });
}

const button = (name: string) =>
  [...container.querySelectorAll('button')].find((element) => element.textContent?.trim() === name);

/** The page's words after its options, whose choice of what to test names every device. */
const running = () => {
  const text = container.textContent ?? '';
  return text.slice(text.indexOf('Devices'));
};

async function click(name: string) {
  const target = button(name);
  expect(target, name).toBeDefined();
  await act(async () => {
    target?.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  requests = [];
  stops = [];
  Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: (constraints: MediaStreamConstraints) => {
        requests.push(constraints);
        return Promise.resolve(fakeStream(constraints.video ? 'video' : 'audio'));
      },
      enumerateDevices: () =>
        Promise.resolve([
          { kind: 'audioinput', deviceId: 'mic-1', groupId: '', label: 'Desk mic' },
          { kind: 'videoinput', deviceId: 'cam-1', groupId: '', label: 'Desk cam' },
        ]),
      addEventListener: () => {},
      removeEventListener: () => {},
    },
  });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe('mic-camera-test as a preset host', () => {
  it('tests both devices by default', () => {
    mount(undefined);
    expect(button('Turn on microphone')).toBeDefined();
    expect(button('Turn on camera')).toBeDefined();
  });

  it('as a microphone test, never asks for the camera', async () => {
    mount({ test: 'microphone' });
    expect(button('Turn on camera')).toBeUndefined();
    expect(container.textContent).not.toContain('Camera resolution to ask for');
    // Past the choice of what to test, its words are about the microphone alone.
    expect(running()).not.toMatch(/camera/i);
    await click('Turn on microphone');
    expect(requests).toHaveLength(1);
    expect(requests[0]?.video).toBe(false);
    expect(requests[0]?.audio).toBeTruthy();
    expect(container.textContent).toContain('Fake microphone');
    // The browser lists a camera too; a microphone test does not show it.
    expect(container.textContent).toContain('Desk mic');
    expect(container.textContent).not.toContain('Desk cam');
  });

  it('as a camera test, never asks for the microphone', async () => {
    mount({ test: 'camera', resolution: '1080p' });
    expect(button('Turn on microphone')).toBeUndefined();
    expect(container.textContent).not.toContain('Call sound processing');
    const resolution = container.querySelector('select');
    expect(resolution?.value).toBe('1080p');
    expect(running()).not.toMatch(/microphone/i);
    await click('Turn on camera');
    expect(requests).toHaveLength(1);
    expect(requests[0]?.audio).toBe(false);
    expect(requests[0]?.video).toMatchObject({ width: { ideal: 1920 } });
    expect(container.textContent).toContain('Desk cam');
    expect(container.textContent).not.toContain('Desk mic');
  });
});

describe('mic-camera-test releases what it opens', () => {
  it('stops the microphone track when turned off', async () => {
    mount({ test: 'microphone' });
    await click('Turn on microphone');
    expect(stops).toEqual([]);
    await click('Turn off microphone');
    expect(stops).toEqual(['audio']);
  });

  it('stops the camera track when the page is hidden, and leaves the microphone on', async () => {
    mount(undefined);
    await click('Turn on microphone');
    await click('Turn on camera');
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    expect(stops).toEqual(['video']);
    expect(container.textContent).toContain('turned off while this page was hidden');
  });

  it('stops both tracks when the page is left', async () => {
    mount(undefined);
    await click('Turn on microphone');
    await click('Turn on camera');
    act(() => root.unmount());
    expect(stops.sort()).toEqual(['audio', 'video']);
    root = createRoot(container);
  });
});

describe('mic-camera-test says in words why it cannot start', () => {
  it('on a page not opened over https', () => {
    Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true });
    mount(undefined);
    expect(container.textContent).toContain('needs a secure (https) connection');
    expect(button('Turn on microphone')).toBeUndefined();
  });

  it('in a browser that gives pages no microphone or camera', () => {
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
    mount(undefined);
    expect(container.textContent).toContain('does not let web pages use a microphone or camera');
  });

  it('when there is no such device', async () => {
    const media = navigator.mediaDevices as unknown as Record<string, unknown>;
    media.getUserMedia = () => Promise.reject(new DOMException('none', 'NotFoundError'));
    mount({ test: 'microphone' });
    await click('Turn on microphone');
    expect(container.textContent).toContain('No microphone was found.');
    expect(stops).toEqual([]);
  });

  it('when permission is refused', async () => {
    const media = navigator.mediaDevices as unknown as Record<string, unknown>;
    media.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
    mount({ test: 'camera' });
    await click('Turn on camera');
    expect(container.textContent).toContain('The browser was not allowed to use the camera.');
  });
});

describe('mic-camera-test before permission, when the browser hides device names', () => {
  async function mountUnnamed(initialValues: ToolRuntime['initialValues']) {
    const media = navigator.mediaDevices as unknown as Record<string, unknown>;
    media.enumerateDevices = () =>
      Promise.resolve([
        { kind: 'audioinput', deviceId: 'mic-x', groupId: '', label: '' },
        { kind: 'videoinput', deviceId: 'cam-x', groupId: '', label: '' },
      ]);
    mount(initialValues);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }

  it('says so, naming both devices when both are tested', async () => {
    await mountUnnamed(undefined);
    expect(running()).toContain('Turn on the microphone or camera and the real names appear');
  });

  it('says so about the microphone alone on a microphone test', async () => {
    await mountUnnamed({ test: 'microphone' });
    expect(running()).toContain('Turn on the microphone and the real names appear');
    expect(running()).not.toMatch(/camera/i);
  });

  it('says so about the camera alone on a camera test', async () => {
    await mountUnnamed({ test: 'camera' });
    expect(running()).toContain('Turn on the camera and the real names appear');
    expect(running()).not.toMatch(/microphone/i);
  });
});
