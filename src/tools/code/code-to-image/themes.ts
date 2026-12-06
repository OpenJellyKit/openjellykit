/* eslint-disable toolbox/no-hardcoded-strings -- color values keyed by role; the key named title trips the prose rule. */
/** Color schemes written for this tool. Colors are data, so they live here rather than in tokens. */
export type Theme = {
  window: string;
  border: string;
  foreground: string;
  lineNumber: string;
  chromeTitle: string;
  syntax: {
    keyword: string;
    string: string;
    number: string;
    comment: string;
    title: string;
    type: string;
    attr: string;
    meta: string;
    variable: string;
    deletion: string;
    addition: string;
  };
};

export type ThemeId = 'night' | 'paper' | 'forest' | 'harbor';

export const THEMES: Record<ThemeId, Theme> = {
  night: {
    window: '#161b26',
    border: '#2a3242',
    foreground: '#d7dce6',
    lineNumber: '#5d6779',
    chromeTitle: '#9aa3b5',
    syntax: {
      keyword: '#c792ea',
      string: '#a5d98a',
      number: '#f5a86a',
      comment: '#6c7891',
      title: '#7cc4fa',
      type: '#f2cf6f',
      attr: '#80d8d0',
      meta: '#f07f9c',
      variable: '#f08f7f',
      deletion: '#f2777a',
      addition: '#99cc99',
    },
  },
  paper: {
    window: '#fbfaf7',
    border: '#d9d4c7',
    foreground: '#2f3440',
    lineNumber: '#9a9a92',
    chromeTitle: '#6c6c66',
    syntax: {
      keyword: '#8a2fb8',
      string: '#2f7d32',
      number: '#b4540a',
      comment: '#7c7f86',
      title: '#1f5fbf',
      type: '#956200',
      attr: '#0b7c78',
      meta: '#b5245a',
      variable: '#b33b26',
      deletion: '#b3261e',
      addition: '#2f7d32',
    },
  },
  forest: {
    window: '#14201b',
    border: '#24362e',
    foreground: '#d6e3d8',
    lineNumber: '#5a7365',
    chromeTitle: '#90a898',
    syntax: {
      keyword: '#e5a85c',
      string: '#b5d67a',
      number: '#e88c6b',
      comment: '#6b8577',
      title: '#8fd3c5',
      type: '#f0d36e',
      attr: '#9cc7e8',
      meta: '#d895c7',
      variable: '#f0a58b',
      deletion: '#ef7b6f',
      addition: '#a6d98a',
    },
  },
  harbor: {
    window: '#0f2537',
    border: '#1f3e57',
    foreground: '#d8e6f2',
    lineNumber: '#5c7891',
    chromeTitle: '#8ea9c1',
    syntax: {
      keyword: '#ff9e64',
      string: '#9fe0b0',
      number: '#ffcf70',
      comment: '#6a87a1',
      title: '#82c8ff',
      type: '#c6a0f6',
      attr: '#7fdbca',
      meta: '#ff8fb1',
      variable: '#f6b38e',
      deletion: '#ff7a85',
      addition: '#9fe0b0',
    },
  },
};

export type Background =
  { kind: 'gradient'; from: string; to: string } | { kind: 'solid' } | { kind: 'none' };

export type BackgroundId = 'dusk' | 'ocean' | 'meadow' | 'ember' | 'graphite' | 'solid' | 'none';

export const BACKGROUNDS: Record<BackgroundId, Background> = {
  dusk: { kind: 'gradient', from: '#6d5dfc', to: '#d9468f' },
  ocean: { kind: 'gradient', from: '#22a6e0', to: '#1e3a8a' },
  meadow: { kind: 'gradient', from: '#3cc37a', to: '#0f6e6a' },
  ember: { kind: 'gradient', from: '#f7934c', to: '#b3263a' },
  graphite: { kind: 'gradient', from: '#5b6678', to: '#121821' },
  solid: { kind: 'solid' },
  none: { kind: 'none' },
};
