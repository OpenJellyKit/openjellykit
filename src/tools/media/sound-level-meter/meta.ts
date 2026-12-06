import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'sound-level-meter',
  category: 'media',
  title: 'Microphone Sound Level Meter',
  description:
    'See a live, relative decibel level (dBFS) from your microphone, with peak hold, minimum, average and maximum, and a graph of the last minute.',
  intro:
    'Start the meter and it shows how loud the sound reaching your microphone is, many times a second: the level now, the highest peak since you reset it, the minimum, energy average and maximum since you started, and a graph of the last 60 seconds. Fast or Slow response chooses how quickly the level follows the sound.\n\nThe readings are relative. They are decibels below the loudest sound the microphone can pass (dBFS), not calibrated sound pressure in dB SPL, so they are for comparing: before and after a change, one spot with another, a quiet take with a loud one, using the same device. Nothing is recorded or sent anywhere.',
  keywords: [
    'decibel meter',
    'db meter',
    'noise meter',
    'dbfs',
    'mic level',
    'microphone volume test',
    'noise level',
    'loudness',
    'peak meter',
    'vu meter',
    'how loud is it',
  ],
  related: [
    'media/mic-camera-test',
    'media/voice-recorder',
    'media/guitar-tuner',
    'media/loudness-meter',
    'media/noise-generator',
    'media/audio-inspector',
  ],
  howItWorks: [
    'The microphone is opened with automatic gain, noise suppression and echo cancellation asked to be off. Automatic gain in particular raises quiet sound and lowers loud sound, which would make every room read about the same. If a browser keeps any of them on, the tool says so.',
    'Each animation frame, the RMS level of the latest block of samples is taken in dBFS, where 0 is full scale. Fast (125 ms) or Slow (1 s) exponential time weighting smooths it into the level shown.',
    'Peak hold keeps the largest single sample since you last reset it, and warns when the sound reached full scale and may have clipped. The average is an energy average, so loud moments count as much as they do to the ear and to sound meters.',
    'The graph keeps ten points a second for the last minute, drawn in the page, with a written summary for screen readers. Time while the tab is hidden is not measured.',
  ],
  faq: [
    {
      q: 'Can I use this to measure noise in dB SPL?',
      a: 'No. A phone or laptop microphone is not calibrated, and browsers give the page the sound after the device’s own input volume, so the same noise reads differently on different devices. The figures are dBFS, relative to the loudest sound the microphone can pass. Use them to compare readings made with the same setup.',
    },
    {
      q: 'Why does a quiet room read around −60 dBFS and not 0?',
      a: 'In dBFS, 0 is the loudest sound the microphone can pass and everything quieter is negative. Silence reads very low, normal speech nearby perhaps −30 to −20, and sound close to 0 is near the point where it would clip.',
    },
    {
      q: 'What is the difference between the level and the peak?',
      a: 'The level is the RMS (average power) of the sound, smoothed by the response setting, which is close to how loud it seems. The peak is the largest single sample, always higher, and shows how close the sound comes to clipping.',
    },
    {
      q: 'Is the sound recorded?',
      a: 'No. Each block of sound is measured in this tab and thrown away. Nothing is recorded, uploaded or stored, and the microphone is released as soon as you press Stop or leave the page.',
    },
  ],
});
